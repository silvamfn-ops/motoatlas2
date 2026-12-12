import React, { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import { LocalPonto, RotaCompleta } from '../services/routingService';
import { PONTOS_NEGROS_ANSR } from '../data/pontosNegrosPT';
import { RadarSINCRO } from '../data/radaresPT';
import { IncidenteTransito } from '../services/trafficService';
import {
  construirEstiloVetorialMapLibre,
  getNomeArquivoPMTilesAtivo,
  inicializarProtocoloPMTiles,
  isPMTilesOfflineAtivo,
  selecionarArquivoRegiaoParaPosicao,
} from '../services/offlineVectorMapService';

interface MapViewProps {
  origem: LocalPonto | null;
  posicaoMoto?: { lat: number; lng: number } | null;
  headingGraus?: number;
  modoHeadingUp?: boolean;
  paragemIntermedia?: LocalPonto | null;
  destino: LocalPonto | null;
  rotas: RotaCompleta[];
  rotaAtivaId?: string;
  listaRadares?: RadarSINCRO[];
  incidentesTransito?: IncidenteTransito[];
  mostrarTransito?: boolean;
  onSelectRota: (id: string) => void;
  onMapClick?: (lat: number, lng: number) => void;
  layoutTrigger?: any;
  modoClaro?: boolean;
  mostrarPontosNegros?: boolean;
  mostrarRadares?: boolean;
  seguirMoto?: boolean;
  onUserDragMap?: () => void;
  offlineMapVersion?: number;
  soMapaExpandido?: boolean;
  modo3D?: boolean;
}

function deltaAngularCurto(atual: number, alvo: number): number {
  let diff = ((alvo - atual + 540) % 360) - 180;
  if (diff === -180) diff = 180;
  return diff;
}

function criarCirculoGeoJSON(
  lat: number,
  lng: number,
  raioMetros: number,
  passos: number = 32
): GeoJSON.Feature<GeoJSON.Polygon> {
  const coords: [number, number][] = [];
  const dLat = raioMetros / 111320;
  const dLng = raioMetros / (111320 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= passos; i++) {
    const theta = (i / passos) * 2 * Math.PI;
    coords.push([lng + dLng * Math.cos(theta), lat + dLat * Math.sin(theta)]);
  }
  return {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'Polygon',
      coordinates: [coords],
    },
  };
}

export const FreeRideView: React.FC<MapViewProps> = ({
  origem,
  posicaoMoto,
  headingGraus = 0,
  modoHeadingUp = false,
  paragemIntermedia,
  destino,
  rotas,
  rotaAtivaId,
  listaRadares = [],
  incidentesTransito = [],
  mostrarTransito = true,
  onSelectRota,
  onMapClick,
  layoutTrigger,
  modoClaro = false,
  mostrarPontosNegros = true,
  mostrarRadares = true,
  seguirMoto = false,
  onUserDragMap,
  offlineMapVersion = 0,
  soMapaExpandido = false,
  modo3D = true,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<maplibregl.Map | null>(null);
  const mapReadyRef = useRef<boolean>(false);
  const arquivoPMTilesEmUsoRef = useRef<string | null>(null);
  const motoMarkerRef = useRef<maplibregl.Marker | null>(null);
  const endpointMarkersRef = useRef<maplibregl.Marker[]>([]);
  const incidenteMarkersRef = useRef<maplibregl.Marker[]>([]);
  const hasFittedBoundsRef = useRef<string>('');
  const safeHeading = Number.isFinite(headingGraus) ? headingGraus : 0;

  // Refs para interpolação fluida a 60fps GPU
  const targetPosRef = useRef<{ lat: number; lng: number } | null>(null);
  const renderedPosRef = useRef<{ lat: number; lng: number } | null>(null);
  const targetHeadingRef = useRef<number>(safeHeading);
  const renderedHeadingRef = useRef<number>(safeHeading);
  const seguirMotoRef = useRef<boolean>(seguirMoto);
  const modoHeadingUpRef = useRef<boolean>(modoHeadingUp);
  const soMapaExpandidoRef = useRef<boolean>(soMapaExpandido);
  const modo3DRef = useRef<boolean>(modo3D);

  // Refs de dados mais recentes para repor camadas após troca de estilo (Dia/Noite ou PMTiles)
  const latestDataRef = useRef({
    rotas,
    rotaAtivaId,
    listaRadares,
    mostrarRadares,
    mostrarPontosNegros,
    onSelectRota,
  });
  latestDataRef.current = {
    rotas,
    rotaAtivaId,
    listaRadares,
    mostrarRadares,
    mostrarPontosNegros,
    onSelectRota,
  };

  useEffect(() => {
    targetHeadingRef.current = safeHeading;
  }, [safeHeading]);

  useEffect(() => {
    seguirMotoRef.current = seguirMoto;
    const map = mapInstanceRef.current;
    const currPos = renderedPosRef.current || targetPosRef.current;
    if (seguirMoto && map && currPos) {
      const isFullMap = soMapaExpandidoRef.current;
      const is3D = modo3DRef.current;
      const targetZoom = isFullMap ? 17.7 : 17.1;
      const height = map.getContainer().clientHeight || 400;
      const isLandscape = (map.getContainer().clientWidth || 0) > height;
      const offsetTop = Math.round(height * (isFullMap ? (isLandscape ? 0.34 : 0.52) : 0.40));
      const targetPitch = !is3D ? 0 : modoHeadingUpRef.current ? (isFullMap ? 64 : 52) : isFullMap ? 45 : 28;
      map.jumpTo({
        center: [currPos.lng, currPos.lat],
        zoom: targetZoom,
        bearing: modoHeadingUpRef.current ? renderedHeadingRef.current : 0,
        pitch: targetPitch,
        padding: { top: offsetTop, bottom: 0, left: 0, right: 0 },
      });
    }
  }, [seguirMoto, soMapaExpandido, modoHeadingUp, modo3D]);

  useEffect(() => {
    modoHeadingUpRef.current = modoHeadingUp;
  }, [modoHeadingUp]);

  useEffect(() => {
    soMapaExpandidoRef.current = soMapaExpandido;
  }, [soMapaExpandido]);

  useEffect(() => {
    modo3DRef.current = modo3D;
  }, [modo3D]);

  const sincronizarCamadasVetoriais = (map: maplibregl.Map) => {
    if (!map.isStyleLoaded()) return;

    const {
      rotas: rList,
      rotaAtivaId: rAtiva,
      listaRadares: radList,
      mostrarRadares: showRad,
      mostrarPontosNegros: showPn,
    } = latestDataRef.current;

    // 1. Pontos Negros ANSR (círculo de raio + ponto central)
    const pnPolys: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: showPn
        ? PONTOS_NEGROS_ANSR.map((pn) =>
            criarCirculoGeoJSON(pn.lat, pn.lng, pn.raioAlertaMetros)
          )
        : [],
    };
    const pnPoints: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: showPn
        ? PONTOS_NEGROS_ANSR.map((pn) => ({
            type: 'Feature',
            properties: {
              via: pn.via,
              zona: pn.zona,
              risco: pn.riscoMotociclistas,
            },
            geometry: { type: 'Point', coordinates: [pn.lng, pn.lat] },
          }))
        : [],
    };

    if (!map.getSource('pontos-negros-zones')) {
      map.addSource('pontos-negros-zones', { type: 'geojson', data: pnPolys });
      map.addLayer({
        id: 'pontos-negros-fill',
        type: 'fill',
        source: 'pontos-negros-zones',
        paint: { 'fill-color': '#ef4444', 'fill-opacity': 0.15 },
      });
      map.addLayer({
        id: 'pontos-negros-outline',
        type: 'line',
        source: 'pontos-negros-zones',
        paint: { 'line-color': '#ef4444', 'line-width': 1.5 },
      });
    } else {
      (map.getSource('pontos-negros-zones') as maplibregl.GeoJSONSource).setData(pnPolys);
    }

    if (!map.getSource('pontos-negros-pts')) {
      map.addSource('pontos-negros-pts', { type: 'geojson', data: pnPoints });
      map.addLayer({
        id: 'pontos-negros-circle',
        type: 'circle',
        source: 'pontos-negros-pts',
        paint: {
          'circle-radius': 6,
          'circle-color': '#dc2626',
          'circle-stroke-color': '#fef08a',
          'circle-stroke-width': 2,
        },
      });
      map.on('click', 'pontos-negros-circle', (e) => {
        const props = e.features?.[0]?.properties;
        if (!props) return;
        new maplibregl.Popup({ offset: 12 })
          .setLngLat(e.lngLat)
          .setHTML(
            `<div style="font-family:sans-serif;min-width:180px;">
              <strong style="color:#f87171;">⚠️ PONTO NEGRO ANSR (${props.via})</strong><br/>
              <span style="font-size:12px;">${props.zona}</span><br/>
              <em style="font-size:11px;color:#cbd5e1;">${props.risco}</em>
            </div>`
          )
          .addTo(map);
      });
    } else {
      (map.getSource('pontos-negros-pts') as maplibregl.GeoJSONSource).setData(pnPoints);
    }

    // 2. Rotas candidatas e rota ativa
    const rotasOrdenadas = [...rList].sort((a, b) =>
      a.id === rAtiva ? 1 : b.id === rAtiva ? -1 : 0
    );
    const rotasGeo: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: rotasOrdenadas.map((r) => {
        const isAtiva = r.id === rAtiva;
        const cor = isAtiva
          ? r.tipoVia === 'sinuosa'
            ? '#f59e0b'
            : '#38bdf8'
          : '#64748b';
        return {
          type: 'Feature',
          properties: {
            id: r.id,
            ativa: isAtiva ? 1 : 0,
            cor,
            largura: isAtiva ? 8 : 5,
            opacidade: isAtiva ? 0.96 : 0.45,
          },
          geometry: {
            type: 'LineString',
            coordinates: r.coordenadas.map(([lat, lng]) => [lng, lat]),
          },
        };
      }),
    };

    if (!map.getSource('rotas-source')) {
      map.addSource('rotas-source', { type: 'geojson', data: rotasGeo });
      map.addLayer({
        id: 'rotas-casing',
        type: 'line',
        source: 'rotas-source',
        filter: ['==', ['get', 'ativa'], 1],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#020617',
          'line-width': 11,
          'line-opacity': 0.85,
        },
      });
      map.addLayer({
        id: 'rotas-line',
        type: 'line',
        source: 'rotas-source',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'cor'],
          'line-width': ['get', 'largura'],
          'line-opacity': ['get', 'opacidade'],
        },
      });
      map.on('click', 'rotas-line', (e) => {
        const id = e.features?.[0]?.properties?.id;
        if (id) latestDataRef.current.onSelectRota(String(id));
      });
    } else {
      (map.getSource('rotas-source') as maplibregl.GeoJSONSource).setData(rotasGeo);
    }

    // 3. Radares SINCRO / OSM / Pessoais
    const radaresGeo: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: showRad
        ? radList.map((rad) => ({
            type: 'Feature',
            properties: {
              via: rad.via,
              local: rad.local,
              limite: rad.limiteKmh,
              cor:
                rad.tipo === 'pessoal'
                  ? '#a855f7'
                  : rad.tipo === 'osm_dinamico'
                  ? '#38bdf8'
                  : '#f59e0b',
            },
            geometry: { type: 'Point', coordinates: [rad.lng, rad.lat] },
          }))
        : [],
    };

    if (!map.getSource('radares-source')) {
      map.addSource('radares-source', { type: 'geojson', data: radaresGeo });
      map.addLayer({
        id: 'radares-circle',
        type: 'circle',
        source: 'radares-source',
        paint: {
          'circle-radius': 7,
          'circle-color': ['get', 'cor'],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2,
        },
      });
      map.on('click', 'radares-circle', (e) => {
        const props = e.features?.[0]?.properties;
        if (!props) return;
        new maplibregl.Popup({ offset: 12 })
          .setLngLat(e.lngLat)
          .setHTML(
            `<div style="font-family:sans-serif;min-width:170px;">
              <strong style="color:#fbbf24;">📷 RADAR (${props.via})</strong><br/>
              <span style="font-size:12px;">${props.local}</span><br/>
              <strong>Limite: ${props.limite} km/h</strong>
            </div>`
          )
          .addTo(map);
      });
    } else {
      (map.getSource('radares-source') as maplibregl.GeoJSONSource).setData(radaresGeo);
    }
  };

  // Inicialização do mapa vetorial MapLibre GL + protocolo PMTiles
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;
    let desmontado = false;

    const iniciarMapa = async () => {
      await inicializarProtocoloPMTiles(maplibregl);
      if (desmontado || !mapContainerRef.current) return;

      const usarOffline = isPMTilesOfflineAtivo();
      const nomeArquivo =
        selecionarArquivoRegiaoParaPosicao(posicaoMoto?.lat, posicaoMoto?.lng) ||
        getNomeArquivoPMTilesAtivo();
      arquivoPMTilesEmUsoRef.current = usarOffline ? nomeArquivo : null;
      const estiloInicial = construirEstiloVetorialMapLibre(
        modoClaro,
        usarOffline,
        nomeArquivo,
        modo3D
      );

      const map = new maplibregl.Map({
        container: mapContainerRef.current,
        style: estiloInicial,
        center: [-9.15, 38.75],
        zoom: 12,
        pitch: 0,
        bearing: 0,
        pixelRatio: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 2, 3) : 2,
        attributionControl: { compact: true },
        dragRotate: true,
        touchZoomRotate: true,
      });

      map.on('load', () => {
        mapReadyRef.current = true;
        sincronizarCamadasVetoriais(map);
      });

      map.on('style.load', () => {
        mapReadyRef.current = true;
        sincronizarCamadasVetoriais(map);
      });

      if (onMapClick) {
        map.on('click', (e) => {
          // Evitar disparo quando o utilizador clicou numa linha de rota ou radar
          const features = map.queryRenderedFeatures(e.point, {
            layers: ['rotas-line', 'radares-circle', 'pontos-negros-circle'].filter((l) =>
              Boolean(map.getLayer(l))
            ),
          });
          if (features.length > 0) return;
          onMapClick(e.lngLat.lat, e.lngLat.lng);
        });
      }

      if (onUserDragMap) {
        map.on('dragstart', () => {
          onUserDragMap();
        });
      }

      mapInstanceRef.current = map;

      const observer = new ResizeObserver(() => {
        map.resize();
      });
      observer.observe(mapContainerRef.current);
    };

    void iniciarMapa();

    return () => {
      desmontado = true;
    };
  }, []);

  // Reagir a alterações de Tema (Dia/Noite), nova região PMTiles ou mudança de região GPS
  const arquivoRegiaoAtual = isPMTilesOfflineAtivo()
    ? selecionarArquivoRegiaoParaPosicao(posicaoMoto?.lat, posicaoMoto?.lng) ||
      getNomeArquivoPMTilesAtivo()
    : null;

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReadyRef.current) return;
    const usarOffline = isPMTilesOfflineAtivo();
    const nomeArquivo = arquivoRegiaoAtual || getNomeArquivoPMTilesAtivo();
    arquivoPMTilesEmUsoRef.current = usarOffline ? nomeArquivo : null;
    const novoEstilo = construirEstiloVetorialMapLibre(modoClaro, usarOffline, nomeArquivo, modo3D);
    map.setStyle(novoEstilo);
  }, [modoClaro, offlineMapVersion, arquivoRegiaoAtual, modo3D]);

  useEffect(() => {
    const timer = setTimeout(() => {
      mapInstanceRef.current?.resize();
    }, 100);
    return () => clearTimeout(timer);
  }, [layoutTrigger, modoHeadingUp]);

  // Sincronizar camadas GeoJSON (rotas, radares, pontos negros)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReadyRef.current) return;
    sincronizarCamadasVetoriais(map);
  }, [rotas, rotaAtivaId, listaRadares, mostrarRadares, mostrarPontosNegros]);

  // Marcadores de Incidentes de Trânsito (TomTom)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    incidenteMarkersRef.current.forEach((m) => m.remove());
    incidenteMarkersRef.current = [];

    if (!mostrarTransito || !incidentesTransito || incidentesTransito.length === 0) return;

    incidentesTransito.forEach((inc) => {
      const cor =
        inc.tipo === 'corte_estrada'
          ? '#ef4444'
          : inc.tipo === 'acidente'
          ? '#f97316'
          : inc.tipo === 'engarrafamento'
          ? '#eab308'
          : '#38bdf8';
      const emoji =
        inc.tipo === 'corte_estrada'
          ? '⛔'
          : inc.tipo === 'acidente'
          ? '💥'
          : inc.tipo === 'engarrafamento'
          ? '🚦'
          : '🚧';

      const el = document.createElement('div');
      el.style.cssText = `width:28px;height:28px;border-radius:9999px;background:#0f172a;border:2.5px solid ${cor};display:flex;align-items:center;justify-content:center;font-size:14px;box-shadow:0 2px 8px rgba(0,0,0,0.65);cursor:pointer;`;
      el.textContent = emoji;

      const popup = new maplibregl.Popup({ offset: 14 }).setHTML(
        `<div style="font-family:sans-serif;min-width:190px;">
          <strong style="color:${cor};">${emoji} ${inc.titulo} (${inc.via})</strong><br/>
          <span style="font-size:12px;">${inc.descricao}</span><br/>
          ${inc.atrasoMin > 0 ? `<strong>Atraso estimado: +${inc.atrasoMin} min</strong>` : ''}
        </div>`
      );

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([inc.lng, inc.lat])
        .setPopup(popup)
        .addTo(map);

      incidenteMarkersRef.current.push(marker);
    });
  }, [mostrarTransito, incidentesTransito]);

  // Marcadores de Partida, Paragem e Destino + Enquadramento inicial
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    endpointMarkersRef.current.forEach((m) => m.remove());
    endpointMarkersRef.current = [];

    const bounds = new maplibregl.LngLatBounds();
    let hasPoints = false;

    const criarDot = (cor: string, tamanho: number, titulo: string, sub: string, lat: number, lng: number) => {
      const el = document.createElement('div');
      el.style.cssText = `width:${tamanho}px;height:${tamanho}px;border-radius:9999px;background:${cor};border:2.5px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.7);`;
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([lng, lat])
        .setPopup(new maplibregl.Popup({ offset: 12 }).setHTML(`<b>${titulo}:</b> ${sub}`))
        .addTo(map);
      endpointMarkersRef.current.push(marker);
      bounds.extend([lng, lat]);
      hasPoints = true;
    };

    if (origem) criarDot('#10b981', 16, 'Partida', origem.nome, origem.lat, origem.lng);
    if (paragemIntermedia)
      criarDot('#06b6d4', 18, 'Paragem', paragemIntermedia.nome, paragemIntermedia.lat, paragemIntermedia.lng);
    if (destino) criarDot('#f59e0b', 20, 'Destino', destino.nome, destino.lat, destino.lng);

    const rotaAtivaObj = rotas.find((r) => r.id === rotaAtivaId);
    if (rotaAtivaObj) {
      rotaAtivaObj.coordenadas.forEach(([lat, lng]) => {
        bounds.extend([lng, lat]);
        hasPoints = true;
      });
    }

    const routeKey = `${destino?.lat}-${destino?.lng}-${paragemIntermedia?.lat}-${rotaAtivaId}-${rotas.length}-${seguirMoto}`;
    if (hasPoints && !seguirMoto && hasFittedBoundsRef.current !== routeKey) {
      hasFittedBoundsRef.current = routeKey;
      map.fitBounds(bounds, {
        padding: { top: 45, bottom: 45, left: 45, right: 45 },
        pitch: 0,
        bearing: 0,
        maxZoom: 15,
        duration: 450,
      });
    }
  }, [origem, paragemIntermedia, destino, rotas, rotaAtivaId, seguirMoto]);

  // Atualizar coordenada alvo da mota e criar cursor direcional GPU
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !posicaoMoto || !Number.isFinite(posicaoMoto.lat) || !Number.isFinite(posicaoMoto.lng)) return;

    targetPosRef.current = { lat: posicaoMoto.lat, lng: posicaoMoto.lng };
    if (!renderedPosRef.current) {
      renderedPosRef.current = { lat: posicaoMoto.lat, lng: posicaoMoto.lng };
    }

    if (!motoMarkerRef.current) {
      const el = document.createElement('div');
      el.style.cssText = 'width:40px;height:40px;display:flex;align-items:center;justify-content:center;';
      el.style.cssText = 'width:46px;height:46px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 4px 8px rgba(2,6,23,0.65));';
      el.innerHTML = `
        <svg viewBox="0 0 46 46" width="46" height="46">
          <circle cx="23" cy="23" r="19" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
          <polygon points="23,9 33,31 23,25.5 13,31" fill="#0284c7"/>
        </svg>
      `;

      motoMarkerRef.current = new maplibregl.Marker({
        element: el,
        rotationAlignment: 'map',
        pitchAlignment: 'map',
      })
        .setLngLat([posicaoMoto.lng, posicaoMoto.lat])
        .setRotation(safeHeading)
        .addTo(map);
    }
  }, [posicaoMoto, safeHeading]);

  // Loop contínuo a 60fps para rotação nativa MapLibre (bearing + pitch 3D) e interpolação suave
  useEffect(() => {
    let rafId: number;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const alphaRot = 1 - Math.exp(-18 * dt);
      const alphaPos = 1 - Math.exp(-12 * dt);

      const diffAng = deltaAngularCurto(renderedHeadingRef.current, targetHeadingRef.current);
      if (Math.abs(diffAng) > 0.05) {
        renderedHeadingRef.current = (renderedHeadingRef.current + diffAng * alphaRot + 360) % 360;
      } else {
        renderedHeadingRef.current = targetHeadingRef.current;
      }

      const angAtual = renderedHeadingRef.current;
      const map = mapInstanceRef.current;
      const targetPos = targetPosRef.current;
      const currPos = renderedPosRef.current;

      if (map && targetPos && currPos && motoMarkerRef.current) {
        const dLat = targetPos.lat - currPos.lat;
        const dLng = targetPos.lng - currPos.lng;
        if (Math.abs(dLat) > 0.003 || Math.abs(dLng) > 0.003) {
          currPos.lat = targetPos.lat;
          currPos.lng = targetPos.lng;
        } else {
          currPos.lat += dLat * alphaPos;
          currPos.lng += dLng * alphaPos;
        }

        motoMarkerRef.current.setLngLat([currPos.lng, currPos.lat]);
        motoMarkerRef.current.setRotation(angAtual);

        if (seguirMotoRef.current) {
          const isFullMap = soMapaExpandidoRef.current;
          const is3D = modo3DRef.current;
          const minTargetZoom = isFullMap ? 17.7 : 17.1;
          const currentZoom = Number.isFinite(map.getZoom()) ? map.getZoom() : minTargetZoom;
          const targetZoom = isFullMap
            ? Math.max(currentZoom, 17.7)
            : Math.min(Math.max(currentZoom, 17.1), 17.6);
          const height = map.getContainer().clientHeight || 400;
          const isLandscape = (map.getContainer().clientWidth || 0) > height;
      const offsetTop = Math.round(height * (isFullMap ? (isLandscape ? 0.34 : 0.52) : 0.40));
          const targetPitch = !is3D ? 0 : modoHeadingUpRef.current ? (isFullMap ? 64 : 52) : isFullMap ? 45 : 28;

          map.jumpTo({
            center: [currPos.lng, currPos.lat],
            zoom: targetZoom,
            bearing: modoHeadingUpRef.current ? angAtual : 0,
            pitch: targetPitch,
            padding: { top: offsetTop, bottom: 0, left: 0, right: 0 },
          });
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden bg-slate-950">
      <div ref={mapContainerRef} className="w-full h-full min-h-[220px] z-0" />
    </div>
  );
};

export default FreeRideView;
