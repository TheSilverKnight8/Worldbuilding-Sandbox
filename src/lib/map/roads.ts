import { seededRandom } from '../rng';
import type { Cliff, Road, RoadKind, RoadStretch } from '../world/types';
import type { Pt } from './art/ink';
import { cliffFaces } from './cliffs';
import { cellAt, type Graph } from './graph';
import { iconBox, insideIcon, placementLook, type Placement } from './icons';
import type { NoisyEdges } from './noisy';
import type { RiverShape } from './rivers';

// Roads (Stage 8). Caleb: as Nortantis does, a road drawn on polygons runs from polygon middle
// to polygon middle (where settlements stand), and a freehand road runs through any points.
// What each stretch is, is worked out from the map each time it is drawn, and can be set by
// hand (Caleb: automatic, changeable): a bridge where it crosses a river; a tunnel where it
// runs under a mountain or volcano, with a portal at each end; a mountain pass, between rock
// walls, where it runs among mountains but not under a peak. A fortified road (built walls
// along both sides) and a bridge over other water are set by hand. Where a road goes down a
// cliff's face it zigzags down it (switchbacks). Over water with no bridge it is not drawn.
// Caleb picked the look from samples: a dashed line, the road hidden inside a tunnel.
//
// Maritime routes (after Stage 11, Caleb: wherever is realistic) are roads marked `water`: over
// the sea and lakes and along rivers, as boats went; where a route crosses land (round a
// waterfall, or from one waterway to the next) the boat was carried, as on a portage, and the
// line runs on across it. Drawn in longer, finer dashes (his pick), with no stretches.

/** What a stretch of a road is drawn as: its kind, or water (not drawn) or a cliff's face (drawn as switchbacks over the face). */
export type Piece = RoadKind | 'water' | 'face';

export interface Bridge {
  /** Along the road: a short straight one over a river, or the road's own line over other water. */
  pts: Pt[];
  /** The deck's width, in map units. */
  width: number;
}

/** A road as drawn, worked out once per road: in map units. */
export interface RoadDrawing {
  id: string;
  /** A maritime route: only its line is drawn (no pieces, bridges or walls). */
  water?: boolean;
  box: [number, number, number, number];
  /** The road's line (smoothed) in stretches of one kind each: where each runs along the road's points (from, to), and whether it was set by hand. */
  pieces: { kind: Piece; pts: Pt[]; from: number; to: number; hand: boolean }[];
  /** The road's line as drawn, with how far along its points each point is: for finding the road under the cursor and where along it. */
  line: [number, number, number][];
  bridges: Bridge[];
  /** A pass's rock walls: their rims, the hatching down the faces that face the viewer, and the slopes falling away outside. */
  rims: Path2D;
  faces: Path2D;
  slopes: Path2D;
  /** A fortified road's walls: their lines, battlements, and towers (centers). */
  walls: Path2D;
  battlements: Path2D;
  towers: Pt[];
  /** A tunnel's mouths: where, and which way the road runs into the tunnel. */
  portals: { x: number; y: number; angle: number }[];
  /** The road zigzagging down a cliff's face. */
  switchbacks: Pt[][];
}

function hashId(id: string) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Corner cutting that carries a third number (how far along the road's points) with each point. */
function chaikin3(pts: [number, number, number][], times: number) {
  let p = pts;
  for (let t = 0; t < times; t++) {
    if (p.length < 3) return p;
    const out: [number, number, number][] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i];
      const b = p[i + 1];
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25, a[2] * 0.75 + b[2] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75, a[2] * 0.25 + b[2] * 0.75]);
    }
    out.push(p[p.length - 1]);
    p = out;
  }
  return p;
}

/** How far along its points each of a road's points is (map units): what stretches set by hand are measured in. */
export function roadRun(points: Pt[]) {
  const s = [0];
  for (let i = 1; i < points.length; i++) s.push(s[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  return s;
}

interface Sample {
  x: number;
  y: number;
  /** How far along the road's points. */
  s: number;
  /** Which way the road runs here. */
  a: number;
}

/** The road's smoothed line, every `step` along it, evened out over `smoothing` either way (except where `keep` says a point stays put). */
function samplesOf(points: Pt[], step: number, smoothing: number, keep?: (x: number, y: number) => boolean): Sample[] {
  const run = roadRun(points);
  const line = chaikin3(
    points.map((p, i) => [p[0], p[1], run[i]]),
    3,
  );
  const out: Sample[] = [];
  let carry = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay, as] = line[i - 1];
    const [bx, by, bs] = line[i];
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 1e-9) continue;
    const a = Math.atan2(by - ay, bx - ax);
    let d = carry;
    while (d < len) {
      const t = d / len;
      out.push({ x: ax + (bx - ax) * t, y: ay + (by - ay) * t, s: as + (bs - as) * t, a });
      d += step;
    }
    carry = d - len;
  }
  const [lx, ly, ls] = line[line.length - 1];
  out.push({ x: lx, y: ly, s: ls, a: 0 });
  // Evened out along about a polygon either way (the middles of polygons zigzag), the ends kept where they are.
  const k = Math.max(1, Math.round(smoothing / step));
  const fixed = keep ? out.map((p) => keep(p.x, p.y)) : null;
  for (let pass = 0; pass < 2 && out.length > 2; pass++) {
    const xs = out.map((p) => p.x);
    const ys = out.map((p) => p.y);
    for (let i = 1; i < out.length - 1; i++) {
      if (fixed?.[i]) continue;
      const w = Math.min(k, i, out.length - 1 - i);
      let sx = 0;
      let sy = 0;
      for (let j = i - w; j <= i + w; j++) {
        sx += xs[j];
        sy += ys[j];
      }
      out[i].x = sx / (2 * w + 1);
      out[i].y = sy / (2 * w + 1);
    }
  }
  for (let i = 0; i < out.length; i++) {
    const a = out[Math.max(0, i - 1)];
    const b = out[Math.min(out.length - 1, i + 1)];
    out[i].a = Math.atan2(b.y - a.y, b.x - a.x);
  }
  return out;
}

/** Where segments a-b and c-d cross: how far along each (0..1), or null. */
function crossing(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number) {
  const rx = bx - ax;
  const ry = by - ay;
  const sx = dx - cx;
  const sy = dy - cy;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((cx - ax) * sy - (cy - ay) * sx) / den;
  const u = ((cx - ax) * ry - (cy - ay) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { t, u } : null;
}

/** Runs of the same value in a list: [start, end] index pairs (end inclusive). */
function runsOf<T>(list: T[], same: (a: T, b: T) => boolean) {
  const out: [number, number][] = [];
  let i = 0;
  while (i < list.length) {
    let e = i;
    while (e + 1 < list.length && same(list[e + 1], list[i])) e++;
    out.push([i, e]);
    i = e + 1;
  }
  return out;
}

/**
 * The roads as drawn: each road's line through its points (smoothed), cut into stretches by
 * what the map makes of them (or what was set by hand), with the bridges, walls, tunnel mouths
 * and switchbacks they need. `icons` are the map's icons (the mountains and volcanoes make
 * tunnels and passes), `rivers` the rivers as drawn, `cliffs` the map's cliffs.
 */
export function roadDrawings(roads: Road[], g: Graph, noisy: NoisyEdges, land: Uint8Array, icons: Placement[], rivers: RiverShape[], cliffs: Cliff[]): RoadDrawing[] {
  const sp = g.spacing;
  const step = sp * 0.08;
  const peaks = icons
    .filter((p) => p.set === 'mountain' || p.set === 'volcano')
    .map((p) => {
      const b = iconBox(p, placementLook(p));
      return { p, x: p.x + b.left + b.width / 2, y: p.y + b.top + b.height * 0.64, size: p.size };
    });
  const faces = cliffs.length ? cliffFaces(cliffs, g, noisy) : [];
  const out: RoadDrawing[] = [];
  for (const road of roads) {
    if (road.points.length < 2) continue;
    if (road.water) {
      // A maritime route: its line, evened out where it runs through the middles of water
      // polygons (they zigzag; more than a road, so a crossing reads as a smooth curve), kept as
      // it is along rivers and over land.
      const S = samplesOf(road.points, step, sp * 1.3, (x, y) => {
        const c = cellAt(g, x, y);
        return c >= 0 && land[c] === 1;
      });
      if (S.length < 2) continue;
      const xs = S.map((p) => p.x);
      const ys = S.map((p) => p.y);
      const pad = sp;
      const empty = new Path2D();
      out.push({
        id: road.id,
        water: true,
        box: [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad],
        pieces: [],
        line: S.map((p) => [p.x, p.y, p.s]),
        bridges: [],
        rims: empty,
        faces: empty,
        slopes: empty,
        walls: empty,
        battlements: empty,
        towers: [],
        portals: [],
        switchbacks: [],
      });
      continue;
    }
    const r = seededRandom(hashId(road.id));
    const S = samplesOf(road.points, step, sp * 0.6);
    if (S.length < 2) continue;
    const n = S.length;
    // ---- What the map makes of each point: water, under a peak (tunnel), among mountains (pass), or road.
    const kind: Piece[] = S.map((p) => {
      const c = cellAt(g, p.x, p.y);
      if (c < 0 || !land[c]) return 'water';
      let among = 0;
      for (const k of peaks) {
        // Under the mountain's drawing (its outline as drawn): a tunnel.
        if (Math.abs(p.x - k.p.x) < k.size * 0.6 && p.y < k.p.y + k.size * 0.05 && p.y > k.p.y - k.size && insideIcon(k.p, p.x, p.y)) return 'tunnel';
        if (Math.hypot(p.x - k.x, p.y - k.y) < k.size * 0.8) among++;
      }
      return among >= 2 ? 'pass' : 'road';
    });
    const tidy = (k: Piece, minLen: number, gap: number, into: Piece) => {
      // Fill short gaps between stretches of k, then drop stretches of k that are too short.
      let runs = runsOf(kind, (a, b) => a === b);
      runs.forEach(([a, b], i) => {
        if (kind[a] === k || i === 0 || i === runs.length - 1) return;
        if (kind[runs[i - 1][0]] === k && kind[runs[i + 1][0]] === k && (b - a + 1) * step < gap && kind[a] !== 'water') for (let j = a; j <= b; j++) kind[j] = k;
      });
      runs = runsOf(kind, (a, b) => a === b);
      for (const [a, b] of runs) if (kind[a] === k && (b - a + 1) * step < minLen) for (let j = a; j <= b; j++) kind[j] = into;
    };
    tidy('tunnel', sp * 0.6, sp * 0.6, 'pass');
    tidy('pass', sp * 1.2, sp * 1.4, 'road');
    // The road runs a little way up the slope to the tunnel's mouth, so the mouth stands on the mountain, not at its outline.
    const into = Math.round((sp * 0.22) / step);
    for (const [a, b] of runsOf(kind, (x, y) => x === y)) {
      if (kind[a] !== 'tunnel' || b - a + 1 <= into * 2 + 2) continue;
      if (a > 0) for (let j = a; j < a + into; j++) kind[j] = kind[a - 1];
      if (b < n - 1) for (let j = b; j > b - into; j--) kind[j] = kind[b + 1];
    }
    // ---- Set by hand: stretches override what the map made of them (a road over water stays unbuilt).
    const hand = new Uint8Array(n);
    for (const st of road.stretches ?? [])
      for (let i = 0; i < n; i++) {
        if (S[i].s < st.from || S[i].s > st.to) continue;
        hand[i] = 1;
        if (kind[i] === 'water' && st.kind !== 'bridge') continue;
        kind[i] = st.kind;
      }
    // ---- Cliffs: where the road crosses a rim with its face showing, it goes down the face in switchbacks.
    const switchbacks: Pt[][] = [];
    for (const f of faces) {
      for (let j = 1; j < n; j++) {
        for (let i = 1; i < f.pts.length; i++) {
          const [ax, ay] = f.pts[i - 1];
          const [bx, by] = f.pts[i];
          const hit = crossing(S[j - 1].x, S[j - 1].y, S[j].x, S[j].y, ax, ay, bx, by);
          if (!hit) continue;
          const h = f.hs[i - 1] + (f.hs[i] - f.hs[i - 1]) * hit.u;
          if (h < sp * 0.3 || kind[j] === 'tunnel' || kind[j] === 'water') continue;
          // The rim's height and the face's depth at x, near this point of the cliff.
          const under = (x: number, y: number) => {
            let best: { y: number; h: number } | null = null;
            for (let q = Math.max(1, i - 24); q <= Math.min(f.pts.length - 1, i + 24); q++) {
              const [px, py] = f.pts[q - 1];
              const [qx, qy] = f.pts[q];
              if ((x - px) * (x - qx) > 0 || px === qx) continue;
              const t = (x - px) / (qx - px);
              const ry = py + (qy - py) * t;
              if (!best || Math.abs(ry - y) < Math.abs(best.y - y)) best = { y: ry, h: f.hs[q - 1] + (f.hs[q] - f.hs[q - 1]) * t };
            }
            return best;
          };
          const top: Pt = [S[j - 1].x + (S[j].x - S[j - 1].x) * hit.t, S[j - 1].y + (S[j].y - S[j - 1].y) * hit.t];
          // Down the face is the way along the road that goes below the rim.
          const below = (k: number) => {
            const u = under(S[k].x, S[k].y);
            return u ? S[k].y - u.y : 0;
          };
          const dir = below(Math.min(n - 1, j + 2)) > below(Math.max(0, j - 3)) ? 1 : -1;
          let k = dir > 0 ? j : j - 1;
          const limit = Math.ceil((h * 2.5) / step);
          for (let m = 0; m < limit && k >= 0 && k < n; m++, k += dir) {
            const u = under(S[k].x, S[k].y);
            if (!u || S[k].y > u.y + u.h) break;
            kind[k] = 'face';
          }
          k = Math.max(0, Math.min(n - 1, k));
          const foot: Pt = [S[k].x, S[k].y];
          const legs = Math.max(2, Math.min(6, Math.round((foot[1] - top[1]) / (sp * 0.32))));
          const w = sp * 0.28;
          const zig: Pt[] = [top];
          for (let q = 1; q < legs; q++) {
            const t = q / legs;
            zig.push([top[0] + (foot[0] - top[0]) * t + (q % 2 ? w : -w), top[1] + (foot[1] - top[1]) * t]);
          }
          zig.push(foot);
          switchbacks.push(zig);
        }
      }
    }
    // ---- Tunnel mouths: where the road goes into a tunnel and comes out.
    const portals: RoadDrawing['portals'] = [];
    for (let i = 1; i < n; i++) {
      const a = kind[i - 1] === 'tunnel';
      const b = kind[i] === 'tunnel';
      if (a === b) continue;
      const p = b ? S[i] : S[i - 1];
      portals.push({ x: p.x, y: p.y, angle: b ? S[i].a : S[i - 1].a + Math.PI });
    }
    // ---- Bridges: over rivers where the road crosses one (unless it is in a tunnel), and the stretches set as bridges.
    const bridges: Bridge[] = [];
    for (const rv of rivers)
      for (let i = 1; i < rv.pts.length; i++)
        for (let j = 1; j < n; j++) {
          const hit = crossing(S[j - 1].x, S[j - 1].y, S[j].x, S[j].y, rv.pts[i - 1][0], rv.pts[i - 1][1], rv.pts[i][0], rv.pts[i][1]);
          if (!hit || kind[j] === 'tunnel' || kind[j] === 'water' || kind[j] === 'bridge' || kind[j] === 'face') continue;
          const w = rv.widths[i - 1] + (rv.widths[i] - rv.widths[i - 1]) * hit.u;
          const x = S[j - 1].x + (S[j].x - S[j - 1].x) * hit.t;
          const y = S[j - 1].y + (S[j].y - S[j - 1].y) * hit.t;
          if (bridges.some((b) => b.pts.length === 2 && Math.hypot((b.pts[0][0] + b.pts[1][0]) / 2 - x, (b.pts[0][1] + b.pts[1][1]) / 2 - y) < sp * 0.4)) continue;
          // Across the river: as long as the river is wide, and a little more onto each bank.
          const half = w / 2 + sp * 0.22;
          const a = S[j].a;
          bridges.push({ pts: [[x - Math.cos(a) * half, y - Math.sin(a) * half], [x + Math.cos(a) * half, y + Math.sin(a) * half]], width: sp * 0.3 });
        }
    // ---- The pieces of one kind each.
    const pieces: RoadDrawing['pieces'] = [];
    const both = kind.map((k, i) => `${k}${hand[i]}`);
    for (const [a, b] of runsOf(both, (x, y) => x === y)) {
      const seg = S.slice(Math.max(0, a - 1), b + 1);
      if (seg.length < 2) continue;
      pieces.push({ kind: kind[a], pts: seg.map((p) => [p.x, p.y]), from: S[a].s, to: S[b].s, hand: !!hand[a] });
      // A bridge over other water runs straight from bank to bank.
      if (kind[a] === 'bridge') {
        const [p, q] = [seg[0], seg[seg.length - 1]];
        const L = Math.hypot(q.x - p.x, q.y - p.y);
        const m = Math.max(2, Math.round(L / (sp * 0.25)));
        bridges.push({ pts: Array.from({ length: m + 1 }, (_, i) => [p.x + ((q.x - p.x) * i) / m, p.y + ((q.y - p.y) * i) / m] as Pt), width: sp * 0.3 });
      }
    }
    // ---- A pass's rock walls, and a fortified road's built walls.
    const rims = new Path2D();
    const facesPath = new Path2D();
    const slopes = new Path2D();
    const walls = new Path2D();
    const battlements = new Path2D();
    const towers: Pt[] = [];
    for (const [a, b] of runsOf(kind, (x, y) => x === y)) {
      const k = kind[a];
      if (k !== 'pass' && k !== 'walled') continue;
      const seg = S.slice(a, b + 1);
      if (seg.length < 3) continue;
      const len = seg.length * step;
      for (const side of [1, -1]) {
        const d = side * sp * (k === 'pass' ? 0.34 : 0.3);
        // The wall's outward normal (away from the road), and whether it faces the viewer (its face toward the road looks south).
        if (k === 'pass') {
          const jag: number[] = [];
          let v = 0;
          for (let i = 0; i < seg.length; i++) {
            v = v * 0.7 + (r() - 0.5) * sp * 0.09;
            jag.push(v);
          }
          const rim: Pt[] = seg.map((p, i) => {
            const e = smooth(Math.min(i, seg.length - 1 - i) / Math.max(1, Math.min(seg.length / 3, (sp * 0.5) / step)));
            const dd = d * (0.55 + 0.45 * e) + jag[i];
            return [p.x + Math.sin(p.a) * dd, p.y - Math.cos(p.a) * dd];
          });
          rims.moveTo(rim[0][0], rim[0][1]);
          for (const q of rim) rims.lineTo(q[0], q[1]);
          for (let i = 0; i < seg.length; i += 2) {
            const p = seg[i];
            const ny = -Math.cos(p.a) * side; // the outward normal's y (up the page is negative)
            const nx = Math.sin(p.a) * side;
            const [x, y] = rim[i];
            const e = smooth(Math.min(i, seg.length - 1 - i) / Math.max(1, (sp * 0.4) / step));
            // The wall north of the road shows its face, hanging down toward the road.
            const show = smooth((-ny - 0.15) / 0.5) * e;
            if (show > 0.05 && i % 2 === 0) {
              const depth = sp * 0.26 * show * (0.7 + r() * 0.3);
              facesPath.moveTo(x, y + sp * 0.01);
              facesPath.lineTo(x + (r() - 0.5) * sp * 0.02, y + depth);
            }
            // The ground falling away outside the wall: short strokes outward.
            if (i % 6 === 0 && r() < 0.85) {
              const L = sp * (0.18 + r() * 0.16) * e;
              slopes.moveTo(x + nx * sp * 0.03, y + ny * sp * 0.03);
              slopes.lineTo(x + nx * L + (r() - 0.5) * sp * 0.05, y + ny * L + sp * 0.04);
            }
          }
        } else {
          const line: Pt[] = seg.map((p) => [p.x + Math.sin(p.a) * d, p.y - Math.cos(p.a) * d]);
          walls.moveTo(line[0][0], line[0][1]);
          for (const q of line) walls.lineTo(q[0], q[1]);
          // A wall north of the road shows its face: a second line below its top.
          const ny0 = -Math.cos(seg[Math.floor(seg.length / 2)].a) * side;
          if (ny0 < -0.3) {
            walls.moveTo(line[0][0], line[0][1] + sp * 0.07);
            for (const q of line) walls.lineTo(q[0], q[1] + sp * 0.07);
          }
          // Battlements: small squares on the wall's outer side.
          const every = Math.max(1, Math.round((sp * 0.16) / step));
          for (let i = 0; i < seg.length; i += every) {
            const p = seg[i];
            const nx = Math.sin(p.a) * side;
            const ny = -Math.cos(p.a) * side;
            const [x, y] = line[i];
            const m = sp * 0.055;
            const tx = Math.cos(p.a) * m * 0.5;
            const ty = Math.sin(p.a) * m * 0.5;
            battlements.moveTo(x - tx, y - ty);
            battlements.lineTo(x - tx + nx * m, y - ty + ny * m);
            battlements.lineTo(x + tx + nx * m, y + ty + ny * m);
            battlements.lineTo(x + tx, y + ty);
          }
          // Towers along it, on alternate sides.
          const gap = sp * 2.6;
          for (let t = side > 0 ? gap * 0.25 : gap * 0.75; t < len - sp * 0.2; t += gap) towers.push(line[Math.min(line.length - 1, Math.round(t / step))]);
          towers.push(line[0], line[line.length - 1]);
        }
      }
    }
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const p of S) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
    const pad = sp * 2.5;
    out.push({ id: road.id, box: [x0 - pad, y0 - pad, x1 + pad, y1 + pad], pieces, line: S.map((p) => [p.x, p.y, p.s]), bridges, rims, faces: facesPath, slopes, walls, battlements, towers, portals, switchbacks });
  }
  return out;
}

/** The cells next to cell c. */
function neighbors(g: Graph, c: number) {
  const out: number[] = [];
  for (let k = g.cellEdgeStart[c]; k < g.cellEdgeStart[c + 1]; k++) {
    const e = g.cellEdges[k];
    const n = g.edges[e * 4 + 2] === c ? g.edges[e * 4 + 3] : g.edges[e * 4 + 2];
    if (n >= 0) out.push(n);
  }
  return out;
}

/** The fewest cells from a to b (both included), looking no more than `limit` steps out; null if none. */
function cellPath(g: Graph, a: number, b: number, limit: number): number[] | null {
  const from = new Map<number, number>([[a, -1]]);
  let front = [a];
  for (let step = 0; step < limit && front.length; step++) {
    const next: number[] = [];
    for (const c of front)
      for (const n of neighbors(g, c)) {
        if (from.has(n)) continue;
        from.set(n, c);
        if (n === b) {
          const path = [b];
          let q = c;
          while (q !== -1) {
            path.push(q);
            q = from.get(q)!;
          }
          return path.reverse();
        }
        next.push(n);
      }
    front = next;
  }
  return null;
}

/**
 * A road drawn on polygons (Caleb: as Nortantis, from polygon middle to polygon middle): the
 * middles of the polygons a stroke passes over, from where it began to where it ended, each
 * the neighbor of the one before, without loops. Null if the stroke stays in one polygon.
 */
export function snapRoad(g: Graph, pts: Pt[]): Pt[] | null {
  if (!pts.length) return null;
  const sp = g.spacing;
  const cells: number[] = [];
  const push = (c: number) => {
    if (c >= 0 && cells[cells.length - 1] !== c) cells.push(c);
  };
  push(cellAt(g, pts[0][0], pts[0][1]));
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (sp * 0.25)));
    for (let k = 1; k <= n; k++) push(cellAt(g, ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n));
  }
  const joined: number[] = [];
  for (const c of cells) {
    const last = joined[joined.length - 1];
    if (last === undefined || neighbors(g, last).includes(c)) joined.push(c);
    else joined.push(...(cellPath(g, last, c, 6)?.slice(1) ?? [c]));
  }
  // A polygon passed twice: the loop between is cut out.
  const at = new Map<number, number>();
  const out: number[] = [];
  for (const c of joined) {
    const k = at.get(c);
    if (k !== undefined) {
      for (const d of out.splice(k + 1)) at.delete(d);
      continue;
    }
    at.set(c, out.length);
    out.push(c);
  }
  if (out.length < 2) return null;
  return out.map((c) => [g.centers[c * 2], g.centers[c * 2 + 1]]);
}

/** The fewest water cells from a to b (both included, both water), no more than `limit` steps out; null if none. */
function waterPath(g: Graph, land: Uint8Array, a: number, b: number, limit: number): number[] | null {
  const from = new Map<number, number>([[a, -1]]);
  let front = [a];
  for (let step = 0; step < limit && front.length; step++) {
    const next: number[] = [];
    for (const c of front)
      for (const n of neighbors(g, c)) {
        if (from.has(n) || land[n]) continue;
        from.set(n, c);
        if (n === b) {
          const path = [b];
          let q = c;
          while (q !== -1) {
            path.push(q);
            q = from.get(q)!;
          }
          return path.reverse();
        }
        next.push(n);
      }
    front = next;
  }
  return null;
}

/**
 * A maritime route drawn by dragging (Caleb: as roads have it): on the sea and lakes, through
 * the middles of the water polygons the stroke passes over (each joined to the one before over
 * water where it can be); along a river (where the stroke runs over land within a polygon of
 * one), the river's own line between where it joined and left it; over other land, straight
 * along the stroke (the boat carried). Null if it is too short.
 */
export function snapWaterRoute(g: Graph, land: Uint8Array, rivers: { pts: Pt[] }[], pts: Pt[]): Pt[] | null {
  if (!pts.length) return null;
  const sp = g.spacing;
  // A stroke over land within a polygon of a river is taken to follow it; once on a river it keeps to it a little further out.
  const reach = sp;
  const keepOn = sp * 1.6;
  // The stroke, every quarter polygon.
  const samples: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (sp * 0.25)));
    for (let k = 1; k <= n; k++) samples.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  const boxes = rivers.map((r) => {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [x, y] of r.pts) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    return [x0 - keepOn, y0 - keepOn, x1 + keepOn, y1 + keepOn];
  });
  type Anchor = { kind: 'cell'; c: number } | { kind: 'river'; r: number; i: number } | { kind: 'land'; p: Pt };
  const anchors: Anchor[] = [];
  /** The nearest point of river r to (x, y) within `within`: [index, distance], or null. */
  const nearest = (r: number, x: number, y: number, within: number): [number, number] | null => {
    const b = boxes[r];
    if (x < b[0] || y < b[1] || x > b[2] || y > b[3]) return null;
    const rp = rivers[r].pts;
    let bi = -1;
    let bd = within;
    for (let i = 0; i < rp.length; i++) {
      const d = Math.hypot(rp[i][0] - x, rp[i][1] - y);
      if (d < bd) {
        bd = d;
        bi = i;
      }
    }
    return bi >= 0 ? [bi, bd] : null;
  };
  for (const [x, y] of samples) {
    const c = cellAt(g, x, y);
    if (c < 0) continue;
    const last = anchors[anchors.length - 1];
    if (!land[c]) {
      if (!(last?.kind === 'cell' && last.c === c)) anchors.push({ kind: 'cell', c });
      continue;
    }
    // On a river already: keep to it while within reach of it.
    const keep = last?.kind === 'river' ? nearest(last.r, x, y, keepOn) : null;
    if (keep && last?.kind === 'river') {
      anchors.push({ kind: 'river', r: last.r, i: keep[0] });
      continue;
    }
    let br = -1;
    let bi = -1;
    let bd = reach;
    for (let r = 0; r < rivers.length; r++) {
      const hit = nearest(r, x, y, bd);
      if (hit) {
        br = r;
        bi = hit[0];
        bd = hit[1];
      }
    }
    anchors.push(br >= 0 ? { kind: 'river', r: br, i: bi } : { kind: 'land', p: [x, y] });
  }
  const out: Pt[] = [];
  const add = (p: Pt) => {
    const last = out[out.length - 1];
    if (!last || Math.hypot(last[0] - p[0], last[1] - p[1]) > sp * 0.08) out.push([p[0], p[1]]);
  };
  const middle = (c: number): Pt => [g.centers[c * 2], g.centers[c * 2 + 1]];
  let prev: Anchor | null = null;
  let landSince = 0;
  for (const a of anchors) {
    if (a.kind === 'cell') {
      if (prev?.kind === 'cell' && !neighbors(g, prev.c).includes(a.c)) for (const c of waterPath(g, land, prev.c, a.c, 8)?.slice(1, -1) ?? []) add(middle(c));
      add(middle(a.c));
    } else if (a.kind === 'river') {
      if (prev?.kind === 'river' && prev.r === a.r) {
        // Along the river from where the last sample met it to here.
        const rp = rivers[a.r].pts;
        const dir = a.i >= prev.i ? 1 : -1;
        for (let i = prev.i + dir; dir > 0 ? i <= a.i : i >= a.i; i += dir) add(rp[i]);
      } else add(rivers[a.r].pts[a.i]);
    } else {
      // Over land with no river: along the stroke, a point every half polygon.
      if (prev?.kind !== 'land') landSince = 0;
      if (landSince % 2 === 0) add(a.p);
      landSince++;
    }
    prev = a;
  }
  const lastAnchor = anchors[anchors.length - 1];
  if (lastAnchor?.kind === 'land') add(lastAnchor.p);
  if (out.length < 2) return null;
  return out;
}

/** The road under map point (x, y), within `tolerance` of its line, or null. */
export function roadAt(drawings: RoadDrawing[], x: number, y: number, tolerance: number): string | null {
  let best: { id: string; d: number } | null = null;
  for (const d of drawings) {
    if (x < d.box[0] || y < d.box[1] || x > d.box[2] || y > d.box[3]) continue;
    for (const [px, py] of d.line) {
      const dist = Math.hypot(px - x, py - y);
      if (dist < tolerance && (!best || dist < best.d)) best = { id: d.id, d: dist };
    }
  }
  return best?.id ?? null;
}

/** How far along a road's points the point of its line nearest (x, y) is. */
export function roadPosition(d: RoadDrawing, x: number, y: number) {
  let best = d.line[0];
  let bd = Infinity;
  for (const q of d.line) {
    const dist = Math.hypot(q[0] - x, q[1] - y);
    if (dist < bd) {
      bd = dist;
      best = q;
    }
  }
  return best[2];
}

/** The part of a road's drawn line from `from` to `to` along its points. */
export function roadLineBetween(d: RoadDrawing, from: number, to: number): Pt[] {
  const [a, b] = from <= to ? [from, to] : [to, from];
  return d.line.filter((q) => q[2] >= a && q[2] <= b).map((q) => [q[0], q[1]]);
}

/**
 * A road's stretches set by hand, with `from`..`to` set to `kind` (or given back to the map
 * with null): whatever was set there before is cut away, and neighbors of the same kind join.
 */
export function withStretch(stretches: RoadStretch[] | undefined, from: number, to: number, kind: RoadKind | null): RoadStretch[] {
  const [a, b] = from <= to ? [from, to] : [to, from];
  const out: RoadStretch[] = [];
  for (const s of stretches ?? []) {
    if (s.to <= a || s.from >= b) out.push(s);
    else {
      if (s.from < a) out.push({ ...s, to: a });
      if (s.to > b) out.push({ ...s, from: b });
    }
  }
  if (kind) out.push({ from: a, to: b, kind });
  out.sort((p, q) => p.from - q.from);
  const joined: RoadStretch[] = [];
  for (const s of out) {
    const last = joined[joined.length - 1];
    if (last && last.kind === s.kind && s.from - last.to < 1e-6) last.to = Math.max(last.to, s.to);
    else joined.push({ ...s });
  }
  return joined.filter((s) => s.to - s.from > 1e-6);
}

/** Whether map point (x, y) is close to a road's drawn line (a biome's plants are kept off roads). */
export function nearRoads(drawings: RoadDrawing[], spacing: number) {
  const cell = spacing;
  const grid = new Map<string, Pt[]>();
  for (const d of drawings)
    // Maritime routes have no pieces: plants are not kept off them.
    for (const p of d.pieces) {
      if (p.kind === 'water' || p.kind === 'tunnel') continue;
      for (const q of p.pts) {
        const key = `${Math.floor(q[0] / cell)},${Math.floor(q[1] / cell)}`;
        let l = grid.get(key);
        if (!l) grid.set(key, (l = []));
        l.push(q);
      }
    }
  const R = spacing * 0.42;
  return (x: number, y: number) => {
    const gx = Math.floor(x / cell);
    const gy = Math.floor(y / cell);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) for (const q of grid.get(`${gx + i},${gy + j}`) ?? []) if (Math.hypot(q[0] - x, q[1] - y) < R) return true;
    return false;
  };
}
