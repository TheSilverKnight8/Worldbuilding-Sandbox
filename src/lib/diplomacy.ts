import type { StrandType } from './world/entries';

// How diplomacy strands are drawn (Stage 9, Caleb took the proposal): a color per type, with
// Tense dashed, At war thick, and Trade partner dotted. Widths and dashes in screen pixels. The
// colors are inks that sit on the atlas's parchment (Caleb: the web in the atlas style).

export const STRAND_STYLE: Record<StrandType, { color: string; width: number; dash?: number[]; round?: boolean }> = {
  allied: { color: '#2e6b34', width: 3 },
  friendly: { color: '#6f8f2f', width: 2.6 },
  neutral: { color: '#857a6b', width: 2.2 },
  tense: { color: '#c08a1c', width: 2.6, dash: [9, 6] },
  hostile: { color: '#b5392b', width: 2.8 },
  war: { color: '#7a1d14', width: 5 },
  trade: { color: '#2f5f99', width: 3, dash: [0.1, 7], round: true },
};
