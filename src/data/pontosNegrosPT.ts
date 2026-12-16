export interface PontoNegroANSR {
  id: string;
  via: string;
  zona: string;
  distrito: string;
  lat: number;
  lng: number;
  raioAlertaMetros: number;
  severidade: 'critica' | 'elevada';
  riscoMotociclistas: string;
}

/**
 * Base de dados de referência de Pontos Negros e Zonas de Acumulação de Acidentes (ZAA)
 * com especial sinistralidade em veículos de duas rodas (ANSR / IP / Brisa).
 */
export const PONTOS_NEGROS_ANSR: PontoNegroANSR[] = [
  {
    id: 'pn-ic19-cacem',
    via: 'IC19',
    zona: 'Cacém / Rinchoa (Km 11 - Km 14)',
    distrito: 'Lisboa',
    lat: 38.7715,
    lng: -9.3082,
    raioAlertaMetros: 600,
    severidade: 'critica',
    riscoMotociclistas: 'Troca brusca de via, travagens repentinas e junta de dilatação em curva.',
  },
  {
    id: 'pn-ic19-queluz',
    via: 'IC19',
    zona: 'Queluz / Palácio (Km 7 - Km 9)',
    distrito: 'Lisboa',
    lat: 38.7582,
    lng: -9.2615,
    raioAlertaMetros: 550,
    severidade: 'critica',
    riscoMotociclistas: 'Curva contra-curva de baixa aderência com piso húmido e trânsito intenso.',
  },
  {
    id: 'pn-a5-monsanto',
    via: 'A5',
    zona: 'Viaduto Duarte Pacheco / Monsanto (Km 2 - Km 4)',
    distrito: 'Lisboa',
    lat: 38.7248,
    lng: -9.1795,
    raioAlertaMetros: 600,
    severidade: 'critica',
    riscoMotociclistas: 'Vento lateral forte na saída de Monsanto e convergência rápida.',
  },
  {
    id: 'pn-2abril-almada',
    via: 'IP7 / Ponte 25 de Abril',
    zona: 'Tabuleiro Metálico & Portagens Almada',
    distrito: 'Setúbal / Lisboa',
    lat: 38.6895,
    lng: -9.1771,
    raioAlertaMetros: 750,
    severidade: 'critica',
    riscoMotociclistas: 'Grelha metálica escorregadia e rajadas de vento transversais.',
  },
  {
    id: 'pn-n247-cabo-roca',
    via: 'EN247',
    zona: 'Malveira da Serra / Cabo da Roca',
    distrito: 'Lisboa',
    lat: 38.7788,
    lng: -9.4862,
    raioAlertaMetros: 650,
    severidade: 'elevada',
    riscoMotociclistas: 'Curvas cegas, areia na berma e nevoeiro súbito.',
  },
  {
    id: 'pn-n10-infantado',
    via: 'EN10',
    zona: 'Reta do Infantado / Porto Alto',
    distrito: 'Santarém',
    lat: 38.9185,
    lng: -8.8742,
    raioAlertaMetros: 650,
    severidade: 'critica',
    riscoMotociclistas: 'Cruzamentos de nível e veículos agrícolas/pesados lentos.',
  },
  {
    id: 'pn-ic2-rio-maior',
    via: 'IC2 / EN1',
    zona: 'Asseiceira / Rio Maior',
    distrito: 'Santarém',
    lat: 39.3212,
    lng: -8.9385,
    raioAlertaMetros: 600,
    severidade: 'critica',
    riscoMotociclistas: 'Ultrapassagens em zona de visibilidade reduzida e tráfego pesado.',
  },
  {
    id: 'pn-en125-boliqueime',
    via: 'EN125',
    zona: 'Boliqueime / Quarteira',
    distrito: 'Faro',
    lat: 37.1315,
    lng: -8.1562,
    raioAlertaMetros: 600,
    severidade: 'critica',
    riscoMotociclistas: 'Acessos laterais sem visibilidade e asfalto polido.',
  },
  {
    id: 'pn-vci-freixo',
    via: 'VCI / A20',
    zona: 'Nó do Freixo / Ponte do Freixo',
    distrito: 'Porto',
    lat: 41.1432,
    lng: -8.5785,
    raioAlertaMetros: 600,
    severidade: 'critica',
    riscoMotociclistas: 'Entrecruzamento intenso de faixas e piso escorregadio à chuva.',
  },
  {
    id: 'pn-n222-douro',
    via: 'EN222',
    zona: 'Peso da Régua / Pinhão',
    distrito: 'Vila Real',
    lat: 41.1618,
    lng: -7.6542,
    raioAlertaMetros: 650,
    severidade: 'elevada',
    riscoMotociclistas: 'Curvas muito fechadas sem escapatória e gravilha nas bermas.',
  },
  {
    id: 'pn-n17-serra-estrela',
    via: 'EN17 / EN339',
    zona: 'Sabugueiro / Torre (Serra da Estrela)',
    distrito: 'Guarda',
    lat: 40.3512,
    lng: -7.6321,
    raioAlertaMetros: 700,
    severidade: 'elevada',
    riscoMotociclistas: 'Gelo negro na sombra, temperatura baixa e animais na via.',
  },
  {
    id: 'pn-a1-carregado',
    via: 'A1',
    zona: 'Nó do Carregado / Vila Franca (Km 28 - Km 33)',
    distrito: 'Lisboa',
    lat: 39.0155,
    lng: -8.9682,
    raioAlertaMetros: 650,
    severidade: 'elevada',
    riscoMotociclistas: 'Vento cruzado na lezíria e filas súbitas de pesados.',
  },
  {
    id: 'pn-n120-sines-milfontes',
    via: 'EN120 / CM1072',
    zona: 'Sines / Porto Covo / Vila Nova de Milfontes',
    distrito: 'Setúbal / Beja',
    lat: 37.8245,
    lng: -8.7685,
    raioAlertaMetros: 650,
    severidade: 'elevada',
    riscoMotociclistas: 'Vento marítimo lateral, areia soprada na faixa e cruzamentos rurais.',
  },
];

export function calcularDistanciaMetros(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371e3;
  const toRad = (v: number) => (v * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/**
 * Calcula a direção geográfica (bearing 0°..359°) entre dois pontos GPS.
 */
export function calcularBearingGraus(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (v: number) => (v * Math.PI) / 180;
  const toDeg = (v: number) => (v * 180) / Math.PI;
  const y = Math.sin(toRad(lng2 - lng1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lng2 - lng1));
  return Math.round((toDeg(Math.atan2(y, x)) + 360) % 360);
}

/**
 * Calcula a distância perpendicular (em metros) de um ponto GPS ao segmento de reta [A, B],
 * evitando falsos alertas de "fora de rota" em retas longas de autoestrada ou estradas nacionais.
 */
function distanciaPontoASegmentoMetros(
  pLat: number,
  pLng: number,
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number
): number {
  const cosLat = Math.cos((pLat * Math.PI) / 180);
  const ax = aLng * cosLat;
  const ay = aLat;
  const bx = bLng * cosLat;
  const by = bLat;
  const px = pLng * cosLat;
  const py = pLat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;

  if (lenSq === 0) {
    return calcularDistanciaMetros(pLat, pLng, aLat, aLng);
  }

  let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));

  const projLat = aLat + t * (bLat - aLat);
  const projLng = aLng + t * (bLng - aLng);

  return calcularDistanciaMetros(pLat, pLng, projLat, projLng);
}

/**
 * Calcula a menor distância (em metros) entre um ponto e a polilinha completa da rota
 * e devolve também o rumo (bearing) do segmento mais próximo da rota.
 */
export function analisarProximidadeRota(
  lat: number,
  lng: number,
  coordenadasRota: [number, number][]
): { distanciaMetros: number; rumoSegmentoGraus: number } {
  if (coordenadasRota.length === 0) {
    return { distanciaMetros: Infinity, rumoSegmentoGraus: 0 };
  }
  if (coordenadasRota.length === 1) {
    return {
      distanciaMetros: calcularDistanciaMetros(
        lat,
        lng,
        coordenadasRota[0][0],
        coordenadasRota[0][1]
      ),
      rumoSegmentoGraus: 0,
    };
  }

  let minDist = Infinity;
  let rumoMaisProximo = 0;

  for (let i = 0; i < coordenadasRota.length - 1; i++) {
    const a = coordenadasRota[i];
    const b = coordenadasRota[i + 1];
    const d = distanciaPontoASegmentoMetros(lat, lng, a[0], a[1], b[0], b[1]);
    if (d < minDist) {
      minDist = d;
      rumoMaisProximo = calcularBearingGraus(a[0], a[1], b[0], b[1]);
    }
  }

  return { distanciaMetros: minDist, rumoSegmentoGraus: rumoMaisProximo };
}

/**
 * Calcula a menor distância (em metros) entre um ponto e a polilinha completa da rota.
 */
export function distanciaMinimaARotaMetros(
  lat: number,
  lng: number,
  coordenadasRota: [number, number][]
): number {
  return analisarProximidadeRota(lat, lng, coordenadasRota).distanciaMetros;
}

export function detetarPontosNegrosNaRota(
  coordenadasRota: [number, number][],
  raioToleranciaMetros = 400
): PontoNegroANSR[] {
  if (!coordenadasRota || coordenadasRota.length === 0) return [];
  const encontrados = new Map<string, PontoNegroANSR>();

  for (const pn of PONTOS_NEGROS_ANSR) {
    if (distanciaMinimaARotaMetros(pn.lat, pn.lng, coordenadasRota) <= raioToleranciaMetros) {
      encontrados.set(pn.id, pn);
    }
  }

  return Array.from(encontrados.values());
}
