import type { StrandType } from './world/entries';

// How diplomacy strands are drawn (Stage 9, Caleb took the proposal): a color per type, with
// Tense dashed, At war thick, and Trade partner dotted. Widths and dashes in screen pixels.

export const STRAND_STYLE: Record<StrandType, { color: string; width: number; dash?: number[]; round?: boolean }> = {
  allied: { color: '#2e6b34', width: 3 },
  friendly: { color: '#7cb342', width: 2.6 },
  neutral: { color: '#8a8a8a', width: 2.2 },
  tense: { color: '#e0a100', width: 2.6, dash: [9, 6] },
  hostile: { color: '#d23c2f', width: 2.8 },
  war: { color: '#8b1a1a', width: 5 },
  trade: { color: '#2f6fb2', width: 3, dash: [0.1, 7], round: true },
};
