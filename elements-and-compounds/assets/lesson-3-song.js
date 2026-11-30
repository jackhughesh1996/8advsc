const VERSES = [
  [
    ["He", "li", "um ", "and ", "Hy", "dro", "gen,"],
    ["Big ", "Bang ", "made ", "them ", "both ", "back ", "then."],
    ["Pro", "tons ", "on ", "cool ", "Earth ", "re", "pel;"],
    ["Stars ", "heat ", "up ", "and ", "fuse ", "them ", "well."],
    ["Stars ", "fuse ", "shells ", "deep ", "in ", "their ", "core,"],
    ["Reach", "ing ", "I", "ron, ", "fuse ", "no ", "more!"]
  ],
  [
    ["Su", "per", "no", "vae, ", "mer", "gers ", "flare,"],
    ["Neu", "tron ", "floods ", "build ", "gold ", "so ", "rare!"],
    ["Li", "thi", "um, ", "Be", "ryl", "li", "um,"],
    ["Bo", "ron ", "burn ", "to ", "He", "li", "um!"],
    ["Al", "pha ", "lad", "der ", "jumps ", "by ", "two:"],
    ["Ev", "en ", "pro", "tons ", "spike ", "right ", "through!"]
  ],
  [
    ["Neu", "trons ", "space ", "the ", "pro", "tons ", "wide;"],
    ["Strong ", "force ", "glues ", "them ", "safe ", "in", "side."],
    ["Strong ", "force ", "reach ", "is ", "ver", "y ", "small;"],
    ["Pro", "tons ", "push ", "a", "cross ", "it ", "all!"],
    ["Num", "ber ", "eight", "y-", "two ", "is ", "Lead;"],
    ["Past ", "it, ", "all ", "de", "cay ", "in", "stead!"]
  ],
  [
    ["Light ", "gas ", "fled ", "weak ", "grav", "i", "ty,"],
    ["H ", "and ", "He", "li", "um ", "broke ", "free!"],
    ["Ox", "y", "gen ", "and ", "Sil", "i", "con"],
    ["Made ", "rock ", "crust ", "we ", "live ", "up", "on!"],
    ["Mol", "ten ", "Earth, ", "long ", "years ", "be", "fore,"],
    ["Sent ", "dense ", "I", "ron ", "to ", "the ", "core!"]
  ]
];

const FREQ = { C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00 };
const MELODY = [
  [["C4",1],["C4",1],["G4",1],["G4",1],["A4",1],["A4",1],["G4",2]],
  [["F4",1],["F4",1],["E4",1],["E4",1],["D4",1],["D4",1],["C4",2]],
  [["G4",1],["G4",1],["F4",1],["F4",1],["E4",1],["E4",1],["D4",2]],
  [["G4",1],["G4",1],["F4",1],["F4",1],["E4",1],["E4",1],["D4",2]],
  [["C4",1],["C4",1],["G4",1],["G4",1],["A4",1],["A4",1],["G4",2]],
  [["F4",1],["F4",1],["E4",1],["E4",1],["D4",1],["D4",1],["C4",2]]
];

const BEAT = 0.5;
const timeline = [];
let totalDuration = 0;
VERSES.forEach((_, v) => {
  MELODY.forEach((line, l) => {
    line.forEach(([note, beats], s) => {
      const duration = beats * BEAT;
      timeline.push({ time: totalDuration, duration, freq: FREQ[note], verse: v, line: l, syl: s });
      totalDuration += duration;
    });
  });
  if (v < VERSES.length - 1) {
    const gap = 2 * BEAT;
    timeline.push({ time: totalDuration, duration: gap, freq: 0, verse: v + 1, line: 0, syl: -1 });
    totalDuration += gap;
  }
});

const dialog = document.querySelector('#l3-song');
const launch = document.querySelector('[data-open-l3-song]');
const lyrics = dialog.querySelector('#l3-song-lyrics');
const verseLabel = dialog.querySelector('#l3-song-verse');
const playButton = dialog.querySelector('#l3-song-play');
const restartButton = dialog.querySelector('#l3-song-restart');
const status = dialog.querySelector('#l3-song-status');
const singAlong = status.textContent;

let audioContext;
let renderedMelody;
let playback;
let frame;
let startedAt = 0;
let position = 0;
let request = 0;
let activeVerse = -1;
let activeCue;

async function renderMelody() {
  const sampleRate = 22050;
  const offline = new OfflineAudioContext(1, totalDuration * sampleRate, sampleRate);
  for (const { time, duration, freq } of timeline) {
    if (!freq) continue;

    const fundamental = offline.createOscillator();
    const overtone = offline.createOscillator();
    const overtoneGain = offline.createGain();
    const envelope = offline.createGain();
    const end = time + duration * 0.92;

    fundamental.type = 'triangle';
    fundamental.frequency.value = freq;
    overtone.frequency.value = freq * 2;
    overtoneGain.gain.value = 0.16;
    envelope.gain.setValueAtTime(0.0001, time);
    envelope.gain.linearRampToValueAtTime(0.32, time + 0.02);
    envelope.gain.exponentialRampToValueAtTime(0.14, end - 0.05);
    envelope.gain.exponentialRampToValueAtTime(0.0001, end);

    fundamental.connect(envelope);
    overtone.connect(overtoneGain).connect(envelope);
    envelope.connect(offline.destination);
    fundamental.start(time);
    overtone.start(time);
    fundamental.stop(end + 0.02);
    overtone.stop(end + 0.02);
  }
  return offline.startRendering();
}

function showLyrics(at) {
  const cue = at < 0 || at >= totalDuration ? null : timeline.findLast((entry) => entry.time <= at);
  const verse = cue?.verse ?? (at < 0 ? 0 : activeVerse);
  if (cue === activeCue && verse === activeVerse) return;
  activeCue = cue;

  if (activeVerse !== verse) {
    activeVerse = verse;
    verseLabel.textContent = `Verse ${activeVerse + 1} of ${VERSES.length}`;
    lyrics.replaceChildren(...VERSES[activeVerse].map((syllables) => {
      const line = document.createElement('li');
      for (const syllable of syllables) {
        const span = document.createElement('span');
        span.textContent = syllable.trimEnd();
        line.append(span, syllable.slice(span.textContent.length));
      }
      return line;
    }));
  }

  for (const [index, line] of [...lyrics.children].entries()) {
    const currentLine = Boolean(cue?.freq) && index === cue.line;
    line.classList.toggle('is-current', currentLine);
    for (const [syllable, span] of [...line.children].entries()) {
      span.classList.toggle('is-singing', currentLine && syllable === cue.syl);
    }
  }
}

function stopAudio() {
  request += 1;
  cancelAnimationFrame(frame);
  if (playback) {
    playback.onended = null;
    playback.stop();
    playback.disconnect();
    playback = null;
  }
  playButton.textContent = 'Play';
}

function updateLyrics() {
  position = Math.max(0, audioContext.currentTime - startedAt);
  showLyrics(position);
  frame = requestAnimationFrame(updateLyrics);
}

async function startAudio() {
  const pending = ++request;
  if (position >= totalDuration) position = 0;
  playButton.textContent = 'Loading…';
  status.textContent = singAlong;

  try {
    audioContext ??= new AudioContext();
    renderedMelody ??= renderMelody();
    const [, buffer] = await Promise.all([audioContext.resume(), renderedMelody]);
    if (pending !== request || !dialog.open) return;

    playback = audioContext.createBufferSource();
    playback.buffer = buffer;
    playback.connect(audioContext.destination);
    const start = audioContext.currentTime + 0.03;
    startedAt = start - position;
    playback.onended = () => {
      stopAudio();
      position = totalDuration;
      showLyrics(position);
      playButton.textContent = 'Play Again';
    };
    playback.start(start, position);

    playButton.textContent = 'Pause';
    updateLyrics();
  } catch {
    renderedMelody = null;
    if (pending !== request || !dialog.open) return;
    stopAudio();
    status.textContent = 'The melody could not play in this browser.';
  }
}

launch.addEventListener('click', () => {
  showLyrics(-1);
  dialog.showModal();
});

playButton.addEventListener('click', () => {
  if (playback) {
    position = Math.max(0, audioContext.currentTime - startedAt);
    stopAudio();
    playButton.textContent = 'Resume';
  } else {
    startAudio();
  }
});

restartButton.addEventListener('click', () => {
  stopAudio();
  position = 0;
  showLyrics(-1);
  startAudio();
});

dialog.addEventListener('close', () => {
  stopAudio();
  position = 0;
  activeCue = undefined;
  status.textContent = singAlong;
  launch.focus({ preventScroll: true });
});

// Keep deck shortcuts from changing the summary or revealing the exit answer.
dialog.addEventListener('keydown', (event) => event.stopPropagation());
