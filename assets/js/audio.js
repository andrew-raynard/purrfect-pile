// Sound effects and music.
//
// Sound effects come from plinkfx's free CC0 library (assets/js/sounds.js).
// plinkfx renders each sound in the browser from a few numbers, so the game
// ships no audio files. The background tune is an original loop, rendered
// note by note with the same plinkfx synth.

import { context, muted, play, preload, render, unlockAudio, volume } from './vendor/plinkfx-core.js';
import * as fx from './sounds.js';

const SFX = [fx.catMeow, fx.merge, fx.drop, fx.pop, fx.popDown, fx.thud, fx.comboChain, fx.levelUp, fx.gameOver, fx.highscore, fx.toggleOn, fx.toggleOff, fx.clickSoft, fx.success];

let sfxOn = true;
let musicOn = true;
let musicVoice = null;
let musicBuffer = null;
let musicGain = null;
let lastThud = 0;

export function initAudio({ sound, music }) {
  sfxOn = sound;
  musicOn = music;
  unlockAudio();
  volume(0.8);
  // Start music on the first tap or key press (browsers block audio before that).
  const start = () => {
    removeEventListener('pointerdown', start, true);
    removeEventListener('keydown', start, true);
    if (musicOn) startMusic();
  };
  addEventListener('pointerdown', start, true);
  addEventListener('keydown', start, true);
  // Render sounds while the browser is idle so the first play is instant.
  setTimeout(() => preload(SFX, 2), 300);
}

export function setSfx(on) { sfxOn = on; }
export function setMusic(on) {
  musicOn = on;
  if (on) startMusic(); else stopMusic();
}

const sfx = (sound, options) => (sfxOn ? play(sound, options) : undefined);

export const sounds = {
  drop: () => sfx(fx.drop, { volume: 0.55 }),
  land: force => {
    const now = performance.now();
    if (now - lastThud < 70) return;
    lastThud = now;
    sfx(fx.thud, { volume: Math.min(0.45, 0.06 + force * 0.04), rate: 1.4 + Math.random() * 0.3, voices: 3 });
  },
  merge: (level, combo) => {
    sfx(fx.merge, { volume: 0.7, rate: 1.25 - level * 0.06 });
    // Bigger cats have deeper meows.
    sfx(fx.catMeow, { volume: 0.5, rate: 1.45 - level * 0.08, delay: 0.05 });
    if (combo > 1) sfx(fx.comboChain, { volume: 0.5, rate: 1 + (combo - 2) * 0.12, delay: 0.08 });
  },
  discover: () => sfx(fx.success, { volume: 0.5, delay: 0.25 }),
  supernova: () => sfx(fx.levelUp, { volume: 0.9 }),
  danger: () => sfx(fx.popDown, { volume: 0.35, cooldown: 0.4 }),
  spill: () => sfx(fx.catMeow, { volume: 0.8, rate: 0.75 }),
  gameOver: () => sfx(fx.gameOver, { volume: 0.8, delay: 0.4 }),
  highscore: () => sfx(fx.highscore, { volume: 0.8, delay: 0.4 }),
  pause: () => sfx(fx.toggleOff, { volume: 0.5 }),
  resume: () => sfx(fx.toggleOn, { volume: 0.5 }),
  click: () => sfx(fx.clickSoft, { volume: 0.6 }),
};

export { muted };

// ---- Music ---------------------------------------------------------
// "Box Nap": a cosy 8-bar loop in C major, 92 bpm. I - vi - IV - V.

const BPM = 92;
const BEAT = 60 / BPM;
const BARS = 8;

// [bar, beat, midi note, length in beats]
const MELODY = [
  [0, 0, 76, 1], [0, 1, 79, 1], [0, 2, 81, 0.5], [0, 2.5, 79, 0.5], [0, 3, 76, 1],
  [1, 0, 72, 1], [1, 1, 74, 0.5], [1, 1.5, 76, 0.5], [1, 2, 72, 1], [1, 3, 69, 1],
  [2, 0, 69, 0.5], [2, 0.5, 72, 0.5], [2, 1, 77, 1], [2, 2, 76, 0.5], [2, 2.5, 74, 0.5], [2, 3, 72, 1],
  [3, 0, 74, 1], [3, 1, 71, 1], [3, 2, 67, 1.5], [3, 3.5, 74, 0.5],
  [4, 0, 76, 0.5], [4, 0.5, 79, 0.5], [4, 1, 84, 1], [4, 2, 83, 0.5], [4, 2.5, 79, 0.5], [4, 3, 76, 1],
  [5, 0, 81, 1], [5, 1, 79, 0.5], [5, 1.5, 76, 0.5], [5, 2, 72, 1], [5, 3, 76, 1],
  [6, 0, 77, 0.5], [6, 0.5, 76, 0.5], [6, 1, 74, 0.5], [6, 1.5, 72, 0.5], [6, 2, 74, 0.5], [6, 2.5, 76, 0.5], [6, 3, 74, 0.5], [6, 3.5, 71, 0.5],
  [7, 0, 72, 1], [7, 1, 67, 1], [7, 2, 72, 2],
];
const ROOTS = [48, 45, 41, 43, 48, 45, 41, 48];
const CHORDS = [[60, 64, 67], [57, 60, 64], [57, 60, 65], [59, 62, 67], [60, 64, 67], [57, 60, 64], [57, 60, 65], [55, 60, 64]];

const hz = midi => 440 * 2 ** ((midi - 69) / 12);

// A soft mallet for the tune, a round bass, a felt pad and a little shaker.
const mallet = f => ({ layers: [
  { wave: 'triangle', freq: f, a: 0.004, d: 0.55, shape: -3.5, gain: 0.55 },
  { wave: 'sine', freq: f * 2, a: 0.002, d: 0.22, shape: -5, gain: 0.18 },
  { wave: 'sine', freq: f * 4.01, a: 0.001, d: 0.06, shape: -6, gain: 0.06 },
] });
const bass = f => ({ layers: [{ wave: 'sine', freq: f, a: 0.01, h: 0.1, d: 0.45, shape: -2, gain: 0.6 }, { wave: 'triangle', freq: f, a: 0.01, d: 0.2, shape: -4, gain: 0.15 }] });
const pad = f => ({ layers: [{ wave: 'triangle', freq: f, lp: 1200, a: 0.25, h: 1.2, d: 0.9, shape: -2, gain: 0.09 }] });
const shaker = { layers: [{ wave: 'noise', hp: 7000, a: 0.002, d: 0.045, shape: -5, gain: 0.05 }] };

function renderMusic(sampleRate) {
  const length = Math.round(BARS * 4 * BEAT * sampleRate);
  const out = new Float32Array(length);
  const cache = new Map();
  const add = (sound, key, time, gain = 1) => {
    if (!cache.has(key)) cache.set(key, render(sound, { sampleRate }));
    const data = cache.get(key);
    const start = Math.round(time * sampleRate);
    // Wrap the tail round to the start so the loop has no seam.
    for (let i = 0; i < data.length; i++) out[(start + i) % length] += data[i] * gain;
  };
  for (const [bar, beat, note] of MELODY) add(mallet(hz(note)), `m${note}`, (bar * 4 + beat) * BEAT, 0.8);
  ROOTS.forEach((root, bar) => {
    const second = bar === 6 ? 43 : root + 7;
    add(bass(hz(root)), `b${root}`, bar * 4 * BEAT, 0.9);
    add(bass(hz(second)), `b${second}`, (bar * 4 + 2) * BEAT, 0.7);
    for (const note of CHORDS[bar]) add(pad(hz(note)), `p${note}`, bar * 4 * BEAT, 0.8);
    for (let eighth = 1; eighth < 8; eighth += 2) add(shaker, 's', (bar * 4 + eighth / 2) * BEAT, eighth % 4 === 3 ? 1 : 0.6);
  });
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  if (peak > 0.9) for (let i = 0; i < length; i++) out[i] *= 0.9 / peak;
  return out;
}

function startMusic() {
  if (musicVoice) return;
  const audio = context();
  if (audio.state !== 'running') audio.resume();
  if (!musicBuffer) {
    const data = renderMusic(audio.sampleRate);
    musicBuffer = audio.createBuffer(1, data.length, audio.sampleRate);
    musicBuffer.getChannelData(0).set(data);
  }
  const source = audio.createBufferSource();
  source.buffer = musicBuffer;
  source.loop = true;
  musicGain = audio.createGain();
  musicGain.gain.setValueAtTime(0, audio.currentTime);
  musicGain.gain.linearRampToValueAtTime(0.32, audio.currentTime + 1.5);
  source.connect(musicGain).connect(audio.destination);
  source.start();
  musicVoice = source;
}

function stopMusic() {
  if (!musicVoice) return;
  const audio = context();
  const voice = musicVoice;
  musicGain.gain.setTargetAtTime(0, audio.currentTime, 0.15);
  voice.stop(audio.currentTime + 0.8);
  musicVoice = null;
}

// Quieter while paused or after a game over.
export function duckMusic(ducked) {
  if (!musicGain) return;
  const audio = context();
  musicGain.gain.setTargetAtTime(ducked ? 0.1 : 0.32, audio.currentTime, 0.3);
}
