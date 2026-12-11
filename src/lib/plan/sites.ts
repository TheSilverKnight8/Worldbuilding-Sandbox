import { newId } from '../ids';
import { clamp, deg, hOf, inset, r2, rectPts, stair, wOf, type Level, type P, type Rect } from './parts';

// The kinds that are not one building (part 2, Caleb: "their own layouts"): a mine as tunnels on
// its levels under a pithead, a monument as its stepped base, a battlefield as two camps facing
// each other. Our own code. Units are meters, north up; the way in faces south unless the kind says
// otherwise.

const furniture = (l: Level, kind: string, x: number, y: number, angle: number, size: number) => l.level.furniture.push({ id: newId(), kind, x: r2(x), y: r2(y), angle: deg(angle), size: r2(size) });

/** A rectangle's outline with its sides a little uneven, as if cut from the rock. */
function rough(r: Rect, rand: () => number, amp = 0.14): P[] {
  const out: P[] = [];
  const side = (a: P, b: P) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(len / 1.2));
    const nx = -(b[1] - a[1]) / len;
    const ny = (b[0] - a[0]) / len;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const j = i === 0 ? 0 : (rand() - 0.5) * 2 * amp;
      out.push([a[0] + (b[0] - a[0]) * t + nx * j, a[1] + (b[1] - a[1]) * t + ny * j]);
    }
  };
  const c = rectPts(r);
  for (let i = 0; i < 4; i++) side(c[i], c[(i + 1) % 4]);
  return out;
}

/** A rectangle with a smaller one taken out of it, as one outline: round the outside, in along a cut, and back round the inside the other way. */
function ring(outer: Rect, hole: Rect): P[] {
  const mx = (hole.x0 + hole.x1) / 2;
  return [
    [mx, outer.y1],
    [outer.x0, outer.y1],
    [outer.x0, outer.y0],
    [outer.x1, outer.y0],
    [outer.x1, outer.y1],
    [mx, outer.y1],
    [mx, hole.y1],
    [hole.x1, hole.y1],
    [hole.x1, hole.y0],
    [hole.x0, hole.y0],
    [hole.x0, hole.y1],
    [mx, hole.y1],
  ];
}

const boxesOverlap = (a: Rect, b: Rect, gap: number) => a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.y0 < b.y1 + gap && b.y0 < a.y1 + gap;

/** A small building: its walls, its room, a door on the side facing a point, a window on each long side. */
function smallBuilding(l: Level, r: Rect, name: string, toward: P, t = 0.4) {
  l.wall(rectPts(r), t, true);
  l.room(name, rectPts(r));
  const cx = (r.x0 + r.x1) / 2;
  const cy = (r.y0 + r.y1) / 2;
  const dx = toward[0] - cx;
  const dy = toward[1] - cy;
  if (Math.abs(dx) / wOf(r) > Math.abs(dy) / hOf(r)) l.door(dx > 0 ? r.x1 : r.x0, clamp(cy + dy * 0.2, r.y0 + 1.2, r.y1 - 1.2), 90, 1.2);
  else l.door(clamp(cx + dx * 0.2, r.x0 + 1.2, r.x1 - 1.2), dy > 0 ? r.y1 : r.y0, 0, 1.2);
  if (wOf(r) >= hOf(r)) {
    if (wOf(r) > 4) for (const y of [r.y0, r.y1]) if (Math.abs(y - (dy > 0 ? r.y1 : r.y0)) > 1e-6 || Math.abs(dx) / wOf(r) > Math.abs(dy) / hOf(r)) l.window(cx + (dx > 0 ? -1 : 1) * wOf(r) * 0.2, y, 0, 1);
  } else if (hOf(r) > 4) for (const x of [r.x0, r.x1]) if (Math.abs(x - (dx > 0 ? r.x1 : r.x0)) > 1e-6 || Math.abs(dy) / hOf(r) >= Math.abs(dx) / wOf(r)) l.window(x, cy + (dy > 0 ? -1 : 1) * hOf(r) * 0.2, 90, 1);
}

// ---------------------------------------------------------------- a mine

/**
 * A mine: on the ground, its pithead (a fenced yard, the headframe over the shaft, a winding house
 * and the sheds round it); below, a level of tunnels for each level below ground, branching from
 * the shaft, with chambers where the ore was cut out, reaching out under the ground round the
 * pithead. A ladderway runs down the shaft through every level.
 */
export function mine(levels: Level[], F: Rect, sheet: Rect, rand: () => number) {
  const g = Math.max(0, levels.findIndex((l) => !l.below));
  const sx = (F.x0 + F.x1) / 2 + (rand() - 0.5) * wOf(F) * 0.15;
  const sy = (F.y0 + F.y1) / 2 + (rand() - 0.5) * hOf(F) * 0.1;
  const S: P = [sx, sy];
  // The ladderway down the shaft, from the pithead to the deepest level.
  for (let i = 0; i < g; i++) stair(levels, i, sx, sy, 'straight', 270, 1, 2.4);

  // The pithead.
  const pit = levels[g];
  if (pit) {
    const Y = inset(F, 1.5);
    pit.wall(rectPts(Y), 0.18, true);
    pit.room('Yard', rectPts(Y), true);
    const gateX = clamp(sx, Y.x0 + 4, Y.x1 - 4);
    pit.door(gateX, Y.y1, 0, 4, 'arch');
    furniture(pit, 'headframe', sx, sy, 0, 3.4);
    const sheds: [string, number, number][] = [
      ['Winding house', 8, 6],
      ['Ore store', 7, 5],
      ['Smithy', 6, 5],
      ['Office', 5, 4],
      ['Store', 5, 4],
    ];
    const scale = clamp(Math.min(wOf(Y), hOf(Y)) / 50, 0.6, 1.4);
    const placed: Rect[] = [{ x0: sx - 3.2, y0: sy - 3.2, x1: sx + 3.2, y1: sy + 3.2 }];
    // The way from the gate to the shaft is kept clear.
    const lane: Rect = { x0: Math.min(gateX, sx) - 2.5, y0: sy, x1: Math.max(gateX, sx) + 2.5, y1: Y.y1 };
    let winding: Rect | null = null;
    for (const [k, [name, bw0, bh0]] of sheds.entries()) {
      const turn = rand() < 0.5;
      const bw = (turn ? bh0 : bw0) * scale;
      const bh = (turn ? bw0 : bh0) * scale;
      let best: { r: Rect; v: number } | null = null;
      for (let y = Y.y0 + 1.5; y + bh <= Y.y1 - 1.5; y += 1)
        for (let x = Y.x0 + 1.5; x + bw <= Y.x1 - 1.5; x += 1) {
          const r: Rect = { x0: x, y0: y, x1: x + bw, y1: y + bh };
          if (placed.some((q) => boxesOverlap(r, q, 2.5)) || boxesOverlap(r, lane, 0)) continue;
          // The winding house beside the shaft, the rest round the yard.
          const d = Math.hypot((r.x0 + r.x1) / 2 - sx, (r.y0 + r.y1) / 2 - sy);
          const v = (k === 0 ? d : Math.abs(d - Math.min(wOf(Y), hOf(Y)) * 0.32)) + rand() * 6;
          if (!best || v < best.v) best = { r, v };
        }
      if (!best) continue;
      placed.push(best.r);
      smallBuilding(pit, best.r, name, S);
      if (k === 0) winding = best.r;
    }
    // Spoil heaps by the fence, away from the gate.
    for (let i = 0; i < 2; i++) {
      const corner: P = [i === 0 ? Y.x0 + 4 : Y.x1 - 4, Y.y0 + 4];
      if (!placed.some((q) => boxesOverlap(q, { x0: corner[0] - 3, y0: corner[1] - 3, x1: corner[0] + 3, y1: corner[1] + 3 }, 0.5))) furniture(pit, 'ore', corner[0], corner[1], 0, 4 + rand() * 1.5);
    }
    // A loft over the winding house, up its own stair.
    if (winding && levels.length > g + 1) {
      const W = winding;
      for (let i = g + 1; i < levels.length; i++) {
        levels[i].wall(rectPts(W), 0.4, true);
        levels[i].room(i === levels.length - 1 ? 'Loft' : 'Upper floor', rectPts(W));
        levels[i].window((W.x0 + W.x1) / 2, W.y0, 0, 1);
      }
      const along = wOf(W) >= hOf(W);
      const L = Math.min(2.6, (along ? wOf(W) : hOf(W)) * 0.45);
      const x = along ? W.x1 - 0.4 - L / 2 : W.x1 - 0.95;
      const y = along ? W.y0 + 0.95 : W.y0 + 0.4 + L / 2;
      for (let i = g; i < levels.length - 1; i++) stair(levels, i, x, y, 'straight', along ? 0 : 90, 0.9, L);
    }
  }

  // The tunnels, a level for each level below ground (the deepest first): under the whole sheet, not only the pithead.
  const room = inset(sheet, 2);
  for (let i = 0; i < g; i++) {
    const l = levels[i];
    const deepest = i === 0;
    const first = i === g - 1;
    l.room(first ? 'Shaft station' : 'Landing', rough({ x0: sx - 3, y0: sy - 2.5, x1: sx + 3, y1: sy + 2.5 }, rand));
    const dirs: P[] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    // Two to four drifts from the shaft.
    const order = dirs.map((d) => ({ d, v: rand() })).sort((a, b) => a.v - b.v);
    const count = 2 + Math.floor(rand() * 3);
    const ends: { p: P; d: P }[] = [];
    const tunnel = (a: P, b: P, w: number) => {
      const r: Rect = { x0: Math.min(a[0], b[0]) - w / 2, y0: Math.min(a[1], b[1]) - w / 2, x1: Math.max(a[0], b[0]) + w / 2, y1: Math.max(a[1], b[1]) + w / 2 };
      l.room('', rough(r, rand, 0.12));
    };
    /** How far a tunnel can run from p the way d before it reaches the edge of the ground. */
    const reach = (p: P, d: P) => (d[0] > 0 ? room.x1 - p[0] : d[0] < 0 ? p[0] - room.x0 : d[1] > 0 ? room.y1 - p[1] : p[1] - room.y0);
    for (let k = 0; k < count; k++) {
      const d = order[k].d;
      const max = reach(S, d);
      if (max < 6) continue;
      let p: P = [sx + d[0] * 2.5, sy + d[1] * 2.5];
      let len = clamp(max * (0.55 + rand() * 0.4), 6, max - 1);
      // A jog part of the way along.
      const jog = rand() < 0.45 && len > 12;
      const legs = jog ? [len * (0.4 + rand() * 0.2), 0] : [len];
      if (jog) legs[1] = len - legs[0];
      for (let j = 0; j < legs.length; j++) {
        const q: P = [p[0] + d[0] * legs[j], p[1] + d[1] * legs[j]];
        tunnel(p, q, 2);
        // Crosscuts off it.
        const steps = Math.floor(legs[j] / 6);
        for (let s = 1; s <= steps; s++) {
          if (rand() > 0.5) continue;
          const at: P = [p[0] + d[0] * s * 6 * (0.85 + rand() * 0.3), p[1] + d[1] * s * 6 * (0.85 + rand() * 0.3)];
          const side: P = rand() < 0.5 ? [-d[1], d[0]] : [d[1], -d[0]];
          const m = reach(at, side);
          if (m < 5) continue;
          const cl = clamp(4 + rand() * 9, 4, m - 1);
          const e: P = [at[0] + side[0] * cl, at[1] + side[1] * cl];
          tunnel(at, e, 1.8);
          ends.push({ p: e, d: side });
        }
        p = q;
        if (jog && j === 0) {
          const side: P = rand() < 0.5 ? [-d[1], d[0]] : [d[1], -d[0]];
          const sj = clamp(2 + rand() * 3, 0, reach(p, side) - 2);
          if (sj > 1) {
            const q2: P = [p[0] + side[0] * sj, p[1] + side[1] * sj];
            tunnel(p, q2, 2);
            p = q2;
          }
          len = legs[1];
        }
      }
      ends.push({ p, d });
      // A cart somewhere along the drift.
      const t = 0.35 + rand() * 0.3;
      furniture(l, 'cart', sx + d[0] * (2.5 + len * t), sy + d[1] * (2.5 + len * t), Math.atan2(d[1], d[0]) + Math.PI / 2, 0.9);
    }
    // Chambers at the ends: stopes where the ore was cut out, one larger.
    let big = true;
    for (const { p, d } of ends.sort(() => rand() - 0.5)) {
      if (rand() < 0.35 && !big) continue;
      const along = big ? 6 + rand() * 3 : 3.5 + rand() * 3;
      const across = big ? 5 + rand() * 2 : 3 + rand() * 2;
      const cx = p[0] + d[0] * (along / 2 - 0.5);
      const cy = p[1] + d[1] * (along / 2 - 0.5);
      const hw = (d[0] ? along : across) / 2;
      const hh = (d[0] ? across : along) / 2;
      const r: Rect = { x0: Math.max(room.x0, cx - hw), y0: Math.max(room.y0, cy - hh), x1: Math.min(room.x1, cx + hw), y1: Math.min(room.y1, cy + hh) };
      if (wOf(r) < 2.5 || hOf(r) < 2.5) continue;
      l.room(big ? 'Ore chamber' : 'Stope', rough(r, rand, 0.25));
      big = false;
    }
    // Beside the shaft: a pump room at the bottom, a store at the top.
    if (deepest || first) {
      const side = rand() < 0.5 ? 1 : -1;
      const r: Rect = side > 0 ? { x0: sx + 3, y0: sy + 0.5, x1: sx + 7, y1: sy + 4 } : { x0: sx - 7, y0: sy + 0.5, x1: sx - 3, y1: sy + 4 };
      if (r.x0 > room.x0 && r.x1 < room.x1 && r.y1 < room.y1) l.room(deepest && g > 1 ? 'Pump room' : 'Store', rough(r, rand, 0.15));
    }
  }
}

// ---------------------------------------------------------------- a monument

/**
 * A monument: its base, a few steps all round up to a platform with the monument on it; with more
 * than one floor, sheer tiers stepping in above the base, each standing solid on the terrace below
 * it, with a flight up its south face; below ground, a vault under it, reached by a stair from the
 * base.
 */
export function monument(levels: Level[], F: Rect, rand: () => number) {
  const g = Math.max(0, levels.findIndex((l) => !l.below));
  const top = levels.length - 1;
  const N = top - g + 1;
  const m = Math.min(wOf(F), hOf(F));
  const cx = (F.x0 + F.x1) / 2;
  const cy = (F.y0 + F.y1) / 2;
  // The base's steps, and the terraces above it, each set in by the same band.
  const n = clamp(Math.round(m / 3), 1, 4);
  const s = clamp(m * 0.06, 0.3, 0.55);
  const platform = clamp(m * 0.3, 1.6, 24);
  const band = N > 1 ? Math.max(0, (m - platform) / 2 - n * s) / (N - 1) : 0;
  const outline = (u: number): Rect => (u === 0 ? F : inset(F, n * s + u * band));
  /** The flat top of a tier: inside the base's steps; a terrace's whole top. */
  const flat = (u: number): Rect => (u === 0 ? inset(F, n * s) : outline(u));
  for (let u = 0; u < N; u++) {
    const l = levels[g + u];
    const T = outline(u);
    if (u < N - 1) {
      // A terrace round the tier above, which stands on it solid: the terrace's floor is a ring.
      const U = outline(u + 1);
      l.room('Terrace', ring(T, U));
      l.wall(rectPts(U), 0.2, true);
      // A flight up its south face, onto it.
      const L = clamp(band * 0.8, 0.9, 4);
      stair(levels, g + u, cx, U.y1 + L / 2, 'straight', 270, clamp(wOf(U) * 0.22, 0.8, 3), L);
    } else l.room('Platform', rectPts(T));
    l.wall(rectPts(T), u === 0 ? 0.14 : 0.2, true);
    if (u === 0) for (let k = 1; k <= n; k++) l.wall(rectPts(inset(T, k * s)), 0.06, true);
  }
  // The monument on the top, a little north of the middle when a flight comes up from the south.
  const P = flat(N - 1);
  const pm = Math.min(wOf(P), hOf(P));
  const size = clamp(pm * 0.42, 0.6, 12);
  const l = levels[top];
  furniture(l, 'statue', cx, cy - (N > 1 ? pm * 0.08 : 0), 0, size);
  if (pm >= 6)
    for (const [ux, uy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ])
      furniture(l, 'brazier', cx + ux * (wOf(P) / 2 - 0.8), cy + uy * (hOf(P) / 2 - 0.8), 0, 0.6);
  // The vault below, the deeper ones smaller; a stair down from the base's flat top on its west side.
  if (g > 0) {
    const B = flat(0);
    const sl = clamp(hOf(B) * 0.4, 1.2, 3.2);
    const sw = clamp(wOf(B) * 0.12, 0.8, 1.2);
    for (let i = 0; i < g; i++) {
      const V = inset(F, 0.4 + (g - 1 - i) * 0.6);
      if (wOf(V) < 2.5 || hOf(V) < 2.5) continue;
      levels[i].wall(rectPts(V), 0.6, true);
      levels[i].room(i === g - 1 ? 'Vault' : 'Lower vault', rectPts(V));
    }
    stair(levels, g - 1, B.x0 + 0.35 + sw / 2, cy, 'straight', 90, sw, sl);
    for (let i = 0; i < g - 1; i++) {
      const V = inset(F, 0.4 + (g - 1 - i) * 0.6);
      stair(levels, i, V.x1 - 0.3 - 0.15 - sw / 2, cy + (rand() - 0.5) * 0.2, 'straight', 270, sw, clamp(hOf(V) * 0.4, 1.2, 3.2));
    }
  }
}

// ---------------------------------------------------------------- a battlefield

/**
 * A battlefield: two armies' camps facing each other across the field, each inside a palisade with
 * a gate toward the enemy and one behind; rows of tents along lanes, the commander's pavilion at
 * the back, campfires, horse lines and wagons; stakes before each camp.
 */
export function battlefield(levels: Level[], F: Rect, rand: () => number) {
  const l = levels[Math.max(0, levels.findIndex((q) => !q.below))];
  if (!l) return;
  const W = wOf(F);
  const H = hOf(F);
  const cw = Math.min(120, W * 0.3);
  const ch = Math.min(160, H * (0.5 + rand() * 0.2));
  for (const side of [-1, 1]) {
    const name = side < 0 ? 'West camp' : 'East camp';
    const cy = (F.y0 + F.y1) / 2 + (rand() - 0.5) * (H - ch) * 0.6;
    const x0 = side < 0 ? F.x0 + 3 + rand() * W * 0.04 : F.x1 - 3 - cw - rand() * W * 0.04;
    const C: Rect = { x0, y0: cy - ch / 2, x1: x0 + cw, y1: cy + ch / 2 };
    l.wall(rectPts(C), 0.5, true);
    l.room(name, rectPts(C), true);
    const front = side < 0 ? C.x1 : C.x0;
    const back = side < 0 ? C.x0 : C.x1;
    l.door(front, cy, 90, 5, 'arch');
    l.door(back, cy, 90, 5, 'arch');
    // The commander's pavilion at the back, on the main lane.
    const pr = clamp(ch * 0.07, 3, 6);
    const px = back - side * (pr + 5);
    furniture(l, 'pavilion', px, cy, 0, pr * 2);
    // Rows of tents either side of the main lane, facing it; the back of the camp kept for the horses and wagons.
    const tw = 3;
    const td = 3.9;
    const tx0 = side < 0 ? C.x0 + 9 : C.x0 + 3;
    const tx1 = side < 0 ? C.x1 - 3 : C.x1 - 9;
    for (let x = tx0; x + tw <= tx1; x += tw + 2.2)
      for (let y = C.y0 + 3; y + td <= C.y1 - 3; y += td + 1.6) {
        const mx = x + tw / 2;
        const my = y + td / 2;
        if (Math.abs(my - cy) < td / 2 + 3) continue;
        if (Math.hypot(mx - px, my - cy) < pr + 5) continue;
        if (rand() < 0.08) continue;
        // Facing the main lane.
        furniture(l, 'tent', mx, my, my < cy ? 0 : Math.PI, tw);
      }
    // Campfires along the main lane.
    for (let x = tx0 + 5; x < tx1 - 3; x += 12 + rand() * 6) if (Math.abs(x - px) > pr + 3) furniture(l, 'campfire', x, cy + (rand() < 0.5 ? -1.6 : 1.6), 0, 1.2);
    // Horse lines and wagons along the back, off the main lane.
    const hx = back - side * 1.6;
    for (let y = C.y0 + 4; y < C.y1 - 4; y += 4.5) if (Math.abs(y - cy) > 6) furniture(l, 'trough', hx, y, side < 0 ? -Math.PI / 2 : Math.PI / 2, 2.6);
    for (let y = C.y0 + 4; y < C.y1 - 4; y += 3.4) if (Math.abs(y - cy) > 7 && rand() < 0.6) furniture(l, 'wagon', back - side * 5.5, y, Math.PI / 2 + (rand() - 0.5) * 0.15, 1.7);
    // Stakes before the camp, either side of the gate.
    const sx = front - side * 7;
    for (let y = C.y0 + 2; y < C.y1 - 2; y += 6) if (Math.abs(y + 2 - cy) > 6) furniture(l, 'stakes', sx, y + 2, side < 0 ? -Math.PI / 2 : Math.PI / 2, 5);
  }
}

// ---------------------------------------------------------------- water's edges

/** A ragged line from a to b, a point about every 3 m, the inner ones moved up to amp to either side. */
function bank(a: P, b: P, rand: () => number, amp: number): P[] {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.round(len / 3));
  const nx = -(b[1] - a[1]) / (len || 1);
  const ny = (b[0] - a[0]) / (len || 1);
  const out: P[] = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    // A wander rather than a jitter: each point near the last.
    j = i === 0 || i === n ? 0 : clamp(j + (rand() - 0.5) * amp, -amp, amp);
    out.push([a[0] + (b[0] - a[0]) * t + nx * j, a[1] + (b[1] - a[1]) * t + ny * j]);
  }
  return out;
}

// ---------------------------------------------------------------- a bridge

/**
 * A bridge, laid out running east to west (turned afterward where it runs north to south): its
 * deck over a river running north to south under its middle, parapets along both sides, a refuge
 * over each pier's cutwater; a gate tower at each end (one in the middle of a short bridge) with
 * the road through it, a guardroom and stair beside the passage, and the tower's rooms on the
 * floors above.
 */
export function bridge(levels: Level[], F: Rect, sheet: Rect, rand: () => number) {
  const g = Math.max(0, levels.findIndex((l) => !l.below));
  const top = levels.length - 1;
  const L = wOf(F);
  const Dw = hOf(F);
  const t = clamp(Dw * 0.12, 0.6, 1);
  const tl = clamp(Dw * 0.9, 5, 9);
  const both = L >= 24;
  // The towers, along the deck.
  const towers: [number, number][] = both
    ? [
        [F.x0, F.x0 + tl],
        [F.x1 - tl, F.x1],
      ]
    : [[(F.x0 + F.x1) / 2 - tl / 2, (F.x0 + F.x1) / 2 + tl / 2]];
  // The river under the middle, its banks clear of the towers at the ends.
  const clearEnd = both ? tl + 2 : 2;
  const wx0 = F.x0 + Math.max(L * (0.12 + rand() * 0.1), clearEnd);
  const wx1 = F.x1 - Math.max(L * (0.12 + rand() * 0.1), clearEnd);
  const riverAt = wx1 - wx0 > 3;
  const west = bank([wx0, sheet.y0], [wx0, sheet.y1], rand, 1.2);
  const east = bank([wx1, sheet.y1], [wx1, sheet.y0], rand, 1.2);
  // The piers: a span of about 8 to 14 m between them.
  const spans = riverAt ? Math.max(1, Math.round((wx1 - wx0) / (9 + rand() * 4))) : 0;
  const piers: number[] = [];
  for (let k = 1; k < spans; k++) piers.push(wx0 + ((wx1 - wx0) * k) / spans);
  const pw = clamp(Dw * 0.45, 1.6, 3);
  const deckY0 = F.y0;
  const deckY1 = F.y1;
  const cy = (deckY0 + deckY1) / 2;
  for (let i = g; i <= top; i++) if (riverAt) levels[i].water([...west, ...east]);

  const deck = levels[g];
  // The deck between the towers (or either side of the one in the middle), with its refuges.
  const spansOfDeck: [number, number][] = both
    ? [[towers[0][1], towers[1][0]]]
    : [
        [F.x0, towers[0][0]],
        [towers[0][1], F.x1],
      ];
  spansOfDeck.forEach(([a, b], k) => {
    if (b - a < 0.5) return;
    deck.room(k === 0 ? 'Deck' : '', rectPts({ x0: a, y0: deckY0, x1: b, y1: deckY1 }));
    // A parapet along each side, out round the refuges over the piers.
    for (const side of [-1, 1]) {
      const y = side < 0 ? deckY0 : deckY1;
      const line: P[] = [[a, y]];
      for (const px of piers) {
        if (px - pw / 2 < a + 0.5 || px + pw / 2 > b - 0.5) continue;
        line.push([px - pw / 2, y], [px, y + side * pw * 0.8], [px + pw / 2, y]);
        deck.room('', [
          [px - pw / 2, y],
          [px, y + side * pw * 0.8],
          [px + pw / 2, y],
        ]);
      }
      line.push([b, y]);
      deck.wall(line, 0.4);
    }
  });
  // The towers.
  const sd = 2.1;
  for (const [x0, x1] of towers) {
    const R: Rect = { x0, y0: deckY0 - sd - t / 2, x1, y1: deckY1 + t / 2 };
    const inner = inset(R, t / 2);
    for (let i = g; i <= top; i++) levels[i].wall(rectPts(R), t, true);
    // On the deck: the gate passage, and the guardroom with the stair beside it.
    deck.room('Gate passage', rectPts({ x0: inner.x0, y0: deckY0, x1: inner.x1, y1: inner.y1 }));
    deck.room('Guardroom', rectPts({ x0: inner.x0, y0: inner.y0, x1: inner.x1, y1: deckY0 }));
    deck.wall(
      [
        [inner.x0, deckY0],
        [inner.x1, deckY0],
      ],
      0.4,
    );
    deck.door(inner.x1 - 1, deckY0, 0, 0.9);
    const gw = clamp(Dw - 1.2, 1.6, 4);
    for (const x of [x0, x1]) {
      // A portcullis on the face away from the river; an arch toward it (or both ways in the middle).
      const outward = both ? (x === F.x0 || x === F.x1 ? 'portcullis' : 'arch') : 'portcullis';
      deck.door(x, (deckY0 + deckY1) / 2, 90, gw, outward);
    }
    // The floors above: one room each, windows to the river, the top open to the sky.
    for (let i = g + 1; i <= top; i++) {
      const l = levels[i];
      l.room(i === top ? 'Tower top' : 'Guardroom', rectPts(inner), i === top);
      for (const x of [x0, x1]) l.window(x, cy, 90, 0.8, 'slit');
      l.window((x0 + x1) / 2, R.y1, 0, 0.8, 'slit');
    }
    // The stair up, in the guardroom's corner by the passage wall.
    const r = 0.8;
    const sx = inner.x0 + 0.15 + r;
    const sy = deckY0 - 0.2 - r - 0.05;
    for (let i = g; i < top; i++) stair(levels, i, sx, sy, 'spiral', 270, r * 2, r * 2);
  }
}

// ---------------------------------------------------------------- a port

/**
 * A port, laid out with its water to the south (turned afterward to face another way): a quay
 * along the water, stone-edged, with piers out into the harbour; a row of warehouses behind the
 * quay, their doors onto it, with lofts above and cellars below; bollards along the quay and the
 * piers, and cranes.
 */
export function port(levels: Level[], F: Rect, sheet: Rect, rand: () => number) {
  const g = Math.max(0, levels.findIndex((l) => !l.below));
  const top = levels.length - 1;
  const W = wOf(F);
  const D = hOf(F);
  const quayDepth = clamp(D * 0.14, 3, 10);
  // The quay's edge: a little past the middle, with room behind it for a row of warehouses at least 4 m deep.
  const qy = Math.max(F.y0 + D * (0.55 + rand() * 0.07), Math.min(F.y1, F.y0 + 5 + quayDepth));
  // The harbour: the quay's straight edge across the footprint, the shore ragged beyond it.
  const harbour: P[] = [
    [sheet.x0, sheet.y1],
    ...bank([sheet.x0, qy + (rand() - 0.5) * 3], [F.x0, qy], rand, 1),
    ...bank([F.x1, qy], [sheet.x1, qy + (rand() - 0.5) * 3], rand, 1),
    [sheet.x1, sheet.y1],
  ];
  for (let i = g; i <= top; i++) levels[i].water(harbour);
  const q = levels[g];
  // The quay, edged with stone.
  q.room('Quay', rectPts({ x0: F.x0, y0: qy - quayDepth, x1: F.x1, y1: qy }));
  q.wall(
    [
      [F.x0, qy],
      [F.x1, qy],
    ],
    0.7,
  );
  // Piers out into the harbour.
  const n = clamp(Math.round(W / 35), 1, 3);
  const plen = Math.min(18, (sheet.y1 - qy) * 0.75);
  const pierW = 5;
  const piers: number[] = [];
  for (let k = 0; k < n; k++) piers.push(F.x0 + (W * (k + 0.5)) / n + (rand() - 0.5) * Math.min(8, W / n - pierW * 2));
  for (const px of piers) {
    if (plen < 4) break;
    const x0 = px - pierW / 2;
    const x1 = px + pierW / 2;
    q.room('Pier', rectPts({ x0, y0: qy, x1, y1: qy + plen }));
    q.wall(
      [
        [x0, qy],
        [x0, qy + plen],
        [x1, qy + plen],
        [x1, qy],
      ],
      0.5,
    );
    for (let y = qy + 3; y < qy + plen - 0.5; y += 5) for (const x of [x0 + 0.55, x1 - 0.55]) furniture(q, 'bollard', x, y, 0, 0.4);
    furniture(q, 'bollard', px, qy + plen - 0.55, 0, 0.4);
  }
  // Bollards along the quay's edge, clear of the piers; cranes.
  for (let x = F.x0 + 3; x < F.x1 - 2; x += 6) if (!piers.some((px) => Math.abs(x - px) < pierW / 2 + 0.8)) furniture(q, 'bollard', x, qy - 0.6, 0, 0.4);
  const cranes = clamp(Math.floor(W / 40), 1, 4);
  for (let k = 0; k < cranes; k++) {
    let x = F.x0 + (W * (k + 0.5)) / cranes;
    // Beside a pier's foot, not on it.
    if (piers.some((px) => Math.abs(x - px) < pierW)) x += pierW * 1.4;
    if (x < F.x1 - 3) furniture(q, 'crane', x, qy - 2.2, 0, 3);
  }
  // The warehouses, in a row behind the quay, lanes between some of them.
  const wy1 = qy - quayDepth;
  const wd = clamp(wy1 - F.y0 - 1, 0, 16);
  if (wd < 4) return;
  const wy0 = wy1 - wd;
  let x = F.x0 + 1;
  const sheds: Rect[] = [];
  while (x < F.x1 - 6) {
    const w = Math.min(10 + rand() * 8, F.x1 - 1 - x);
    if (w < 6) break;
    sheds.push({ x0: x, y0: wy0, x1: x + w, y1: wy1 });
    x += w + (rand() < 0.45 ? 4 : 0);
  }
  for (const [k, R] of sheds.entries()) {
    const cx = (R.x0 + R.x1) / 2;
    for (let i = 0; i <= top; i++) {
      const l = levels[i];
      l.wall(rectPts(R), 0.5, true);
      l.room(l.below ? 'Cellar' : i === g ? 'Warehouse' : 'Loft', rectPts(R));
      if (!l.below && i > g) for (const xx of [R.x0 + wOf(R) * 0.3, R.x1 - wOf(R) * 0.3]) l.window(xx, R.y1, 0, 1);
    }
    q.door(cx, R.y1, 0, 2.4, 'double');
    q.window(R.x0 + wOf(R) * 0.2, R.y0, 0, 1);
    // A hoist door in the loft over the quay (a window); the stair along the back wall.
    const sl = Math.min(3, wOf(R) * 0.3);
    const sxx = k % 2 ? R.x1 - 0.25 - 0.3 - sl / 2 : R.x0 + 0.25 + 0.3 + sl / 2;
    for (let i = 0; i < top; i++) stair(levels, i, sxx, R.y0 + 0.25 + 0.15 + 0.5, 'straight', k % 2 ? 180 : 0, 1, sl);
  }
}
