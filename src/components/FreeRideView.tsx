import React, { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { LocalPonto, RotaCompleta } from '../services/routingService';
import { RadarSINCRO } from '../data/radaresPT';
import { PontoNegroANSR } from '../data/pontosNegrosPT';
import { IncidenteTransito } from '../services/trafficService';
import {
  criarEstiloOfflinePMTiles,
  obterRegioesOfflineGuardadas,
  PerspetivaMapaTipo,
  selecionarMelhorRegiaoParaCoordenada,
} from '../services/offlineVectorMapService';

interface FreeRideViewProps {
  origem: LocalPonto | null;
  destino: LocalPonto | null;
  paragemIntermedia?: LocalPonto | null;
  rotas: RotaCompleta[];
  rotaSelecionadaId?: string;
  emNavegacao?: boolean;
  modoConducaoLivre?: boolean;
  posicaoAtual: { lat: number; lng: number } | null;
  headingGraus?: number;
  modoHeadingUp?: boolean;
  seguirMoto?: boolean;
  recenterTrigger?: number;
  onUserInteractedMap?: () => void;
  modoDia?: boolean;
  modo3D?: boolean;
  perspetivaMapa?: PerspetivaMapaTipo;
  offlineMapVersion?: number;
  corRotaFluorescente?: string;
  radaresAtivos?: RadarSINCRO[];
  onRemoverRadarPessoal?: (id: string) => void;
  pontosNegrosAtivos?: PontoNegroANSR[];
  incidentesAtivos?: IncidenteTransito[];
  manobraFocada?: {
    lat: number;
    lng: number;
    instrucao: string;
    trigger: number;
  } | null;
  onSelectRota: (id: string) => void;
  onMapClick: (lat: number, lng: number) => void;
  onMapLongPress?: (lat: number, lng: number) => void;
}

const STYLE_DARK_ONLINE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    'carto-dark': {
      type: 'raster',
      tiles: [
        'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
        'https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
        'https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
      ],
      tileSize: 256,
      attribution: '© OpenStreetMap • © CARTO',
    },
  },
  layers: [
    {
      id: 'carto-dark-layer',
      type: 'raster',
      source: 'carto-dark',
      minzoom: 0,
      maxzoom: 20,
    },
  ],
};

const STYLE_LIGHT_ONLINE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    'osm-light': {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [
    {
      id: 'osm-light-layer',
      type: 'raster',
      source: 'osm-light',
      minzoom: 0,
      maxzoom: 19,
    },
  ],
};

const STYLE_MILITAR_ONLINE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    'opentopo-militar': {
      type: 'raster',
      tiles: [
        'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
        'https://b.tile.opentopomap.org/{z}/{x}/{y}.png',
        'https://c.tile.opentopomap.org/{z}/{x}/{y}.png',
      ],
      tileSize: 256,
      attribution: '© OpenStreetMap • SRTM • © OpenTopoMap (Carta Topográfica)',
    },
  },
  layers: [
    {
      id: 'opentopo-militar-layer',
      type: 'raster',
      source: 'opentopo-militar',
      minzoom: 0,
      maxzoom: 17,
    },
  ],
};

function calcularBearing(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const dLng = toRad(lng2 - lng1);
  const y = Math.sin(dLng) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function getZoomAlvoPorPerspetiva(
  perspetiva: PerspetivaMapaTipo,
  emNavegacao: boolean,
  modoConducaoLivre: boolean
): number {
  if (perspetiva === 'bird_view') {
    return emNavegacao ? 15.2 : modoConducaoLivre ? 14.5 : 13.8;
  }
  if (perspetiva === 'carta_militar') {
    return emNavegacao ? 14.8 : modoConducaoLivre ? 14.2 : 13.5;
  }
  return emNavegacao ? 16.6 : modoConducaoLivre ? 15.8 : 14.5;
}

function getPitchAlvoPorPerspetiva(
  perspetiva: PerspetivaMapaTipo,
  emNavegacao: boolean,
  modoConducaoLivre: boolean
): number {
  if (perspetiva === '2d' || perspetiva === 'carta_militar') return 0;
  if (perspetiva === 'bird_view') {
    return emNavegacao || modoConducaoLivre ? 66 : 58;
  }
  // 3d_simples
  return emNavegacao || modoConducaoLivre ? 54 : 42;
}

export const FreeRideView: React.FC<FreeRideViewProps> = ({
  origem,
  destino,
  paragemIntermedia,
  rotas,
  rotaSelecionadaId,
  emNavegacao = false,
  modoConducaoLivre = false,
  posicaoAtual,
  headingGraus = 0,
  modoHeadingUp = true,
  seguirMoto = true,
  recenterTrigger = 0,
  onUserInteractedMap,
  modoDia = false,
  modo3D = true,
  perspetivaMapa,
  offlineMapVersion = 0,
  corRotaFluorescente = 'auto',
  radaresAtivos = [],
  onRemoverRadarPessoal,
  pontosNegrosAtivos = [],
  incidentesAtivos = [],
  manobraFocada = null,
  onSelectRota,
  onMapClick,
  onMapLongPress,
}) => {
  const perspetivaEfetiva: PerspetivaMapaTipo =
    perspetivaMapa || (modo3D ? '3d_simples' : '2d');
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [regiaoOfflineAtivaId, setRegiaoOfflineAtivaId] = useState<string | null>(null);
  const estiloChaveAtualRef = useRef<string>('');
  const [longPressIndicador, setLongPressIndicador] = useState<{ x: number; y: number } | null>(null);

  const motoMarkerRef = useRef<maplibregl.Marker | null>(null);
  const origemMarkerRef = useRef<maplibregl.Marker | null>(null);
  const destinoMarkerRef = useRef<maplibregl.Marker | null>(null);
  const paragemMarkerRef = useRef<maplibregl.Marker | null>(null);
  const manobraFocadaMarkerRef = useRef<maplibregl.Marker | null>(null);
  const extraMarkersRef = useRef<maplibregl.Marker[]>([]);

  const onMapClickRef = useRef(onMapClick);
  const onMapLongPressRef = useRef(onMapLongPress);
  const onSelectRotaRef = useRef(onSelectRota);
  const onUserInteractedMapRef = useRef(onUserInteractedMap);
  useEffect(() => {
    onMapClickRef.current = onMapClick;
    onMapLongPressRef.current = onMapLongPress;
    onSelectRotaRef.current = onSelectRota;
    onUserInteractedMapRef.current = onUserInteractedMap;
  }, [onMapClick, onMapLongPress, onSelectRota, onUserInteractedMap]);

  const construirEstiloMapa = (
    dia: boolean,
    perspetiva: PerspetivaMapaTipo,
    regiaoId: string | null
  ): maplibregl.StyleSpecification => {
    if (regiaoId) {
      return criarEstiloOfflinePMTiles(regiaoId, dia, perspetiva);
    }
    if (perspetiva === 'carta_militar') return STYLE_MILITAR_ONLINE;
    return dia ? STYLE_LIGHT_ONLINE : STYLE_DARK_ONLINE;
  };

  // Inicializar o mapa MapLibre GL
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const regioes = obterRegioesOfflineGuardadas();
    const melhorRegiao = selecionarMelhorRegiaoParaCoordenada(
      posicaoAtual?.lat ?? origem?.lat ?? 38.7845,
      posicaoAtual?.lng ?? origem?.lng ?? -9.3358,
      regioes
    );
    const inicialRegiaoId = melhorRegiao?.id || null;
    setRegiaoOfflineAtivaId(inicialRegiaoId);

    const estiloInicial = construirEstiloMapa(modoDia, perspetivaEfetiva, inicialRegiaoId);
    estiloChaveAtualRef.current = `${modoDia ? 'dia' : 'noite'}_${perspetivaEfetiva}_${inicialRegiaoId || 'online'}_${offlineMapVersion}`;

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: estiloInicial,
      center: [
        posicaoAtual?.lng ?? origem?.lng ?? -9.3358,
        posicaoAtual?.lat ?? origem?.lat ?? 38.7845,
      ],
      zoom: 14.5,
      pitch: getPitchAlvoPorPerspetiva(perspetivaEfetiva, emNavegacao, modoConducaoLivre),
      bearing: 0,
      maxPitch: 75,
      attributionControl: false,
    });

    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');

    map.on('load', () => {
      setMapReady(true);
    });

    // Quando o condutor arrasta ou roda o mapa manualmente, pausa o auto-centrar
    map.on('dragstart', (e) => {
      if (e.originalEvent) {
        onUserInteractedMapRef.current?.();
      }
    });
    map.on('rotatestart', (e) => {
      if (e.originalEvent) {
        onUserInteractedMapRef.current?.();
      }
    });

    map.on('click', (e) => {
      onMapClickRef.current(e.lngLat.lat, e.lngLat.lng);
    });

    // Suporte a toque longo (3 segundos) no ecrã tátil ou rato para marcar ponto no mapa
    let longPressTimer: number | null = null;
    let startTouchPos: { x: number; y: number } | null = null;

    const cancelarLongPress = () => {
      if (longPressTimer !== null) {
        window.clearTimeout(longPressTimer);
        longPressTimer = null;
      }
      startTouchPos = null;
      setLongPressIndicador(null);
    };

    const containerEl = map.getContainer();
    const handleTouchStart = (ev: TouchEvent) => {
      if (ev.touches.length !== 1) {
        cancelarLongPress();
        return;
      }
      const rect = containerEl.getBoundingClientRect();
      const x = ev.touches[0].clientX - rect.left;
      const y = ev.touches[0].clientY - rect.top;
      startTouchPos = { x, y };
      setLongPressIndicador({ x, y });
      longPressTimer = window.setTimeout(() => {
        const lngLat = map.unproject([x, y]);
        setLongPressIndicador(null);
        onMapLongPressRef.current?.(lngLat.lat, lngLat.lng);
        longPressTimer = null;
      }, 3000);
    };

    const handleTouchMove = (ev: TouchEvent) => {
      if (!startTouchPos || ev.touches.length !== 1) {
        cancelarLongPress();
        return;
      }
      const rect = containerEl.getBoundingClientRect();
      const x = ev.touches[0].clientX - rect.left;
      const y = ev.touches[0].clientY - rect.top;
      if (Math.hypot(x - startTouchPos.x, y - startTouchPos.y) > 14) {
        cancelarLongPress();
      }
    };

    containerEl.addEventListener('touchstart', handleTouchStart, { passive: true });
    containerEl.addEventListener('touchmove', handleTouchMove, { passive: true });
    containerEl.addEventListener('touchend', cancelarLongPress);
    containerEl.addEventListener('touchcancel', cancelarLongPress);

    map.on('contextmenu', (e) => {
      e.preventDefault();
      onMapLongPressRef.current?.(e.lngLat.lat, e.lngLat.lng);
    });

    mapRef.current = map;

    return () => {
      containerEl.removeEventListener('touchstart', handleTouchStart);
      containerEl.removeEventListener('touchmove', handleTouchMove);
      containerEl.removeEventListener('touchend', cancelarLongPress);
      containerEl.removeEventListener('touchcancel', cancelarLongPress);
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, []);

  // Redimensionar automaticamente o canvas WebGL quando o painel lateral abre/fecha ou roda o telemóvel
  useEffect(() => {
    const map = mapRef.current;
    const el = mapContainerRef.current;
    if (!map || !el) return;

    const ro = new ResizeObserver(() => {
      map.resize();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Troca automática da região PMTiles conforme o GPS da mota cruza fronteiras (ex: PT -> Andaluzia)
  useEffect(() => {
    const regioes = obterRegioesOfflineGuardadas();
    const alvo = posicaoAtual || destino || origem;
    const melhor = selecionarMelhorRegiaoParaCoordenada(
      alvo?.lat ?? 38.7845,
      alvo?.lng ?? -9.3358,
      regioes
    );
    const novoId = melhor?.id || null;
    if (novoId !== regiaoOfflineAtivaId) {
      setRegiaoOfflineAtivaId(novoId);
    }
  }, [posicaoAtual?.lat, posicaoAtual?.lng, destino?.lat, destino?.lng, offlineMapVersion]);

  // Alternar estilo do mapa (Dia / Noite / 4 Vistas / Região Offline PMTiles) sem destruir a câmara
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const novaChave = `${modoDia ? 'dia' : 'noite'}_${perspetivaEfetiva}_${regiaoOfflineAtivaId || 'online'}_${offlineMapVersion}`;
    if (estiloChaveAtualRef.current === novaChave) return;
    estiloChaveAtualRef.current = novaChave;

    setMapReady(false);
    map.setStyle(construirEstiloMapa(modoDia, perspetivaEfetiva, regiaoOfflineAtivaId));
    map.once('styledata', () => {
      setMapReady(true);
    });
  }, [modoDia, perspetivaEfetiva, regiaoOfflineAtivaId, offlineMapVersion]);

  // Ajustar inclinação (2D vs 3D Simples vs Bird View vs Carta Militar)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({
      pitch: getPitchAlvoPorPerspetiva(perspetivaEfetiva, emNavegacao, modoConducaoLivre),
      zoom: getZoomAlvoPorPerspetiva(perspetivaEfetiva, emNavegacao, modoConducaoLivre),
      duration: 500,
    });
  }, [perspetivaEfetiva]);

  // Focar suavemente o mapa numa manobra específica quando o piloto toca na caixa de instruções
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !manobraFocada) return;

    if (manobraFocadaMarkerRef.current) {
      manobraFocadaMarkerRef.current.remove();
      manobraFocadaMarkerRef.current = null;
    }

    const el = document.createElement('div');
    el.innerHTML = `<div style="position:relative;display:flex;align-items:center;justify-content:center;width:44px;height:44px;">
      <div style="position:absolute;inset:0;border-radius:9999px;background:rgba(56,189,248,0.35);border:2px solid #38bdf8;animation:ping 1.2s cubic-bezier(0,0,0.2,1) infinite;"></div>
      <div style="width:20px;height:20px;border-radius:9999px;background:#0ea5e9;border:3px solid #ffffff;box-shadow:0 0 16px rgba(14,165,233,0.95);"></div>
    </div>`;

    manobraFocadaMarkerRef.current = new maplibregl.Marker({ element: el, anchor: 'center' })
      .setLngLat([manobraFocada.lng, manobraFocada.lat])
      .addTo(map);

    map.easeTo({
      center: [manobraFocada.lng, manobraFocada.lat],
      zoom: Math.max(map.getZoom(), 16.2),
      duration: 550,
    });

    const timer = window.setTimeout(() => {
      if (manobraFocadaMarkerRef.current) {
        manobraFocadaMarkerRef.current.remove();
        manobraFocadaMarkerRef.current = null;
      }
    }, 6500);

    return () => {
      window.clearTimeout(timer);
    };
  }, [manobraFocada?.trigger]);

  // Desenhar rotas vetoriais de alto contraste + Edifícios 3D suaves em navegação
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    // Limpar camadas anteriores de rotas
    const style = map.getStyle();
    if (style && style.layers) {
      for (const layer of style.layers) {
        if (layer.id.startsWith('motoatlas-route-')) {
          if (map.getLayer(layer.id)) map.removeLayer(layer.id);
        }
      }
    }
    if (style && style.sources) {
      for (const srcId of Object.keys(style.sources)) {
        if (srcId.startsWith('motoatlas-route-src-')) {
          if (map.getSource(srcId)) map.removeSource(srcId);
        }
      }
    }

    if (rotas.length === 0) return;

    // Ordenar para que a rota selecionada fique sempre por cima das alternativas
    const rotasOrdenadas = [...rotas].sort((a, b) => {
      if (a.id === rotaSelecionadaId) return 1;
      if (b.id === rotaSelecionadaId) return -1;
      return 0;
    });

    rotasOrdenadas.forEach((rota) => {
      const selecionada = rota.id === rotaSelecionadaId;
      const temCorPersonalizada =
        typeof corRotaFluorescente === 'string' &&
        corRotaFluorescente !== 'auto' &&
        corRotaFluorescente.startsWith('#');

      const corPrincipal = temCorPersonalizada
        ? corRotaFluorescente
        : rota.tipoVia === 'sinuosa'
        ? '#ff2e93' // Rosa Néon Fluorescente
        : rota.tipoVia === 'sem_portagens'
        ? '#39ff14' // Verde Lima Fluorescente
        : '#00f0ff'; // Ciano Elétrico Fluorescente

      const corGlow = temCorPersonalizada
        ? corRotaFluorescente
        : rota.tipoVia === 'sinuosa'
        ? '#f43f5e'
        : rota.tipoVia === 'sem_portagens'
        ? '#10b981'
        : '#0284c7';

      const geojsonCoords = rota.coordenadas.map((c) => [c[1], c[0]]);
      const srcId = `motoatlas-route-src-${rota.id}`;
      const casingId = `motoatlas-route-casing-${rota.id}`;
      const glowId = `motoatlas-route-glow-${rota.id}`;
      const lineId = `motoatlas-route-line-${rota.id}`;

      map.addSource(srcId, {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: { rotaId: rota.id },
          geometry: {
            type: 'LineString',
            coordinates: geojsonCoords,
          },
        },
      });

      // Borda escura exterior para destacar a rota em qualquer fundo (dia ou noite)
      map.addLayer({
        id: casingId,
        type: 'line',
        source: srcId,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': modoDia ? '#020617' : '#000000',
          'line-width': selecionada ? 14 : 7,
          'line-opacity': selecionada ? 0.95 : 0.45,
        },
      });

      // Aura Néon Fluorescente exterior para visibilidade instantânea ao sol ou à noite
      if (selecionada) {
        map.addLayer({
          id: glowId,
          type: 'line',
          source: srcId,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': corGlow,
            'line-width': 22,
            'line-blur': 10,
            'line-opacity': modoDia ? 0.48 : 0.72,
          },
        });
      }

      // Linha central vibrante fluorescente
      map.addLayer({
        id: lineId,
        type: 'line',
        source: srcId,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': corPrincipal,
          'line-width': selecionada ? 8.5 : 4.5,
          'line-opacity': selecionada ? 1 : 0.55,
        },
      });

      // Clicar na rota alternativa seleciona-a
      map.on('click', lineId, () => {
        onSelectRotaRef.current(rota.id);
      });
      map.on('mouseenter', lineId, () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', lineId, () => {
        map.getCanvas().style.cursor = '';
      });
    });

    // Ajustar enquadramento (fitBounds) apenas quando em pré-visualização da rota
    if (!emNavegacao && !modoConducaoLivre) {
      const rotaAtiva = rotas.find((r) => r.id === rotaSelecionadaId) || rotas[0];
      if (rotaAtiva && rotaAtiva.coordenadas.length > 1) {
        const bounds = new maplibregl.LngLatBounds();
        for (const c of rotaAtiva.coordenadas) {
          bounds.extend([c[1], c[0]]);
        }
        map.fitBounds(bounds, {
          padding: { top: 60, bottom: 70, left: 45, right: 45 },
          pitch: perspetivaEfetiva === 'bird_view' ? 50 : perspetivaEfetiva === '3d_simples' ? 35 : 0,
          bearing: 0,
          duration: 650,
        });
      }
    }
  }, [rotas, rotaSelecionadaId, emNavegacao, modoConducaoLivre, modoDia, perspetivaEfetiva, corRotaFluorescente, mapReady]);

  // Atualizar marcadores (Origem, Paragem, Destino, Radares, ANSR, Trânsito)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (origemMarkerRef.current) {
      origemMarkerRef.current.remove();
      origemMarkerRef.current = null;
    }
    if (destinoMarkerRef.current) {
      destinoMarkerRef.current.remove();
      destinoMarkerRef.current = null;
    }
    if (paragemMarkerRef.current) {
      paragemMarkerRef.current.remove();
      paragemMarkerRef.current = null;
    }
    for (const m of extraMarkersRef.current) {
      m.remove();
    }
    extraMarkersRef.current = [];

    if (origem) {
      const el = document.createElement('div');
      el.innerHTML = `<div style="background:#059669;color:#ffffff;font-weight:900;font-size:11px;padding:3px 7px;border-radius:999px;border:2px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.65);white-space:nowrap;">A</div>`;
      origemMarkerRef.current = new maplibregl.Marker({ element: el })
        .setLngLat([origem.lng, origem.lat])
        .addTo(map);
    }

    if (paragemIntermedia) {
      const el = document.createElement('div');
      el.innerHTML = `<div style="background:#0284c7;color:#ffffff;font-weight:900;font-size:11px;padding:3px 7px;border-radius:999px;border:2px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.65);white-space:nowrap;">☕ Paragem</div>`;
      paragemMarkerRef.current = new maplibregl.Marker({ element: el })
        .setLngLat([paragemIntermedia.lng, paragemIntermedia.lat])
        .addTo(map);
    }

    if (destino) {
      const el = document.createElement('div');
      el.innerHTML = `<div style="background:#e11d48;color:#ffffff;font-weight:900;font-size:11px;padding:3px 7px;border-radius:999px;border:2px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.65);white-space:nowrap;">B • ${destino.nome}</div>`;
      destinoMarkerRef.current = new maplibregl.Marker({ element: el })
        .setLngLat([destino.lng, destino.lat])
        .addTo(map);
    }

    radaresAtivos.forEach((rad) => {
      const ehPessoal = rad.tipo === 'pessoal';
      const corFundo = ehPessoal ? '#9333ea' : '#f59e0b';
      const corTexto = ehPessoal ? '#ffffff' : '#0f172a';
      const el = document.createElement('div');
      el.innerHTML = `<div title="${rad.via} (${rad.local}) - Limite ${rad.limiteKmh} km/h${
        ehPessoal ? ' (Toca para remover)' : ''
      }" style="background:${corFundo};color:${corTexto};font-weight:900;font-size:10px;padding:2px 6px;border-radius:8px;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.65);cursor:${
        ehPessoal ? 'pointer' : 'default'
      };">${ehPessoal ? '📌' : '📷'} ${rad.limiteKmh}</div>`;

      if (ehPessoal && onRemoverRadarPessoal) {
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          onRemoverRadarPessoal(rad.id);
        });
      }

      const mk = new maplibregl.Marker({ element: el }).setLngLat([rad.lng, rad.lat]).addTo(map);
      extraMarkersRef.current.push(mk);
    });

    pontosNegrosAtivos.forEach((pn) => {
      const el = document.createElement('div');
      el.innerHTML = `<div title="Ponto Negro ANSR: ${pn.via}" style="background:#dc2626;color:#ffffff;font-weight:900;font-size:10px;padding:2px 6px;border-radius:8px;border:2px solid #fef08a;box-shadow:0 2px 6px rgba(0,0,0,0.65);">⚠️ ANSR</div>`;
      const mk = new maplibregl.Marker({ element: el }).setLngLat([pn.lng, pn.lat]).addTo(map);
      extraMarkersRef.current.push(mk);
    });

    incidentesAtivos.forEach((inc) => {
      const icone =
        inc.tipo === 'acidente'
          ? '💥'
          : inc.tipo === 'estrada_cortada'
          ? '⛔'
          : inc.tipo === 'obras'
          ? '🚧'
          : '🐢';
      const el = document.createElement('div');
      el.innerHTML = `<div title="${inc.titulo} (${inc.via}): ${inc.descricao}" style="background:#ea580c;color:#ffffff;font-weight:900;font-size:10px;padding:2px 6px;border-radius:8px;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.65);">${icone}</div>`;
      const mk = new maplibregl.Marker({ element: el }).setLngLat([inc.lng, inc.lat]).addTo(map);
      extraMarkersRef.current.push(mk);
    });
  }, [
    origem,
    destino,
    paragemIntermedia,
    radaresAtivos,
    onRemoverRadarPessoal,
    pontosNegrosAtivos,
    incidentesAtivos,
  ]);

  // Atualizar Cursor da Mota & Câmara 3D Heading-Up suave (estilo Waze / TomTom Rider)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !posicaoAtual) return;

    // Determinar o rumo mais preciso (sensor GPS ou direção do próximo segmento da rota)
    let rumoEfetivo = headingGraus;
    if (rumoEfetivo === 0 && rotas.length > 0 && rotaSelecionadaId) {
      const rAtiva = rotas.find((r) => r.id === rotaSelecionadaId);
      if (rAtiva && rAtiva.coordenadas.length > 1) {
        rumoEfetivo = calcularBearing(
          rAtiva.coordenadas[0][0],
          rAtiva.coordenadas[0][1],
          rAtiva.coordenadas[1][0],
          rAtiva.coordenadas[1][1]
        );
      }
    }

    // Criar ou atualizar o marcador 3D da Mota
    if (!motoMarkerRef.current) {
      const el = document.createElement('div');
      el.className = 'motoatlas-bike-puck';
      el.innerHTML = `
        <div style="width:52px;height:52px;display:flex;align-items:center;justify-content:center;position:relative;">
          <div style="position:absolute;inset:2px;border-radius:9999px;background:radial-gradient(circle, rgba(56,189,248,0.42) 0%, rgba(56,189,248,0) 72%);"></div>
          <svg width="42" height="42" viewBox="0 0 42 42" style="filter:drop-shadow(0 4px 8px rgba(0,0,0,0.75));">
            <polygon points="21,3 36,35 21,28 6,35" fill="#0ea5e9" stroke="#ffffff" stroke-width="2.6" stroke-linejoin="round" />
            <polygon points="21,7 31,31 21,26" fill="#38bdf8" opacity="0.85" />
          </svg>
        </div>
      `;
      motoMarkerRef.current = new maplibregl.Marker({
        element: el,
        rotationAlignment: 'map',
        pitchAlignment: 'map',
      })
        .setLngLat([posicaoAtual.lng, posicaoAtual.lat])
        .setRotation(rumoEfetivo)
        .addTo(map);
    } else {
      motoMarkerRef.current.setLngLat([posicaoAtual.lng, posicaoAtual.lat]);
      motoMarkerRef.current.setRotation(rumoEfetivo);
    }

    // Seguir a moto no mapa (Modo Heading-Up em navegação ou condução livre)
    if (seguirMoto) {
      const emMovimentoAtivo = emNavegacao || modoConducaoLivre;
      const bearingAlvo = emMovimentoAtivo && modoHeadingUp ? rumoEfetivo : 0;
      const pitchAlvo = getPitchAlvoPorPerspetiva(
        perspetivaEfetiva,
        emNavegacao,
        modoConducaoLivre
      );
      const zoomAlvo = getZoomAlvoPorPerspetiva(
        perspetivaEfetiva,
        emNavegacao,
        modoConducaoLivre
      );

      map.easeTo({
        center: [posicaoAtual.lng, posicaoAtual.lat],
        bearing: bearingAlvo,
        pitch: pitchAlvo,
        zoom: zoomAlvo,
        // Desloca a mota ligeiramente para o terço inferior do ecrã em navegação para ver mais estrada à frente
        padding: emMovimentoAtivo
          ? { top: 140, bottom: 20, left: 0, right: 0 }
          : { top: 0, bottom: 0, left: 0, right: 0 },
        duration: 420,
        easing: (t) => t,
      });
    }
  }, [
    posicaoAtual,
    headingGraus,
    modoHeadingUp,
    seguirMoto,
    recenterTrigger,
    emNavegacao,
    modoConducaoLivre,
    perspetivaEfetiva,
    rotas,
    rotaSelecionadaId,
  ]);

  return (
    <div className="relative w-full h-full z-0">
      <div ref={mapContainerRef} className="w-full h-full" />
      {longPressIndicador && (
        <div
          style={{ left: longPressIndicador.x, top: longPressIndicador.y }}
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 z-[1150] flex flex-col items-center"
        >
          <div className="w-16 h-16 rounded-full border-4 border-amber-400 bg-amber-400/20 animate-ping" />
          <span className="mt-1 px-2 py-0.5 rounded-full bg-slate-950/90 border border-amber-400 text-[10px] font-black text-amber-300 whitespace-nowrap shadow-lg">
            A marcar ponto (3s)...
          </span>
        </div>
      )}
    </div>
  );
};
