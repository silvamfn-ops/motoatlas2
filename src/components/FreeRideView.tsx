import React, { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import { LocalPonto, RotaCompleta } from '../services/routingService';
import { PONTOS_NEGROS_ANSR } from '../data/pontosNegrosPT';
import { RadarSINCRO } from '../data/radaresPT';
import { IncidenteTransito } from '../services/trafficService';
import {
  construirEstiloVetorialMapLibre,
  EstiloMapaTipo,
  PerspetivaMapaTipo,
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
  tomtomApiKey?: string;
  onSelectRota: (id: string) => void;
  onMapClick?: (lat: number, lng: number) => void;
  onMapLongPress?: (lat: number, lng: number) => void;
  pontoLongPressPendente?: { lat: number; lng: number } | null;
  layoutTrigger?: any;
  modoClaro?: boolean;
  estiloMapa?: EstiloMapaTipo;
  perspetivaMapa?: PerspetivaMapaTipo;
  mostrarPontosNegros?: boolean;
  mostrarRadares?: boolean;
  seguirMoto?: boolean;
  onUserDragMap?: () => void;
  offlineMapVersion?: number;
  soMapaExpandido?: boolean;
  modo3D?: boolean;
  corRotaFluorescente?: string;
  rotaComCongestionamento?: boolean;
  onRemoverRadarPessoal?: (id: string) => void;
  manobraFocada?: { lat: number; lng: number; instrucao: string; trigger: number } | null;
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
  tomtomApiKey = '',
  onSelectRota,
  onMapClick,
  onMapLongPress,
  pontoLongPressPendente = null,
  layoutTrigger,
  modoClaro = false,
  estiloMapa,
  perspetivaMapa = '3d_simples',
  mostrarPontosNegros = true,
  mostrarRadares = true,
  seguirMoto = false,
  onUserDragMap,
  offlineMapVersion = 0,
  soMapaExpandido = false,
  modo3D = true,
  corRotaFluorescente = 'auto',
  rotaComCongestionamento = false,
  onRemoverRadarPessoal,
  manobraFocada = null,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<maplibregl.Map | null>(null);
  const mapReadyRef = useRef<boolean>(false);
  const arquivoPMTilesEmUsoRef = useRef<string | null>(null);
  const motoMarkerRef = useRef<maplibregl.Marker | null>(null);
  const endpointMarkersRef = useRef<maplibregl.Marker[]>([]);
  const incidenteMarkersRef = useRef<maplibregl.Marker[]>([]);
  const pendingMarkerRef = useRef<maplibregl.Marker | null>(null);
  const maneuverFocusMarkerRef = useRef<maplibregl.Marker | null>(null);
  const longPressRingRef = useRef<HTMLDivElement | null>(null);
  const onMapLongPressRef = useRef(onMapLongPress);
  onMapLongPressRef.current = onMapLongPress;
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
  const perspetivaMapaRef = useRef<PerspetivaMapaTipo>(perspetivaMapa);

  // Refs de dados mais recentes para repor camadas após troca de estilo (Dia/Noite ou PMTiles)
  const latestDataRef = useRef({
    rotas,
    rotaAtivaId,
    listaRadares,
    mostrarRadares,
    mostrarPontosNegros,
    mostrarTransito,
    tomtomApiKey,
    onSelectRota,
    corRotaFluorescente,
    rotaComCongestionamento,
    onRemoverRadarPessoal,
  });
  latestDataRef.current = {
    rotas,
    rotaAtivaId,
    listaRadares,
    mostrarRadares,
    mostrarPontosNegros,
    mostrarTransito,
    tomtomApiKey,
    onSelectRota,
    corRotaFluorescente,
    rotaComCongestionamento,
    onRemoverRadarPessoal,
  };

  useEffect(() => {
    targetHeadingRef.current = safeHeading;
  }, [safeHeading]);

  useEffect(() => {
    perspetivaMapaRef.current = perspetivaMapa;
  }, [perspetivaMapa]);

  useEffect(() => {
    seguirMotoRef.current = seguirMoto;
    const map = mapInstanceRef.current;
    const currPos = renderedPosRef.current || targetPosRef.current;
    if (seguirMoto && map && currPos) {
      const isFullMap = soMapaExpandidoRef.current;
      const viewMode = perspetivaMapaRef.current;
      const height = map.getContainer().clientHeight || 400;
      const isLandscape = (map.getContainer().clientWidth || 0) > height;

      let targetZoom = isFullMap ? 17.7 : 17.1;
      let targetPitch = modoHeadingUpRef.current ? (isFullMap ? 64 : 52) : isFullMap ? 45 : 28;
      let offsetRatio = isFullMap ? (isLandscape ? 0.34 : 0.52) : 0.40;

      if (viewMode === '2d') {
        targetZoom = isFullMap ? 17.0 : 16.5;
        targetPitch = 0;
        offsetRatio = isFullMap ? (isLandscape ? 0.14 : 0.24) : 0.18;
      } else if (viewMode === 'bird_view') {
        targetZoom = isFullMap ? 16.4 : 15.9;
        targetPitch = modoHeadingUpRef.current ? (isFullMap ? 44 : 38) : 34;
        offsetRatio = isFullMap ? (isLandscape ? 0.26 : 0.40) : 0.30;
      } else if (viewMode === 'carta_militar') {
        targetZoom = isFullMap ? 15.8 : 15.3;
        targetPitch = 0;
        offsetRatio = isFullMap ? (isLandscape ? 0.12 : 0.20) : 0.14;
      }

      const offsetTop = Math.round(height * offsetRatio);
      map.jumpTo({
        center: [currPos.lng, currPos.lat],
        zoom: targetZoom,
        bearing: modoHeadingUpRef.current ? renderedHeadingRef.current : 0,
        pitch: targetPitch,
        padding: { top: offsetTop, bottom: 0, left: 0, right: 0 },
      });
    }
  }, [seguirMoto, soMapaExpandido, modoHeadingUp, modo3D, perspetivaMapa]);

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
    if (!map.getStyle()) return;
    try {

    const {
      rotas: rList,
      rotaAtivaId: rAtiva,
      listaRadares: radList,
      mostrarRadares: showRad,
      mostrarPontosNegros: showPn,
      mostrarTransito: showTraffic,
      tomtomApiKey: ttKey,
      corRotaFluorescente: corFluoPref,
      rotaComCongestionamento: rotaVermelhaTransito,
    } = latestDataRef.current;

    // 0. Camada de Trânsito nas Vias com Cores (Verde/Amarelo/Vermelho estilo Google Maps via TomTom Flow Tiles)
    const chaveTT = (ttKey || '').trim();
    if (showTraffic && chaveTT) {
      if (!map.getSource('tomtom-traffic-flow')) {
        map.addSource('tomtom-traffic-flow', {
          type: 'raster',
          tiles: [
            `https://api.tomtom.com/traffic/map/4/tile/flow/relative0/{z}/{x}/{y}.png?key=${encodeURIComponent(
              chaveTT
            )}&tileSize=256&thickness=10`,
          ],
          tileSize: 256,
          maxzoom: 18,
        });
      }
      if (!map.getLayer('tomtom-traffic-flow-layer')) {
        const beforeLayerId = map.getLayer('rotas-casing') ? 'rotas-casing' : undefined;
        map.addLayer(
          {
            id: 'tomtom-traffic-flow-layer',
            type: 'raster',
            source: 'tomtom-traffic-flow',
            paint: {
              'raster-opacity': 0.88,
              'raster-contrast': 0.12,
              'raster-saturation': 0.2,
            },
          },
          beforeLayerId
        );
      } else {
        map.setLayoutProperty('tomtom-traffic-flow-layer', 'visibility', 'visible');
      }
    } else if (map.getLayer('tomtom-traffic-flow-layer')) {
      map.setLayoutProperty('tomtom-traffic-flow-layer', 'visibility', 'none');
    }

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

    // 2. Rotas candidatas e rota ativa (contraste máximo sobre qualquer fundo de mapa)
    const rotasOrdenadas = [...rList].sort((a, b) =>
      a.id === rAtiva ? 1 : b.id === rAtiva ? -1 : 0
    );
    const rotasGeo: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: rotasOrdenadas.map((r) => {
        const isAtiva = r.id === rAtiva;
        // Quando há engarrafamento / trânsito intenso detetado na rota, passa a vermelho vivo (#ef4444)
        const cor = isAtiva
          ? rotaVermelhaTransito
            ? '#ef4444'
            : corFluoPref && corFluoPref !== 'auto'
            ? corFluoPref
            : r.tipoVia === 'sinuosa'
            ? '#ff2e93'
            : '#00f0ff'
          : '#94a3b8';
        return {
          type: 'Feature',
          properties: {
            id: r.id,
            ativa: isAtiva ? 1 : 0,
            cor,
            largura: isAtiva ? 9 : 3.5,
            opacidade: isAtiva ? 1 : 0.28,
          },
          geometry: {
            type: 'LineString',
            coordinates: r.coordenadas.map(([lat, lng]) => [lng, lat]),
          },
        };
      }),
    };

    // 2b. Segmento de aproximação final Off-Road (linha tracejada entre a última estrada e o ponto exato no terreno)
    const rotaAtivaObjLayer = rList.find((r) => r.id === rAtiva);
    const offRoadGeo: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: rotaAtivaObjLayer?.aproximacaoOffRoad
        ? [
            {
              type: 'Feature',
              properties: {},
              geometry: {
                type: 'LineString',
                coordinates: [
                  [
                    rotaAtivaObjLayer.aproximacaoOffRoad.pontoEstrada[1],
                    rotaAtivaObjLayer.aproximacaoOffRoad.pontoEstrada[0],
                  ],
                  [
                    rotaAtivaObjLayer.aproximacaoOffRoad.pontoDestino[1],
                    rotaAtivaObjLayer.aproximacaoOffRoad.pontoDestino[0],
                  ],
                ],
              },
            },
          ]
        : [],
    };

    if (!map.getSource('offroad-approach-source')) {
      map.addSource('offroad-approach-source', { type: 'geojson', data: offRoadGeo });
      map.addLayer({
        id: 'offroad-approach-casing',
        type: 'line',
        source: 'offroad-approach-source',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#020617',
          'line-width': 7,
          'line-opacity': 0.85,
        },
      });
      map.addLayer({
        id: 'offroad-approach-line',
        type: 'line',
        source: 'offroad-approach-source',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#f97316',
          'line-width': 4,
          'line-dasharray': [2, 2],
          'line-opacity': 0.98,
        },
      });
    } else {
      (map.getSource('offroad-approach-source') as maplibregl.GeoJSONSource).setData(offRoadGeo);
    }

    if (!map.getSource('rotas-source')) {
      map.addSource('rotas-source', { type: 'geojson', data: rotasGeo });
      map.addLayer({
        id: 'rotas-halo',
        type: 'line',
        source: 'rotas-source',
        filter: ['==', ['get', 'ativa'], 1],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#ffffff',
          'line-width': 15,
          'line-opacity': 0.94,
        },
      });
      map.addLayer({
        id: 'rotas-casing',
        type: 'line',
        source: 'rotas-source',
        filter: ['==', ['get', 'ativa'], 1],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#020617',
          'line-width': 12,
          'line-opacity': 0.96,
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
              id: rad.id,
              tipo: rad.tipo,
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
        const isPessoal = props.tipo === 'pessoal' && props.id;
        const container = document.createElement('div');
        container.style.fontFamily = 'sans-serif';
        container.style.minWidth = '185px';
        container.innerHTML = `
          <strong style="color:${isPessoal ? '#c084fc' : '#fbbf24'};">📷 ${
          isPessoal ? 'PONTO PESSOAL' : `RADAR (${props.via})`
        }</strong><br/>
          <span style="font-size:12px;">${props.local}</span><br/>
          <strong>Limite: ${props.limite} km/h</strong>
        `;
        const popup = new maplibregl.Popup({ offset: 12 }).setLngLat(e.lngLat);
        if (isPessoal) {
          const btnRemover = document.createElement('button');
          btnRemover.type = 'button';
          btnRemover.textContent = '🗑️ Remover marcação';
          btnRemover.style.cssText =
            'margin-top:8px;width:100%;padding:7px 10px;border-radius:8px;border:none;background:#e11d48;color:#fff;font-weight:800;font-size:12px;cursor:pointer;';
          btnRemover.onclick = () => {
            latestDataRef.current.onRemoverRadarPessoal?.(String(props.id));
            popup.remove();
          };
          container.appendChild(btnRemover);
        }
        popup.setDOMContent(container).addTo(map);
      });
    } else {
      (map.getSource('radares-source') as maplibregl.GeoJSONSource).setData(radaresGeo);
    }
    } catch {
      // Estilo ainda a inicializar; styledata/idle voltará a sincronizar automaticamente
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
        modo3D,
        estiloMapa,
        perspetivaMapa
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
        dragPan: true,
        dragRotate: true,
        touchZoomRotate: true,
        doubleClickZoom: true,
        scrollZoom: true,
      });
      map.dragPan.enable();
      map.touchZoomRotate.enable();
      map.doubleClickZoom.enable();

      map.on('load', () => {
        mapReadyRef.current = true;
        sincronizarCamadasVetoriais(map);
      });

      map.on('style.load', () => {
        mapReadyRef.current = true;
        sincronizarCamadasVetoriais(map);
      });

      map.on('styledata', () => {
        if (mapReadyRef.current) {
          sincronizarCamadasVetoriais(map);
        }
      });

      map.on('idle', () => {
        if (mapReadyRef.current) {
          sincronizarCamadasVetoriais(map);
        }
      });

      // Toque Longo (1 segundo = 1000ms) para marcar ponto exato no mapa (inclusive fora de estrada)
      // Cancela automaticamente se o dedo arrastar (> 10px) ou se houver pinch-zoom (2+ dedos)
      const canvasEl = map.getCanvasContainer();
      let lpTimer: number | null = null;
      let lpStartX = 0;
      let lpStartY = 0;

      const limparLongPress = () => {
        if (lpTimer !== null) {
          window.clearTimeout(lpTimer);
          lpTimer = null;
        }
        if (longPressRingRef.current) {
          longPressRingRef.current.style.opacity = '0';
          longPressRingRef.current.style.transform = 'translate(-50%, -50%) scale(0.6)';
        }
      };

      const iniciarLongPress = (clientX: number, clientY: number) => {
        limparLongPress();
        const rect = canvasEl.getBoundingClientRect();
        const relX = clientX - rect.left;
        const relY = clientY - rect.top;
        lpStartX = clientX;
        lpStartY = clientY;

        if (longPressRingRef.current) {
          longPressRingRef.current.style.left = `${relX}px`;
          longPressRingRef.current.style.top = `${relY}px`;
          longPressRingRef.current.style.opacity = '1';
          longPressRingRef.current.style.transform = 'translate(-50%, -50%) scale(1)';
        }

        lpTimer = window.setTimeout(() => {
          lpTimer = null;
          if (longPressRingRef.current) {
            longPressRingRef.current.style.opacity = '0';
          }
          const lngLat = map.unproject([relX, relY]);
          if (navigator.vibrate) {
            try {
              navigator.vibrate(45);
            } catch {}
          }
          onMapLongPressRef.current?.(lngLat.lat, lngLat.lng);
        }, 1000);
      };

      const onTouchStartLP = (ev: TouchEvent) => {
        if (ev.touches.length >= 2) {
          limparLongPress();
          // Ao abrir/fechar 2 dedos (pinch-zoom), liberta imediatamente o seguimento automático
          // para o utilizador ampliar livremente qualquer ponto do mapa sem o GPS puxar de volta.
          if (seguirMotoRef.current) {
            seguirMotoRef.current = false;
            onUserDragMap?.();
          }
          return;
        }
        if (ev.touches.length !== 1) {
          limparLongPress();
          return;
        }
        const t = ev.touches[0];
        iniciarLongPress(t.clientX, t.clientY);
      };

      const onTouchMoveLP = (ev: TouchEvent) => {
        if (ev.touches.length !== 1) {
          limparLongPress();
          return;
        }
        const t = ev.touches[0];
        if (Math.hypot(t.clientX - lpStartX, t.clientY - lpStartY) > 10) {
          limparLongPress();
        }
      };

      const onMouseDownLP = (ev: MouseEvent) => {
        if (ev.button !== 0) return;
        iniciarLongPress(ev.clientX, ev.clientY);
      };

      const onMouseMoveLP = (ev: MouseEvent) => {
        if (lpTimer !== null && Math.hypot(ev.clientX - lpStartX, ev.clientY - lpStartY) > 10) {
          limparLongPress();
        }
      };

      const rootContainerEl = mapContainerRef.current || canvasEl;
      rootContainerEl.addEventListener('touchstart', onTouchStartLP, { passive: true, capture: true });
      rootContainerEl.addEventListener('touchmove', onTouchMoveLP, { passive: true, capture: true });
      rootContainerEl.addEventListener('touchend', limparLongPress, { passive: true, capture: true });
      rootContainerEl.addEventListener('touchcancel', limparLongPress, { passive: true, capture: true });
      rootContainerEl.addEventListener('mousedown', onMouseDownLP, { capture: true });
      rootContainerEl.addEventListener('mousemove', onMouseMoveLP, { capture: true });
      rootContainerEl.addEventListener('mouseup', limparLongPress, { capture: true });
      rootContainerEl.addEventListener('mouseleave', limparLongPress, { capture: true });

      if (onMapClick) {
        map.on('click', (e) => {
          const features = map.queryRenderedFeatures(e.point, {
            layers: ['rotas-line', 'radares-circle', 'pontos-negros-circle'].filter((l) =>
              Boolean(map.getLayer(l))
            ),
          });
          if (features.length > 0) return;
          onMapClick(e.lngLat.lat, e.lngLat.lng);
        });
      }

      const libertarSeguimentoUsuario = () => {
        if (seguirMotoRef.current) {
          seguirMotoRef.current = false;
        }
        onUserDragMap?.();
      };

      map.on('dragstart', libertarSeguimentoUsuario);
      map.on('zoomstart', (ev: any) => {
        // Apenas liberta se o zoom tiver sido iniciado por gesto do utilizador (originalEvent presente)
        if (ev?.originalEvent) {
          libertarSeguimentoUsuario();
        }
      });
      map.on('rotatestart', (ev: any) => {
        if (ev?.originalEvent) {
          libertarSeguimentoUsuario();
        }
      });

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
    const novoEstilo = construirEstiloVetorialMapLibre(modoClaro, usarOffline, nomeArquivo, modo3D, estiloMapa, perspetivaMapa);
    map.setStyle(novoEstilo);
    map.once('styledata', () => {
      sincronizarCamadasVetoriais(map);
    });
    const reSyncTimer = window.setTimeout(() => {
      sincronizarCamadasVetoriais(map);
    }, 180);
    return () => window.clearTimeout(reSyncTimer);
  }, [modoClaro, estiloMapa, perspetivaMapa, offlineMapVersion, arquivoRegiaoAtual, modo3D]);

  useEffect(() => {
    const timer = setTimeout(() => {
      mapInstanceRef.current?.resize();
    }, 100);
    return () => clearTimeout(timer);
  }, [layoutTrigger, modoHeadingUp]);

  // Sincronizar camadas GeoJSON e trânsito nas vias (rotas, radares, pontos negros, fluxo TomTom)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReadyRef.current) return;
    sincronizarCamadasVetoriais(map);
  }, [rotas, rotaAtivaId, listaRadares, mostrarRadares, mostrarPontosNegros, mostrarTransito, tomtomApiKey, corRotaFluorescente]);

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
    if (mapInstanceRef.current && mapInstanceRef.current.isStyleLoaded()) {
      sincronizarCamadasVetoriais(mapInstanceRef.current);
    }
  }, [mostrarTransito, incidentesTransito, rotaComCongestionamento]);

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

  // Marcador tático pulsante para o ponto selecionado via toque longo (1s)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (pendingMarkerRef.current) {
      pendingMarkerRef.current.remove();
      pendingMarkerRef.current = null;
    }

    if (!pontoLongPressPendente) return;

    const el = document.createElement('div');
    el.style.cssText =
      'width:34px;height:34px;border-radius:9999px;background:rgba(249,115,22,0.22);border:3px solid #f97316;display:flex;align-items:center;justify-content:center;box-shadow:0 0 18px rgba(249,115,22,0.85);';
    el.innerHTML =
      '<div style="width:10px;height:10px;border-radius:9999px;background:#ffffff;border:2px solid #ea580c;"></div>';

    pendingMarkerRef.current = new maplibregl.Marker({ element: el })
      .setLngLat([pontoLongPressPendente.lng, pontoLongPressPendente.lat])
      .addTo(map);
  }, [pontoLongPressPendente]);

  // Destacar e centrar no mapa a próxima curva/manobra ao premir "Próx. Curva"
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (maneuverFocusMarkerRef.current) {
      maneuverFocusMarkerRef.current.remove();
      maneuverFocusMarkerRef.current = null;
    }

    if (!manobraFocada) return;

    const el = document.createElement('div');
    el.style.cssText =
      'display:flex;flex-direction:column;align-items:center;pointer-events:none;transform:translateY(-10px);';
    el.innerHTML = `
      <div style="background:rgba(2,6,23,0.92);color:#fde047;border:2px solid #facc15;border-radius:10px;padding:3px 8px;font-size:11px;font-weight:900;white-space:nowrap;max-width:210px;overflow:hidden;text-overflow:ellipsis;box-shadow:0 4px 14px rgba(0,0,0,0.85);margin-bottom:4px;">
        ↪ ${manobraFocada.instrucao}
      </div>
      <div style="width:36px;height:36px;border-radius:9999px;background:rgba(250,204,21,0.28);border:3px solid #facc15;display:flex;align-items:center;justify-content:center;box-shadow:0 0 22px rgba(250,204,21,0.95);">
        <div style="width:12px;height:12px;border-radius:9999px;background:#ffffff;border:2.5px solid #ca8a04;"></div>
      </div>
    `;

    maneuverFocusMarkerRef.current = new maplibregl.Marker({ element: el })
      .setLngLat([manobraFocada.lng, manobraFocada.lat])
      .addTo(map);

    map.easeTo({
      center: [manobraFocada.lng, manobraFocada.lat],
      zoom: Math.max(map.getZoom(), 16.2),
      duration: 550,
    });
  }, [manobraFocada]);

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
      el.style.cssText =
        'width:56px;height:56px;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:35;filter:drop-shadow(0 6px 12px rgba(2,6,23,0.82));';
      el.innerHTML = `
        <svg viewBox="0 0 56 56" width="56" height="56" style="overflow:visible;">
          <circle cx="28" cy="28" r="24" fill="#ffffff" stroke="#0284c7" stroke-width="3"/>
          <polygon points="28,10 40,38 28,31.5 16,38" fill="#0284c7" stroke="#0369a1" stroke-width="1.2" stroke-linejoin="round"/>
        </svg>
      `;

      motoMarkerRef.current = new maplibregl.Marker({
        element: el,
        anchor: 'center',
        rotationAlignment: 'map',
        pitchAlignment: 'viewport',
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
          const viewMode = perspetivaMapaRef.current;
          const height = map.getContainer().clientHeight || 400;
          const isLandscape = (map.getContainer().clientWidth || 0) > height;

          let minZ = isFullMap ? 17.7 : 17.1;
          let maxZ = isFullMap ? 18.4 : 17.6;
          let targetPitch = modoHeadingUpRef.current ? (isFullMap ? 64 : 52) : isFullMap ? 45 : 28;
          let offsetRatio = isFullMap ? (isLandscape ? 0.34 : 0.52) : 0.40;

          if (viewMode === '2d') {
            minZ = isFullMap ? 16.8 : 16.3;
            maxZ = 17.6;
            targetPitch = 0;
            offsetRatio = isFullMap ? (isLandscape ? 0.14 : 0.24) : 0.18;
          } else if (viewMode === 'bird_view') {
            minZ = isFullMap ? 16.2 : 15.7;
            maxZ = 17.0;
            targetPitch = modoHeadingUpRef.current ? (isFullMap ? 44 : 38) : 34;
            offsetRatio = isFullMap ? (isLandscape ? 0.26 : 0.40) : 0.30;
          } else if (viewMode === 'carta_militar') {
            minZ = isFullMap ? 15.4 : 15.0;
            maxZ = 16.5;
            targetPitch = 0;
            offsetRatio = isFullMap ? (isLandscape ? 0.12 : 0.20) : 0.14;
          }

          const currentZoom = Number.isFinite(map.getZoom()) ? map.getZoom() : minZ;
          const targetZoom = Math.min(Math.max(currentZoom, minZ), maxZ);
          const offsetTop = Math.round(height * offsetRatio);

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
      {/* Indicador visual tático no dedo durante o toque longo de 1 segundo */}
      <div
        ref={longPressRingRef}
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: '64px',
          height: '64px',
          opacity: 0,
          transform: 'translate(-50%, -50%) scale(0.6)',
          transition: 'opacity 140ms ease-out, transform 1000ms cubic-bezier(0.16, 1, 0.3, 1)',
          pointerEvents: 'none',
          zIndex: 1200,
        }}
        className="rounded-full border-4 border-amber-400 bg-amber-400/20 shadow-[0_0_24px_rgba(251,191,36,0.75)] flex items-center justify-center"
      >
        <div className="w-2.5 h-2.5 rounded-full bg-white border-2 border-amber-500" />
      </div>
    </div>
  );
};

export default FreeRideView;
