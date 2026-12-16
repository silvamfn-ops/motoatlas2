import { calcularDistanciaMetros } from '../data/pontosNegrosPT';
import { IncidenteTransito } from './trafficService';

export type NivelTrafegoLog = 'livre' | 'moderado' | 'lento' | 'parado';

export interface CondicoesClimaticasLog {
  tempC: number;
  ventoKmh: number;
  humidadePct: number;
  weatherCode: number;
  estadoTexto: string;
  pisoMolhado: boolean;
  atualizadoEmMs: number;
  lat: number;
  lng: number;
}

export function interpretarCodigoMeteoWMO(code: number): {
  texto: string;
  pisoMolhado: boolean;
} {
  if (code === 0) return { texto: 'Céu Limpo', pisoMolhado: false };
  if (code >= 1 && code <= 3) return { texto: 'Parcialmente Nublado', pisoMolhado: false };
  if (code === 45 || code === 48) return { texto: 'Nevoeiro', pisoMolhado: true };
  if (code >= 51 && code <= 57) return { texto: 'Chuvisco', pisoMolhado: true };
  if (code >= 61 && code <= 67) return { texto: 'Chuva', pisoMolhado: true };
  if (code >= 71 && code <= 77) return { texto: 'Neve / Granizo', pisoMolhado: true };
  if (code >= 80 && code <= 82) return { texto: 'Aguaceiros', pisoMolhado: true };
  if (code >= 95) return { texto: 'Trovoada', pisoMolhado: true };
  return { texto: 'Nublado', pisoMolhado: false };
}

export async function obterClimaAtualOpenMeteo(
  lat: number,
  lng: number
): Promise<CondicoesClimaticasLog | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(
      4
    )}&longitude=${lng.toFixed(
      4
    )}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&timezone=auto`;

    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) return null;

    const data = await res.json();
    const cur = data?.current;
    if (!cur || typeof cur.temperature_2m !== 'number') return null;

    const weatherCode = typeof cur.weather_code === 'number' ? cur.weather_code : 1;
    const { texto, pisoMolhado } = interpretarCodigoMeteoWMO(weatherCode);

    return {
      tempC: Number(cur.temperature_2m.toFixed(1)),
      ventoKmh: Math.round(typeof cur.wind_speed_10m === 'number' ? cur.wind_speed_10m : 0),
      humidadePct: Math.round(
        typeof cur.relative_humidity_2m === 'number' ? cur.relative_humidity_2m : 50
      ),
      weatherCode,
      estadoTexto: texto,
      pisoMolhado,
      atualizadoEmMs: Date.now(),
      lat,
      lng,
    };
  } catch {
    clearTimeout(timeout);
    return null;
  }
}

export function avaliarTrafegoInstantaneo(params: {
  lat: number;
  lng: number;
  speedKmh: number;
  limiteViaKmh: number;
  incidentesProximos: IncidenteTransito[];
  nivelRota?: NivelTrafegoLog;
  temTomTom: boolean;
}): { nivel: NivelTrafegoLog; fonte: 'TomTom Live' | 'Inferência Local'; atrasoMin: number } {
  const { lat, lng, speedKmh, limiteViaKmh, incidentesProximos, nivelRota, temTomTom } = params;

  if (temTomTom && incidentesProximos.length > 0) {
    const imediatos = incidentesProximos.filter(
      (inc) => calcularDistanciaMetros(lat, lng, inc.lat, inc.lng) <= 1200
    );
    if (imediatos.length > 0) {
      const atraso = imediatos.reduce((acc, i) => acc + i.atrasoMin, 0);
      const temCorte = imediatos.some((i) => i.tipo === 'corte_estrada');
      const temAcidente = imediatos.some((i) => i.tipo === 'acidente');
      if (temCorte || atraso >= 15 || speedKmh <= 12) {
        return { nivel: 'parado', fonte: 'TomTom Live', atrasoMin: atraso };
      }
      if (temAcidente || atraso >= 6 || speedKmh <= 35) {
        return { nivel: 'lento', fonte: 'TomTom Live', atrasoMin: atraso };
      }
      return { nivel: 'moderado', fonte: 'TomTom Live', atrasoMin: atraso };
    }
  }

  const refLimite = Math.max(40, limiteViaKmh || 50);
  const ratio = speedKmh / refLimite;

  if (speedKmh <= 8) {
    return { nivel: 'parado', fonte: 'Inferência Local', atrasoMin: 0 };
  }
  if (ratio < 0.35 && refLimite >= 70) {
    return { nivel: 'lento', fonte: 'Inferência Local', atrasoMin: 0 };
  }
  if (ratio < 0.55 && refLimite >= 80) {
    return { nivel: 'moderado', fonte: 'Inferência Local', atrasoMin: 0 };
  }

  if (temTomTom && nivelRota && nivelRota !== 'livre') {
    return { nivel: nivelRota, fonte: 'TomTom Live', atrasoMin: 0 };
  }

  return { nivel: 'livre', fonte: 'Inferência Local', atrasoMin: 0 };
}
