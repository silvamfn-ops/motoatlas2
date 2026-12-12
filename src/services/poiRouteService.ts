import { LocalPonto } from './routingService';
import { calcularDistanciaMetros } from '../data/pontosNegrosPT';

export interface ParagemRota extends LocalPonto {
  categoria: 'combustivel' | 'cafe';
  distanciaAoTrajetoMetros: number;
}

export async function procurarParagensNaRota(
  coordenadasRota: Array<[number, number]>,
  categoria: 'combustivel' | 'cafe'
): Promise<ParagemRota[]> {
  if (!coordenadasRota || coordenadasRota.length === 0) return [];

  const indices = [
    Math.floor(coordenadasRota.length * 0.2),
    Math.floor(coordenadasRota.length * 0.45),
    Math.floor(coordenadasRota.length * 0.7),
    Math.floor(coordenadasRota.length * 0.9),
  ];

  const pontosUnicos = Array.from(new Set(indices))
    .map((idx) => coordenadasRota[idx])
    .filter(Boolean);

  const amenityFilter =
    categoria === 'combustivel'
      ? 'node["amenity"="fuel"]'
      : 'node["amenity"~"cafe|restaurant|fast_food"]';

  const subQueries = pontosUnicos
    .map(([lat, lng]) => `${amenityFilter}(around:1500,${lat.toFixed(4)},${lng.toFixed(4)});`)
    .join('\n');

  const query = `[out:json][timeout:8];(\n${subQueries}\n);out body 12;`;

  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: query,
    });
    if (!res.ok) return [];
    const data = await res.json();
    const elements = data.elements || [];

    const resultados: ParagemRota[] = [];
    const vistos = new Set<string>();

    for (const el of elements) {
      if (!el.lat || !el.lon) continue;
      const nome =
        el.tags?.name ||
        el.tags?.brand ||
        (categoria === 'combustivel' ? 'Posto de Combustível' : 'Café / Restaurante');

      const chave = `${nome}-${el.lat.toFixed(3)}`;
      if (vistos.has(chave)) continue;
      vistos.add(chave);

      let minDist = Infinity;
      for (let i = 0; i < coordenadasRota.length; i += 4) {
        const d = calcularDistanciaMetros(
          el.lat,
          el.lon,
          coordenadasRota[i][0],
          coordenadasRota[i][1]
        );
        if (d < minDist) minDist = d;
      }

      resultados.push({
        nome,
        subtitulo: `${el.tags?.['addr:street'] || 'Junto à rota'} (~${minDist} m do trajeto)`,
        lat: el.lat,
        lng: el.lon,
        categoria,
        distanciaAoTrajetoMetros: minDist,
      });
    }

    return resultados
      .sort((a, b) => a.distanciaAoTrajetoMetros - b.distanciaAoTrajetoMetros)
      .slice(0, 6);
  } catch {
    return [];
  }
}
