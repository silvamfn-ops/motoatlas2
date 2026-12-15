import { executarQueryOverpass } from './overpassClient';

export type CategoriaPOI = 'combustivel' | 'miradouro' | 'restaurante' | 'mecanica';

export interface PontoInteresse {
  id: string;
  nome: string;
  categoria: CategoriaPOI;
  lat: number;
  lng: number;
  marca?: string;
  horario?: string;
  distanciaRotaM?: number;
}

interface OverpassElement {
  id: number;
  type: 'node' | 'way' | 'relation';
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

interface OverpassResponse {
  elements?: OverpassElement[];
}

const cachePOIs = new Map<string, { timestamp: number; itens: PontoInteresse[] }>();
const TTL_CACHE_MS = 10 * 60 * 1000;

function filtroOverpassPorCategoria(categoria: CategoriaPOI): string {
  switch (categoria) {
    case 'combustivel':
      return 'nwr["amenity"="fuel"]';
    case 'miradouro':
      return 'nwr["tourism"="viewpoint"]';
    case 'restaurante':
      return 'nwr["amenity"~"^(restaurant|cafe|fast_food)$"]';
    case 'mecanica':
      return 'nwr["shop"~"^(motorcycle|motorcycle_repair|car_repair)$"]';
  }
}

function extrairCoordenadas(el: OverpassElement): { lat: number; lng: number } | null {
  if (typeof el.lat === 'number' && typeof el.lon === 'number') {
    return { lat: el.lat, lng: el.lon };
  }
  if (el.center && typeof el.center.lat === 'number' && typeof el.center.lon === 'number') {
    return { lat: el.center.lat, lng: el.center.lon };
  }
  return null;
}

function mapearElementosParaPOI(
  elements: OverpassElement[],
  categoria: CategoriaPOI
): PontoInteresse[] {
  const resultado: PontoInteresse[] = [];

  for (const el of elements) {
    const coords = extrairCoordenadas(el);
    if (!coords) continue;

    const tags = el.tags || {};
    const nomePadrao =
      categoria === 'combustivel'
        ? tags.brand || 'Posto de Combustível'
        : categoria === 'miradouro'
          ? 'Miradouro'
          : categoria === 'mecanica'
            ? 'Oficina / Assistência'
            : 'Restaurante / Café';

    resultado.push({
      id: `poi-${el.type}-${el.id}`,
      nome: tags.name || nomePadrao,
      categoria,
      lat: coords.lat,
      lng: coords.lng,
      marca: tags.brand || tags.operator,
      horario: tags.opening_hours,
    });
  }

  return resultado;
}

/**
 * Procura POIs num raio em torno de uma coordenada específica (ex: posição atual da mota).
 */
export async function procurarPOIsProximos(
  lat: number,
  lng: number,
  categoria: CategoriaPOI,
  raioMetros = 5000
): Promise<PontoInteresse[]> {
  const chaveCache = `raio:${categoria}:${lat.toFixed(2)}:${lng.toFixed(2)}:${raioMetros}`;
  const emCache = cachePOIs.get(chaveCache);
  if (emCache && Date.now() - emCache.timestamp < TTL_CACHE_MS) {
    return emCache.itens;
  }

  const filtro = filtroOverpassPorCategoria(categoria);
  const query = `
    [out:json][timeout:8];
    ${filtro}(around:${raioMetros},${lat},${lng});
    out center 40;
  `;

  const dados = await executarQueryOverpass<OverpassResponse>(query, 8500);
  if (!dados?.elements) return [];

  const itens = mapearElementosParaPOI(dados.elements, categoria);
  cachePOIs.set(chaveCache, { timestamp: Date.now(), itens });
  return itens;
}

/**
 * Procura POIs ao longo de uma polilinha de rota (lista de [lng, lat])
 * usando amostragem de pontos para manter a query Overpass leve e rápida.
 */
export async function procurarPOIsAoLongoDaRota(
  coordenadasRota: [number, number][],
  categoria: CategoriaPOI,
  corredorMetros = 1500
): Promise<PontoInteresse[]> {
  if (!coordenadasRota || coordenadasRota.length === 0) return [];

  const passo = Math.max(1, Math.floor(coordenadasRota.length / 12));
  const amostra: [number, number][] = [];
  for (let i = 0; i < coordenadasRota.length; i += passo) {
    amostra.push(coordenadasRota[i]);
  }
  const ultimo = coordenadasRota[coordenadasRota.length - 1];
  if (amostra[amostra.length - 1] !== ultimo) {
    amostra.push(ultimo);
  }

  const assinaturaRota = `${categoria}:${amostra[0][1].toFixed(2)},${amostra[0][0].toFixed(2)}->${ultimo[1].toFixed(2)},${ultimo[0].toFixed(2)}:${corredorMetros}`;
  const emCache = cachePOIs.get(assinaturaRota);
  if (emCache && Date.now() - emCache.timestamp < TTL_CACHE_MS) {
    return emCache.itens;
  }

  const filtro = filtroOverpassPorCategoria(categoria);
  const blocosAround = amostra
    .map(([lng, lat]) => `${filtro}(around:${corredorMetros},${lat.toFixed(5)},${lng.toFixed(5)});`)
    .join('\n');

  const query = `
    [out:json][timeout:10];
    (
      ${blocosAround}
    );
    out center 60;
  `;

  const dados = await executarQueryOverpass<OverpassResponse>(query, 10500);
  if (!dados?.elements) return [];

  const unicos = new Map<string, PontoInteresse>();
  for (const poi of mapearElementosParaPOI(dados.elements, categoria)) {
    unicos.set(poi.id, poi);
  }

  const itens = Array.from(unicos.values());
  cachePOIs.set(assinaturaRota, { timestamp: Date.now(), itens });
  return itens;
}
