// Evita o corte da primeira sílaba em intercomunicadores Bluetooth (Cardo, Sena, Interphone)
// e bloqueia repetições de mensagens num horizonte de 15 segundos (mesmo com alertas intercalados).

export interface OpcaoVozPT {
  voiceURI: string;
  name: string;
  lang: string;
}

interface ItemFilaVoz {
  texto: string;
  voiceURI?: string;
}

const filaVoz: ItemFilaVoz[] = [];
let falandoAtualmente = false;
const historicoFalado = new Map<string, number>();
const JANELA_ANTI_REPETICAO_MS = 15000;

function normalizarChaveFala(texto: string): string {
  return texto
    .toLowerCase()
    .replace(/\d+/g, '#')
    .replace(/[.,!?;:]+/g, '')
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
        setTimeout(resolve, 260);
        return;
      }
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, ctx.currentTime);
      gain.gain.setValueAtTime(0.015, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.22);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.22);

      setTimeout(() => {
        ctx.close().catch(() => {});
        resolve();
      }, 280);
    } catch {
      setTimeout(resolve, 260);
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

      utter.rate = 1.04;

      let finalizado = false;
      const concluir = () => {
        if (finalizado) return;
        finalizado = true;
        clearTimeout(safetyTimer);
        resolve();
      };

      const duracaoEstimadaMs = Math.min(8500, Math.max(2200, texto.length * 75 + 900));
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
  let primeiroDaSessao = true;

  while (filaVoz.length > 0) {
    const item = filaVoz.shift();
    if (!item) break;

    if (primeiroDaSessao) {
      await tocarPulsoAcordarIntercom();
      primeiroDaSessao = false;
    }

    await reproduzirUtterance(item.texto, item.voiceURI);

    if (filaVoz.length > 0) {
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  falandoAtualmente = false;
}

export async function falarComIntercom(
  texto: string,
  vozAtiva: boolean,
  voiceURI?: string,
  prioridadeAlta = false
): Promise<void> {
  if (!vozAtiva || !texto || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }

  const textoLimpo = texto.trim();
  if (!textoLimpo) return;

  const agora = Date.now();
  const chave = normalizarChaveFala(textoLimpo);

  for (const [k, ts] of historicoFalado.entries()) {
    if (agora - ts > JANELA_ANTI_REPETICAO_MS) {
      historicoFalado.delete(k);
    }
  }

  const ultimoTs = historicoFalado.get(chave);
  if (ultimoTs && agora - ultimoTs < JANELA_ANTI_REPETICAO_MS) {
    return;
  }

  if (filaVoz.some((item) => normalizarChaveFala(item.texto) === chave)) {
    return;
  }

  historicoFalado.set(chave, agora);

  if (prioridadeAlta) {
    limparFilaVoz();
  } else if (filaVoz.length >= 2) {
    filaVoz.splice(0, filaVoz.length - 1);
  }

  filaVoz.push({ texto: textoLimpo, voiceURI });
  processarFilaVoz();
}
