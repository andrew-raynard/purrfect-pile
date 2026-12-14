/* ------------------------------------------------------------------ *
 * Purrfect Pile
 * Drop cats into the box, merge matching pairs into bigger cats, and
 * don't let a single cat fall out.
 *
 * Physics: Planck.js (a JavaScript port of Box2D), loaded as a global
 * from assets/js/vendor/planck.min.js. Each cat's hitbox is its round
 * head plus its two ears, the same shapes that are drawn.
 *
 * The board is a fixed 400 x 494 "world" in pixels, scaled to fit the
 * screen. Planck works in metres, so positions are divided by SCALE.
 * ------------------------------------------------------------------ */

import { CATS, EAR, MAX_LEVEL, OUTLINE, TAU, drawCat, headRadius, sparkle } from './assets/js/cats.js';
import { duckMusic, initAudio, setMusic, setSfx, sounds } from './assets/js/audio.js';

const { World, Vec2, Circle, Polygon, Box } = globalThis.planck;

// ---- Tuning --------------------------------------------------------

const WORLD_W = 400;
const WORLD_H = 494;
const SCALE = 30;              // pixels per metre
const STEP = 1 / 60;           // physics step, seconds
const GRAVITY = 42;            // m/s², a little snappier than real life

const DROP_Y = 46;             // where the waiting cat hangs
const DANGER_Y = 104;          // a settled cat above this line is trouble
const BOX = { left: 64, right: 336, rim: 206, floor: 474, wall: 12 };

const DROP_COOLDOWN = 0.55;    // seconds
const CHAIN_WINDOW = 1.2;      // a merge this soon after making a cat counts as a chain
const MAX_COMBO = 5;
const DANGER_GRACE = 2.4;
const SPILL_DELAY = 1.3;       // let a falling cat fall before the game-over card
const SPAWN_WEIGHTS = [0.34, 0.28, 0.22, 0.16];
const SUPERNOVA_POINTS = 1000;

const MATERIAL = { density: 1, friction: 0.45, restitution: 0.12 };

const STORAGE = { best: 'purrfect-best', seen: 'purrfect-seen', sound: 'purrfect-sound', music: 'purrfect-music' };

const px = metres => metres * SCALE;
const m = pixels => pixels / SCALE;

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
  gameOverTitle: $('#gameOverTitle'),
  finalScore: $('#finalScore'),
  newBest: $('#newBest'),
  bestCat: $('#bestCat'),
  bestCatName: $('#bestCatName'),
  toast: $('#toast'),
  pauseButton: $('#pauseButton'),
  soundButton: $('#soundButton'),
  musicButton: $('#musicButton'),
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
  world: null,
  cats: [],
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
  over: false,          // no more input
  finished: false,      // game-over card is showing
  overAt: 0,
  time: 0,              // simulated seconds
  lastDrop: -Infinity,
  combo: 0,
  lastMerge: -Infinity,
  danger: 0,
  shake: 0,
  sound: load(STORAGE.sound, true) !== false,
  music: load(STORAGE.music, true) !== false,
};

// ---- Physics world -------------------------------------------------

function createWorld() {
  const world = new World({ gravity: Vec2(0, GRAVITY) });
  const box = world.createBody({ type: 'static' });
  const { left, right, rim, floor, wall } = BOX;
  const fixture = { friction: 0.6, restitution: 0.05 };
  const rect = (x0, y0, x1, y1) => box.createFixture(
    new Box(m(x1 - x0) / 2, m(y1 - y0) / 2, Vec2(m((x0 + x1) / 2), m((y0 + y1) / 2))), fixture);
  rect(left - wall, rim, left, floor + wall);           // left wall
  rect(right, rim, right + wall, floor + wall);         // right wall
  rect(left - wall, floor, right + wall, floor + wall); // floor
  // Rounded rims, so cats roll over the edge instead of snagging.
  box.createFixture(new Circle(Vec2(m(left - wall / 2), m(rim)), m(wall / 2)), fixture);
  box.createFixture(new Circle(Vec2(m(right + wall / 2), m(rim)), m(wall / 2)), fixture);

  world.on('post-solve', (contact, impulse) => {
    const hit = impulse.normalImpulses[0] || 0;
    for (const body of [contact.getFixtureA().getBody(), contact.getFixtureB().getBody()]) {
      const cat = body.getUserData();
      if (!cat) continue;
      const dv = hit / body.getMass(); // change in speed, m/s
      if (dv > 2.2) {
        cat.squash = Math.min(0.14, dv * 0.012);
        if (dv > 4) cat.squishUntil = state.time + 0.22;
        sounds.land(dv);
      }
    }
  });
  return world;
}

function addCat(level, x, y, vx = 0, vy = 0, angle = 0) {
  const r = CATS[level].r;
  const body = state.world.createBody({
    type: 'dynamic',
    position: Vec2(m(x), m(y)),
    angle,
    linearVelocity: Vec2(vx, vy),
    linearDamping: 0.05,
    angularDamping: 0.6,
  });
  body.createFixture(new Circle(m(r * headRadius(level))), MATERIAL);
  for (const side of [-1, 1]) {
    const ear = EAR.map(([ex, ey]) => Vec2(m(side * ex * r), m(ey * r)));
    body.createFixture(new Polygon(ear), MATERIAL);
  }
  const cat = {
    body, level, r,
    born: state.time,
    squash: 0,
    happyUntil: 0,
    squishUntil: 0,
    spilled: false,
    nextBlink: performance.now() + 1500 + Math.random() * 4000,
  };
  body.setUserData(cat);
  state.cats.push(cat);
  return cat;
}

function removeCat(cat) {
  state.world.destroyBody(cat.body);
  state.cats = state.cats.filter(c => c !== cat);
}

function position(cat) {
  const p = cat.body.getPosition();
  return { x: px(p.x), y: px(p.y) };
}

function randomSpawnLevel() {
  // Four sizes from the start, so a random drop rarely matches anything.
  let roll = Math.random();
  for (let i = 0; i < SPAWN_WEIGHTS.length; i++) {
    roll -= SPAWN_WEIGHTS[i];
    if (roll <= 0) return i;
  }
  return 0;
}

function step() {
  state.time += STEP;
  state.world.step(STEP, 8, 3);

  for (const cat of state.cats) cat.squash *= 0.85;

  // Merge every pair of matching cats that are touching.
  const merging = new Set();
  const pairs = [];
  for (let c = state.world.getContactList(); c; c = c.getNext()) {
    if (!c.isTouching()) continue;
    const a = c.getFixtureA().getBody().getUserData();
    const b = c.getFixtureB().getBody().getUserData();
    if (!a || !b || a === b || a.level !== b.level || a.spilled || b.spilled) continue;
    if (merging.has(a) || merging.has(b)) continue;
    if (state.time - Math.max(a.born, b.born) < 0.05) continue;
    merging.add(a); merging.add(b);
    pairs.push([a, b]);
  }
  if (!state.over) for (const [a, b] of pairs) merge(a, b);

  if (state.combo && state.time - state.lastMerge > CHAIN_WINDOW) { state.combo = 0; updateCombo(); }
  checkSpills();
  if (!state.over) checkDanger();
}

function merge(a, b) {
  const level = a.level;
  const pa = position(a), pb = position(b);
  const ma = a.body.getMass(), mb = b.body.getMass();
  const x = (pa.x * ma + pb.x * mb) / (ma + mb);
  const y = (pa.y * ma + pb.y * mb) / (ma + mb);
  const va = a.body.getLinearVelocity(), vb = b.body.getLinearVelocity();
  const vx = (va.x * ma + vb.x * mb) / (ma + mb);
  const vy = (va.y * ma + vb.y * mb) / (ma + mb);
  const angle = (ma >= mb ? a : b).body.getAngle();
  removeCat(a); removeCat(b);

  // Zoomies only count real chain reactions: a freshly merged cat
  // merging again. Lucky separate merges don't stack the multiplier.
  const chained = [a, b].some(c => c.mergedAt !== undefined && state.time - c.mergedAt < CHAIN_WINDOW);
  state.combo = chained ? Math.min(MAX_COMBO, state.combo + 1) : 1;
  state.lastMerge = state.time;

  if (level === MAX_LEVEL) { supernova(x, y); return; }

  const next = level + 1;
  const r = CATS[next].r;
  // Keep the new, bigger cat inside the box's walls.
  const cx = y > BOX.rim - r ? Math.max(BOX.left + r * 0.97, Math.min(BOX.right - r * 0.97, x)) : x;
  const cat = addCat(next, cx, Math.min(BOX.floor - r, y), vx * 0.5, Math.min(vy * 0.5, 0) - 0.6, angle);
  cat.squash = 0.2;
  cat.happyUntil = state.time + 0.8;
  cat.mergedAt = state.time;

  const gain = CATS[next].points * state.combo;
  addScore(gain, x, y - r * 0.6);
  burst(x, y, CATS[next].fur, 14 + next * 3);
  state.particles.push({ kind: 'ring', x, y, r: r * 0.6, grow: r * 1.4, life: 1, colour: '#ffffff' });
  if (next >= 5) state.shake = Math.max(state.shake, next - 3);

  discover(next);
  updateCombo();
  if (state.combo > 1) announce(`${state.combo}x chain!`);
  else if (next >= 4) announce(`${CATS[next].name}!`);
  sounds.merge(next, state.combo);
  navigator.vibrate?.(next >= 5 ? 25 : 10);
}

function supernova(x, y) {
  addScore(SUPERNOVA_POINTS * state.combo, x, y);
  for (const cat of state.cats) {
    const p = position(cat);
    const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy) || 1;
    const push = Math.max(0, 1 - d / 260) * cat.body.getMass() * 9;
    cat.body.applyLinearImpulse(Vec2((dx / d) * push, (dy / d) * push - push * 0.3), cat.body.getWorldCenter(), true);
  }
  burst(x, y, '#ffe37b', 60);
  burst(x, y, '#8f7ddc', 40);
  state.particles.push({ kind: 'ring', x, y, r: 20, grow: 320, life: 1, colour: '#ffe37b' });
  state.shake = 9;
  updateCombo();
  announce('Supernova!');
  sounds.supernova();
  navigator.vibrate?.([30, 40, 60]);
}

// A cat that has gone over the side of the box is lost.
function checkSpills() {
  for (const cat of state.cats) {
    if (cat.spilled) continue;
    const { x, y } = position(cat);
    const outside = x < BOX.left - BOX.wall || x > BOX.right + BOX.wall;
    if ((outside && y > BOX.rim) || y - cat.r > WORLD_H) {
      cat.spilled = true;
      if (!state.over) loseGame('spill');
    }
  }
}

function checkDanger() {
  const high = state.cats.some(cat => {
    if (state.time - cat.born < 1 || cat.spilled) return false;
    const { y } = position(cat);
    return y - cat.r < DANGER_Y && cat.body.getLinearVelocity().length() < 1.5;
  });
  if (high && state.danger === 0) sounds.danger();
  state.danger = high ? state.danger + STEP : Math.max(0, state.danger - STEP * 3);
  if (state.danger >= DANGER_GRACE) loseGame('stack');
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
  if (level >= 2) {
    setTimeout(() => announce(`New cat: ${CATS[level].name}!`), 700);
    sounds.discover();
  }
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
          ? `${cat.name}: ${level ? `made from two ${CATS[level - 1].name}s` : 'drops in'}${level === MAX_LEVEL ? '. Merge two for a supernova.' : '.'}`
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
    const g = item.firstChild.getContext('2d');
    g.clearRect(0, 0, 96, 96);
    drawCat(g, level, 48, 54, 34, { silhouette: !known, face: level === highlight ? 'happy' : 'normal' });
    item.classList.toggle('known', known);
    item.setAttribute('aria-label', known ? CATS[level].name : 'Undiscovered cat');
    if (level === highlight) { item.classList.remove('new'); void item.offsetWidth; item.classList.add('new'); }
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

// ---- Game flow -----------------------------------------------------

function canDrop() {
  return !state.over && !state.paused && state.time - state.lastDrop >= DROP_COOLDOWN;
}

function drop() {
  if (!canDrop()) return;
  if (!state.started) {
    state.started = true;
    ui.ready.classList.add('gone');
  }
  const r = CATS[state.next].r;
  const x = clampAim(state.aimX, state.next);
  addCat(state.next, x, DROP_Y, 0, 2, (Math.random() - 0.5) * 0.1);
  state.particles.push({ kind: 'ring', x, y: DROP_Y, r: r * 0.6, grow: r * 1.2, life: 0.7, colour: '#ffffff' });
  state.lastDrop = state.time;
  state.next = randomSpawnLevel();
  drawNextPreview();
  sounds.drop();
}

// You can only aim over the box.
function clampAim(x, level) {
  const r = CATS[level].r;
  return Math.max(BOX.left + r + 1, Math.min(BOX.right - r - 1, x));
}

function reset() {
  Object.assign(state, {
    world: createWorld(),
    cats: [], particles: [], labels: [],
    score: 0, runBest: 0, combo: 0, lastMerge: -Infinity, danger: 0, shake: 0,
    started: false, paused: false, over: false, finished: false, overAt: 0,
    time: 0, lastDrop: -Infinity, aimX: WORLD_W / 2,
  });
  state.next = randomSpawnLevel();
  ui.score.textContent = '0';
  ui.gameOver.classList.add('hidden');
  ui.paused.classList.add('hidden');
  ui.ready.classList.remove('gone');
  updateCombo();
  drawNextPreview();
  updatePauseButton();
  duckMusic(false);
}

function loseGame(reason) {
  if (state.over) return;
  state.over = true;
  state.overAt = state.time;
  state.reason = reason;
  if (reason === 'spill') { sounds.spill(); announce('A cat fell out!'); }
  navigator.vibrate?.(80);
}

function showGameOver() {
  state.finished = true;
  const isBest = state.score > 0 && state.score >= state.best;
  ui.gameOverTitle.textContent = state.reason === 'spill' ? 'A cat fell out of the box' : 'The pile got too floofy';
  ui.finalScore.textContent = state.score.toLocaleString();
  ui.newBest.classList.toggle('hidden', !isBest);
  ui.bestCatName.textContent = CATS[state.runBest].name;
  const g = ui.bestCat.getContext('2d');
  g.clearRect(0, 0, 80, 80);
  drawCat(g, state.runBest, 40, 45, 28, { face: 'happy' });
  ui.gameOver.classList.remove('hidden');
  if (isBest) sounds.highscore(); else sounds.gameOver();
  duckMusic(true);
  setTimeout(() => $('#restartButton').focus({ preventScroll: true }), 50);
}

function setPaused(paused) {
  if (state.over || state.paused === paused || (!state.started && paused)) return;
  state.paused = paused;
  ui.paused.classList.toggle('hidden', !paused);
  updatePauseButton();
  duckMusic(paused);
  if (paused) { sounds.pause(); setTimeout(() => $('#resumeButton').focus({ preventScroll: true }), 50); }
  else sounds.resume();
}

function updatePauseButton() {
  ui.pauseButton.setAttribute('aria-label', state.paused ? 'Resume' : 'Pause');
}

function setSound(on) {
  state.sound = on;
  save(STORAGE.sound, on);
  setSfx(on);
  ui.soundButton.setAttribute('aria-pressed', String(on));
  ui.soundButton.setAttribute('aria-label', on ? 'Turn sound effects off' : 'Turn sound effects on');
  ui.soundButton.classList.toggle('muted', !on);
}

function setMusicOn(on) {
  state.music = on;
  save(STORAGE.music, on);
  setMusic(on);
  ui.musicButton.setAttribute('aria-pressed', String(on));
  ui.musicButton.setAttribute('aria-label', on ? 'Turn music off' : 'Turn music on');
  ui.musicButton.classList.toggle('muted', !on);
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

let backdrop = null;

function resize() {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.width * (WORLD_H / WORLD_W) * dpr);
  backdrop = paintBackdrop(canvas.width, canvas.height, canvas.width / WORLD_W);
}

function paintBackdrop(width, height, pixelScale) {
  const layer = document.createElement('canvas');
  layer.width = width; layer.height = height;
  const g = layer.getContext('2d');
  g.scale(pixelScale, pixelScale);

  // A window with sky at the top.
  const sky = g.createLinearGradient(0, 0, 0, DANGER_Y);
  sky.addColorStop(0, '#bfe6ff');
  sky.addColorStop(1, '#e3f4ff');
  g.fillStyle = sky;
  g.fillRect(0, 0, WORLD_W, DANGER_Y);
  g.fillStyle = 'rgba(255,255,255,.8)';
  for (const [x, y, r] of [[52, 30, 9], [66, 26, 12], [80, 31, 8], [318, 54, 7], [330, 50, 10], [343, 55, 7]]) {
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }

  // Cosy striped wallpaper.
  g.fillStyle = '#fdecc4';
  g.fillRect(0, DANGER_Y, WORLD_W, WORLD_H - DANGER_Y);
  g.fillStyle = 'rgba(244, 170, 150, .13)';
  for (let x = 12; x < WORLD_W; x += 40) g.fillRect(x, DANGER_Y, 16, WORLD_H - DANGER_Y);
  g.fillStyle = 'rgba(214, 128, 120, .12)';
  for (const [x, y, a] of [[22, 250, -0.3], [30, 300, -0.2], [376, 330, 0.4], [370, 380, 0.3]]) paw(g, x, y, 6, a);

  // Inside of the cardboard box.
  const inside = g.createLinearGradient(0, BOX.rim, 0, BOX.floor);
  inside.addColorStop(0, '#e9b97f');
  inside.addColorStop(1, '#d9a467');
  g.fillStyle = inside;
  g.fillRect(BOX.left, BOX.rim, BOX.right - BOX.left, BOX.floor - BOX.rim);
  g.fillStyle = 'rgba(150, 90, 40, .08)';
  for (let y = BOX.rim + 14; y < BOX.floor; y += 14) g.fillRect(BOX.left, y, BOX.right - BOX.left, 2);
  return layer;
}

function paw(g, x, y, s, angle) {
  g.save(); g.translate(x, y); g.rotate(angle);
  g.beginPath(); g.ellipse(0, s * 0.5, s, s * 0.8, 0, 0, TAU); g.fill();
  for (const [tx, ty] of [[-1.1, -0.7], [-0.4, -1.3], [0.4, -1.3], [1.1, -0.7]]) {
    g.beginPath(); g.arc(tx * s, ty * s, s * 0.38, 0, TAU); g.fill();
  }
  g.restore();
}

// The box's walls are drawn over the cats, so edges stay crisp.
function drawBoxWalls(g) {
  const { left, right, rim, floor, wall } = BOX;
  g.save();
  g.fillStyle = '#c98b4f';
  g.strokeStyle = OUTLINE;
  g.lineWidth = 2.5;
  g.lineJoin = 'round';
  const panel = (x, y, w, h) => {
    g.beginPath(); g.roundRect(x, y, w, h, wall / 2); g.fill(); g.stroke();
  };
  panel(left - wall, rim - wall / 2, wall, floor - rim + wall * 1.5);
  panel(right, rim - wall / 2, wall, floor - rim + wall * 1.5);
  panel(left - wall, floor, right - left + wall * 2, wall + 4);
  // Packing tape and a "fragile" paw stamp on the front.
  g.fillStyle = 'rgba(255, 236, 190, .55)';
  g.fillRect((left + right) / 2 - 18, floor + 1, 36, wall + 2);
  g.restore();
}

function drawNextPreview() {
  const g = ui.next.getContext('2d');
  const size = ui.next.width;
  g.clearRect(0, 0, size, size);
  drawCat(g, state.next, size / 2, size * 0.56, size * (0.22 + state.next * 0.045));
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
  state.shake *= Math.pow(0.86, dt * 60);
  g.setTransform(pixel, 0, 0, pixel, sx * pixel, sy * pixel);

  drawDangerLine(g, now);

  // Aim guide and the waiting cat.
  if (!state.over && !state.paused) {
    const x = clampAim(state.aimX, state.next);
    const r = CATS[state.next].r;
    const ready = Math.min(1, (state.time - state.lastDrop) / DROP_COOLDOWN);
    g.save();
    g.globalAlpha = 0.5 * ready;
    g.strokeStyle = OUTLINE; g.lineWidth = 2; g.setLineDash([2, 8]); g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, DROP_Y + r + 4); g.lineTo(x, landingY(x, r)); g.stroke();
    g.restore();
    const bob = motion ? Math.sin(now / 320) * 2 : 0;
    drawCat(g, state.next, x, DROP_Y + bob - (1 - ready) * 18, r, { alpha: 0.35 + 0.65 * ready, angle: motion ? Math.sin(now / 500) * 0.06 : 0 });
  }

  const worried = state.danger > 0 || state.over;
  for (const cat of state.cats) {
    const { x, y } = position(cat);
    let face = 'normal';
    if (cat.spilled) face = 'squish';
    else if (cat.happyUntil > state.time) face = 'happy';
    else if (cat.squishUntil > state.time) face = 'squish';
    else if (worried) face = 'worried';
    else if (now > cat.nextBlink) {
      face = 'blink';
      if (now > cat.nextBlink + 140) cat.nextBlink = now + 2200 + Math.random() * 4500;
    }
    drawCat(g, cat.level, x, y, cat.r, { angle: cat.body.getAngle(), squash: cat.squash, face });
  }

  drawBoxWalls(g);
  drawParticles(g, dt);
  drawLabels(g, dt);
}

// Where a cat dropped at x would first touch the pile (heads only).
function landingY(x, r) {
  let y = BOX.floor - r;
  for (const cat of state.cats) {
    const p = position(cat);
    const dx = Math.abs(p.x - x);
    if (dx < cat.r + r) y = Math.min(y, p.y - Math.sqrt(Math.max(0, (cat.r + r) ** 2 - dx * dx)));
  }
  return Math.max(DROP_Y + r + 4, y);
}

function drawDangerLine(g, now) {
  const danger = Math.min(1, state.danger / DANGER_GRACE);
  g.save();
  g.lineWidth = 3;
  g.setLineDash([10, 8]);
  g.lineDashOffset = -now / 40;
  g.strokeStyle = danger > 0 ? `rgba(226, 64, 100, ${0.6 + 0.4 * Math.abs(Math.sin(now / 120))})` : 'rgba(163, 68, 107, .4)';
  g.beginPath(); g.moveTo(0, DANGER_Y); g.lineTo(WORLD_W, DANGER_Y); g.stroke();
  if (danger > 0) {
    g.setLineDash([]);
    g.strokeStyle = '#e24064'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(0, DANGER_Y); g.lineTo(WORLD_W * danger, DANGER_Y); g.stroke();
  }
  g.restore();
}

function drawParticles(g, dt) {
  const k = dt * 60;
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
  const k = dt * 60;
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
// Physics runs on a fixed 60 Hz step, whatever the screen's refresh rate.

const keys = new Set();
let last = performance.now();
let accumulator = 0;

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const simulating = !state.paused && !state.finished;
  if (simulating) {
    if (!state.over) {
      if (keys.has('left')) state.aimX -= 320 * dt;
      if (keys.has('right')) state.aimX += 320 * dt;
      state.aimX = clampAim(state.aimX, state.next);
    }
    accumulator += dt;
    let steps = 0;
    while (accumulator >= STEP && steps < 6) { step(); accumulator -= STEP; steps++; }
    if (steps === 6) accumulator = 0;
    if (state.over && state.time - state.overAt > (state.reason === 'spill' ? SPILL_DELAY : 0.3)) showGameOver();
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
  else if ((key === ' ' || key === 'enter' || key === 'arrowdown' || key === 's') && !event.repeat) { event.preventDefault(); drop(); }
  else if (key === 'p' || key === 'escape') setPaused(!state.paused);
  else if (key === 'm') setSound(!state.sound);
  else if (key === 'n') setMusicOn(!state.music);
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

const click = handler => () => { sounds.click(); handler(); };
$('#restartButton').addEventListener('click', click(reset));
$('#startOverButton').addEventListener('click', click(reset));
$('#resumeButton').addEventListener('click', () => setPaused(false));
$('#shareButton').addEventListener('click', click(shareScore));
ui.pauseButton.addEventListener('click', () => setPaused(!state.paused));
ui.soundButton.addEventListener('click', () => setSound(!state.sound));
ui.musicButton.addEventListener('click', () => setMusicOn(!state.music));

// ---- Start ---------------------------------------------------------

function drawLogo() {
  const logo = $('#logo');
  const g = logo.getContext('2d');
  g.clearRect(0, 0, logo.width, logo.height);
  drawCat(g, 0, 44, 50, 34, { face: 'happy', angle: -0.12 });
}

initAudio({ sound: state.sound, music: state.music });
new ResizeObserver(resize).observe(canvas);
resize();
ui.best.textContent = state.best.toLocaleString();
setSound(state.sound);
ui.musicButton.classList.toggle('muted', !state.music);
ui.musicButton.setAttribute('aria-pressed', String(state.music));
reset();
renderCollection();
drawLogo();
document.fonts?.ready.then(() => { renderCollection(); drawLogo(); });
requestAnimationFrame(frame);

// A small hook for automated tests and the curious.
window.purrfect = {
  state, addCat, drawCat, loseGame,
  dropAt(x) { state.aimX = x; drop(); },
  simulate(seconds) { for (let t = 0; t < seconds && !state.finished; t += STEP) { step(); if (state.over && state.time - state.overAt > SPILL_DELAY) showGameOver(); } },
  catsInfo: () => state.cats.map(c => ({ level: c.level, r: c.r, ...position(c) })),
  box: BOX,
};

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('./service-worker.js').catch(() => {});
}
