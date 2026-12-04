"use client";

/**
 * Síntese leve de efeitos sonoros via Web Audio API (zero arquivos de áudio
 * no bundle). Falha silenciosamente se o navegador bloquear ou não suportar.
 */

let sharedCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return null;
  if (!sharedCtx) sharedCtx = new AudioCtor();
  if (sharedCtx.state === "suspended") void sharedCtx.resume().catch(() => {});
  return sharedCtx;
}

function playTone(
  notes: Array<{ freq: number; delay: number; dur: number; type?: OscillatorType; gain?: number }>,
): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  for (const n of notes) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = n.type ?? "sine";
    osc.frequency.setValueAtTime(n.freq, now + n.delay);
    g.gain.setValueAtTime(0.0001, now + n.delay);
    g.gain.exponentialRampToValueAtTime(n.gain ?? 0.08, now + n.delay + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + n.delay + n.dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now + n.delay);
    osc.stop(now + n.delay + n.dur + 0.02);
  }
}

export function playCheckSound(enabled = true): void {
  if (!enabled) return;
  playTone([
    { freq: 523.25, delay: 0, dur: 0.09, type: "triangle", gain: 0.09 },
    { freq: 659.25, delay: 0.055, dur: 0.13, type: "triangle", gain: 0.09 },
  ]);
}

export function playBombSound(enabled = true): void {
  if (!enabled) return;
  playTone([
    { freq: 220, delay: 0, dur: 0.14, type: "sawtooth", gain: 0.06 },
    { freq: 146.83, delay: 0.09, dur: 0.2, type: "sawtooth", gain: 0.06 },
  ]);
}

export function playPerfectSound(enabled = true): void {
  if (!enabled) return;
  playTone([
    { freq: 523.25, delay: 0, dur: 0.11, type: "triangle", gain: 0.09 },
    { freq: 659.25, delay: 0.08, dur: 0.11, type: "triangle", gain: 0.09 },
    { freq: 783.99, delay: 0.16, dur: 0.13, type: "triangle", gain: 0.09 },
    { freq: 1046.5, delay: 0.25, dur: 0.24, type: "triangle", gain: 0.1 },
  ]);
}

export function playLevelUpSound(enabled = true): void {
  if (!enabled) return;
  playTone([
    { freq: 440, delay: 0, dur: 0.1, type: "sine", gain: 0.09 },
    { freq: 554.37, delay: 0.08, dur: 0.1, type: "sine", gain: 0.09 },
    { freq: 659.25, delay: 0.16, dur: 0.12, type: "sine", gain: 0.09 },
    { freq: 880, delay: 0.25, dur: 0.26, type: "triangle", gain: 0.1 },
  ]);
}

export function playBuySound(enabled = true): void {
  if (!enabled) return;
  playTone([
    { freq: 783.99, delay: 0, dur: 0.08, type: "sine", gain: 0.08 },
    { freq: 1174.66, delay: 0.06, dur: 0.16, type: "sine", gain: 0.09 },
  ]);
}
