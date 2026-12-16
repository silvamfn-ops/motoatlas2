import { distanciaMinimaARotaMetros } from '../data/pontosNegrosPT';
import { LocalPonto } from './routingService';

export interface ParagemRota extends LocalPonto {
  id: string;
  categoria: 'combustivel' | 'cafe';
  distanciaRotaMetros: number;
}

/**
 * Procura postos de combustível ou cafés/áreas de descanso situados a menos de 1.5 km
 * ao longo do trajeto ativo (usando OpenStreetMap Overpass API).
 */
export async function procurarParagensNaRota(
  coordenadasRota: [number, number][],
  categoria: 'combustivel' | 'cafe'
): Promise<ParagemRota[]> {
  if (!coordenadasRota || coordenadasRota.length < 2) return [];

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

  // Margem de ~2km em torno da caixa da rota
  const pad = 0.02;
  const bbox = `${(minLat - pad).toFixed(4)},${(minLng - pad).toFixed(4)},${(
    maxLat + pad
  ).toFixed(4)},${(maxLng + pad).toFixed(4)}`;

  const filtroAmenity =
    categoria === 'combustivel'
      ? `node["amenity"="fuel"](${bbox});way["amenity"="fuel"](${bbox});`
      : `node["amenity"~"cafe|restaurant|fast_food"](${bbox});`;

  const query = `[out:json][timeout:8];(${filtroAmenity});out center 40;`;

  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: query,
    });
    if (!res.ok) return [];
    const data = await res.json();
    const elementos = data.elements || [];

    const resultados: ParagemRota[] = [];
    for (const el of elementos) {
      const lat = el.lat ?? el.center?.lat;
      const lng = el.lon ?? el.center?.lon;
      if (typeof lat !== 'number' || typeof lng !== 'number') continue;

      const distRota = distanciaMinimaARotaMetros(lat, lng, coordenadasRota);
      if (distRota <= 1500) {
        const nomeBase =
          el.tags?.name ||
          el.tags?.brand ||
          (categoria === 'combustivel' ? 'Posto de Combustível' : 'Café / Paragem');
        const subtitulo =
          el.tags?.['addr:street'] ||
          el.tags?.operator ||
          `A ${distRota} m da rota`;

        resultados.push({
          id: `poi-${el.id}`,
          nome: nomeBase,
          subtitulo,
          lat,
          lng,
          categoria,
          distanciaRotaMetros: distRota,
        });
      }
    }

    return resultados
      .sort((a, b) => a.distanciaRotaMetros - b.distanciaRotaMetros)
      .slice(0, 8);
  } catch {
    return [];
  }
}
