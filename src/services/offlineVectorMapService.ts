import { Protocol } from 'pmtiles';
import type { StyleSpecification } from 'maplibre-gl';

export type EstiloMapaTipo = 'dia' | 'noite';
export type PerspetivaMapaTipo = '2d' | '3d_simples' | 'bird_view' | 'carta_militar';

export interface RegiaoOfflinePMTiles {
  id: string;
  nomeRegiao: string;
  nomeFicheiro: string;
  tamanhoBytes: number;
  dataImportacao: string;
  bounds?: [number, number, number, number]; // [minLng, minLat, maxLng, maxLat]
}

export interface RegiaoPresetCatalogo {
  id: string;
  nome: string;
  descricao: string;
  tamanhoEstimado: string;
  bboxCmd: string;
  bounds: [number, number, number, number];
}

const DB_NAME = 'MotoAtlasOfflineMapsDB';
const STORE_NAME = 'pmtiles_files';
const META_LIST_KEY = 'motoatlas_pmtiles_regions_v2';
const LEGACY_META_KEY = 'motoatlas_pmtiles_meta';
const CATALOG_URLS_KEY = 'motoatlas_pmtiles_catalog_urls_v1';

// Catálogo regional Ibérico / Sul de França com caixas geográficas reais para detecção automática por GPS
export const REGIOES_IBERIA_PRESETS: RegiaoPresetCatalogo[] = [
  {
    id: 'portugal',
    nome: 'Portugal Continental',
    descricao: 'Todo o território de Portugal Continental (Minho ao Algarve)',
    tamanhoEstimado: '~380 MB',
    bboxCmd: '--bbox=-9.60,36.90,-6.10,42.20',
    bounds: [-9.6, 36.9, -6.1, 42.2],
  },
  {
    id: 'andaluzia',
    nome: 'Andaluzia (Espanha)',
    descricao: 'Córdoba, Sevilha, Granada, Ronda, Málaga, Jaén e serras andaluzas',
    tamanhoEstimado: '~420 MB',
    bboxCmd: '--bbox=-7.60,35.95,-1.60,38.75',
    bounds: [-7.6, 35.95, -1.6, 38.75],
  },
  {
    id: 'extremadura',
    nome: 'Extremadura & Castela-Leão',
    descricao: 'Zafra, Mérida, Cáceres, Salamanca, Serra de Gredos e Picos da Europa',
    tamanhoEstimado: '~490 MB',
    bboxCmd: '--bbox=-7.60,37.90,-2.00,43.20',
    bounds: [-7.6, 37.9, -2.0, 43.2],
  },
  {
    id: 'galiza_asturias',
    nome: 'Galiza & Astúrias',
    descricao: 'Vigo, Santiago, Corunha, Lugo, Oviedo e costa cantábrica',
    tamanhoEstimado: '~350 MB',
    bboxCmd: '--bbox=-9.35,41.80,-4.45,43.85',
    bounds: [-9.35, 41.8, -4.45, 43.85],
  },
  {
    id: 'pirineus_franca',
    nome: 'Pirinéus & Sul de França',
    descricao: 'Aragão, Navarra, Catalunha Norte, Andorra e Pirenéus Atlânticos',
    tamanhoEstimado: '~520 MB',
    bboxCmd: '--bbox=-2.20,41.30,3.40,43.65',
    bounds: [-2.2, 41.3, 3.4, 43.65],
  },
];

let protocolInstance: Protocol | null = null;
let protocolRegistered = false;
const blobsEmMemoria = new Map<string, Blob>();

function abrirDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function guardarBlobNoIndexedDB(chave: string, blob: Blob): Promise<void> {
  const db = await abrirDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(blob, chave);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function lerBlobDoIndexedDB(chave: string): Promise<Blob | null> {
  try {
    const db = await abrirDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(chave);
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function apagarBlobDoIndexedDB(chave: string): Promise<void> {
  try {
    const db = await abrirDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(chave);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignorar
  }
}

function inferirBoundsPorNome(nome: string): [number, number, number, number] | undefined {
  const norm = nome.toLowerCase();
  if (norm.includes('portugal') || norm.includes('lisboa') || norm.includes('porto') || norm.includes('algarve')) {
    return REGIOES_IBERIA_PRESETS[0].bounds;
  }
  if (norm.includes('andaluz') || norm.includes('andaluc') || norm.includes('cordoba') || norm.includes('sevil') || norm.includes('malaga') || norm.includes('granada')) {
    return REGIOES_IBERIA_PRESETS[1].bounds;
  }
  if (norm.includes('extremadura') || norm.includes('zafra') || norm.includes('castela') || norm.includes('castilla') || norm.includes('gredos')) {
    return REGIOES_IBERIA_PRESETS[2].bounds;
  }
  if (norm.includes('galiza') || norm.includes('galicia') || norm.includes('astur') || norm.includes('picos')) {
    return REGIOES_IBERIA_PRESETS[3].bounds;
  }
  if (norm.includes('pirine') || norm.includes('pyrene') || norm.includes('franca') || norm.includes('france') || norm.includes('andorra')) {
    return REGIOES_IBERIA_PRESETS[4].bounds;
  }
  if (norm.includes('iberia') || norm.includes('espanha') || norm.includes('spain')) {
    return [-9.8, 35.8, 3.6, 44.0];
  }
  return undefined;
}

function formatarNomeBonitoRegiao(nomeFicheiro: string): string {
  const semExt = nomeFicheiro.replace(/\.pmtiles$/i, '').replace(/[_-]+/g, ' ').trim();
  if (!semExt) return 'Região Offline';
  return semExt.replace(/\b\w/g, (l) => l.toUpperCase());
}

export function obterRegioesOfflineGuardadas(): RegiaoOfflinePMTiles[] {
  try {
    const raw = localStorage.getItem(META_LIST_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }

    // Migração automática de versão anterior (mapa único)
    const legacy = localStorage.getItem(LEGACY_META_KEY);
    if (legacy) {
      const obj = JSON.parse(legacy);
      if (obj && obj.nomeFicheiro) {
        const migrado: RegiaoOfflinePMTiles = {
          id: 'regiao-legado',
          nomeRegiao: formatarNomeBonitoRegiao(obj.nomeFicheiro),
          nomeFicheiro: obj.nomeFicheiro,
          tamanhoBytes: obj.tamanhoBytes || 0,
          dataImportacao: obj.dataImportacao || new Date().toLocaleDateString('pt-PT'),
          bounds: inferirBoundsPorNome(obj.nomeFicheiro),
        };
        localStorage.setItem(META_LIST_KEY, JSON.stringify([migrado]));
        return [migrado];
      }
    }
  } catch {
    // ignorar
  }
  return [];
}

function guardarListaRegioes(lista: RegiaoOfflinePMTiles[]) {
  localStorage.setItem(META_LIST_KEY, JSON.stringify(lista));
}

export function carregarUrlsCatalogoRegioes(): Record<string, string> {
  try {
    const raw = localStorage.getItem(CATALOG_URLS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function guardarUrlsCatalogoRegioes(urls: Record<string, string>) {
  localStorage.setItem(CATALOG_URLS_KEY, JSON.stringify(urls));
}

/**
 * Seleciona automaticamente a melhor região offline guardada para a coordenada GPS atual.
 * Se a coordenada cair dentro da caixa geográfica (bounds) de uma região (ex: Andaluzia vs Portugal), escolhe-a.
 */
export function selecionarMelhorRegiaoParaCoordenada(
  lat: number,
  lng: number,
  regioes: RegiaoOfflinePMTiles[]
): RegiaoOfflinePMTiles | null {
  if (regioes.length === 0) return null;
  if (regioes.length === 1) return regioes[0];

  const correspondencias = regioes.filter((r) => {
    if (!r.bounds) return false;
    const [minLng, minLat, maxLng, maxLat] = r.bounds;
    return lng >= minLng && lng <= maxLng && lat >= minLat && lat <= maxLat;
  });

  if (correspondencias.length === 1) return correspondencias[0];

  // Se houver sobreposição (ex: Ibéria + Andaluzia), escolher a região mais específica (menor área)
  if (correspondencias.length > 1) {
    return correspondencias.sort((a, b) => {
      const areaA = a.bounds
        ? (a.bounds[2] - a.bounds[0]) * (a.bounds[3] - a.bounds[1])
        : 9999;
      const areaB = b.bounds
        ? (b.bounds[2] - b.bounds[0]) * (b.bounds[3] - b.bounds[1])
        : 9999;
      return areaA - areaB;
    })[0];
  }

  return regioes[0];
}

function registarFonteNoProtocolo(regiaoId: string, blob: Blob, maplibreModule: any) {
  if (!protocolInstance) {
    protocolInstance = new Protocol();
  }
  if (!protocolRegistered) {
    maplibreModule.addProtocol('pmtiles', protocolInstance.tile);
    protocolRegistered = true;
  }

  blobsEmMemoria.set(regiaoId, blob);

  const customSource = {
    getKey: () => `motoatlas-${regiaoId}`,
    getBytes: async (offset: number, length: number) => {
      const b = blobsEmMemoria.get(regiaoId);
      if (!b) throw new Error('Mapa offline não carregado em memória');
      const slice = b.slice(offset, offset + length);
      const buf = await slice.arrayBuffer();
      return { data: buf };
    },
  };

  // Regista tanto pelo ID da região como pelo alias legado
  protocolInstance.add(customSource as any);
}

/**
 * Inicializa o protocolo pmtiles:// no arranque da aplicação e carrega todas as regiões guardadas em IndexedDB
 */
export async function inicializarProtocoloPMTiles(
  maplibreModule: any
): Promise<RegiaoOfflinePMTiles[]> {
  const regioes = obterRegioesOfflineGuardadas();
  if (regioes.length === 0) return [];

  const ativas: RegiaoOfflinePMTiles[] = [];
  for (const reg of regioes) {
    let blob = await lerBlobDoIndexedDB(reg.id);
    if (!blob && reg.id === 'regiao-legado') {
      blob = await lerBlobDoIndexedDB('active_region_pmtiles');
    }
    if (blob) {
      registarFonteNoProtocolo(reg.id, blob, maplibreModule);
      ativas.push(reg);
    }
  }

  if (ativas.length !== regioes.length) {
    guardarListaRegioes(ativas);
  }
  return ativas;
}

/**
 * Regista um ficheiro .pmtiles selecionado a partir da pasta Ficheiros do iPhone
 */
export async function registarArquivoPMTilesRegiao(
  file: File,
  maplibreModule: any,
  opcoes?: {
    regiaoId?: string;
    nomeRegiao?: string;
    onProgresso?: (msg: string) => void;
  }
): Promise<RegiaoOfflinePMTiles[]> {
  const regiaoId =
    opcoes?.regiaoId ||
    file.name
      .replace(/\.pmtiles$/i, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-') ||
    `regiao-${Date.now()}`;

  opcoes?.onProgresso?.('A guardar mapa regional na memória offline do iPhone...');
  await guardarBlobNoIndexedDB(regiaoId, file);
  registarFonteNoProtocolo(regiaoId, file, maplibreModule);

  const preset = REGIOES_IBERIA_PRESETS.find((p) => p.id === regiaoId);
  const novaRegiao: RegiaoOfflinePMTiles = {
    id: regiaoId,
    nomeRegiao: opcoes?.nomeRegiao || preset?.nome || formatarNomeBonitoRegiao(file.name),
    nomeFicheiro: file.name,
    tamanhoBytes: file.size,
    dataImportacao: new Date().toLocaleDateString('pt-PT'),
    bounds: preset?.bounds || inferirBoundsPorNome(file.name),
  };

  const existentes = obterRegioesOfflineGuardadas().filter((r) => r.id !== regiaoId);
  const atualizada = [novaRegiao, ...existentes];
  guardarListaRegioes(atualizada);
  return atualizada;
}

/**
 * Descarrega diretamente um ficheiro .pmtiles através de um link HTTPS no iPhone, com barra de progresso em tempo real
 */
export async function descarregarRegiaoPMTilesPorUrl(
  url: string,
  maplibreModule: any,
  opcoes: {
    regiaoId?: string;
    nomeRegiao?: string;
    signal?: AbortSignal;
    onProgresso?: (percentagem: number | null, texto: string) => void;
  }
): Promise<RegiaoOfflinePMTiles[]> {
  const urlLimpa = url.trim();
  const resposta = await fetch(urlLimpa, { signal: opcoes.signal });
  if (!resposta.ok) {
    throw new Error(`Erro HTTP ${resposta.status} ao descarregar o mapa.`);
  }

  const contentLength = Number(resposta.headers.get('content-length') || 0);
  const reader = resposta.body?.getReader();
  const chunks: Uint8Array[] = [];
  let bytesRecebidos = 0;

  if (reader) {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        bytesRecebidos += value.byteLength;
        if (contentLength > 0) {
          const pct = Math.min(99, Math.round((bytesRecebidos / contentLength) * 100));
          opcoes.onProgresso?.(
            pct,
            `A descarregar: ${pct}% (${formatarTamanhoMB(bytesRecebidos)} / ${formatarTamanhoMB(contentLength)})`
          );
        } else {
          opcoes.onProgresso?.(null, `A descarregar: ${formatarTamanhoMB(bytesRecebidos)}...`);
        }
      }
    }
  } else {
    const buf = await resposta.arrayBuffer();
    chunks.push(new Uint8Array(buf));
    bytesRecebidos = buf.byteLength;
  }

  opcoes.onProgresso?.(100, 'A gravar mapa na memória interna do iPhone...');
  const blob = new Blob(chunks, { type: 'application/octet-stream' });

  const nomeFicheiroUrl =
    decodeURIComponent(urlLimpa.split('/').pop()?.split('?')[0] || '') ||
    `${opcoes.regiaoId || 'mapa-regional'}.pmtiles`;

  const fileSimulado = new File([blob], nomeFicheiroUrl, {
    type: 'application/octet-stream',
  });

  return registarArquivoPMTilesRegiao(fileSimulado, maplibreModule, {
    regiaoId: opcoes.regiaoId,
    nomeRegiao: opcoes.nomeRegiao,
  });
}

export async function removerRegiaoPMTiles(regiaoId: string): Promise<RegiaoOfflinePMTiles[]> {
  blobsEmMemoria.delete(regiaoId);
  await apagarBlobDoIndexedDB(regiaoId);
  if (regiaoId === 'regiao-legado') {
    await apagarBlobDoIndexedDB('active_region_pmtiles');
    localStorage.removeItem(LEGACY_META_KEY);
  }
  const restante = obterRegioesOfflineGuardadas().filter((r) => r.id !== regiaoId);
  guardarListaRegioes(restante);
  return restante;
}

export function formatarTamanhoMB(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Gera o estilo vetorial MapLibre para o ficheiro PMTiles da região ativa.
 * Suporta os modos: Dia, Noite, 3D Simples (com edifícios extrudidos) e Carta Militar Topográfica.
 */
export function criarEstiloOfflinePMTiles(
  regiaoId: string,
  modoDia: boolean,
  perspetiva: PerspetivaMapaTipo = '3d_simples'
): StyleSpecification {
  const isMilitar = perspetiva === 'carta_militar';
  const is3D = perspetiva === '3d_simples' || perspetiva === 'bird_view';

  const bg = isMilitar ? '#e9e4d0' : modoDia ? '#f1f5f9' : '#090d16';
  const water = isMilitar ? '#7cc4e4' : modoDia ? '#93c5fd' : '#0f2942';
  const park = isMilitar ? '#c5d8a4' : modoDia ? '#bbf7d0' : '#0d261c';
  const landuse = isMilitar ? '#dfd9c3' : modoDia ? '#e2e8f0' : '#111827';
  const building = isMilitar ? '#b5a88f' : modoDia ? '#cbd5e1' : '#1e293b';
  const minorRoad = isMilitar ? '#ffffff' : modoDia ? '#ffffff' : '#1e293b';
  const minorRoadOutline = isMilitar ? '#8c826c' : modoDia ? '#cbd5e1' : '#0f172a';
  const secondaryRoad = isMilitar ? '#f6d55c' : modoDia ? '#fde047' : '#334155';
  const primaryRoad = isMilitar ? '#ed6a5a' : modoDia ? '#fb923c' : '#475569';
  const highway = isMilitar ? '#d62828' : modoDia ? '#f97316' : '#f59e0b';
  const boundary = isMilitar ? '#7f1d1d' : modoDia ? '#94a3b8' : '#334155';

  const layers: any[] = [
    {
      id: 'offline-bg',
      type: 'background',
      paint: { 'background-color': bg },
    },
    {
      id: 'offline-landuse',
      type: 'fill',
      source: 'protomaps',
      'source-layer': 'landuse',
      paint: {
        'fill-color': [
          'match',
          ['get', 'kind'],
          ['park', 'forest', 'nature_reserve', 'wood', 'grass', 'meadow'],
          park,
          landuse,
        ],
        'fill-opacity': isMilitar ? 0.78 : 0.65,
      },
    },
    {
      id: 'offline-water',
      type: 'fill',
      source: 'protomaps',
      'source-layer': 'water',
      paint: { 'fill-color': water },
    },
    {
      id: 'offline-water-line',
      type: 'line',
      source: 'protomaps',
      'source-layer': 'water',
      paint: {
        'line-color': water,
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1, 14, 3],
      },
    },
  ];

  // Edifícios em 2D ou Extrusão 3D limpa (3D Simples / Bird View)
  if (is3D) {
    layers.push({
      id: 'offline-buildings-3d',
      type: 'fill-extrusion',
      source: 'protomaps',
      'source-layer': 'buildings',
      minzoom: 14,
      paint: {
        'fill-extrusion-color': building,
        'fill-extrusion-height': [
          'interpolate',
          ['linear'],
          ['zoom'],
          14,
          0,
          14.5,
          ['coalesce', ['get', 'height'], 10],
        ],
        'fill-extrusion-base': ['coalesce', ['get', 'min_height'], 0],
        'fill-extrusion-opacity': modoDia ? 0.78 : 0.85,
      },
    });
  } else {
    layers.push({
      id: 'offline-buildings',
      type: 'fill',
      source: 'protomaps',
      'source-layer': 'buildings',
      minzoom: 13.5,
      paint: {
        'fill-color': building,
        'fill-opacity': isMilitar ? 0.85 : 0.7,
      },
    });
  }

  // Fronteiras administrativas e curvas de nível / limites em Carta Militar
  layers.push({
    id: 'offline-boundaries',
    type: 'line',
    source: 'protomaps',
    'source-layer': 'boundaries',
    paint: {
      'line-color': boundary,
      'line-dasharray': [3, 2],
      'line-width': isMilitar ? 1.5 : 1,
      'line-opacity': 0.7,
    },
  });

  // Contorno das estradas secundárias/locais (estilo carta topográfica / GPS nítido)
  layers.push(
    {
      id: 'offline-roads-minor-casing',
      type: 'line',
      source: 'protomaps',
      'source-layer': 'roads',
      filter: ['in', ['get', 'kind'], ['literal', ['minor_road', 'other', 'service']]],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': minorRoadOutline,
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 2.5, 16, 8],
      },
    },
    {
      id: 'offline-roads-minor',
      type: 'line',
      source: 'protomaps',
      'source-layer': 'roads',
      filter: ['in', ['get', 'kind'], ['literal', ['minor_road', 'other', 'service']]],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': minorRoad,
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.5, 16, 6],
      },
    },
    {
      id: 'offline-roads-secondary',
      type: 'line',
      source: 'protomaps',
      'source-layer': 'roads',
      filter: ['in', ['get', 'kind'], ['literal', ['medium_road', 'secondary', 'tertiary']]],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': secondaryRoad,
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 2, 16, 9],
      },
    },
    {
      id: 'offline-roads-primary',
      type: 'line',
      source: 'protomaps',
      'source-layer': 'roads',
      filter: ['in', ['get', 'kind'], ['literal', ['major_road', 'primary', 'trunk']]],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': primaryRoad,
        'line-width': ['interpolate', ['linear'], ['zoom'], 7, 2.5, 16, 11],
      },
    },
    {
      id: 'offline-roads-highway',
      type: 'line',
      source: 'protomaps',
      'source-layer': 'roads',
      filter: ['==', ['get', 'kind'], 'highway'],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': highway,
        'line-width': ['interpolate', ['linear'], ['zoom'], 6, 3, 16, 13],
      },
    }
  );

  // Grelha quilométrica topográfica subtil exclusiva da Carta Militar
  if (isMilitar) {
    layers.push({
      id: 'offline-militar-railways',
      type: 'line',
      source: 'protomaps',
      'source-layer': 'transit',
      paint: {
        'line-color': '#3f3f46',
        'line-dasharray': [4, 4],
        'line-width': 1.5,
      },
    });
  }

  return {
    version: 8,
    sources: {
      protomaps: {
        type: 'vector',
        url: `pmtiles://motoatlas-${regiaoId}`,
      },
    },
    layers,
  };
}
