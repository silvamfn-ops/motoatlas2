import { calcularDistanciaMetros } from '../data/pontosNegrosPT';
import { NivelTrafegoInstantaneo } from './rideConditionsService';

export interface PontoTelemetria {
  lat: number;
  lng: number;
  alt: number | null;
  speedKmh: number;
  leanDeg?: number | null;
  tempC?: number | null;
  windKmh?: number | null;
  humidityPct?: number | null;
  weatherCode?: number | null;
  weatherText?: string | null;
  trafficLevel?: NivelTrafegoInstantaneo | null;
  trafficSource?: 'tomtom_live' | 'gps_fluxo' | null;
  timestampISO: string;
}

export interface ViagemGravada {
  id: string;
  nome: string;
  data: string;
  inicioISO: string;
  fimISO: string;
  distanciaKm: number;
  duracaoMin: number;
  velocidadeMediaKmh: number;
  velocidadeMaxKmh: number;
  altitudeMaxM: number | null;
  inclinacaoMaxEsqGraus?: number;
  inclinacaoMaxDirGraus?: number;
  pontos: PontoTelemetria[];
}

export function resumirTelemetria(
  nome: string,
  pontos: PontoTelemetria[],
  inicioTimestampMs: number
): ViagemGravada | null {
  if (pontos.length < 2) return null;

  let distMetros = 0;
  let velMax = 0;
  let somaVel = 0;
  let altMax: number | null = null;
  let maxLeanEsq = 0;
  let maxLeanDir = 0;

  for (let i = 0; i < pontos.length; i++) {
    const p = pontos[i];
    if (p.speedKmh > velMax) velMax = p.speedKmh;
    somaVel += p.speedKmh;
    if (typeof p.alt === 'number' && !Number.isNaN(p.alt)) {
      if (altMax === null || p.alt > altMax) altMax = Math.round(p.alt);
    }
    if (typeof p.leanDeg === 'number' && !Number.isNaN(p.leanDeg)) {
      if (p.leanDeg < 0 && Math.abs(p.leanDeg) > maxLeanEsq) {
        maxLeanEsq = Math.round(Math.abs(p.leanDeg));
      } else if (p.leanDeg > 0 && p.leanDeg > maxLeanDir) {
        maxLeanDir = Math.round(p.leanDeg);
      }
    }
    if (i > 0) {
      distMetros += calcularDistanciaMetros(
        pontos[i - 1].lat,
        pontos[i - 1].lng,
        p.lat,
        p.lng
      );
    }
  }

  const distKm = Number((distMetros / 1000).toFixed(1));
  const duracaoMin = Math.max(1, Math.round((Date.now() - inicioTimestampMs) / 60000));
  const velMedia = Math.round(somaVel / pontos.length);
  const inicioISO = pontos[0]?.timestampISO || new Date(inicioTimestampMs).toISOString();
  const fimISO = pontos[pontos.length - 1]?.timestampISO || new Date().toISOString();

  return {
    id: `trip-${Date.now()}`,
    nome,
    data: new Date().toLocaleDateString('pt-PT', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }),
    inicioISO,
    fimISO,
    distanciaKm: distKm,
    duracaoMin,
    velocidadeMediaKmh: velMedia,
    velocidadeMaxKmh: Math.round(velMax),
    altitudeMaxM: altMax,
    inclinacaoMaxEsqGraus: maxLeanEsq,
    inclinacaoMaxDirGraus: maxLeanDir,
    pontos,
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function gerarConteudoGPX(viagem: ViagemGravada): string {
  const inicio = viagem.inicioISO || viagem.pontos[0]?.timestampISO || new Date().toISOString();
  const fim =
    viagem.fimISO ||
    viagem.pontos[viagem.pontos.length - 1]?.timestampISO ||
    new Date().toISOString();

  const trkpts = viagem.pontos
    .map((p) => {
      const eleTag = typeof p.alt === 'number' ? `<ele>${p.alt.toFixed(1)}</ele>` : '';
      const speedMs = (p.speedKmh / 3.6).toFixed(2);
      const leanTag =
        typeof p.leanDeg === 'number' && !Number.isNaN(p.leanDeg)
          ? `<motoatlas:lean>${Math.round(p.leanDeg)}</motoatlas:lean>`
          : '';
      const tempTag =
        typeof p.tempC === 'number' && !Number.isNaN(p.tempC)
          ? `<motoatlas:temp_c>${p.tempC}</motoatlas:temp_c>`
          : '';
      const windTag =
        typeof p.windKmh === 'number' && !Number.isNaN(p.windKmh)
          ? `<motoatlas:wind_kmh>${p.windKmh}</motoatlas:wind_kmh>`
          : '';
      const humTag =
        typeof p.humidityPct === 'number' && !Number.isNaN(p.humidityPct)
          ? `<motoatlas:humidity_pct>${p.humidityPct}</motoatlas:humidity_pct>`
          : '';
      const wCodeTag =
        typeof p.weatherCode === 'number' && !Number.isNaN(p.weatherCode)
          ? `<motoatlas:weather_code>${p.weatherCode}</motoatlas:weather_code>`
          : '';
      const wTextTag = p.weatherText
        ? `<motoatlas:weather_text>${escapeXml(p.weatherText)}</motoatlas:weather_text>`
        : '';
      const trafficTag = p.trafficLevel
        ? `<motoatlas:traffic>${escapeXml(p.trafficLevel)}</motoatlas:traffic>`
        : '';
      const trafficSrcTag = p.trafficSource
        ? `<motoatlas:traffic_source>${escapeXml(p.trafficSource)}</motoatlas:traffic_source>`
        : '';

      return `      <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lng.toFixed(6)}">
        ${eleTag}
        <time>${p.timestampISO}</time>
        <extensions>
          <speed>${speedMs}</speed>
          <motoatlas:speed_kmh>${Math.round(p.speedKmh)}</motoatlas:speed_kmh>
          ${leanTag}
          ${tempTag}
          ${windTag}
          ${humTag}
          ${wCodeTag}
          ${wTextTag}
          ${trafficTag}
          ${trafficSrcTag}
        </extensions>
      </trkpt>`;
    })
    .join('\n');

  const metaDesc = `Início: ${inicio} | Fim: ${fim} | Distância: ${viagem.distanciaKm} km | Duração: ${viagem.duracaoMin} min | Vel. Média: ${viagem.velocidadeMediaKmh} km/h | Vel. Máx: ${viagem.velocidadeMaxKmh} km/h | Inclinação Máx: ${viagem.inclinacaoMaxEsqGraus ?? 0}° Esq / ${viagem.inclinacaoMaxDirGraus ?? 0}° Dir`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="MotoAtlas Solo" xmlns="http://www.topografix.com/GPX/1/1" xmlns:motoatlas="https://motoatlas.app/ns/1">
  <metadata>
    <name>${escapeXml(viagem.nome)}</name>
    <desc>${escapeXml(metaDesc)}</desc>
    <time>${inicio}</time>
    <extensions>
      <motoatlas:start_time>${inicio}</motoatlas:start_time>
      <motoatlas:end_time>${fim}</motoatlas:end_time>
      <motoatlas:distance_km>${viagem.distanciaKm}</motoatlas:distance_km>
      <motoatlas:duration_min>${viagem.duracaoMin}</motoatlas:duration_min>
      <motoatlas:avg_speed_kmh>${viagem.velocidadeMediaKmh}</motoatlas:avg_speed_kmh>
      <motoatlas:max_speed_kmh>${viagem.velocidadeMaxKmh}</motoatlas:max_speed_kmh>
      <motoatlas:max_lean_left_deg>${viagem.inclinacaoMaxEsqGraus ?? 0}</motoatlas:max_lean_left_deg>
      <motoatlas:max_lean_right_deg>${viagem.inclinacaoMaxDirGraus ?? 0}</motoatlas:max_lean_right_deg>
    </extensions>
  </metadata>
  <trk>
    <name>${escapeXml(viagem.nome)}</name>
    <desc>${escapeXml(metaDesc)}</desc>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;
}

export function descarregarFicheiroGPX(viagem: ViagemGravada) {
  const gpxXml = gerarConteudoGPX(viagem);
  const blob = new Blob([gpxXml], { type: 'application/gpx+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = viagem.nome.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const dataIsoCurta = (viagem.inicioISO || new Date().toISOString())
    .slice(0, 16)
    .replace('T', '_')
    .replace(':', 'h');
  a.href = url;
  a.download = `motoatlas_${dataIsoCurta}_${slug}.gpx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
