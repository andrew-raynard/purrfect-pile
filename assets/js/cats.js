// Cat breeds and how to draw them. Everything is drawn with canvas paths,
// in units of the cat's radius, so the same art works at any size.

export const OUTLINE = '#5b3146';
const BLUSH = 'rgba(255, 128, 160, 0.45)';

export const CATS = [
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
export const MAX_LEVEL = CATS.length - 1;

// One ear, in units of the radius (the other is mirrored). The physics
// uses the same triangle, so the hitbox matches what you see.
export const EAR = [[0.88, -0.28], [0.8, -1.06], [0.24, -0.86]];
// The visible head is slightly smaller than r; the cloud cat's fluff is bigger.
export const headRadius = level => (level === 7 ? 1.0 : 0.96);

export const TAU = Math.PI * 2;

export function drawCat(g, level, x, y, r, opts = {}) {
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
    g.moveTo(side * EAR[0][0], EAR[0][1]);
    g.lineTo(side * EAR[1][0], EAR[1][1]);
    g.lineTo(side * EAR[2][0], EAR[2][1]);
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

export function sparkle(g, x, y, s, colour) {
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
