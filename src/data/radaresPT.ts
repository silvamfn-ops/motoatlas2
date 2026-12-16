import { distanciaMinimaARotaMetros } from './pontosNegrosPT';

export interface RadarSINCRO {
  id: string;
  via: string;
  local: string;
  tipo: 'instantaneo' | 'velocidade_media' | 'pessoal';
  limiteKmh: number;
  lat: number;
  lng: number;
  raioAlertaMetros: number;
}

/**
 * Base de dados de radares fixos e de velocidade média SINCRO (ANSR / PSP / GNR)
 * nos principais eixos rodoviários portugueses.
 */
export const RADARES_SINCRO_PT: RadarSINCRO[] = [
  {
    id: 'rad-ic19-queluz',
    via: 'IC19',
    local: 'Queluz / Palácio (Sentido Sintra-Lisboa)',
    tipo: 'instantaneo',
    limiteKmh: 80,
    lat: 38.7595,
    lng: -9.2591,
    raioAlertaMetros: 550,
  },
  {
    id: 'rad-ic19-cacem',
    via: 'IC19',
    local: 'Cacém / Rio de Mouro (Km 12.4)',
    tipo: 'instantaneo',
    limiteKmh: 80,
    lat: 38.7732,
    lng: -9.3145,
    raioAlertaMetros: 550,
  },
  {
    id: 'rad-a5-monsanto',
    via: 'A5',
    local: 'Viaduto Duarte Pacheco / Monsanto',
    tipo: 'instantaneo',
    limiteKmh: 80,
    lat: 38.7255,
    lng: -9.1765,
    raioAlertaMetros: 600,
  },
  {
    id: 'rad-a5-estadio',
    via: 'A5',
    local: 'Estádio Nacional / Linda-a-Velha (Km 6.8)',
    tipo: 'instantaneo',
    limiteKmh: 100,
    lat: 38.7162,
    lng: -9.2485,
    raioAlertaMetros: 600,
  },
  {
    id: 'rad-2abril-almada',
    via: 'IP7 / Ponte 25 de Abril',
    local: 'Acesso Norte / Tabuleiro',
    tipo: 'instantaneo',
    limiteKmh: 70,
    lat: 38.6985,
    lng: -9.1782,
    raioAlertaMetros: 650,
  },
  {
    id: 'rad-vasco-gama',
    via: 'A12 / Ponte Vasco da Gama',
    local: 'Tabuleiro Central (Controlo Velocidade Média)',
    tipo: 'velocidade_media',
    limiteKmh: 120,
    lat: 38.7615,
    lng: -9.0412,
    raioAlertaMetros: 800,
  },
  {
    id: 'rad-2circular-aeroporto',
    via: '2.ª Circular',
    local: 'Aeroporto / Encarnação',
    tipo: 'instantaneo',
    limiteKmh: 80,
    lat: 38.7685,
    lng: -9.1245,
    raioAlertaMetros: 500,
  },
  {
    id: 'rad-2circular-benfica',
    via: '2.ª Circular',
    local: 'Estádio da Luz / Benfica',
    tipo: 'instantaneo',
    limiteKmh: 80,
    lat: 38.7538,
    lng: -9.1872,
    raioAlertaMetros: 500,
  },
  {
    id: 'rad-a1-sacavem',
    via: 'A1',
    local: 'Sacavém / Bobadela (Km 2.5)',
    tipo: 'instantaneo',
    limiteKmh: 100,
    lat: 38.7985,
    lng: -9.1025,
    raioAlertaMetros: 600,
  },
  {
    id: 'rad-a1-mealhada',
    via: 'A1',
    local: 'Mealhada / Anadia (Velocidade Média)',
    tipo: 'velocidade_media',
    limiteKmh: 120,
    lat: 40.3845,
    lng: -8.4512,
    raioAlertaMetros: 800,
  },
  {
    id: 'rad-a2-alcacer',
    via: 'A2',
    local: 'Alcácer do Sal / Grândola (Km 82)',
    tipo: 'instantaneo',
    limiteKmh: 120,
    lat: 38.3412,
    lng: -8.5245,
    raioAlertaMetros: 750,
  },
  {
    id: 'rad-n120-sines',
    via: 'EN120',
    local: 'São Torpes / Porto Covo (Acesso Milfontes)',
    tipo: 'instantaneo',
    limiteKmh: 70,
    lat: 37.8825,
    lng: -8.7892,
    raioAlertaMetros: 550,
  },
  {
    id: 'rad-en125-faro',
    via: 'EN125',
    local: 'Patã / Boliqueime',
    tipo: 'instantaneo',
    limiteKmh: 70,
    lat: 37.1292,
    lng: -8.1485,
    raioAlertaMetros: 550,
  },
  {
    id: 'rad-vci-porto',
    via: 'VCI / A20',
    local: 'Antas / Estádio do Dragão',
    tipo: 'instantaneo',
    limiteKmh: 80,
    lat: 41.1625,
    lng: -8.5865,
    raioAlertaMetros: 550,
  },
  {
    id: 'rad-a29-espinho',
    via: 'A29',
    local: 'Espinho / Esmoriz (Velocidade Média)',
    tipo: 'velocidade_media',
    limiteKmh: 100,
    lat: 40.9852,
    lng: -8.6285,
    raioAlertaMetros: 750,
  },
];

export function detetarRadaresNaRota(
  coordenadasRota: [number, number][],
  listaRadares: RadarSINCRO[] = RADARES_SINCRO_PT,
  raioToleranciaMetros = 350
): RadarSINCRO[] {
  if (!coordenadasRota || coordenadasRota.length === 0) return [];
  const encontrados = new Map<string, RadarSINCRO>();

  for (const rad of listaRadares) {
    if (distanciaMinimaARotaMetros(rad.lat, rad.lng, coordenadasRota) <= raioToleranciaMetros) {
      encontrados.set(rad.id, rad);
    }
  }

  return Array.from(encontrados.values());
}

/**
 * Consulta dinâmica OpenStreetMap (Overpass) de radares fixos mapeados ao longo da rota
 * (funciona tanto em Portugal como em Espanha, útil para viagens pela Península Ibérica).
 */
export async function procurarRadaresOSMNaRota(
  coordenadasRota: [number, number][]
): Promise<RadarSINCRO[]> {
  if (!coordenadasRota || coordenadasRota.length < 2) return [];

  try {
    let minLat = 90,
      maxLat = -90,
      minLng = 180,
      maxLng = -180;
    for (const [lat, lng] of coordenadasRota) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    }

    // Evitar consultas excessivas se o bounding box for continental
    if (maxLat - minLat > 4.5 || maxLng - minLng > 4.5) return [];

    const pad = 0.03;
    const bbox = `${(minLat - pad).toFixed(4)},${(minLng - pad).toFixed(4)},${(
      maxLat + pad
    ).toFixed(4)},${(maxLng + pad).toFixed(4)}`;

    const query = `[out:json][timeout:6];node["highway"="speed_camera"](${bbox});out body 60;`;
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: query,
    });
    if (!res.ok) return [];
    const data = await res.json();

    const radaresOsm: RadarSINCRO[] = [];
    for (const el of data.elements || []) {
      if (typeof el.lat !== 'number' || typeof el.lon !== 'number') continue;
      if (distanciaMinimaARotaMetros(el.lat, el.lon, coordenadasRota) > 180) continue;

      const maxspeedRaw = el.tags?.maxspeed || '';
      const limite = parseInt(String(maxspeedRaw).replace(/\D/g, ''), 10) || 80;
      const via = el.tags?.ref || el.tags?.name || 'Radar OSM';

      radaresOsm.push({
        id: `osm-rad-${el.id}`,
        via,
        local: el.tags?.description || 'Radar Mapeado (PT/ES)',
        tipo: 'instantaneo',
        limiteKmh: limite,
        lat: el.lat,
        lng: el.lon,
        raioAlertaMetros: 550,
      });
    }

    return radaresOsm;
  } catch {
    return [];
  }
}
