import { ViagemGravada } from './telemetryService';

export interface CorredorHabitual {
  id: string;
  destinoChave: string;
  viasFrequentes: string[];
  totalViagens: number;
  duracaoMediaMin: number;
  velocidadeMediaKmh: number;
  faixasHorarias: {
    manha: number; // 06h-12h
    tarde: number; // 12h-19h
    noite: number; // 19h-06h
  };
  ultimaDataISO: string;
}

export interface PerfilHabitosConducao {
  versao: number;
  totalViagensAnalisadas: number;
  totalKmAnalisados: number;
  velocidadeCruzeiroGlobalKmh: number;
  indiceSuavidadeTravagem: number; // 0..100 (100 = condução muito fluida)
  corredores: CorredorHabitual[];
}

export interface ContextoHabitosRota {
  resumoPrompt: string;
  alertaPreventivo: string | null;
  viasPreferidas: string[];
  corredorReconhecido: CorredorHabitual | null;
}

const STORAGE_KEY_HABITOS = 'motoatlas_habitos_conducao_v1';

const PERFIL_INICIAL: PerfilHabitosConducao = {
  versao: 1,
  totalViagensAnalisadas: 0,
  totalKmAnalisados: 0,
  velocidadeCruzeiroGlobalKmh: 0,
  indiceSuavidadeTravagem: 92,
  corredores: [],
};

function normalizarTexto(txt: string): string {
  return txt
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extrairChaveDestino(nomeViagem: string): string {
  const limpo = nomeViagem
    .replace(/^passeio livre\s*\(?/i, '')
    .replace(/\)$/g, '')
    .split(',')[0]
    .trim();
  return limpo.length >= 3 ? limpo : 'Percurso Local';
}

function extrairCodigosVias(texto?: string): string[] {
  if (!texto) return [];
  const matches = texto.toUpperCase().match(/\b(IC\d+|IP\d+|A\d+|EN\d+|N\d+|ER\d+|VCI|CRIL|CREL)\b/g);
  return matches ? Array.from(new Set(matches)) : [];
}

function obterPeriodoDia(dataISO: string): 'manha' | 'tarde' | 'noite' {
  const hora = new Date(dataISO).getHours();
  if (hora >= 6 && hora < 12) return 'manha';
  if (hora >= 12 && hora < 19) return 'tarde';
  return 'noite';
}

export function carregarPerfilHabitos(): PerfilHabitosConducao {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_HABITOS);
    if (!raw) return { ...PERFIL_INICIAL, corredores: [] };
    const parsed = JSON.parse(raw);
    return {
      ...PERFIL_INICIAL,
      ...parsed,
      corredores: Array.isArray(parsed.corredores) ? parsed.corredores : [],
    };
  } catch {
    return { ...PERFIL_INICIAL, corredores: [] };
  }
}

export function limparPerfilHabitos(): PerfilHabitosConducao {
  localStorage.removeItem(STORAGE_KEY_HABITOS);
  return { ...PERFIL_INICIAL, corredores: [] };
}

/**
 * Analisa os pontos GPS da viagem concluída para detetar travagens bruscas
 * e atualizar localmente o perfil de hábitos do condutor (100% offline no dispositivo).
 */
export function registarViagemNosHabitos(
  viagem: ViagemGravada,
  resumoVia?: string
): PerfilHabitosConducao {
  const perfil = carregarPerfilHabitos();
  if (viagem.distanciaKm < 1.5 || viagem.pontos.length < 4) return perfil;

  // 1. Calcular desacelerações fortes (> 18 km/h de queda entre amostras consecutivas)
  let travagensBruscas = 0;
  for (let i = 1; i < viagem.pontos.length; i++) {
    const deltaVel = viagem.pontos[i - 1].speedKmh - viagem.pontos[i].speedKmh;
    if (deltaVel >= 18) {
      travagensBruscas += 1;
    }
  }
  const suavidadeViagem = Math.max(55, Math.min(100, 100 - travagensBruscas * 4));

  const nAnt = perfil.totalViagensAnalisadas;
  const nNovo = nAnt + 1;

  perfil.totalViagensAnalisadas = nNovo;
  perfil.totalKmAnalisados = Number((perfil.totalKmAnalisados + viagem.distanciaKm).toFixed(1));
  perfil.velocidadeCruzeiroGlobalKmh = Math.round(
    (perfil.velocidadeCruzeiroGlobalKmh * nAnt + viagem.velocidadeMediaKmh) / nNovo
  );
  perfil.indiceSuavidadeTravagem = Math.round(
    (perfil.indiceSuavidadeTravagem * nAnt + suavidadeViagem) / nNovo
  );

  // 2. Atualizar ou criar corredor habitual para este destino
  const chaveDestino = extrairChaveDestino(viagem.nome);
  const chaveNorm = normalizarTexto(chaveDestino);
  const viasDetetadas = extrairCodigosVias(`${viagem.nome} ${resumoVia || ''}`);
  const periodo = obterPeriodoDia(viagem.inicioISO || new Date().toISOString());

  let corredor = perfil.corredores.find(
    (c) =>
      normalizarTexto(c.destinoChave) === chaveNorm ||
      (chaveNorm.length >= 5 && normalizarTexto(c.destinoChave).includes(chaveNorm))
  );

  if (corredor) {
    const cAnt = corredor.totalViagens;
    const cNovo = cAnt + 1;
    corredor.totalViagens = cNovo;
    corredor.duracaoMediaMin = Math.round(
      (corredor.duracaoMediaMin * cAnt + viagem.duracaoMin) / cNovo
    );
    corredor.velocidadeMediaKmh = Math.round(
      (corredor.velocidadeMediaKmh * cAnt + viagem.velocidadeMediaKmh) / cNovo
    );
    corredor.faixasHorarias[periodo] += 1;
    corredor.ultimaDataISO = viagem.fimISO || new Date().toISOString();
    corredor.viasFrequentes = Array.from(
      new Set([...corredor.viasFrequentes, ...viasDetetadas])
    ).slice(0, 6);
  } else {
    corredor = {
      id: `corr-${Date.now()}`,
      destinoChave: chaveDestino,
      viasFrequentes: viasDetetadas,
      totalViagens: 1,
      duracaoMediaMin: viagem.duracaoMin,
      velocidadeMediaKmh: viagem.velocidadeMediaKmh,
      faixasHorarias: {
        manha: periodo === 'manha' ? 1 : 0,
        tarde: periodo === 'tarde' ? 1 : 0,
        noite: periodo === 'noite' ? 1 : 0,
      },
      ultimaDataISO: viagem.fimISO || new Date().toISOString(),
    };
    perfil.corredores.unshift(corredor);
  }

  // Manter os 25 corredores mais relevantes ordenados por frequência
  perfil.corredores = perfil.corredores
    .sort((a, b) => b.totalViagens - a.totalViagens)
    .slice(0, 25);

  try {
    localStorage.setItem(STORAGE_KEY_HABITOS, JSON.stringify(perfil));
  } catch {
    // ignorar se storage estiver cheio
  }

  return perfil;
}

/**
 * Gera contexto personalizado para a IA e alertas preventivos locais
 * quando o motociclista inicia um trajeto para um destino conhecido.
 */
export function obterContextoHabitosParaDestino(
  nomeDestino: string,
  agora: Date = new Date()
): ContextoHabitosRota {
  const perfil = carregarPerfilHabitos();
  if (perfil.totalViagensAnalisadas === 0) {
    return {
      resumoPrompt: '',
      alertaPreventivo: null,
      viasPreferidas: [],
      corredorReconhecido: null,
    };
  }

  const destNorm = normalizarTexto(nomeDestino);
  const corredor =
    perfil.corredores.find((c) => {
      const cNorm = normalizarTexto(c.destinoChave);
      return cNorm.length >= 3 && (destNorm.includes(cNorm) || cNorm.includes(destNorm));
    }) || null;

  const hora = agora.getHours();
  const diaSemana = agora.getDay(); // 1..5 = dias úteis
  const horaPontaManha = diaSemana >= 1 && diaSemana <= 5 && hora >= 7 && hora <= 9;
  const horaPontaTarde = diaSemana >= 1 && diaSemana <= 5 && hora >= 17 && hora <= 19;

  let alertaPreventivo: string | null = null;
  if (corredor && corredor.totalViagens >= 2) {
    if (horaPontaManha || horaPontaTarde) {
      alertaPreventivo = `Hábito (${corredor.totalViagens}x para ${corredor.destinoChave}): hora de ponta habitual (média real ${corredor.duracaoMediaMin} min).`;
    } else if (perfil.indiceSuavidadeTravagem < 82) {
      alertaPreventivo = `Corredor habitual (${corredor.totalViagens}x): atenção às travagens bruscas nas zonas de convergência.`;
    }
  }

  const partesPrompt: string[] = [
    `Histórico local do piloto: ${perfil.totalViagensAnalisadas} viagens (${perfil.totalKmAnalisados} km), velocidade média habitual ${perfil.velocidadeCruzeiroGlobalKmh} km/h, suavidade de travagem ${perfil.indiceSuavidadeTravagem}/100.`,
  ];

  if (corredor) {
    partesPrompt.push(
      `Destino habitual "${corredor.destinoChave}" já percorrido ${corredor.totalViagens} vezes (duração média real: ${corredor.duracaoMediaMin} min, vias habituais: ${
        corredor.viasFrequentes.join(', ') || 'diversas'
      }).`
    );
  }

  return {
    resumoPrompt: partesPrompt.join(' '),
    alertaPreventivo,
    viasPreferidas: corredor?.viasFrequentes || [],
    corredorReconhecido: corredor,
  };
}
