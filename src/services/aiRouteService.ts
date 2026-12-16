import { GoogleGenAI, Type } from '@google/genai';
import {
  PERFIS_CONDUTOR_CONFIG,
  PerfilCondutorMota,
  RotaCompleta,
} from './routingService';

export interface PontoMeteorologico {
  local: string;
  temperaturaC: number;
  precipitacaoMm: number;
  ventoKmh: number;
  rajadaVentoKmh: number;
  condicao: 'limpo' | 'nublado' | 'chuva' | 'vento_forte';
}

export interface DecisaoRotaIA {
  rota_escolhida_id: string;
  confianca: number;
  justificacao_curta: string;
  motivo_principal: 'rapidez' | 'seguranca_clima' | 'evitar_pontos_negros' | 'equilibrio';
  alertas_ativos: string[];
  clima_rota_escolhida: PontoMeteorologico[];
}

async function obterClimaPonto(lat: number, lng: number, nome: string): Promise<PontoMeteorologico> {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(
      4
    )}&current=temperature_2m,precipitation,wind_speed_10m,wind_gusts_10m`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Falha Open-Meteo');
    const data = await res.json();
    const cur = data.current || {};

    const temp = Math.round(cur.temperature_2m ?? 18);
    const precip = Number(cur.precipitation ?? 0);
    const vento = Math.round(cur.wind_speed_10m ?? 12);
    const rajada = Math.round(cur.wind_gusts_10m ?? vento + 6);

    let condicao: PontoMeteorologico['condicao'] = 'limpo';
    if (precip > 0.2) condicao = 'chuva';
    else if (vento >= 40 || rajada >= 55) condicao = 'vento_forte';
    else if (temp < 14) condicao = 'nublado';

    return {
      local: nome,
      temperaturaC: temp,
      precipitacaoMm: precip,
      ventoKmh: vento,
      rajadaVentoKmh: rajada,
      condicao,
    };
  } catch {
    return {
      local: nome,
      temperaturaC: 19,
      precipitacaoMm: 0,
      ventoKmh: 14,
      rajadaVentoKmh: 20,
      condicao: 'limpo',
    };
  }
}

export async function avaliarRotasComIA(
  geminiApiKey: string,
  rotas: RotaCompleta[],
  preferencias: {
    veiculo: 'mota';
    perfilCondutor?: PerfilCondutorMota;
    toleranciaDesvioMinutos: number;
    contextoHabitosPrompt?: string;
    viasPreferidasHabito?: string[];
  }
): Promise<DecisaoRotaIA> {
  const perfilAtual = preferencias.perfilCondutor || 'standard';
  const cfgPerfil = PERFIS_CONDUTOR_CONFIG[perfilAtual];

  const amostrasClimaPorRota = await Promise.all(
    rotas.map(async (rota) => {
      const coords = rota.coordenadas;
      const idxMeio = Math.floor(coords.length / 2);
      const pontoMeio = coords[idxMeio] || coords[0];
      const pontoDestino = coords[coords.length - 1] || coords[0];

      const [climaMeio, climaDestino] = await Promise.all([
        obterClimaPonto(pontoMeio[0], pontoMeio[1], 'Meio do Trajeto'),
        obterClimaPonto(pontoDestino[0], pontoDestino[1], 'Destino'),
      ]);

      return { rotaId: rota.id, pontos: [climaMeio, climaDestino] };
    })
  );

  const maisRapida = [...rotas].sort((a, b) => a.tempoEstimadoMin - b.tempoEstimadoMin)[0];

  const calcularAvaliacaoHeuristica = (): DecisaoRotaIA => {
    let melhorRota = maisRapida;
    let melhorScore = -9999;

    for (const r of rotas) {
      const climaR = amostrasClimaPorRota.find((c) => c.rotaId === r.id)?.pontos || [];
      const chuva = climaR.some((p) => p.condicao === 'chuva');
      const ventoForte = climaR.some((p) => p.condicao === 'vento_forte');

      let score = 100;
      score -= (r.tempoEstimadoMin - maisRapida.tempoEstimadoMin) * 2.5;
      score -= r.pontosNegrosRota.length * 18;
      score -= r.tempoTransitoExtraMin * 2.5;
      if (chuva) score -= 25;
      if (ventoForte) score -= 18;

      // Ajustar pontuação de acordo com o perfil de condução selecionado
      score += cfgPerfil.bonusScoreIA[r.tipoVia] ?? 0;

      // Bónus por afinidade com corredores habituais aprendidos localmente
      if (preferencias.viasPreferidasHabito && preferencias.viasPreferidasHabito.length > 0) {
        const resumoUpper = r.resumo.toUpperCase();
        if (preferencias.viasPreferidasHabito.some((v) => resumoUpper.includes(v.toUpperCase()))) {
          score += 14;
        }
      }

      if (
        r.tempoEstimadoMin - maisRapida.tempoEstimadoMin <=
        preferencias.toleranciaDesvioMinutos
      ) {
        if (score > melhorScore) {
          melhorScore = score;
          melhorRota = r;
        }
      }
    }

    const climaEscolhida =
      amostrasClimaPorRota.find((c) => c.rotaId === melhorRota.id)?.pontos || [];
    const alertas: string[] = [];

    if (melhorRota.incidentesTransitoRota.length > 0) {
      const primeiroInc = melhorRota.incidentesTransitoRota[0];
      alertas.push(
        `Trânsito (+${melhorRota.tempoTransitoExtraMin}m): ${primeiroInc.titulo} (${primeiroInc.via})`
      );
    }

    if (melhorRota.pontosNegrosRota.length > 0) {
      alertas.push(
        `${melhorRota.pontosNegrosRota.length} Ponto(s) Negro(s) ANSR: ${melhorRota.pontosNegrosRota
          .map((p) => p.via)
          .join(', ')}`
      );
    }

    if (melhorRota.radaresRota.length > 0) {
      alertas.push(`${melhorRota.radaresRota.length} Radar(es) SINCRO no percurso`);
    }

    const temChuva = climaEscolhida.some((c) => c.condicao === 'chuva');
    const temVento = climaEscolhida.some((c) => c.condicao === 'vento_forte');
    if (temChuva) alertas.push('Piso molhado / chuva prevista no percurso');
    if (temVento) alertas.push('Rajadas de vento lateral fortes para condução de mota');

    return {
      rota_escolhida_id: melhorRota.id,
      confianca: 0.88,
      justificacao_curta:
        melhorRota.id === maisRapida.id
          ? `Perfil ${cfgPerfil.nome}: ${melhorRota.resumo} oferece o melhor tempo (${melhorRota.tempoEstimadoMin} min)${
              melhorRota.tempoTransitoExtraMin > 0
                ? ` já com +${melhorRota.tempoTransitoExtraMin} min de trânsito contabilizados.`
                : ' e condições estáveis.'
            }`
          : `Perfil ${cfgPerfil.nome}: alternativa mais adequada (${melhorRota.tempoEstimadoMin} min), evitando trânsito intenso, chuva ou zonas críticas.`,
      motivo_principal:
        melhorRota.id !== maisRapida.id
          ? temChuva || temVento
            ? 'seguranca_clima'
            : 'evitar_pontos_negros'
          : 'rapidez',
      alertas_ativos: alertas,
      clima_rota_escolhida: climaEscolhida,
    };
  };

  if (!geminiApiKey || geminiApiKey.trim().length < 15) {
    return calcularAvaliacaoHeuristica();
  }

  try {
    const ai = new GoogleGenAI({ apiKey: geminiApiKey.trim() });
    const resumoContexto = rotas.map((r) => ({
      id: r.id,
      nome: r.nome,
      resumo: r.resumo,
      distanciaKm: r.distanciaKm,
      tempoEstimadoMin: r.tempoEstimadoMin,
      tempoTransitoExtraMin: r.tempoTransitoExtraMin,
      nivelTransito: r.nivelTransito,
      incidentesTransito: r.incidentesTransitoRota.map((i) => `${i.titulo} (${i.via})`),
      pontosNegros: r.pontosNegrosRota.map((p) => `${p.via} (${p.zona})`),
      radares: r.radaresRota.length,
      clima: amostrasClimaPorRota.find((c) => c.rotaId === r.id)?.pontos,
    }));

    const prompt = `És o copiloto inteligente de navegação para motociclistas em Portugal (MotoAtlas).
Perfil selecionado pelo motociclista: ${cfgPerfil.nome} — ${cfgPerfil.descricao}.
Analisa as rotas candidatas para mota considerando: tempo estimado (já inclui atraso de trânsito em tempo real), incidentes/acidentes/obras na via, condições meteorológicas (chuva e rajadas de vento lateral são críticas em mota), pontos negros ANSR e o perfil "${cfgPerfil.nome}".
Regra: nunca escolhas uma rota que ultrapasse em mais de ${preferencias.toleranciaDesvioMinutos} minutos a rota mais rápida (${maisRapida.tempoEstimadoMin} min), salvo se houver corte de estrada ou tempestade severa.
${preferencias.contextoHabitosPrompt ? `Contexto de hábitos históricos locais do motociclista: ${preferencias.contextoHabitosPrompt}` : ''}

Rotas candidatas:
${JSON.stringify(resumoContexto, null, 2)}`;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            rota_escolhida_id: { type: Type.STRING },
            confianca: { type: Type.NUMBER },
            justificacao_curta: { type: Type.STRING },
            motivo_principal: { type: Type.STRING },
            alertas_ativos: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: [
            'rota_escolhida_id',
            'confianca',
            'justificacao_curta',
            'motivo_principal',
            'alertas_ativos',
          ],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}');
    const rotaValida = rotas.find((r) => r.id === parsed.rota_escolhida_id) || maisRapida;
    const climaEscolhida =
      amostrasClimaPorRota.find((c) => c.rotaId === rotaValida.id)?.pontos || [];

    return {
      rota_escolhida_id: rotaValida.id,
      confianca: parsed.confianca ?? 0.9,
      justificacao_curta:
        parsed.justificacao_curta || 'Rota otimizada pelo Copiloto IA para condução em mota.',
      motivo_principal: (parsed.motivo_principal as any) || 'equilibrio',
      alertas_ativos: Array.isArray(parsed.alertas_ativos) ? parsed.alertas_ativos : [],
      clima_rota_escolhida: climaEscolhida,
    };
  } catch {
    return calcularAvaliacaoHeuristica();
  }
}
