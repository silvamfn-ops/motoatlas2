export interface InfoViaAtual {
  nomeVia: string;
  refVia?: string;
  limiteKmh: number;
  tipoEstrada: string;
}

const CARDINAL_PT = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];

export function grausParaPontoCardeal(graus: number): string {
  const norm = ((graus % 360) + 360) % 360;
  const idx = Math.round(norm / 45) % 8;
  return CARDINAL_PT[idx];
}

function inferirLimitePorClasseOSM(highway: string, ref: string): number {
  const r = (ref || '').toUpperCase();
  if (highway === 'motorway' || /^A\d+/.test(r) || r.startsWith('AP-')) return 120;
  if (highway === 'trunk' || r.startsWith('IC') || r.startsWith('IP') || r.includes('CRIL') || r.includes('CREL')) {
    return 90;
  }
  if (highway === 'primary' || highway === 'secondary' || r.startsWith('EN') || r.startsWith('N-')) {
    return 70;
  }
  if (highway === 'living_street') return 20;
  return 50;
}

/**
 * Consulta o nome da estrada atual e o limite de velocidade legal (maxspeed) em redor da posição GPS
 * para funcionamento no modo Condução Livre (sem destino definido).
 */
export async function obterInfoViaAtualOSM(
  lat: number,
  lng: number
): Promise<InfoViaAtual | null> {
  try {
    const query = `[out:json][timeout:5];way(around:55,${lat.toFixed(5)},${lng.toFixed(
      5
    )})["highway"~"motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street"];out tags 4;`;

    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: query,
    });
    if (!res.ok) return null;
    const data = await res.json();
    const ways = data.elements || [];
    if (ways.length === 0) return null;

    // Prioriza vias com ref/nome e limite explícito
    const melhor =
      ways.find((w: any) => w.tags?.maxspeed && (w.tags?.ref || w.tags?.name)) ||
      ways.find((w: any) => w.tags?.ref || w.tags?.name) ||
      ways[0];

    const tags = melhor.tags || {};
    const highway = tags.highway || 'unclassified';
    const ref = tags.ref || '';
    const nome = tags.name || '';
    const nomeVia =
      ref && nome && !nome.toUpperCase().includes(ref.toUpperCase())
        ? `${ref} • ${nome}`
        : ref || nome || 'Estrada Local';

    let limiteKmh = inferirLimitePorClasseOSM(highway, ref);
    if (tags.maxspeed) {
      const parsed = parseInt(String(tags.maxspeed).replace(/\D/g, ''), 10);
      if (parsed >= 20 && parsed <= 130) {
        limiteKmh = parsed;
      }
    }

    return {
      nomeVia,
      refVia: ref || undefined,
      limiteKmh,
      tipoEstrada: highway,
    };
  } catch {
    return null;
  }
}

/**
 * Pesquisa radares fixos OSM num raio de 15 km à volta da moto para o modo Condução Livre.
 */
export async function procurarRadaresEmRaioOSM(
  lat: number,
  lng: number,
  raioMetros = 15000
): Promise<
  Array<{
    id: string;
    via: string;
    local: string;
    tipo: 'instantaneo';
    limiteKmh: number;
    lat: number;
    lng: number;
    raioAlertaMetros: number;
  }>
> {
  try {
    const query = `[out:json][timeout:6];node(around:${raioMetros},${lat.toFixed(4)},${lng.toFixed(
      4
    )})["highway"="speed_camera"];out body 50;`;
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: query,
    });
    if (!res.ok) return [];
    const data = await res.json();

    return (data.elements || [])
      .filter((el: any) => typeof el.lat === 'number' && typeof el.lon === 'number')
      .map((el: any) => {
        const limite = parseInt(String(el.tags?.maxspeed || '').replace(/\D/g, ''), 10) || 80;
        return {
          id: `osm-free-${el.id}`,
          via: el.tags?.ref || el.tags?.name || 'Radar Fixo',
          local: el.tags?.description || 'Controlo de Velocidade (PT/ES)',
          tipo: 'instantaneo' as const,
          limiteKmh: limite,
          lat: el.lat,
          lng: el.lon,
          raioAlertaMetros: 550,
        };
      });
  } catch {
    return [];
  }
}
