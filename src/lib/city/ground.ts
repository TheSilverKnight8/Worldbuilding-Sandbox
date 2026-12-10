import type { CityMap } from '../world/types';
import { inside, lineDist } from './geometry';

// Reading a city map's ground at a point (format 15): its height, and whether it is water.

/** The ground's height at a point, in meters (linear between the grid's points). */
export function heightAt(city: CityMap, x: number, y: number) {
  const { cols, rows, values } = city.ground.elevation;
  const fx = Math.max(0, Math.min(cols - 1.001, (x / city.width) * (cols - 1)));
  const fy = Math.max(0, Math.min(rows - 1.001, (y / city.height) * (rows - 1)));
  const i = Math.floor(fx);
  const j = Math.floor(fy);
  const tx = fx - i;
  const ty = fy - j;
  const a = values[j * cols + i] + (values[j * cols + i + 1] - values[j * cols + i]) * tx;
  const b = values[(j + 1) * cols + i] + (values[(j + 1) * cols + i + 1] - values[(j + 1) * cols + i]) * tx;
  return a + (b - a) * ty;
}

/** What water is at a point ('Sea', 'Lake', 'River'), or null on land. */
export function waterAt(city: CityMap, x: number, y: number): string | null {
  for (const w of city.ground.water) if (inside(w.points, x, y)) return w.kind === 'sea' ? 'Sea' : 'Lake';
  for (const r of city.ground.rivers) if (lineDist(r.points, x, y) <= r.width / 2) return 'River';
  return null;
}
