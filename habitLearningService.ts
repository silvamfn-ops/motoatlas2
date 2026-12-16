import { calcularDistanciaMetros } from '../data/pontosNegrosPT';
import { ViagemGravada } from './telemetryService';

export type PerfilRitmoChave = 'urban' | 'standard' | 'touring';

export interface PadraoCorredorHabitual {
  id: string;
  destinoChave: string;
  viasFrequentes: string[];
  totalViagens: number;
  tempoMedioRealMin: number;
  velocidadeMediaRealKmh: number;
  fatorRitmoCorredor?: number; // rácio tempoReal / tempoBaseEstimado
  faixasHorarias: Record<string, number>;
  diasSemana: Record<number, number>;
  ultimaViagemISO: string;
}

export interface PerfilHabitosConducao {
  versao: 2;
  totalViagensAnalisadas: number;
  totalKmAnalisados: number;
  velocidadeCruzeiroGlobalKmh: number;
  fatorRitmoPorPerfil: Record<PerfilRitmoChave, number>;
  amostrasPorPerfil: Record<PerfilRitmoChave, number>;
  corredores: PadraoCorredorHabitual[];
  zonasAtencaoPessoal: Array<{
    lat: number;
    lng: number;
    ocorrencias: number;
    motivo: string;
  }>;
  atualizadoEmISO?: string;
}

const STORAGE_KEY_HABITOS = 'motoatlas_habitos_conducao_v1';

const FATORES_INICIAIS_PERFIL: Record<PerfilRitmoChave, number> = {
  urban: 0.82,    // ~18% mais rápido que automóvel base em eixo urbano/misto
  standard: 0.90, // ~10% mais rápido que automóvel base
  touring: 0.98,  // ritmo fluido próximo do tempo base
};

function obterFaixaHoraria(date: Date): string {
  const h = date.getHours();
  if (h >= 6 && h < 10) return '06h-10h (Manhã)';
  if (h >= 10 && h < 14) return '10h-14h (Meio-dia)';
  if (h >= 14 && h < 17) return '14h-17h (Tarde)';
  if (h >= 17 && h < 21) return '17h-21h (Final de Tarde)';
  return '21h-06h (Noite)';
}

function normalizarDestinoChave(nomeViagem: string): string {
  const limpo = nomeViagem.replace(/\s*\[[^\]]+\]\s*$/, '').trim();
  return limpo || 'Passeio Livre';
}

function clampFator(valor: number, fallback: number): number {
  if (!Number.isFinite(valor) || valor <= 0) return fallback;
  return Math.min(1.35, Math.max(0.62, Number(valor.toFixed(3))));
}

export function carregarPerfilHabitos(): PerfilHabitosConducao {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_HABITOS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.corredores)) {
        return {
          versao: 2,
          totalViagensAnalisadas: Number(parsed.totalViagensAnalisadas || 0),
          totalKmAnalisados: Number(parsed.totalKmAnalisados || 0),
          velocidadeCruzeiroGlobalKmh: Number(parsed.velocidadeCruzeiroGlobalKmh || 65),
          fatorRitmoPorPerfil: {
            urban: clampFator(parsed.fatorRitmoPorPerfil?.urban, FATORES_INICIAIS_PERFIL.urban),
            standard: clampFator(
              parsed.fatorRitmoPorPerfil?.standard,
              FATORES_INICIAIS_PERFIL.standard
            ),
            touring: clampFator(
              parsed.fatorRitmoPorPerfil?.touring,
              FATORES_INICIAIS_PERFIL.touring
            ),
          },
          amostrasPorPerfil: {
            urban: Number(parsed.amostrasPorPerfil?.urban || 0),
            standard: Number(parsed.amostrasPorPerfil?.standard || 0),
            touring: Number(parsed.amostrasPorPerfil?.touring || 0),
          },
          corredores: parsed.corredores,
          zonasAtencaoPessoal: Array.isArray(parsed.zonasAtencaoPessoal)
            ? parsed.zonasAtencaoPessoal
            : [],
          atualizadoEmISO: parsed.atualizadoEmISO,
        };
      }
    }
  } catch {}

  return {
    versao: 2,
    totalViagensAnalisadas: 0,
    totalKmAnalisados: 0,
    velocidadeCruzeiroGlobalKmh: 65,
    fatorRitmoPorPerfil: { ...FATORES_INICIAIS_PERFIL },
    amostrasPorPerfil: { urban: 0, standard: 0, touring: 0 },
    corredores: [],
    zonasAtencaoPessoal: [],
  };
}

export function guardarPerfilHabitos(perfil: PerfilHabitosConducao): void {
  try {
    const comTimestamp: PerfilHabitosConducao = {
      ...perfil,
      atualizadoEmISO: new Date().toISOString(),
    };
    localStorage.setItem(STORAGE_KEY_HABITOS, JSON.stringify(comTimestamp));
  } catch {}
}

export function limparPerfilHabitos(): PerfilHabitosConducao {
  const vazio: PerfilHabitosConducao = {
    versao: 2,
    totalViagensAnalisadas: 0,
    totalKmAnalisados: 0,
    velocidadeCruzeiroGlobalKmh: 65,
    fatorRitmoPorPerfil: { ...FATORES_INICIAIS_PERFIL },
    amostrasPorPerfil: { urban: 0, standard: 0, touring: 0 },
    corredores: [],
    zonasAtencaoPessoal: [],
  };
  guardarPerfilHabitos(vazio);
  return vazio;
}

/**
 * Devolve o multiplicador calibrado localmente para o perfil e destino (se já conhecido).
 */
export function obterFatorEtaCalibrado(
  perfilCondutor: PerfilRitmoChave,
  destinoNome?: string
): number {
  const perfil = carregarPerfilHabitos();
  const fatorPerfil =
    perfil.fatorRitmoPorPerfil[perfilCondutor] ?? FATORES_INICIAIS_PERFIL[perfilCondutor];

  if (destinoNome && destinoNome.trim().length > 1) {
    const chave = destinoNome.trim().toLowerCase();
    const corredor = perfil.corredores.find(
      (c) =>
        c.destinoChave.toLowerCase().includes(chave) ||
        chave.includes(c.destinoChave.toLowerCase())
    );
    if (corredor && typeof corredor.fatorRitmoCorredor === 'number' && corredor.totalViagens >= 1) {
      // Mistura 65% da experiência específica neste destino com 35% do perfil global
      return clampFator(corredor.fatorRitmoCorredor * 0.65 + fatorPerfil * 0.35, fatorPerfil);
    }
  }

  return fatorPerfil;
}

/**
 * Atualiza o modelo local de hábitos e calibra o fator de ETA sempre que uma viagem termina.
 */
export function registarViagemNosHabitos(
  viagem: ViagemGravada,
  resumoViaPrincipal?: string,
  opcoesEta?: {
    perfilCondutor?: PerfilRitmoChave;
    tempoBaseOsrmMin?: number;
  }
): PerfilHabitosConducao {
  const perfil = carregarPerfilHabitos();
  if (viagem.distanciaKm < 0.8) return perfil;

  const dataRef = viagem.inicioIso ? new Date(viagem.inicioIso) : new Date();
  const faixa = obterFaixaHoraria(dataRef);
  const diaSem = dataRef.getDay();
  const destinoChave = normalizarDestinoChave(viagem.nome);
  const perfilAtivo: PerfilRitmoChave = opcoesEta?.perfilCondutor || 'standard';

  // Calibração do rácio tempoReal / tempoBaseOsrm (ignora paragens muito longas > 2x)
  let racioObservado: number | null = null;
  if (
    typeof opcoesEta?.tempoBaseOsrmMin === 'number' &&
    opcoesEta.tempoBaseOsrmMin >= 3 &&
    viagem.duracaoMin >= 2
  ) {
    const bruto = viagem.duracaoMin / opcoesEta.tempoBaseOsrmMin;
    if (bruto >= 0.55 && bruto <= 1.65) {
      racioObservado = clampFator(bruto, perfil.fatorRitmoPorPerfil[perfilAtivo]);
    }
  }

  if (racioObservado !== null) {
    const fatorAtual = perfil.fatorRitmoPorPerfil[perfilAtivo];
    // Média móvel exponencial (peso 35% para a nova viagem para aprender rápido nas primeiras viagens)
    perfil.fatorRitmoPorPerfil[perfilAtivo] = clampFator(
      fatorAtual * 0.65 + racioObservado * 0.35,
      fatorAtual
    );
    perfil.amostrasPorPerfil[perfilAtivo] = (perfil.amostrasPorPerfil[perfilAtivo] || 0) + 1;
  }

  const novoTotalViagens = perfil.totalViagensAnalisadas + 1;
  const novoTotalKm = Number((perfil.totalKmAnalisados + viagem.distanciaKm).toFixed(1));
  const novaVelGlobal = Math.round(
    (perfil.velocidadeCruzeiroGlobalKmh * perfil.totalViagensAnalisadas +
      viagem.velocidadeMediaKmh) /
      novoTotalViagens
  );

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
    const fatorCorredorAtual =
      atual.fatorRitmoCorredor ?? perfil.fatorRitmoPorPerfil[perfilAtivo];
    const novoFatorCorredor =
      racioObservado !== null
        ? clampFator(fatorCorredorAtual * 0.55 + racioObservado * 0.45, fatorCorredorAtual)
        : fatorCorredorAtual;

    perfil.corredores[idxCorredor] = {
      ...atual,
      viasFrequentes: Array.from(viasSet).slice(0, 6),
      totalViagens: n,
      tempoMedioRealMin: Math.round((atual.tempoMedioRealMin * atual.totalViagens + viagem.duracaoMin) / n),
      velocidadeMediaRealKmh: Math.round(
        (atual.velocidadeMediaRealKmh * atual.totalViagens + viagem.velocidadeMediaKmh) / n
      ),
      fatorRitmoCorredor: novoFatorCorredor,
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
      fatorRitmoCorredor: racioObservado ?? perfil.fatorRitmoPorPerfil[perfilAtivo],
      faixasHorarias: { [faixa]: 1 },
      diasSemana: { [diaSem]: 1 },
      ultimaViagemISO: new Date().toISOString(),
    });
    perfil.corredores = perfil.corredores.slice(0, 25);
  }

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
    corredor.totalViagens >= 1
      ? `Trajeto aprendido (${corredor.totalViagens}x • média real ${corredor.tempoMedioRealMin} min a ${corredor.velocidadeMediaRealKmh} km/h)${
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