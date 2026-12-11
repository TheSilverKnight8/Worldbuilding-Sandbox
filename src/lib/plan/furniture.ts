// Furniture and fittings on a building plan (format 16, Caleb: beds, tables, altars, hearths and the
// like, drawn from above), in both looks. Our own drawings, in code. A piece is stored as its kind,
// its middle, how it is turned and its size across (`PlanFurniture`); its depth comes from its kind.
// Drawn in the piece's own frame: its size across runs along x, its back is toward -y (against a
// wall, for the pieces that stand against one) and its front toward +y.

export interface FurnitureKind {
  label: string;
  /** Its depth (front to back), in meters, from its size across. */
  depth: (size: number) => number;
  /** Drawn round (its size is its width). */
  round?: boolean;
  /** Stands high against a wall (kept off windows). */
  tall?: boolean;
}

const k = (label: string, depth: (s: number) => number, o: { round?: boolean; tall?: boolean } = {}): FurnitureKind => ({ label, depth, ...o });
const ratio = (r: number) => (s: number) => s * r;
const fixed = (d: number) => () => d;

/** The kinds the app lays out. A kind it does not know is drawn as a plain box. */
export const FURNITURE: Record<string, FurnitureKind> = {
  bed: k('Bed', ratio(1.45)),
  cot: k('Cot', ratio(2.1)),
  table: k('Table', ratio(0.55)),
  'long table': k('Long table', fixed(0.95)),
  bench: k('Bench', fixed(0.4)),
  chair: k('Chair', ratio(1)),
  'high seat': k('High seat', ratio(1)),
  stool: k('Stool', ratio(1), { round: true }),
  hearth: k('Hearth', ratio(0.4), { tall: true }),
  altar: k('Altar', ratio(0.5)),
  font: k('Font', ratio(1), { round: true }),
  barrel: k('Barrel', ratio(1), { round: true }),
  crate: k('Crate', ratio(1)),
  sack: k('Sack', ratio(0.75)),
  shelf: k('Shelves', fixed(0.4), { tall: true }),
  chest: k('Chest', ratio(0.55)),
  wardrobe: k('Wardrobe', ratio(0.5), { tall: true }),
  desk: k('Desk', ratio(0.55)),
  rack: k('Weapon rack', fixed(0.35), { tall: true }),
  well: k('Well', ratio(1), { round: true }),
  sarcophagus: k('Sarcophagus', ratio(2.2)),
  niches: k('Bone niches', fixed(0.45), { tall: true }),
  privy: k('Privy', ratio(0.85)),
  workbench: k('Workbench', fixed(0.8)),
  trough: k('Trough', fixed(0.6)),
  lamp: k('Lamp', ratio(1), { round: true }),
  brazier: k('Brazier', ratio(1), { round: true }),
  bell: k('Bell', ratio(1), { round: true }),
  windlass: k('Windlass', ratio(0.4)),
  statue: k('Statue', ratio(1)),
  urn: k('Urn', ratio(1), { round: true }),
  basin: k('Basin', ratio(0.6)),
  anvil: k('Anvil', ratio(0.45)),
  // Sites that are not one building: camps, mines.
  tent: k('Tent', ratio(1.3)),
  pavilion: k('Pavilion', ratio(1), { round: true }),
  campfire: k('Campfire', ratio(1), { round: true }),
  wagon: k('Wagon', ratio(2)),
  cart: k('Ore cart', ratio(1.5)),
  ore: k('Heap of ore', ratio(1), { round: true }),
  headframe: k('Headframe', ratio(1)),
  stakes: k('Stakes', fixed(0.7)),
  // A port's quays.
  bollard: k('Bollard', ratio(1), { round: true }),
  crane: k('Crane', ratio(1)),
};

/** A piece's depth, in meters. */
export function depthOf(kind: string, size: number) {
  return (FURNITURE[kind]?.depth ?? ratio(0.6))(size);
}

// ---------------------------------------------------------------- drawing

/** How a piece is drawn: the look, the ink, the paper (atlas fills), a line width in meters for a width in screen pixels, and the scale (screen pixels per meter). */
export interface FurnitureStyle {
  atlas: boolean;
  ink: string;
  paper: CanvasPattern | string;
  lw: (m: number, px: number) => number;
  s: number;
}

const COLOR = {
  wood: '#9c6b3f',
  woodLight: '#b98a57',
  woodDark: '#6f4a2b',
  linen: '#ece3cc',
  blanket: '#8e3d34',
  blanket2: '#4a6584',
  stone: '#c1b9a8',
  stoneDark: '#8f8878',
  iron: '#5b5751',
  water: '#6e9cb2',
  fire: '#e07a2f',
  ember: '#f2c14e',
  gold: '#c8a24c',
  cloth: '#7d2f2f',
  bone: '#e8dfc6',
  straw: '#d1b874',
  clay: '#b0714a',
  bronze: '#a87a3c',
  canvas: '#e4dbc2',
};

type Fill = CanvasPattern | string;

/** Draws a building plan's furniture on ctx (set to meters). */
export function drawFurniture(ctx: CanvasRenderingContext2D, pieces: readonly { kind: string; x: number; y: number; angle: number; size: number }[], st: FurnitureStyle) {
  if (!pieces.length) return;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const f of pieces) {
    const w = f.size;
    const d = depthOf(f.kind, f.size);
    // Too small on screen to see: left out.
    if (Math.max(w, d) * st.s < 2) continue;
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate((f.angle * Math.PI) / 180);
    drawPiece(ctx, f.kind, w, d, st);
    ctx.restore();
  }
  ctx.restore();
}

function drawPiece(ctx: CanvasRenderingContext2D, kind: string, w: number, d: number, st: FurnitureStyle) {
  const { atlas, ink, paper, lw, s } = st;
  const outline = lw(0.035, 0.7);
  const fine = lw(0.022, 0.5);
  const detail = s >= 7;
  /** Paper in the atlas look; the color given in the painterly look. */
  const c = (color: string): Fill => (atlas ? paper : color);
  const rect = (x: number, y: number, rw: number, rh: number, fill: Fill | null, line = outline) => {
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fillRect(x, y, rw, rh);
    }
    if (line > 0) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = line;
      ctx.strokeRect(x, y, rw, rh);
    }
  };
  const circle = (x: number, y: number, r: number, fill: Fill | null, line = outline) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (line > 0) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = line;
      ctx.stroke();
    }
  };
  const lines = (segs: number[][], line = fine, color = ink) => {
    ctx.beginPath();
    for (const [ax, ay, bx, by] of segs) {
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = line;
    ctx.stroke();
  };
  const x0 = -w / 2;
  const y0 = -d / 2;
  const r = w / 2;
  switch (kind) {
    case 'bed':
    case 'cot': {
      rect(x0, y0, w, d, c(COLOR.woodDark));
      // The blanket, turned down below the pillow.
      const by = y0 + Math.min(0.55, d * 0.3);
      rect(x0 + 0.05, by, w - 0.1, d - (by - y0) - 0.05, c(kind === 'bed' ? COLOR.blanket : COLOR.blanket2), detail ? fine : 0);
      if (detail) {
        const pw = kind === 'bed' ? (w - 0.3) / 2 : w - 0.25;
        for (let i = 0; i < (kind === 'bed' ? 2 : 1); i++) rect(x0 + 0.12 + i * (pw + 0.06), y0 + 0.1, pw, Math.min(0.32, (by - y0) - 0.15), c(COLOR.linen), fine);
        lines([[x0 + 0.05, by + 0.18, x0 + w - 0.05, by + 0.18]]);
      }
      break;
    }
    case 'table':
    case 'long table':
    case 'desk': {
      rect(x0, y0, w, d, c(COLOR.wood));
      if (detail && kind !== 'desk') {
        // The boards along its length.
        const n = Math.max(2, Math.round(d / 0.3));
        lines(Array.from({ length: n - 1 }, (_, i) => [x0, y0 + (d * (i + 1)) / n, x0 + w, y0 + (d * (i + 1)) / n]), fine * 0.8);
      }
      if (detail && kind === 'desk') {
        // A book open on it, and a candle.
        rect(-w * 0.2, -d * 0.15, w * 0.32, d * 0.42, c(COLOR.linen), fine);
        lines([[-w * 0.04, -d * 0.15, -w * 0.04, d * 0.27]]);
        circle(w * 0.32, -d * 0.18, Math.min(0.07, d * 0.12), atlas ? ink : COLOR.ember, fine);
      }
      break;
    }
    case 'bench':
      rect(x0, y0, w, d, c(COLOR.woodLight));
      break;
    case 'chair':
    case 'high seat': {
      const big = kind === 'high seat';
      rect(x0, y0, w, d, c(big ? COLOR.cloth : COLOR.woodLight));
      // The back, and a high seat's arms.
      rect(x0, y0, w, Math.max(0.08, d * 0.2), c(COLOR.woodDark), fine);
      if (big && detail) {
        rect(x0, y0, w * 0.16, d, c(COLOR.gold), fine);
        rect(x0 + w * 0.84, y0, w * 0.16, d, c(COLOR.gold), fine);
      }
      break;
    }
    case 'stool':
      circle(0, 0, r, c(COLOR.woodLight));
      break;
    case 'hearth': {
      rect(x0, y0, w, d, c(COLOR.stone));
      // The fire in its back.
      const fx = x0 + w * 0.15;
      const fw = w * 0.7;
      const fh = d * 0.62;
      rect(fx, y0, fw, fh, atlas ? ink : '#3a2f27', fine);
      if (detail) {
        ctx.beginPath();
        ctx.ellipse(0, y0 + fh * 0.55, fw * 0.28, fh * 0.32, 0, 0, Math.PI * 2);
        ctx.fillStyle = atlas ? 'rgba(244, 236, 214, 0.85)' : COLOR.fire;
        ctx.fill();
        if (!atlas) {
          ctx.beginPath();
          ctx.ellipse(0, y0 + fh * 0.6, fw * 0.13, fh * 0.16, 0, 0, Math.PI * 2);
          ctx.fillStyle = COLOR.ember;
          ctx.fill();
        }
      }
      break;
    }
    case 'altar': {
      rect(x0, y0, w, d, c(COLOR.stone));
      // A cloth over its middle, and a candle at each end.
      if (detail) {
        rect(-w * 0.18, y0, w * 0.36, d, c(COLOR.gold), fine);
        for (const sx of [-1, 1]) circle(sx * w * 0.36, 0, Math.min(0.07, d * 0.14), atlas ? ink : COLOR.ember, fine);
      }
      break;
    }
    case 'font': {
      // Eight-sided, with water in its bowl.
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const q = ((i + 0.5) / 8) * Math.PI * 2;
        ctx[i ? 'lineTo' : 'moveTo'](Math.cos(q) * r, Math.sin(q) * r);
      }
      ctx.closePath();
      ctx.fillStyle = c(COLOR.stone);
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = outline;
      ctx.stroke();
      circle(0, 0, r * 0.6, atlas ? null : COLOR.water, fine);
      break;
    }
    case 'barrel':
      circle(0, 0, r, c(COLOR.wood));
      if (detail) {
        circle(0, 0, r * 0.78, null, fine);
        circle(0, 0, r * 0.18, atlas ? null : COLOR.woodDark, fine);
      }
      break;
    case 'crate':
      rect(x0, y0, w, d, c(COLOR.woodLight));
      if (detail) {
        rect(x0 + w * 0.1, y0 + d * 0.1, w * 0.8, d * 0.8, null, fine);
        lines([
          [x0 + w * 0.1, y0 + d * 0.1, x0 + w * 0.9, y0 + d * 0.9],
          [x0 + w * 0.9, y0 + d * 0.1, x0 + w * 0.1, y0 + d * 0.9],
        ]);
      }
      break;
    case 'sack':
      ctx.beginPath();
      ctx.ellipse(0, 0, w / 2, d / 2, 0, 0, Math.PI * 2);
      ctx.fillStyle = c(COLOR.straw);
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = outline;
      ctx.stroke();
      if (detail) lines([[w * 0.32, -d * 0.12, w * 0.46, d * 0.12]]);
      break;
    case 'shelf':
    case 'niches': {
      rect(x0, y0, w, d, c(kind === 'niches' ? COLOR.stoneDark : COLOR.wood));
      if (detail) {
        const n = Math.max(1, Math.round(w / 0.45));
        lines(Array.from({ length: n - 1 }, (_, i) => [x0 + (w * (i + 1)) / n, y0, x0 + (w * (i + 1)) / n, y0 + d]));
        // Things on the shelves: pots and books, or the bones in the niches.
        for (let i = 0; i < n; i++) {
          const cx = x0 + (w * (i + 0.5)) / n;
          if (kind === 'niches') circle(cx, 0, Math.min(0.1, d * 0.25), c(COLOR.bone), fine);
          else rect(cx - w / n / 4, -d * 0.25, w / n / 2, d * 0.5, c(i % 2 ? COLOR.clay : COLOR.linen), fine);
        }
      }
      break;
    }
    case 'chest':
      rect(x0, y0, w, d, c(COLOR.wood));
      if (detail)
        lines(
          [
            [x0 + w * 0.22, y0, x0 + w * 0.22, y0 + d],
            [x0 + w * 0.78, y0, x0 + w * 0.78, y0 + d],
          ],
          lw(0.05, 0.8),
          atlas ? ink : COLOR.iron,
        );
      break;
    case 'wardrobe':
      rect(x0, y0, w, d, c(COLOR.woodDark));
      if (detail) {
        lines([[0, y0, 0, y0 + d]]);
        for (const sx of [-1, 1]) circle(sx * 0.07, y0 + d * 0.8, 0.03, atlas ? ink : COLOR.gold, 0);
      }
      break;
    case 'rack': {
      rect(x0, y0, w, d, c(COLOR.woodDark));
      if (detail) {
        // Spears and halberds across it.
        const n = Math.max(2, Math.round(w / 0.22));
        lines(Array.from({ length: n }, (_, i) => [x0 + (w * (i + 0.5)) / n - 0.04, y0 - 0.02, x0 + (w * (i + 0.5)) / n + 0.04, y0 + d + 0.08]), lw(0.03, 0.6), atlas ? ink : COLOR.iron);
      }
      break;
    }
    case 'well':
      circle(0, 0, r, c(COLOR.stone));
      circle(0, 0, r * 0.66, atlas ? ink : COLOR.water, fine);
      if (detail) {
        // The beam over it, with its rope.
        rect(-r * 1.05, -0.07, r * 2.1, 0.14, c(COLOR.wood), fine);
        circle(0, 0, 0.06, atlas ? paper : COLOR.straw, fine);
      }
      break;
    case 'sarcophagus':
      rect(x0, y0, w, d, c(COLOR.stoneDark));
      if (detail) {
        rect(x0 + w * 0.12, y0 + d * 0.06, w * 0.76, d * 0.88, c(COLOR.stone), fine);
        lines([[0, y0 + d * 0.12, 0, y0 + d * 0.88]]);
        circle(0, y0 + d * 0.2, w * 0.14, null, fine);
      }
      break;
    case 'privy':
      rect(x0, y0, w, d, c(COLOR.woodLight));
      circle(0, d * 0.05, Math.min(w, d) * 0.22, atlas ? ink : '#2f2924', fine);
      break;
    case 'workbench':
      rect(x0, y0, w, d, c(COLOR.wood));
      if (detail) {
        rect(x0 + w * 0.08, y0 + d * 0.25, w * 0.14, d * 0.4, c(COLOR.iron), fine);
        lines([
          [x0 + w * 0.45, -d * 0.1, x0 + w * 0.7, -d * 0.1],
          [x0 + w * 0.5, d * 0.15, x0 + w * 0.62, d * 0.2],
        ]);
      }
      break;
    case 'trough':
      rect(x0, y0, w, d, c(COLOR.wood));
      rect(x0 + 0.08, y0 + 0.08, w - 0.16, d - 0.16, atlas ? null : COLOR.water, fine);
      break;
    case 'lamp':
    case 'brazier': {
      if (kind === 'lamp' && detail) {
        // The light's rays.
        const n = 12;
        lines(Array.from({ length: n }, (_, i) => {
          const q = (i / n) * Math.PI * 2;
          return [Math.cos(q) * r * 1.15, Math.sin(q) * r * 1.15, Math.cos(q) * r * 1.6, Math.sin(q) * r * 1.6];
        }), lw(0.04, 0.7), atlas ? ink : COLOR.ember);
      }
      circle(0, 0, r, c(COLOR.iron));
      circle(0, 0, r * 0.62, atlas ? ink : COLOR.fire, fine);
      if (!atlas) circle(0, 0, r * 0.3, COLOR.ember, 0);
      break;
    }
    case 'bell':
      circle(0, 0, r, c(COLOR.bronze));
      if (detail) {
        circle(0, 0, r * 0.7, null, fine);
        circle(0, 0, r * 0.14, atlas ? ink : COLOR.iron, 0);
      }
      break;
    case 'windlass': {
      // A drum between two posts, with spokes to turn it.
      rect(x0 + w * 0.12, y0 + d * 0.2, w * 0.76, d * 0.6, c(COLOR.wood));
      rect(x0, y0, w * 0.12, d, c(COLOR.woodDark), fine);
      rect(x0 + w * 0.88, y0, w * 0.12, d, c(COLOR.woodDark), fine);
      if (detail)
        lines([
          [x0 + w * 0.25, y0 - 0.15, x0 + w * 0.25, y0 + d + 0.15],
          [x0 + w * 0.75, y0 - 0.15, x0 + w * 0.75, y0 + d + 0.15],
        ], lw(0.04, 0.7));
      break;
    }
    case 'statue':
      rect(x0, y0, w, d, c(COLOR.stoneDark));
      circle(0, 0, Math.min(w, d) * 0.3, c(COLOR.stone), fine);
      break;
    case 'urn':
      circle(0, 0, r, c(COLOR.clay));
      if (detail) circle(0, 0, r * 0.45, atlas ? null : '#6b3f26', fine);
      break;
    case 'basin':
      rect(x0, y0, w, d, c(COLOR.stone));
      ctx.beginPath();
      ctx.ellipse(0, 0, w * 0.36, d * 0.3, 0, 0, Math.PI * 2);
      ctx.fillStyle = atlas ? paper : COLOR.water;
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = fine;
      ctx.stroke();
      break;
    case 'anvil': {
      // Its block, and its horn to one end.
      rect(x0 + w * 0.3, y0, w * 0.7, d, c(COLOR.iron));
      ctx.beginPath();
      ctx.moveTo(x0 + w * 0.3, y0 + d * 0.2);
      ctx.lineTo(x0, 0);
      ctx.lineTo(x0 + w * 0.3, y0 + d * 0.8);
      ctx.closePath();
      ctx.fillStyle = c(COLOR.iron);
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = outline;
      ctx.stroke();
      break;
    }
    case 'tent': {
      // Canvas over a ridge, its door at the front.
      rect(x0, y0, w, d, c(COLOR.canvas));
      if (detail) {
        lines([[0, y0, 0, y0 + d]]);
        ctx.beginPath();
        ctx.moveTo(-w * 0.18, y0 + d);
        ctx.lineTo(0, y0 + d * 0.78);
        ctx.lineTo(w * 0.18, y0 + d);
        ctx.strokeStyle = ink;
        ctx.lineWidth = fine;
        ctx.stroke();
      }
      break;
    }
    case 'pavilion': {
      circle(0, 0, r, c(COLOR.canvas));
      if (!atlas)
        for (let i = 0; i < 12; i += 2) {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, r, (i / 12) * Math.PI * 2, ((i + 1) / 12) * Math.PI * 2);
          ctx.closePath();
          ctx.fillStyle = COLOR.cloth;
          ctx.fill();
        }
      if (detail) lines(Array.from({ length: 12 }, (_, i) => [0, 0, Math.cos((i / 12) * Math.PI * 2) * r, Math.sin((i / 12) * Math.PI * 2) * r]));
      circle(0, 0, r, null);
      circle(0, 0, Math.max(0.08, r * 0.06), atlas ? ink : COLOR.gold, 0);
      break;
    }
    case 'campfire': {
      const n = 9;
      for (let i = 0; i < n; i++) circle(Math.cos((i / n) * Math.PI * 2) * r * 0.78, Math.sin((i / n) * Math.PI * 2) * r * 0.78, r * 0.2, c(COLOR.stone), fine);
      circle(0, 0, r * 0.45, atlas ? ink : COLOR.fire, 0);
      if (!atlas) circle(0, 0, r * 0.22, COLOR.ember, 0);
      break;
    }
    case 'wagon': {
      // Its bed, four wheels, and the shafts to the front.
      for (const sx of [-1, 1]) for (const sy of [-0.28, 0.28]) rect(sx * (w / 2 + 0.02) - 0.06, sy * d - d * 0.08, 0.12, d * 0.16, atlas ? ink : COLOR.woodDark, 0);
      rect(x0 + 0.08, y0, w - 0.16, d * 0.8, c(COLOR.wood));
      if (detail) lines([[-w * 0.2, y0 + d * 0.8, -w * 0.12, y0 + d], [w * 0.2, y0 + d * 0.8, w * 0.12, y0 + d]], lw(0.04, 0.7));
      break;
    }
    case 'cart':
      rect(x0, y0, w, d, c(COLOR.iron));
      rect(x0 + w * 0.15, y0 + d * 0.12, w * 0.7, d * 0.76, atlas ? null : '#3c3631', fine);
      if (detail) for (let i = 0; i < 4; i++) circle(x0 + w * (0.3 + 0.4 * (i % 2)), y0 + d * (0.3 + 0.4 * Math.floor(i / 2)), Math.min(w, d) * 0.1, c(COLOR.stoneDark), fine);
      break;
    case 'ore': {
      circle(0, 0, r, c(COLOR.stoneDark));
      if (detail) {
        // Lumps over the heap, seeded by its size so they stay put.
        let q = Math.floor(r * 1000) % 97;
        const next = () => ((q = (q * 37 + 11) % 97) / 97);
        for (let i = 0; i < 7; i++) {
          const a = next() * Math.PI * 2;
          const dd = Math.sqrt(next()) * r * 0.7;
          circle(Math.cos(a) * dd, Math.sin(a) * dd, r * (0.1 + next() * 0.1), atlas ? null : COLOR.stone, fine);
        }
      }
      break;
    }
    case 'headframe':
      // A timber frame over the shaft, braced, with its wheel across.
      rect(x0, y0, w, d, null, lw(0.08, 1.1));
      lines([[x0, y0, x0 + w, y0 + d], [x0 + w, y0, x0, y0 + d]], lw(0.05, 0.8), atlas ? ink : COLOR.woodDark);
      rect(-w * 0.06, y0 - 0.1, w * 0.12, d + 0.2, c(COLOR.wood), fine);
      break;
    case 'stakes': {
      // A row of sharpened stakes, leaning out toward the front.
      const n = Math.max(2, Math.round(w / 0.45));
      lines(Array.from({ length: n }, (_, i) => [x0 + (w * (i + 0.5)) / n, y0, x0 + (w * (i + 0.5)) / n + 0.08, y0 + d]), lw(0.05, 0.8), atlas ? ink : COLOR.woodDark);
      lines([[x0, y0 + d * 0.3, x0 + w, y0 + d * 0.3]], fine);
      break;
    }
    case 'bollard':
      circle(0, 0, r, c(COLOR.iron));
      if (detail) circle(0, 0, r * 0.5, null, fine);
      break;
    case 'crane': {
      // A treadwheel crane on its square base: the wheel across, the jib reaching out to the front (the water).
      rect(x0, y0, w, d, c(COLOR.wood));
      rect(x0 + w * 0.15, -d * 0.12, w * 0.7, d * 0.24, c(COLOR.woodLight), fine);
      lines([[0, 0, 0, y0 + d * 1.6]], lw(0.09, 1.2), atlas ? ink : COLOR.woodDark);
      if (detail) {
        lines([
          [x0 + w * 0.15, -d * 0.12, x0 + w * 0.15, d * 0.12],
          [x0 + w * 0.85, -d * 0.12, x0 + w * 0.85, d * 0.12],
          [-w * 0.18, y0 + d * 1.6, w * 0.18, y0 + d * 1.6],
        ]);
        circle(0, y0 + d * 1.6, w * 0.06, atlas ? ink : COLOR.iron, 0);
      }
      break;
    }
    default:
      rect(x0, y0, w, d, c(COLOR.woodLight));
  }
}
