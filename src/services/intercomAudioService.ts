// Fila de voz otimizada para intercomunicadores Bluetooth (Cardo, Sena, Interphone) e iOS 15.8.8.
// Evita corte da primeira sílaba, impede sobreposição de frases e descarta avisos obsoletos.

export interface OpcaoVozPT {
  voiceURI: string;
  name: string;
  lang: string;
}

export interface OpcoesFalaIntercom {
  prioridadeAlta?: boolean;
  manobraIndex?: number;
  passoAtualIndex?: number;
}

interface ItemFilaVoz {
  texto: string;
  voiceURI?: string;
  prioridadeAlta: boolean;
  manobraIndex?: number;
  enfileiradoEm: number;
}

const filaVoz: ItemFilaVoz[] = [];
let aProcessarFila = false;
let utteranceAtiva: SpeechSynthesisUtterance | null = null;
let passoAtivoReferencia: number | null = null;
const historicoFalado = new Map<string, number>();
const JANELA_ANTI_REPETICAO_MS = 12000;

function normalizarChaveFala(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\d+/g, '#')
    .replace(/[.,!?;:]+/g, '')
    .trim();
}

export function sincronizarPassoAtivoVoz(passoIndex: number | null): void {
  passoAtivoReferencia = passoIndex;
  if (typeof passoIndex === 'number') {
    for (let i = filaVoz.length - 1; i >= 0; i--) {
      const mIdx = filaVoz[i].manobraIndex;
      if (typeof mIdx === 'number' && mIdx < passoIndex - 1) {
        filaVoz.splice(i, 1);
      }
    }
  }
}

export function limparFilaVoz(): void {
  filaVoz.length = 0;
  aProcessarFila = false;
  utteranceAtiva = null;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {}
  }
}

export function listarVozesPortuguesas(): OpcaoVozPT[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const voices = window.speechSynthesis.getVoices() || [];
  const ptVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('pt'));

  ptVoices.sort((a, b) => {
    const aPt = a.lang.toLowerCase().includes('pt-pt') ? 0 : 1;
    const bPt = b.lang.toLowerCase().includes('pt-pt') ? 0 : 1;
    if (aPt !== bPt) return aPt - bPt;
    return a.name.localeCompare(b.name);
  });

  return ptVoices.map((v) => ({
    voiceURI: v.voiceURI,
    name: v.name,
    lang: v.lang,
  }));
}

function tocarPulsoAcordarIntercom(): Promise<void> {
  return new Promise((resolve) => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) {
        setTimeout(resolve, 220);
        return;
      }
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, ctx.currentTime);
      gain.gain.setValueAtTime(0.015, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.2);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.2);

      setTimeout(() => {
        ctx.close().catch(() => {});
        resolve();
      }, 240);
    } catch {
      setTimeout(resolve, 220);
    }
  });
}

function reproduzirUtteranceSemSobreposicao(texto: string, voiceURI?: string): Promise<void> {
  return new Promise((resolve) => {
    try {
      const synth = window.speechSynthesis;
      if (!synth) {
        resolve();
        return;
      }

      const utter = new SpeechSynthesisUtterance(texto);
      utteranceAtiva = utter;

      const voices = synth.getVoices() || [];
      const selecionada =
        (voiceURI && voices.find((v) => v.voiceURI === voiceURI)) ||
        voices.find((v) => v.lang.toLowerCase() === 'pt-pt') ||
        voices.find((v) => v.lang.toLowerCase().startsWith('pt'));

      if (selecionada) {
        utter.voice = selecionada;
        utter.lang = selecionada.lang;
      } else {
        utter.lang = 'pt-PT';
      }

      utter.rate = 1.06;

      let concluido = false;
      const finalizar = () => {
        if (concluido) return;
        concluido = true;
        clearTimeout(safetyTimer);
        if (utteranceAtiva === utter) {
          utteranceAtiva = null;
        }
        resolve();
      };

      const duracaoEstimadaMs = Math.min(9000, Math.max(2400, texto.length * 80 + 1200));
      const safetyTimer = setTimeout(finalizar, duracaoEstimadaMs);

      utter.onend = finalizar;
      utter.onerror = finalizar;

      synth.speak(utter);
    } catch {
      utteranceAtiva = null;
      resolve();
    }
  });
}

async function processarFilaVoz(): Promise<void> {
  if (aProcessarFila) return;
  if (filaVoz.length === 0) return;

  aProcessarFila = true;
  let acordouIntercomNestaSessao = false;

  try {
    while (filaVoz.length > 0) {
      const item = filaVoz.shift();
      if (!item) break;

      if (
        typeof passoAtivoReferencia === 'number' &&
        typeof item.manobraIndex === 'number' &&
        item.manobraIndex < passoAtivoReferencia - 1 &&
        !item.prioridadeAlta
      ) {
        continue;
      }

      if (!acordouIntercomNestaSessao) {
        await tocarPulsoAcordarIntercom();
        acordouIntercomNestaSessao = true;
      }

      await reproduzirUtteranceSemSobreposicao(item.texto, item.voiceURI);

      if (filaVoz.length > 0) {
        await new Promise((r) => setTimeout(r, 280));
      }
    }
  } finally {
    aProcessarFila = false;
  }
}

export async function falarComIntercom(
  texto: string,
  vozAtiva: boolean,
  voiceURI?: string,
  opcoes: OpcoesFalaIntercom | boolean = false
): Promise<void> {
  if (!vozAtiva || !texto || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }

  const opts: OpcoesFalaIntercom =
    typeof opcoes === 'boolean' ? { prioridadeAlta: opcoes } : opcoes || {};

  if (typeof opts.passoAtualIndex === 'number') {
    passoAtivoReferencia = opts.passoAtualIndex;
  }

  const textoLimpo = texto.trim();
  if (!textoLimpo) return;

  const agora = Date.now();
  const chave = normalizarChaveFala(textoLimpo);

  for (const [k, ts] of historicoFalado.entries()) {
    if (agora - ts > JANELA_ANTI_REPETICAO_MS) {
      historicoFalado.delete(k);
    }
  }

  const ultimoTs = historicoFalado.get(chave);
  if (ultimoTs && agora - ultimoTs < JANELA_ANTI_REPETICAO_MS) {
    return;
  }

  if (filaVoz.some((item) => normalizarChaveFala(item.texto) === chave)) {
    return;
  }

  historicoFalado.set(chave, agora);

  if (opts.prioridadeAlta) {
    filaVoz.length = 0;
    try {
      window.speechSynthesis.cancel();
    } catch {}
    utteranceAtiva = null;
    filaVoz.push({
      texto: textoLimpo,
      voiceURI,
      prioridadeAlta: true,
      manobraIndex: opts.manobraIndex,
      enfileiradoEm: agora,
    });
  } else {
    if (filaVoz.length >= 2) {
      filaVoz.splice(0, filaVoz.length - 1);
    }
    filaVoz.push({
      texto: textoLimpo,
      voiceURI,
      prioridadeAlta: false,
      manobraIndex: opts.manobraIndex,
      enfileiradoEm: agora,
    });
  }

  void processarFilaVoz();
}
```[cite: 3]

---

### 2. `src/services/routingService.ts`

```ts
import { extrairPontosAmostragem, RotaCandidata } from './aiRouteService';
import { avaliarTransitoNaRota, IncidenteTransito } from './trafficService';
import {
  calcularBearingGraus,
  calcularDistanciaMetros,
  detetarPontosNegrosNaRota,
  PontoNegroANSR,
} from '../data/pontosNegrosPT';
import {
  detetarRadaresNaRota,
  RadarSINCRO,
  RADARES_SINCRO_PT,
} from '../data/radaresPT';
import { calcularEtaAjustadoPorHabitos } from './habitLearningService';

export type PerfilCondutorMota = 'urban' | 'standard' | 'touring';

export const PERFIS_CONDUTOR_CONFIG: Record<
  PerfilCondutorMota,
  {
    id: PerfilCondutorMota;
    nome: string;
    icone: string;
    fatorAtrasoTransito: number;
    fatorTempoRapida: number;
    resumoCurto: string;
    descricao: string;
  }
> = {
  urban: {
    id: 'urban',
    nome: 'Urban Rider',
    icone: '⚡',
    fatorAtrasoTransito: 0.35,
    fatorTempoRapida: 0.82,
    resumoCurto: 'Filtra trânsito • Ritmo ágil • Aprende ETA',
    descricao:
      'Mota ágil sem malas laterais. Filtra trânsito, ajusta o ritmo em rota rápida e aprende com os tempos reais dos teus percursos.',
  },
  standard: {
    id: 'standard',
    nome: 'Standard',
    icone: '🏍️',
    fatorAtrasoTransito: 0.6,
    fatorTempoRapida: 0.94,
    resumoCurto: 'Equilíbrio diário • Top-case',
    descricao:
      'Uso misto diário com filtragem moderada (~60% do atraso automóvel). Mantém eixos principais e só desvia em congestionamentos severos.',
  },
  touring: {
    id: 'touring',
    nome: 'Touring',
    icone: '🧳',
    fatorAtrasoTransito: 0.92,
    fatorTempoRapida: 1.0,
    resumoCurto: 'Malas laterais / Passageiro',
    descricao:
      'Condução com malas laterais, bagagem ou passageiro (~92% do atraso automóvel). Evita filas apertadas e privilegia fluidez e conforto.',
  },
};

export interface LocalPonto {
  nome: string;
  subtitulo?: string;
  lat: number;
  lng: number;
  fonte?: 'google' | 'osm';
  categoria?: string;
  offRoad?: boolean;
}

export interface OpcoesPesquisaLocal {
  googleApiKey?: string;
  posicaoAtual?: { lat: number; lng: number } | null;
}

export interface FaixaVia {
  direcao: 'left' | 'slight left' | 'straight' | 'slight right' | 'right' | 'uturn';
  ativa: boolean;
}

export interface PassoNavegacao {
  instrucao: string;
  rua: string;
  distanciaMetros: number;
  tipoManobra: string;
  modificador?: string;
  saidaRotunda?: number;
  anguloSaidaRotunda?: number;
  coordenada: [number, number];
  limiteViaKmh: number;
  faixas: FaixaVia[];
}

export interface RotaCompleta extends RotaCandidata {
  coordenadas: Array<[number, number]>;
  tipoVia: 'rapida' | 'sem_portagens' | 'sinuosa';
  passos: PassoNavegacao[];
  pontosNegrosRota: PontoNegroANSR[];
  radaresRota: RadarSINCRO[];
  incidentesTransitoRota: IncidenteTransito[];
  nivelTransito: 'livre' | 'moderado' | 'lento' | 'parado';
  aproximacaoOffRoad?: {
    pontoEstrada: [number, number];
    pontoDestino: [number, number];
    distanciaMetros: number;
    azimuteGraus: number;
  };
}

async function pesquisarGooglePlacesPOI(
  query: string,
  googleApiKey: string,
  posicaoAtual?: { lat: number; lng: number } | null
): Promise<LocalPonto[]> {
  if (!googleApiKey.trim()) return [];
  try {
    const bodyPayload: Record<string, any> = {
      textQuery: query.trim(),
      languageCode: 'pt-PT',
      maxResultCount: 6,
    };

    if (posicaoAtual && Number.isFinite(posicaoAtual.lat) && Number.isFinite(posicaoAtual.lng)) {
      bodyPayload.locationBias = {
        circle: {
          center: {
            latitude: posicaoAtual.lat,
            longitude: posicaoAtual.lng,
          },
          radius: 50000.0,
        },
      };
    }

    const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': googleApiKey.trim(),
        'X-Goog-FieldMask':
          'places.displayName,places.formattedAddress,places.location,places.primaryTypeDisplayName',
      },
      body: JSON.stringify(bodyPayload),
    });

    if (!res.ok) return [];
    const data = await res.json();
    const places = Array.isArray(data?.places) ? data.places : [];

    return places
      .filter((p: any) => p?.location && typeof p.location.latitude === 'number')
      .map((p: any) => ({
        nome: p.displayName?.text || query.trim(),
        subtitulo: p.formattedAddress || '',
        lat: p.location.latitude,
        lng: p.location.longitude,
        fonte: 'google' as const,
        categoria: p.primaryTypeDisplayName?.text || undefined,
      }));
  } catch {
    return [];
  }
}

async function pesquisarNominatimOSM(query: string): Promise<LocalPonto[]> {
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
      query
    )}&limit=6&addressdetails=1`;
    const res = await fetch(url, {
      headers: { 'Accept-Language': 'pt-PT,pt' },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data.map((item: any) => {
      const partes = item.display_name.split(',');
      return {
        nome: partes[0].trim(),
        subtitulo: partes.slice(1, 4).join(', ').trim(),
        lat: parseFloat(item.lat),
        lng: parseFloat(item.lon),
        fonte: 'osm' as const,
      };
    });
  } catch {
    return [];
  }
}

export async function pesquisarLocal(
  query: string,
  opcoes?: OpcoesPesquisaLocal
): Promise<LocalPonto[]> {
  if (!query || query.trim().length < 2) return [];

  const chaveGoogle = opcoes?.googleApiKey?.trim() || '';
  if (chaveGoogle) {
    const resultadosGoogle = await pesquisarGooglePlacesPOI(
      query,
      chaveGoogle,
      opcoes?.posicaoAtual
    );
    if (resultadosGoogle.length > 0) {
      return resultadosGoogle;
    }
  }

  return pesquisarNominatimOSM(query);
}

export function isManobraRotunda(type?: string, modifier?: string): boolean {
  const t = (type || '').toLowerCase();
  const m = (modifier || '').toLowerCase();
  return (
    t.includes('roundabout') ||
    t.includes('rotary') ||
    m.includes('roundabout') ||
    m.includes('rotary')
  );
}

function traduzirManobraOSRM(type?: string, modifier?: string, exit?: number): string {
  if (type === 'arrive') return 'Chegada ao destino';
  if (type === 'depart') return 'Iniciar marcha';
  if (isManobraRotunda(type, modifier)) {
    if (typeof exit === 'number' && exit > 0) {
      return `Na rotunda, sair na ${exit}.ª saída`;
    }
    return 'Entrar na rotunda';
  }
  if (type === 'off ramp') {
    if (modifier?.includes('left')) return 'Sair à esquerda';
    return 'Sair à direita';
  }
  if (type === 'fork') {
    if (modifier?.includes('left')) return 'Manter à esquerda na bifurcação';
    return 'Manter à direita na bifurcação';
  }
  if (modifier?.includes('sharp left')) return 'Curva fechada à esquerda';
  if (modifier?.includes('sharp right')) return 'Curva fechada à direita';
  if (modifier?.includes('slight left')) return 'Manter à esquerda';
  if (modifier?.includes('slight right')) return 'Manter à direita';
  if (modifier?.includes('left')) return 'Virar à esquerda';
  if (modifier?.includes('right')) return 'Virar à direita';
  if (modifier?.includes('uturn')) return 'Inversão de marcha';
  return 'Seguir em frente';
}

function estimarLimiteViaPortugal(ref?: string, name?: string): number {
  const texto = `${ref || ''} ${name || ''}`.toUpperCase();
  if (/\bA\d+\b/.test(texto) || texto.includes('AUTOESTRADA') || texto.includes('AUTOVÍA')) return 120;
  if (/\bIC\d+\b/.test(texto) || /\bIP\d+\b/.test(texto)) return 100;
  if (/\bN\d+\b/.test(texto) || /\bEN\d+\b/.test(texto) || /\bER\d+\b/.test(texto)) return 90;
  return 50;
}

function normalizarDirecaoFaixa(ind?: string): FaixaVia['direcao'] {
  if (!ind) return 'straight';
  if (ind.includes('slight left')) return 'slight left';
  if (ind.includes('slight right')) return 'slight right';
  if (ind.includes('left')) return 'left';
  if (ind.includes('right')) return 'right';
  if (ind.includes('uturn')) return 'uturn';
  return 'straight';
}

function extrairFaixasPasso(step: any): FaixaVia[] {
  const intersections = step.intersections || [];
  for (let i = intersections.length - 1; i >= 0; i--) {
    const lanes = intersections[i]?.lanes;
    if (Array.isArray(lanes) && lanes.length > 1) {
      return lanes.map((l: any) => ({
        direcao: normalizarDirecaoFaixa(l.indications?.[0]),
        ativa: Boolean(l.valid),
      }));
    }
  }

  const type = step.maneuver?.type || '';
  const mod = step.maneuver?.modifier || '';
  const textoVia = `${step.ref || ''} ${step.name || ''}`.toUpperCase();
  const isViaMultifaixa =
    /\b(A\d+|IC\d+|IP\d+|2\.ª CIRCULAR|CRIL|CREL|VCI)\b/.test(textoVia) ||
    type === 'off ramp' ||
    type === 'fork';

  if (isViaMultifaixa) {
    if (mod.includes('right') || type === 'off ramp') {
      return [
        { direcao: 'straight', ativa: false },
        { direcao: 'straight', ativa: false },
        { direcao: 'straight', ativa: false },
        { direcao: 'slight right', ativa: true },
      ];
    }
    if (mod.includes('left')) {
      return [
        { direcao: 'slight left', ativa: true },
        { direcao: 'straight', ativa: false },
        { direcao: 'straight', ativa: false },
      ];
    }
    return [
      { direcao: 'straight', ativa: true },
      { direcao: 'straight', ativa: true },
      { direcao: 'straight', ativa: false },
    ];
  }

  if (mod.includes('left')) {
    return [
      { direcao: 'left', ativa: true },
      { direcao: 'straight', ativa: false },
    ];
  }
  if (mod.includes('right')) {
    return [
      { direcao: 'straight', ativa: false },
      { direcao: 'right', ativa: true },
    ];
  }

  if (isManobraRotunda(type, mod)) {
    const exitN = Number(step.maneuver?.exit ?? step.exit ?? 0);
    if (exitN === 1) {
      return [
        { direcao: 'straight', ativa: false },
        { direcao: 'slight right', ativa: true },
      ];
    }
    if (exitN >= 3) {
      return [
        { direcao: 'slight left', ativa: true },
        { direcao: 'straight', ativa: false },
      ];
    }
    return [
      { direcao: 'straight', ativa: true },
      { direcao: 'straight', ativa: true },
    ];
  }

  return [{ direcao: 'straight', ativa: true }];
}

function calcularIndiceSinuosidade(coords: Array<[number, number]>, distanciaKm: number): number {
  if (coords.length < 6 || distanciaKm <= 0) return 10;
  let anguloAcumulado = 0;
  let prevBearing = calcularBearingGraus(coords[0][0], coords[0][1], coords[2][0], coords[2][1]);

  for (let i = 2; i < coords.length - 2; i += 2) {
    const b = calcularBearingGraus(coords[i][0], coords[i][1], coords[i + 2][0], coords[i + 2][1]);
    let diff = Math.abs(b - prevBearing);
    if (diff > 180) diff = 360 - diff;
    if (diff > 8 && diff < 140) {
      anguloAcumulado += diff;
    }
    prevBearing = b;
  }

  const grausPorKm = anguloAcumulado / Math.max(1, distanciaKm);
  return Math.min(99, Math.max(12, Math.round((grausPorKm / 45) * 100)));
}

export async function calcularRotasAlternativas(
  origem: LocalPonto,
  destino: LocalPonto,
  paragemIntermedia?: LocalPonto | null,
  listaRadaresBase: RadarSINCRO[] = RADARES_SINCRO_PT,
  tomtomApiKey = '',
  perfilCondutor: PerfilCondutorMota = 'standard'
): Promise<RotaCompleta[]> {
  const perfilCfg = PERFIS_CONDUTOR_CONFIG[perfilCondutor] || PERFIS_CONDUTOR_CONFIG.standard;
  const fatorTransitoMota = perfilCfg.fatorAtrasoTransito;
  const horaPartida = new Date();
  const rotas: RotaCompleta[] = [];

  const aplicarAjustePerfilEHabitual = (
    tempoBaseMin: number,
    distKm: number,
    tipoVia: 'rapida' | 'sem_portagens' | 'sinuosa'
  ): number => {
    let ajustado = tempoBaseMin;
    if (tipoVia === 'rapida') {
      ajustado = Math.max(1, Math.round(tempoBaseMin * perfilCfg.fatorTempoRapida));
    }
    const habitosEta = calcularEtaAjustadoPorHabitos({
      destinoNome: destino.nome,
      tempoEstimadoMin: ajustado,
      distanciaKm: distKm,
      perfilCondutor,
      tipoVia,
      agora: horaPartida,
    });
    return habitosEta.tempoAjustadoMin;
  };

  const coordsParam = paragemIntermedia
    ? `${origem.lng},${origem.lat};${paragemIntermedia.lng},${paragemIntermedia.lat};${destino.lng},${destino.lat}`
    : `${origem.lng},${origem.lat};${destino.lng},${destino.lat}`;

  const urlPrincipal = `https://router.project-osrm.org/route/v1/driving/${coordsParam}?overview=full&geometries=geojson&alternatives=3&steps=true`;

  const valhallaLocations = paragemIntermedia
    ? [
        { lat: origem.lat, lon: origem.lng, type: 'break' },
        { lat: paragemIntermedia.lat, lon: paragemIntermedia.lng, type: 'through' },
        { lat: destino.lat, lon: destino.lng, type: 'break' },
      ]
    : [
        { lat: origem.lat, lon: origem.lng, type: 'break' },
        { lat: destino.lat, lon: destino.lng, type: 'break' },
      ];

  const pedirValhallaMota = async (opcoesCosting: Record<string, number>) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    try {
      const resp = await fetch('https://valhalla1.openstreetmap.de/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          locations: valhallaLocations,
          costing: 'motorcycle',
          costing_options: {
            motorcycle: opcoesCosting,
          },
          directions_options: {
            units: 'kilometers',
            language: 'pt-PT',
          },
        }),
      });
      if (!resp.ok) throw new Error(`Valhalla HTTP ${resp.status}`);
      return await resp.json();
    } finally {
      clearTimeout(timer);
    }
  };

  const [resPrincipal, resValhallaSemPortagens, resValhallaTouring] = await Promise.allSettled([
    fetch(urlPrincipal).then((r) => r.json()),
    pedirValhallaMota({ use_tolls: 0.0, use_highways: 0.45, use_trails: 0.0 }),
    pedirValhallaMota({ use_tolls: 0.0, use_highways: 0.05, use_trails: 0.45 }),
  ]);

  const processarRotaOSRM = (
    route: any,
    id: string,
    labelPrefix: string,
    temPortagens: boolean,
    tipoVia: 'rapida' | 'sem_portagens' | 'sinuosa'
  ): RotaCompleta => {
    const coordsLatLng: Array<[number, number]> = route.geometry.coordinates.map(
      (c: [number, number]) => [c[1], c[0]]
    );
    const coordsObj = coordsLatLng.map(([lat, lng]) => ({ lat, lng }));
    const distanciaKm = Math.max(1, Math.round(route.distance / 1000));
    const tempoBaseMin = Math.max(1, Math.round(route.duration / 60));
    const tempoEstimadoMin = aplicarAjustePerfilEHabitual(tempoBaseMin, distanciaKm, tipoVia);
    const indiceSinuosidade = calcularIndiceSinuosidade(coordsLatLng, distanciaKm);

    const stepsRaw = (route.legs || []).flatMap((leg: any) => leg.steps || []);

    const passos: PassoNavegacao[] = stepsRaw.map((s: any, idx: number) => {
      const mType = s.maneuver?.type || 'straight';
      const mMod = s.maneuver?.modifier;
      let exitNum: number | undefined =
        typeof s.maneuver?.exit === 'number' && s.maneuver.exit > 0
          ? s.maneuver.exit
          : typeof s.exit === 'number' && s.exit > 0
          ? s.exit
          : undefined;

      if (isManobraRotunda(mType, mMod) && !exitNum && stepsRaw[idx + 1]) {
        const nextStep = stepsRaw[idx + 1];
        if (isManobraRotunda(nextStep.maneuver?.type, nextStep.maneuver?.modifier)) {
          const nextExit = nextStep.maneuver?.exit ?? nextStep.exit;
          if (typeof nextExit === 'number' && nextExit > 0) {
            exitNum = nextExit;
          }
        }
      }

      const tipoNormalizado = isManobraRotunda(mType, mMod) ? 'roundabout' : mType;

      let anguloSaidaRotunda: number | undefined = undefined;
      if (tipoNormalizado === 'roundabout') {
        const bBefore = typeof s.maneuver?.bearing_before === 'number' ? s.maneuver.bearing_before : undefined;
        let bAfter = typeof s.maneuver?.bearing_after === 'number' ? s.maneuver.bearing_after : undefined;

        const nextS = stepsRaw[idx + 1];
        if (nextS && isManobraRotunda(nextS.maneuver?.type, nextS.maneuver?.modifier)) {
          if (typeof nextS.maneuver?.bearing_after === 'number') {
            bAfter = nextS.maneuver.bearing_after;
          }
        }

        if (typeof bBefore === 'number' && typeof bAfter === 'number') {
          let rel = ((bAfter - bBefore + 540) % 360) - 180;
          if (Math.abs(rel) > 165) rel = rel >= 0 ? 155 : -155;
          anguloSaidaRotunda = Math.round(rel);
        }
      }

      return {
        instrucao: traduzirManobraOSRM(tipoNormalizado, mMod, exitNum),
        rua: s.name || s.ref || 'Via sem nome',
        distanciaMetros: Math.round(s.distance || 0),
        tipoManobra: tipoNormalizado,
        modificador: mMod,
        saidaRotunda: exitNum,
        anguloSaidaRotunda,
        coordenada: [
          s.maneuver?.location?.[1] || origem.lat,
          s.maneuver?.location?.[0] || origem.lng,
        ],
        limiteViaKmh: estimarLimiteViaPortugal(s.ref, s.name),
        faixas: extrairFaixasPasso(s),
      };
    });

    const vias = Array.from(
      new Set(
        stepsRaw
          .map((s: any) => s.ref || s.name)
          .filter((n: string) => n && n.length > 1)
      )
    ).slice(0, 3);

    const prefixoParagem = paragemIntermedia ? `Via ${paragemIntermedia.nome} • ` : '';
    const resumoVias =
      vias.length > 0 ? `${prefixoParagem}Via ${vias.join(', ')}` : `${prefixoParagem}${labelPrefix}`;

    const pontosNegrosRota = detetarPontosNegrosNaRota(coordsLatLng);
    const radaresRota = detetarRadaresNaRota(coordsLatLng, listaRadaresBase);
    const viasPontosNegros = Array.from(new Set(pontosNegrosRota.map((p) => p.via)));

    const ultimoCoord = coordsLatLng[coordsLatLng.length - 1];
    const distOffRoadM = ultimoCoord
      ? Math.round(calcularDistanciaMetros(ultimoCoord[0], ultimoCoord[1], destino.lat, destino.lng))
      : 0;
    const temAproximacaoOffRoad = Boolean(ultimoCoord && (destino.offRoad || distOffRoadM > 35) && distOffRoadM > 5);
    const aproximacaoOffRoad =
      temAproximacaoOffRoad && ultimoCoord
        ? {
            pontoEstrada: ultimoCoord,
            pontoDestino: [destino.lat, destino.lng] as [number, number],
            distanciaMetros: distOffRoadM,
            azimuteGraus: Math.round(
              calcularBearingGraus(ultimoCoord[0], ultimoCoord[1], destino.lat, destino.lng)
            ),
          }
        : undefined;

    const viasTexto = vias.join(' ').toUpperCase();
    const detetouAutoestradaPortagem =
      temPortagens && /\bA(1|2|3|4|5|6|7|8|9|10|11|12|13|14|15|16|17|22|23|24|25|28|29|33|41|42)\b/.test(viasTexto);

    return {
      id,
      resumo: aproximacaoOffRoad
        ? `${resumoVias} + ${aproximacaoOffRoad.distanciaMetros}m Off-Road (${aproximacaoOffRoad.azimuteGraus}°)`
        : resumoVias,
      distanciaKm,
      tempoEstimadoMin,
      atrasoTransitoMin: 0,
      temPortagens: detetouAutoestradaPortagem,
      indiceSinuosidade,
      incidentes: [],
      coordenadas: coordsLatLng,
      tipoVia,
      passos,
      pontosNegrosRota,
      radaresRota,
      incidentesTransitoRota: [],
      nivelTransito: 'livre',
      pontosNegrosCount: pontosNegrosRota.length,
      pontosNegrosVias: viasPontosNegros,
      pontosAmostragem: extrairPontosAmostragem(coordsObj, tempoEstimadoMin, horaPartida),
      aproximacaoOffRoad,
    };
  };

  const decodificarPolyline6 = (encoded: string): Array<[number, number]> => {
    const coords: Array<[number, number]> = [];
    let index = 0;
    let lat = 0;
    let lng = 0;
    while (index < encoded.length) {
      let b: number;
      let shift = 0;
      let result = 0;
      do {
        b = encoded.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const dlat = result & 1 ? ~(result >> 1) : result >> 1;
      lat += dlat;

      shift = 0;
      result = 0;
      do {
        b = encoded.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const dlng = result & 1 ? ~(result >> 1) : result >> 1;
      lng += dlng;

      coords.push([lat / 1e6, lng / 1e6]);
    }
    return coords;
  };

  const mapearManobraValhalla = (typeCode: number): { tipo: string; mod?: string } => {
    switch (typeCode) {
      case 1:
      case 2:
      case 3:
        return { tipo: 'depart' };
      case 4:
      case 5:
      case 6:
        return { tipo: 'arrive' };
      case 7:
      case 8:
        return { tipo: 'continue', mod: 'straight' };
      case 9:
        return { tipo: 'turn', mod: 'slight right' };
      case 10:
        return { tipo: 'turn', mod: 'right' };
      case 11:
        return { tipo: 'turn', mod: 'sharp right' };
      case 12:
      case 13:
        return { tipo: 'turn', mod: 'uturn' };
      case 14:
        return { tipo: 'turn', mod: 'sharp left' };
      case 15:
        return { tipo: 'turn', mod: 'left' };
      case 16:
        return { tipo: 'turn', mod: 'slight left' };
      case 18:
      case 20:
        return { tipo: 'off ramp', mod: 'right' };
      case 19:
      case 21:
        return { tipo: 'off ramp', mod: 'left' };
      case 23:
        return { tipo: 'fork', mod: 'right' };
      case 24:
        return { tipo: 'fork', mod: 'left' };
      case 26:
      case 27:
        return { tipo: 'roundabout' };
      default:
        return { tipo: 'turn', mod: 'straight' };
    }
  };

  const processarRotaValhalla = (
    trip: any,
    id: string,
    labelPrefix: string,
    tipoVia: 'sem_portagens' | 'sinuosa'
  ): RotaCompleta | null => {
    const legs = Array.isArray(trip?.legs) ? trip.legs : [];
    if (legs.length === 0) return null;

    const coordsLatLng: Array<[number, number]> = [];
    for (const leg of legs) {
      if (typeof leg.shape === 'string' && leg.shape.length > 0) {
        const pts = decodificarPolyline6(leg.shape);
        if (coordsLatLng.length > 0 && pts.length > 0) {
          coordsLatLng.push(...pts.slice(1));
        } else {
          coordsLatLng.push(...pts);
        }
      }
    }
    if (coordsLatLng.length < 2) return null;

    const coordsObj = coordsLatLng.map(([lat, lng]) => ({ lat, lng }));
    const distRawKm = typeof trip.summary?.length === 'number' ? trip.summary.length : 1;
    const durRawSec = typeof trip.summary?.time === 'number' ? trip.summary.time : 60;
    const distanciaKm = Math.max(1, Math.round(distRawKm));
    const tempoBaseMin = Math.max(1, Math.round(durRawSec / 60));
    const tempoEstimadoMin = aplicarAjustePerfilEHabitual(tempoBaseMin, distanciaKm, tipoVia);
    const indiceSinuosidade = calcularIndiceSinuosidade(coordsLatLng, distanciaKm);

    const passos: PassoNavegacao[] = [];
    const nomesViasSet = new Set<string>();

    for (const leg of legs) {
      const legCoords = typeof leg.shape === 'string' ? decodificarPolyline6(leg.shape) : coordsLatLng;
      const maneuvers = Array.isArray(leg.maneuvers) ? leg.maneuvers : [];
      for (const m of maneuvers) {
        const { tipo, mod } = mapearManobraValhalla(Number(m.type ?? 8));
        const exitNum =
          typeof m.roundabout_exit_count === 'number' && m.roundabout_exit_count > 0
            ? m.roundabout_exit_count
            : undefined;
        const streetArr = Array.isArray(m.street_names) ? m.street_names : [];
        const beginStreetArr = Array.isArray(m.begin_street_names) ? m.begin_street_names : [];
        const ruaNome = streetArr[0] || beginStreetArr[0] || 'Via sem nome';
        if (ruaNome && ruaNome !== 'Via sem nome' && ruaNome.length > 1) {
          nomesViasSet.add(ruaNome);
        }
        const shapeIdx = Math.min(
          Math.max(0, Number(m.begin_shape_index ?? 0)),
          Math.max(0, legCoords.length - 1)
        );
        const coordPasso: [number, number] = legCoords[shapeIdx] || [origem.lat, origem.lng];
        const distM = Math.round((Number(m.length ?? 0)) * 1000);
        const instrucao =
          typeof m.instruction === 'string' && m.instruction.trim().length > 0
            ? m.instruction.trim()
            : traduzirManobraOSRM(tipo, mod, exitNum);

        passos.push({
          instrucao,
          rua: ruaNome,
          distanciaMetros: distM,
          tipoManobra: tipo,
          modificador: mod,
          saidaRotunda: exitNum,
          coordenada: coordPasso,
          limiteViaKmh: estimarLimiteViaPortugal(ruaNome, ruaNome),
          faixas: extrairFaixasPasso({
            maneuver: { type: tipo, modifier: mod, exit: exitNum },
            name: ruaNome,
          }),
        });
      }
    }

    const vias = Array.from(nomesViasSet).slice(0, 3);
    const prefixoParagem = paragemIntermedia ? `Via ${paragemIntermedia.nome} • ` : '';
    const resumoVias =
      vias.length > 0 ? `${prefixoParagem}Via ${vias.join(', ')}` : `${prefixoParagem}${labelPrefix}`;

    const pontosNegrosRota = detetarPontosNegrosNaRota(coordsLatLng);
    const radaresRota = detetarRadaresNaRota(coordsLatLng, listaRadaresBase);
    const viasPontosNegros = Array.from(new Set(pontosNegrosRota.map((p) => p.via)));

    const ultimoCoord = coordsLatLng[coordsLatLng.length - 1];
    const distOffRoadM = ultimoCoord
      ? Math.round(calcularDistanciaMetros(ultimoCoord[0], ultimoCoord[1], destino.lat, destino.lng))
      : 0;
    const temAproximacaoOffRoad = Boolean(
      ultimoCoord && (destino.offRoad || distOffRoadM > 35) && distOffRoadM > 5
    );
    const aproximacaoOffRoad =
      temAproximacaoOffRoad && ultimoCoord
        ? {
            pontoEstrada: ultimoCoord,
            pontoDestino: [destino.lat, destino.lng] as [number, number],
            distanciaMetros: distOffRoadM,
            azimuteGraus: Math.round(
              calcularBearingGraus(ultimoCoord[0], ultimoCoord[1], destino.lat, destino.lng)
            ),
          }
        : undefined;

    return {
      id,
      resumo: aproximacaoOffRoad
        ? `${resumoVias} + ${aproximacaoOffRoad.distanciaMetros}m Off-Road (${aproximacaoOffRoad.azimuteGraus}°)`
        : resumoVias,
      distanciaKm,
      tempoEstimadoMin,
      atrasoTransitoMin: 0,
      temPortagens: false,
      indiceSinuosidade,
      incidentes: [],
      coordenadas: coordsLatLng,
      tipoVia,
      passos,
      pontosNegrosRota,
      radaresRota,
      incidentesTransitoRota: [],
      nivelTransito: 'livre',
      pontosNegrosCount: pontosNegrosRota.length,
      pontosNegrosVias: viasPontosNegros,
      pontosAmostragem: extrairPontosAmostragem(coordsObj, tempoEstimadoMin, horaPartida),
      aproximacaoOffRoad,
    };
  };

  const calcularDesvioOSRMFallback = async (
    fatorLateral: number,
    id: string,
    label: string,
    tipoVia: 'sem_portagens' | 'sinuosa'
  ): Promise<RotaCompleta | null> => {
    try {
      const midLat = (origem.lat + destino.lat) / 2;
      const midLng = (origem.lng + destino.lng) / 2;
      const dLat = destino.lat - origem.lat;
      const dLng = destino.lng - origem.lng;
      const viaLat = midLat - dLng * fatorLateral;
      const viaLng = midLng + dLat * fatorLateral;
      const coordsAlt = paragemIntermedia
        ? `${origem.lng},${origem.lat};${paragemIntermedia.lng},${paragemIntermedia.lat};${viaLng.toFixed(5)},${viaLat.toFixed(5)};${destino.lng},${destino.lat}`
        : `${origem.lng},${origem.lat};${viaLng.toFixed(5)},${viaLat.toFixed(5)};${destino.lng},${destino.lat}`;
      const urlAlt = `https://router.project-osrm.org/route/v1/driving/${coordsAlt}?overview=full&geometries=geojson&steps=true`;
      const resp = await fetch(urlAlt);
      if (!resp.ok) return null;
      const json = await resp.json();
      if (Array.isArray(json?.routes) && json.routes.length > 0) {
        return processarRotaOSRM(json.routes[0], id, label, false, tipoVia);
      }
      return null;
    } catch {
      return null;
    }
  };

  const rotasBrutasOSRM: any[] = [];
  if (resPrincipal.status === 'fulfilled' && Array.isArray(resPrincipal.value?.routes)) {
    rotasBrutasOSRM.push(...resPrincipal.value.routes);
  }

  if (rotasBrutasOSRM.length > 0) {
    rotas.push(processarRotaOSRM(rotasBrutasOSRM[0], 'rota_rapida', 'Trajeto Mais Rápido', true, 'rapida'));
  }

  let rotaSemPortagensPronta: RotaCompleta | null = null;
  if (
    resValhallaSemPortagens.status === 'fulfilled' &&
    resValhallaSemPortagens.value?.trip
  ) {
    rotaSemPortagensPronta = processarRotaValhalla(
      resValhallaSemPortagens.value.trip,
      'rota_sem_portagens',
      'Sem Portagens / Nacionais',
      'sem_portagens'
    );
  }
  if (!rotaSemPortagensPronta) {
    const altSemPortagemOSRM = rotasBrutasOSRM.slice(1).find((r) => {
      const steps = (r.legs || []).flatMap((l: any) => l.steps || []);
      const viasStr = steps.map((s: any) => `${s.ref || ''} ${s.name || ''}`).join(' ').toUpperCase();
      return !/ A(1|2|3|4|5|6|7|8|9|10|11|12|13|14|15|16|17|22|23|24|25|28|29|33|41|42) /.test(viasStr);
    });
    if (altSemPortagemOSRM) {
      rotaSemPortagensPronta = processarRotaOSRM(
        altSemPortagemOSRM,
        'rota_sem_portagens',
        'Sem Portagens / Nacionais',
        false,
        'sem_portagens'
      );
    } else {
      rotaSemPortagensPronta = await calcularDesvioOSRMFallback(
        0.14,
        'rota_sem_portagens',
        'Sem Portagens / Nacionais',
        'sem_portagens'
      );
    }
  }
  if (rotaSemPortagensPronta) {
    rotas.push(rotaSemPortagensPronta);
  }

  let rotaSinuosaPronta: RotaCompleta | null = null;
  if (
    resValhallaTouring.status === 'fulfilled' &&
    resValhallaTouring.value?.trip
  ) {
    rotaSinuosaPronta = processarRotaValhalla(
      resValhallaTouring.value.trip,
      'rota_sinuosa',
      'Estradas Nacionais / Touring',
      'sinuosa'
    );
  }
  if (!rotaSinuosaPronta) {
    if (rotasBrutasOSRM.length > 2) {
      rotaSinuosaPronta = processarRotaOSRM(
        rotasBrutasOSRM[2],
        'rota_sinuosa',
        'Estradas Nacionais / Touring',
        false,
        'sinuosa'
      );
    } else {
      rotaSinuosaPronta = await calcularDesvioOSRMFallback(
        -0.18,
        'rota_sinuosa',
        'Estradas Nacionais / Touring',
        'sinuosa'
      );
    }
  }
  if (rotaSinuosaPronta) {
    rotas.push(rotaSinuosaPronta);
  }

  if (tomtomApiKey.trim() && rotas.length > 0) {
    await Promise.all(
      rotas.map(async (r) => {
        const resumoTransito = await avaliarTransitoNaRota(tomtomApiKey, r.coordenadas);
        const atrasoAjustadoMota = Math.round(
          resumoTransito.atrasoTotalMin * fatorTransitoMota
        );
        r.atrasoTransitoMin = atrasoAjustadoMota;
        r.tempoEstimadoMin += atrasoAjustadoMota;
        r.incidentesTransitoRota = resumoTransito.incidentes;
        r.nivelTransito = resumoTransito.nivelFluxo;
        r.incidentes = resumoTransito.incidentes.map(
          (inc) =>
            `${inc.titulo} (${inc.via}): ${inc.descricao}${
              inc.atrasoMin > 0
                ? ` [+${Math.max(1, Math.round(inc.atrasoMin * fatorTransitoMota))}m mota / +${inc.atrasoMin}m carro]`
                : ''
            }`
        );
      })
    );
  }

  return rotas;
}
```[cite: 4, 5]

---

### 3. `src/services/habitLearningService.ts`

```ts
import { calcularDistanciaMetros } from '../data/pontosNegrosPT';
import { ViagemGravada } from './telemetryService';

export interface PadraoCorredorHabitual {
  id: string;
  destinoChave: string;
  viasFrequentes: string[];
  totalViagens: number;
  tempoMedioRealMin: number;
  ultimasDuracoesMin?: number[];
  velocidadeMediaRealKmh: number;
  faixasHorarias: Record<string, number>;
  diasSemana: Record<number, number>;
  ultimaViagemISO: string;
}

export interface PerfilHabitosConducao {
  versao: 1;
  totalViagensAnalisadas: number;
  totalKmAnalisados: number;
  velocidadeCruzeiroGlobalKmh: number;
  corredores: PadraoCorredorHabitual[];
  zonasAtencaoPessoal: Array<{
    lat: number;
    lng: number;
    ocorrencias: number;
    motivo: string;
  }>;
}

const STORAGE_KEY_HABITOS = 'motoatlas_habitos_conducao_v1';

function obterFaixaHoraria(date: Date): string {
  const h = date.getHours();
  if (h >= 6 && h < 10) return '06h-10h (Manhã)';
  if (h >= 10 && h < 14) return '10h-14h (Meio-dia)';
  if (h >= 14 && h < 17) return '14h-17h (Tarde)';
  if (h >= 17 && h < 21) return '17h-21h (Final de Tarde)';
  return '21h-06h (Noite)';
}

function normalizarDestinoChave(nomeViagem: string): string {
  const limpo = nomeViagem.replace(/\s*\[[^\]]+\]\s*$/, '').trim();
  return limpo || 'Passeio Livre';
}

function calcularMediaPonderadaRecente(duracoes: number[], fallbackMin: number): number {
  if (!Array.isArray(duracoes) || duracoes.length === 0) return fallbackMin;
  const recentes = duracoes.slice(-5);
  let somaPesos = 0;
  let somaValores = 0;
  recentes.forEach((d, idx) => {
    const peso = idx >= recentes.length - 2 ? 2.0 : 1.0;
    somaPesos += peso;
    somaValores += d * peso;
  });
  return Math.max(1, Math.round(somaValores / Math.max(1, somaPesos)));
}

export function carregarPerfilHabitos(): PerfilHabitosConducao {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_HABITOS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.corredores)) {
        return parsed;
      }
    }
  } catch {
    // fallback limpo
  }
  return {
    versao: 1,
    totalViagensAnalisadas: 0,
    totalKmAnalisados: 0,
    velocidadeCruzeiroGlobalKmh: 65,
    corredores: [],
    zonasAtencaoPessoal: [],
  };
}

export function guardarPerfilHabitos(perfil: PerfilHabitosConducao): void {
  try {
    localStorage.setItem(STORAGE_KEY_HABITOS, JSON.stringify(perfil));
  } catch {
    // ignora quota excedida
  }
}

export function limparPerfilHabitos(): PerfilHabitosConducao {
  const vazio: PerfilHabitosConducao = {
    versao: 1,
    totalViagensAnalisadas: 0,
    totalKmAnalisados: 0,
    velocidadeCruzeiroGlobalKmh: 65,
    corredores: [],
    zonasAtencaoPessoal: [],
  };
  guardarPerfilHabitos(vazio);
  return vazio;
}

export function registarViagemNosHabitos(
  viagem: ViagemGravada,
  resumoViaPrincipal?: string
): PerfilHabitosConducao {
  const perfil = carregarPerfilHabitos();
  if (viagem.distanciaKm < 0.5 || viagem.duracaoMin <= 0) return perfil;

  const dataRef = viagem.inicioIso ? new Date(viagem.inicioIso) : new Date();
  const faixa = obterFaixaHoraria(dataRef);
  const diaSem = dataRef.getDay();
  const destinoChave = normalizarDestinoChave(viagem.nome);

  const novoTotalViagens = perfil.totalViagensAnalisadas + 1;
  const novoTotalKm = Number((perfil.totalKmAnalisados + viagem.distanciaKm).toFixed(1));
  const novaVelGlobal = Math.round(
    (perfil.velocidadeCruzeiroGlobalKmh * perfil.totalViagensAnalisadas +
      viagem.velocidadeMediaKmh) /
      novoTotalViagens
  );

  const idxCorredor = perfil.corredores.findIndex(
    (c) => c.destinoChave.toLowerCase() === destinoChave.toLowerCase()
  );

  const viasNovas = resumoViaPrincipal
    ? resumoViaPrincipal
        .split(/[,•/-]/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 2 && s.length <= 28)
    : [];

  if (idxCorredor >= 0) {
    const atual = perfil.corredores[idxCorredor];
    const n = atual.totalViagens + 1;
    const viasSet = new Set([...atual.viasFrequentes, ...viasNovas]);
    const duracoesAnteriores = Array.isArray(atual.ultimasDuracoesMin)
      ? atual.ultimasDuracoesMin
      : [atual.tempoMedioRealMin];
    const novasDuracoes = [...duracoesAnteriores, viagem.duracaoMin].slice(-6);
    const tempoMedioPonderado = calcularMediaPonderadaRecente(novasDuracoes, viagem.duracaoMin);

    perfil.corredores[idxCorredor] = {
      ...atual,
      viasFrequentes: Array.from(viasSet).slice(0, 6),
      totalViagens: n,
      tempoMedioRealMin: tempoMedioPonderado,
      ultimasDuracoesMin: novasDuracoes,
      velocidadeMediaRealKmh: Math.round(
        (atual.velocidadeMediaRealKmh * atual.totalViagens + viagem.velocidadeMediaKmh) / n
      ),
      faixasHorarias: {
        ...atual.faixasHorarias,
        [faixa]: (atual.faixasHorarias[faixa] || 0) + 1,
      },
      diasSemana: {
        ...atual.diasSemana,
        [diaSem]: (atual.diasSemana[diaSem] || 0) + 1,
      },
      ultimaViagemISO: new Date().toISOString(),
    };
  } else {
    perfil.corredores.unshift({
      id: `hab_${Date.now()}`,
      destinoChave,
      viasFrequentes: viasNovas.slice(0, 6),
      totalViagens: 1,
      tempoMedioRealMin: viagem.duracaoMin,
      ultimasDuracoesMin: [viagem.duracaoMin],
      velocidadeMediaRealKmh: viagem.velocidadeMediaKmh,
      faixasHorarias: { [faixa]: 1 },
      diasSemana: { [diaSem]: 1 },
      ultimaViagemISO: new Date().toISOString(),
    });
    perfil.corredores = perfil.corredores.slice(0, 25);
  }

  for (let i = 1; i < viagem.pontos.length; i++) {
    const prev = viagem.pontos[i - 1];
    const curr = viagem.pontos[i];
    if (prev.speedKmh - curr.speedKmh >= 28 && prev.speedKmh >= 45) {
      const existente = perfil.zonasAtencaoPessoal.find(
        (z) => calcularDistanciaMetros(z.lat, z.lng, curr.lat, curr.lng) < 120
      );
      if (existente) {
        existente.ocorrencias += 1;
      } else {
        perfil.zonasAtencaoPessoal.unshift({
          lat: curr.lat,
          lng: curr.lng,
          ocorrencias: 1,
          motivo: 'Travagem forte recorrente detetada',
        });
      }
    }
  }
  perfil.zonasAtencaoPessoal = perfil.zonasAtencaoPessoal.slice(0, 30);

  const atualizado: PerfilHabitosConducao = {
    ...perfil,
    totalViagensAnalisadas: novoTotalViagens,
    totalKmAnalisados: novoTotalKm,
    velocidadeCruzeiroGlobalKmh: novaVelGlobal,
  };

  guardarPerfilHabitos(atualizado);
  return atualizado;
}

export function calcularEtaAjustadoPorHabitos(params: {
  destinoNome: string;
  tempoEstimadoMin: number;
  distanciaKm: number;
  perfilCondutor: 'urban' | 'standard' | 'touring';
  tipoVia: 'rapida' | 'sem_portagens' | 'sinuosa';
  agora?: Date;
}): {
  tempoAjustadoMin: number;
  usouHistoricoCorredor: boolean;
  amostrasCorredor: number;
} {
  const { destinoNome, tempoEstimadoMin, distanciaKm, perfilCondutor, tipoVia } = params;
  const perfil = carregarPerfilHabitos();
  if (!destinoNome || perfil.corredores.length === 0) {
    return {
      tempoAjustadoMin: Math.max(1, Math.round(tempoEstimadoMin)),
      usouHistoricoCorredor: false,
      amostrasCorredor: 0,
    };
  }

  const alvoLower = destinoNome.trim().toLowerCase();
  const corredor = perfil.corredores.find(
    (c) =>
      c.destinoChave.toLowerCase() === alvoLower ||
      c.destinoChave.toLowerCase().includes(alvoLower) ||
      alvoLower.includes(c.destinoChave.toLowerCase())
  );

  if (!corredor || corredor.totalViagens < 1 || corredor.tempoMedioRealMin <= 0) {
    return {
      tempoAjustadoMin: Math.max(1, Math.round(tempoEstimadoMin)),
      usouHistoricoCorredor: false,
      amostrasCorredor: 0,
    };
  }

  const duracoes =
    Array.isArray(corredor.ultimasDuracoesMin) && corredor.ultimasDuracoesMin.length > 0
      ? corredor.ultimasDuracoesMin
      : [corredor.tempoMedioRealMin];
  const mediaRealCorredor = calcularMediaPonderadaRecente(duracoes, corredor.tempoMedioRealMin);

  const pesoHistorico =
    perfilCondutor === 'urban' && tipoVia === 'rapida'
      ? Math.min(0.8, 0.45 + corredor.totalViagens * 0.1)
      : Math.min(0.6, 0.25 + corredor.totalViagens * 0.1);

  const tempoCombinado =
    mediaRealCorredor * pesoHistorico + tempoEstimadoMin * (1 - pesoHistorico);

  const limiteInferiorMin = Math.max(2, Math.round(distanciaKm * 0.6));
  const tempoFinal = Math.max(limiteInferiorMin, Math.round(tempoCombinado));

  return {
    tempoAjustadoMin: tempoFinal,
    usouHistoricoCorredor: true,
    amostrasCorredor: corredor.totalViagens,
  };
}

export function obterContextoHabitosParaDestino(
  destinoNome: string,
  agora: Date = new Date()
): {
  resumoPrompt: string;
  viasPreferidas: string[];
  tempoMedioHistoricoMin: number | null;
  alertaPreventivo: string | null;
} {
  const perfil = carregarPerfilHabitos();
  if (perfil.totalViagensAnalisadas === 0) {
    return {
      resumoPrompt: '',
      viasPreferidas: [],
      tempoMedioHistoricoMin: null,
      alertaPreventivo: null,
    };
  }

  const faixaAtual = obterFaixaHoraria(agora);
  const corredor = perfil.corredores.find(
    (c) =>
      destinoNome &&
      (c.destinoChave.toLowerCase().includes(destinoNome.toLowerCase()) ||
        destinoNome.toLowerCase().includes(c.destinoChave.toLowerCase()))
  );

  if (!corredor) {
    return {
      resumoPrompt: `Perfil habitual do motociclista: ${perfil.totalViagensAnalisadas} viagens registadas (${perfil.totalKmAnalisados} km), velocidade média habitual ${perfil.velocidadeCruzeiroGlobalKmh} km/h.`,
      viasPreferidas: [],
      tempoMedioHistoricoMin: null,
      alertaPreventivo: null,
    };
  }

  const viagensNestaFaixa = corredor.faixasHorarias[faixaAtual] || 0;
  const viasStr =
    corredor.viasFrequentes.length > 0
      ? `Vias habituais neste trajeto: ${corredor.viasFrequentes.join(', ')}.`
      : '';

  const alertaPreventivo =
    corredor.totalViagens >= 1
      ? `Trajeto habitual (${corredor.totalViagens}x • média real ${corredor.tempoMedioRealMin} min a ${corredor.velocidadeMediaRealKmh} km/h)${
          viagensNestaFaixa > 0 ? ` • Horário frequente (${faixaAtual})` : ''
        }`
      : null;

  return {
    resumoPrompt: `Histórico pessoal para "${corredor.destinoChave}": realizado ${corredor.totalViagens} vez(es), tempo médio real ${corredor.tempoMedioRealMin} min, velocidade média real ${corredor.velocidadeMediaRealKmh} km/h. ${viasStr} Horário atual: ${faixaAtual} (${viagensNestaFaixa} viagens anteriores nesta faixa). Dá preferência às rotas que passem pelas vias habituais do motociclista caso não tenham cortes ou acidentes graves.`,
    viasPreferidas: corredor.viasFrequentes,
    tempoMedioHistoricoMin: corredor.tempoMedioRealMin,
    alertaPreventivo,
  };
}
```[cite: 5]

---

### 4. `src/services/googleDriveGpxService.ts` e `src/services/soloDriveAutoSync.ts`

#### `src/services/googleDriveGpxService.ts`
```ts
export interface DriveGpxFileItem {
  id: string;
  name: string;
  modifiedTime: string;
  sizeBytes: number;
}

declare global {
  interface Window {
    google?: any;
  }
}

let gisScriptPromise: Promise<void> | null = null;

function carregarScriptGIS(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Sem janela'));
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisScriptPromise) return gisScriptPromise;

  gisScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Falha ao carregar Google Identity Services.'));
    document.head.appendChild(script);
  });

  return gisScriptPromise;
}

export async function autenticarGoogleDrive(
  clientId: string,
  forcarConsentimento = false
): Promise<string> {
  const cleanId = clientId.trim();
  if (!cleanId) {
    throw new Error('Introduz o Google OAuth Client ID nas definições do Drive.');
  }

  await carregarScriptGIS();

  return new Promise((resolve, reject) => {
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: cleanId,
      scope: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.readonly',
      callback: (resp: any) => {
        if (resp?.error) {
          reject(new Error(resp.error_description || resp.error));
          return;
        }
        if (resp?.access_token) {
          resolve(resp.access_token);
        } else {
          reject(new Error('Token de acesso Google Drive não recebido.'));
        }
      },
    });
    tokenClient.requestAccessToken({ prompt: forcarConsentimento ? 'consent' : '' });
  });
}

export async function obterOuCriarPastaDrive(
  accessToken: string,
  nomePasta: string
): Promise<string> {
  const safeName = nomePasta.trim() || 'MotoAtlas_Logs';
  const escaped = safeName.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const query = encodeURIComponent(
    `name='${escaped}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
  );

  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)&pageSize=5`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (searchRes.ok) {
    const data = await searchRes.json();
    if (Array.isArray(data.files) && data.files.length > 0) {
      return data.files[0].id;
    }
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: safeName,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });

  if (!createRes.ok) {
    throw new Error(`Não foi possível criar a pasta "${safeName}" no Google Drive.`);
  }

  const created = await createRes.json();
  return created.id;
}

export async function listarFicheirosGpxNoDrive(
  accessToken: string,
  nomePasta?: string
): Promise<DriveGpxFileItem[]> {
  let folderFilter = '';
  if (nomePasta && nomePasta.trim()) {
    const folderId = await obterOuCriarPastaDrive(accessToken, nomePasta);
    folderFilter = ` and '${folderId}' in parents`;
  }

  const q = encodeURIComponent(
    `name contains '.gpx' and trashed=false${folderFilter}`
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=50&fields=files(id,name,modifiedTime,size)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!res.ok) {
    throw new Error(`Erro HTTP ${res.status} ao listar ficheiros GPX no Google Drive.`);
  }

  const data = await res.json();
  const list = Array.isArray(data.files) ? data.files : [];
  return list.map((f: any) => ({
    id: f.id,
    name: f.name,
    modifiedTime: f.modifiedTime || '',
    sizeBytes: Number(f.size || 0),
  }));
}

export async function descarregarConteudoGpxDrive(
  accessToken: string,
  fileId: string
): Promise<string> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error(`Erro HTTP ${res.status} ao ler o ficheiro GPX do Drive.`);
  }
  return await res.text();
}

export async function arquivarGpxNoDrive(
  accessToken: string,
  nomePasta: string,
  fileName: string,
  xmlContent: string
): Promise<{ id?: string; name: string }> {
  const folderId = await obterOuCriarPastaDrive(accessToken, nomePasta);
  const finalName = fileName.endsWith('.gpx') ? fileName : `${fileName}.gpx`;
  const metadata = {
    name: finalName,
    parents: [folderId],
    mimeType: 'application/gpx+xml',
  };

  const boundary = '-------motoatlas_gpx_boundary_98765';
  const crlf = '\r\n';
  const body =
    `--${boundary}${crlf}` +
    `Content-Type: application/json; charset=UTF-8${crlf}${crlf}` +
    `${JSON.stringify(metadata)}${crlf}` +
    `--${boundary}${crlf}` +
    `Content-Type: application/gpx+xml${crlf}${crlf}` +
    `${xmlContent}${crlf}` +
    `--${boundary}--`;

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  if (!res.ok) {
    throw new Error(`Erro HTTP ${res.status} ao arquivar GPX no Google Drive.`);
  }

  const created = await res.json().catch(() => ({}));
  return { id: created?.id, name: created?.name || finalName };
}
```[cite: 7, 10]

#### `src/services/soloDriveAutoSync.ts`
```ts
import {
  autenticarGoogleDrive,
  arquivarGpxNoDrive,
} from './googleDriveGpxService';
import { gerarConteudoGPX, ViagemGravada } from './telemetryService';

const STORAGE_KEYS = {
  CLIENT_ID: 'motoatlas_gdrive_client_id',
  FOLDER_NAME: 'motoatlas_gdrive_folder',
  TOKEN: 'motoatlas_gdrive_token',
  TOKEN_EXPIRY: 'motoatlas_gdrive_token_expiry',
  PENDING_QUEUE: 'motoatlas_gdrive_pending_gpx',
  AUTO_SYNC_ENABLED: 'motoatlas_gdrive_auto_sync',
  TRIP_STATUS_MAP: 'motoatlas_gdrive_trip_status_v1',
};

export interface PendingGpxUpload {
  tripId?: string;
  fileName: string;
  xmlContent: string;
  createdAt: number;
}

export interface DriveSyncConfig {
  clientId: string;
  folderName: string;
  autoSyncEnabled: boolean;
  isConnected: boolean;
  pendingCount: number;
}

export type EstadoSyncDriveViagem = 'enviado' | 'pendente' | 'desativado' | 'erro';

export interface RegistoEstadoDriveViagem {
  estado: EstadoSyncDriveViagem;
  fileName?: string;
  atualizadoEm: string;
  erro?: string;
}

export function gerarNomeFicheiroGpxDrive(viagem: ViagemGravada): string {
  const baseDate = viagem.inicioIso ? new Date(viagem.inicioIso) : new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const dataPrefix = `${baseDate.getFullYear()}-${pad(baseDate.getMonth() + 1)}-${pad(
    baseDate.getDate()
  )}_${pad(baseDate.getHours())}h${pad(baseDate.getMinutes())}`;

  const tituloLimpo = viagem.nome
    .replace(/\[.*?\]/g, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 36);

  return `${dataPrefix}_${tituloLimpo || 'Solo'}.gpx`;
}

export function lerMapaEstadoDriveViagens(): Record<string, RegistoEstadoDriveViagem> {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.TRIP_STATUS_MAP);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {}
  return {};
}

export function gravarEstadoDriveViagem(
  tripId: string,
  info: RegistoEstadoDriveViagem
): Record<string, RegistoEstadoDriveViagem> {
  const mapa = lerMapaEstadoDriveViagens();
  mapa[tripId] = info;
  try {
    localStorage.setItem(STORAGE_KEYS.TRIP_STATUS_MAP, JSON.stringify(mapa));
  } catch {}
  return mapa;
}

export function obterConfiguracaoDriveSolo(): DriveSyncConfig {
  const clientId = localStorage.getItem(STORAGE_KEYS.CLIENT_ID) || '';
  const folderName = localStorage.getItem(STORAGE_KEYS.FOLDER_NAME) || 'MotoAtlas_Logs';
  const autoSyncEnabled = localStorage.getItem(STORAGE_KEYS.AUTO_SYNC_ENABLED) !== 'false';
  const token = localStorage.getItem(STORAGE_KEYS.TOKEN);
  let fila: PendingGpxUpload[] = [];
  try {
    fila = JSON.parse(localStorage.getItem(STORAGE_KEYS.PENDING_QUEUE) || '[]');
  } catch {
    fila = [];
  }

  return {
    clientId,
    folderName,
    autoSyncEnabled,
    isConnected: Boolean(clientId && token),
    pendingCount: Array.isArray(fila) ? fila.length : 0,
  };
}

export function guardarConfiguracaoDriveSolo(
  clientId: string,
  nomePasta = 'MotoAtlas_Logs',
  autoSyncEnabled = true
): void {
  localStorage.setItem(STORAGE_KEYS.CLIENT_ID, clientId.trim());
  localStorage.setItem(STORAGE_KEYS.FOLDER_NAME, nomePasta.trim() || 'MotoAtlas_Logs');
  localStorage.setItem(STORAGE_KEYS.AUTO_SYNC_ENABLED, String(autoSyncEnabled));
}

export async function ligarContaGoogleDriveSolo(clientId: string): Promise<void> {
  const cleanId = clientId.trim();
  if (!cleanId) {
    throw new Error('Introduz o Google OAuth Client ID antes de ligar.');
  }
  localStorage.setItem(STORAGE_KEYS.CLIENT_ID, cleanId);
  const token = await autenticarGoogleDrive(cleanId, true);
  localStorage.setItem(STORAGE_KEYS.TOKEN, token);
  localStorage.setItem(STORAGE_KEYS.TOKEN_EXPIRY, String(Date.now() + 3600 * 1000));
  await sincronizarPendentesDrive();
}

export function desligarContaGoogleDriveSolo(): void {
  localStorage.removeItem(STORAGE_KEYS.TOKEN);
  localStorage.removeItem(STORAGE_KEYS.TOKEN_EXPIRY);
}

async function obterTokenValido(): Promise<string> {
  const clientId = localStorage.getItem(STORAGE_KEYS.CLIENT_ID);
  if (!clientId) {
    throw new Error('Client ID do Google Drive não configurado.');
  }

  const cachedToken = localStorage.getItem(STORAGE_KEYS.TOKEN);
  const expiry = Number(localStorage.getItem(STORAGE_KEYS.TOKEN_EXPIRY) || 0);

  if (cachedToken && Date.now() < expiry - 120_000) {
    return cachedToken;
  }

  const novoToken = await autenticarGoogleDrive(clientId, false);
  localStorage.setItem(STORAGE_KEYS.TOKEN, novoToken);
  localStorage.setItem(STORAGE_KEYS.TOKEN_EXPIRY, String(Date.now() + 3600 * 1000));
  return novoToken;
}

export async function exportarViagemAutomaticoParaDrive(
  viagem: ViagemGravada
): Promise<{ status: EstadoSyncDriveViagem; fileName?: string; erro?: string }> {
  const config = obterConfiguracaoDriveSolo();
  const fileName = gerarNomeFicheiroGpxDrive(viagem);

  if (!config.autoSyncEnabled || !config.clientId) {
    gravarEstadoDriveViagem(viagem.id, {
      estado: 'desativado',
      fileName,
      atualizadoEm: new Date().toISOString(),
    });
    return { status: 'desativado', fileName };
  }

  const gpxXmlContent = gerarConteudoGPX(viagem);

  try {
    if (!navigator.onLine) {
      throw new Error('Sem ligação à internet');
    }

    const token = await obterTokenValido();
    const enviado = await arquivarGpxNoDrive(token, config.folderName, fileName, gpxXmlContent);

    gravarEstadoDriveViagem(viagem.id, {
      estado: 'enviado',
      fileName: enviado.name || fileName,
      atualizadoEm: new Date().toISOString(),
    });

    return { status: 'enviado', fileName: enviado.name || fileName };
  } catch (err: any) {
    guardarNaFilaPendente(viagem.id, fileName, gpxXmlContent);
    const mensagemErro = err?.message || 'Falha na sincronização imediata';
    gravarEstadoDriveViagem(viagem.id, {
      estado: 'pendente',
      fileName,
      atualizadoEm: new Date().toISOString(),
      erro: mensagemErro,
    });
    return {
      status: 'pendente',
      fileName,
      erro: mensagemErro,
    };
  }
}

function guardarNaFilaPendente(tripId: string, fileName: string, xmlContent: string): void {
  let fila: PendingGpxUpload[] = [];
  try {
    fila = JSON.parse(localStorage.getItem(STORAGE_KEYS.PENDING_QUEUE) || '[]');
  } catch {
    fila = [];
  }
  if (!fila.some((item) => item.fileName === fileName || (tripId && item.tripId === tripId))) {
    fila.push({ tripId, fileName, xmlContent, createdAt: Date.now() });
    localStorage.setItem(STORAGE_KEYS.PENDING_QUEUE, JSON.stringify(fila));
  }
}

export async function sincronizarPendentesDrive(): Promise<number> {
  let fila: PendingGpxUpload[] = [];
  try {
    fila = JSON.parse(localStorage.getItem(STORAGE_KEYS.PENDING_QUEUE) || '[]');
  } catch {
    fila = [];
  }
  if (!Array.isArray(fila) || fila.length === 0 || !navigator.onLine) return 0;

  const nomePasta = localStorage.getItem(STORAGE_KEYS.FOLDER_NAME) || 'MotoAtlas_Logs';
  let enviados = 0;
  const restantes: PendingGpxUpload[] = [];

  try {
    const token = await obterTokenValido();
    for (const item of fila) {
      try {
        const res = await arquivarGpxNoDrive(token, nomePasta, item.fileName, item.xmlContent);
        enviados++;
        if (item.tripId) {
          gravarEstadoDriveViagem(item.tripId, {
            estado: 'enviado',
            fileName: res.name || item.fileName,
            atualizadoEm: new Date().toISOString(),
          });
        }
      } catch {
        restantes.push(item);
      }
    }
  } catch {
    return 0;
  }

  localStorage.setItem(STORAGE_KEYS.PENDING_QUEUE, JSON.stringify(restantes));
  return enviados;
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void sincronizarPendentesDrive();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void sincronizarPendentesDrive();
    }
  });
}
```[cite: 8]

---

### 5. Bloco de Correção para `src/App.tsx`

No teu `src/App.tsx`, substitui os trechos correspondentes pelos pontos abaixo para resolver os três problemas no fluxo da aplicação:

1. **Desbloqueio das setas e avanço automático do passo (`indicePassoAtivo`) + recálculo de distância/ETA restante:**
```tsx
// Substitui o useEffect de navegação turn-by-turn e recálculo automático no App.tsx
useEffect(() => {
  if (!emNavegacao || !rotaSelecionada || !posicaoGpsAtual || !destino) {
    setDistanciaAteManobraMetros(null);
    return;
  }

  const passos = rotaSelecionada.passos;
  if (passos && passos.length > 0) {
    const idxSeguro = Math.min(Math.max(0, indicePassoAtivo), passos.length - 1);
    const passoCorrente = passos[idxSeguro];

    if (passoCorrente) {
      const distAtual = calcularDistanciaMetros(
        posicaoGpsAtual.lat,
        posicaoGpsAtual.lng,
        passoCorrente.coordenada[0],
        passoCorrente.coordenada[1]
      );
      setDistanciaAteManobraMetros(distAtual);

      // Desbloqueio imediato do passo 0 ("Iniciar marcha") quando já há movimento ou afastamento > 25m
      const saiuDoInicio =
        idxSeguro === 0 &&
        (distAtual > 25 || velocidadeAtualKmh >= 10) &&
        passos.length > 1;

      // Avanço normal quando próximo do nó da manobra atual (< 35m) ou quando o próximo passo já está mais perto
      const proximoPassoItem = passos[idxSeguro + 1];
      const distProximo = proximoPassoItem
        ? calcularDistanciaMetros(
            posicaoGpsAtual.lat,
            posicaoGpsAtual.lng,
            proximoPassoItem.coordenada[0],
            proximoPassoItem.coordenada[1]
          )
        : Infinity;

      const avancouPorProximidadeSeguinte =
        Boolean(proximoPassoItem) &&
        distProximo < 32 &&
        distAtual > distProximo + 12 &&
        velocidadeAtualKmh >= 5;

      if ((saiuDoInicio || distAtual < 35 || avancouPorProximidadeSeguinte) && idxSeguro < passos.length - 1) {
        const proximoIdx = idxSeguro + 1;
        setIndicePassoAtivo(proximoIdx);
        return;
      }

      const formatarTextoManobra = (p: typeof passoCorrente, distM: number) => {
        const ehRotunda = isManobraRotunda(p.tipoManobra, p.modificador);
        if (ehRotunda) {
          if (typeof p.saidaRotunda === 'number' && p.saidaRotunda > 0) {
            return distM <= 80
              ? `Saia na ${p.saidaRotunda}.ª saída.`
              : `Rotunda, ${p.saidaRotunda}.ª saída.`;
          }
          return distM <= 80 ? 'Saia da rotunda.' : 'Entre na rotunda.';
        }

        const viaAnterior = idxSeguro > 0 ? passos[idxSeguro - 1]?.rua : infoViaLivre?.nomeVia;
        const mesmaEstrada = saoMesmaVia(p.rua, viaAnterior);
        const alvoVia =
          p.rua && p.rua !== 'Via sem nome' && !mesmaEstrada ? ` para ${p.rua}` : '';

        if (distM <= 75) {
          return `Agora, ${p.instrucao}${alvoVia}.`;
        }

        const distArredondada =
          distM >= 1000
            ? formatarDistanciaVoz(distM)
            : `${Math.max(50, Math.round(distM / 50) * 50)} metros`;
        return `Em ${distArredondada}, ${p.instrucao}${alvoVia}.`;
      };

      const limiarPreAviso = velocidadeAtualKmh > 85 ? 450 : 280;
      const chavePreAviso = `${idxSeguro}_pre`;
      const chaveFinal = `${idxSeguro}_final`;

      if (distAtual <= limiarPreAviso && distAtual > 90 && !passosAnunciadosRef.current.has(chavePreAviso)) {
        passosAnunciadosRef.current.add(chavePreAviso);
        void falarComIntercom(formatarTextoManobra(passoCorrente, distAtual), vozAtiva, vozPtUri, {
          prioridadeAlta: false,
          manobraIndex: idxSeguro,
          passoAtualIndex: idxSeguro,
        });
      } else if (distAtual <= 70 && !passosAnunciadosRef.current.has(chaveFinal)) {
        passosAnunciadosRef.current.add(chaveFinal);
        void falarComIntercom(formatarTextoManobra(passoCorrente, distAtual), vozAtiva, vozPtUri, {
          prioridadeAlta: true,
          manobraIndex: idxSeguro,
          passoAtualIndex: idxSeguro,
        });
      }
    }
  }
}, [
  posicaoGpsAtual,
  emNavegacao,
  rotaSelecionada,
  indicePassoAtivo,
  destino,
  velocidadeAtualKmh,
  infoViaLivre?.nomeVia,
  vozAtiva,
  vozPtUri,
]);
