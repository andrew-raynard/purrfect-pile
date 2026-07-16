const canvas = document.querySelector('#game');
const ctx = canvas.getContext('2d');
const preview = document.querySelector('#nextPreview');
const pctx = preview.getContext('2d');
const scoreEl = document.querySelector('#score');
const bestEl = document.querySelector('#best');
const ready = document.querySelector('#ready');
const over = document.querySelector('#gameOver');
const soundButton = document.querySelector('#soundButton');
const toast = document.querySelector('#toast');

const cats = [
  ['Kitten', '#f4b36e', '#673b37'], ['Tabby', '#d98149', '#5a302d'], ['Calico', '#fff1dc', '#7c433a'],
  ['Tuxedo', '#45424e', '#f3e0d2'], ['Ragdoll', '#e5cfba', '#5c506b'], ['Maine Coon', '#ad6048', '#542f31'],
  ['Chonky', '#c98bad', '#653d5f'], ['Cloud Cat', '#b6e5f4', '#4c7898'], ['Cosmic Cat', '#6b63ae', '#ffe37b']
];
const radii = [18, 24, 31, 39, 48, 58, 70, 84, 100];
let W = 0, H = 0, bodies = [], particles = [], labels = [];
let score = 0, best = Number(localStorage.getItem('purrfect-best') || 0);
let nextLevel = 0, dropX = 0, running = true, started = false, sound = true;
let combo = 0, lastMerge = 0, audioContext, dangerSince = 0, dragging = false;

bestEl.textContent = best;

function resize() {
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.round(rect.width * devicePixelRatio);
  canvas.height = Math.round(rect.height * devicePixelRatio);
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  W = rect.width; H = rect.height;
  if (!dropX) dropX = W / 2;
}
new ResizeObserver(resize).observe(canvas);
resize();

function circle(level, x, y, vx = 0, vy = 0) {
  return { level, x, y, vx, vy, r: radii[level], born: performance.now(), squash: 0, angle: (Math.random() - .5) * .18, av: (Math.random() - .5) * .015 };
}

function reset() {
  bodies = []; particles = []; labels = []; score = 0; combo = 0; dangerSince = 0;
  nextLevel = Math.floor(Math.random() * 3); dropX = W / 2; running = true; started = false;
  over.classList.add('hidden'); ready.classList.remove('gone'); scoreEl.textContent = '0'; dragging = false;
  drawPreview(); updateCombo();
}

function tone({ frequency = 440, end = frequency, duration = .11, volume = .035, type = 'sine' }) {
  if (!sound) return;
  try {
    audioContext ||= new AudioContext();
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = type; oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(25, end), audioContext.currentTime + duration);
    gain.gain.setValueAtTime(volume, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(.001, audioContext.currentTime + duration);
    oscillator.connect(gain).connect(audioContext.destination); oscillator.start(); oscillator.stop(audioContext.currentTime + duration);
  } catch (_) { /* Audio is optional. */ }
}
function soundDrop() { tone({ frequency: 260, end: 170, duration: .09, type: 'triangle' }); }
function soundBounce() { tone({ frequency: 145, end: 110, duration: .05, volume: .015 }); }
function soundMerge(level) {
  tone({ frequency: 360 + level * 50, end: 570 + level * 55, duration: .16, volume: .04, type: 'triangle' });
  setTimeout(() => tone({ frequency: 550 + level * 52, end: 690 + level * 60, duration: .12, volume: .025 }), 45);
}
function soundGameOver() { tone({ frequency: 180, end: 75, duration: .35, volume: .06, type: 'sawtooth' }); }

function drawCat(cat, x, y, r, context = ctx, alpha = 1) {
  const [, color, dark] = cats[cat.level];
  context.save(); context.globalAlpha = alpha; context.translate(x, y); context.rotate(cat.angle || 0);
  const squash = cat.squash || 0;
  context.scale(1 + squash, 1 - squash * .65);
  const ear = r * .63;
  context.lineJoin = 'round'; context.strokeStyle = '#5b3146'; context.lineWidth = Math.max(2, r * .075);
  context.fillStyle = color;
  context.beginPath(); context.moveTo(-r * .58, -r * .36); context.lineTo(-ear, -r * .92); context.lineTo(-r * .1, -r * .62);
  context.arc(0, 0, r * .72, 0, Math.PI * 2); context.moveTo(r * .1, -r * .62); context.lineTo(ear, -r * .92); context.lineTo(r * .58, -r * .36);
  context.closePath(); context.fill(); context.stroke();
  context.fillStyle = '#f5abb9'; context.beginPath(); context.arc(-r * .31, -r * .08, r * .1, 0, 7); context.arc(r * .31, -r * .08, r * .1, 0, 7); context.fill();
  context.fillStyle = dark; context.beginPath(); context.arc(-r * .27, -r * .08, r * .07, 0, 7); context.arc(r * .27, -r * .08, r * .07, 0, 7); context.fill();
  context.beginPath(); context.arc(0, r * .14, r * .075, 0, 7); context.fill();
  context.strokeStyle = dark; context.lineWidth = Math.max(1.5, r * .035); context.lineCap = 'round'; context.beginPath();
  context.moveTo(0, r * .19); context.quadraticCurveTo(-r * .12, r * .31, -r * .23, r * .18);
  context.moveTo(0, r * .19); context.quadraticCurveTo(r * .12, r * .31, r * .23, r * .18); context.stroke();
  if (cat.level === 2 || cat.level === 5) { context.fillStyle = '#a65545'; context.beginPath(); context.ellipse(-r * .5, -r * .25, r * .16, r * .1, -.5, 0, 7); context.ellipse(r * .5, r * .2, r * .13, r * .08, .4, 0, 7); context.fill(); }
  if (cat.level === 3) { context.fillStyle = '#f4e6d8'; context.beginPath(); context.ellipse(0, r * .4, r * .4, r * .25, 0, 0, 7); context.fill(); }
  if (cat.level >= 7) { context.fillStyle = '#fff'; context.globalAlpha = alpha * .88; context.beginPath(); context.arc(-r * .25, -r * .39, r * .08, 0, 7); context.arc(r * .37, -r * .29, r * .05, 0, 7); context.fill(); }
  context.restore();
}

function drawPreview() { pctx.clearRect(0, 0, 58, 58); drawCat({ level: nextLevel }, 29, 31, radii[nextLevel] * .55, pctx); }
function announce(message) { toast.innerHTML = `<span>${message}</span>`; toast.classList.remove('show'); void toast.offsetWidth; toast.classList.add('show'); }

function drop() {
  if (!running) return;
  if (!started) { started = true; ready.classList.add('gone'); announce('Purrfect!'); }
  const x = Math.max(radii[nextLevel] + 4, Math.min(W - radii[nextLevel] - 4, dropX));
  bodies.push(circle(nextLevel, x, 43));
  particles.push({ x, y: 42, vx: 0, vy: 0, life: .55, color: '#fff', kind: 'ring' });
  nextLevel = Math.floor(Math.random() * 3); drawPreview(); soundDrop();
}

function merge(a, b) {
  const level = a.level; if (level >= cats.length - 1) return;
  const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
  bodies = bodies.filter(item => item !== a && item !== b);
  const upgraded = circle(level + 1, x, y, (a.vx + b.vx) / 4, (a.vy + b.vy) / 4);
  upgraded.squash = .24; upgraded.angle = (a.angle + b.angle) / 2; upgraded.av = (a.av + b.av) / 2; bodies.push(upgraded);
  const now = performance.now(); combo = now - lastMerge < 1600 ? Math.min(5, combo + 1) : 1; lastMerge = now;
  const gain = (level + 1) * 10 * combo; score += gain; scoreEl.textContent = score;
  if (score > best) { best = score; localStorage.setItem('purrfect-best', best); bestEl.textContent = best; }
  updateCombo(); labels.push({ x, y: y - radii[level], text: `+${gain}`, life: 1 });
  particles.push({ x, y, vx: 0, vy: 0, life: .9, color: '#fff5a8', kind: 'flash' });
  for (let i = 0; i < 24; i++) particles.push({ x, y, vx: (Math.random() - .5) * 7, vy: (Math.random() - .9) * 7, life: 1, color: i % 3 ? cats[level + 1][1] : '#fff6a5', kind: 'spark' });
  if (combo > 1) announce(`${combo}x ZOOMIES!`); else announce(cats[level + 1][0] + '!');
  soundMerge(level);
}

function updateCombo() {
  document.querySelectorAll('.combo-pips i').forEach((pip, i) => pip.classList.toggle('on', i < combo));
  document.querySelector('#comboText').textContent = combo > 1 ? `${combo}x zoomies!` : 'ready to pounce';
}

function physics() {
  for (const cat of bodies) {
    cat.vy += .2; cat.x += cat.vx; cat.y += cat.vy; cat.vx *= .997; cat.vy *= .997; cat.angle += cat.av; cat.av *= .992; cat.squash *= .82;
    if (cat.x - cat.r < 0 || cat.x + cat.r > W) { cat.x = cat.x - cat.r < 0 ? cat.r : W - cat.r; cat.vx *= -.52; cat.av += cat.vy * .003; cat.squash = .08; soundBounce(); }
    if (cat.y + cat.r > H) { cat.y = H - cat.r; cat.vy *= -.42; cat.vx *= .88; cat.av += cat.vx * .008; cat.squash = .12; if (Math.abs(cat.vy) > 1.2) soundBounce(); }
  }
  let pendingMerge = null;
  collisionLoop: for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
    const a = bodies[i], b = bodies[j], dx = b.x - a.x, dy = b.y - a.y, distance = Math.hypot(dx, dy) || .1, min = a.r + b.r;
    if (distance >= min) continue;
    // Merges are collected first and applied after this collision pass. This keeps
    // the physics array stable and makes every same-type contact merge reliably.
    if (a.level === b.level && performance.now() - Math.max(a.born, b.born) > 30) { pendingMerge = { a, b }; break collisionLoop; }
    const nx = dx / distance, ny = dy / distance, overlap = (min - distance) * .52;
    a.x -= nx * overlap; a.y -= ny * overlap; b.x += nx * overlap; b.y += ny * overlap;
    const relativeSpeed = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (relativeSpeed < 0) {
      const impulse = -relativeSpeed * .58;
      a.vx -= impulse * nx; a.vy -= impulse * ny; b.vx += impulse * nx; b.vy += impulse * ny;
      const tangent = (b.vx - a.vx) * -ny + (b.vy - a.vy) * nx;
      const friction = Math.max(-.16, Math.min(.16, tangent * .08));
      a.vx += friction * ny; a.vy -= friction * nx; b.vx -= friction * ny; b.vy += friction * nx;
      a.av -= tangent * .0025; b.av += tangent * .0025;
      a.squash = Math.max(a.squash, .045); b.squash = Math.max(b.squash, .045);
    }
  }
  if (pendingMerge) { merge(pendingMerge.a, pendingMerge.b); return; }
  const blockedAtTop = bodies.length >= 8 && bodies.some(cat => cat.y - cat.r < 86 && Math.abs(cat.vy) < .55 && performance.now() - cat.born > 1100);
  if (blockedAtTop && !dangerSince) dangerSince = performance.now();
  if (!blockedAtTop) dangerSince = 0;
  if (started && dangerSince && performance.now() - dangerSince > 1250) {
    running = false; document.querySelector('#finalScore').textContent = score; over.classList.remove('hidden'); soundGameOver();
  }
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,255,255,.34)'; ctx.fillRect(0, 0, W, 4);
  ctx.fillStyle = '#a3446b'; ctx.fillRect(0, 68, W, 3);
  if (running) { ctx.setLineDash([5, 6]); ctx.strokeStyle = '#813d60'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(dropX, 24); ctx.lineTo(dropX, H); ctx.stroke(); ctx.setLineDash([]); drawCat({ level: nextLevel }, dropX, 42, radii[nextLevel], ctx, .9); }
  for (const cat of bodies) drawCat(cat, cat.x, cat.y, cat.r);
  for (const particle of particles) {
    particle.x += particle.vx; particle.y += particle.vy; particle.vy += particle.kind === 'spark' ? .14 : 0; particle.life -= particle.kind === 'spark' ? .035 : .04;
    // A canvas arc cannot receive a negative radius. Expired particles used to
    // throw here after the first merge and halt the requestAnimationFrame loop.
    if (particle.life <= 0) continue;
    ctx.save(); ctx.globalAlpha = Math.max(0, particle.life); ctx.strokeStyle = particle.color; ctx.fillStyle = particle.color;
    if (particle.kind === 'ring') { ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(particle.x, particle.y, (1 - particle.life) * 36, 0, 7); ctx.stroke(); }
    else if (particle.kind === 'flash') { ctx.globalAlpha = Math.max(0, particle.life) * .65; ctx.beginPath(); ctx.arc(particle.x, particle.y, (1 - particle.life) * 85, 0, 7); ctx.fill(); }
    else { ctx.beginPath(); ctx.arc(particle.x, particle.y, Math.max(.1, 3.5 * particle.life), 0, 7); ctx.fill(); } ctx.restore();
  }
  particles = particles.filter(particle => particle.life > 0);
  for (const label of labels) { label.y -= .55; label.life -= .025; ctx.save(); ctx.globalAlpha = label.life; ctx.font = '900 18px Nunito, sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = '#fff'; ctx.strokeText(label.text, label.x, label.y); ctx.fillStyle = '#923f67'; ctx.fillText(label.text, label.x, label.y); ctx.restore(); }
  labels = labels.filter(label => label.life > 0);
}

function loop() { if (running) physics(); draw(); requestAnimationFrame(loop); }
function moveDropGuide(event) { const rect = canvas.getBoundingClientRect(); dropX = Math.max(radii[nextLevel] + 2, Math.min(rect.width - radii[nextLevel] - 2, event.clientX - rect.left)); }
canvas.addEventListener('pointermove', event => { if (dragging) moveDropGuide(event); });
canvas.addEventListener('pointerdown', event => { if (!running) return; event.preventDefault(); dragging = true; canvas.setPointerCapture?.(event.pointerId); moveDropGuide(event); });
canvas.addEventListener('pointerup', event => { if (!dragging) return; moveDropGuide(event); dragging = false; canvas.releasePointerCapture?.(event.pointerId); drop(); });
canvas.addEventListener('pointercancel', () => { dragging = false; });
document.querySelector('#restartButton').onclick = reset;
document.querySelector('#newGameButton').onclick = reset;
soundButton.onclick = () => { sound = !sound; soundButton.textContent = sound ? '♫' : '×'; };
drawPreview(); loop();

if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./service-worker.js').catch(() => {});
