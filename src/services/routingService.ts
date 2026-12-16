import {
  detetarPontosNegrosNaRota,
  PontoNegroANSR,
} from '../data/pontosNegrosPT';
import {
  detetarRadaresNaRota,
  RADARES_SINCRO_PT,
  RadarSINCRO,
} from '../data/radaresPT';
import {
  consultarIncidentesEmRaio,
  filtrarIncidentesNaRota,
  IncidenteTransito,
} from './trafficService';

export interface LocalPonto {
  nome: string;
  subtitulo?: string;
  lat: number;
  lng: number;
  fonte?: 'google' | 'osm';
  categoria?: string;
}

export type PerfilCondutorMota = 'urban' | 'standard' | 'touring';

export interface ConfigPerfilCondutor {
  id: PerfilCondutorMota;
  nome: string;
  icone: string;
  resumoCurto: string;
  descricao: string;
  fatorTempoTransito: number;
  bonusScoreIA: Record<'rapida' | 'sem_portagens' | 'sinuosa', number>;
}

export const PERFIS_CONDUTOR_CONFIG: Record<PerfilCondutorMota, ConfigPerfilCondutor> = {
  urban: {
    id: 'urban',
    nome: 'Urban Rider',
    icone: '⚡',
    resumoCurto: 'Agilidade & Filtragem Urbana',
    descricao:
      'Mota ágil no trânsito citadino: reduz penalização de filas urbanas e prioriza vias rápidas e fluidez diária.',
    fatorTempoTransito: 0.72,
    bonusScoreIA: { rapida: 16, sem_portagens: 6, sinuosa: -14 },
  },
  standard: {
    id: 'standard',
    nome: 'Standard',
    icone: '🏍️',
    resumoCurto: 'Equilíbrio Polivalente',
    descricao:
      'Equilíbrio ideal entre rapidez, segurança em estrada nacional e conforto em deslocações mistas.',
    fatorTempoTransito: 1.0,
    bonusScoreIA: { rapida: 6, sem_portagens: 6, sinuosa: 4 },
  },
  touring: {
    id: 'touring',
    nome: 'Touring',
    icone: '🧳',
    resumoCurto: 'Malas Laterais / Pendura',
    descricao:
      'Condução com bagagem ou passageiro: privilegia estradas nacionais panorâmicas, curvas amplas e evita autoestradas monótonas.',
    fatorTempoTransito: 1.18,
    bonusScoreIA: { rapida: -8, sem_portagens: 14, sinuosa: 20 },
  },
};

export interface FaixaRodagem {
  direcoes: string[]; // 'straight' | 'left' | 'right' | 'slight left' | 'slight right' | 'uturn'
  ativa: boolean;
}

export interface PassoManobra {
  instrucao: string;
  rua: string;
  distanciaMetros: number;
  duracaoSegundos: number;
  coordenada: [number, number]; // [lat, lng]
  tipoManobra: string;
  modificador?: string;
  saidaRotunda?: number;
  anguloSaidaRotunda?: number; // Graus no relógio (0° = cima, 90° = direita, 180° = baixo, 270° = esquerda)
  limiteViaKmh: number;
  faixas?: FaixaRodagem[];
}

export interface RotaCompleta {
  id: string;
  nome: string;
  resumo: string;
  tipoVia: 'rapida' | 'sem_portagens' | 'sinuosa';
  temPortagens: boolean;
  indiceSinuosidade: number; // 0 a 100
  distanciaKm: number;
  tempoEstimadoMin: number;
  tempoTransitoExtraMin: number;
  nivelTransito: 'fluido' | 'moderado' | 'intenso';
  coordenadas: [number, number][]; // [lat, lng]
  passos: PassoManobra[];
  pontosNegrosRota: PontoNegroANSR[];
  radaresRota: RadarSINCRO[];
  incidentesTransitoRota: IncidenteTransito[];
}

export interface OpcoesPesquisaLocal {
  googleApiKey?: string;
  posicaoAtual?: { lat: number; lng: number } | null;
}

const TIPOS_GOOGLE_PT: Record<string, string> = {
  restaurant: 'Restaurante',
  cafe: 'Café / Pastelaria',
  bar: 'Bar',
  lodging: 'Alojamento / Hotel',
  hotel: 'Hotel',
  gas_station: 'Posto Combustível',
  tourist_attraction: 'Ponto Turístico',
  park: 'Parque / Miradouro',
  museum: 'Museu',
  hospital: 'Hospital',
  pharmacy: 'Farmácia',
  parking: 'Estacionamento',
  supermarket: 'Supermercado',
  shopping_mall: 'Centro Comercial',
};

function formatarTipoGooglePT(types?: string[]): string | undefined {
  if (!types || !Array.isArray(types)) return undefined;
  for (const t of types) {
    if (TIPOS_GOOGLE_PT[t]) return TIPOS_GOOGLE_PT[t];
  }
  return undefined;
}

/**
 * Pesquisa POIs (restaurantes, miradouros, hotéis, oficinas, moradas) na Google Places API (New)
 * quando o utilizador configura uma Google API Key válida.
 */
async function pesquisarGooglePlaces(
  query: string,
  googleApiKey: string,
  posicaoAtual?: { lat: number; lng: number } | null
): Promise<LocalPonto[]> {
  try {
    const body: Record<string, any> = {
      textQuery: query,
      languageCode: 'pt-PT',
      maxResultCount: 6,
    };

    if (posicaoAtual && Number.isFinite(posicaoAtual.lat) && Number.isFinite(posicaoAtual.lng)) {
      body.locationBias = {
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
          'places.displayName,places.formattedAddress,places.location,places.types',
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) return [];
    const data = await res.json();
    if (!Array.isArray(data.places)) return [];

    return data.places
      .filter((p: any) => p?.location && typeof p.location.latitude === 'number')
      .map((p: any) => ({
        nome: p.displayName?.text || query,
        subtitulo: p.formattedAddress || '',
        lat: p.location.latitude,
        lng: p.location.longitude,
        fonte: 'google' as const,
        categoria: formatarTipoGooglePT(p.types),
      }));
  } catch {
    return [];
  }
}

export async function pesquisarLocal(
  query: string,
  opcoes?: OpcoesPesquisaLocal
): Promise<LocalPonto[]> {
  const termo = query.trim();
  if (!termo) return [];

  const promessaGoogle =
    opcoes?.googleApiKey && opcoes.googleApiKey.trim().length > 15
      ? pesquisarGooglePlaces(termo, opcoes.googleApiKey, opcoes.posicaoAtual)
      : Promise.resolve<LocalPonto[]>([]);

  const promessaNominatim = (async (): Promise<LocalPonto[]> => {
    try {
      const viewboxParam = opcoes?.posicaoAtual
        ? `&viewbox=${(opcoes.posicaoAtual.lng - 0.6).toFixed(4)},${(
            opcoes.posicaoAtual.lat + 0.6
          ).toFixed(4)},${(opcoes.posicaoAtual.lng + 0.6).toFixed(4)},${(
            opcoes.posicaoAtual.lat - 0.6
          ).toFixed(4)}`
        : '';

      const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
        termo
      )}&limit=6&addressdetails=1&accept-language=pt${viewboxParam}`;

      const res = await fetch(url);
      if (!res.ok) return [];
      const data = await res.json();

      return data.map((item: any) => {
        const partes = (item.display_name || '').split(',');
        const nomePrincipal = item.name || partes[0]?.trim() || termo;
        const subtitulo = partes.slice(1, 4).join(',').trim();
        return {
          nome: nomePrincipal,
          subtitulo,
          lat: parseFloat(item.lat),
          lng: parseFloat(item.lon),
          fonte: 'osm' as const,
        };
      });
    } catch {
      return [];
    }
  })();

  const [resGoogle, resOsm] = await Promise.all([promessaGoogle, promessaNominatim]);

  // Combinar resultados dando prioridade aos POIs Google (restaurantes, lojas, atrações) e deduplicando coordenadas próximas
  const combinados: LocalPonto[] = [...resGoogle];
  for (const itemOsm of resOsm) {
    const jaExiste = combinados.some(
      (g) =>
        Math.abs(g.lat - itemOsm.lat) < 0.0012 && Math.abs(g.lng - itemOsm.lng) < 0.0012
    );
    if (!jaExiste) {
      combinados.push(itemOsm);
    }
  }

  return combinados.slice(0, 7);
}

/**
 * Deteta se uma manobra OSRM corresponde a uma rotunda, mesmo quando o tipo vem como 'turn'/'continue'
 * e o modificador ou nome da via indica rotunda.
 */
export function isManobraRotunda(tipoManobra?: string, modificador?: string): boolean {
  const t = (tipoManobra || '').toLowerCase();
  const m = (modificador || '').toLowerCase();
  return (
    t === 'roundabout' ||
    t === 'rotary' ||
    t === 'roundabout turn' ||
    t === 'exit roundabout' ||
    t === 'exit rotary' ||
    m.includes('roundabout') ||
    m.includes('rotary')
  );
}

/**
 * Calcula o ângulo real da saída da rotunda (0° = cima/em frente, 90° = direita, 180° = baixo, 270° = esquerda)
 * comparando o rumo de entrada na rotunda com o rumo da via de saída.
 */
function calcularAnguloSaidaRotundaOSRM(
  bearingBefore?: number,
  bearingAfter?: number,
  saida?: number
): number {
  if (
    typeof bearingBefore === 'number' &&
    typeof bearingAfter === 'number' &&
    Number.isFinite(bearingBefore) &&
    Number.isFinite(bearingAfter)
  ) {
    const rel = ((bearingAfter - bearingBefore) % 360 + 360) % 360;
    // Arredonda para os 4 eixos principais se estiver muito próximo, mantendo ângulos diagonais naturais
    if (rel >= 340 || rel <= 20) return 0; // Em frente (2.ª saída típica)
    if (rel >= 70 && rel <= 110) return 90; // Direita (1.ª saída típica)
    if (rel >= 160 && rel <= 200) return 180; // Inversão / Retorno (4.ª saída típica)
    if (rel >= 250 && rel <= 290) return 270; // Esquerda (3.ª saída típica)
    return Math.round(rel);
  }
  if (!saida || saida <= 0) return 0;
  if (saida === 1) return 90;
  if (saida === 2) return 0;
  if (saida === 3) return 270;
  return 180;
}

function traduzirManobraPT(maneuver: any): string {
  const tipo = (maneuver?.type || '').toLowerCase();
  const mod = (maneuver?.modifier || '').toLowerCase();
  const exit = maneuver?.exit;

  if (tipo === 'depart') return 'Iniciar marcha';
  if (tipo === 'arrive') return 'Chegou ao destino';
  if (isManobraRotunda(tipo, mod)) {
    return exit ? `Na rotunda, sair na ${exit}.ª saída` : 'Entrar na rotunda';
  }
  if (tipo === 'fork') {
    if (mod.includes('left')) return 'Manter-se à esquerda na bifurcação';
    if (mod.includes('right')) return 'Manter-se à direita na bifurcação';
    return 'Seguir na bifurcação';
  }
  if (tipo === 'merge') return 'Entrar na via principal';
  if (tipo === 'off ramp' || tipo === 'on ramp') {
    return mod.includes('left') ? 'Tomar acesso à esquerda' : 'Tomar acesso à direita';
  }

  switch (mod) {
    case 'left':
      return 'Virar à esquerda';
    case 'sharp left':
      return 'Curva fechada à esquerda';
    case 'slight left':
      return 'Manter-se à esquerda';
    case 'right':
      return 'Virar à direita';
    case 'sharp right':
      return 'Curva fechada à direita';
    case 'slight right':
      return 'Manter-se à direita';
    case 'uturn':
      return 'Fazer inversão de marcha';
    default:
      return 'Seguir em frente';
  }
}

function inferirLimiteVia(nomeVia: string, velocidadeMediaKmh: number): number {
  const via = (nomeVia || '').toUpperCase();
  if (/^A\d+/.test(via) || via.includes('AUTOESTRADA') || via.includes('AP-')) return 120;
  if (via.startsWith('IC') || via.startsWith('IP') || via.includes('CRIL') || via.includes('CREL') || via.includes('VCI')) {
    return 90;
  }
  if (via.startsWith('EN') || via.startsWith('N') || via.startsWith('ER')) return 70;
  if (velocidadeMediaKmh > 95) return 120;
  if (velocidadeMediaKmh > 70) return 90;
  if (velocidadeMediaKmh > 52) return 70;
  return 50;
}

/**
 * Calcula um índice de sinuosidade (0 a 100) com base nas mudanças de direção acumuladas
 * ao longo da geometria da rota (ideal para modo Curvy Roads / Mota).
 */
function calcularIndiceSinuosidade(coordenadas: [number, number][], distanciaKm: number): number {
  if (coordenadas.length < 5 || distanciaKm <= 0.5) return 15;
  let anguloAcumulado = 0;

  for (let i = 2; i < coordenadas.length; i += 2) {
    const p1 = coordenadas[i - 2];
    const p2 = coordenadas[i - 1];
    const p3 = coordenadas[i];

    const v1x = p2[1] - p1[1];
    const v1y = p2[0] - p1[0];
    const v2x = p3[1] - p2[1];
    const v2y = p3[0] - p2[0];

    const mag1 = Math.hypot(v1x, v1y);
    const mag2 = Math.hypot(v2x, v2y);
    if (mag1 > 0 && mag2 > 0) {
      const cosAng = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (mag1 * mag2)));
      const deg = (Math.acos(cosAng) * 180) / Math.PI;
      if (deg > 6 && deg < 145) {
        anguloAcumulado += deg;
      }
    }
  }

  const grausPorKm = anguloAcumulado / distanciaKm;
  return Math.min(98, Math.max(12, Math.round((grausPorKm / 45) * 100)));
}

function extrairPassosOSRM(route: any): PassoManobra[] {
  const passos: PassoManobra[] = [];
  if (!route?.legs) return passos;

  for (const leg of route.legs) {
    for (const step of leg.steps || []) {
      const dist = Math.round(step.distance || 0);
      const dur = Math.round(step.duration || 0);
      const velMedia = dur > 0 ? (dist / 1000) / (dur / 3600) : 50;
      const rua = step.name || step.ref || 'Via sem nome';
      const loc = step.maneuver?.location || [0, 0];

      // Extrair informação de faixas de rodagem (Lane Guidance) da primeira interseção do passo
      let faixas: FaixaRodagem[] | undefined;
      const primeiraIntersecao = step.intersections?.[0];
      if (primeiraIntersecao?.lanes && Array.isArray(primeiraIntersecao.lanes)) {
        faixas = primeiraIntersecao.lanes.map((lane: any) => ({
          direcoes: Array.isArray(lane.indications) ? lane.indications : ['straight'],
          ativa: Boolean(lane.valid),
        }));
      }

      const tipoMan = step.maneuver?.type || 'turn';
      const modMan = step.maneuver?.modifier;
      const exitNum = step.maneuver?.exit;
      const anguloRotunda = isManobraRotunda(tipoMan, modMan)
        ? calcularAnguloSaidaRotundaOSRM(
            step.maneuver?.bearing_before,
            step.maneuver?.bearing_after,
            exitNum
          )
        : undefined;

      passos.push({
        instrucao: traduzirManobraPT(step.maneuver),
        rua,
        distanciaMetros: dist,
        duracaoSegundos: dur,
        coordenada: [loc[1], loc[0]],
        tipoManobra: tipoMan,
        modificador: modMan,
        saidaRotunda: exitNum,
        anguloSaidaRotunda: anguloRotunda,
        limiteViaKmh: inferirLimiteVia(rua, velMedia),
        faixas,
      });
    }
  }

  return passos;
}

function construirRotaCompleta(
  id: string,
  nome: string,
  osrmRoute: any,
  tipoVia: 'rapida' | 'sem_portagens' | 'sinuosa',
  temPortagens: boolean,
  listaRadares: RadarSINCRO[],
  incidentesArea: IncidenteTransito[] = [],
  perfilCondutor: PerfilCondutorMota = 'standard'
): RotaCompleta {
  const coords: [number, number][] = (osrmRoute.geometry?.coordinates || []).map(
    (c: [number, number]) => [c[1], c[0]]
  );
  const distKm = Number(((osrmRoute.distance || 0) / 1000).toFixed(1));
  const durMinBase = Math.max(1, Math.round((osrmRoute.duration || 0) / 60));
  const sinuosidade = calcularIndiceSinuosidade(coords, distKm);

  const incidentesRota = filtrarIncidentesNaRota(coords, incidentesArea, 180);
  const fatorPerfil = PERFIS_CONDUTOR_CONFIG[perfilCondutor]?.fatorTempoTransito ?? 1.0;
  const atrasoBrutoMin = incidentesRota.reduce((acc, inc) => acc + inc.atrasoMinutos, 0);
  const atrasoTotalMin = Math.round(atrasoBrutoMin * fatorPerfil);
  const nivelTransito: 'fluido' | 'moderado' | 'intenso' =
    atrasoTotalMin >= 8 || incidentesRota.some((i) => i.gravidade === 'critica')
      ? 'intenso'
      : atrasoTotalMin >= 3 || incidentesRota.length > 0
      ? 'moderado'
      : 'fluido';

  return {
    id,
    nome,
    resumo: osrmRoute.legs?.[0]?.summary || nome,
    tipoVia,
    temPortagens,
    indiceSinuosidade: sinuosidade,
    distanciaKm: distKm,
    tempoEstimadoMin: durMinBase + atrasoTotalMin,
    tempoTransitoExtraMin: atrasoTotalMin,
    nivelTransito,
    coordenadas: coords,
    passos: extrairPassosOSRM(osrmRoute),
    pontosNegrosRota: detetarPontosNegrosNaRota(coords),
    radaresRota: detetarRadaresNaRota(coords, listaRadares),
    incidentesTransitoRota: incidentesRota,
  };
}

/**
 * Calcula até 3 perfis reais de rota para mota em paralelo:
 * 1. Rota Rápida (autoestradas e vias principais)
 * 2. Rota Sem Portagens (exclude=toll no OSRM)
 * 3. Rota Sinuosa / Curvy Roads (evita autoestradas + evita portagens, favorecendo nacionais e serra)
 */
export async function calcularRotasAlternativas(
  origem: LocalPonto,
  destino: LocalPonto,
  paragem?: LocalPonto | null,
  listaRadares: RadarSINCRO[] = RADARES_SINCRO_PT,
  tomtomApiKey?: string,
  perfilCondutor: PerfilCondutorMota = 'standard'
): Promise<RotaCompleta[]> {
  const pontos = paragem ? [origem, paragem, destino] : [origem, destino];
  const coordsStr = pontos.map((p) => `${p.lng},${p.lat}`).join(';');
  const baseUrl = `https://router.project-osrm.org/route/v1/driving/${coordsStr}?overview=full&geometries=geojson&steps=true`;

  const latMedia = (origem.lat + destino.lat) / 2;
  const lngMedia = (origem.lng + destino.lng) / 2;

  try {
    const [resRapidas, resSemPortagens, resCurvy, incidentesArea] = await Promise.all([
      fetch(`${baseUrl}&alternatives=true`).then((r) => (r.ok ? r.json() : null)),
      fetch(`${baseUrl}&exclude=toll`).then((r) => (r.ok ? r.json() : null)),
      fetch(`${baseUrl}&exclude=motorway,toll`).then((r) => (r.ok ? r.json() : null)),
      tomtomApiKey && tomtomApiKey.trim()
        ? consultarIncidentesEmRaio(tomtomApiKey, latMedia, lngMedia, 45)
        : Promise.resolve<IncidenteTransito[]>([]),
    ]);

    const rotasFinais: RotaCompleta[] = [];

    // 1. Rotas Rápidas (e alternativa rápida se existir)
    if (resRapidas?.routes?.length > 0) {
      resRapidas.routes.slice(0, 2).forEach((r: any, idx: number) => {
        const summaryUpper = (r.legs?.[0]?.summary || '').toUpperCase();
        const temPortagens = /\bA\d+\b/.test(summaryUpper) && !summaryUpper.includes('A22');
        rotasFinais.push(
          construirRotaCompleta(
            idx === 0 ? 'rota-rapida' : `rota-alt-${idx}`,
            idx === 0 ? 'Rota Mais Rápida' : 'Alternativa Principal',
            r,
            'rapida',
            temPortagens,
            listaRadares,
            incidentesArea,
            perfilCondutor
          )
        );
      });
    }

    // 2. Rota Sem Portagens (adiciona se tiver distância/geometria distinta)
    if (resSemPortagens?.routes?.length > 0) {
      const rNoToll = resSemPortagens.routes[0];
      const distNoToll = Number(((rNoToll.distance || 0) / 1000).toFixed(1));
      const jaExiste = rotasFinais.some((rf) => Math.abs(rf.distanciaKm - distNoToll) < 0.4);
      if (!jaExiste || rotasFinais.length === 0) {
        rotasFinais.push(
          construirRotaCompleta(
            'rota-sem-portagens',
            'Sem Portagens (Nacionais)',
            rNoToll,
            'sem_portagens',
            false,
            listaRadares,
            incidentesArea,
            perfilCondutor
          )
        );
      } else {
        // Marca a rota equivalente como isenta de portagens
        const eq = rotasFinais.find((rf) => Math.abs(rf.distanciaKm - distNoToll) < 0.4);
        if (eq) eq.temPortagens = false;
      }
    }

    // 3. Rota Sinuosa / Curvy Roads (evita autoestradas e portagens)
    if (resCurvy?.routes?.length > 0) {
      const rCurvy = resCurvy.routes[0];
      const distCurvy = Number(((rCurvy.distance || 0) / 1000).toFixed(1));
      const jaExiste = rotasFinais.some((rf) => Math.abs(rf.distanciaKm - distCurvy) < 0.5);
      if (!jaExiste) {
        rotasFinais.push(
          construirRotaCompleta(
            'rota-sinuosa',
            'Estrada Sinuosa (Curvy Roads)',
            rCurvy,
            'sinuosa',
            false,
            listaRadares,
            incidentesArea,
            perfilCondutor
          )
        );
      }
    }

    return rotasFinais;
  } catch {
    return [];
  }
}
