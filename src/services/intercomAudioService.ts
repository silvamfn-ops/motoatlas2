let sharedAudioCtx: AudioContext | null = null;

function obterAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

/**
 * Emite um pulso suave e quase inaudível para acordar canais Bluetooth HFP/A2DP
 * de intercomunicadores (Cardo, Sena, etc.) antes do speechSynthesis.
 */
export async function tocarPulsoAcordarIntercom(duracaoMs = 450): Promise<void> {
  try {
    const ctx = obterAudioContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, ctx.currentTime);

    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.012, ctx.currentTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duracaoMs / 1000);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + duracaoMs / 1000);
  } catch {
    // Ignorar falhas caso o navegador bloqueie áudio antes de interação do utilizador
  }
}

/**
 * Alerta sonoro agudo de 2 tons para limite de ângulo de inclinação atingido.
 */
export async function tocarBeepAlertaInclinacao(): Promise<void> {
  try {
    const ctx = obterAudioContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const agora = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(880, agora);
    osc.frequency.setValueAtTime(1180, agora + 0.11);

    gain.gain.setValueAtTime(0.001, agora);
    gain.gain.exponentialRampToValueAtTime(0.18, agora + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, agora + 0.24);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(agora);
    osc.stop(agora + 0.25);
  } catch {
    // Silencioso em caso de bloqueio de autoplay
  }
}
