import { executarQueryOverpass } from './overpassClient';

export interface InfoViaAtual {
  nome: string;
  referencia?: string;
  limiteVelocidade?: number;
  tipoVia?: string;
  superficie?: string;
  iluminacao?: boolean;
}

export interface RadarOSM {
  id: string;
  lat: number;
  lng: number;
  limiteVelocidade?: number;
  direcao?: string;
}

interface OverpassElement {
  id: number;
  type: 'node' | 'way' | 'relation';
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
}

interface OverpassResponse {
  elements?: OverpassElement[];
}

function calcularDistanciaMetros(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function parseMaxSpeed(raw?: string): number | undefined {
  if (!raw) return undefined;
  const match = raw.match(/(\d+)/);
  if (!match) return undefined;
  const valor = parseInt(match[1], 10);
  if (raw.toLowerCase().includes('mph')) {
    return Math.round(valor * 1.60934);
  }
  return isNaN(valor) ? undefined : valor;
}

/**
 * Obtém o nome da estrada, código (ex: N2, A2, IC1) e limite de velocidade
 * para a posição GPS atual no modo Free Ride.
 */
export async function obterInfoViaAtualOSM(
  lat: number,
  lng: number,
  raioMetros = 35
): Promise<InfoViaAtual | null> {
  const query = `
    [out:json][timeout:6];
    way(around:${raioMetros},${lat},${lng})["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street)$"];
    out tags 5;
  `;

  const dados = await executarQueryOverpass<OverpassResponse>(query, 6500);
  if (!dados?.elements || dados.elements.length === 0) {
    return null;
  }

  const viaPrincipal =
    dados.elements.find((el) => el.tags?.ref || el.tags?.name) ||
    dados.elements[0];

  const tags = viaPrincipal.tags || {};
  const referencia = tags.ref;
  const nome = tags.name || referencia || 'Estrada sem nome';

  return {
    nome,
    referencia,
    limiteVelocidade: parseMaxSpeed(tags.maxspeed),
    tipoVia: tags.highway,
    superficie: tags.surface,
    iluminacao: tags.lit === 'yes',
  };
}

/**
 * Procura radares fixos de velocidade mapeados no OpenStreetMap num raio em torno da mota.
 */
export async function procurarRadaresEmRaioOSM(
  lat: number,
  lng: number,
  raioMetros = 2500
): Promise<RadarOSM[]> {
  const query = `
    [out:json][timeout:7];
    node(around:${raioMetros},${lat},${lng})["highway"="speed_camera"];
    out body;
  `;

  const dados = await executarQueryOverpass<OverpassResponse>(query, 7500);
  if (!dados?.elements) {
    return [];
  }

  return dados.elements
    .filter((el) => typeof el.lat === 'number' && typeof el.lon === 'number')
    .map((el) => ({
      id: `osm-radar-${el.id}`,
      lat: el.lat as number,
      lng: el.lon as number,
      limiteVelocidade: parseMaxSpeed(el.tags?.maxspeed),
      direcao: el.tags?.direction || el.tags?.['camera:direction'],
    }))
    .sort(
      (a, b) =>
        calcularDistanciaMetros(lat, lng, a.lat, a.lng) -
        calcularDistanciaMetros(lat, lng, b.lat, b.lng)
    );
}
