import { useState } from 'react';
import { Link } from 'react-router';
import { Plus } from 'lucide-react';
import { alertDialog } from '../components/dialogs';
import { STRAND_STYLE } from '../lib/diplomacy';
import { addStrand } from '../lib/store';
import { KIND_PLURAL, STRAND_SIDES, STRAND_TYPES, nameOf, relationsOf, strandLabel, type StrandType } from '../lib/world/entries';
import type { WorldDoc, WorldRecord } from '../lib/world/types';

/** A nation's, culture's or faction's diplomacy strands (shown, not stored), and a way to add one (Caleb: from the page, and in the web). */
export function Relations({ entry, doc }: { entry: WorldRecord; doc: WorldDoc }) {
  const [other, setOther] = useState('');
  const [type, setType] = useState<StrandType>('friendly');
  if (!STRAND_SIDES.includes(entry.kind)) return null;
  const list = relationsOf(doc, entry.id);
  const add = () => {
    if (!other) return;
    const r = addStrand(entry.id, other, type);
    if (!r.ok) return void alertDialog({ title: 'Could not add the relation', body: r.reason });
    setOther('');
  };
  return (
    <section className="entry-section" aria-label="Relations">
      <h2 className="entry-h">Relations</h2>
      {list.length ? (
        <ul className="entry-backlinks">
          {list.map(({ strand, other: o, type: t }) => (
            <li key={strand.id} className="flex flex-wrap items-baseline gap-x-2">
              <span className="inline-block h-1 w-5 translate-y-[-3px] rounded" style={{ background: STRAND_STYLE[t].color }} aria-hidden />
              <span>{strandLabel(t)}</span>
              {o && doc.records[o] ? (
                <Link to={`/world/${doc.id}/entries/${o}`} className="entry-backlink">
                  {nameOf(doc, o)}
                </Link>
              ) : (
                <span className="entry-muted">(the other side is not set)</span>
              )}
              <Link to={`/world/${doc.id}/entries/${strand.id}`} className="entry-muted text-sm hover:underline">
                open the strand
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="entry-muted">No relations yet.</p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select aria-label="Relation with" className="entry-input min-w-48" value={other} onChange={(e) => setOther(e.target.value)}>
          <option value="">Add a relation with…</option>
          {STRAND_SIDES.map((k) => {
            const options = Object.values(doc.records)
              .filter((r) => r.kind === k && r.id !== entry.id)
              .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
            return options.length ? (
              <optgroup key={k} label={KIND_PLURAL[k]}>
                {options.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name || 'Untitled'}
                  </option>
                ))}
              </optgroup>
            ) : null;
          })}
        </select>
        <select aria-label="Relation type" className="entry-input" value={type} onChange={(e) => setType(e.target.value as StrandType)}>
          {STRAND_TYPES.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <button type="button" className="entry-backlink inline-flex items-center gap-1 disabled:opacity-50" disabled={!other} onClick={add}>
          <Plus className="size-4" />
          Add a relation
        </button>
      </div>
    </section>
  );
}
