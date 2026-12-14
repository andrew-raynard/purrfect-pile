'use strict';

/* ------------------------------------------------------------------ *
 * Purrfect Pile
 * Drop cats, merge matching pairs into bigger cats, keep the pile low.
 *
 * The board is simulated in a fixed 400 x 494 "world" and scaled to fit
 * the screen, so the game plays the same on every device. Physics runs
 * on a fixed 60 Hz step, independent of the display's refresh rate.
 * ------------------------------------------------------------------ */

// ---- Tuning --------------------------------------------------------

const WORLD_W = 400;
const WORLD_H = 494;
const DROP_Y = 46;            // where the waiting cat hangs
const DANGER_Y = 98;          // the line the pile must stay below
const STEP_MS = 1000 / 60;    // physics step
const GRAVITY = 0.24;
const SOLVER_PASSES = 4;
const DROP_COOLDOWN_MS = 480;
const COMBO_WINDOW_MS = 1700;
const MAX_COMBO = 5;
const DANGER_GRACE_MS = 2600; // how long the pile may poke over the line
const SPAWN_WEIGHTS = [0.42, 0.33, 0.25];
const SUPERNOVA_POINTS = 1000;

const OUTLINE = '#5b3146';
const BLUSH = 'rgba(255, 128, 160, 0.45)';

const CATS = [
  { name: 'Kitten',     r: 17, points: 0,   fur: '#f6c27a', eye: '#3b2630' },
  { name: 'Tabby',      r: 23, points: 10,  fur: '#e8975a', eye: '#3b2630' },
  { name: 'Calico',     r: 29, points: 30,  fur: '#fff4e4', eye: '#3b2630' },
  { name: 'Tuxedo',     r: 36, points: 60,  fur: '#423b4d', eye: '#d6ea6e' },
  { name: 'Ragdoll',    r: 45, points: 100, fur: '#f6ecdf', eye: '#5aa8e6' },
  { name: 'Maine Coon', r: 55, points: 150, fur: '#b4734e', eye: '#3b2630' },
  { name: 'Chonky',     r: 66, points: 210, fur: '#e0a8c6', eye: '#3b2630' },
  { name: 'Cloud Cat',  r: 79, points: 280, fur: '#d9f0ff', eye: '#35507a' },
  { name: 'Cosmic Cat', r: 94, points: 360, fur: '#5b4fa8', eye: '#ffe37b' },
];
const MAX_LEVEL = CATS.length - 1;

const STORAGE = { best: 'purrfect-best', seen: 'purrfect-seen', sound: 'purrfect-sound' };

// ---- DOM -----------------------------------------------------------

const $ = selector => document.querySelector(selector);
const canvas = $('#game');
const ctx = canvas.getContext('2d');
const ui = {
  score: $('#score'),
  best: $('#best'),
  next: $('#nextPreview'),
  ready: $('#ready'),
  paused: $('#paused'),
  gameOver: $('#gameOver'),
  finalScore: $('#finalScore'),
  newBest: $('#newBest'),
  bestCat: $('#bestCat'),
  bestCatName: $('#bestCatName'),
  toast: $('#toast'),
  pauseButton: $('#pauseButton'),
  soundButton: $('#soundButton'),
  comboPips: [...document.querySelectorAll('#comboPips i')],
  comboText: $('#comboText'),
  collectionList: $('#collectionList'),
  collectionCount: $('#collectionCount'),
  collectionName: $('#collectionName'),
};

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// ---- Storage (private browsing can throw) --------------------------

function load(key, fallback) {
  try { const value = localStorage.getItem(key); return value === null ? fallback : JSON.parse(value); }
  catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage is optional */ }
}

// ---- State ---------------------------------------------------------

const state = {
  bodies: [],
  particles: [],
  labels: [],
  score: 0,
  best: Number(load(STORAGE.best, 0)) || 0,
  seen: Math.min(MAX_LEVEL, Number(load(STORAGE.seen, 0)) || 0),
  runBest: 0,
  next: 0,
  aimX: WORLD_W / 2,
  started: false,
  paused: false,
  over: false,
  simTime: 0,
  lastDrop: -Infinity,
  combo: 0,
  lastMerge: -Infinity,
  dangerMs: 0,
  shake: 0,
  sound: load(STORAGE.sound, true) !== false,
  nextId: 1,
};

// ---- Canvas sizing -------------------------------------------------

let scale = 1;
let backdrop = null;

function resize() {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  scale = rect.width / WORLD_W;
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.width * (WORLD_H / WORLD_W) * dpr);
  backdrop = paintBackdrop(canvas.width, canvas.height, dpr * scale);
}

function paintBackdrop(width, height, pixelScale) {
  const layer = document.createElement('canvas');
  layer.width = width; layer.height = height;
  const g = layer.getContext('2d');
  g.scale(pixelScale, pixelScale);

  // Window sky above the line.
  const sky = g.createLinearGradient(0, 0, 0, DANGER_Y);
  sky.addColorStop(0, '#bfe6ff');
  sky.addColorStop(1, '#e3f4ff');
  g.fillStyle = sky;
  g.fillRect(0, 0, WORLD_W, DANGER_Y);
  g.fillStyle = 'rgba(255,255,255,.8)';
  for (const [x, y, r] of [[52, 30, 9], [66, 26, 12], [80, 31, 8], [318, 54, 7], [330, 50, 10], [343, 55, 7]]) {
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }

  // Cosy room below: warm wall with soft stripes.
  g.fillStyle = '#fdecc4';
  g.fillRect(0, DANGER_Y, WORLD_W, WORLD_H - DANGER_Y);
  g.fillStyle = 'rgba(244, 170, 150, .13)';
  for (let x = 12; x < WORLD_W; x += 40) g.fillRect(x, DANGER_Y, 16, WORLD_H - DANGER_Y);

  // Little paw prints on the wall.
  g.fillStyle = 'rgba(214, 128, 120, .12)';
  for (const [x, y, a] of [[70, 200, -0.3], [96, 176, -0.2], [300, 300, 0.4], [326, 284, 0.3], [180, 400, 0.1]]) paw(g, x, y, 7, a);

  // Floor cushion.
  g.fillStyle = '#f4b7c9';
  g.fillRect(0, WORLD_H - 8, WORLD_W, 8);
  return layer;
}

function paw(g, x, y, s, angle) {
  g.save(); g.translate(x, y); g.rotate(angle);
  g.beginPath(); g.ellipse(0, s * 0.5, s, s * 0.8, 0, 0, Math.PI * 2); g.fill();
  for (const [tx, ty] of [[-1.1, -0.7], [-0.4, -1.3], [0.4, -1.3], [1.1, -0.7]]) {
    g.beginPath(); g.arc(tx * s, ty * s, s * 0.38, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}

// ---- Cat drawing ---------------------------------------------------
// Everything is drawn in units of the cat's radius, so the same art
// works for the board, the previews and the collection.

const TAU = Math.PI * 2;

function drawCat(g, level, x, y, r, opts = {}) {
  const cat = CATS[level];
  const { angle = 0, squash = 0, face = 'normal', alpha = 1, silhouette = false } = opts;
  g.save();
  g.globalAlpha = alpha;
  g.translate(x, y);
  g.rotate(angle);
  g.scale(r * (1 + squash), r * (1 - squash * 0.7));
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const line = Math.max(0.065, 1.6 / r);

  const fur = silhouette ? '#f1cfdc' : cat.fur;
  const stroke = silhouette ? '#d9a3b9' : OUTLINE;

  // Ears sit behind the head so the outline never crosses the face.
  for (const side of [-1, 1]) {
    g.beginPath();
    g.moveTo(side * 0.88, -0.28);
    g.lineTo(side * 0.8, -1.06);
    g.lineTo(side * 0.24, -0.86);
    g.closePath();
    g.fillStyle = earColour(level, side, fur, silhouette);
    g.fill();
    g.lineWidth = line; g.strokeStyle = stroke; g.stroke();
    if (silhouette) continue;
    g.beginPath();
    g.moveTo(side * 0.74, -0.46);
    g.lineTo(side * 0.72, -0.9);
    g.lineTo(side * 0.38, -0.8);
    g.closePath();
    g.fillStyle = level === 8 ? '#7fe0d8' : '#f7a9bd';
    g.fill();
    if (level === 5) { // Maine Coon ear tufts
      g.strokeStyle = '#7d4a33'; g.lineWidth = line * 0.8;
      g.beginPath();
      g.moveTo(side * 0.8, -1.04); g.lineTo(side * 0.86, -1.22);
      g.moveTo(side * 0.78, -1.04); g.lineTo(side * 0.7, -1.2);
      g.stroke();
    }
  }

  // Fluffy outline for the cloud cat, round head for everyone else.
  g.beginPath();
  if (level === 7 && !silhouette) {
    const puffs = 14;
    for (let i = 0; i < puffs; i++) {
      const a = (i / puffs) * TAU;
      g.moveTo(Math.cos(a) * 0.86 + 0.16, Math.sin(a) * 0.86);
      g.arc(Math.cos(a) * 0.86, Math.sin(a) * 0.86, 0.16, 0, TAU);
    }
    g.lineWidth = line; g.strokeStyle = stroke; g.stroke();
    g.fillStyle = fur; g.fill();
    g.beginPath(); g.arc(0, 0, 0.9, 0, TAU); g.fill();
  } else {
    g.arc(0, 0, 0.96, 0, TAU);
    g.fillStyle = fur; g.fill();
    if (level === 8 && !silhouette) {
      const glow = g.createRadialGradient(-0.3, -0.4, 0.1, 0, 0, 1);
      glow.addColorStop(0, '#8f7ddc'); glow.addColorStop(1, '#4a3d93');
      g.fillStyle = glow; g.fill();
    }
    g.lineWidth = line; g.strokeStyle = stroke; g.stroke();
  }

  if (silhouette) {
    g.fillStyle = '#d9a3b9';
    g.font = '800 0.9px "Baloo 2", system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('?', 0, 0.08);
    g.restore();
    return;
  }

  // Markings, clipped to the head.
  g.save();
  g.beginPath(); g.arc(0, 0, 0.94, 0, TAU); g.clip();
  drawMarkings(g, level, line);
  g.restore();

  drawFace(g, level, face, line);
  g.restore();
}

function earColour(level, side, fur, silhouette) {
  if (silhouette) return fur;
  if (level === 2) return side < 0 ? '#f0a050' : '#4a3f48';
  if (level === 4) return '#8c7468';
  return fur;
}

function blob(g, x, y, rx, ry, colour, rotation = 0) {
  g.fillStyle = colour;
  g.beginPath(); g.ellipse(x, y, rx, ry, rotation, 0, TAU); g.fill();
}

function drawMarkings(g, level, line) {
  switch (level) {
    case 0: // Kitten: pale muzzle
      blob(g, 0, 0.3, 0.42, 0.28, '#fde3b8');
      break;
    case 1: // Tabby: forehead and cheek stripes
      blob(g, 0, 0.3, 0.4, 0.27, '#f8cf9f');
      g.strokeStyle = '#b8612f'; g.lineWidth = line * 1.5;
      g.beginPath();
      for (const x of [-0.22, 0, 0.22]) { g.moveTo(x, -0.92); g.lineTo(x * 0.8, -0.58); }
      for (const s of [-1, 1]) { g.moveTo(s * 0.98, -0.02); g.lineTo(s * 0.68, 0.02); g.moveTo(s * 0.98, 0.2); g.lineTo(s * 0.7, 0.2); }
      g.stroke();
      break;
    case 2: // Calico: orange and black patches
      blob(g, -0.6, -0.55, 0.55, 0.45, '#f0a050', 0.4);
      blob(g, 0.62, -0.42, 0.4, 0.36, '#4a3f48', -0.3);
      blob(g, 0.52, 0.78, 0.32, 0.2, '#f0a050', 0.3);
      break;
    case 3: // Tuxedo: white muzzle, blaze and bib
      g.fillStyle = '#fbf3ea';
      g.beginPath(); g.moveTo(-0.12, -0.3); g.lineTo(0.12, -0.3); g.lineTo(0.3, 0.2); g.lineTo(-0.3, 0.2); g.closePath(); g.fill();
      blob(g, 0, 0.42, 0.56, 0.38, '#fbf3ea');
      blob(g, 0, 0.98, 0.5, 0.32, '#fbf3ea');
      break;
    case 4: { // Ragdoll: soft colour-point mask
      const mask = g.createRadialGradient(0, 0.05, 0.05, 0, 0.05, 0.75);
      mask.addColorStop(0, 'rgba(140,116,104,.75)');
      mask.addColorStop(0.55, 'rgba(140,116,104,.35)');
      mask.addColorStop(1, 'rgba(140,116,104,0)');
      g.fillStyle = mask; g.fillRect(-1, -1, 2, 2);
      blob(g, 0, 0.36, 0.3, 0.2, '#fbf5ee');
      break;
    }
    case 5: // Maine Coon: tabby "M" and a fluffy ruff
      blob(g, 0, 0.36, 0.46, 0.3, '#e6b691');
      g.strokeStyle = '#7d4a33'; g.lineWidth = line * 1.4;
      g.beginPath(); g.moveTo(-0.3, -0.52); g.lineTo(-0.16, -0.78); g.lineTo(0, -0.58); g.lineTo(0.16, -0.78); g.lineTo(0.3, -0.52); g.stroke();
      g.fillStyle = '#f0d0b4';
      g.beginPath(); g.moveTo(-0.96, 0.4);
      for (let i = 0; i <= 8; i++) { const x = -0.96 + i * 0.24; g.lineTo(x, i % 2 ? 0.62 : 0.86); }
      g.lineTo(1, 1); g.lineTo(-1, 1); g.closePath(); g.fill();
      break;
    case 6: // Chonky: big belly-cheeks
      blob(g, 0, 0.46, 0.62, 0.4, '#f4cfe1');
      break;
    case 7: // Cloud cat: soft highlights
      blob(g, -0.36, -0.5, 0.26, 0.14, 'rgba(255,255,255,.9)', -0.3);
      blob(g, 0.42, -0.58, 0.16, 0.09, 'rgba(255,255,255,.9)', 0.3);
      blob(g, 0, 0.34, 0.44, 0.27, '#f2faff');
      break;
    case 8: { // Cosmic cat: stars
      g.fillStyle = '#fff6c9';
      for (const [x, y, s] of [[-0.6, -0.5, 0.05], [0.55, -0.62, 0.04], [0.7, 0.3, 0.05], [-0.72, 0.36, 0.035], [0.12, -0.78, 0.03], [-0.3, 0.72, 0.04], [0.42, 0.7, 0.03]]) {
        g.beginPath(); g.arc(x, y, s, 0, TAU); g.fill();
      }
      sparkle(g, -0.42, -0.72, 0.12, '#ffe37b');
      sparkle(g, 0.66, -0.2, 0.09, '#ffffff');
      blob(g, 0, 0.36, 0.38, 0.24, 'rgba(255,255,255,.14)');
      break;
    }
  }
}

function sparkle(g, x, y, s, colour) {
  g.fillStyle = colour;
  g.beginPath();
  g.moveTo(x, y - s); g.quadraticCurveTo(x, y, x + s, y); g.quadraticCurveTo(x, y, x, y + s);
  g.quadraticCurveTo(x, y, x - s, y); g.quadraticCurveTo(x, y, x, y - s);
  g.fill();
}

function drawFace(g, level, face, line) {
  const cat = CATS[level];
  const dark = level === 3 || level === 8;
  const featureInk = dark ? '#fbf3ea' : '#4a2a3a';
  const eyeY = level === 6 ? 0.02 : -0.06;
  const eyeX = 0.34;

  // Blush
  blob(g, -0.56, 0.2, 0.16, 0.09, BLUSH);
  blob(g, 0.56, 0.2, 0.16, 0.09, BLUSH);

  // Eyes
  g.lineWidth = line * 1.3;
  g.strokeStyle = featureInk;
  if (face === 'happy') {
    g.beginPath();
    for (const s of [-1, 1]) { g.moveTo(s * eyeX - 0.12, eyeY + 0.04); g.quadraticCurveTo(s * eyeX, eyeY - 0.14, s * eyeX + 0.12, eyeY + 0.04); }
    g.stroke();
  } else if (face === 'squish') {
    g.beginPath();
    g.moveTo(-eyeX - 0.1, eyeY - 0.08); g.lineTo(-eyeX + 0.08, eyeY); g.lineTo(-eyeX - 0.1, eyeY + 0.08);
    g.moveTo(eyeX + 0.1, eyeY - 0.08); g.lineTo(eyeX - 0.08, eyeY); g.lineTo(eyeX + 0.1, eyeY + 0.08);
    g.stroke();
  } else if (face === 'blink' || (face === 'normal' && level === 6)) {
    // Chonky is permanently content.
    g.beginPath();
    for (const s of [-1, 1]) { g.moveTo(s * eyeX - 0.11, eyeY); g.quadraticCurveTo(s * eyeX, eyeY + 0.08, s * eyeX + 0.11, eyeY); }
    g.stroke();
  } else {
    const size = face === 'worried' ? 0.15 : 0.12;
    for (const s of [-1, 1]) {
      blob(g, s * eyeX, eyeY, size, size * 1.12, cat.eye);
      if (cat.eye !== '#3b2630') blob(g, s * eyeX, eyeY, size * 0.38, size * 0.95, '#2a1d26');
      blob(g, s * eyeX + size * 0.35, eyeY - size * 0.4, size * 0.32, size * 0.32, '#ffffff');
    }
  }

  // Nose
  g.fillStyle = dark ? '#f7a9bd' : '#e07393';
  g.beginPath(); g.moveTo(-0.07, 0.11); g.lineTo(0.07, 0.11); g.lineTo(0, 0.18); g.closePath(); g.fill();

  // Mouth
  g.strokeStyle = level === 3 ? '#4a2a3a' : featureInk;
  g.lineWidth = line * 1.05;
  g.beginPath();
  if (face === 'worried') {
    g.ellipse(0, 0.3, 0.06, 0.07, 0, 0, TAU);
  } else {
    g.moveTo(0, 0.18); g.quadraticCurveTo(-0.08, 0.3, -0.18, 0.22);
    g.moveTo(0, 0.18); g.quadraticCurveTo(0.08, 0.3, 0.18, 0.22);
  }
  g.stroke();
  if (level === 6) { // double chin
    g.beginPath(); g.moveTo(-0.22, 0.52); g.quadraticCurveTo(0, 0.62, 0.22, 0.52); g.stroke();
  }

  // Whiskers
  g.strokeStyle = dark ? 'rgba(255,255,255,.75)' : 'rgba(74,42,58,.55)';
  g.lineWidth = line * 0.7;
  g.beginPath();
  for (const s of [-1, 1]) {
    g.moveTo(s * 0.5, 0.14); g.lineTo(s * 1.02, 0.06);
    g.moveTo(s * 0.5, 0.22); g.lineTo(s * 1.0, 0.26);
  }
  g.stroke();
}

// ---- Bodies --------------------------------------------------------

function makeCat(level, x, y, vx = 0, vy = 0) {
  return {
    id: state.nextId++,
    level, x, y, vx, vy,
    r: CATS[level].r,
    angle: 0,
    squash: 0,
    born: state.simTime,
    happyUntil: 0,
    squishUntil: 0,
    nextBlink: performance.now() + 1500 + Math.random() * 4000,
  };
}

function randomSpawnLevel() {
  let roll = Math.random();
  for (let i = 0; i < SPAWN_WEIGHTS.length; i++) {
    roll -= SPAWN_WEIGHTS[i];
    if (roll <= 0) return i;
  }
  return 0;
}

// ---- Physics -------------------------------------------------------

function step() {
  state.simTime += STEP_MS;
  const bodies = state.bodies;

  for (const b of bodies) {
    b.vy += GRAVITY;
    b.vx *= 0.995; b.vy *= 0.998;
    b.x += b.vx; b.y += b.vy;
    // Cats lean into their motion and settle back upright.
    const lean = Math.max(-0.45, Math.min(0.45, b.vx * 0.09));
    b.angle += (lean - b.angle) * 0.12;
    b.squash *= 0.84;
    if (b.x - b.r < 0) { b.x = b.r; if (b.vx < -1) bump(b, Math.abs(b.vx)); b.vx = -b.vx * 0.35; }
    if (b.x + b.r > WORLD_W) { b.x = WORLD_W - b.r; if (b.vx > 1) bump(b, b.vx); b.vx = -b.vx * 0.35; }
    if (b.y + b.r > WORLD_H) {
      b.y = WORLD_H - b.r;
      if (b.vy > 1.4) bump(b, b.vy);
      b.vy = -b.vy * 0.25;
      b.vx *= 0.9;
    }
  }

  const merges = [];
  const merging = new Set();
  for (let pass = 0; pass < SOLVER_PASSES; pass++) {
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      if (merging.has(a)) continue;
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j];
        if (merging.has(b)) continue;
        let dx = b.x - a.x, dy = b.y - a.y;
        const min = a.r + b.r;
        if (dx * dx + dy * dy >= min * min) continue;
        const dist = Math.hypot(dx, dy) || 0.01;
        if (a.level === b.level && state.simTime - Math.max(a.born, b.born) > 60) {
          merges.push([a, b]); merging.add(a); merging.add(b);
          break;
        }
        dx /= dist; dy /= dist;
        const ma = a.r * a.r, mb = b.r * b.r, total = ma + mb;
        const overlap = (min - dist) * 0.8;
        a.x -= dx * overlap * (mb / total); a.y -= dy * overlap * (mb / total);
        b.x += dx * overlap * (ma / total); b.y += dy * overlap * (ma / total);
        if (pass > 0) continue;
        const rel = (b.vx - a.vx) * dx + (b.vy - a.vy) * dy;
        if (rel >= 0) continue;
        const j0 = -(1.15 * rel) / (1 / ma + 1 / mb);
        a.vx -= (j0 * dx) / ma; a.vy -= (j0 * dy) / ma;
        b.vx += (j0 * dx) / mb; b.vy += (j0 * dy) / mb;
        // A little friction so the pile doesn't slide around like marbles.
        const tx = -dy, ty = dx;
        const vt = (b.vx - a.vx) * tx + (b.vy - a.vy) * ty;
        const jt = Math.max(-j0 * 0.15, Math.min(j0 * 0.15, -vt / (1 / ma + 1 / mb)));
        a.vx -= (jt * tx) / ma; a.vy -= (jt * ty) / ma;
        b.vx += (jt * tx) / mb; b.vy += (jt * ty) / mb;
        if (-rel > 2.2) { bump(a, -rel); bump(b, -rel); }
      }
    }
  }

  for (const [a, b] of merges) merge(a, b);
  checkDanger();
}

function bump(b, speed) {
  b.squash = Math.max(b.squash, Math.min(0.16, speed * 0.03));
  if (speed > 3) b.squishUntil = state.simTime + 220;
  sfx.bounce(speed);
}

function merge(a, b) {
  state.bodies = state.bodies.filter(item => item !== a && item !== b);
  const level = a.level;
  const ma = a.r * a.r, mb = b.r * b.r;
  const x = (a.x * ma + b.x * mb) / (ma + mb);
  const y = (a.y * ma + b.y * mb) / (ma + mb);

  const now = state.simTime;
  state.combo = now - state.lastMerge < COMBO_WINDOW_MS ? Math.min(MAX_COMBO, state.combo + 1) : 1;
  state.lastMerge = now;

  if (level === MAX_LEVEL) {
    supernova(x, y);
    return;
  }

  const next = level + 1;
  const cat = makeCat(next, x, y, (a.vx + b.vx) * 0.25, Math.min(0, (a.vy + b.vy) * 0.25) - 1.2);
  cat.squash = 0.22;
  cat.happyUntil = now + 800;
  // Keep the new, bigger cat inside the walls.
  cat.x = Math.max(cat.r, Math.min(WORLD_W - cat.r, cat.x));
  cat.y = Math.min(WORLD_H - cat.r, cat.y);
  state.bodies.push(cat);

  const gain = CATS[next].points * state.combo;
  addScore(gain, x, y - cat.r * 0.6);
  burst(x, y, CATS[next].fur, 14 + next * 3);
  state.particles.push({ kind: 'ring', x, y, r: cat.r * 0.6, grow: cat.r * 1.4, life: 1, colour: '#ffffff' });
  if (next >= 5) state.shake = Math.max(state.shake, next - 3);

  discover(next);
  updateCombo();
  if (state.combo > 1) announce(`${state.combo}x zoomies!`);
  else if (next >= 4) announce(`${CATS[next].name}!`);
  sfx.merge(next, state.combo);
  navigator.vibrate?.(next >= 5 ? 25 : 10);
}

function supernova(x, y) {
  const gain = SUPERNOVA_POINTS * state.combo;
  addScore(gain, x, y);
  for (const b of state.bodies) {
    const dx = b.x - x, dy = b.y - y, d = Math.hypot(dx, dy) || 1;
    const push = Math.max(0, 9 - d / 40);
    b.vx += (dx / d) * push; b.vy += (dy / d) * push - 1;
  }
  burst(x, y, '#ffe37b', 60);
  burst(x, y, '#8f7ddc', 40);
  state.particles.push({ kind: 'ring', x, y, r: 20, grow: 320, life: 1, colour: '#ffe37b' });
  state.shake = 9;
  updateCombo();
  announce('Supernova!');
  sfx.supernova();
  navigator.vibrate?.([30, 40, 60]);
}

function checkDanger() {
  const over = state.bodies.some(b =>
    state.simTime - b.born > 900 && b.y - b.r < DANGER_Y && Math.abs(b.vy) < 1.5);
  state.dangerMs = over ? state.dangerMs + STEP_MS : Math.max(0, state.dangerMs - STEP_MS * 3);
  if (state.dangerMs >= DANGER_GRACE_MS) endGame();
}

// ---- Scoring, combos, collection -----------------------------------

function addScore(gain, x, y) {
  state.score += gain;
  ui.score.textContent = state.score.toLocaleString();
  state.labels.push({ text: `+${gain.toLocaleString()}`, x, y, life: 1 });
  if (state.score > state.best) {
    state.best = state.score;
    save(STORAGE.best, state.best);
    ui.best.textContent = state.best.toLocaleString();
  }
}

function updateCombo() {
  ui.comboPips.forEach((pip, i) => pip.classList.toggle('on', i < state.combo));
  ui.comboText.textContent = state.combo > 1 ? `${state.combo}x score` : 'ready to pounce';
}

function discover(level) {
  state.runBest = Math.max(state.runBest, level);
  if (level <= state.seen) return;
  state.seen = level;
  save(STORAGE.seen, level);
  renderCollection(level);
  if (level >= 2) setTimeout(() => announce(`New cat: ${CATS[level].name}!`), 700);
}

function renderCollection(highlight = -1) {
  if (!ui.collectionList.children.length) {
    CATS.forEach((cat, level) => {
      const item = document.createElement('li');
      const art = document.createElement('canvas');
      art.width = 96; art.height = 96;
      item.append(art);
      item.tabIndex = 0;
      const show = () => {
        ui.collectionName.textContent = level <= state.seen
          ? `${cat.name}: made from two ${level ? CATS[level - 1].name + 's' : 'nothing, it drops in'}${level === MAX_LEVEL ? '. Merge two for a supernova.' : '.'}`
          : 'Not discovered yet. Keep merging!';
      };
      item.addEventListener('pointerenter', show);
      item.addEventListener('focus', show);
      item.addEventListener('click', show);
      ui.collectionList.append(item);
    });
  }
  [...ui.collectionList.children].forEach((item, level) => {
    const known = level <= state.seen;
    const art = item.firstChild;
    const g = art.getContext('2d');
    g.clearRect(0, 0, 96, 96);
    drawCat(g, level, 48, 54, 34, { silhouette: !known, face: level === highlight ? 'happy' : 'normal' });
    item.classList.toggle('known', known);
    item.setAttribute('aria-label', known ? CATS[level].name : 'Undiscovered cat');
    if (level === highlight) {
      item.classList.remove('new'); void item.offsetWidth; item.classList.add('new');
    }
  });
  ui.collectionCount.textContent = `${state.seen + 1} / ${CATS.length}`;
}

// ---- Effects -------------------------------------------------------

function burst(x, y, colour, count) {
  if (reducedMotion.matches) count = Math.ceil(count / 3);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * TAU, speed = 1.5 + Math.random() * 4.5;
    state.particles.push({
      kind: Math.random() < 0.3 ? 'star' : 'dot',
      x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 1.5,
      size: 2 + Math.random() * 3,
      life: 1, decay: 0.018 + Math.random() * 0.02,
      colour: i % 3 === 0 ? '#fff6a5' : colour,
    });
  }
}

let toastTimer = 0;
function announce(message) {
  ui.toast.textContent = message;
  ui.toast.classList.remove('show');
  void ui.toast.offsetWidth;
  ui.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove('show'), 1300);
}

// ---- Sound ---------------------------------------------------------
// Tiny synthesised sounds: no audio files to download.

const sfx = (() => {
  let audio = null;
  let lastBounce = 0;

  function context() {
    if (!state.sound) return null;
    try {
      audio ||= new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      return audio;
    } catch { return null; }
  }

  function voice({ type = 'sine', from, to = from, peak = to, at = 0, length = 0.12, volume = 0.05, vibrato = 0 }) {
    const a = context(); if (!a) return;
    const t = a.currentTime + at;
    const osc = a.createOscillator();
    const gain = a.createGain();
    const filter = a.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 3200;
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(peak, t + length * 0.35);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + length);
    if (vibrato) {
      const lfo = a.createOscillator(), depth = a.createGain();
      lfo.frequency.value = 28; depth.gain.value = vibrato;
      lfo.connect(depth).connect(osc.frequency); lfo.start(t); lfo.stop(t + length);
    }
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(filter).connect(gain).connect(a.destination);
    osc.start(t); osc.stop(t + length + 0.02);
  }

  const PENTATONIC = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
  const note = semis => 523.25 * 2 ** (semis / 12);

  return {
    unlock: context,
    drop() { voice({ type: 'sine', from: 620, to: 300, length: 0.08, volume: 0.05 }); },
    bounce(speed) {
      const now = performance.now();
      if (now - lastBounce < 90) return;
      lastBounce = now;
      voice({ type: 'sine', from: 160, to: 90, length: 0.06, volume: Math.min(0.035, 0.006 * speed) });
    },
    merge(level, combo) {
      // A little "mew": bigger cats have deeper voices.
      const base = 980 - level * 62;
      voice({ type: 'triangle', from: base * 0.82, peak: base * 1.18, to: base * 0.72, length: 0.26, volume: 0.05, vibrato: 10 });
      if (combo > 1) voice({ type: 'sine', from: note(PENTATONIC[Math.min(9, combo + 2)]), length: 0.18, at: 0.08, volume: 0.03 });
    },
    supernova() {
      [0, 4, 7, 12, 16, 19].forEach((s, i) => voice({ type: 'triangle', from: note(s), length: 0.3, at: i * 0.06, volume: 0.04 }));
    },
    gameOver() {
      [0, 1, 2].forEach(i => voice({ type: 'triangle', from: 620 - i * 120, peak: 680 - i * 120, to: 420 - i * 110, length: 0.32, at: i * 0.22, volume: 0.045, vibrato: 8 }));
    },
  };
})();

// ---- Game flow -----------------------------------------------------

function drop() {
  if (state.over || state.paused) return;
  if (state.simTime - state.lastDrop < DROP_COOLDOWN_MS) return;
  if (!state.started) {
    state.started = true;
    ui.ready.classList.add('gone');
  }
  const r = CATS[state.next].r;
  const x = clampAim(state.aimX, state.next);
  state.bodies.push(makeCat(state.next, x, DROP_Y, 0, 1.5));
  state.particles.push({ kind: 'ring', x, y: DROP_Y, r: r * 0.6, grow: r * 1.2, life: 0.7, colour: '#ffffff' });
  state.lastDrop = state.simTime;
  state.next = randomSpawnLevel();
  drawNextPreview();
  sfx.drop();
}

function clampAim(x, level) {
  const r = CATS[level].r;
  return Math.max(r + 2, Math.min(WORLD_W - r - 2, x));
}

function reset() {
  Object.assign(state, {
    bodies: [], particles: [], labels: [],
    score: 0, runBest: 0, combo: 0, lastMerge: -Infinity, dangerMs: 0, shake: 0,
    started: false, paused: false, over: false, simTime: 0, lastDrop: -Infinity,
    next: randomSpawnLevel(), aimX: WORLD_W / 2,
  });
  ui.score.textContent = '0';
  ui.gameOver.classList.add('hidden');
  ui.paused.classList.add('hidden');
  ui.ready.classList.remove('gone');
  updateCombo();
  drawNextPreview();
  updatePauseButton();
}

function endGame() {
  if (state.over) return;
  state.over = true;
  const isBest = state.score > 0 && state.score >= state.best;
  ui.finalScore.textContent = state.score.toLocaleString();
  ui.newBest.classList.toggle('hidden', !isBest);
  ui.bestCatName.textContent = CATS[state.runBest].name;
  const g = ui.bestCat.getContext('2d');
  g.clearRect(0, 0, 80, 80);
  drawCat(g, state.runBest, 40, 45, 28, { face: 'happy' });
  ui.gameOver.classList.remove('hidden');
  sfx.gameOver();
  navigator.vibrate?.(80);
  setTimeout(() => $('#restartButton').focus({ preventScroll: true }), 50);
}

function setPaused(paused) {
  if (state.over || (!state.started && paused)) return;
  state.paused = paused;
  ui.paused.classList.toggle('hidden', !paused);
  updatePauseButton();
  if (paused) setTimeout(() => $('#resumeButton').focus({ preventScroll: true }), 50);
}

function updatePauseButton() {
  ui.pauseButton.setAttribute('aria-label', state.paused ? 'Resume' : 'Pause');
}

function setSound(on) {
  state.sound = on;
  save(STORAGE.sound, on);
  ui.soundButton.setAttribute('aria-pressed', String(on));
  ui.soundButton.setAttribute('aria-label', on ? 'Mute sound' : 'Turn sound on');
  ui.soundButton.classList.toggle('muted', !on);
}

async function shareScore() {
  const text = `I scored ${state.score.toLocaleString()} in Purrfect Pile and made a ${CATS[state.runBest].name}!`;
  const url = location.href.split('#')[0];
  try {
    if (navigator.share) await navigator.share({ title: 'Purrfect Pile', text, url });
    else { await navigator.clipboard.writeText(`${text} ${url}`); announce('Copied to clipboard'); }
  } catch { /* the player cancelled the share sheet */ }
}

// ---- Rendering -----------------------------------------------------

function drawNextPreview() {
  const g = ui.next.getContext('2d');
  const size = ui.next.width;
  g.clearRect(0, 0, size, size);
  drawCat(g, state.next, size / 2, size * 0.56, size * (0.24 + state.next * 0.05));
}

function render(now, dt) {
  const g = ctx;
  const motion = reducedMotion.matches ? 0 : 1;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, canvas.width, canvas.height);
  if (backdrop) g.drawImage(backdrop, 0, 0);

  const pixel = canvas.width / WORLD_W;
  let sx = 0, sy = 0;
  if (state.shake > 0.05 && motion) {
    sx = (Math.random() - 0.5) * state.shake; sy = (Math.random() - 0.5) * state.shake;
  }
  state.shake *= Math.pow(0.86, dt / STEP_MS);
  g.setTransform(pixel, 0, 0, pixel, sx * pixel, sy * pixel);

  drawDangerLine(g, now);

  // Aim guide and the waiting cat.
  const playing = !state.over && !state.paused;
  if (playing) {
    const x = clampAim(state.aimX, state.next);
    const r = CATS[state.next].r;
    const ready = Math.min(1, (state.simTime - state.lastDrop) / DROP_COOLDOWN_MS);
    g.save();
    g.globalAlpha = 0.5 * ready;
    g.strokeStyle = OUTLINE; g.lineWidth = 2; g.setLineDash([2, 8]); g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, DROP_Y + r + 4); g.lineTo(x, landingY(x, r)); g.stroke();
    g.restore();
    const bob = motion ? Math.sin(now / 320) * 2 : 0;
    drawCat(g, state.next, x, DROP_Y + bob - (1 - ready) * 18, r, { alpha: 0.35 + 0.65 * ready, angle: motion ? Math.sin(now / 500) * 0.06 : 0 });
  }

  const worried = state.dangerMs > 0;
  for (const b of state.bodies) {
    let face = 'normal';
    if (b.happyUntil > state.simTime) face = 'happy';
    else if (b.squishUntil > state.simTime) face = 'squish';
    else if (worried) face = 'worried';
    else if (now > b.nextBlink) {
      face = 'blink';
      if (now > b.nextBlink + 140) b.nextBlink = now + 2200 + Math.random() * 4500;
    }
    if (state.over) face = 'worried';
    drawCat(g, b.level, b.x, b.y, b.r, { angle: b.angle, squash: b.squash, face });
  }

  drawParticles(g, dt);
  drawLabels(g, dt);
}

function landingY(x, r) {
  let y = WORLD_H;
  for (const b of state.bodies) {
    const dx = Math.abs(b.x - x);
    if (dx < b.r + r) y = Math.min(y, b.y - Math.sqrt(Math.max(0, (b.r + r) ** 2 - dx * dx)));
  }
  return Math.max(DROP_Y + r + 4, y);
}

function drawDangerLine(g, now) {
  const danger = Math.min(1, state.dangerMs / DANGER_GRACE_MS);
  g.save();
  g.lineWidth = 3;
  g.setLineDash([10, 8]);
  g.lineDashOffset = -now / 40;
  g.strokeStyle = danger > 0 ? `rgba(226, 64, 100, ${0.6 + 0.4 * Math.abs(Math.sin(now / 120))})` : 'rgba(163, 68, 107, .45)';
  g.beginPath(); g.moveTo(0, DANGER_Y); g.lineTo(WORLD_W, DANGER_Y); g.stroke();
  if (danger > 0) {
    g.setLineDash([]);
    g.strokeStyle = '#e24064'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(0, DANGER_Y); g.lineTo(WORLD_W * danger, DANGER_Y); g.stroke();
  }
  g.restore();
}

function drawParticles(g, dt) {
  const k = dt / STEP_MS;
  for (const p of state.particles) {
    g.save();
    g.globalAlpha = Math.max(0, p.life);
    if (p.kind === 'ring') {
      const r = p.r + (1 - p.life) * p.grow;
      g.strokeStyle = p.colour; g.lineWidth = 4 * p.life;
      g.beginPath(); g.arc(p.x, p.y, r, 0, TAU); g.stroke();
      p.life -= 0.045 * k;
    } else {
      p.x += p.vx * k; p.y += p.vy * k; p.vy += 0.15 * k; p.vx *= 0.98;
      if (p.kind === 'star') { g.translate(p.x, p.y); sparkle(g, 0, 0, p.size * 1.6, p.colour); }
      else { g.fillStyle = p.colour; g.beginPath(); g.arc(p.x, p.y, p.size * p.life + 0.5, 0, TAU); g.fill(); }
      p.life -= p.decay * k;
    }
    g.restore();
  }
  state.particles = state.particles.filter(p => p.life > 0);
}

function drawLabels(g, dt) {
  const k = dt / STEP_MS;
  g.save();
  g.font = '800 20px "Baloo 2", system-ui, sans-serif';
  g.textAlign = 'center';
  g.lineJoin = 'round';
  for (const label of state.labels) {
    label.y -= 0.6 * k; label.life -= 0.022 * k;
    g.globalAlpha = Math.max(0, Math.min(1, label.life * 1.6));
    g.lineWidth = 5; g.strokeStyle = '#ffffff'; g.strokeText(label.text, label.x, label.y);
    g.fillStyle = '#a3446b'; g.fillText(label.text, label.x, label.y);
  }
  g.restore();
  state.labels = state.labels.filter(label => label.life > 0);
}

// ---- Main loop -----------------------------------------------------

const keys = new Set();
let last = performance.now();
let accumulator = 0;

function frame(now) {
  const dt = Math.min(100, now - last);
  last = now;
  if (!state.over && !state.paused) {
    if (keys.has('left')) state.aimX -= 0.32 * dt;
    if (keys.has('right')) state.aimX += 0.32 * dt;
    state.aimX = clampAim(state.aimX, state.next);
    accumulator += dt;
    let steps = 0;
    while (accumulator >= STEP_MS && steps < 6) { step(); accumulator -= STEP_MS; steps++; }
    if (steps === 6) accumulator = 0;
  }
  render(now, state.paused ? 0 : dt);
  requestAnimationFrame(frame);
}

// ---- Input ---------------------------------------------------------

let aiming = false;

function aimFromPointer(event) {
  const rect = canvas.getBoundingClientRect();
  state.aimX = ((event.clientX - rect.left) / rect.width) * WORLD_W;
}

canvas.addEventListener('pointerdown', event => {
  if (state.over || state.paused) return;
  event.preventDefault();
  sfx.unlock();
  aiming = true;
  canvas.setPointerCapture?.(event.pointerId);
  aimFromPointer(event);
});
canvas.addEventListener('pointermove', event => {
  if (aiming || event.pointerType === 'mouse') aimFromPointer(event);
});
canvas.addEventListener('pointerup', event => {
  if (!aiming) return;
  aiming = false;
  aimFromPointer(event);
  drop();
});
canvas.addEventListener('pointercancel', () => { aiming = false; });

let restartArmedUntil = 0;
window.addEventListener('keydown', event => {
  if (event.target instanceof HTMLButtonElement && (event.key === ' ' || event.key === 'Enter')) return;
  const key = event.key.toLowerCase();
  if (key === 'arrowleft' || key === 'a') { keys.add('left'); event.preventDefault(); }
  else if (key === 'arrowright' || key === 'd') { keys.add('right'); event.preventDefault(); }
  else if ((key === ' ' || key === 'enter' || key === 'arrowdown' || key === 's') && !event.repeat) {
    event.preventDefault(); sfx.unlock(); drop();
  }
  else if (key === 'p' || key === 'escape') setPaused(!state.paused);
  else if (key === 'm') setSound(!state.sound);
  else if (key === 'r') {
    if (state.over || !state.started || performance.now() < restartArmedUntil) reset();
    else { restartArmedUntil = performance.now() + 1800; announce('Press R again to restart'); }
  }
});
window.addEventListener('keyup', event => {
  const key = event.key.toLowerCase();
  if (key === 'arrowleft' || key === 'a') keys.delete('left');
  if (key === 'arrowright' || key === 'd') keys.delete('right');
});
window.addEventListener('blur', () => keys.clear());

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.started) setPaused(true);
});

$('#restartButton').addEventListener('click', reset);
$('#startOverButton').addEventListener('click', reset);
$('#resumeButton').addEventListener('click', () => setPaused(false));
$('#shareButton').addEventListener('click', shareScore);
ui.pauseButton.addEventListener('click', () => setPaused(!state.paused));
ui.soundButton.addEventListener('click', () => { setSound(!state.sound); sfx.unlock(); });

// ---- Start ---------------------------------------------------------

function drawLogo() {
  const logo = $('#logo');
  const g = logo.getContext('2d');
  g.clearRect(0, 0, logo.width, logo.height);
  drawCat(g, 0, 44, 50, 34, { face: 'happy', angle: -0.12 });
}

new ResizeObserver(resize).observe(canvas);
resize();
ui.best.textContent = state.best.toLocaleString();
setSound(state.sound);
reset();
renderCollection();
drawLogo();
// Redraw text-bearing canvases once the bundled fonts arrive.
document.fonts?.ready.then(() => { renderCollection(); drawLogo(); });
requestAnimationFrame(frame);

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('./service-worker.js').catch(() => {});
}
