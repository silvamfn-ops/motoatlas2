import { distanciaMinimaARotaMetros } from '../data/pontosNegrosPT';

export interface IncidenteTransito {
  id: string;
  tipo: 'acidente' | 'engarrafamento' | 'obras' | 'estrada_cortada' | 'perigo_via';
  gravidade: 'baixa' | 'moderada' | 'alta' | 'critica';
  titulo: string;
  descricao: string;
  via: string;
  lat: number;
  lng: number;
  atrasoMinutos: number;
}

const ICON_CATEGORY_MAP: Record<number, { tipo: IncidenteTransito['tipo']; titulo: string }> = {
  1: { tipo: 'acidente', titulo: 'Acidente na via' },
  2: { tipo: 'perigo_via', titulo: 'Nevoeiro intenso' },
  3: { tipo: 'perigo_via', titulo: 'Condições perigosas na via' },
  4: { tipo: 'perigo_via', titulo: 'Chuva forte / Piso escorregadio' },
  5: { tipo: 'perigo_via', titulo: 'Gelo na estrada' },
  6: { tipo: 'engarrafamento', titulo: 'Engarrafamento / Trânsito lento' },
  7: { tipo: 'obras', titulo: 'Via condicionada' },
  8: { tipo: 'estrada_cortada', titulo: 'Estrada cortada' },
  9: { tipo: 'obras', titulo: 'Obras na via' },
  10: { tipo: 'perigo_via', titulo: 'Vento forte lateral' },
  11: { tipo: 'perigo_via', titulo: 'Inundação / Água na faixa' },
  14: { tipo: 'perigo_via', titulo: 'Veículo avariado na via' },
};

function mapearGravidade(magnitude: number): IncidenteTransito['gravidade'] {
  if (magnitude >= 4) return 'critica';
  if (magnitude === 3) return 'alta';
  if (magnitude === 2) return 'moderada';
  return 'baixa';
}

/**
 * Consulta incidentes de trânsito, acidentes, obras e cortes de estrada em tempo real
 * utilizando a TomTom Traffic Incidents API v5 (cobertura completa em Portugal e Espanha).
 */
export async function consultarIncidentesEmRaio(
  tomtomApiKey: string,
  lat: number,
  lng: number,
  raioKm = 18
): Promise<IncidenteTransito[]> {
  if (!tomtomApiKey || tomtomApiKey.trim().length < 10) {
    return [];
  }

  try {
    const deltaLat = raioKm / 111;
    const deltaLng = raioKm / (111 * Math.cos((lat * Math.PI) / 180));
    const minLon = (lng - deltaLng).toFixed(5);
    const minLat = (lat - deltaLat).toFixed(5);
    const maxLon = (lng + deltaLng).toFixed(5);
    const maxLat = (lat + deltaLat).toFixed(5);

    const fields = encodeURIComponent(
      '{incidents{type,geometry{type,coordinates},properties{id,iconCategory,magnitudeOfDelay,events{description,code},startTime,endTime,from,to,length,delay,roadNumbers}}}'
    );

    const url = `https://api.tomtom.com/traffic/services/5/incidentDetails?key=${encodeURIComponent(
      tomtomApiKey.trim()
    )}&bbox=${minLon},${minLat},${maxLon},${maxLat}&fields=${fields}&language=pt-PT&timeValidityFilter=present`;

    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();

    const lista: IncidenteTransito[] = [];
    for (const item of data.incidents || []) {
      const props = item.properties || {};
      const geom = item.geometry || {};

      let pLng: number | undefined;
      let pLat: number | undefined;

      if (geom.type === 'Point' && Array.isArray(geom.coordinates)) {
        [pLng, pLat] = geom.coordinates;
      } else if (
        geom.type === 'LineString' &&
        Array.isArray(geom.coordinates) &&
        geom.coordinates.length > 0
      ) {
        const meio = geom.coordinates[Math.floor(geom.coordinates.length / 2)];
        [pLng, pLat] = meio;
      }

      if (typeof pLat !== 'number' || typeof pLng !== 'number') continue;

      const catInfo = ICON_CATEGORY_MAP[props.iconCategory] || {
        tipo: 'perigo_via' as const,
        titulo: 'Ocorrência de trânsito',
      };

      const eventoDesc = props.events?.[0]?.description || catInfo.titulo;
      const via =
        Array.isArray(props.roadNumbers) && props.roadNumbers.length > 0
          ? props.roadNumbers.join(' / ')
          : props.from || 'Via no percurso';

      const trecho =
        props.from && props.to ? `${props.from} → ${props.to}` : props.from || '';

      const atrasoMin = props.delay ? Math.max(1, Math.round(props.delay / 60)) : 0;

      lista.push({
        id: props.id || `tt-${pLat.toFixed(4)}-${pLng.toFixed(4)}`,
        tipo: catInfo.tipo,
        gravidade: mapearGravidade(props.magnitudeOfDelay ?? 1),
        titulo: catInfo.titulo,
        descricao: trecho ? `${eventoDesc} (${trecho})` : eventoDesc,
        via,
        lat: pLat,
        lng: pLng,
        atrasoMinutos: atrasoMin,
      });
    }

    return lista;
  } catch {
    return [];
  }
}

export function filtrarIncidentesNaRota(
  coordenadasRota: [number, number][],
  incidentes: IncidenteTransito[],
  raioToleranciaMetros = 180
): IncidenteTransito[] {
  if (!coordenadasRota || coordenadasRota.length === 0 || incidentes.length === 0) {
    return [];
  }

  return incidentes.filter(
    (inc) => distanciaMinimaARotaMetros(inc.lat, inc.lng, coordenadasRota) <= raioToleranciaMetros
  );
}
