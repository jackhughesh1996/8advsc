/**
 * Shared Web Audio Sound Effects Engine for Science Arcade
 *
 * Provides a single lazy, browser-native AudioContext, oscillator tone helper,
 * filtered white-noise burst helper, shared Question Terminal / progression cues,
 * and a plugin wrapper that cleanly respects topbar mute and Live Mode silence.
 */

let sharedCtx = null;
let sharedNoiseBuffer = null;

export function getSfxContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx || sharedCtx.state === 'closed') {
    try {
      sharedCtx = new Ctx();
      sharedNoiseBuffer = null;
    } catch {
      return null;
    }
  }
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

export function unlockSfxContext() {
  const ctx = getSfxContext();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return Boolean(ctx);
}

function ensureNoiseBuffer(ctx) {
  if (!ctx) return null;
  if (sharedNoiseBuffer && sharedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return sharedNoiseBuffer;
  }
  try {
    const sampleRate = ctx.sampleRate || 44100;
    const length = Math.max(1, Math.floor(sampleRate * 0.6));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    sharedNoiseBuffer = buffer;
    return buffer;
  } catch {
    return null;
  }
}

export function playSfxTone({
  freq = 440,
  endFreq = null,
  duration = 0.08,
  type = 'sine',
  gain = 0.055,
  delay = 0,
  attack = 0.008,
} = {}) {
  const ctx = getSfxContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const start = now + Math.max(0, Number(delay || 0));
    const safeDur = Math.max(0.015, Number(duration || 0.08));
    const safeAttack = Math.min(safeDur * 0.45, Math.max(0.002, Number(attack || 0.008)));
    const safeGain = Math.max(0.001, Math.min(0.28, Number(gain || 0.055)));
    const startFreq = Math.max(30, Number(freq || 440));

    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(startFreq, start);
    if (endFreq !== null && endFreq !== undefined && Number.isFinite(Number(endFreq))) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, Number(endFreq)), start + safeDur);
    }

    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(safeGain, start + safeAttack);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + safeDur);

    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + safeDur + 0.02);
  } catch {
    // Web Audio unavailable or blocked; remain silent cleanly.
  }
}

export function playSfxNoise({
  duration = 0.14,
  filterType = 'bandpass',
  freq = 900,
  endFreq = null,
  q = 1.0,
  gain = 0.05,
  delay = 0,
} = {}) {
  const ctx = getSfxContext();
  const buffer = ensureNoiseBuffer(ctx);
  if (!ctx || !buffer) return;
  try {
    const start = ctx.currentTime + Math.max(0, Number(delay || 0));
    const safeDur = Math.max(0.02, Math.min(0.55, Number(duration || 0.14)));
    const safeGain = Math.max(0.001, Math.min(0.24, Number(gain || 0.05)));

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType || 'bandpass';
    filter.frequency.setValueAtTime(Math.max(60, Number(freq || 900)), start);
    if (endFreq !== null && endFreq !== undefined && Number.isFinite(Number(endFreq))) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(60, Number(endFreq)), start + safeDur);
    }
    filter.Q.setValueAtTime(Math.max(0.2, Number(q || 1.0)), start);

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(safeGain, start + Math.min(0.015, safeDur * 0.25));
    amp.gain.exponentialRampToValueAtTime(0.0001, start + safeDur);

    src.connect(filter);
    filter.connect(amp);
    amp.connect(ctx.destination);
    src.start(start);
    src.stop(start + safeDur + 0.02);
  } catch {
    // Web Audio unavailable or blocked; remain silent cleanly.
  }
}

export function playArcadeCommonSfx(cue) {
  if (cue === 'question_correct') {
    playSfxTone({ freq: 523.25, duration: 0.075, type: 'triangle', gain: 0.055, delay: 0 });
    playSfxTone({ freq: 659.25, duration: 0.08, type: 'triangle', gain: 0.055, delay: 0.055 });
    playSfxTone({ freq: 783.99, duration: 0.14, type: 'triangle', gain: 0.06, delay: 0.11 });
  } else if (cue === 'question_salvaged') {
    playSfxTone({ freq: 440, duration: 0.08, type: 'triangle', gain: 0.05, delay: 0 });
    playSfxTone({ freq: 587.33, duration: 0.13, type: 'triangle', gain: 0.05, delay: 0.07 });
  } else if (cue === 'question_nudge') {
    playSfxTone({ freq: 493.88, duration: 0.065, type: 'sine', gain: 0.045, delay: 0 });
    playSfxTone({ freq: 392.0, duration: 0.085, type: 'sine', gain: 0.04, delay: 0.06 });
  } else if (cue === 'question_wrong') {
    playSfxTone({ freq: 240, endFreq: 165, duration: 0.14, type: 'sawtooth', gain: 0.04, delay: 0 });
    playSfxTone({ freq: 180, endFreq: 130, duration: 0.16, type: 'triangle', gain: 0.045, delay: 0.06 });
  } else if (cue === 'streak_milestone') {
    playSfxTone({ freq: 523.25, duration: 0.075, type: 'triangle', gain: 0.05, delay: 0 });
    playSfxTone({ freq: 659.25, duration: 0.075, type: 'triangle', gain: 0.05, delay: 0.06 });
    playSfxTone({ freq: 783.99, duration: 0.085, type: 'triangle', gain: 0.055, delay: 0.12 });
    playSfxTone({ freq: 1046.5, duration: 0.18, type: 'triangle', gain: 0.065, delay: 0.18 });
  } else if (cue === 'free_play_unlocked') {
    playSfxTone({ freq: 587.33, duration: 0.08, type: 'triangle', gain: 0.055, delay: 0 });
    playSfxTone({ freq: 739.99, duration: 0.08, type: 'triangle', gain: 0.055, delay: 0.07 });
    playSfxTone({ freq: 880.0, duration: 0.09, type: 'triangle', gain: 0.055, delay: 0.14 });
    playSfxTone({ freq: 1174.66, duration: 0.22, type: 'triangle', gain: 0.065, delay: 0.21 });
  } else if (cue === 'run_complete') {
    playSfxTone({ freq: 440, duration: 0.09, type: 'triangle', gain: 0.05, delay: 0 });
    playSfxTone({ freq: 554.37, duration: 0.09, type: 'triangle', gain: 0.05, delay: 0.08 });
    playSfxTone({ freq: 659.25, duration: 0.18, type: 'triangle', gain: 0.055, delay: 0.16 });
  } else if (cue === 'ui_click') {
    playSfxTone({ freq: 620, endFreq: 480, duration: 0.035, type: 'triangle', gain: 0.03 });
  }
}

/**
 * Create a lightweight SFX adapter inside any Arcade game plugin.
 * Routes audio through host.playTone / host.playNoise when available (so
 * topbar SFX mute and Live Mode silence are automatically enforced), with a
 * safe fallback to direct Web Audio helpers for standalone plugin unit tests.
 */
export function createGameSound(host, cueHandler) {
  const playTone = (opts) => {
    if (host && typeof host.playTone === 'function') {
      host.playTone(opts);
    } else if (!host?.isSfxMuted?.()) {
      playSfxTone(opts);
    }
  };
  const playNoise = (opts) => {
    if (host && typeof host.playNoise === 'function') {
      host.playNoise(opts);
    } else if (!host?.isSfxMuted?.()) {
      playSfxNoise(opts);
    }
  };
  const playCommon = (cue) => {
    if (host && typeof host.playSfx === 'function') {
      host.playSfx(cue);
    } else if (!host?.isSfxMuted?.()) {
      playArcadeCommonSfx(cue);
    }
  };

  return {
    play(cue, extra = undefined) {
      if (host?.isSfxMuted?.()) return;
      if (typeof cueHandler === 'function') {
        cueHandler(cue, { playTone, playNoise, playCommon, extra });
      }
    },
    destroy() {
      // Context is shared at module level and persists smoothly across games.
    },
  };
}
