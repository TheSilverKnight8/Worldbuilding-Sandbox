import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { cellAt } from '../lib/map/graph';
import { placeOf } from '../lib/map/nodes';
import { mapDataFor, updateEntry, useApp } from '../lib/store';
import { KIND_LABEL } from '../lib/world/entries';
import { NAME_KINDS, fitScore, fitWord, generateNames, languageFor, nameKindOf, rulesOf, type NameKind } from '../lib/world/names';
import type { WorldDoc, WorldRecord } from '../lib/world/types';

// The name tools (Stage 11, Caleb: on the language's page, and beside entry names).

/** On a language's page: make names of a kind, and check any name. */
export function LanguageNames({ entry }: { entry: WorldRecord }) {
  const rules = useMemo(() => rulesOf(entry), [entry]);
  const [kind, setKind] = useState<NameKind>('settlement');
  const [names, setNames] = useState<string[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const [check, setCheck] = useState('');
  const score = check.trim() ? fitScore(rules, check) : null;
  const make = () => {
    setNames(generateNames(rules, kind, 10));
    setCopied(null);
  };
  const copy = (n: string) => {
    void navigator.clipboard?.writeText(n).catch(() => undefined);
    setCopied(n);
  };
  return (
    <section className="entry-section" aria-label="Names">
      <h2 className="entry-h">Names</h2>
      {rules.empty ? (
        <p className="entry-muted">Fill in its sounds, syllable patterns or example names to make and check names.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Kind of name" className="entry-input" value={kind} onChange={(e) => setKind(e.target.value as NameKind)}>
              {NAME_KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
            <button type="button" className="entry-backlink" onClick={make}>
              {names.length ? 'Make more' : 'Make names'}
            </button>
          </div>
          {names.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2" aria-label="Made names">
              {names.map((n) => (
                <li key={n}>
                  <button type="button" className="entry-chip" title="Copy it" onClick={() => copy(n)}>
                    {n}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {copied && <p className="entry-muted mt-1">Copied {copied}.</p>}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <input aria-label="Check a name" className="entry-input" placeholder="Check a name" value={check} onChange={(e) => setCheck(e.target.value)} />
            {score !== null && (
              <span data-testid="name-score">
                {score} <span className="entry-muted">/ 100, {fitWord(score)}</span>
              </span>
            )}
          </div>
        </>
      )}
    </section>
  );
}

/** The culture painted under an entry's place (for a feature's name): its first node on the world map, else on the first regional map it is on. */
function cultureUnder(doc: WorldDoc, entryId: string): string | null {
  const place = placeOf(doc, entryId);
  const data = place ? mapDataFor(place.key) : null;
  if (!place || !data) return null;
  const c = cellAt(data.graph, place.spot.x, place.spot.y);
  if (c < 0 || !data.land[c]) return null;
  return place.map.regions.culture.slots[data.regions.culture[c]] ?? null;
}

/**
 * Under a settlement's, nation's, feature's or culture's name: how well the name fits its
 * language, and names to pick from (Caleb: the language through its culture; a feature's from
 * the culture painted under it, else one picked here).
 */
export function NameFit({ entry, doc }: { entry: WorldRecord; doc: WorldDoc }) {
  const kind = nameKindOf(entry.kind);
  // A regional map's data loads when first asked for; this draws again once it is in.
  useApp((s) => s.mapsLoaded);
  const [picked, setPicked] = useState('');
  const [names, setNames] = useState<string[]>([]);
  const found = kind ? languageFor(doc, entry, (id) => cultureUnder(doc, id)) : null;
  const lang = found ?? (picked && doc.records[picked]?.kind === 'language' ? doc.records[picked] : null);
  const rules = useMemo(() => (lang ? rulesOf(lang) : null), [lang]);
  if (!kind) return null;
  const languages = Object.values(doc.records).filter((r) => r.kind === 'language');
  if (!lang || !rules) {
    if (entry.kind === 'feature' && languages.length)
      return (
        <p className="entry-name-tools entry-muted">
          Names in{' '}
          <select aria-label="Language for its name" className="entry-input" value={picked} onChange={(e) => setPicked(e.target.value)}>
            <option value="">pick a language…</option>
            {languages.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name || 'Untitled'}
              </option>
            ))}
          </select>{' '}
          (no culture is painted under it on the map)
        </p>
      );
    return null;
  }
  const score = fitScore(rules, entry.name);
  return (
    <div className="entry-name-tools" aria-label="Name in its language">
      <p className="entry-muted">
        In{' '}
        <Link to={`/world/${doc.id}/entries/${lang.id}`} className="entry-backlink">
          {lang.name || 'Untitled'}
        </Link>
        {score !== null && entry.name ? (
          <span data-testid="name-fit">
            : {score} / 100, {fitWord(score)}
          </span>
        ) : rules.empty ? (
          ': it has no rules yet'
        ) : null}
        {!rules.empty && (
          <>
            {' · '}
            <button type="button" className="entry-backlink" onClick={() => setNames(generateNames(rules, kind, 6))}>
              {names.length ? 'more names' : `suggest ${KIND_LABEL[entry.kind].toLowerCase()} names`}
            </button>
          </>
        )}
      </p>
      {names.length > 0 && (
        <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Suggested names">
          {names.map((n) => (
            <li key={n}>
              <button type="button" className="entry-chip" title="Use this name" onClick={() => updateEntry(entry.id, { name: n })}>
                {n}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
