import { RadarSINCRO } from '../data/radaresPT';

export interface InfoViaAtual {
  nomeVia: string;
  limiteKmh: number;
  tipoEstrada: string;
}

function estimarLimitePorTipoHighway(highway?: string): number {
  if (!highway) return 50;
  if (highway === 'motorway' || highway === 'motorway_link') return 120;
  if (highway === 'trunk' || highway === 'trunk_link') return 100;
  if (highway === 'primary' || highway === 'secondary') return 90;
  if (highway === 'tertiary' || highway === 'unclassified') return 70;
  return 50;
}

export async function obterInfoViaAtualOSM(lat: number, lng: number): Promise<InfoViaAtual | null> {
  const query = `[out:json][timeout:6];way(around:45,${lat.toFixed(5)},${lng.toFixed(5)})["highway"~"motorway|trunk|primary|secondary|tertiary|residential|unclassified"];out body 3;`;
  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: query,
    });
    if (!res.ok) return null;
    const data = await res.json();
    const ways = data.elements || [];
    if (ways.length === 0) return null;

    // Prioriza vias com ref ou maxspeed definido
    const best =
      ways.find((w: any) => w.tags?.maxspeed && (w.tags?.ref || w.tags?.name)) ||
      ways.find((w: any) => w.tags?.ref || w.tags?.name) ||
      ways[0];

    const tags = best.tags || {};
    const nomeVia = tags.ref
      ? tags.name
        ? `${tags.ref} (${tags.name})`
        : tags.ref
      : tags.name || 'Via Local';

    let limiteKmh = estimarLimitePorTipoHighway(tags.highway);
    if (tags.maxspeed) {
      const parsed = parseInt(String(tags.maxspeed).replace(/\D/g, ''), 10);
      if (!Number.isNaN(parsed) && parsed >= 20 && parsed <= 130) {
        limiteKmh = parsed;
      }
    }

    return {
      nomeVia,
      limiteKmh,
      tipoEstrada: tags.highway || 'road',
    };
  } catch {
    return null;
  }
}

export async function procurarRadaresEmRaioOSM(
  lat: number,
  lng: number,
  raioMetros: number = 15000
): Promise<RadarSINCRO[]> {
  const query = `[out:json][timeout:8];node["highway"="speed_camera"](around:${raioMetros},${lat.toFixed(4)},${lng.toFixed(4)});out body 120;`;
  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: query,
    });
    if (!res.ok) return [];
    const data = await res.json();
    const elements = data.elements || [];

    const lista: RadarSINCRO[] = [];
    for (const el of elements) {
      if (!el.lat || !el.lon) continue;
      const parsedSpeed = parseInt(String(el.tags?.maxspeed || '').replace(/\D/g, ''), 10);
      const limiteKmh = !Number.isNaN(parsedSpeed) && parsedSpeed > 20 ? parsedSpeed : 90;
      lista.push({
        id: `osm-rad-${el.id}`,
        via: el.tags?.ref || el.tags?.name || 'Radar PT/ES',
        local: el.tags?.description || el.tags?.['addr:city'] || 'Radar OSM Verificado',
        tipo: 'osm_dinamico',
        limiteKmh,
        lat: el.lat,
        lng: el.lon,
        raioAlertaMetros: 550,
      });
    }
    return lista;
  } catch {
    return [];
  }
}

export function grausParaPontoCardeal(graus: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const idx = Math.round(((graus % 360) / 45)) % 8;
  return dirs[idx];
}
