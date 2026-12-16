import JSZip from 'jszip';
import { RotaCompleta, PassoManobra } from './routingService';
import { detetarPontosNegrosNaRota, calcularDistanciaMetros } from '../data/pontosNegrosPT';
import { detetarRadaresNaRota, RadarSINCRO, RADARES_SINCRO_PT } from '../data/radaresPT';

export interface RotaGPXSalva {
  id: string;
  nome: string;
  distanciaKm: number;
  coordenadas: [number, number][]; // [lat, lng]
  dataImportacao: string;
}

/**
 * Faz o parse de um ficheiro GPX XML para coordenadas [lat, lng]
 */
export function parseGPXString(xmlText: string, nomeFicheiro: string): RotaGPXSalva | null {
  try {
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlText, 'text/xml');

    const nomeTag =
      xmlDoc.querySelector('trk > name')?.textContent ||
      xmlDoc.querySelector('rte > name')?.textContent ||
      xmlDoc.querySelector('metadata > name')?.textContent ||
      nomeFicheiro.replace(/\.(gpx|kmz|kml)$/i, '');

    let pontos = Array.from(xmlDoc.querySelectorAll('trkpt'));
    if (pontos.length === 0) {
      pontos = Array.from(xmlDoc.querySelectorAll('rtept'));
    }
    if (pontos.length === 0) {
      pontos = Array.from(xmlDoc.querySelectorAll('wpt'));
    }

    const coordenadas: [number, number][] = [];
    for (const pt of pontos) {
      const lat = parseFloat(pt.getAttribute('lat') || '');
      const lng = parseFloat(pt.getAttribute('lon') || '');
      if (!Number.isNaN(lat) && !Number.isNaN(lng)) {
        coordenadas.push([lat, lng]);
      }
    }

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
      id: `gpx-${Date.now()}`,
      nome: nomeTag.trim() || 'Rota GPX',
      distanciaKm: Number((distMetros / 1000).toFixed(1)),
      coordenadas,
      dataImportacao: new Date().toLocaleDateString('pt-PT'),
    };
  } catch {
    return null;
  }
}

/**
 * Faz o parse de um ficheiro KML XML (Google Earth / Google My Maps) para coordenadas [lat, lng]
 */
export function parseKMLString(xmlText: string, nomeFicheiro: string): RotaGPXSalva | null {
  try {
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlText, 'text/xml');

    const nomeTag =
      xmlDoc.querySelector('Document > name')?.textContent ||
      xmlDoc.querySelector('Folder > name')?.textContent ||
      xmlDoc.querySelector('Placemark > name')?.textContent ||
      nomeFicheiro.replace(/\.(kmz|kml)$/i, '');

    const coordBlocks = Array.from(xmlDoc.querySelectorAll('LineString > coordinates'));
    const blocosAlvo =
      coordBlocks.length > 0
        ? coordBlocks
        : Array.from(xmlDoc.querySelectorAll('coordinates'));

    const coordenadas: [number, number][] = [];
    for (const block of blocosAlvo) {
      const raw = (block.textContent || '').trim();
      const tokens = raw.split(/\s+/);
      for (const tok of tokens) {
        const partes = tok.split(',');
        if (partes.length >= 2) {
          const lng = parseFloat(partes[0]);
          const lat = parseFloat(partes[1]);
          if (!Number.isNaN(lat) && !Number.isNaN(lng)) {
            const anterior = coordenadas[coordenadas.length - 1];
            if (!anterior || anterior[0] !== lat || anterior[1] !== lng) {
              coordenadas.push([lat, lng]);
            }
          }
        }
      }
    }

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
      id: `kmz-${Date.now()}`,
      nome: nomeTag.trim() || 'Trilho KMZ',
      distanciaKm: Number((distMetros / 1000).toFixed(1)),
      coordenadas,
      dataImportacao: new Date().toLocaleDateString('pt-PT'),
    };
  } catch {
    return null;
  }
}

/**
 * Importa automaticamente ficheiros .GPX, .KML ou .KMZ (arquivo ZIP com doc.kml interno)
 */
export async function importarFicheiroTrilho(file: File): Promise<RotaGPXSalva | null> {
  const nomeLower = file.name.toLowerCase();

  if (nomeLower.endsWith('.kmz')) {
    try {
      const zip = await JSZip.loadAsync(file);
      const kmlFile =
        zip.file('doc.kml') ||
        Object.values(zip.files).find((f) => !f.dir && f.name.toLowerCase().endsWith('.kml'));
      if (!kmlFile) return null;
      const kmlText = await kmlFile.async('string');
      return parseKMLString(kmlText, file.name);
    } catch {
      return null;
    }
  }

  const text = await file.text();
  if (nomeLower.endsWith('.kml')) {
    return parseKMLString(text, file.name);
  }
  return parseGPXString(text, file.name);
}

/**
 * Converte uma rota GPX importada numa RotaCompleta compatível com o Cockpit Turn-by-Turn
 */
export function converterGPXParaRotaCompleta(
  gpx: RotaGPXSalva,
  listaRadares: RadarSINCRO[] = RADARES_SINCRO_PT
): RotaCompleta {
  const coords = gpx.coordenadas;
  const passos: PassoManobra[] = [];

  // Cria pontos de controlo a cada ~2.5 km ao longo do trilho GPX
  const passoIntervalo = Math.max(1, Math.floor(coords.length / Math.max(2, Math.ceil(gpx.distanciaKm / 2.5))));

  for (let i = 0; i < coords.length; i += passoIntervalo) {
    const proxIdx = Math.min(coords.length - 1, i + passoIntervalo);
    const dist = calcularDistanciaMetros(
      coords[i][0],
      coords[i][1],
      coords[proxIdx][0],
      coords[proxIdx][1]
    );
    passos.push({
      instrucao: i === 0 ? 'Iniciar trilho GPX' : 'Seguir o trilho GPX',
      rua: gpx.nome,
      distanciaMetros: dist,
      duracaoSegundos: Math.round((dist / 1000 / 65) * 3600),
      coordenada: coords[i],
      tipoManobra: i === 0 ? 'depart' : 'continue',
      limiteViaKmh: 70,
    });
  }

  const ultimo = coords[coords.length - 1];
  passos.push({
    instrucao: 'Fim do trilho GPX',
    rua: gpx.nome,
    distanciaMetros: 0,
    duracaoSegundos: 0,
    coordenada: ultimo,
    tipoManobra: 'arrive',
    limiteViaKmh: 50,
  });

  return {
    id: gpx.id,
    nome: `GPX: ${gpx.nome}`,
    resumo: gpx.nome,
    tipoVia: 'sinuosa',
    temPortagens: false,
    indiceSinuosidade: 85,
    distanciaKm: gpx.distanciaKm,
    tempoEstimadoMin: Math.max(1, Math.round((gpx.distanciaKm / 65) * 60)),
    tempoTransitoExtraMin: 0,
    nivelTransito: 'fluido',
    coordenadas: coords,
    passos,
    pontosNegrosRota: detetarPontosNegrosNaRota(coords),
    radaresRota: detetarRadaresNaRota(coords, listaRadares),
    incidentesTransitoRota: [],
  };
}
