import { colorOf } from './colors';
import { dateEndYears, dateOrder, dateYears, fieldsOf, readDate, readRefs, type EntryDate } from './entries';
import type { WorldDoc, WorldRecord } from './types';

// The master timeline (Stage 10, Caleb: one master timeline with expandable ages, instead of
// separate timelines). Events have a date and, if they span time, an end date. Ages are named
// spans of dates (stored as `timeline` records) and may overlap; the events dated inside an age
// belong to it. Founding dates of entries can be shown on it too (Caleb: with a switch); they
// stay the entries' own dates.

export interface TimelineEvent {
  record: WorldRecord;
  start: EntryDate;
  end: EntryDate | null;
  /** On the continuous line, in years. */
  t0: number;
  t1: number;
}

export interface Age {
  record: WorldRecord;
  start: EntryDate;
  end: EntryDate;
  t0: number;
  t1: number;
  color: string;
}

export interface Founding {
  record: WorldRecord;
  date: EntryDate;
  t: number;
}

/** Events with a date, in date order. An end before the start is ignored. */
export function timelineEvents(doc: WorldDoc): TimelineEvent[] {
  const out: TimelineEvent[] = [];
  for (const r of Object.values(doc.records)) {
    if (r.kind !== 'event') continue;
    const start = readDate(r.fields.date);
    if (!start) continue;
    let end = readDate(r.fields.end);
    if (end && dateOrder(end) < dateOrder(start)) end = null;
    out.push({ record: r, start, end, t0: dateYears(start), t1: dateEndYears(end ?? start) });
  }
  return out.sort((a, b) => a.t0 - b.t0 || (a.record.name || '').localeCompare(b.record.name || ''));
}

/** Ages with both dates, earliest first. (One missing a date is not on the line yet.) */
export function timelineAges(doc: WorldDoc): Age[] {
  const out: Age[] = [];
  for (const r of Object.values(doc.records)) {
    if (r.kind !== 'timeline') continue;
    const start = readDate(r.fields.start);
    const end = readDate(r.fields.end);
    if (!start || !end || dateOrder(end) < dateOrder(start)) continue;
    out.push({ record: r, start, end, t0: dateYears(start), t1: dateEndYears(end), color: colorOf(r.fields) });
  }
  return out.sort((a, b) => a.t0 - b.t0 || a.t1 - b.t1);
}

/** Whether an event belongs to an age: its date falls inside the age. */
export const inAge = (e: { t0: number }, a: { t0: number; t1: number }) => e.t0 >= a.t0 && e.t0 < a.t1;

/** Entries' founding dates (settlements, nations: any entry with a date field called "founded"). */
export function foundings(doc: WorldDoc): Founding[] {
  const out: Founding[] = [];
  for (const r of Object.values(doc.records))
    for (const def of fieldsOf(r.kind)) {
      if (def.type !== 'date' || def.key !== 'founded') continue;
      const date = readDate(r.fields[def.key]);
      if (date) out.push({ record: r, date, t: dateYears(date) });
    }
  return out.sort((a, b) => a.t - b.t);
}

/** The events an entry is involved in, in date order (undated ones last). */
export function eventsInvolving(doc: WorldDoc, id: string): WorldRecord[] {
  const list = Object.values(doc.records).filter((r) => r.kind === 'event' && readRefs(r.fields.involved).includes(id));
  const key = (r: WorldRecord) => {
    const d = readDate(r.fields.date);
    return d ? dateOrder(d) : Number.MAX_SAFE_INTEGER;
  };
  return list.sort((a, b) => key(a) - key(b) || (a.name || '').localeCompare(b.name || ''));
}

/** A year on the line as words: 340 BC, 1204. */
export function yearLabel(t: number): string {
  const y = Math.floor(t);
  return y <= 0 ? `${1 - y} BC` : String(y);
}
