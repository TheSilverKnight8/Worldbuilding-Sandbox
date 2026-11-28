import { Link } from 'react-router';
import { formatDate, readDate } from '../lib/world/entries';
import { eventsInvolving, inAge, timelineAges, timelineEvents } from '../lib/world/timeline';
import type { WorldDoc, WorldRecord } from '../lib/world/types';

/** An event's dates as words: "4 March 1204", or "1204 – 1210" for one that spans time. */
export function eventDates(r: WorldRecord): string {
  const d = readDate(r.fields.date);
  const e = readDate(r.fields.end);
  if (!d) return 'No date yet';
  return e ? `${formatDate(d)} – ${formatDate(e)}` : formatDate(d);
}

/**
 * The timeline on an entry's page (Stage 10, SPEC.md: entries show the events that involve them):
 * an age lists the events dated inside it; an event lists the ages it falls in; any other entry
 * lists the events it is involved in.
 */
export function EventsSection({ entry, doc }: { entry: WorldRecord; doc: WorldDoc }) {
  const link = (r: WorldRecord, extra: string) => (
    <li key={r.id}>
      <Link to={`/world/${doc.id}/entries/${r.id}`} className="entry-backlink">
        {r.name || 'Untitled'}
      </Link>
      <span className="entry-muted"> · {extra}</span>
    </li>
  );
  if (entry.kind === 'timeline') {
    const age = timelineAges(doc).find((a) => a.record.id === entry.id);
    const events = age ? timelineEvents(doc).filter((e) => inAge(e, age)) : [];
    return (
      <section className="entry-section" aria-label="Events in this age">
        <h2 className="entry-h">Events in this age</h2>
        {!age ? <p className="entry-muted">Give it a start and an end to place it on the timeline.</p> : events.length ? <ul className="entry-backlinks">{events.map((e) => link(e.record, eventDates(e.record)))}</ul> : <p className="entry-muted">No events dated inside it yet.</p>}
      </section>
    );
  }
  if (entry.kind === 'event') {
    const ev = timelineEvents(doc).find((e) => e.record.id === entry.id);
    const ages = ev ? timelineAges(doc).filter((a) => inAge(ev, a)) : [];
    return (
      <section className="entry-section" aria-label="In ages">
        <h2 className="entry-h">Ages</h2>
        {!ev ? <p className="entry-muted">Give it a date to place it on the timeline.</p> : ages.length ? <ul className="entry-backlinks">{ages.map((a) => link(a.record, `${formatDate(a.start)} – ${formatDate(a.end)}`))}</ul> : <p className="entry-muted">It falls in no age.</p>}
      </section>
    );
  }
  const events = eventsInvolving(doc, entry.id);
  return (
    <section className="entry-section" aria-label="Events">
      <h2 className="entry-h">Events</h2>
      {events.length ? <ul className="entry-backlinks">{events.map((e) => link(e, eventDates(e)))}</ul> : <p className="entry-muted">No events involve it yet.</p>}
    </section>
  );
}
