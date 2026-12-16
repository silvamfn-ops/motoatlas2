// Gestão de áudio Bluetooth para intercomunicadores (Cardo, Sena, Interphone)
// Com fila prioritária sem sobreposições e fraseologia limpa estilo Waze.

export interface OpcaoVozPT {
  voiceURI: string;
  name: string;
  lang: string;
}

export type PrioridadeVoz = 'urgente' | 'manobra' | 'alerta';

interface ItemFilaVoz {
  texto: string;
  voiceURI?: string;
  prioridade: PrioridadeVoz;
  chaveUnica?: string;
  criadoEm: number;
}

const filaVoz: ItemFilaVoz[] = [];
let falandoAtualmente = false;
let ultimoFimFalaMs = 0;
const historicoChaves = new Map<string, number>();

function normalizarTextoSimples(texto: string): string {
  return texto
    .toLowerCase()
    .replace(/[.,!?;:]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function limparFilaVoz(): void {
  filaVoz.length = 0;
  falandoAtualmente = false;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {}
  }
}

export function listarVozesPortuguesas(): OpcaoVozPT[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const voices = window.speechSynthesis.getVoices() || [];
  const ptVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('pt'));

  ptVoices.sort((a, b) => {
    const aPt = a.lang.toLowerCase().includes('pt-pt') ? 0 : 1;
    const bPt = b.lang.toLowerCase().includes('pt-pt') ? 0 : 1;
    if (aPt !== bPt) return aPt - bPt;
    return a.name.localeCompare(b.name);
  });

  return ptVoices.map((v) => ({
    voiceURI: v.voiceURI,
    name: v.name,
    lang: v.lang,
  }));
}

function tocarPulsoAcordarIntercom(): Promise<void> {
  return new Promise((resolve) => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) {
        setTimeout(resolve, 180);
        return;
      }
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, ctx.currentTime);
      gain.gain.setValueAtTime(0.012, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.16);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.16);

      setTimeout(() => {
        ctx.close().catch(() => {});
        resolve();
      }, 200);
    } catch {
      setTimeout(resolve, 180);
    }
  });
}

function reproduzirUtterance(texto: string, voiceURI?: string): Promise<void> {
  return new Promise((resolve) => {
    try {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }

      const utter = new SpeechSynthesisUtterance(texto);
      const voices = window.speechSynthesis.getVoices() || [];
      const selecionada =
        (voiceURI && voices.find((v) => v.voiceURI === voiceURI)) ||
        voices.find((v) => v.lang.toLowerCase() === 'pt-pt') ||
        voices.find((v) => v.lang.toLowerCase().startsWith('pt'));

      if (selecionada) {
        utter.voice = selecionada;
        utter.lang = selecionada.lang;
      } else {
        utter.lang = 'pt-PT';
      }

      utter.rate = 1.06;

      let finalizado = false;
      const concluir = () => {
        if (finalizado) return;
        finalizado = true;
        clearTimeout(safetyTimer);
        ultimoFimFalaMs = Date.now();
        resolve();
      };

      const duracaoEstimadaMs = Math.min(7500, Math.max(1800, texto.length * 70 + 750));
      const safetyTimer = setTimeout(concluir, duracaoEstimadaMs);

      utter.onend = concluir;
      utter.onerror = concluir;

      window.speechSynthesis.speak(utter);
    } catch {
      resolve();
    }
  });
}

async function processarFilaVoz(): Promise<void> {
  if (falandoAtualmente) return;
  if (filaVoz.length === 0) return;

  falandoAtualmente = true;

  while (filaVoz.length > 0) {
    const item = filaVoz.shift();
    if (!item) break;

    // Descarta mensagens que já ficaram velhas na fila (> 6s)
    if (Date.now() - item.criadoEm > 6000) {
      continue;
    }

    // Só desperta o canal Bluetooth se estiver em silêncio há mais de 8 segundos
    if (Date.now() - ultimoFimFalaMs > 8000) {
      await tocarPulsoAcordarIntercom();
    }

    await reproduzirUtterance(item.texto, item.voiceURI);

    if (filaVoz.length > 0) {
      await new Promise((r) => setTimeout(r, 120));
    }
  }

  falandoAtualmente = false;
}

export async function falarComIntercom(
  texto: string,
  vozAtiva: boolean,
  voiceURI?: string,
  opcoes?: boolean | { prioridade?: PrioridadeVoz; chaveUnica?: string; janelaMs?: number }
): Promise<void> {
  if (!vozAtiva || !texto || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }

  const textoLimpo = texto.trim();
  if (!textoLimpo) return;

  const prioridade: PrioridadeVoz =
    typeof opcoes === 'boolean'
      ? opcoes
        ? 'urgente'
        : 'manobra'
      : opcoes?.prioridade || 'manobra';

  const chave =
    (typeof opcoes === 'object' && opcoes?.chaveUnica) || normalizarTextoSimples(textoLimpo);
  const janelaMs = (typeof opcoes === 'object' && opcoes?.janelaMs) || 12000;
  const agora = Date.now();

  for (const [k, ts] of historicoChaves.entries()) {
    if (agora - ts > 30000) {
      historicoChaves.delete(k);
    }
  }

  const ultimoTs = historicoChaves.get(chave);
  if (ultimoTs && agora - ultimoTs < janelaMs) {
    return;
  }

  if (filaVoz.some((item) => (item.chaveUnica || normalizarTextoSimples(item.texto)) === chave)) {
    return;
  }

  historicoChaves.set(chave, agora);

  if (prioridade === 'urgente') {
    // Interrompe de imediato instruções anteriores já ultrapassadas
    limparFilaVoz();
  } else if (prioridade === 'manobra') {
    // Remove pré-avisos antigos pendentes na fila para nunca falar por arrasto
    for (let i = filaVoz.length - 1; i >= 0; i--) {
      if (filaVoz[i].prioridade === 'manobra') {
        filaVoz.splice(i, 1);
      }
    }
  } else if (filaVoz.length >= 2) {
    // Para alertas secundários (radares/trânsito), mantém apenas o mais recente
    filaVoz.splice(0, filaVoz.length - 1);
  }

  filaVoz.push({
    texto: textoLimpo,
    voiceURI,
    prioridade,
    chaveUnica: chave,
    criadoEm: agora,
  });

  processarFilaVoz();
}