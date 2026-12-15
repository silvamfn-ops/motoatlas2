import { calcularDistanciaMetros } from '../data/pontosNegrosPT';

export interface PontoTelemetria {
  lat: number;
  lng: number;
  alt: number | null;
  speedKmh: number;
  leanDeg?: number | null;
  timestampISO: string;
}

export interface ViagemGravada {
  id: string;
  nome: string;
  dataInicio: string;
  dataFim?: string;
  inicioIso?: string;
  fimIso?: string;
  duracaoMin: number;
  distanciaKm: number;
  velocidadeMediaKmh: number;
  velocidadeMaxKmh: number;
  altitudeMaxM: number | null;
  inclinacaoMaxEsqGraus?: number;
  inclinacaoMaxDirGraus?: number;
  pontos: PontoTelemetria[];
}

function formatarCarimboDataHora(dateObj: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const d = pad(dateObj.getDate());
  const m = pad(dateObj.getMonth() + 1);
  const y = dateObj.getFullYear();
  const h = pad(dateObj.getHours());
  const min = pad(dateObj.getMinutes());
  return `${d}-${m}-${y} ${h}h${min}`;
}

export function gerarConteudoGPX(viagem: ViagemGravada): string {
  const trkpts = viagem.pontos
    .map((p) => {
      const eleTag = p.alt !== null ? `<ele>${Math.round(p.alt)}</ele>` : '';
      const velKmh = Math.max(0, Math.round(p.speedKmh));
      const velMs = (Math.max(0, p.speedKmh) / 3.6).toFixed(2);
      const hasLean = typeof p.leanDeg === 'number' && Number.isFinite(p.leanDeg);
      const leanRounded = hasLean ? Math.round(p.leanDeg as number) : null;
      const leanTag = leanRounded !== null ? `<motoatlas:lean_deg>${leanRounded}</motoatlas:lean_deg>` : '';
      const leanTxt =
        leanRounded !== null && leanRounded !== 0
          ? ` | Inclinação: ${Math.abs(leanRounded)}° ${leanRounded < 0 ? 'Esq' : 'Dir'}`
          : leanRounded === 0
          ? ' | Inclinação: 0°'
          : '';
      const extTag = `<extensions><speed>${velMs}</speed><gpxtpx:TrackPointExtension><gpxtpx:speed>${velMs}</gpxtpx:speed></gpxtpx:TrackPointExtension><motoatlas:speed_kmh>${velKmh}</motoatlas:speed_kmh>${leanTag}</extensions>`;
      return `      <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lng.toFixed(6)}">${eleTag}<time>${p.timestampISO}</time><cmt>${velKmh} km/h${leanTxt}</cmt>${extTag}</trkpt>`;
    })
    .join('\n');

  const descLean =
    (viagem.inclinacaoMaxEsqGraus || 0) > 0 || (viagem.inclinacaoMaxDirGraus || 0) > 0
      ? ` | Inclinação Máx: ${viagem.inclinacaoMaxEsqGraus || 0}° Esq / ${viagem.inclinacaoMaxDirGraus || 0}° Dir`
      : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="MotoAtlas Solo Premium v2.6.8" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1" xmlns:motoatlas="https://motoatlas.app/xmlschemas/v1">
  <metadata>
    <name>${viagem.nome.replace(/[<>&'"]/g, '')}</name>
    <desc>Distância: ${viagem.distanciaKm} km | Média: ${viagem.velocidadeMediaKmh} km/h | Máx: ${viagem.velocidadeMaxKmh} km/h${descLean}</desc>
    <time>${viagem.pontos[0]?.timestampISO || new Date().toISOString()}</time>
  </metadata>
  <trk>
    <name>${viagem.nome.replace(/[<>&'"]/g, '')}</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;
}

export function descarregarFicheiroGPX(viagem: ViagemGravada): void {
  const xml = gerarConteudoGPX(viagem);
  const blob = new Blob([xml], { type: 'application/gpx+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = viagem.nome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  a.href = url;
  a.download = `motoatlas-${slug || 'log-gpx'}.gpx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function resumirTelemetria(
  nomeBase: string,
  pontos: PontoTelemetria[],
  inicioMs: number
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
    if (p.alt !== null && (altMax === null || p.alt > altMax)) {
      altMax = Math.round(p.alt);
    }
    if (typeof p.leanDeg === 'number' && Number.isFinite(p.leanDeg)) {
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

  const fimDate = new Date();
  const inicioDate = new Date(inicioMs);
  const carimboInicio = formatarCarimboDataHora(inicioDate);
  const carimboFim = formatarCarimboDataHora(fimDate);

  const duracaoMin = Math.max(1, Math.round((fimDate.getTime() - inicioMs) / 60000));
  const distanciaKm = Number((distMetros / 1000).toFixed(1));
  const velocidadeMediaKmh = Math.round(somaVel / pontos.length);

  const tituloBase = (nomeBase || 'Registo GPS').trim();
  const nomeComDatas = `${tituloBase} [${carimboInicio} a ${carimboFim}]`;

  return {
    id: `trip_${Date.now()}`,
    nome: nomeComDatas,
    dataInicio: carimboInicio,
    dataFim: carimboFim,
    inicioIso: inicioDate.toISOString(),
    fimIso: fimDate.toISOString(),
    duracaoMin,
    distanciaKm,
    velocidadeMediaKmh,
    velocidadeMaxKmh: Math.round(velMax),
    altitudeMaxM: altMax,
    inclinacaoMaxEsqGraus: maxLeanEsq,
    inclinacaoMaxDirGraus: maxLeanDir,
    pontos,
  };
}
