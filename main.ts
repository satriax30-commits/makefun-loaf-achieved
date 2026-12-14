// "Loaf Achieved" — make.fun image bounty entry.
//
// A tiny, earnest kitchen robot, dusted in flour, proudly hoists a
// hilariously lopsided sourdough loaf that leans like it might slide off
// the board. One focal point (robot + sliding loaf), warm golden kitchen
// light, flat-shaded 3D-animation-film style. Drawn entirely in code —
// no image assets, no randomness, no clock, no network — so every run
// writes the same bytes.
//
// Node 22, standard library only. Run it with:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

// ---------------------------------------------------------------- canvas --

const W = 1024;
const H = 1024;
const img = new Uint8ClampedArray(W * H * 3);

const clamp = (v: number, lo: number, hi: number): number =>
  v < lo ? lo : v > hi ? hi : v;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

// Seeded generator (mulberry32). Deterministic by construction; the image
// never changes between runs.
function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261214);

// Blend one pixel toward a colour (alpha 0..1).
function px(x: number, y: number, r: number, g: number, b: number, a = 1): void {
  const ix = x | 0;
  const iy = y | 0;
  if (ix < 0 || iy < 0 || ix >= W || iy >= H) return;
  const i = (iy * W + ix) * 3;
  if (a >= 1) {
    img[i] = r;
    img[i + 1] = g;
    img[i + 2] = b;
  } else {
    img[i] = img[i] + (r - img[i]) * a;
    img[i + 1] = img[i + 1] + (g - img[i + 1]) * a;
    img[i + 2] = img[i + 2] + (b - img[i + 2]) * a;
  }
}

// Add light to one pixel (additive glow), clamped.
function addPx(x: number, y: number, r: number, g: number, b: number, a = 1): void {
  const ix = x | 0;
  const iy = y | 0;
  if (ix < 0 || iy < 0 || ix >= W || iy >= H) return;
  const i = (iy * W + ix) * 3;
  img[i] = clamp(img[i] + r * a, 0, 255);
  img[i + 1] = clamp(img[i + 1] + g * a, 0, 255);
  img[i + 2] = clamp(img[i + 2] + b * a, 0, 255);
}

// ---------------------------------------------------------------- shapes --

type RGB = [number, number, number];

// Filled disc with a half-pixel soft edge.
function disc(
  cx: number,
  cy: number,
  rad: number,
  c: RGB,
  a = 1,
  additive = false,
): void {
  const x0 = Math.max(0, Math.floor(cx - rad - 1));
  const x1 = Math.min(W - 1, Math.ceil(cx + rad + 1));
  const y0 = Math.max(0, Math.floor(cy - rad - 1));
  const y1 = Math.min(H - 1, Math.ceil(cy + rad + 1));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const edge = clamp(rad + 0.5 - d, 0, 1) * a;
      if (edge <= 0) continue;
      if (additive) addPx(x, y, c[0], c[1], c[2], edge);
      else px(x, y, c[0], c[1], c[2], edge);
    }
  }
}

// Additive radial glow: colour fades with the square of the distance.
function glow(cx: number, cy: number, rad: number, c: RGB, strength = 1): void {
  const x0 = Math.max(0, Math.floor(cx - rad));
  const x1 = Math.min(W - 1, Math.ceil(cx + rad));
  const y0 = Math.max(0, Math.floor(cy - rad));
  const y1 = Math.min(H - 1, Math.ceil(cy + rad));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / rad;
      if (d >= 1) continue;
      const fall = (1 - d) * (1 - d);
      addPx(x, y, c[0], c[1], c[2], fall * strength);
    }
  }
}

// Even-odd scanline fill for any polygon.
function fillPoly(pts: [number, number][], c: RGB, a = 1, additive = false): void {
  let minX = W;
  let maxX = -1;
  let minY = H;
  let maxY = -1;
  for (const [x, y] of pts) {
    minX = Math.min(minX, Math.floor(x));
    maxX = Math.max(maxX, Math.ceil(x));
    minY = Math.min(minY, Math.floor(y));
    maxY = Math.max(maxY, Math.ceil(y));
  }
  minX = clamp(minX, 0, W - 1);
  maxX = clamp(maxX, 0, W - 1);
  minY = clamp(minY, 0, H - 1);
  maxY = clamp(maxY, 0, H - 1);
  const n = pts.length;
  for (let y = minY; y <= maxY; y++) {
    const yc = y + 0.5;
    const xs: number[] = [];
    for (let i = 0; i < n; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[(i + 1) % n];
      if ((y0 <= yc && y1 > yc) || (y1 <= yc && y0 > yc)) {
        xs.push(x0 + ((yc - y0) / (y1 - y0)) * (x1 - x0));
      }
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.max(minX, Math.ceil(xs[k] - 0.5));
      const xb = Math.min(maxX, Math.floor(xs[k + 1] - 0.5));
      for (let x = xa; x <= xb; x++) {
        if (additive) addPx(x, y, c[0], c[1], c[2], a);
        else px(x, y, c[0], c[1], c[2], a);
      }
    }
  }
}

// Thick line with soft round caps, from the point-to-segment distance.
function thickLine(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  w: number,
  c: RGB,
  a = 1,
  additive = false,
): void {
  const pad = w / 2 + 1;
  const bx0 = Math.max(0, Math.floor(Math.min(x0, x1) - pad));
  const bx1 = Math.min(W - 1, Math.ceil(Math.max(x0, x1) + pad));
  const by0 = Math.max(0, Math.floor(Math.min(y0, y1) - pad));
  const by1 = Math.min(H - 1, Math.ceil(Math.max(y0, y1) + pad));
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy || 1;
  for (let y = by0; y <= by1; y++) {
    for (let x = bx0; x <= bx1; x++) {
      const cx = x + 0.5;
      const cy = y + 0.5;
      let t = ((cx - x0) * dx + (cy - y0) * dy) / len2;
      t = clamp(t, 0, 1);
      const d = Math.hypot(cx - (x0 + dx * t), cy - (y0 + dy * t));
      const edge = clamp(w / 2 + 0.5 - d, 0, 1) * a;
      if (edge <= 0) continue;
      if (additive) addPx(x, y, c[0], c[1], c[2], edge);
      else px(x, y, c[0], c[1], c[2], edge);
    }
  }
}

// Axis-aligned rectangle with softly rounded corners, filled.
function roundRect(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  c: RGB,
  a = 1,
): void {
  fillPoly(
    [
      [x + r, y],
      [x + w - r, y],
      [x + w, y + r],
      [x + w, y + h - r],
      [x + w - r, y + h],
      [x + r, y + h],
      [x, y + h - r],
      [x, y + r],
    ],
    c,
    a,
  );
  disc(x + r, y + r, r, c, a);
  disc(x + w - r, y + r, r, c, a);
  disc(x + r, y + h - r, r, c, a);
  disc(x + w - r, y + h - r, r, c, a);
}

// Filled ellipse, optionally rotated (angle in radians), soft edge.
function ellipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  c: RGB,
  a = 1,
  ang = 0,
  additive = false,
): void {
  const cos = Math.cos(ang);
  const sin = Math.sin(ang);
  const rad = Math.max(rx, ry) + 1;
  const x0 = Math.max(0, Math.floor(cx - rad));
  const x1 = Math.min(W - 1, Math.ceil(cx + rad));
  const y0 = Math.max(0, Math.floor(cy - rad));
  const y1 = Math.min(H - 1, Math.ceil(cy + rad));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const u = (dx * cos + dy * sin) / rx;
      const v = (-dx * sin + dy * cos) / ry;
      const d = Math.hypot(u, v);
      const edge = clamp((1 - d) * 5 + 0.5, 0, 1) * a;
      if (edge <= 0) continue;
      if (additive) addPx(x, y, c[0], c[1], c[2], edge);
      else px(x, y, c[0], c[1], c[2], edge);
    }
  }
}

// Rotate a point around a centre.
function rot(x: number, y: number, cx: number, cy: number, ang: number): [number, number] {
  const cos = Math.cos(ang);
  const sin = Math.sin(ang);
  const dx = x - cx;
  const dy = y - cy;
  return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
}

// An arc drawn as short thick-line segments.
function arc(
  cx: number,
  cy: number,
  r: number,
  a0: number,
  a1: number,
  w: number,
  c: RGB,
  a = 1,
): void {
  const steps = 24;
  let px0 = cx + Math.cos(a0) * r;
  let py0 = cy + Math.sin(a0) * r;
  for (let s = 1; s <= steps; s++) {
    const t = a0 + ((a1 - a0) * s) / steps;
    const x1 = cx + Math.cos(t) * r;
    const y1 = cy + Math.sin(t) * r;
    thickLine(px0, py0, x1, y1, w, c, a);
    px0 = x1;
    py0 = y1;
  }
}

// A soft irregular flour smudge: a cluster of small white discs.
function flourSmudge(cx: number, cy: number, r: number, a = 0.85): void {
  const FLOUR: RGB = [255, 253, 244];
  disc(cx, cy, r * 0.62, FLOUR, a);
  for (let k = 0; k < 7; k++) {
    const ang = rand() * Math.PI * 2;
    const d = rand() * r * 0.75;
    disc(
      cx + Math.cos(ang) * d,
      cy + Math.sin(ang) * d * 0.7,
      r * (0.2 + rand() * 0.28),
      FLOUR,
      a * (0.7 + rand() * 0.3),
    );
  }
  for (let k = 0; k < 5; k++) {
    disc(cx + (rand() - 0.5) * r * 2.4, cy + (rand() - 0.5) * r * 1.6, 1.5 + rand() * 2, FLOUR, 0.8);
  }
}

// ---------------------------------------------------------------- scene ---

// Palette: warm cream kitchen, golden light, terracotta apron, amber eye.
const WALL_TOP: RGB = [251, 233, 200];
const WALL_BOT: RGB = [240, 203, 156];
const WOOD: RGB = [164, 113, 62];
const WOOD_DK: RGB = [138, 90, 46];
const WOOD_LT: RGB = [192, 138, 78];
const METAL: RGB = [244, 234, 214];
const METAL_SH: RGB = [220, 199, 164];
const METAL_LN: RGB = [184, 155, 114];
const COPPER: RGB = [201, 123, 61];
const COPPER_DK: RGB = [154, 90, 40];
const APRON: RGB = [198, 93, 59];
const APRON_DK: RGB = [168, 74, 46];
const CRUST: RGB = [192, 122, 46];
const CRUST_DK: RGB = [143, 82, 32];
const CRUST_LT: RGB = [235, 192, 124];
const BOARD: RGB = [185, 138, 82];
const BOARD_DK: RGB = [138, 95, 51];
const EYE: RGB = [255, 178, 46];
const EYE_CORE: RGB = [255, 233, 168];
const FLOUR: RGB = [255, 253, 244];
const BROWN_LN: RGB = [138, 90, 46];

// 1. Wall: vertical warm gradient, golden light washing in from the top-left.
for (let y = 0; y < H; y++) {
  const t = y / (H - 1);
  const r = lerp(WALL_TOP[0], WALL_BOT[0], t);
  const g = lerp(WALL_TOP[1], WALL_BOT[1], t);
  const b = lerp(WALL_TOP[2], WALL_BOT[2], t);
  for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3;
    img[i] = r;
    img[i + 1] = g;
    img[i + 2] = b;
  }
}
glow(230, 170, 420, [255, 227, 160], 0.5);
glow(830, 120, 260, [255, 240, 200], 0.3);

// 2. Wooden counter: warm planks from y=780 down, with a bright top edge.
for (let y = 780; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3;
    img[i] = WOOD[0];
    img[i + 1] = WOOD[1];
    img[i + 2] = WOOD[2];
  }
}
thickLine(0, 780, W, 780, 5, WOOD_LT, 0.9);
thickLine(0, 782, W, 782, 2, WOOD_DK, 0.5);
thickLine(0, 862, W, 862, 3, WOOD_DK, 0.55);
thickLine(0, 942, W, 942, 3, WOOD_DK, 0.55);
thickLine(210, 780, 210, 862, 3, WOOD_DK, 0.4);
thickLine(760, 862, 760, H, 3, WOOD_DK, 0.4);
thickLine(430, 942, 430, H, 3, WOOD_DK, 0.4);

// 3. A small flour sack tipped over on the right of the counter, mouth
//    open, flour spilled beside it. Nothing else on the counter — the
//    table stays clean so the robot and the loaf keep the focus.
const SACK: RGB = [224, 200, 154];
const SACK_DK: RGB = [193, 164, 116];
const SACK_TIE: RGB = [150, 112, 70];
// Sack body, lying on its side, tilted.
ellipse(806, 800, 64, 30, SACK, 1, 0.18);
ellipse(806, 808, 56, 20, SACK_DK, 0.5, 0.18);
ellipse(780, 788, 30, 14, [236, 216, 176], 0.6, 0.18);
// Gathered neck at the mouth (left end) with a tied band.
disc(748, 792, 13, SACK_DK);
thickLine(754, 780, 746, 804, 6, SACK_TIE);
thickLine(758, 784, 752, 800, 3, [120, 88, 52]);
// Spilled flour trailing from the mouth, plus a few stray dust dots.
flourSmudge(730, 808, 16, 0.9);
ellipse(716, 812, 30, 7, FLOUR, 0.85);
for (let k = 0; k < 8; k++) {
  disc(690 + rand() * 90, 800 + rand() * 16, 1.5 + rand() * 2, FLOUR, 0.8);
}
for (let k = 0; k < 5; k++) {
  disc(830 + rand() * 60, 806 + rand() * 12, 1.5 + rand() * 2, FLOUR, 0.8);
}

// 4. Soft shadow under the robot on the counter.
ellipse(512, 802, 132, 16, [90, 58, 28], 0.28);

// 5. Arms first (behind the board): long capsule arms reaching up, elbows
//    bent, ending in round ball mitts — no fingers, ever.
const ARM_L: [number, number][] = [
  [452, 652],
  [398, 520],
  [362, 330],
];
const ARM_R: [number, number][] = [
  [572, 652],
  [626, 520],
  [638, 392],
];
for (const arm of [ARM_L, ARM_R]) {
  for (let s = 0; s + 1 < arm.length; s++) {
    thickLine(arm[s][0], arm[s][1], arm[s + 1][0], arm[s + 1][1], 30, METAL);
    thickLine(arm[s][0], arm[s][1], arm[s + 1][0], arm[s + 1][1], 30, METAL_SH, 0.25);
  }
  // Copper cuff at the wrist.
  const [wx, wy] = arm[arm.length - 1];
  disc(wx, wy, 17, COPPER);
  disc(wx, wy, 11, COPPER_DK, 0.5);
}
// Shoulder joints.
disc(452, 652, 22, METAL);
disc(572, 652, 22, METAL);
disc(452, 652, 14, METAL_SH, 0.6);
disc(572, 652, 14, METAL_SH, 0.6);

// 6. Legs and feet.
roundRect(462, 736, 34, 52, 12, METAL_SH);
roundRect(528, 736, 34, 52, 12, METAL_SH);
roundRect(452, 772, 54, 28, 13, COPPER_DK);
roundRect(518, 772, 54, 28, 13, COPPER_DK);

// 7. Body: rounded torso, ivory metal with a warm shaded side.
roundRect(430, 618, 164, 132, 42, METAL);
ellipse(560, 690, 46, 62, METAL_SH, 0.35);
ellipse(462, 660, 34, 44, [255, 248, 232], 0.5);
// Copper rivets.
disc(462, 640, 5, COPPER);
disc(562, 640, 5, COPPER);

// 8. Apron: terracotta, straps over the shoulders, a pocket, and plenty
//    of flour — this robot has clearly lost a fight with a bag of flour.
fillPoly(
  [
    [452, 648],
    [572, 648],
    [584, 750],
    [440, 750],
  ],
  APRON,
);
thickLine(462, 648, 452, 620, 12, APRON_DK);
thickLine(562, 648, 572, 620, 12, APRON_DK);
roundRect(486, 690, 52, 40, 8, [217, 115, 79]);
thickLine(486, 700, 538, 700, 3, APRON_DK, 0.7);
flourSmudge(512, 712, 22, 0.9);
flourSmudge(462, 668, 12, 0.85);
flourSmudge(566, 730, 14, 0.85);
flourSmudge(540, 656, 9, 0.8);

// 9. Head: big friendly dome. The chef hat sits on top, flopped and
//    flour-dusted; the face carries one big glowing eye, squinting with
//    pride, a small proud smile and flour smudges.
disc(512, 548, 96, METAL);
ellipse(560, 560, 52, 66, METAL_SH, 0.3);
ellipse(468, 520, 40, 48, [255, 248, 232], 0.45);
// Chef hat: band + three floppy puffs, tilted a touch to the left.
roundRect(428, 452, 168, 26, 12, FLOUR);
disc(456, 434, 36, FLOUR);
disc(512, 420, 42, FLOUR);
disc(568, 434, 36, FLOUR);
disc(456, 440, 30, [238, 232, 214], 0.5);
disc(512, 428, 34, [238, 232, 214], 0.5);
disc(568, 440, 30, [238, 232, 214], 0.5);
flourSmudge(512, 414, 12, 0.7);
flourSmudge(560, 428, 9, 0.7);
// Blush cheeks, soft.
disc(452, 586, 17, [242, 165, 140], 0.55);
disc(572, 586, 17, [242, 165, 140], 0.55);
// The one glowing eye, squinting with pride: bright amber, upper lid
// lowered in a proud half-close, a glint, two tiny lashes at the corner.
glow(512, 548, 72, EYE, 0.75);
ellipse(512, 548, 38, 26, EYE);
ellipse(512, 553, 22, 14, EYE_CORE);
ellipse(512, 530, 40, 18, METAL); // lid covering the top of the eye
arc(512, 546, 37, Math.PI * 1.08, Math.PI * 1.92, 4, METAL_LN);
disc(500, 554, 5, [255, 255, 255], 0.95);
thickLine(546, 540, 556, 532, 3, METAL_LN);
thickLine(548, 550, 558, 546, 3, METAL_LN);
// One proud raised eyebrow.
arc(512, 512, 44, Math.PI * 1.15, Math.PI * 1.85, 5, BROWN_LN);
// Small proud smile.
arc(512, 592, 26, Math.PI * 0.18, Math.PI * 0.82, 4, BROWN_LN);
// Flour smudges on the face: forehead and cheek.
flourSmudge(462, 500, 13, 0.85);
flourSmudge(566, 516, 10, 0.8);
flourSmudge(548, 606, 8, 0.75);

// 10. The board: a wooden peel held overhead, tilted so its right end
//     droops — the loaf is about to slide off that low edge.
const BANG = 0.35; // ~20 degrees, right side down
const BCX = 515;
const BCY = 360;
const boardCorners: [number, number][] = [
  rot(BCX - 180, BCY - 20, BCX, BCY, BANG),
  rot(BCX + 180, BCY - 20, BCX, BCY, BANG),
  rot(BCX + 180, BCY + 20, BCX, BCY, BANG),
  rot(BCX - 180, BCY + 20, BCX, BCY, BANG),
];
fillPoly(boardCorners, BOARD);
thickLine(boardCorners[2][0], boardCorners[2][1], boardCorners[3][0], boardCorners[3][1], 4, BOARD_DK, 0.8);
thickLine(boardCorners[0][0], boardCorners[0][1], boardCorners[1][0], boardCorners[1][1], 3, [214, 168, 110], 0.8);
// Ball mitts gripping the board's underside (drawn over the board edge).
disc(362, 330, 19, METAL);
disc(362, 330, 12, METAL_SH, 0.6);
disc(638, 392, 19, METAL);
disc(638, 392, 12, METAL_SH, 0.6);

// 11. The loaf: a big lopsided sourdough, slid toward the board's low
//     right edge so its end overhangs into the air. Golden crust, scoring
//     slashes, flour dust on top.
const LAX = 606;
const LAY = 300;
ellipse(LAX, LAY, 156, 84, CRUST, 1, BANG);
ellipse(LAX - 8, LAY + 10, 150, 76, CRUST_DK, 0.35, BANG);
ellipse(LAX - 20, LAY - 18, 120, 52, CRUST_LT, 0.5, BANG);
// Scoring slashes, following the loaf's tilt.
for (const t of [-0.45, 0, 0.45]) {
  const sx = LAX + t * 190;
  const sy = LAY - 26 + Math.abs(t) * 14;
  const ex = sx + 34;
  const ey = sy + 44;
  const [rx0, ry0] = rot(sx, sy, LAX, LAY, BANG);
  const [rx1, ry1] = rot(ex, ey, LAX, LAY, BANG);
  thickLine(rx0, ry0, rx1, ry1, 7, [240, 205, 140], 0.9);
}
// Flour dust on the loaf's top.
flourSmudge(LAX - 40, LAY - 52, 16, 0.8);
flourSmudge(LAX + 55, LAY - 58, 12, 0.75);
flourSmudge(LAX + 105, LAY - 30, 10, 0.7);

// 12. The punchline puff: a little flour cloud bursting off the loaf's
//     low edge as it slides, with crumbs trailing down.
disc(760, 350, 28, FLOUR, 0.95);
disc(728, 330, 19, FLOUR, 0.95);
disc(786, 326, 17, FLOUR, 0.95);
disc(746, 372, 14, FLOUR, 0.9);
for (let k = 0; k < 10; k++) {
  disc(716 + rand() * 116, 348 + rand() * 64, 1.5 + rand() * 2.5, FLOUR, 0.85);
}
// A few flour motes drifting in the golden light.
for (let m = 0; m < 42; m++) {
  const mx = 120 + rand() * 780;
  const my = 90 + rand() * 620;
  disc(mx, my, 1 + rand() * 2, rand() < 0.5 ? FLOUR : [255, 220, 150], 0.35 + rand() * 0.45);
}

// 13. Warm vignette: gentle darkening at the corners so the eye stays on
//     the robot and the loaf.
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const dx = (x + 0.5 - W / 2) / (W / 2);
    const dy = (y + 0.5 - H / 2) / (H / 2);
    const d = Math.sqrt(dx * dx + dy * dy);
    const f = d <= 0.78 ? 1 : 1 - (d - 0.78) * 0.4;
    if (f < 1) {
      const i = (y * W + x) * 3;
      img[i] *= f;
      img[i + 1] *= f;
      img[i + 2] *= f;
    }
  }
}

// ---------------------------------------------------------------- PNG ------

// CRC-32 (IEEE) over a buffer, table built once.
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

// Per-row PNG filter choice: for each row, try None, Sub, Up, Average and
// Paeth, keep the one whose filtered bytes sum smallest in magnitude.
// (Row 0 has no row above it, so Up/Average/Paeth fall back to None/Sub.)
function filteredRows(): Buffer {
  const stride = W * 3;
  const rows = Buffer.alloc((stride + 1) * H);
  const prev = Buffer.alloc(stride);
  const cur = Buffer.from(img);
  for (let y = 0; y < H; y++) {
    const row = cur.subarray(y * stride, (y + 1) * stride);
    const variants: Buffer[] = [];
    for (let f = 0; f <= 4; f++) {
      const v = Buffer.alloc(stride);
      for (let x = 0; x < stride; x++) {
        const a = x >= 3 ? row[x - 3] : 0;
        const b = y > 0 ? prev[x] : 0;
        const c = y > 0 && x >= 3 ? prev[x - 3] : 0;
        let pred = 0;
        if (f === 1) pred = a;
        else if (f === 2) pred = b;
        else if (f === 3) pred = (a + b) >> 1;
        else if (f === 4) {
          const p = a + b - c;
          const pa = Math.abs(p - a);
          const pb = Math.abs(p - b);
          const pc = Math.abs(p - c);
          pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        }
        v[x] = (row[x] - pred) & 0xff;
      }
      variants.push(v);
    }
    let best = 0;
    let bestScore = Infinity;
    for (let f = 0; f <= 4; f++) {
      let score = 0;
      const v = variants[f];
      for (let x = 0; x < stride; x++) {
        const s = v[x] > 127 ? v[x] - 256 : v[x];
        score += s < 0 ? -s : s;
      }
      if (score < bestScore) {
        bestScore = score;
        best = f;
      }
    }
    const outOff = y * (stride + 1);
    rows[outOff] = best;
    variants[best].copy(rows, outOff + 1);
    row.copy(prev);
  }
  return rows;
}

function encodePng(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const idat = deflateSync(filteredRows(), { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------------ run ---

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'entry.png'), encodePng());
