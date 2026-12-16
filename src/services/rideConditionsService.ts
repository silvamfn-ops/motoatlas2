import { calcularDistanciaMetros } from '../data/pontosNegrosPT';
import { IncidenteTransito } from './trafficService';

export interface CondicoesClimaticasLog {
  tempC: number;
  ventoKmh: number;
  humidadePct: number;
  weatherCode: number;
  estadoTexto: string;
  timestampMs: number;
  lat: number;
  lng: number;
}

export type NivelTrafegoInstantaneo = 'fluido' | 'moderado' | 'intenso' | 'parado';

export interface SnapshotTrafegoLog {
  nivel: NivelTrafegoInstantaneo;
  fonte: 'tomtom_live' | 'gps_fluxo';
}

export function interpretarCodigoWMO(code: number): string {
  if (code === 0) return 'Céu limpo';
  if (code === 1 || code === 2) return 'Pouco nublado';
  if (code === 3) return 'Nublado';
  if (code === 45 || code === 48) return 'Nevoeiro';
  if (code >= 51 && code <= 57) return 'Chuvisco';
  if (code >= 61 && code <= 67) return 'Chuva';
  if (code >= 71 && code <= 77) return 'Neve';
  if (code >= 80 && code <= 82) return 'Aguaceiros';
  if (code >= 95) return 'Trovoada';
  return 'Variável';
}

/**
 * Consulta ligeira à Open-Meteo (gratuita e sem API key) para registar temperatura,
 * vento, humidade e estado do tempo durante o passeio.
 */
export async function obterClimaAtualOpenMeteo(
  lat: number,
  lng: number
): Promise<CondicoesClimaticasLog | null> {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(
      4
    )}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    const cur = data?.current;
    if (!cur) return null;

    const tempC = Math.round(Number(cur.temperature_2m ?? 18));
    const ventoKmh = Math.round(Number(cur.wind_speed_10m ?? 10));
    const humidadePct = Math.round(Number(cur.relative_humidity_2m ?? 60));
    const weatherCode = Number(cur.weather_code ?? 0);

    return {
      tempC,
      ventoKmh,
      humidadePct,
      weatherCode,
      estadoTexto: interpretarCodigoWMO(weatherCode),
      timestampMs: Date.now(),
      lat,
      lng,
    };
  } catch {
    return null;
  }
}

/**
 * Classifica o nível de trânsito no ponto GPS atual combinando incidentes TomTom Live
 * (quando disponíveis) com o rácio entre velocidade real e limite da via.
 */
export function avaliarTrafegoInstantaneo(params: {
  lat: number;
  lng: number;
  speedKmh: number;
  limiteViaKmh: number;
  incidentesProximos?: IncidenteTransito[];
  nivelRota?: 'fluido' | 'moderado' | 'intenso';
  temTomTom?: boolean;
}): SnapshotTrafegoLog {
  const {
    lat,
    lng,
    speedKmh,
    limiteViaKmh,
    incidentesProximos = [],
    nivelRota,
    temTomTom = false,
  } = params;

  const limiteRef = Math.max(30, limiteViaKmh || 50);

  // 1. Verificar se há incidente TomTom Live a menos de 900m da mota
  let incidentePerto: IncidenteTransito | null = null;
  let menorDist = Infinity;
  for (const inc of incidentesProximos) {
    const d = calcularDistanciaMetros(lat, lng, inc.lat, inc.lng);
    if (d <= 900 && d < menorDist) {
      menorDist = d;
      incidentePerto = inc;
    }
  }

  if (incidentePerto) {
    if (
      incidentePerto.tipo === 'estrada_cortada' ||
      incidentePerto.tipo === 'acidente' ||
      speedKmh <= 12
    ) {
      return { nivel: 'parado', fonte: 'tomtom_live' };
    }
    if (incidentePerto.gravidade === 'critica' || incidentePerto.gravidade === 'alta') {
      return { nivel: 'intenso', fonte: 'tomtom_live' };
    }
    return { nivel: 'moderado', fonte: 'tomtom_live' };
  }

  // 2. Inferência passiva pelo fluxo de velocidade real vs limite legal da estrada
  const racio = speedKmh / limiteRef;
  let nivel: NivelTrafegoInstantaneo = 'fluido';

  if (speedKmh <= 6 && limiteRef >= 50) {
    nivel = 'parado';
  } else if (racio < 0.35 && limiteRef >= 50) {
    nivel = 'intenso';
  } else if (racio < 0.6 && limiteRef >= 50) {
    nivel = 'moderado';
  } else if (nivelRota === 'intenso' && racio < 0.75) {
    nivel = 'intenso';
  } else if (nivelRota === 'moderado' && racio < 0.8) {
    nivel = 'moderado';
  }

  return {
    nivel,
    fonte: temTomTom ? 'tomtom_live' : 'gps_fluxo',
  };
}
