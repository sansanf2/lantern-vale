// Lantern Vale sound: everything is synthesized with WebAudio, so the valley
// carries its own music and weather with no audio files and no network.
// A slow plucked-string loop follows the time of day, birds answer in the
// morning, crickets take over at night, and rain hisses when a shower passes.

let ctx = null;
let master = null;
let muted = false;
let rainGain = null;
let nextNote = 0;
let chordStep = 0;
let birdTimer = 2;

// A gentle folk progression in D: D - Bm - G - A, voiced as soft plucks.
const CHORDS = [
  [146.83, 220.0, 293.66, 369.99],
  [123.47, 185.0, 246.94, 293.66],
  [98.0, 196.0, 246.94, 293.66],
  [110.0, 220.0, 277.18, 329.63],
];
const MELODY = [587.33, 493.88, 440.0, 493.88, 587.33, 739.99, 587.33, 493.88,
  440.0, 369.99, 440.0, 493.88, 587.33, 493.88, 440.0, 369.99];

export function startAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.55;
  master.connect(ctx.destination);
  // Looping filtered noise for rain, gain ridden by the weather system.
  const len = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const rain = ctx.createBufferSource();
  rain.buffer = buffer; rain.loop = true;
  const rainFilter = ctx.createBiquadFilter();
  rainFilter.type = 'lowpass'; rainFilter.frequency.value = 1400;
  rainGain = ctx.createGain(); rainGain.gain.value = 0;
  rain.connect(rainFilter).connect(rainGain).connect(master);
  rain.start();
  nextNote = ctx.currentTime + 0.1;
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.55;
  return muted;
}

function pluck(freq, time, gain, decay) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0, time);
  g.gain.linearRampToValueAtTime(gain, time + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, time + decay);
  osc.connect(g).connect(master);
  osc.start(time); osc.stop(time + decay + 0.05);
}

function chirp(night) {
  const t = ctx.currentTime;
  const base = night ? 4200 + Math.random() * 600 : 2400 + Math.random() * 1400;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(base, t);
  osc.frequency.exponentialRampToValueAtTime(base * (night ? 1.05 : 1.35), t + 0.09);
  osc.frequency.exponentialRampToValueAtTime(base * 0.9, t + 0.18);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(night ? 0.012 : 0.03, t + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  osc.connect(g).connect(master);
  osc.start(t); osc.stop(t + 0.3);
}

// Called every frame with the valley clock (0..1) and rain strength (0..1).
export function updateAudio(dayT, rain) {
  if (!ctx) return;
  if (rainGain) rainGain.gain.value += ((rain * 0.05) - rainGain.gain.value) * 0.02;
  const night = dayT < 0.22 || dayT > 0.82;
  birdTimer -= 1 / 60;
  if (birdTimer <= 0) {
    chirp(night);
    birdTimer = night ? 0.4 + Math.random() * 1.4 : 1.5 + Math.random() * 4;
  }
  // Eighth-note plucks; the melody thins out after dark.
  while (nextNote < ctx.currentTime + 0.25) {
    const step = chordStep;
    const chord = CHORDS[Math.floor(step / 8) % CHORDS.length];
    if (step % 8 === 0) pluck(chord[0] / 2, nextNote, 0.10, 2.4);
    if (step % 2 === 0) pluck(chord[1 + (step / 2) % 3], nextNote, 0.045, 1.1);
    if (!night || step % 4 === 0) {
      pluck(MELODY[step % MELODY.length], nextNote, night ? 0.028 : 0.05, 0.9);
    }
    nextNote += 0.31;
    chordStep++;
  }
}

function blip(freqA, freqB, dur, gain, type = 'sine') {
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqA, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqB), t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(master);
  osc.start(t); osc.stop(t + dur + 0.05);
}

export const sfx = {
  pickup() { blip(880, 1560, 0.18, 0.09); },
  beacon() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => setTimeout(() => blip(f, f, 0.5, 0.09, 'triangle'), i * 110)); },
  quest() { [392, 523.25, 659.25].forEach((f, i) => setTimeout(() => blip(f, f, 0.4, 0.08, 'triangle'), i * 130)); },
  swing() { blip(900, 220, 0.12, 0.05, 'sawtooth'); },
  hit() { blip(220, 90, 0.16, 0.10, 'square'); },
  hurt() { blip(330, 140, 0.25, 0.11, 'square'); },
  talk() { blip(520, 640, 0.09, 0.05, 'triangle'); },
  mount() { blip(392, 587.33, 0.2, 0.07, 'triangle'); },
  splash() { blip(300, 120, 0.2, 0.05); },
  step(grass) { blip(grass ? 140 : 190, 80, 0.05, 0.018, 'triangle'); },
  gallop() { blip(120, 70, 0.07, 0.035, 'triangle'); },
};
