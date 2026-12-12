import { calcularDistanciaMetros } from '../data/pontosNegrosPT';
import { ViagemGravada } from './telemetryService';

export interface PadraoCorredorHabitual {
  id: string;
  destinoChave: string;
  viasFrequentes: string[];
  totalViagens: number;
  tempoMedioRealMin: number;
  velocidadeMediaRealKmh: number;
  faixasHorarias: Record<string, number>; // ex: "07-10": 4, "17-20": 7
  diasSemana: Record<number, number>; // 0=Dom .. 6=Sáb
  ultimaViagemISO: string;
}

export interface PerfilHabitosConducao {
  versao: 1;
  totalViagensAnalisadas: number;
  totalKmAnalisados: number;
  velocidadeCruzeiroGlobalKmh: number;
  corredores: PadraoCorredorHabitual[];
  zonasAtencaoPessoal: Array<{
    lat: number;
    lng: number;
    ocorrencias: number;
    motivo: string;
  }>;
}

const STORAGE_KEY_HABITOS = 'motoatlas_habitos_conducao_v1';

function obterFaixaHoraria(date: Date): string {
  const h = date.getHours();
  if (h >= 6 && h < 10) return '06h-10h (Manhã)';
  if (h >= 10 && h < 14) return '10h-14h (Meio-dia)';
  if (h >= 14 && h < 17) return '14h-17h (Tarde)';
  if (h >= 17 && h < 21) return '17h-21h (Final de Tarde)';
  return '21h-06h (Noite)';
}

function normalizarDestinoChave(nomeViagem: string): string {
  // Remove carimbo de data "[dd-mm-aaaa ...]" se existir
  const limpo = nomeViagem.replace(/\s*\[[^\]]+\]\s*$/, '').trim();
  return limpo || 'Passeio Livre';
}

export function carregarPerfilHabitos(): PerfilHabitosConducao {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_HABITOS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.corredores)) {
        return parsed;
      }
    }
  } catch {
    // fallback limpo
  }
  return {
    versao: 1,
    totalViagensAnalisadas: 0,
    totalKmAnalisados: 0,
    velocidadeCruzeiroGlobalKmh: 65,
    corredores: [],
    zonasAtencaoPessoal: [],
  };
}

export function guardarPerfilHabitos(perfil: PerfilHabitosConducao): void {
  try {
    localStorage.setItem(STORAGE_KEY_HABITOS, JSON.stringify(perfil));
  } catch {
    // ignora quota excedida
  }
}

export function limparPerfilHabitos(): PerfilHabitosConducao {
  const vazio: PerfilHabitosConducao = {
    versao: 1,
    totalViagensAnalisadas: 0,
    totalKmAnalisados: 0,
    velocidadeCruzeiroGlobalKmh: 65,
    corredores: [],
    zonasAtencaoPessoal: [],
  };
  guardarPerfilHabitos(vazio);
  return vazio;
}

/**
 * Atualiza o modelo local de hábitos sempre que uma viagem é concluída.
 * Identifica corredores recorrentes, horários habituais, ritmo real e travagens fortes.
 */
export function registarViagemNosHabitos(
  viagem: ViagemGravada,
  resumoViaPrincipal?: string
): PerfilHabitosConducao {
  const perfil = carregarPerfilHabitos();
  if (viagem.distanciaKm < 0.5) return perfil;

  const dataRef = viagem.inicioIso ? new Date(viagem.inicioIso) : new Date();
  const faixa = obterFaixaHoraria(dataRef);
  const diaSem = dataRef.getDay();
  const destinoChave = normalizarDestinoChave(viagem.nome);

  // Atualizar estatísticas globais
  const novoTotalViagens = perfil.totalViagensAnalisadas + 1;
  const novoTotalKm = Number((perfil.totalKmAnalisados + viagem.distanciaKm).toFixed(1));
  const novaVelGlobal = Math.round(
    (perfil.velocidadeCruzeiroGlobalKmh * perfil.totalViagensAnalisadas +
      viagem.velocidadeMediaKmh) /
      novoTotalViagens
  );

  // Procurar corredor semelhante pelo nome do destino
  const idxCorredor = perfil.corredores.findIndex(
    (c) => c.destinoChave.toLowerCase() === destinoChave.toLowerCase()
  );

  const viasNovas = resumoViaPrincipal
    ? resumoViaPrincipal
        .split(/[,•/-]/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 2 && s.length <= 28)
    : [];

  if (idxCorredor >= 0) {
    const atual = perfil.corredores[idxCorredor];
    const n = atual.totalViagens + 1;
    const viasSet = new Set([...atual.viasFrequentes, ...viasNovas]);
    perfil.corredores[idxCorredor] = {
      ...atual,
      viasFrequentes: Array.from(viasSet).slice(0, 6),
      totalViagens: n,
      tempoMedioRealMin: Math.round((atual.tempoMedioRealMin * atual.totalViagens + viagem.duracaoMin) / n),
      velocidadeMediaRealKmh: Math.round(
        (atual.velocidadeMediaRealKmh * atual.totalViagens + viagem.velocidadeMediaKmh) / n
      ),
      faixasHorarias: {
        ...atual.faixasHorarias,
        [faixa]: (atual.faixasHorarias[faixa] || 0) + 1,
      },
      diasSemana: {
        ...atual.diasSemana,
        [diaSem]: (atual.diasSemana[diaSem] || 0) + 1,
      },
      ultimaViagemISO: new Date().toISOString(),
    };
  } else {
    perfil.corredores.unshift({
      id: `hab_${Date.now()}`,
      destinoChave,
      viasFrequentes: viasNovas.slice(0, 6),
      totalViagens: 1,
      tempoMedioRealMin: viagem.duracaoMin,
      velocidadeMediaRealKmh: viagem.velocidadeMediaKmh,
      faixasHorarias: { [faixa]: 1 },
      diasSemana: { [diaSem]: 1 },
      ultimaViagemISO: new Date().toISOString(),
    });
    perfil.corredores = perfil.corredores.slice(0, 25);
  }

  // Detetar travagens bruscas (queda > 28 km/h entre pontos consecutivos) como zonas de atenção
  for (let i = 1; i < viagem.pontos.length; i++) {
    const prev = viagem.pontos[i - 1];
    const curr = viagem.pontos[i];
    if (prev.speedKmh - curr.speedKmh >= 28 && prev.speedKmh >= 45) {
      const existente = perfil.zonasAtencaoPessoal.find(
        (z) => calcularDistanciaMetros(z.lat, z.lng, curr.lat, curr.lng) < 120
      );
      if (existente) {
        existente.ocorrencias += 1;
      } else {
        perfil.zonasAtencaoPessoal.unshift({
          lat: curr.lat,
          lng: curr.lng,
          ocorrencias: 1,
          motivo: 'Travagem forte recorrente detetada',
        });
      }
    }
  }
  perfil.zonasAtencaoPessoal = perfil.zonasAtencaoPessoal.slice(0, 30);

  const atualizado: PerfilHabitosConducao = {
    ...perfil,
    totalViagensAnalisadas: novoTotalViagens,
    totalKmAnalisados: novoTotalKm,
    velocidadeCruzeiroGlobalKmh: novaVelGlobal,
  };

  guardarPerfilHabitos(atualizado);
  return atualizado;
}

/**
 * Gera contexto resumido dos hábitos do utilizador para alimentar a avaliação de rotas (Gemini e local).
 */
export function obterContextoHabitosParaDestino(
  destinoNome: string,
  agora: Date = new Date()
): {
  resumoPrompt: string;
  viasPreferidas: string[];
  tempoMedioHistoricoMin: number | null;
  alertaPreventivo: string | null;
} {
  const perfil = carregarPerfilHabitos();
  if (perfil.totalViagensAnalisadas === 0) {
    return {
      resumoPrompt: '',
      viasPreferidas: [],
      tempoMedioHistoricoMin: null,
      alertaPreventivo: null,
    };
  }

  const faixaAtual = obterFaixaHoraria(agora);
  const corredor = perfil.corredores.find(
    (c) =>
      destinoNome &&
      (c.destinoChave.toLowerCase().includes(destinoNome.toLowerCase()) ||
        destinoNome.toLowerCase().includes(c.destinoChave.toLowerCase()))
  );

  if (!corredor) {
    return {
      resumoPrompt: `Perfil habitual do motociclista: ${perfil.totalViagensAnalisadas} viagens registadas (${perfil.totalKmAnalisados} km), velocidade média habitual ${perfil.velocidadeCruzeiroGlobalKmh} km/h.`,
      viasPreferidas: [],
      tempoMedioHistoricoMin: null,
      alertaPreventivo: null,
    };
  }

  const viagensNestaFaixa = corredor.faixasHorarias[faixaAtual] || 0;
  const viasStr =
    corredor.viasFrequentes.length > 0
      ? `Vias habituais neste trajeto: ${corredor.viasFrequentes.join(', ')}.`
      : '';

  const alertaPreventivo =
    corredor.totalViagens >= 2
      ? `Trajeto habitual (${corredor.totalViagens}x • média real ${corredor.tempoMedioRealMin} min a ${corredor.velocidadeMediaRealKmh} km/h)${
          viagensNestaFaixa > 0 ? ` • Horário frequente (${faixaAtual})` : ''
        }`
      : null;

  return {
    resumoPrompt: `Histórico pessoal para "${corredor.destinoChave}": realizado ${corredor.totalViagens} vez(es), tempo médio real ${corredor.tempoMedioRealMin} min, velocidade média real ${corredor.velocidadeMediaRealKmh} km/h. ${viasStr} Horário atual: ${faixaAtual} (${viagensNestaFaixa} viagens anteriores nesta faixa). Dá preferência às rotas que passem pelas vias habituais do motociclista caso não tenham cortes ou acidentes graves.`,
    viasPreferidas: corredor.viasFrequentes,
    tempoMedioHistoricoMin: corredor.tempoMedioRealMin,
    alertaPreventivo,
  };
}
