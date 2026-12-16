export interface OpcaoVozPT {
  name: string;
  lang: string;
  voiceURI: string;
}

let audioCtx: AudioContext | null = null;
let silentKeepAliveTimer: number | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as any).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/**
 * Mantém a ligação Bluetooth HFP/A2DP com o intercomunicador do capacete (Cardo / Sena / Interphone)
 * desperta e emite um sinal de atenção ("chime") 350ms antes da voz para evitar que as primeiras sílabas sejam cortadas.
 */
export function tocarChimeIntercom(): Promise<void> {
  return new Promise((resolve) => {
    try {
      const ctx = getAudioContext();
      if (!ctx) {
        resolve();
        return;
      }

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.setValueAtTime(880, now + 0.09);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.23);

      setTimeout(resolve, 340);
    } catch {
      resolve();
    }
  });
}

/**
 * Mantém um pulso sub-audível periódico durante a condução ativa para que o intercomunicador
 * do capacete não entre em modo de suspensão profunda.
 */
export function configurarWakeLockIntercom(ativo: boolean) {
  if (silentKeepAliveTimer !== null) {
    window.clearInterval(silentKeepAliveTimer);
    silentKeepAliveTimer = null;
  }

  if (!ativo) return;

  silentKeepAliveTimer = window.setInterval(() => {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.setValueAtTime(40, now);
      gain.gain.setValueAtTime(0.0001, now);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.05);
    } catch {
      // ignorar
    }
  }, 25000);
}

export function listarVozesPortuguesas(): OpcaoVozPT[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const vozes = window.speechSynthesis.getVoices();
  return vozes
    .filter((v) => v.lang.toLowerCase().startsWith('pt'))
    .map((v) => ({
      name: v.name,
      lang: v.lang,
      voiceURI: v.voiceURI,
    }));
}

export async function falarComIntercom(
  texto: string,
  vozAtiva: boolean,
  vozPreferidaURI?: string
): Promise<void> {
  if (!vozAtiva || typeof window === 'undefined' || !('speechSynthesis' in window)) return;

  await tocarChimeIntercom();

  try {
    window.speechSynthesis.cancel();
    const msg = new SpeechSynthesisUtterance(texto);
    const vozes = window.speechSynthesis.getVoices();

    let vozEscolhida =
      (vozPreferidaURI && vozes.find((v) => v.voiceURI === vozPreferidaURI)) ||
      vozes.find((v) => v.lang.toLowerCase() === 'pt-pt') ||
      vozes.find((v) => v.lang.toLowerCase().startsWith('pt'));

    if (vozEscolhida) {
      msg.voice = vozEscolhida;
    }
    msg.lang = vozEscolhida?.lang || 'pt-PT';
    msg.rate = 0.96;
    msg.pitch = 1.0;

    window.speechSynthesis.speak(msg);
  } catch {
    // ignorar falha de síntese
  }
}
