import { extrairPontosAmostragem } from './aiRouteService';
import { calcularDistanciaMetros, detetarPontosNegrosNaRota } from '../data/pontosNegrosPT';
import { detetarRadaresNaRota, RadarSINCRO, RADARES_SINCRO_PT } from '../data/radaresPT';
import { RotaCompleta } from './routingService';

export interface RotaGPXSalva {
  id: string;
  nome: string;
  dataImportacao: string;
  distanciaKm: number;
  coordenadas: Array<[number, number]>;
}

function construirRotaSalva(nome: string, coordenadas: Array<[number, number]>): RotaGPXSalva | null {
  if (coordenadas.length < 2) return null;

  let distMetros = 0;
  for (let i = 1; i < coordenadas.length; i++) {
    distMetros += calcularDistanciaMetros(
      coordenadas[i - 1][0],
      coordenadas[i - 1][1],
      coordenadas[i][0],
      coordenadas[i][1]
    );
  }

  return {
    id: `gpx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    nome,
    dataImportacao: new Date().toLocaleDateString('pt-PT'),
    distanciaKm: Math.max(1, Math.round(distMetros / 1000)),
    coordenadas,
  };
}

export function parseGPXParaRota(xmlText: string, fileName: string): RotaGPXSalva | null {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');

    const nameEl = doc.querySelector('trk > name, rte > name, metadata > name');
    const nome =
      nameEl?.textContent?.trim() ||
      fileName.replace(/\.gpx$/i, '').replace(/[_-]+/g, ' ');

    let pts = Array.from(doc.querySelectorAll('trkpt'));
    if (pts.length === 0) {
      pts = Array.from(doc.querySelectorAll('rtept'));
    }
    if (pts.length === 0) {
      pts = Array.from(doc.querySelectorAll('wpt'));
    }

    const coordenadas: Array<[number, number]> = [];
    for (const pt of pts) {
      const lat = parseFloat(pt.getAttribute('lat') || '');
      const lon = parseFloat(pt.getAttribute('lon') || '');
      if (!Number.isNaN(lat) && !Number.isNaN(lon)) {
        coordenadas.push([lat, lon]);
      }
    }

    return construirRotaSalva(nome, coordenadas);
  } catch {
    return null;
  }
}

export function parseKMLParaRota(xmlText: string, fileName: string): RotaGPXSalva | null {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');

    const nameEl =
      doc.querySelector('Document > name') ||
      doc.querySelector('Folder > name') ||
      doc.querySelector('Placemark > name');
    const nome =
      nameEl?.textContent?.trim() ||
      fileName.replace(/\.(kml|kmz)$/i, '').replace(/[_-]+/g, ' ');

    const coordenadas: Array<[number, number]> = [];

    // 1. Coordenadas KML padrão (<LineString><coordinates>lon,lat,alt ...</coordinates>)
    const coordNodes = Array.from(doc.getElementsByTagName('coordinates'));
    for (const node of coordNodes) {
      const raw = (node.textContent || '').trim();
      if (!raw) continue;
      const tokens = raw.split(/\s+/);
      for (const token of tokens) {
        const parts = token.split(',');
        if (parts.length >= 2) {
          const lon = parseFloat(parts[0]);
          const lat = parseFloat(parts[1]);
          if (Number.isFinite(lat) && Number.isFinite(lon)) {
            coordenadas.push([lat, lon]);
          }
        }
      }
    }

    // 2. Extensão Google Earth / GPS (<gx:coord>lon lat alt</gx:coord>)
    if (coordenadas.length < 2) {
      const gxCoords = Array.from(doc.getElementsByTagNameNS('*', 'coord'));
      for (const node of gxCoords) {
        const parts = (node.textContent || '').trim().split(/\s+/);
        if (parts.length >= 2) {
          const lon = parseFloat(parts[0]);
          const lat = parseFloat(parts[1]);
          if (Number.isFinite(lat) && Number.isFinite(lon)) {
            coordenadas.push([lat, lon]);
          }
        }
      }
    }

    return construirRotaSalva(nome, coordenadas);
  } catch {
    return null;
  }
}

/**
 * Extrai o ficheiro .kml interno de um arquivo .kmz (ZIP) usando apenas APIs nativas do browser.
 */
async function extrairKMLDeKMZ(buffer: ArrayBuffer): Promise<string | null> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const decoder = new TextDecoder('utf-8');

  let offset = 0;
  let fallbackXml: string | null = null;

  while (offset + 30 <= bytes.length) {
    const signature = view.getUint32(offset, true);
    // Local file header signature: 0x04034b50
    if (signature !== 0x04034b50) break;

    const flags = view.getUint16(offset + 6, true);
    const compression = view.getUint16(offset + 8, true);
    let compressedSize = view.getUint32(offset + 18, true);
    const fileNameLen = view.getUint16(offset + 26, true);
    const extraFieldLen = view.getUint16(offset + 28, true);

    const nameStart = offset + 30;
    const nameEnd = nameStart + fileNameLen;
    if (nameEnd > bytes.length) break;

    const entryName = decoder.decode(bytes.slice(nameStart, nameEnd));
    const dataStart = nameEnd + extraFieldLen;

    // Se bit 3 de flags estiver ativo (data descriptor), procurar próxima assinatura ZIP
    if ((flags & 0x08) !== 0 && compressedSize === 0) {
      let scan = dataStart;
      while (scan + 4 <= bytes.length) {
        const sig = view.getUint32(scan, true);
        if (sig === 0x08074b50) {
          compressedSize = view.getUint32(scan + 8, true);
          break;
        }
        if (sig === 0x04034b50 || sig === 0x02014b50) {
          compressedSize = scan - dataStart;
          break;
        }
        scan++;
      }
    }

    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.length) break;

    if (entryName.toLowerCase().endsWith('.kml')) {
      const compData = bytes.slice(dataStart, dataEnd);
      let xmlText: string | null = null;

      if (compression === 0) {
        xmlText = decoder.decode(compData);
      } else if (compression === 8 && typeof DecompressionStream !== 'undefined') {
        const ds = new DecompressionStream('deflate-raw');
        const writer = ds.writable.getWriter();
        writer.write(compData);
        writer.close();
        const decompressedBuf = await new Response(ds.readable).arrayBuffer();
        xmlText = decoder.decode(decompressedBuf);
      }

      if (xmlText) {
        if (entryName.toLowerCase() === 'doc.kml') return xmlText;
        if (!fallbackXml) fallbackXml = xmlText;
      }
    }

    offset = dataEnd;
    if ((flags & 0x08) !== 0 && offset + 16 <= bytes.length && view.getUint32(offset, true) === 0x08074b50) {
      offset += 16;
    }
  }

  return fallbackXml;
}

export async function importarFicheiroTrilho(file: File): Promise<RotaGPXSalva | null> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.kmz')) {
    const buf = await file.arrayBuffer();
    const kmlText = await extrairKMLDeKMZ(buf);
    if (!kmlText) return null;
    return parseKMLParaRota(kmlText, file.name);
  }
  const text = await file.text();
  if (lower.endsWith('.kml')) {
    return parseKMLParaRota(text, file.name);
  }
  return parseGPXParaRota(text, file.name);
}

export function converterGPXParaRotaCompleta(
  gpx: RotaGPXSalva,
  listaRadares: RadarSINCRO[] = RADARES_SINCRO_PT
): RotaCompleta {
  const tempoEstimadoMin = Math.max(5, Math.round((gpx.distanciaKm / 65) * 60));
  const pontosNegrosRota = detetarPontosNegrosNaRota(gpx.coordenadas);
  const radaresRota = detetarRadaresNaRota(gpx.coordenadas, listaRadares);
  const viasPontosNegros = Array.from(new Set(pontosNegrosRota.map((p) => p.via)));
  const coordsObj = gpx.coordenadas.map(([lat, lng]) => ({ lat, lng }));

  const passos = [];
  const total = gpx.coordenadas.length;
  const numWaypoints = Math.min(12, Math.max(2, Math.floor(total / 15)));
  const stepIdx = Math.max(1, Math.floor((total - 1) / numWaypoints));

  for (let i = 0; i < total; i += stepIdx) {
    const isUltimo = i + stepIdx >= total - 1;
    const proxIdx = isUltimo ? total - 1 : i + stepIdx;
    const dist = calcularDistanciaMetros(
      gpx.coordenadas[i][0],
      gpx.coordenadas[i][1],
      gpx.coordenadas[proxIdx][0],
      gpx.coordenadas[proxIdx][1]
    );
    passos.push({
      instrucao: isUltimo ? 'Chegada ao fim do trilho' : 'Seguir trilho importado',
      rua: gpx.nome,
      distanciaMetros: dist,
      tipoManobra: isUltimo ? 'arrive' : 'straight',
      coordenada: gpx.coordenadas[proxIdx],
      limiteViaKmh: 90,
      faixas: [{ direcao: 'straight' as const, ativa: true }],
    });
    if (isUltimo) break;
  }

  return {
    id: gpx.id,
    resumo: `Trilho: ${gpx.nome}`,
    distanciaKm: gpx.distanciaKm,
    tempoEstimadoMin,
    atrasoTransitoMin: 0,
    temPortagens: false,
    indiceSinuosidade: 75,
    incidentes: [],
    coordenadas: gpx.coordenadas,
    tipoVia: 'sinuosa',
    passos,
    pontosNegrosRota,
    radaresRota,
    incidentesTransitoRota: [],
    nivelTransito: 'livre',
    pontosNegrosCount: pontosNegrosRota.length,
    pontosNegrosVias: viasPontosNegros,
    pontosAmostragem: extrairPontosAmostragem(coordsObj, tempoEstimadoMin, new Date()),
  };
}
