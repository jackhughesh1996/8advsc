/**
 * Browser-Native Web Audio Soundtrack Engine for Science Arcade & Live Arena
 *
 * Plays structured multi-track public-domain song definitions (lead, harmony,
 * bass, drums) using a drift-free lookahead AudioContext scheduler, warm
 * filtered ADSR voices, subtle slapback delay, and graceful autoplay-gesture
 * unlocking for newly opened teacher projector tabs.
 */

const NOTE_SEMITONES = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

const LOOKAHEAD_SEC = 0.14;
const SCHEDULER_INTERVAL_MS = 25;
const DEFAULT_MUSIC_VOLUME = 0.72;

export function noteNameToFreq(note) {
  if (typeof note !== 'string') return null;
  const match = /^([A-Ga-g])([#b]?)(-?\d+)$/.exec(note.trim());
  if (!match) return null;
  const base = NOTE_SEMITONES[match[1].toUpperCase()];
  if (base === undefined) return null;
  const acc = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0;
  const octave = Number(match[3]);
  const midi = (octave + 1) * 12 + base + acc;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function clampFreq(hz, fallback = 800) {
  const n = Number(hz);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(40, Math.min(18000, n));
}

function compileTrack(entries = []) {
  const events = [];
  let beat = 0;
  for (const row of Array.isArray(entries) ? entries : []) {
    if (!Array.isArray(row) || row.length < 2) continue;
    const value = row[0];
    const durationBeats = Number(row[1]);
    if (!Number.isFinite(durationBeats) || durationBeats <= 0) continue;
    if (value !== null && value !== undefined && value !== '') {
      events.push({ beat, value, durationBeats });
    }
    beat += durationBeats;
  }
  return { events, lengthBeats: beat };
}

function compileBarSong(song) {
  const barsData = Array.isArray(song.barsData) ? song.barsData : [];
  if (barsData.length === 0) return null;

  const stepsPerBar = Math.max(4, Number(song.stepsPerBar || 16));
  const beatsPerBar = Math.max(1, Number(song.beatsPerBar || 4));
  const beatsPerStep = beatsPerBar / stepsPerBar;
  const totalBars = Math.max(barsData.length, Number(song.bars || 0));
  const totalBeats = totalBars * beatsPerBar;
  const stems = song.stems || {};
  const percPatterns = song.percussionPatterns || {};

  const leadEvents = [];
  const harmonyEvents = [];
  const bassEvents = [];
  const percEvents = [];

  barsData.forEach((barObj, idx) => {
    const barIndex = Number(barObj.bar) > 0 ? Number(barObj.bar) - 1 : idx;
    const barStartBeat = barIndex * beatsPerBar;

    if (Array.isArray(barObj.lead)) {
      for (const n of barObj.lead) {
        if (!n || !n.note) continue;
        leadEvents.push({
          beat: barStartBeat + Number(n.step || 0) * beatsPerStep,
          value: n.note,
          durationBeats: Math.max(0.125, Number(n.dur || 2) * beatsPerStep),
          vel: Number(n.vel ?? 0.8),
          voice: n.voice || 'icyStaccato',
          pan: Number(n.pan ?? 0),
          kind: 'stemLead',
        });
      }
    }

    if (Array.isArray(barObj.leadArp16)) {
      barObj.leadArp16.forEach((note, stepIdx) => {
        if (!note) return;
        const accent = stepIdx % 4 === 0 ? 0.92 : stepIdx % 2 === 0 ? 0.78 : 0.68;
        const sweepPan = ((stepIdx % 8) / 7 - 0.5) * 0.44;
        leadEvents.push({
          beat: barStartBeat + stepIdx * beatsPerStep,
          value: note,
          durationBeats: beatsPerStep,
          vel: accent,
          voice: 'icyStaccato',
          pan: sweepPan,
          kind: 'stemLead',
        });
      });
    }

    if (barObj.harmony && typeof barObj.harmony === 'object') {
      const durBeats = Math.max(0.125, Number(barObj.harmony.dur || 1.4) * beatsPerStep);
      const cutoffHz = Number(barObj.harmonyCutoffHz || stems.harmony?.baseLowpassHz || 3100);
      const segments = Array.isArray(barObj.harmony.segments)
        ? barObj.harmony.segments
        : [{ steps: barObj.harmony.steps || [], notes: barObj.harmony.notes || [] }];
      for (const seg of segments) {
        if (!Array.isArray(seg.notes) || seg.notes.length === 0) continue;
        for (const step of Array.isArray(seg.steps) ? seg.steps : []) {
          harmonyEvents.push({
            beat: barStartBeat + Number(step) * beatsPerStep,
            value: seg.notes,
            durationBeats: durBeats,
            vel: 0.72,
            cutoffHz,
            voice: stems.harmony?.voice || 'icyStaccato',
            pan: -0.08,
            kind: 'stemHarmony',
          });
        }
      }
    }

    if (barObj.bass && typeof barObj.bass === 'object') {
      const durBeats = Math.max(0.125, Number(barObj.bass.dur || 1.35) * beatsPerStep);
      const segments = Array.isArray(barObj.bass.segments)
        ? barObj.bass.segments
        : [{ steps: barObj.bass.steps || [], note: barObj.bass.note }];
      for (const seg of segments) {
        if (!seg.note) continue;
        for (const step of Array.isArray(seg.steps) ? seg.steps : []) {
          bassEvents.push({
            beat: barStartBeat + Number(step) * beatsPerStep,
            value: seg.note,
            durationBeats: durBeats,
            vel: 0.85,
            voice: stems.bass?.voice || 'spyBass',
            pan: 0,
            kind: 'stemBass',
          });
        }
      }
    }

    const patternHits = percPatterns[barObj.percPattern];
    if (Array.isArray(patternHits)) {
      for (const hit of patternHits) {
        if (!hit || !hit.instrument) continue;
        percEvents.push({
          beat: barStartBeat + Number(hit.step || 0) * beatsPerStep,
          value: hit,
          durationBeats: beatsPerStep,
          kind: 'stemPerc',
        });
      }
    }
  });

  const byBeat = (a, b) => a.beat - b.beat;
  leadEvents.sort(byBeat);
  harmonyEvents.sort(byBeat);
  bassEvents.sort(byBeat);
  percEvents.sort(byBeat);

  return {
    id: String(song.id || 'track'),
    title: String(song.title || 'Arcade Soundtrack'),
    composer: String(song.composer || ''),
    bpm: Math.max(40, Math.min(240, Number(song.bpm || 120))),
    totalBeats,
    format: 'bars',
    stems,
    instruments: {},
    tracks: {
      lead: { events: leadEvents, lengthBeats: totalBeats },
      harmony: { events: harmonyEvents, lengthBeats: totalBeats },
      bass: { events: bassEvents, lengthBeats: totalBeats },
      perc: { events: percEvents, lengthBeats: totalBeats },
    },
  };
}

function compileSong(song) {
  if (!song || typeof song !== 'object') return null;
  if (Array.isArray(song.barsData) && song.barsData.length > 0) {
    return compileBarSong(song);
  }
  if (!song.tracks) return null;
  const trackNames = Object.keys(song.tracks);
  const compiledTracks = {};
  let maxTrackBeats = 0;

  for (const name of trackNames) {
    const compiled = compileTrack(song.tracks[name]);
    compiledTracks[name] = compiled;
    if (compiled.lengthBeats > maxTrackBeats) {
      maxTrackBeats = compiled.lengthBeats;
    }
  }

  const declaredBeats =
    Number(song.bars) > 0 && Number(song.beatsPerBar) > 0
      ? Number(song.bars) * Number(song.beatsPerBar)
      : 0;
  const totalBeats = declaredBeats || maxTrackBeats;
  if (totalBeats <= 0) return null;

  return {
    id: String(song.id || 'track'),
    title: String(song.title || 'Arcade Soundtrack'),
    composer: String(song.composer || ''),
    bpm: Math.max(40, Math.min(240, Number(song.bpm || 116))),
    totalBeats,
    format: 'tracks',
    stems: {},
    instruments: song.instruments || {},
    tracks: compiledTracks,
  };
}

function createNoiseBuffer(ctx) {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(1, Math.floor(sampleRate * 1.0));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

export function createArcadeMusicPlayer({
  volume = DEFAULT_MUSIC_VOLUME,
  muted = false,
  onStateChange = null,
} = {}) {
  let ctx = null;
  let masterGain = null;
  let compressor = null;
  let dryBus = null;
  let delayInput = null;
  let delayNode = null;
  let delayFeedback = null;
  let delayFilter = null;
  let delayWet = null;
  let noiseBuffer = null;

  let currentSong = null;
  let cursors = [];
  let baseTime = 0;
  let schedulerTimer = null;
  let fadeStopTimer = null;
  let isMutedState = Boolean(muted);
  let targetVolume = Math.max(0, Math.min(1, Number(volume)));
  let playing = false;
  let waitingForGesture = false;
  let destroyed = false;
  let gestureListenerAttached = false;

  function emitState() {
    if (typeof onStateChange === 'function' && !destroyed) {
      onStateChange({
        playing,
        muted: isMutedState,
        waitingForGesture,
        trackId: currentSong?.id || null,
        title: currentSong?.title || '',
      });
    }
  }

  function ensureAudioGraph() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    if (!ctx) {
      ctx = new AudioCtx();

      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-14, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(3.2, ctx.currentTime);
      compressor.attack.setValueAtTime(0.004, ctx.currentTime);
      compressor.release.setValueAtTime(0.16, ctx.currentTime);

      masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(isMutedState ? 0.0001 : targetVolume, ctx.currentTime);

      dryBus = ctx.createGain();
      dryBus.gain.setValueAtTime(1, ctx.currentTime);

      // Subtle slapback echo bus for tracks with sendDelay: true
      delayInput = ctx.createGain();
      delayInput.gain.setValueAtTime(0.24, ctx.currentTime);

      delayNode = ctx.createDelay(1.0);
      delayNode.delayTime.setValueAtTime(0.26, ctx.currentTime);

      delayFilter = ctx.createBiquadFilter();
      delayFilter.type = 'lowpass';
      delayFilter.frequency.setValueAtTime(2200, ctx.currentTime);

      delayFeedback = ctx.createGain();
      delayFeedback.gain.setValueAtTime(0.24, ctx.currentTime);

      delayWet = ctx.createGain();
      delayWet.gain.setValueAtTime(0.55, ctx.currentTime);

      dryBus.connect(compressor);
      delayInput.connect(delayNode);
      delayNode.connect(delayFilter);
      delayFilter.connect(delayFeedback);
      delayFeedback.connect(delayNode);
      delayFilter.connect(delayWet);
      delayWet.connect(compressor);

      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      noiseBuffer = createNoiseBuffer(ctx);

      if (typeof ctx.addEventListener === 'function') {
        ctx.addEventListener('statechange', () => {
          if (destroyed || !ctx || !playing) return;
          if (ctx.state === 'running' && !isMutedState) {
            beginRunningPlayback();
          } else if (ctx.state !== 'running' && !isMutedState) {
            waitingForGesture = true;
            attachGestureUnlock();
            emitState();
          }
        });
      }
    }

    return ctx;
  }

  function syncDelayTempo(bpm) {
    if (!ctx || !delayNode) return;
    const eighthSec = 60 / Math.max(40, bpm) / 2;
    const dottedEighth = Math.max(0.08, Math.min(0.6, eighthSec * 1.5));
    delayNode.delayTime.setTargetAtTime(dottedEighth, ctx.currentTime, 0.04);
  }

  function applyMasterVolume(rampSec = 0.04) {
    if (!ctx || !masterGain) return;
    const now = ctx.currentTime;
    const dest = isMutedState ? 0.0001 : Math.max(0.0001, targetVolume);
    masterGain.gain.cancelScheduledValues(now);
    const currentVal = Number.isFinite(masterGain.gain.value)
      ? Math.max(0.0001, masterGain.gain.value)
      : dest;
    masterGain.gain.setValueAtTime(currentVal, now);
    masterGain.gain.setTargetAtTime(dest, now, Math.max(0.008, rampSec));
  }

  function triggerSynthNote(time, durationSec, value, inst = {}) {
    if (!ctx || !dryBus) return;
    const noteList = Array.isArray(value) ? value : [value];
    const freqs = noteList.map(noteNameToFreq).filter((f) => Number.isFinite(f) && f > 0);
    if (freqs.length === 0) return;

    const polyScale = 1 / Math.sqrt(freqs.length);
    const peakGain = Math.max(0.001, Number(inst.gain ?? 0.2) * polyScale);
    const attack = Math.max(0.002, Number(inst.attack ?? 0.006));
    const decay = Math.max(0.015, Number(inst.decay ?? 0.14));
    const sustainRatio = Math.max(0.005, Math.min(1, Number(inst.sustain ?? 0.12)));
    const release = Math.max(0.015, Number(inst.release ?? 0.07));
    const gate = Math.max(0.12, Math.min(1, Number(inst.gate ?? 0.6)));
    const noteOnSec = Math.max(attack + 0.012, durationSec * gate);
    const sustainGain = Math.max(0.0005, peakGain * sustainRatio);
    const stopAt = time + noteOnSec + release + 0.025;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(Math.max(0.1, Number(inst.filterQ ?? 0.9)), time);
    const fStart = clampFreq(inst.filterStart, 1800);
    const fEnd = clampFreq(inst.filterEnd, 680);
    filter.frequency.setValueAtTime(fStart, time);
    filter.frequency.exponentialRampToValueAtTime(fEnd, time + attack + decay);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peakGain, time + attack);
    const decayTargetTime = Math.min(time + attack + decay, time + noteOnSec);
    env.gain.exponentialRampToValueAtTime(sustainGain, decayTargetTime);
    if (time + noteOnSec > decayTargetTime + 0.0005) {
      env.gain.setValueAtTime(sustainGain, time + noteOnSec);
    }
    env.gain.exponentialRampToValueAtTime(0.0001, time + noteOnSec + release);

    filter.connect(env);
    env.connect(dryBus);
    if (inst.sendDelay && delayInput) {
      env.connect(delayInput);
    }

    const wave = inst.wave || 'triangle';
    const subWave = inst.subWave || '';
    const subMix = Math.max(0, Math.min(1, Number(inst.subMix ?? 0)));
    const detune = Number(inst.detune ?? 0);

    for (const freq of freqs) {
      const mainOsc = ctx.createOscillator();
      mainOsc.type = wave;
      mainOsc.frequency.setValueAtTime(freq, time);
      if (detune) mainOsc.detune.setValueAtTime(-detune * 0.5, time);
      mainOsc.connect(filter);
      mainOsc.start(time);
      mainOsc.stop(stopAt);

      if (subWave && subMix > 0) {
        const subOsc = ctx.createOscillator();
        const subGain = ctx.createGain();
        subOsc.type = subWave;
        subOsc.frequency.setValueAtTime(freq, time);
        if (detune) subOsc.detune.setValueAtTime(detune, time);
        subGain.gain.setValueAtTime(subMix, time);
        subOsc.connect(subGain);
        subGain.connect(filter);
        subOsc.start(time);
        subOsc.stop(stopAt);
      }
    }
  }

  function triggerDrumHit(time, token, inst = {}) {
    if (!ctx || !dryBus || typeof token !== 'string') return;
    const baseGain = Math.max(0.01, Number(inst.gain ?? 0.2));
    const kickPitch = clampFreq(inst.kickPitch, 118);
    const hatTone = clampFreq(inst.hatTone, 7400);
    const parts = token
      .toUpperCase()
      .split('+')
      .flatMap((s) => {
        const clean = s.trim();
        if (!clean) return [];
        return /^[KSHOR]+$/.test(clean) ? clean.split('') : [clean];
      });

    for (const hit of parts) {
      if (hit === 'K') {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        const kickStart = kickPitch < 80 ? kickPitch * 2.1 : kickPitch;
        const kickEnd = Math.max(28, Math.min(38, kickPitch * 0.68));
        osc.type = 'sine';
        osc.frequency.setValueAtTime(kickStart, time);
        osc.frequency.exponentialRampToValueAtTime(kickEnd, time + 0.11);
        env.gain.setValueAtTime(0.0001, time);
        env.gain.linearRampToValueAtTime(baseGain * 1.45, time + 0.003);
        env.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);
        osc.connect(env);
        env.connect(dryBus);
        osc.start(time);
        osc.stop(time + 0.18);
      } else if (hit === 'H' || hit === 'O') {
        if (!noiseBuffer) continue;
        const src = ctx.createBufferSource();
        src.buffer = noiseBuffer;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(hatTone, time);
        const env = ctx.createGain();
        const dur = hit === 'O' ? 0.16 : 0.042;
        const amp = hit === 'O' ? baseGain * 0.42 : baseGain * 0.32;
        env.gain.setValueAtTime(0.0001, time);
        env.gain.linearRampToValueAtTime(amp, time + 0.002);
        env.gain.exponentialRampToValueAtTime(0.0001, time + dur);
        src.connect(hp);
        hp.connect(env);
        env.connect(dryBus);
        src.start(time);
        src.stop(time + dur + 0.015);
      } else if (hit === 'R') {
        // Tip-toe rimshot / woodblock click
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(860, time);
        osc.frequency.exponentialRampToValueAtTime(410, time + 0.026);
        env.gain.setValueAtTime(0.0001, time);
        env.gain.linearRampToValueAtTime(baseGain * 0.62, time + 0.002);
        env.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);
        osc.connect(env);
        env.connect(dryBus);
        osc.start(time);
        osc.stop(time + 0.055);

        if (noiseBuffer) {
          const click = ctx.createBufferSource();
          click.buffer = noiseBuffer;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(2600, time);
          bp.Q.setValueAtTime(2.0, time);
          const clickEnv = ctx.createGain();
          clickEnv.gain.setValueAtTime(0.0001, time);
          clickEnv.gain.linearRampToValueAtTime(baseGain * 0.32, time + 0.0015);
          clickEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.025);
          click.connect(bp);
          bp.connect(clickEnv);
          clickEnv.connect(dryBus);
          click.start(time);
          click.stop(time + 0.035);
        }
      } else if (hit === 'S') {
        // Crisp retro snare (bandpass noise + tight triangle body)
        if (noiseBuffer) {
          const src = ctx.createBufferSource();
          src.buffer = noiseBuffer;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(1850, time);
          bp.Q.setValueAtTime(0.9, time);
          const env = ctx.createGain();
          env.gain.setValueAtTime(0.0001, time);
          env.gain.linearRampToValueAtTime(baseGain * 0.72, time + 0.002);
          env.gain.exponentialRampToValueAtTime(0.0001, time + 0.125);
          src.connect(bp);
          bp.connect(env);
          env.connect(dryBus);
          src.start(time);
          src.stop(time + 0.14);
        }
        const body = ctx.createOscillator();
        const bodyEnv = ctx.createGain();
        body.type = 'triangle';
        body.frequency.setValueAtTime(210, time);
        body.frequency.exponentialRampToValueAtTime(120, time + 0.07);
        bodyEnv.gain.setValueAtTime(0.0001, time);
        bodyEnv.gain.linearRampToValueAtTime(baseGain * 0.6, time + 0.002);
        bodyEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.085);
        body.connect(bodyEnv);
        bodyEnv.connect(dryBus);
        body.start(time);
        body.stop(time + 0.1);
      }
    }
  }

  function connectToBuses(sourceNode, { pan = 0, delaySend = 0 } = {}) {
    if (!ctx || !dryBus) return;
    let out = sourceNode;
    if (pan && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, Number(pan))), ctx.currentTime);
      sourceNode.connect(panner);
      out = panner;
    }
    out.connect(dryBus);
    if (delaySend > 0.05 && delayInput) {
      const sendGain = ctx.createGain();
      sendGain.gain.setValueAtTime(Math.min(1, Number(delaySend)), ctx.currentTime);
      out.connect(sendGain);
      sendGain.connect(delayInput);
    }
  }

  function triggerStemVoice(time, durationSec, ev, stems = {}) {
    if (!ctx || !dryBus) return;
    const noteList = Array.isArray(ev.value) ? ev.value : [ev.value];
    const freqs = noteList.map(noteNameToFreq).filter((f) => Number.isFinite(f) && f > 0);
    if (freqs.length === 0) return;

    const vel = Math.max(0.08, Math.min(1.2, Number(ev.vel ?? 0.8)));
    const pan = Number(ev.pan ?? 0);

    if (ev.voice === 'radarPing') {
      const cfg = stems.lead?.voices?.radarPing || {};
      const overtoneRatio = Number(cfg.overtoneRatio || 2.003);
      const overtoneMix = Number(cfg.overtoneMix ?? 0.24);
      const decaySec = Math.max(0.2, Number(cfg.decaySec || 0.85));
      const peak = 0.2 * vel;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(peak, time + 0.005);
      env.gain.exponentialRampToValueAtTime(0.0001, time + decaySec);
      connectToBuses(env, { pan, delaySend: Number(stems.lead?.delaySend ?? 0.42) });

      for (const freq of freqs) {
        const osc1 = ctx.createOscillator();
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(freq, time);
        osc1.connect(env);
        osc1.start(time);
        osc1.stop(time + decaySec + 0.03);

        if (overtoneMix > 0) {
          const osc2 = ctx.createOscillator();
          const g2 = ctx.createGain();
          osc2.type = 'sine';
          osc2.frequency.setValueAtTime(freq * overtoneRatio, time);
          g2.gain.setValueAtTime(overtoneMix, time);
          osc2.connect(g2);
          g2.connect(env);
          osc2.start(time);
          osc2.stop(time + decaySec + 0.03);
        }
      }
      return;
    }

    if (ev.voice === 'spyBass') {
      const cfg = stems.bass || {};
      const sawMix = Number(cfg.sawMix ?? 0.52);
      const subMix = Number(cfg.subMix ?? 0.8);
      const lpHz = clampFreq(cfg.lowpassHz, 500);
      const gainScale = Number(cfg.gainScale ?? 0.33);
      const peak = gainScale * vel * 0.72;
      const gateSec = Math.max(0.05, durationSec * 0.76);
      const release = 0.055;
      const stopAt = time + gateSec + release + 0.025;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.setValueAtTime(Math.max(0.3, Number(cfg.q ?? 2.5)), time);
      lp.frequency.setValueAtTime(clampFreq(lpHz * 1.45, 720), time);
      lp.frequency.exponentialRampToValueAtTime(lpHz, time + Math.min(0.11, gateSec));

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(peak, time + 0.006);
      env.gain.exponentialRampToValueAtTime(Math.max(0.0008, peak * 0.45), time + gateSec);
      env.gain.exponentialRampToValueAtTime(0.0001, time + gateSec + release);

      lp.connect(env);
      connectToBuses(env, { pan, delaySend: 0 });

      for (const freq of freqs) {
        const saw = ctx.createOscillator();
        const sawG = ctx.createGain();
        saw.type = cfg.wave || 'sawtooth';
        saw.frequency.setValueAtTime(freq, time);
        sawG.gain.setValueAtTime(sawMix, time);
        saw.connect(sawG);
        sawG.connect(lp);
        saw.start(time);
        saw.stop(stopAt);

        const sub = ctx.createOscillator();
        const subG = ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(freq >= 72 ? freq * 0.5 : freq, time);
        subG.gain.setValueAtTime(subMix, time);
        sub.connect(subG);
        subG.connect(lp);
        sub.start(time);
        sub.stop(stopAt);
      }
      return;
    }

    // Default stem voice: icyStaccato (lead motif/arpeggios & harmony chords)
    const isHarmony = ev.kind === 'stemHarmony';
    const cfg = isHarmony
      ? stems.harmony || {}
      : stems.lead?.voices?.icyStaccato || stems.lead || {};
    const polyScale = 1 / Math.sqrt(freqs.length);
    const baseScale = isHarmony ? 0.13 : Number(cfg.gainScale ?? 0.24);
    const peak = Math.max(0.005, baseScale * vel * polyScale);
    const ratio = Math.max(0.2, Math.min(0.95, Number(cfg.staccatoRatio ?? (isHarmony ? 0.58 : 0.68))));
    const gateSec = Math.max(0.035, durationSec * ratio);
    const release = isHarmony ? 0.055 : 0.045;
    const stopAt = time + gateSec + release + 0.025;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(clampFreq(cfg.highpassHz, 260), time);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.setValueAtTime(Math.max(0.4, Number(cfg.q ?? (isHarmony ? 1.4 : 2.6))), time);
    const lpStart = clampFreq(ev.cutoffHz || cfg.lowpassHz || cfg.baseLowpassHz, isHarmony ? 3100 : 4600);
    const lpEnd = clampFreq(lpStart * 0.48, 1200);
    lp.frequency.setValueAtTime(lpStart, time);
    lp.frequency.exponentialRampToValueAtTime(lpEnd, time + gateSec + release);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.005);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0008, peak * 0.28), time + gateSec);
    env.gain.exponentialRampToValueAtTime(0.0001, time + gateSec + release);

    hp.connect(lp);
    lp.connect(env);
    const delaySend = isHarmony
      ? Number(stems.harmony?.delaySend ?? 0.2)
      : Number(stems.lead?.delaySend ?? 0.35);
    connectToBuses(env, { pan, delaySend });

    const wave1 = cfg.wave1 || 'sawtooth';
    const wave2 = cfg.wave2 || 'triangle';
    const octaveMix = Math.max(0, Math.min(1, Number(cfg.octaveMix ?? 0.26)));

    for (const freq of freqs) {
      const o1 = ctx.createOscillator();
      o1.type = wave1;
      o1.frequency.setValueAtTime(freq, time);
      o1.connect(hp);
      o1.start(time);
      o1.stop(stopAt);

      if (octaveMix > 0) {
        const o2 = ctx.createOscillator();
        const g2 = ctx.createGain();
        o2.type = wave2;
        o2.frequency.setValueAtTime(freq * 2, time);
        g2.gain.setValueAtTime(octaveMix, time);
        o2.connect(g2);
        g2.connect(hp);
        o2.start(time);
        o2.stop(stopAt);
      }
    }
  }

  function triggerStemPerc(time, hit, stems = {}) {
    if (!ctx || !dryBus || !hit) return;
    const vel = Math.max(0.08, Math.min(1.2, Number(hit.vel ?? 0.6)));
    const pan = Number(hit.pan ?? 0);
    const delaySend = Number(stems.perc?.delaySend ?? 0.1);
    const kind = String(hit.instrument || '').toLowerCase();

    if (kind === 'kick') {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(132, time);
      osc.frequency.exponentialRampToValueAtTime(42, time + 0.085);
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(0.32 * vel, time + 0.0025);
      env.gain.exponentialRampToValueAtTime(0.0001, time + 0.13);
      osc.connect(env);
      connectToBuses(env, { pan: 0, delaySend: 0 });
      osc.start(time);
      osc.stop(time + 0.15);
    } else if (kind === 'clocktick') {
      const accent = Boolean(hit.accent);
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(accent ? 2150 : 1520, time);
      osc.frequency.exponentialRampToValueAtTime(accent ? 1280 : 920, time + 0.016);
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(0.14 * vel, time + 0.0012);
      env.gain.exponentialRampToValueAtTime(0.0001, time + 0.022);
      osc.connect(env);
      connectToBuses(env, { pan, delaySend });
      osc.start(time);
      osc.stop(time + 0.03);

      if (noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(accent ? 4200 : 3000, time);
        bp.Q.setValueAtTime(5.5, time);
        const nEnv = ctx.createGain();
        nEnv.gain.setValueAtTime(0.0001, time);
        nEnv.gain.linearRampToValueAtTime(0.09 * vel, time + 0.001);
        nEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.018);
        src.connect(bp);
        bp.connect(nEnv);
        connectToBuses(nEnv, { pan, delaySend });
        src.start(time);
        src.stop(time + 0.026);
      }
    } else if (kind === 'rim') {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'triangle';
      const startHz = hit.style === 'clave' ? 1580 : 880;
      const endHz = hit.style === 'clave' ? 1180 : 420;
      osc.frequency.setValueAtTime(startHz, time);
      osc.frequency.exponentialRampToValueAtTime(endHz, time + 0.024);
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(0.16 * vel, time + 0.0015);
      env.gain.exponentialRampToValueAtTime(0.0001, time + 0.042);
      osc.connect(env);
      connectToBuses(env, { pan, delaySend });
      osc.start(time);
      osc.stop(time + 0.055);
    } else if (kind === 'hat') {
      if (!noiseBuffer) return;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(7800, time);
      const env = ctx.createGain();
      const dur = hit.open ? 0.14 : 0.036;
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(0.12 * vel, time + 0.0015);
      env.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      src.connect(hp);
      hp.connect(env);
      connectToBuses(env, { pan, delaySend: delaySend * 0.5 });
      src.start(time);
      src.stop(time + dur + 0.015);
    }
  }

  function resetCursors(startTime) {
    baseTime = startTime;
    cursors = [];
    if (!currentSong) return;
    for (const [trackName, track] of Object.entries(currentSong.tracks)) {
      if (!track.events.length) continue;
      cursors.push({
        trackName,
        events: track.events,
        isDrums: trackName === 'drums',
        isStemPerc: trackName === 'perc',
        idx: 0,
        loopIndex: 0,
      });
    }
  }

  function stopSchedulerLoop() {
    if (schedulerTimer !== null) {
      window.clearInterval(schedulerTimer);
      schedulerTimer = null;
    }
  }

  function scheduleAhead() {
    if (!playing || !ctx || !currentSong || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const secPerBeat = 60 / currentSong.bpm;
    const totalBeats = currentSong.totalBeats;
    const horizon = now + LOOKAHEAD_SEC;

    // If the browser suspended timers while backgrounded, re-anchor cleanly to avoid a burst
    if (now - baseTime > totalBeats * secPerBeat * 2 && cursors.length > 0) {
      const firstCursor = cursors[0];
      const firstEv = firstCursor.events[firstCursor.idx];
      const nextScheduled = baseTime + (firstCursor.loopIndex * totalBeats + firstEv.beat) * secPerBeat;
      if (now - nextScheduled > 0.35) {
        resetCursors(now + 0.04);
      }
    }

    for (const cursor of cursors) {
      const inst = currentSong.instruments[cursor.trackName] || {};
      let safety = 0;
      while (safety < 64) {
        safety += 1;
        const ev = cursor.events[cursor.idx];
        const eventTime = baseTime + (cursor.loopIndex * totalBeats + ev.beat) * secPerBeat;
        if (eventTime > horizon) break;

        if (eventTime >= now - 0.05) {
          const safeTime = Math.max(now + 0.004, eventTime);
          if (currentSong.format === 'bars') {
            if (cursor.isStemPerc) {
              triggerStemPerc(safeTime, ev.value, currentSong.stems);
            } else {
              triggerStemVoice(safeTime, ev.durationBeats * secPerBeat, ev, currentSong.stems);
            }
          } else if (cursor.isDrums) {
            triggerDrumHit(safeTime, ev.value, inst);
          } else {
            triggerSynthNote(safeTime, ev.durationBeats * secPerBeat, ev.value, inst);
          }
        }

        cursor.idx += 1;
        if (cursor.idx >= cursor.events.length) {
          cursor.idx = 0;
          cursor.loopIndex += 1;
        }
      }
    }
  }

  function startSchedulerLoop() {
    stopSchedulerLoop();
    if (!ctx || !currentSong || !playing) return;
    resetCursors(ctx.currentTime + 0.045);
    scheduleAhead();
    schedulerTimer = window.setInterval(scheduleAhead, SCHEDULER_INTERVAL_MS);
  }

  function detachGestureUnlock() {
    if (!gestureListenerAttached || typeof window === 'undefined') return;
    gestureListenerAttached = false;
    window.removeEventListener('pointerdown', handleGestureUnlock, false);
    window.removeEventListener('touchstart', handleGestureUnlock, false);
    window.removeEventListener('keydown', handleGestureUnlock, false);
    window.removeEventListener('click', handleGestureUnlock, false);
  }

  function handleGestureUnlock(ev) {
    if (destroyed || !playing || isMutedState) {
      detachGestureUnlock();
      return;
    }
    if (
      ev?.target?.closest?.(
        '[data-lg-toggle-music], [data-lg-toggle-mute], [data-sp-arcade-music], [data-sp-arcade-sfx], [data-sp-preview-track]'
      )
    ) {
      return;
    }
    unlock();
  }

  function attachGestureUnlock() {
    if (gestureListenerAttached || typeof window === 'undefined') return;
    gestureListenerAttached = true;
    window.addEventListener('pointerdown', handleGestureUnlock, false);
    window.addEventListener('touchstart', handleGestureUnlock, false);
    window.addEventListener('keydown', handleGestureUnlock, false);
    window.addEventListener('click', handleGestureUnlock, false);
  }

  function beginRunningPlayback() {
    if (destroyed || !playing || !ctx || !currentSong) return;
    waitingForGesture = false;
    detachGestureUnlock();
    syncDelayTempo(currentSong.bpm);
    applyMasterVolume(0.06);
    if (schedulerTimer === null) {
      startSchedulerLoop();
    }
    emitState();
  }

  function unlock() {
    if (destroyed || !playing || !currentSong) return Promise.resolve(false);
    const audio = ensureAudioGraph();
    if (!audio) return Promise.resolve(false);

    if (audio.state === 'running') {
      beginRunningPlayback();
      return Promise.resolve(true);
    }

    return audio
      .resume()
      .then(() => {
        if (destroyed || !playing) return false;
        if (audio.state === 'running') {
          beginRunningPlayback();
          return true;
        }
        waitingForGesture = !isMutedState;
        if (waitingForGesture) attachGestureUnlock();
        emitState();
        return false;
      })
      .catch(() => {
        if (destroyed || !playing) return false;
        waitingForGesture = !isMutedState;
        if (waitingForGesture) attachGestureUnlock();
        emitState();
        return false;
      });
  }

  function play(song, { volume: nextVol = null } = {}) {
    if (destroyed) return;
    const compiled = compileSong(song);
    if (!compiled) {
      stop({ fadeMs: 120 });
      return;
    }

    if (fadeStopTimer !== null) {
      window.clearTimeout(fadeStopTimer);
      fadeStopTimer = null;
    }

    if (typeof nextVol === 'number' && Number.isFinite(nextVol)) {
      targetVolume = Math.max(0, Math.min(1, nextVol));
    }

    const sameSong = playing && currentSong && currentSong.id === compiled.id;
    currentSong = compiled;
    playing = true;

    const audio = ensureAudioGraph();
    if (!audio) return;

    syncDelayTempo(compiled.bpm);

    if (isMutedState) {
      waitingForGesture = false;
      detachGestureUnlock();
      applyMasterVolume(0.03);
      if (audio.state === 'running' && (!sameSong || schedulerTimer === null)) {
        startSchedulerLoop();
      }
      emitState();
      return;
    }

    if (sameSong && audio.state === 'running' && schedulerTimer !== null) {
      applyMasterVolume(0.05);
      emitState();
      return;
    }

    if (audio.state === 'running') {
      stopSchedulerLoop();
      beginRunningPlayback();
    } else {
      waitingForGesture = true;
      attachGestureUnlock();
      emitState();
      unlock();
    }
  }

  function stop({ fadeMs = 180 } = {}) {
    if (fadeStopTimer !== null) {
      window.clearTimeout(fadeStopTimer);
      fadeStopTimer = null;
    }
    const wasActive = playing || currentSong !== null || waitingForGesture;
    playing = false;
    waitingForGesture = false;
    detachGestureUnlock();
    stopSchedulerLoop();

    if (ctx && masterGain && fadeMs > 0) {
      const now = ctx.currentTime;
      const fadeSec = Math.max(0.02, fadeMs / 1000);
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(0.0001, now, fadeSec / 3);
      fadeStopTimer = window.setTimeout(() => {
        fadeStopTimer = null;
        if (!playing) {
          currentSong = null;
        }
      }, fadeMs + 40);
    } else {
      currentSong = null;
    }

    if (wasActive) emitState();
  }

  function setMuted(nextMuted) {
    isMutedState = Boolean(nextMuted);
    if (isMutedState) {
      waitingForGesture = false;
      detachGestureUnlock();
      applyMasterVolume(0.03);
      emitState();
      return;
    }

    applyMasterVolume(0.05);
    if (playing && currentSong) {
      unlock();
    } else {
      emitState();
    }
  }

  function setVolume(nextVol) {
    if (typeof nextVol !== 'number' || !Number.isFinite(nextVol)) return;
    targetVolume = Math.max(0, Math.min(1, nextVol));
    applyMasterVolume(0.04);
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    stop({ fadeMs: 0 });
    if (ctx) {
      const closing = ctx;
      ctx = null;
      masterGain = null;
      compressor = null;
      dryBus = null;
      delayInput = null;
      delayNode = null;
      delayFeedback = null;
      delayFilter = null;
      delayWet = null;
      noiseBuffer = null;
      closing.close?.().catch?.(() => {});
    }
  }

  return {
    play,
    stop,
    unlock,
    setMuted,
    setVolume,
    isMuted: () => isMutedState,
    isPlaying: () => playing,
    isWaitingForGesture: () => waitingForGesture,
    getCurrentTrackId: () => currentSong?.id || null,
    destroy,
  };
}
