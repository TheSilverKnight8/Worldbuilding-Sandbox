import { readRef, readText } from './entries';
import type { WorldDoc, WorldRecord } from './types';

// Languages and names (Stage 11). A language's rules are its fields, written in a simple form
// the app reads (Caleb: rules and examples both): common sounds and sounds to avoid (separated
// by commas), syllable patterns (C for a consonant sound, V for a vowel sound: CV, CVC) and how
// many syllables, where the stress falls (shown with an accent in generated names, Caleb), example
// names, and typical endings, beginnings or words for each kind of name (Caleb: per kind). Names
// are built from the sounds and patterns, steered toward the examples, never with an avoided
// sound. Checking a name gives a fit score (Caleb: just a score).

export type NameKind = 'settlement' | 'nation' | 'feature' | 'personal';
export const NAME_KINDS: { value: NameKind; label: string; field: string }[] = [
  { value: 'settlement', label: 'Settlement', field: 'settlementAffixes' },
  { value: 'nation', label: 'Nation', field: 'nationAffixes' },
  { value: 'feature', label: 'Feature', field: 'featureAffixes' },
  { value: 'personal', label: 'Personal name', field: 'personalAffixes' },
];

const VOWELS = 'aeiouyàáâäãåèéêëìíîïòóôöõùúûüýÿæœ';
const isVowel = (ch: string) => VOWELS.includes(ch);
/** A name without accents, in lower case (for checking). */
const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export interface Affix {
  text: string;
  /** An ending (-holm), a beginning (Kar-), or a word before the name (Mount). */
  place: 'end' | 'start' | 'word';
}

export interface NameRules {
  vowels: string[];
  consonants: string[];
  avoid: string[];
  patterns: string[];
  /** How many syllables, at least and at most. */
  minSyl: number;
  maxSyl: number;
  /** Which syllable is stressed: 1 the first, 2 the second, -1 the last, -2 the one before it; null if not said. */
  stress: number | null;
  examples: string[];
  /** How often each sound appears in the examples. */
  weight: Map<string, number>;
  /** Letter pairs seen in the examples. */
  pairs: Set<string>;
  affixes: Record<NameKind, Affix[]>;
  /** Whether there is anything to go on at all. */
  empty: boolean;
}

const list = (s: string) =>
  s
    .split(/[,;\n]/)
    .map((t) => t.trim())
    .filter(Boolean);

/** A list of sounds: single words of letters (notes such as "soft r" are left out). */
const sounds = (s: string) => [...new Set(list(s).map((t) => plain(t)).filter((t) => /^[a-z']+$/.test(t)))];

const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

function syllableCounts(s: string): [number, number] | null {
  const t = s.toLowerCase();
  const nums = [...t.matchAll(/\b(\d|one|two|three|four|five|six)\b/g)].map((m) => WORDS[m[1]] ?? Number(m[1])).filter((n) => n >= 1 && n <= 6);
  if (!nums.length || !/syllable/.test(t)) return null;
  return [Math.min(...nums), Math.max(...nums)];
}

function stressOf(s: string): number | null {
  const t = s.toLowerCase();
  if (/(second|next)[ -]to[ -]last|penult/.test(t)) return -2;
  if (/\blast\b|\bfinal\b/.test(t)) return -1;
  if (/\bfirst\b|\binitial\b/.test(t)) return 1;
  if (/\bsecond\b/.test(t)) return 2;
  return null;
}

function affixes(s: string): Affix[] {
  return list(s)
    .map((t): Affix | null => {
      if (t.startsWith('-')) return t.length > 1 ? { text: t.slice(1).toLowerCase(), place: 'end' } : null;
      if (t.endsWith('-')) return t.length > 1 ? { text: t.slice(0, -1), place: 'start' } : null;
      return { text: t, place: 'word' };
    })
    .filter((a): a is Affix => !!a);
}

/** A word split into its vowel and consonant groups. */
function groups(word: string): string[] {
  const out: string[] = [];
  for (const ch of word) {
    if (!/[a-z']/.test(ch)) continue;
    const last = out[out.length - 1];
    if (last && isVowel(last[0]) === isVowel(ch)) out[out.length - 1] = last + ch;
    else out.push(ch);
  }
  return out;
}

/** A language's rules, read from its fields. */
export function rulesOf(lang: WorldRecord): NameRules {
  const f = lang.fields;
  const examples = list(readText(f.examples)).filter((t) => /[a-zA-Z]/.test(t));
  const ex = examples.map(plain);
  let all = sounds(readText(f.sounds));
  // With no sounds given, the examples' own letters and groups are the sounds.
  if (!all.length) all = [...new Set(ex.flatMap((w) => groups(w).flatMap((g) => (g.length <= 2 ? [g] : [...g]))))];
  // The sounds listed are the sounds used; with none listed, the examples' letters too, so names can always be made.
  const given = sounds(readText(f.sounds)).length > 0;
  const letters = given ? [] : [...new Set(ex.flatMap((w) => [...w].filter((c) => /[a-z]/.test(c))))];
  const pool = [...new Set([...all, ...letters])];
  const avoid = sounds(readText(f.avoid));
  const ok = (s: string) => !avoid.some((a) => s.includes(a));
  const vowels = pool.filter((s) => [...s].every(isVowel) && ok(s));
  const consonants = pool.filter((s) => [...s].every((c) => !isVowel(c)) && ok(s));
  const rawPatterns = [...readText(f.syllables).matchAll(/\b[cv]{1,6}\b/gi)].map((m) => m[0].toUpperCase()).filter((p) => p.includes('V'));
  // With no patterns given, the examples' syllables (roughly: one vowel group each, with what comes before it).
  let patterns = [...new Set(rawPatterns)];
  if (!patterns.length && ex.length) {
    const found = new Set<string>();
    for (const w of ex) {
      const g = groups(w);
      for (let i = 0; i < g.length; i++) {
        if (!isVowel(g[i][0])) continue;
        const before = i > 0 && !isVowel(g[i - 1][0]) ? 'C'.repeat(Math.min(2, g[i - 1].length > 2 ? 2 : 1)) : '';
        const after = i === g.length - 2 && !isVowel(g[i + 1][0]) ? 'C' : '';
        found.add(`${before}V${after}`);
      }
    }
    patterns = [...found];
  }
  if (!patterns.length) patterns = ['CV', 'CVC'];
  const counts = ex.map((w) => groups(w).filter((g) => isVowel(g[0])).length).filter((n) => n > 0);
  const countsGiven = syllableCounts(readText(f.syllables));
  const [minSyl, maxSyl] = countsGiven ?? (counts.length ? [Math.min(...counts), Math.max(...counts)] : [2, 3]);
  const weight = new Map<string, number>();
  for (const s of [...vowels, ...consonants]) {
    let n = 0;
    for (const w of ex) for (let i = w.indexOf(s); i >= 0; i = w.indexOf(s, i + 1)) n++;
    weight.set(s, 1 + n * 3);
  }
  const pairs = new Set<string>();
  for (const w of ex) for (let i = 1; i < w.length; i++) pairs.add(w.slice(i - 1, i + 1));
  const aff = Object.fromEntries(NAME_KINDS.map((k) => [k.value, affixes(readText(f[k.field]))])) as Record<NameKind, Affix[]>;
  return {
    vowels,
    consonants,
    avoid,
    patterns,
    minSyl: Math.max(1, Math.min(minSyl, 6)),
    maxSyl: Math.max(1, Math.min(Math.max(minSyl, maxSyl), 6)),
    stress: stressOf(readText(f.stress)),
    examples,
    weight,
    pairs,
    affixes: aff,
    empty: !readText(f.sounds).trim() && !examples.length && !rawPatterns.length,
  };
}

const ACUTE: Record<string, string> = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', y: 'ý' };

function pick<T>(items: T[], w: (x: T) => number, r: () => number): T {
  let total = 0;
  for (const x of items) total += w(x);
  let t = r() * total;
  for (const x of items) {
    t -= w(x);
    if (t <= 0) return x;
  }
  return items[items.length - 1];
}

/**
 * Names in a language, for a kind: `count` of them, each different and none an example. Built
 * syllable by syllable from its patterns and sounds (sounds the examples use are more likely,
 * and letter pairs the examples have are preferred), with the stressed syllable's vowel accented
 * where the stress is given, and one of the kind's endings, beginnings or words added if it has any.
 */
export function generateNames(rules: NameRules, kind: NameKind, count: number, r: () => number = Math.random): string[] {
  if (!rules.vowels.length) return [];
  const cons = rules.consonants.length ? rules.consonants : [''];
  const out = new Set<string>();
  const taken = new Set(rules.examples.map(plain));
  for (let tries = 0; out.size < count && tries < count * 60; tries++) {
    const n = rules.minSyl + Math.floor(r() * (rules.maxSyl - rules.minSyl + 1));
    const syl: string[] = [];
    let ok = true;
    for (let k = 0; k < n; k++) {
      // After a vowel, a syllable starts with a consonant where the patterns allow (no piles of vowels).
      const before = syl.join('').slice(-1);
      const starting = before && isVowel(before) ? rules.patterns.filter((p) => p[0] === 'C') : [];
      const pats = starting.length ? starting : rules.patterns;
      const pat = pats[Math.floor(r() * pats.length)];
      let s = '';
      for (const slot of pat) {
        const prev = (syl.join('') + s).slice(-1);
        const from = slot === 'V' ? rules.vowels : cons;
        // Sounds that follow the last letter the way the examples do are much more likely; a letter doubled is rare.
        s += pick(from, (x) => (rules.weight.get(x) ?? 1) * (!prev || !x || !rules.pairs.size ? 1 : rules.pairs.has(prev + x[0]) ? 4 : prev === x[0] ? 0.05 : 0.4), r);
      }
      syl.push(s);
    }
    let core = syl.join('');
    const doubled = [...core.matchAll(/([aeiouy])\1/g)].some((m) => !rules.pairs.has(m[0]));
    if (!core || core.length > 10 || doubled || /(.)\1\1/.test(core) || /[aeiouy]{3}/.test(core) || rules.avoid.some((a) => core.includes(a))) ok = false;
    if (!ok) continue;
    // The stressed syllable's vowel gets an accent (Caleb).
    if (rules.stress !== null && n > 1) {
      const i = rules.stress > 0 ? Math.min(rules.stress, n) - 1 : Math.max(0, n + rules.stress);
      const v = [...syl[i]].findIndex(isVowel);
      if (v >= 0 && ACUTE[syl[i][v]]) syl[i] = syl[i].slice(0, v) + ACUTE[syl[i][v]] + syl[i].slice(v + 1);
      core = syl.join('');
    }
    const aff = rules.affixes[kind];
    let name = core;
    if (aff.length) {
      const a = aff[Math.floor(r() * aff.length)];
      if (a.place === 'end') name = isVowel(core.slice(-1)) && isVowel(a.text[0] ?? '') ? core.slice(0, -1) + a.text : core + a.text;
      else if (a.place === 'start') name = a.text.toLowerCase() + core;
      else name = `${a.text} ${core.charAt(0).toUpperCase()}${core.slice(1)}`;
    }
    name = name.charAt(0).toUpperCase() + name.slice(1);
    if (taken.has(plain(name)) || rules.avoid.some((a) => plain(name).includes(a))) continue;
    out.add(name);
  }
  return [...out];
}

/**
 * How well a name fits a language, 0 to 100 (null if the language has nothing to go on): the
 * share of it made of the language's sounds, whether its vowel and consonant groups read as the
 * language's syllables, and how many of its letter pairs the examples have; each avoided sound
 * in it costs a lot. Accents are ignored.
 */
export function fitScore(rules: NameRules, name: string): number | null {
  if (rules.empty) return null;
  const words = plain(name).split(/[^a-z']+/).filter(Boolean);
  if (!words.length) return null;
  // The kind's words (Mount, Lake) are not judged.
  const skip = new Set(Object.values(rules.affixes).flat().filter((a) => a.place === 'word').map((a) => plain(a.text)));
  const judged = words.filter((w) => !skip.has(w));
  if (!judged.length) return null;
  const known = [...rules.vowels, ...rules.consonants].sort((a, b) => b.length - a.length);
  let covered = 0;
  let total = 0;
  let patternOk = 0;
  let pairHits = 0;
  let pairTotal = 0;
  for (const w of judged) {
    total += w.length;
    for (let i = 0; i < w.length; ) {
      const s = known.find((k) => k && w.startsWith(k, i));
      if (s) {
        covered += s.length;
        i += s.length;
      } else i++;
    }
    // Syllables: each vowel group with the consonants before it; does each fit some pattern's shape?
    const g = groups(w);
    let fits = 0;
    let syl = 0;
    for (let i = 0; i < g.length; i++) {
      if (!isVowel(g[i][0])) continue;
      syl++;
      const before = i > 0 && !isVowel(g[i - 1][0]) ? Math.min(g[i - 1].length, 3) : 0;
      if (rules.patterns.some((p) => p.indexOf('V') >= Math.min(before, 2) || (i === 0 && before === 0))) fits++;
    }
    const inRange = syl >= rules.minSyl - 1 && syl <= rules.maxSyl + 1;
    patternOk += (syl ? fits / syl : 0) * (inRange ? 1 : 0.5) * w.length;
    for (let i = 1; i < w.length; i++) {
      pairTotal++;
      if (rules.pairs.has(w.slice(i - 1, i + 1))) pairHits++;
    }
  }
  const coverage = total ? covered / total : 0;
  const pattern = total ? patternOk / total : 0;
  const pairs = rules.pairs.size ? (pairTotal ? pairHits / pairTotal : 0) : coverage;
  let score = 100 * (0.35 * coverage + 0.25 * pattern + 0.4 * pairs);
  for (const a of rules.avoid) if (judged.some((w) => w.includes(a))) score -= 35;
  return Math.round(Math.max(0, Math.min(100, score)));
}

export const fitWord = (score: number) => (score >= 75 ? 'fits well' : score >= 50 ? 'fits somewhat' : 'fits poorly');

/**
 * The language an entry's name is in (Caleb: through its culture): a culture's own; a settlement's
 * or nation's dominant culture's; a feature's from the culture painted under it on the map
 * (`cultureAt`), when there is one.
 */
export function languageFor(doc: WorldDoc, entry: WorldRecord, cultureAt?: (entryId: string) => string | null): WorldRecord | null {
  let culture: string | null = null;
  if (entry.kind === 'culture') culture = entry.id;
  else if (entry.kind === 'settlement' || entry.kind === 'nation') culture = readRef(entry.fields.culture);
  else if (entry.kind === 'feature') culture = cultureAt?.(entry.id) ?? null;
  const c = culture ? doc.records[culture] : undefined;
  const lang = c ? readRef(c.fields.language) : null;
  const l = lang ? doc.records[lang] : undefined;
  return l && l.kind === 'language' ? l : null;
}

/** The kind of name an entry has, for its language's rules (a culture's name is read like a nation's). */
export const nameKindOf = (kind: string): NameKind | null => (kind === 'settlement' ? 'settlement' : kind === 'nation' || kind === 'culture' ? 'nation' : kind === 'feature' ? 'feature' : null);
