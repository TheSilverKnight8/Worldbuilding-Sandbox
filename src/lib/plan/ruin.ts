import { newId } from '../ids';
import { seededRandom } from '../rng';
import { centroid, inside, segDist, type P } from '../city/geometry';
import type { PlanLevel, PlanRoom } from '../world/types';
import { FURNITURE } from './furniture';

// Making a laid-out building ruined (part 2, Caleb: a Ruin is laid out whole as the kind picked in
// the maker, then made ruined: fallen walls, rubble, missing floors). Our own code. Walls are kept
// as the stretches still standing, more of them fallen the higher the level and the thinner the
// wall; heaps of stone lie where they fell; floors have fallen through in places, onto the level
// below, where the fallen floor lies as rubble; doors have rotted away, leaving their doorways;
// what was made of wood is mostly gone, what was made of stone is left. Run once the plan is laid
// out and furnished, with a random of its own.

const r2 = (v: number) => Math.round(v * 100) / 100;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Furniture made to last (stone, iron): left in a ruin. The rest is mostly gone. */
const LASTING = new Set(['altar', 'font', 'well', 'sarcophagus', 'hearth', 'statue', 'niches', 'trough', 'anvil', 'basin', 'urn', 'bell', 'brazier', 'ore', 'privy']);

/** How much of a level's walls still stands: most below ground, less the higher it is. */
function standingOf(level: PlanLevel, above: number, top: boolean) {
  if (level.below) return 0.92;
  return clamp(0.8 - above * 0.17 - (top && above > 0 ? 0.08 : 0), 0.3, 0.8);
}

interface Gap {
  x: number;
  y: number;
  /** Along the wall: its direction, and how long the gap is. */
  ux: number;
  uy: number;
  len: number;
  t: number;
}

/** Makes a laid-out plan ruined, in place. */
export function ruin(levels: PlanLevel[], seed: number) {
  const rand = seededRandom((seed ^ 0x2c1b3c6d) >>> 0);
  const ground = Math.max(0, levels.findIndex((l) => !l.below));
  levels.forEach((level, li) => {
    const above = level.below ? 0 : li - ground;
    const top = li === levels.length - 1;
    const keep = standingOf(level, above, top);
    // Walls: the stretches still standing.
    const gaps: Gap[] = [];
    const walls = level.walls;
    level.walls = [];
    for (const w of walls) {
      // Thick walls stand better than thin ones.
      const f = clamp(keep * (w.thickness >= 1 ? 1.12 : w.thickness < 0.4 ? 0.85 : 1), 0.15, 0.97);
      const pts = w.points;
      const lens: number[] = [];
      let L = 0;
      for (let i = 1; i < pts.length; i++) {
        const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        lens.push(d);
        L += d;
      }
      if (L < 1e-6) continue;
      /** The point and direction at a distance along the wall. */
      const at = (s: number): { p: P; ux: number; uy: number } => {
        let acc = 0;
        for (let i = 0; i < lens.length; i++) {
          if (s <= acc + lens[i] || i === lens.length - 1) {
            const t = lens[i] > 0 ? clamp((s - acc) / lens[i], 0, 1) : 0;
            const a = pts[i];
            const b = pts[i + 1];
            return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], ux: (b[0] - a[0]) / (lens[i] || 1), uy: (b[1] - a[1]) / (lens[i] || 1) };
          }
          acc += lens[i];
        }
        return { p: pts[pts.length - 1], ux: 1, uy: 0 };
      };
      /** The wall's line from a to b along it, with its corners. */
      const piece = (a: number, b: number): P[] => {
        const out: P[] = [at(a).p];
        let acc = 0;
        for (let i = 0; i < lens.length; i++) {
          acc += lens[i];
          if (acc > a + 1e-6 && acc < b - 1e-6) out.push(pts[i + 1]);
        }
        out.push(at(b).p);
        return out;
      };
      // Standing stretches and gaps in turn, their lengths set so that about f of the wall stands.
      const meanGap = clamp(w.thickness * 2 + 1, 1.6, 4.5);
      const meanRun = (meanGap * f) / (1 - f);
      let s = rand() < f ? 0 : -rand() * meanGap;
      let standing = s === 0;
      if (L < 1.6) {
        if (rand() < f) level.walls.push({ ...w, id: newId() });
        else {
          const m = at(L / 2);
          gaps.push({ x: m.p[0], y: m.p[1], ux: m.ux, uy: m.uy, len: L, t: w.thickness });
        }
        continue;
      }
      while (s < L) {
        const run = standing ? meanRun * (0.25 + rand() * rand() * 2.6) : meanGap * (0.45 + rand() * 1.1);
        const a = Math.max(0, s);
        const b = Math.min(L, s + run);
        if (b - a > 0.05) {
          if (standing) {
            if (b - a >= Math.max(0.5, w.thickness)) level.walls.push({ id: newId(), points: piece(a, b).map(([x, y]) => [r2(x), r2(y)] as P), closed: false, thickness: w.thickness });
          } else {
            const m = at((a + b) / 2);
            gaps.push({ x: m.p[0], y: m.p[1], ux: m.ux, uy: m.uy, len: b - a, t: w.thickness });
          }
        }
        s += run;
        standing = !standing;
      }
    }
    const standingNear = (x: number, y: number, pad: number) => level.walls.some((w) => w.points.some((_, i) => i > 0 && segDist(x, y, w.points[i - 1][0], w.points[i - 1][1], w.points[i][0], w.points[i][1]) < w.thickness / 2 + pad));
    // Doors and windows: only where their wall still stands; doors rotted away to their doorways.
    level.doors = level.doors.filter((d) => standingNear(d.x, d.y, 0.05)).map((d) => (d.kind === 'secret' ? d : { ...d, kind: 'arch' }));
    level.windows = level.windows.filter((w) => standingNear(w.x, w.y, 0.05));
    // Heaps of stone where the walls fell, on either side.
    for (const g of gaps) {
      const n = Math.max(1, Math.round(g.len / 2.4));
      for (let k = 0; k < n; k++) {
        if (rand() < 0.25) continue;
        const along = (k + 0.5) / n - 0.5 + (rand() - 0.5) * 0.3;
        const side = (rand() < 0.5 ? -1 : 1) * (g.t / 2 + rand() * 0.5);
        const r = clamp(g.t * (0.7 + rand() * 0.7) + 0.25, 0.45, 2.2);
        level.rubble.push({ x: r2(g.x + g.ux * along * g.len - g.uy * side), y: r2(g.y + g.uy * along * g.len + g.ux * side), r: r2(r) });
      }
    }
  });

  // Floors fallen through, onto the level below (only where there is a room below to fall into).
  for (let li = 1; li < levels.length; li++) {
    const level = levels[li];
    const under = levels[li - 1];
    const above = level.below ? 0 : li - ground;
    const chance = level.below ? 0.15 : above === 0 ? 0.3 : clamp(0.4 + above * 0.12, 0, 0.8);
    for (const room of level.rooms) {
      if (room.open || room.points.length < 3) continue;
      const area = areaOf(room.points);
      if (area < 5 || rand() > chance) continue;
      const hole = holeIn(room, level, under, area, rand);
      if (!hole) continue;
      room.fallen.push(hole.points.map(([x, y]) => [r2(x), r2(y)] as P));
      // What stood there fell with it.
      level.furniture = level.furniture.filter((f) => !inside(hole.points, f.x, f.y) && Math.hypot(f.x - hole.x, f.y - hole.y) > hole.r + f.size * 0.3);
      // The fallen floor, lying on the level below.
      const n = 1 + Math.floor(rand() * 2);
      for (let k = 0; k < n; k++) {
        const q = rand() * Math.PI * 2;
        const d = rand() * hole.r * 0.4;
        under.rubble.push({ x: r2(hole.x + Math.cos(q) * d), y: r2(hole.y + Math.sin(q) * d), r: r2(clamp(hole.r * (0.55 + rand() * 0.3), 0.5, 3)) });
      }
    }
  }

  // Furniture: what was made to last stays, a little of the rest; none buried under rubble.
  for (const level of levels) {
    level.furniture = level.furniture.filter((f) => {
      if (level.rubble.some((h) => Math.hypot(h.x - f.x, h.y - f.y) < h.r * 0.85 + f.size * 0.25)) return false;
      if (LASTING.has(f.kind) || !(f.kind in FURNITURE)) return true;
      return rand() < 0.18;
    });
    // Rubble off the stairs, so they can still be seen and used.
    level.rubble = level.rubble.filter((h) => !level.stairs.some((s) => Math.hypot(h.x - s.x, h.y - s.y) < h.r + Math.max(s.width, s.length) / 2 + 0.2));
  }
}

function areaOf(pts: readonly P[]) {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  return Math.abs(a) / 2;
}

/**
 * A hole where a room's floor fell through: a ragged outline round a spot in the room, kept inside
 * it (clear of its walls) and clear of the stairs, over a room on the level below.
 */
function holeIn(room: PlanRoom, level: PlanLevel, under: PlanLevel, area: number, rand: () => number): { points: P[]; x: number; y: number; r: number } | null {
  const pts = room.points;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const [mx, my] = centroid(pts);
  for (let tries = 0; tries < 12; tries++) {
    const t = tries / 12;
    // Toward the middle at first, anywhere later.
    const x = mx + (x0 + rand() * (x1 - x0) - mx) * (0.3 + t * 0.7);
    const y = my + (y0 + rand() * (y1 - y0) - my) * (0.3 + t * 0.7);
    if (!inside(pts, x, y) || !under.rooms.some((r) => !r.open && inside(r.points, x, y))) continue;
    let r = clamp(Math.sqrt(area) * (0.18 + rand() * 0.22), 0.7, 6);
    const n = 11;
    const wob = Array.from({ length: n }, () => 0.65 + rand() * 0.5);
    for (let shrink = 0; shrink < 6; shrink++, r *= 0.8) {
      const ring: P[] = wob.map((k, i) => {
        const q = (i / n) * Math.PI * 2;
        return [x + Math.cos(q) * r * k, y + Math.sin(q) * r * k];
      });
      const clearOfWalls = ring.every(([px, py]) => inside(pts, px, py) && !level.walls.some((w) => w.points.some((_, i) => i > 0 && segDist(px, py, w.points[i - 1][0], w.points[i - 1][1], w.points[i][0], w.points[i][1]) < w.thickness / 2 + 0.25)));
      const clearOfStairs = !level.stairs.some((s) => Math.hypot(s.x - x, s.y - y) < r * 1.2 + Math.max(s.width, s.length) / 2 + 0.3);
      if (clearOfWalls && clearOfStairs && r >= 0.6) return { points: ring, x, y, r };
    }
  }
  return null;
}

