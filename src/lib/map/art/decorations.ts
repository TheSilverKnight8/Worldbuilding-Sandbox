import { ink, rng, wobble, type Pt, type Rng } from './ink';

// Decorations (Stage 8, Caleb: a compass rose, a scale bar and ships; placed anywhere by hand),
// drawn in code in the map's ink style (our own drawings; Nortantis's art was only looked at
// for what it has). Ships are seen from the side (the map is seen from the south) and face
// east; a mirrored one faces west.

export interface DecoColors {
  ink: string;
  /** The light parts (the light half of a compass point, a sail). */
  light: string;
  /** The dark half of a compass point. */
  dark: string;
  /** Colors for the painterly look (on the atlas they are ink and paper). */
  red: string;
  blue: string;
  gold: string;
  hull: string;
  sail: string;
}

export const ATLAS_DECO: DecoColors = { ink: '#3b2f22', light: '#efe5cc', dark: '#3b2f22', red: '#3b2f22', blue: '#efe5cc', gold: '#efe5cc', hull: '#ddcfae', sail: '#f1e8d0' };
export const PAINTERLY_DECO: DecoColors = { ink: '#3a2e22', light: '#f4ecd8', dark: '#3a2e22', red: '#a8432f', blue: '#2f5a7a', gold: '#c9a24a', hull: '#7a5232', sail: '#f1e8d2' };

const TAU = Math.PI * 2;
const dirOf = (a: number): Pt => [Math.sin(a), -Math.cos(a)]; // 0 = north, clockwise

function fillStroke(ctx: CanvasRenderingContext2D, pts: Pt[], fill: string | null, c: DecoColors, w: number, r: Rng) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  ctx.strokeStyle = c.ink;
  ink(ctx, [...pts, pts[0]], w, r, { taperStart: 0.02, taperEnd: 0.02, minFrac: 0.7 });
}

/** One point of a compass rose: a kite from the middle to its tip, split along its length, the left half dark. */
function point(ctx: CanvasRenderingContext2D, cx: number, cy: number, a: number, len: number, half: number, spread: number, dark: string, light: string, c: DecoColors, w: number, r: Rng) {
  const [dx, dy] = dirOf(a);
  const tip: Pt = [cx + dx * len, cy + dy * len];
  const [lx, ly] = dirOf(a - spread);
  const [rx, ry] = dirOf(a + spread);
  const left: Pt = [cx + lx * half, cy + ly * half];
  const right: Pt = [cx + rx * half, cy + ry * half];
  fillStroke(ctx, [[cx, cy], left, tip], dark, c, w, r);
  fillStroke(ctx, [[cx, cy], tip, right], light, c, w, r);
}

function circle(ctx: CanvasRenderingContext2D, cx: number, cy: number, rad: number, c: DecoColors, w: number, r: Rng, fill: string | null = null) {
  const pts: Pt[] = Array.from({ length: 73 }, (_, i) => [cx + Math.cos((i / 72) * TAU) * rad, cy + Math.sin((i / 72) * TAU) * rad]);
  if (fill) {
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, TAU);
    ctx.fillStyle = fill;
    ctx.fill();
  }
  ctx.strokeStyle = c.ink;
  ink(ctx, pts, w, r, { taperStart: 0.01, taperEnd: 0.01, minFrac: 0.75 });
}

function letter(ctx: CanvasRenderingContext2D, ch: string, x: number, y: number, px: number, c: DecoColors) {
  ctx.font = `400 ${px}px "IM Fell English SC", "IM Fell English", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = c.ink;
  ctx.fillText(ch, x, y);
}

/** The compass rose (Caleb's pick, design A of the samples): eight points in a ring of ticks, with N, E, S and W. Drawn in a W x W box; `U` sets the line weight. */
export function compassRose(ctx: CanvasRenderingContext2D, W: number, U: number, c: DecoColors, painterly: boolean) {
  const r = rng(7919);
  const cx = W / 2;
  const cy = W / 2;
  const R = W * 0.4;
  const thick = U * 0.022;
  const thin = U * 0.012;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  circle(ctx, cx, cy, R * 0.64, c, thin, r, c.light);
  circle(ctx, cx, cy, R * 0.58, c, thin, r);
  for (let k = 0; k < 32; k++) {
    const [dx, dy] = dirOf((k / 32) * TAU);
    const a = R * 0.58;
    const b = R * (k % 4 === 0 ? 0.64 : 0.61);
    ctx.strokeStyle = c.ink;
    ink(ctx, [[cx + dx * a, cy + dy * a], [cx + dx * b, cy + dy * b]], thin, r, { taperStart: 0.01, taperEnd: 0.01 });
  }
  for (let k = 0; k < 4; k++) point(ctx, cx, cy, (k / 4) * TAU + TAU / 8, R * 0.7, R * 0.1, TAU / 8, painterly ? c.gold : c.dark, c.light, c, thin, r);
  for (let k = 0; k < 4; k++) point(ctx, cx, cy, (k / 4) * TAU, R * 1.02, R * 0.15, TAU / 8, painterly ? [c.red, c.blue][k % 2] : c.dark, c.light, c, thick, r);
  circle(ctx, cx, cy, R * 0.05, c, thin, r, c.light);
  'NESW'.split('').forEach((ch, k) => {
    const [dx, dy] = dirOf((k / 4) * TAU);
    letter(ctx, ch, cx + dx * R * 1.16, cy + dy * R * 1.16, R * 0.2, c);
  });
}

// ---------------------------------------------------------------- ships

/** A sail hanging from a yard at (x0..x1, y0) down to y1, bellied toward the bow (east). */
function squareSail(ctx: CanvasRenderingContext2D, x0: number, x1: number, y0: number, y1: number, fill: string, stripes: string | null, c: DecoColors, w: number, r: Rng) {
  const belly = (x1 - x0) * 0.22;
  const pts: Pt[] = [];
  const N = 10;
  for (let i = 0; i <= N; i++) pts.push([x0 + ((x1 - x0) * i) / N, y0 + Math.sin((i / N) * Math.PI) * (y1 - y0) * 0.04]);
  for (let i = 0; i <= N; i++) pts.push([x1 + Math.sin((i / N) * Math.PI) * belly, y0 + ((y1 - y0) * i) / N]);
  for (let i = N; i >= 0; i--) pts.push([x0 + ((x1 - x0) * i) / N + belly * 0.5, y1 - Math.sin((i / N) * Math.PI) * (y1 - y0) * 0.1]);
  for (let i = N; i >= 0; i--) pts.push([x0 + Math.sin((i / N) * Math.PI) * belly * 0.6, y0 + ((y1 - y0) * i) / N]);
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (const p of pts) ctx.lineTo(p[0], p[1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stripes) {
    ctx.save();
    ctx.clip();
    ctx.fillStyle = stripes;
    const n = 5;
    for (let k = 0; k < n; k += 2) ctx.fillRect(x0 + ((x1 - x0 + belly) * k) / n, y0 - 1, (x1 - x0 + belly) / n, y1 - y0 + 2);
    ctx.restore();
  }
  ctx.strokeStyle = c.ink;
  ink(ctx, [...pts, pts[0]], w, r, { taperStart: 0.02, taperEnd: 0.02, minFrac: 0.7 });
  // A fold or two where the sail bellies.
  for (let k = 1; k <= 2; k++) {
    const x = x0 + (x1 - x0) * (0.3 + k * 0.22);
    ink(ctx, wobble(r, [[x, y0 + (y1 - y0) * 0.15], [x + belly * 0.35, y0 + (y1 - y0) * 0.55], [x + belly * 0.2, y1 - (y1 - y0) * 0.12]], w * 0.2, w * 6), w * 0.45, r, { taperStart: 0.3, taperEnd: 0.4 });
  }
}

function line(ctx: CanvasRenderingContext2D, pts: Pt[], w: number, r: Rng, c: DecoColors) {
  ctx.strokeStyle = c.ink;
  ink(ctx, pts, w, r, { taperStart: 0.03, taperEnd: 0.03, minFrac: 0.7 });
}

/** A pennant at a masthead, streaming east. */
function pennant(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, fill: string, c: DecoColors, w: number, r: Rng) {
  fillStroke(ctx, [[x, y], [x + len, y + len * 0.12], [x + len * 0.85, y + len * 0.2], [x, y + len * 0.26]], fill, c, w * 0.7, r);
}

/** A hull from stern (x0) to bow (x1): its deck line `deck(t)` (t 0..1, stern to bow), down to the keel at `keel`. */
function hull(ctx: CanvasRenderingContext2D, x0: number, x1: number, keel: number, deck: (t: number) => number, fill: string, c: DecoColors, w: number, r: Rng, planks = 2) {
  const N = 24;
  const top: Pt[] = Array.from({ length: N + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / N, deck(i / N)]);
  const bottom: Pt[] = [];
  for (let i = N; i >= 0; i--) {
    const t = i / N;
    // Rounder toward the stern and the bow.
    const lift = Math.pow(Math.abs(t - 0.5) * 2, 3);
    bottom.push([x0 + (x1 - x0) * (0.1 + 0.8 * t), keel - (keel - deck(t)) * lift * 0.85]);
  }
  fillStroke(ctx, [...top, ...bottom], fill, c, w, r);
  for (let k = 1; k <= planks; k++) {
    const f = k / (planks + 1);
    const pts: Pt[] = top.map((_, i) => {
      const t = i / N;
      return [x0 + (x1 - x0) * (0.05 * (1 - f) + t * (1 - 0.1 * f)) , deck(t) + (keel - deck(t)) * f * (1 - Math.pow(Math.abs(t - 0.5) * 2, 3) * 0.6)];
    });
    line(ctx, pts.slice(2, -2), w * 0.45, r, c);
  }
}

/** Small waves along the waterline. */
function waves(ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number, h: number, w: number, r: Rng, c: DecoColors) {
  for (let x = x0; x < x1; x += h * (2.2 + r())) {
    const L = h * (1.2 + r() * 0.8);
    line(ctx, [[x, y + h * 0.3], [x + L * 0.5, y - h * 0.15], [x + L, y + h * 0.3]], w * 0.5, r, c);
  }
}

/** Ship designs (Caleb kept all four: a galleon, a cog, a longship, a sailing boat), facing east, drawn in a W x H box (H = 0.9 W); `U` sets the line weight. */
export const SHIP_DESIGNS = 4;
export function ship(ctx: CanvasRenderingContext2D, variant: number, W: number, H: number, U: number, c: DecoColors, painterly: boolean) {
  const r = rng(104729 * (variant + 1));
  const w = U * 0.02;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const water = H * 0.82;
  const sail = c.sail;
  const flag = painterly ? c.red : c.light;
  if (variant === 0) {
    // A galleon: three masts of square sails, raised castles fore and aft, a bowsprit.
    const deck = (t: number) => H * (t < 0.22 ? 0.56 : t > 0.8 ? 0.6 : 0.65 - 0.02 * Math.sin(t * Math.PI));
    line(ctx, [[W * 0.84, H * 0.6], [W * 0.99, H * 0.47]], w, r, c);
    fillStroke(ctx, [[W * 0.86, H * 0.58], [W * 0.98, H * 0.48], [W * 0.84, H * 0.36]], sail, c, w * 0.7, r);
    for (const [x, top] of [[0.29, 0.2], [0.5, 0.04], [0.7, 0.12]] as const) line(ctx, [[W * x, H * 0.62], [W * x, H * top]], w, r, c);
    squareSail(ctx, W * 0.42, W * 0.58, H * 0.1, H * 0.3, sail, null, c, w * 0.8, r);
    squareSail(ctx, W * 0.4, W * 0.6, H * 0.32, H * 0.56, sail, null, c, w * 0.8, r);
    squareSail(ctx, W * 0.63, W * 0.77, H * 0.18, H * 0.34, sail, null, c, w * 0.8, r);
    squareSail(ctx, W * 0.62, W * 0.78, H * 0.36, H * 0.55, sail, null, c, w * 0.8, r);
    fillStroke(ctx, [[W * 0.29, H * 0.24], [W * 0.29, H * 0.52], [W * 0.15, H * 0.52]], sail, c, w * 0.8, r);
    hull(ctx, W * 0.08, W * 0.88, H * 0.86, deck, c.hull, c, w, r, 2);
    for (let k = 0; k < 5; k++) fillStroke(ctx, [[W * (0.3 + k * 0.09), H * 0.69], [W * (0.33 + k * 0.09), H * 0.69], [W * (0.33 + k * 0.09), H * 0.715], [W * (0.3 + k * 0.09), H * 0.715]], c.ink, c, w * 0.3, r);
    pennant(ctx, W * 0.5, H * 0.04, W * 0.12, flag, c, w, r);
    pennant(ctx, W * 0.7, H * 0.12, W * 0.08, flag, c, w, r);
    pennant(ctx, W * 0.29, H * 0.2, W * 0.08, flag, c, w, r);
  } else if (variant === 1) {
    // A cog: one mast, one broad striped sail, small castles at each end.
    line(ctx, [[W * 0.5, H * 0.64], [W * 0.5, H * 0.06]], w, r, c);
    squareSail(ctx, W * 0.3, W * 0.66, H * 0.14, H * 0.58, sail, painterly ? c.red : null, c, w * 0.8, r);
    const deck = (t: number) => H * (t < 0.2 ? 0.55 : t > 0.82 ? 0.57 : 0.63);
    hull(ctx, W * 0.14, W * 0.86, H * 0.86, deck, c.hull, c, w, r, 2);
    for (const [a, b] of [[0.14, 0.3], [0.72, 0.86]] as const) {
      fillStroke(ctx, [[W * a, H * 0.55], [W * a, H * 0.47], [W * b, H * 0.47], [W * b, H * 0.55]], c.hull, c, w * 0.8, r);
      for (let x = a; x < b - 0.02; x += 0.04) fillStroke(ctx, [[W * x, H * 0.47], [W * x, H * 0.44], [W * (x + 0.02), H * 0.44], [W * (x + 0.02), H * 0.47]], c.hull, c, w * 0.5, r);
    }
    pennant(ctx, W * 0.5, H * 0.06, W * 0.12, flag, c, w, r);
  } else if (variant === 2) {
    // A longship: long and low, a curled prow and stern, shields along the side, oars, a striped sail.
    line(ctx, [[W * 0.5, H * 0.66], [W * 0.5, H * 0.1]], w, r, c);
    squareSail(ctx, W * 0.32, W * 0.66, H * 0.14, H * 0.5, sail, painterly ? c.red : null, c, w * 0.8, r);
    for (let k = 0; k < 7; k++) line(ctx, [[W * (0.26 + k * 0.07), H * 0.7], [W * (0.2 + k * 0.07), H * 0.9]], w * 0.6, r, c);
    const deck = (t: number) => H * (0.68 - 0.1 * Math.pow(Math.abs(t - 0.5) * 2, 4));
    hull(ctx, W * 0.1, W * 0.9, H * 0.82, deck, c.hull, c, w, r, 1);
    for (const [x, k] of [[0.1, -1], [0.9, 1]] as const) {
      const pts: Pt[] = [];
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        const a = t * 4.2;
        const rad = W * 0.06 * (1 - t * 0.6);
        pts.push([W * x + k * (W * 0.01 + Math.sin(a) * rad * 0.8), H * 0.58 - t * H * 0.14 - Math.cos(a) * rad * 0.4]);
      }
      line(ctx, [[W * x, H * 0.62], ...pts], w, r, c);
    }
    for (let k = 0; k < 7; k++) circle(ctx, W * (0.25 + k * 0.08), H * 0.66, W * 0.03, c, w * 0.5, r, painterly ? [c.red, c.gold, c.blue][k % 3] : c.light);
  } else {
    // A small sailing boat: one mast, a fore-and-aft sail and a jib.
    line(ctx, [[W * 0.46, H * 0.66], [W * 0.46, H * 0.12]], w, r, c);
    fillStroke(ctx, [[W * 0.44, H * 0.14], [W * 0.44, H * 0.6], [W * 0.18, H * 0.6]], sail, c, w * 0.8, r);
    fillStroke(ctx, [[W * 0.48, H * 0.16], [W * 0.76, H * 0.62], [W * 0.48, H * 0.62]], sail, c, w * 0.8, r);
    const deck = (t: number) => H * (0.66 - 0.04 * t);
    hull(ctx, W * 0.16, W * 0.84, H * 0.84, deck, c.hull, c, w, r, 1);
    pennant(ctx, W * 0.46, H * 0.12, W * 0.08, flag, c, w, r);
  }
  waves(ctx, W * 0.02, W * 0.98, water + H * 0.04, H * 0.04, w, r, c);
}

// ---------------------------------------------------------------- scale bar

/** The largest round number (1, 2, 2.5 or 5 times a power of ten) no more than `d`, and how many parts to cut it into. */
export function roundDistance(d: number): { value: number; parts: number } {
  if (!(d > 0)) return { value: 0, parts: 1 };
  const p = Math.pow(10, Math.floor(Math.log10(d)));
  for (const [m, parts] of [[5, 5], [2.5, 5], [2, 4], [1, 5]] as const) if (m * p <= d * (1 + 1e-9)) return { value: m * p, parts };
  return { value: p, parts: 5 };
}

const KM_PER_MILE = 1.609344;
const FEET_PER_KM = 3280.8399;

/**
 * A scale bar with true distances (Caleb: kilometers and miles, meters and feet under a kilometer, as on a city map; design A of the samples, two
 * rows of blocks): kilometers in the top row, miles in the row under it, each a round number no
 * longer than `length` map units would be, measured with `kmPerUnit`. Drawn from (x, y), the top
 * row's left end, in map units; `h` is a row's height.
 */
export function scaleBar(ctx: CanvasRenderingContext2D, x: number, y: number, length: number, h: number, kmPerUnit: number, c: DecoColors, painterly: boolean) {
  const r = rng(31337);
  // Under a kilometer (a city map): meters, and feet under it.
  const small = length * kmPerUnit < 1;
  // Kilometers in one of the upper unit (km or m) and of the lower (mile or foot).
  const upper = small ? 0.001 : 1;
  const lower = small ? 1 / FEET_PER_KM : KM_PER_MILE;
  const km = roundDistance((length * kmPerUnit) / upper);
  const mi = roundDistance((length * kmPerUnit) / lower);
  const kmLen = (km.value * upper) / kmPerUnit;
  const miLen = (mi.value * lower) / kmPerUnit;
  const w = h * 0.12;
  const px = h * 1.5;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  const label = (t: string, lx: number, ly: number, base: CanvasTextBaseline, align: CanvasTextAlign = 'center') => {
    ctx.font = `400 ${px}px "IM Fell English", serif`;
    ctx.textAlign = align;
    ctx.textBaseline = base;
    ctx.fillStyle = c.ink;
    ctx.fillText(t, lx, ly);
  };
  // A unit just after the last number of its row.
  const unit = (t: string, lx: number, ly: number, base: CanvasTextBaseline, last: string) => {
    ctx.font = `400 ${px}px "IM Fell English", serif`;
    label(t, lx + ctx.measureText(last).width / 2 + px * 0.35, ly, base, 'left');
  };
  const num = (v: number) => (Number.isInteger(v) ? v.toLocaleString('en-US') : v.toLocaleString('en-US', { maximumFractionDigits: 2 }));
  const dark = painterly ? c.red : c.dark;
  const rows = (top: number, len: number, d: { value: number; parts: number }, flip: boolean) => {
    for (let k = 0; k < d.parts; k++) {
      const a = x + (len * k) / d.parts;
      const b = x + (len * (k + 1)) / d.parts;
      fillStroke(ctx, [[a, top], [b, top], [b, top + h], [a, top + h]], (k % 2 === 0) !== flip ? dark : c.light, c, w, r);
    }
  };
  rows(y, kmLen, km, false);
  rows(y + h, miLen, mi, true);
  for (let k = 0; k <= km.parts; k++) label(num((km.value * k) / km.parts), x + (kmLen * k) / km.parts, y - h * 0.4, 'bottom');
  unit(small ? 'm' : 'km', x + kmLen, y - h * 0.4, 'bottom', num(km.value));
  for (let k = 0; k <= mi.parts; k++) label(num((mi.value * k) / mi.parts), x + (miLen * k) / mi.parts, y + h * 2.4, 'top');
  unit(small ? 'feet' : 'miles', x + miLen, y + h * 2.4, 'top', num(mi.value));
}
