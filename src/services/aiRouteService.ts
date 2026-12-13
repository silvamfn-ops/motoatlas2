export interface PontoPercurso {
  nome: string;
  lat: number;
  lng: number;
  horaEstimadaISO: string;
}

export interface RotaCandidata {
  id: string;
  resumo: string;
  distanciaKm: number;
  tempoEstimadoMin: number;
  atrasoTransitoMin: number;
  temPortagens: boolean;
  indiceSinuosidade?: number;
  incidentes?: string[];
  pontosNegrosCount?: number;
  pontosNegrosVias?: string[];
  pontosAmostragem: PontoPercurso[];
}

export interface ClimaPonto {
  ponto: string;
  hora: string;
  estado: string;
  temperaturaC: number;
  chuvaMm: number;
  ventoKmh: number;
}

export interface DecisaoRotaIA {
  rota_escolhida_id: string;
  etiqueta_curta: string;
  justificacao: string;
  alertas_ativos: string[];
  nivel_confianca: 'alto' | 'medio' | 'fallback';
  clima_rota_escolhida?: ClimaPonto[];
}

function traduzirCodigoWMO(code: number): string {
  if (code === 0) return 'Céu limpo';
  if (code <= 3) return 'Parcialmente nublado';
  if (code === 45 || code === 48) return 'Nevoeiro';
  if (code >= 51 && code <= 57) return 'Chuvisco';
  if (code >= 61 && code <= 65) return 'Chuva moderada a forte';
  if (code >= 66 && code <= 67) return 'Chuva gelada';
  if (code >= 71 && code <= 77) return 'Neve';
  if (code >= 80 && code <= 82) return 'Aguaceiros';
  if (code >= 95) return 'Trovoada';
  return 'Nublado';
}

async function obterClimaPonto(ponto: PontoPercurso): Promise<ClimaPonto> {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${ponto.lat}&longitude=${ponto.lng}&hourly=temperature_2m,precipitation,wind_speed_10m,weather_code&timezone=auto&forecast_days=2`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Falha Open-Meteo');
    const data = await res.json();

    const targetTime = new Date(ponto.horaEstimadaISO).getTime();
    const times: string[] = data.hourly?.time || [];
    let bestIdx = 0;
    let minDiff = Infinity;

    times.forEach((t, idx) => {
      const diff = Math.abs(new Date(t).getTime() - targetTime);
      if (diff < minDiff) {
        minDiff = diff;
        bestIdx = idx;
      }
    });

    const horaFormatada = new Date(ponto.horaEstimadaISO).toLocaleTimeString('pt-PT', {
      hour: '2-digit',
      minute: '2-digit',
    });

    return {
      ponto: ponto.nome,
      hora: horaFormatada,
      estado: traduzirCodigoWMO(data.hourly.weather_code[bestIdx]),
      temperaturaC: Math.round(data.hourly.temperature_2m[bestIdx]),
      chuvaMm: Number(data.hourly.precipitation[bestIdx] || 0),
      ventoKmh: Math.round(data.hourly.wind_speed_10m[bestIdx] || 0),
    };
  } catch {
    return {
      ponto: ponto.nome,
      hora: '--:--',
      estado: 'Indisponível',
      temperaturaC: 0,
      chuvaMm: 0,
      ventoKmh: 0,
    };
  }
}

export function extrairPontosAmostragem(
  coordenadas: Array<{ lat: number; lng: number }>,
  tempoTotalMinutos: number,
  horaPartida: Date = new Date()
): PontoPercurso[] {
  if (!coordenadas || coordenadas.length === 0) return [];

  const indices = [
    0,
    Math.floor(coordenadas.length * 0.33),
    Math.floor(coordenadas.length * 0.66),
    coordenadas.length - 1,
  ];
  const nomes = ['Partida', '1/3', '2/3', 'Chegada'];
  const fracoes = [0, 0.33, 0.66, 1];

  return indices.map((idx, i) => {
    const ponto = coordenadas[idx];
    const horaPassagem = new Date(
      horaPartida.getTime() + tempoTotalMinutos * fracoes[i] * 60_000
    );
    return {
      nome: nomes[i],
      lat: ponto.lat,
      lng: ponto.lng,
      horaEstimadaISO: horaPassagem.toISOString(),
    };
  });
}

export async function avaliarRotasComIA(
  geminiApiKey: string,
  rotasCandidatas: RotaCandidata[],
  opcoes?: {
    veiculo?: 'mota' | 'carro';
    toleranciaDesvioMinutos?: number;
    timeoutMs?: number;
    contextoHabitosPrompt?: string;
    viasPreferidasHabito?: string[];
  }
): Promise<DecisaoRotaIA> {
  const rotaMaisRapida = [...rotasCandidatas].sort(
    (a, b) => a.tempoEstimadoMin - b.tempoEstimadoMin
  )[0];

  const rotasEnriquecidas = await Promise.all(
    rotasCandidatas.map(async (rota) => {
      const climaPercurso = await Promise.all(
        rota.pontosAmostragem.map((p) => obterClimaPonto(p))
      );
      return {
        id: rota.id,
        resumo: rota.resumo,
        distancia_km: rota.distanciaKm,
        tempo_estimado_min: rota.tempoEstimadoMin,
        atraso_transito_min: rota.atrasoTransitoMin,
        tem_portagens: rota.temPortagens,
        indice_sinuosidade: rota.indiceSinuosidade || 0,
        pontos_negros_ansr: rota.pontosNegrosCount || 0,
        vias_pontos_negros: rota.pontosNegrosVias || [],
        incidentes: rota.incidentes || [],
        clima_percurso: climaPercurso,
      };
    })
  );

  const climaRapida =
    rotasEnriquecidas.find((r) => r.id === rotaMaisRapida.id)?.clima_percurso || [];

  if (!geminiApiKey) {
    const melhorLocal =
      [...rotasEnriquecidas].sort((a, b) => {
        const chuvaA = a.clima_percurso.reduce((acc, c) => acc + c.chuvaMm, 0);
        const chuvaB = b.clima_percurso.reduce((acc, c) => acc + c.chuvaMm, 0);
        const ventoMaxA = Math.max(...a.clima_percurso.map((c) => c.ventoKmh));
        const ventoMaxB = Math.max(...b.clima_percurso.map((c) => c.ventoKmh));
        const temCorteA = a.incidentes.some((i) => i.toLowerCase().includes('cortada'));
        const temCorteB = b.incidentes.some((i) => i.toLowerCase().includes('cortada'));
        const viasPref = opcoes?.viasPreferidasHabito || [];
        const bonusHabitoA = viasPref.some((v) =>
          a.resumo.toLowerCase().includes(v.toLowerCase())
        )
          ? -6
          : 0;
        const bonusHabitoB = viasPref.some((v) =>
          b.resumo.toLowerCase().includes(v.toLowerCase())
        )
          ? -6
          : 0;
        const scoreA =
          a.tempo_estimado_min +
          bonusHabitoA +
          (temCorteA ? 180 : 0) +
          a.incidentes.length * 10 +
          chuvaA * 15 +
          (ventoMaxA > 40 ? 20 : 0) +
          a.pontos_negros_ansr * 4;
        const scoreB =
          b.tempo_estimado_min +
          bonusHabitoB +
          (temCorteB ? 180 : 0) +
          b.incidentes.length * 10 +
          chuvaB * 15 +
          (ventoMaxB > 40 ? 20 : 0) +
          b.pontos_negros_ansr * 4;
        return scoreA - scoreB;
      })[0] || rotasEnriquecidas[0];

    const chuvaTotal = melhorLocal.clima_percurso.reduce((acc, c) => acc + c.chuvaMm, 0);
    const alertas: string[] = [];
    if (chuvaTotal > 0) alertas.push('Precipitação prevista no percurso');
    if (melhorLocal.incidentes.length > 0) {
      alertas.push(...melhorLocal.incidentes.slice(0, 2));
    }
    if (melhorLocal.pontos_negros_ansr > 0) {
      alertas.push(
        `${melhorLocal.pontos_negros_ansr} Ponto(s) Negro(s) ANSR (${melhorLocal.vias_pontos_negros.join(', ')})`
      );
    }

    return {
      rota_escolhida_id: melhorLocal.id,
      etiqueta_curta:
        chuvaTotal > 0 ? 'Análise Meteorológica Ativa' : 'Condições Favoráveis • Piso Seco',
      justificacao: `${melhorLocal.resumo}: ${
        chuvaTotal > 0
          ? 'atenção a precipitação prevista no trajeto.'
          : 'sem chuva prevista ao longo do percurso.'
      }`,
      alertas_ativos: alertas,
      nivel_confianca: 'medio',
      clima_rota_escolhida: melhorLocal.clima_percurso,
    };
  }

  const chaveLimpa = geminiApiKey.trim();
  const veiculo = opcoes?.veiculo ?? 'mota';
  const tolerancia = opcoes?.toleranciaDesvioMinutos ?? 20;

  const systemPrompt = `És um copiloto especialista em navegação e segurança rodoviária para motociclistas (${veiculo}) em Portugal e Espanha.
Analisa as rotas candidatas fornecidas e escolhe a melhor opção equilibrando trânsito em tempo real (incidentes, acidentes, engarrafamentos, cortes de estrada e atraso_transito_min), sinuosidade (indice_sinuosidade), pontos negros de sinistralidade ANSR e condições meteorológicas previstas.
Regras:
1. NUNCA escolhas uma rota com estrada cortada/fechada se existir alternativa transitável.
2. Evita acidentes graves, engarrafamentos severos, chuva intensa >3mm/h, vento forte >40km/h e zonas com vários pontos negros ANSR, desde que o desvio esteja dentro da tolerância (${tolerancia} min) face à rota mais rápida.
3. Menciona explicitamente na justificacao qualquer acidente, corte de via ou atraso de trânsito relevante.
4. Responde ESTRITAMENTE em JSON válido:
{
  "rota_escolhida_id": "string",
  "etiqueta_curta": "string (max 38 caracteres)",
  "justificacao": "string (1 a 2 frases curtas e diretas em Português de Portugal)",
  "alertas_ativos": ["string"],
  "nivel_confianca": "alto" | "medio"
}`;

  const modelosGemini = ['gemini-2.5-flash', 'gemini-2.0-flash'];

  for (const modelo of modelosGemini) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), opcoes?.timeoutMs ?? 15000);
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${encodeURIComponent(
          chaveLimpa
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: JSON.stringify({
                      veiculo,
                      habitos_condutor: opcoes?.contextoHabitosPrompt || undefined,
                      rotas_candidatas: rotasEnriquecidas,
                    }),
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.2,
              responseMimeType: 'application/json',
            },
          }),
          signal: controller.signal,
        }
      );

      clearTimeout(timeout);

      if (!response.ok) continue;

      const data = await response.json();
      const rawText = (data.candidates?.[0]?.content?.parts?.[0]?.text || '{}')
        .replace(/^```json\s*/i, '')
        .replace(/```$/i, '')
        .trim();
      const decisao = JSON.parse(rawText);

      if (!decisao.rota_escolhida_id) continue;

      const escolhidaObj = rotasEnriquecidas.find((r) => r.id === decisao.rota_escolhida_id);
      const climaEscolhida = escolhidaObj?.clima_percurso || climaRapida;
      const alertasFinal: string[] = Array.isArray(decisao.alertas_ativos)
        ? [...decisao.alertas_ativos]
        : [];

      if (escolhidaObj && escolhidaObj.pontos_negros_ansr > 0) {
        alertasFinal.push(
          `${escolhidaObj.pontos_negros_ansr} Ponto(s) Negro(s) ANSR (${escolhidaObj.vias_pontos_negros.join(', ')})`
        );
      }

      return {
        ...(decisao as DecisaoRotaIA),
        alertas_ativos: alertasFinal,
        clima_rota_escolhida: climaEscolhida,
      };
    } catch {
      clearTimeout(timeout);
    }
  }

  // Fallback inteligente local (clima + incidentes + pontos negros ANSR) se a API Gemini não responder
  const melhorLocal =
    [...rotasEnriquecidas].sort((a, b) => {
      const chuvaA = a.clima_percurso.reduce((acc, c) => acc + c.chuvaMm, 0);
      const chuvaB = b.clima_percurso.reduce((acc, c) => acc + c.chuvaMm, 0);
      const scoreA =
        a.tempo_estimado_min + a.incidentes.length * 12 + chuvaA * 15 + a.pontos_negros_ansr * 4;
      const scoreB =
        b.tempo_estimado_min + b.incidentes.length * 12 + chuvaB * 15 + b.pontos_negros_ansr * 4;
      return scoreA - scoreB;
    })[0] || rotasEnriquecidas[0];

  const chuvaTotal = melhorLocal.clima_percurso.reduce((acc, c) => acc + c.chuvaMm, 0);
  const alertasFallback: string[] = [];
  if (chuvaTotal > 0) alertasFallback.push('Precipitação prevista no percurso');
  if (melhorLocal.pontos_negros_ansr > 0) {
    alertasFallback.push(
      `${melhorLocal.pontos_negros_ansr} Ponto(s) Negro(s) ANSR (${melhorLocal.vias_pontos_negros.join(', ')})`
    );
  }

  return {
    rota_escolhida_id: melhorLocal.id,
    etiqueta_curta: chuvaTotal > 0 ? 'Análise Meteorológica Ativa' : 'Condições Favoráveis • Piso Seco',
    justificacao: `${melhorLocal.resumo} (${melhorLocal.distancia_km} km, ~${melhorLocal.tempo_estimado_min} min): ${
      chuvaTotal > 0 ? 'atenção a chuva prevista no trajeto.' : 'trajeto otimizado com piso seco e menor risco.'
    }`,
    alertas_ativos: alertasFallback,
    nivel_confianca: 'medio',
    clima_rota_escolhida: melhorLocal.clima_percurso,
  };
}
