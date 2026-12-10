import { LINE, ink, minLineWidth, pathOf, rng, setMinLine, type Pt, type Rng } from '../map/art/ink';
import type { CityLandmark } from '../world/types';
import { LANDMARK_PICTURES, type LandmarkPicture } from './landmarks';

// Landmark pictures on a city map (city maps, part 2): our own drawings, in the ink style of the
// world map's settlement icons (`src/lib/map/art/settlements.ts`): seen from the south and a
// little above, each front face toward the viewer and its east side receding up and to the right,
// the side hatched. Never turned. Drawn in meters, straight onto the map, each from a seed of its
// own (its landmark's ID), so it looks the same at every zoom. A ruins settlement's are broken
// off along a ragged line, with rubble at their feet.

/** Which way things recede: up and to the right, as on the world map's icons. */
const BACK: Pt = [0.62, -0.38];
/** Lines are set as for a drawing this many meters across, whatever the landmark's size, so every picture shares one line weight (about the plan buildings' outline). */
const U = 18;
const OUT = LINE.outline * 0.75;
const MID = LINE.ridge * 0.8;
const THIN = LINE.lit;

/** How tall each picture stands above its ground line, as a share of its width (for finding it under the cursor). */
export const PICTURE_HEIGHT: Record<LandmarkPicture, number> = { temple: 1.32, shrine: 1.2, castle: 1.42, fortress: 0.5, tower: 3.3, monument: 3.0, lighthouse: 3.45, tomb: 0.8 };
/** How tall its walls stand (to the eaves or battlements), as a share of its width: a ruin is broken off below this, so its roofs are gone. */
const WALL_HEIGHT: Record<LandmarkPicture, number> = { temple: 0.27, shrine: 0.45, castle: 0.85, fortress: 0.3, tower: 2.45, monument: 2.6, lighthouse: 2.4, tomb: 0.5 };

export interface PictureColors {
  ink: string;
  wall: string;
  side: string;
  roof: string;
  roofSide: string;
  /** Doors and windows. */
  dark: string;
  /** A lighthouse's lamp (painterly only). */
  glow: string | null;
  /** Bushes on ruins (painterly only). */
  green: string | null;
}

interface Pen {
  ctx: CanvasRenderingContext2D;
  r: Rng;
  c: PictureColors;
  /** Everything filled so far: the picture's outline, for inking a ruin's broken edge. */
  sil: Path2D;
}

function solid(P: Pen, pts: Pt[], color: string) {
  const p = pathOf(pts, true);
  P.ctx.fillStyle = color;
  P.ctx.fill(p);
  P.sil.addPath(p);
}

function line(P: Pen, pts: Pt[], w: number, close = false) {
  P.ctx.strokeStyle = P.c.ink;
  ink(P.ctx, close ? [...pts, pts[0]] : pts, U * w, P.r, { taperStart: 0.04, taperEnd: 0.04, minFrac: 0.6 });
}

/** Close upright strokes over a shaded face (clipped to it), 0.8 m apart. */
function hatch(P: Pen, face: Pt[], gap = 0.8) {
  const { ctx } = P;
  ctx.save();
  ctx.clip(pathOf(face, true));
  const xs = face.map((q) => q[0]);
  const ys = face.map((q) => q[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  ctx.strokeStyle = P.c.ink;
  for (let x = x0 + gap * 0.3; x < x1; x += gap * (0.85 + P.r() * 0.3)) ink(ctx, [[x, y0 - 1], [x + (P.r() - 0.5) * 0.1, y1 + 1]], U * LINE.hatch * 0.8, P.r, { taperStart: 0.02, taperEnd: 0.3, minFrac: 0.5 });
  ctx.restore();
}

/** A round-headed opening w wide and h tall, its foot at (cx, foot). */
function arch(P: Pen, cx: number, foot: number, w: number, h: number) {
  const pts: Pt[] = [[cx - w / 2, foot]];
  const spring = foot - h + w / 2;
  for (let k = 0; k <= 8; k++) pts.push([cx - (w / 2) * Math.cos((Math.PI * k) / 8), spring - (w / 2) * Math.sin((Math.PI * k) / 8)]);
  pts.push([cx + w / 2, foot]);
  P.ctx.fillStyle = P.c.dark;
  P.ctx.fill(pathOf(pts, true));
}

/** A block: its front x0 to x1 standing on g, h tall, `dep` deep; a flat top, with battlements if asked. */
function block(P: Pen, x0: number, x1: number, g: number, h: number, dep: number, crenel: boolean) {
  const [bx, by] = [BACK[0] * dep, BACK[1] * dep];
  const top = g - h;
  const front: Pt[] = [[x0, g], [x0, top], [x1, top], [x1, g]];
  const side: Pt[] = [[x1, g], [x1, top], [x1 + bx, top + by], [x1 + bx, g + by]];
  const lid: Pt[] = [[x0, top], [x0 + bx, top + by], [x1 + bx, top + by], [x1, top]];
  solid(P, lid, P.c.roofSide);
  solid(P, side, P.c.side);
  hatch(P, side);
  solid(P, front, P.c.wall);
  if (crenel) {
    // Merlons along the front and the east side, a little over a meter each.
    const mh = Math.min(1.6, h * 0.12);
    const n = Math.max(3, Math.round((x1 - x0) / 1.4));
    for (let k = 0; k < n; k += 2) {
      const a = x0 + ((x1 - x0) * k) / n;
      const b = x0 + ((x1 - x0) * (k + 1)) / n;
      const m: Pt[] = [[a, top], [a, top - mh], [b, top - mh], [b, top]];
      solid(P, m, P.c.wall);
      line(P, m, THIN);
    }
    const ns = Math.max(2, Math.round(dep / 1.4));
    for (let k = 1; k < ns; k += 2) {
      const t0 = k / ns;
      const t1 = (k + 1) / ns;
      const m: Pt[] = [[x1 + bx * t0, top + by * t0], [x1 + bx * t0, top + by * t0 - mh], [x1 + bx * t1, top + by * t1 - mh], [x1 + bx * t1, top + by * t1]];
      solid(P, m, P.c.side);
      line(P, m, THIN);
    }
  }
  line(P, front, OUT, true);
  line(P, [[x0, top], [x0 + bx, top + by], [x1 + bx, top + by], [x1 + bx, g + by], [x1, g]], OUT);
  line(P, [[x1, top], [x1 + bx, top + by]], THIN);
  return { top, bx, by };
}

/** A hall with its long side to the front: x0 to x1 on g, walls h tall, `dep` deep, its roof rising `rise` to a ridge along it. */
function hall(P: Pen, x0: number, x1: number, g: number, h: number, dep: number, rise: number) {
  const [bx, by] = [BACK[0] * dep, BACK[1] * dep];
  const eave = g - h;
  const r0: Pt = [x0 + bx / 2, eave - rise + by / 2];
  const r1: Pt = [x1 + bx / 2, eave - rise + by / 2];
  const front: Pt[] = [[x0, g], [x0, eave], [x1, eave], [x1, g]];
  const roof: Pt[] = [[x0, eave], r0, r1, [x1, eave]];
  const gable: Pt[] = [[x1, g], [x1, eave], r1, [x1 + bx, eave + by], [x1 + bx, g + by]];
  solid(P, gable, P.c.side);
  hatch(P, gable);
  solid(P, front, P.c.wall);
  solid(P, roof, P.c.roof);
  // Lines down the roof's slope.
  const n = Math.max(4, Math.round((x1 - x0) / 2.2));
  for (let k = 1; k < n; k++) {
    const t = k / n;
    line(P, [[r0[0] + (r1[0] - r0[0]) * t, r0[1]], [x0 + (x1 - x0) * t, eave]], THIN);
  }
  line(P, front, OUT, true);
  line(P, [[x0, eave], r0, r1, [x1 + bx, eave + by], [x1 + bx, g + by], [x1, g]], OUT);
  line(P, [r1, [x1, eave]], MID);
  return { r0, r1, eave };
}

/** A gable end to the front: x0 to x1 on g, walls h tall, `dep` deep, its roof rising `rise`. */
function gableFront(P: Pen, x0: number, x1: number, g: number, h: number, dep: number, rise: number) {
  const [bx, by] = [BACK[0] * dep, BACK[1] * dep];
  const w = x1 - x0;
  const eave = g - h;
  const apex: Pt = [x0 + w / 2, eave - rise];
  const front: Pt[] = [[x0, g], [x0, eave], apex, [x1, eave], [x1, g]];
  const side: Pt[] = [[x1, g], [x1, eave], [x1 + bx, eave + by], [x1 + bx, g + by]];
  const roof: Pt[] = [apex, [apex[0] + bx, apex[1] + by], [x1 + bx, eave + by], [x1, eave]];
  solid(P, side, P.c.side);
  hatch(P, side);
  solid(P, roof, P.c.roof);
  for (let k = 1; k < 4; k++) {
    const t = k / 4;
    line(P, [[apex[0] + bx * t, apex[1] + by * t], [x1 + bx * t, eave + by * t]], THIN);
  }
  solid(P, front, P.c.wall);
  line(P, front, OUT, true);
  line(P, [apex, [apex[0] + bx, apex[1] + by], [x1 + bx, eave + by], [x1 + bx, g + by], [x1, g]], OUT);
  line(P, [[x1, eave], [x1 + bx, eave + by]], THIN);
  return { apex, eave };
}

/** A round tower on (cx, g): rw across each way, th tall, with a cone `cone` tall, or battlements. */
function roundTower(P: Pen, cx: number, g: number, rw: number, th: number, cone: number) {
  const ey = rw * 0.35;
  const top = g - th;
  const foot: Pt[] = [];
  for (let k = 0; k <= 12; k++) foot.push([cx - rw + (2 * rw * k) / 12, g + Math.sin((Math.PI * k) / 12) * ey - ey]);
  const body: Pt[] = [[cx - rw, top], ...foot, [cx + rw, top]];
  solid(P, body, P.c.wall);
  const shadeFace: Pt[] = [[cx + rw * 0.3, top], [cx + rw, top], [cx + rw, g - ey], [cx + rw * 0.3, g]];
  P.ctx.save();
  P.ctx.clip(pathOf(body, true));
  solid(P, shadeFace, P.c.side);
  P.ctx.restore();
  hatch(P, shadeFace.map(([x, y]) => [x, Math.min(y, g)] as Pt));
  if (cone > 0) {
    const roof: Pt[] = [[cx - rw * 1.15, top], [cx, top - cone], [cx + rw * 1.15, top]];
    solid(P, roof, P.c.roof);
    const lit: Pt[] = [[cx, top - cone], [cx + rw * 1.15, top], [cx + rw * 0.25, top]];
    solid(P, lit, P.c.roofSide);
    hatch(P, lit, 0.7);
    line(P, roof, OUT, true);
  } else {
    const mh = Math.min(1.6, rw * 0.35);
    const n = Math.max(4, Math.round((2 * rw) / 1.2));
    for (let k = 0; k < n; k += 2) {
      const a = cx - rw + (2 * rw * k) / n;
      const b = cx - rw + (2 * rw * (k + 1)) / n;
      const m: Pt[] = [[a, top], [a, top - mh], [b, top - mh], [b, top]];
      solid(P, m, P.c.wall);
      line(P, m, THIN);
    }
    line(P, [[cx - rw, top], [cx + rw, top]], MID);
  }
  line(P, [[cx - rw, top], ...foot, [cx + rw, top]], OUT);
  return top;
}

/** A pyramid spire on a square tower's top: its front edge x0 to x1 at y, the tower `dep` deep, the spire h tall. */
function spire(P: Pen, x0: number, x1: number, y: number, dep: number, h: number) {
  const [bx, by] = [BACK[0] * dep, BACK[1] * dep];
  const apex: Pt = [(x0 + x1) / 2 + bx / 2, y + by / 2 - h];
  const front: Pt[] = [[x0, y], apex, [x1, y]];
  const side: Pt[] = [[x1, y], apex, [x1 + bx, y + by]];
  solid(P, side, P.c.roofSide);
  hatch(P, side, 0.7);
  solid(P, front, P.c.roof);
  line(P, [[x0, y], apex, [x1 + bx, y + by]], OUT);
  line(P, [apex, [x1, y]], THIN);
  return apex;
}

// ---------------------------------------------------------------- the pictures

/** A temple: a nave with its long side to the front, a tower with a spire at its west end; a large one also a slender spire over its middle. */
function temple(P: Pen, w: number, d: number) {
  const g = d / 2;
  const dep = d * 0.85;
  const total = w + BACK[0] * dep;
  const xL = -total / 2;
  const tw = w * 0.22;
  const x1 = xL + w;
  const h = w * 0.27;
  const rise = w * 0.2;
  const nave = hall(P, xL + tw * 0.5, x1, g, h, dep, rise);
  if (w > 34) {
    // A slender spire over the crossing.
    const mx = (nave.r0[0] + nave.r1[0]) / 2;
    const fw = w * 0.05;
    const base = nave.r0[1] + w * 0.015;
    const box: Pt[] = [[mx - fw, base], [mx - fw, base - w * 0.07], [mx + fw, base - w * 0.07], [mx + fw, base]];
    solid(P, box, P.c.wall);
    line(P, box, THIN, true);
    spire(P, mx - fw * 1.1, mx + fw * 1.1, base - w * 0.07, fw, w * 0.22);
  }
  // Tall windows between buttresses along the nave.
  const a = xL + tw;
  const n = Math.max(3, Math.round((x1 - a) / (w * 0.11)));
  for (let i = 0; i < n; i++) {
    const cx = a + ((i + 0.5) * (x1 - a)) / n;
    arch(P, cx, g - h * 0.22, Math.min(1.6, w * 0.035), h * 0.52);
    if (i > 0) line(P, [[a + (i * (x1 - a)) / n, g], [a + (i * (x1 - a)) / n, g - h * 0.8]], MID);
  }
  // The west tower, its door, its belfry, its spire.
  const th = w * 0.7;
  const t = block(P, xL, xL + tw, g, th, tw * 0.8, false);
  arch(P, xL + tw / 2, g, tw * 0.4, tw * 0.62);
  arch(P, xL + tw * 0.3, t.top + tw * 0.6, tw * 0.15, tw * 0.38);
  arch(P, xL + tw * 0.7, t.top + tw * 0.6, tw * 0.15, tw * 0.38);
  line(P, [[xL, t.top + tw * 0.15], [xL + tw, t.top + tw * 0.15]], THIN);
  spire(P, xL - tw * 0.04, xL + tw * 1.04, t.top, tw * 0.8, w * 0.42);
}

/** A shrine: a small chapel, its gable to the front, with a bell-cote on the gable. */
function shrine(P: Pen, w: number, d: number) {
  const g = d / 2;
  const dep = d * 0.8;
  const total = w + BACK[0] * dep;
  const x0 = -total / 2;
  const { apex } = gableFront(P, x0, x0 + w, g, w * 0.45, dep, w * 0.38);
  arch(P, x0 + w / 2, g, w * 0.26, w * 0.36);
  // The bell-cote: two posts, a little roof, the bell between.
  const pw = w * 0.07;
  const ph = w * 0.24;
  const [ax, ay] = apex;
  const frame: Pt[] = [[ax - pw * 1.6, ay + pw], [ax - pw * 1.6, ay - ph], [ax + pw * 1.6, ay - ph], [ax + pw * 1.6, ay + pw]];
  solid(P, frame, P.c.wall);
  P.ctx.fillStyle = P.c.dark;
  P.ctx.fill(pathOf([[ax - pw * 0.8, ay], [ax - pw * 0.8, ay - ph * 0.75], [ax + pw * 0.8, ay - ph * 0.75], [ax + pw * 0.8, ay]], true));
  line(P, frame, THIN, true);
  const cap: Pt[] = [[ax - pw * 2.3, ay - ph], [ax, ay - ph - pw * 2.2], [ax + pw * 2.3, ay - ph]];
  solid(P, cap, P.c.roof);
  line(P, cap, MID, true);
}

/** A castle: a keep with battlements, a round turret with a cone at each corner, its gate in the middle. */
function castle(P: Pen, w: number, d: number) {
  const g = d / 2;
  const dep = d * 0.55;
  const kw = w * 0.8;
  const [bx, by] = [BACK[0] * dep, BACK[1] * dep];
  const x0 = -(kw + bx) / 2;
  const x1 = x0 + kw;
  const kh = w * 0.85;
  const rw = w * 0.12;
  const th = kh * 1.18;
  const cone = w * 0.34;
  roundTower(P, x0 + bx, g + by, rw, th, cone);
  roundTower(P, x1 + bx, g + by, rw, th, cone);
  const k = block(P, x0, x1, g, kh, dep, true);
  for (const row of [0.3, 0.55])
    for (const t of [0.3, 0.5, 0.7]) arch(P, x0 + kw * t, k.top + kh * row + w * 0.1, w * 0.045, w * 0.1);
  arch(P, (x0 + x1) / 2, g, w * 0.16, w * 0.24);
  roundTower(P, x0, g, rw, th, cone);
  roundTower(P, x1, g, rw, th, cone);
}

/** A fortress: a long, low curtain wall with battlements, square towers at its ends and a gatehouse. */
function fortress(P: Pen, w: number, d: number) {
  const g = d / 2;
  const dep = d * 0.6;
  const total = w + BACK[0] * dep;
  const x0 = -total / 2;
  const x1 = x0 + w;
  const tw = w * 0.2;
  block(P, x0 + tw * 0.5, x1 - tw * 0.5, g, w * 0.2, dep, true);
  const mid = (x0 + x1) / 2;
  block(P, mid - tw * 0.55, mid + tw * 0.55, g, w * 0.3, tw * 0.7, true);
  arch(P, mid, g, tw * 0.5, tw * 0.75);
  for (const [a, b] of [[x0, x0 + tw], [x1 - tw, x1]] as const) {
    const t = block(P, a, b, g, w * 0.36, tw * 0.85, true);
    line(P, [[a + tw * 0.5, t.top + tw * 0.4], [a + tw * 0.5, t.top + tw * 0.75]], MID);
  }
}

/** A tower: tall and round, with a cone or battlements, a door and slit windows. */
function tower(P: Pen, w: number, d: number, variant: number) {
  const g = d / 2;
  const rw = w * 0.4;
  const top = roundTower(P, -w * 0.05, g, rw, w * 2.45, variant ? 0 : w * 0.8);
  arch(P, -w * 0.05, g - rw * 0.2, rw * 0.55, rw * 0.9);
  for (let y = g - w * 0.75; y > top + w * 0.3; y -= w * 0.55) line(P, [[-w * 0.12, y], [-w * 0.12, y - w * 0.16]], MID);
}

/** A monument: an obelisk on a stepped base. */
function monument(P: Pen, w: number, d: number) {
  const g = d / 2;
  const d1 = d * 0.5;
  const s1 = block(P, -w * 0.5, w * 0.4, g, w * 0.16, d1, false);
  const g2 = s1.top + s1.by * 0.5;
  const sx = s1.bx * 0.5;
  const s2 = block(P, -w * 0.32 + sx, w * 0.22 + sx, g2, w * 0.14, d1 * 0.5, false);
  const g3 = s2.top + s2.by * 0.5;
  const cx = -w * 0.05 + sx + s2.bx * 0.5;
  const b = w * 0.14;
  const t = w * 0.08;
  const top = g3 - w * 2.4;
  const ds = w * 0.2;
  const [bx, by] = [BACK[0] * ds, BACK[1] * ds];
  const front: Pt[] = [[cx - b, g3], [cx - t, top], [cx + t, top], [cx + b, g3]];
  const side: Pt[] = [[cx + b, g3], [cx + t, top], [cx + t + bx, top + by], [cx + b + bx, g3 + by]];
  solid(P, side, P.c.side);
  hatch(P, side, 0.5);
  solid(P, front, P.c.wall);
  const tip: Pt = [cx + bx / 2, top + by / 2 - w * 0.2];
  solid(P, [[cx - t, top], tip, [cx + t, top]], P.c.wall);
  solid(P, [[cx + t, top], tip, [cx + t + bx, top + by]], P.c.side);
  line(P, front, OUT, true);
  line(P, [[cx + b, g3], [cx + b + bx, g3 + by], [cx + t + bx, top + by], tip, [cx - t, top]], OUT);
  line(P, [[cx + t, top], tip], THIN);
}

/** A lighthouse: a tapering round tower, a gallery, a lantern (lit on the painterly map) and a cap. */
function lighthouse(P: Pen, w: number, d: number) {
  const g = d / 2;
  const r0 = w * 0.42;
  const r1 = w * 0.3;
  const top = g - w * 2.4;
  const ey = r0 * 0.35;
  const foot: Pt[] = [];
  for (let k = 0; k <= 12; k++) foot.push([-r0 + (2 * r0 * k) / 12, g + Math.sin((Math.PI * k) / 12) * ey - ey]);
  const body: Pt[] = [[-r1, top], ...foot, [r1, top]];
  solid(P, body, P.c.wall);
  const face: Pt[] = [[r1 * 0.3, top], [r1, top], [r0, g - ey], [r0 * 0.3, g]];
  P.ctx.save();
  P.ctx.clip(pathOf(body, true));
  solid(P, face, P.c.side);
  hatch(P, face);
  P.ctx.restore();
  // Stone courses, and the door.
  for (const t of [0.33, 0.66]) {
    const y = g - (g - top) * t;
    const rr = r0 + (r1 - r0) * t;
    line(P, [[-rr, y], [rr, y]], THIN);
  }
  arch(P, 0, g - ey * 0.6, r0 * 0.45, r0 * 0.8);
  line(P, [[-r1, top], ...foot, [r1, top]], OUT);
  // The gallery, the lantern, the cap.
  const gh = w * 0.12;
  const gallery: Pt[] = [[-r1 * 1.35, top], [-r1 * 1.35, top - gh], [r1 * 1.35, top - gh], [r1 * 1.35, top]];
  solid(P, gallery, P.c.wall);
  line(P, gallery, MID, true);
  const lw = r1 * 0.7;
  const lh = w * 0.45;
  const lantern: Pt[] = [[-lw, top - gh], [-lw, top - gh - lh], [lw, top - gh - lh], [lw, top - gh]];
  solid(P, lantern, P.c.glow ?? P.c.wall);
  for (const x of [-lw * 0.33, lw * 0.33]) line(P, [[x, top - gh], [x, top - gh - lh]], MID);
  line(P, lantern, MID, true);
  const cap: Pt[] = [[-lw * 1.3, top - gh - lh], [0, top - gh - lh - w * 0.34], [lw * 1.3, top - gh - lh]];
  solid(P, cap, P.c.roof);
  line(P, cap, OUT, true);
}

/** A tomb: a stepped base, a block with columns along its front and a pediment over them, a dark doorway. */
function tomb(P: Pen, w: number, d: number) {
  const g = d / 2;
  const dep = d * 0.6;
  const total = w + BACK[0] * dep;
  const x0 = -total / 2;
  const step = block(P, x0, x0 + w, g, w * 0.08, dep, false);
  const g2 = step.top + step.by * 0.25;
  const ix = x0 + w * 0.08 + step.bx * 0.25;
  const iw = w * 0.84;
  const { eave } = gableFront(P, ix, ix + iw, g2, w * 0.42, dep * 0.7, w * 0.2);
  P.ctx.fillStyle = P.c.dark;
  P.ctx.fill(pathOf([[ix + iw * 0.38, g2], [ix + iw * 0.38, g2 - w * 0.26], [ix + iw * 0.62, g2 - w * 0.26], [ix + iw * 0.62, g2]], true));
  for (const t of [0.12, 0.3, 0.7, 0.88]) {
    const x = ix + iw * t;
    line(P, [[x - w * 0.025, g2], [x - w * 0.025, eave]], THIN);
    line(P, [[x + w * 0.025, g2], [x + w * 0.025, eave]], THIN);
  }
  line(P, [[ix, eave + w * 0.03], [ix + iw, eave + w * 0.03]], THIN);
}

const DRAW: Record<LandmarkPicture, (P: Pen, w: number, d: number, variant: number) => void> = { temple, shrine, castle, fortress, tower, monument, lighthouse, tomb };

/** A ragged, stepped break across a picture whose walls stand `walls` tall, below which it still stands; returned as the line and the part kept. */
function breakLine(r: Rng, w: number, g: number, walls: number): { line: Pt[]; kept: Pt[] } {
  const pts: Pt[] = [];
  const x0 = -w * 1.2;
  const x1 = w * 1.4;
  let x = x0;
  let y = g - walls * (0.55 + r() * 0.3);
  pts.push([x, y]);
  while (x < x1) {
    x += w * (0.04 + r() * 0.09);
    pts.push([x, y]);
    const dy = (r() - 0.5) * walls * 0.45;
    // Never above the walls' top, so no roof is left standing.
    y = Math.min(g - walls * 0.25, Math.max(g - walls * 0.95, y + dy));
    pts.push([x, y]);
  }
  return { line: pts, kept: [...pts, [x1, g + w], [x0, g + w]] };
}

let hashCache = new Map<string, number>();
function seedOf(id: string) {
  let h = hashCache.get(id);
  if (h === undefined) {
    h = 2166136261;
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
    h >>>= 0;
    if (hashCache.size > 5000) hashCache = new Map();
    hashCache.set(id, h);
  }
  return h;
}

/** A landmark's picture's box on the map, in meters (for finding it under the cursor). */
export function pictureBox(l: CityLandmark, picture: LandmarkPicture) {
  const w = l.size;
  const g = l.y + (w * LANDMARK_PICTURES[picture].depth) / 2;
  return { x0: l.x - w * 0.62, x1: l.x + w * 0.62, y0: g - w * PICTURE_HEIGHT[picture], y1: g + w * 0.04 };
}

/**
 * Draws landmarks' pictures, from the back (north) to the front; ctx is in meters, `s` device
 * pixels to the meter. Ruined ones are broken off along a ragged line, rubble at their feet.
 */
export function drawLandmarks(ctx: CanvasRenderingContext2D, items: { l: CityLandmark; picture: LandmarkPicture; highlight?: boolean }[], colors: PictureColors, s: number, ruined: boolean) {
  const before = minLineWidth();
  setMinLine(0.6 / s);
  try {
    const sorted = items.slice().sort((a, b) => a.l.y + a.l.size * LANDMARK_PICTURES[a.picture].depth * 0.5 - (b.l.y + b.l.size * LANDMARK_PICTURES[b.picture].depth * 0.5));
    for (const { l, picture, highlight } of sorted) {
      const w = l.size;
      const d = w * LANDMARK_PICTURES[picture].depth;
      const r = rng(seedOf(l.id));
      const variant = r() < 0.5 ? 0 : 1;
      ctx.save();
      ctx.translate(l.x, l.y);
      // Its shadow on the ground, toward the south-east, as the buildings'.
      ctx.fillStyle = 'rgba(40, 30, 20, 0.15)';
      ctx.beginPath();
      ctx.ellipse(w * 0.12, d * 0.3, w * 0.55, Math.max(d * 0.32, w * 0.12), 0, 0, Math.PI * 2);
      ctx.fill();
      const P: Pen = { ctx, r, c: colors, sil: new Path2D() };
      const cut = ruined ? breakLine(rng(seedOf(l.id) ^ 0x9e3779b9), w, d / 2, w * WALL_HEIGHT[picture]) : null;
      if (cut) {
        ctx.save();
        ctx.clip(pathOf(cut.kept, true));
      }
      DRAW[picture](P, w, d, variant);
      if (cut) {
        ctx.restore();
        // The broken edge inked where the picture was cut, and fallen stones at its foot.
        ctx.save();
        ctx.clip(P.sil);
        ctx.clip(pathOf(cut.kept, true));
        line(P, cut.line, OUT);
        ctx.restore();
        const rr = rng(seedOf(l.id) ^ 0x51ed27);
        const n = 4 + Math.floor(w / 3);
        for (let i = 0; i < n; i++) {
          const x = (rr() - 0.45) * w * 1.1;
          const y = d / 2 + (rr() - 0.3) * Math.min(3, d * 0.4);
          const sz = 0.5 + rr() * Math.min(1.4, w * 0.06);
          const stone: Pt[] = [[x - sz, y], [x - sz * 0.6, y - sz * 0.8], [x + sz * 0.7, y - sz * 0.7], [x + sz, y]];
          solid(P, stone, colors.side);
          line(P, stone, THIN, true);
        }
        if (colors.green) {
          ctx.fillStyle = colors.green;
          for (let i = 0; i < 3; i++) {
            ctx.beginPath();
            ctx.arc((rr() - 0.5) * w, d / 2 - rr() * 1.5, 0.8 + rr() * 1.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      if (highlight) {
        const b = pictureBox(l, picture);
        ctx.strokeStyle = 'rgba(200, 60, 50, 0.9)';
        ctx.lineWidth = 2 / s;
        ctx.setLineDash([6 / s, 4 / s]);
        ctx.strokeRect(b.x0 - l.x, b.y0 - l.y, b.x1 - b.x0, b.y1 - b.y0);
        ctx.setLineDash([]);
      }
      ctx.restore();
    }
  } finally {
    setMinLine(before);
  }
}
