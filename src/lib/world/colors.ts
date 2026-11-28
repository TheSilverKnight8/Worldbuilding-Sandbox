// Map colors for nations, cultures and factions (Stage 9, Caleb: chosen per entry; a new one
// starts with a color picked to differ from the others of its kind).

/** Colors that read well as a light wash on both looks, in the order they are offered. */
export const REGION_PALETTE = [
  '#c0504d', '#4f81bd', '#9bbb59', '#8064a2', '#f0913c', '#3fa7b8', '#c9a227', '#a0522d',
  '#d16ba5', '#2e8b57', '#6a5acd', '#b5838d', '#5f7a3a', '#e07a5f', '#3d5a80', '#81b29a',
];

const isHex = (s: unknown): s is string => typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s);

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** How different two colors look (a rough perceptual distance). */
function distance(a: string, b: string) {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  const rm = (r1 + r2) / 2;
  return Math.sqrt((2 + rm / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - rm) / 256) * (b1 - b2) ** 2);
}

/** The palette color that differs most from the colors already used (the first unused one, while any are left). */
export function pickColor(used: unknown[]): string {
  const taken = used.filter(isHex).map((c) => c.toLowerCase());
  const free = REGION_PALETTE.filter((c) => !taken.includes(c));
  if (free.length) return free[0];
  let best = REGION_PALETTE[0];
  let bestD = -1;
  for (const c of REGION_PALETTE) {
    const d = Math.min(...taken.map((t) => distance(c, t)));
    if (d > bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

/** An entry's map color: its stored one, or (if it has none) a gray. */
export const colorOf = (fields: Record<string, unknown> | undefined) => (isHex(fields?.color) ? (fields!.color as string) : '#8a8a8a');
export { isHex };
