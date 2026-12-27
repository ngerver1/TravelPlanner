// Printable itinerary: the whole trip as plain lines, day by day, for printing or saving as a PDF.
// Pure: built from the trip document and derive(); nothing is fetched.
import { MEAL_LABEL, MODE_LABEL, SLOT_LABEL, STATUS_LABEL } from './constants';
import { fmtLong, fmtShort } from './dates';
import { flightLabel, nightsOf, type Derived } from './derive';
import { fmtPrice } from './money';
import { agenda, type AgendaRow } from './today';
import type { Flight, LocalText, Money, Status, Stay, TransportLeg, TripDoc } from './types';

export interface ItinOptions {
  /** Include things still marked "Idea" (off: only planned and booked). */
  ideas: boolean;
  /** Show prices. */
  costs: boolean;
  /** Show notes (day notes and notes on plans). */
  notes: boolean;
}
export const ITIN_DEFAULTS: ItinOptions = { ideas: false, costs: false, notes: true };

/** Icon names from components/Icons (kept as plain strings so this file stays UI-free). */
export type ItinIcon = 'flight' | 'stay' | 'train' | 'bus' | 'ferry' | 'car' | 'transfer' | 'leg' | 'restaurant' | 'sight' | 'activity' | 'shopping' | 'coffee' | 'nightlife' | 'other';

export interface ItinLine {
  time: string;
  /** No time set: the usual time for that part of the day. */
  approx: boolean;
  icon: ItinIcon;
  title: string;
  details: string[];
  /** Name and address in the local language, for showing a driver. */
  local: string[];
  status: Status;
}

export interface ItinDay {
  date: string;
  dayNo: number;
  heading: string;
  place: string;
  lines: ItinLine[];
  tonight: string;
  notes: string;
  tasks: { text: string; done: boolean }[];
}

export interface ItinBooking { title: string; when: string; details: string[]; status: Status }

export interface Itinerary {
  name: string;
  dates: string;
  days: ItinDay[];
  stays: ItinBooking[];
  travel: ItinBooking[];
}

const join = (xs: (string | false | undefined | null)[]) => xs.filter(Boolean).join(' · ');
const localLines = (l?: LocalText) => [l?.name?.trim(), l?.address?.trim()].filter((s): s is string => !!s);
const ref = (c: string | undefined) => (c?.trim() ? `Ref ${c.trim()}` : '');
const legIcon = (l: TransportLeg): ItinIcon => (l.mode === 'other' ? 'leg' : l.mode);
const legName = (l: TransportLeg) => l.operator || MODE_LABEL[l.mode];

function line(r: AgendaRow, dv: Derived, o: ItinOptions): ItinLine {
  const price = (m?: Money) => (o.costs && m ? fmtPrice(m) : '');
  const note = (n?: string) => (o.notes && n?.trim() ? n.trim() : '');
  const area = (id?: string) => (id ? dv.locById.get(id)?.name : undefined);
  const base = { time: r.time, approx: r.approx };
  if (r.kind === 'flight') {
    const f = r.flight;
    return r.at === 'dep'
      ? { ...base, icon: 'flight', status: f.status, local: [],
          title: `${flightLabel(f)} ${f.from || '?'} → ${f.to || '?'}`,
          details: [join([`arrives ${f.arrTime || '?'}${f.arrDate && f.arrDate !== f.depDate ? ` (${fmtLong(f.arrDate)})` : ''}`, f.flightNo && f.airline, ref(f.conf), price(f.price)]), note(f.notes)].filter(Boolean) }
      : { ...base, icon: 'flight', status: f.status, local: [],
          title: `${flightLabel(f)} lands at ${f.to || '?'}`,
          details: [join([`left ${f.from || '?'} ${fmtLong(f.depDate)} ${f.depTime}`.trim(), ref(f.conf)])] };
  }
  if (r.kind === 'leg') {
    const l = r.leg, from = l.fromName || area(l.fromLocationId), to = l.toName || area(l.toLocationId);
    return r.at === 'dep'
      ? { ...base, icon: legIcon(l), status: l.status, local: [...localLines(l.fromLocal), ...localLines(l.toLocal)],
          title: `${legName(l)}${from || to ? ` · ${from || '?'} → ${to || '?'}` : ''}`,
          details: [join([l.arrTime && `until ${l.arrTime}${l.arrDate ? ` (${fmtLong(l.arrDate)})` : ''}`, l.operator && MODE_LABEL[l.mode], ref(l.conf), price(l.price)]), note(l.notes)].filter(Boolean) }
      : { ...base, icon: legIcon(l), status: l.status, local: localLines(l.toLocal),
          title: `${legName(l)} arrives${to ? ` at ${to}` : ''}`,
          details: [join([`left ${fmtLong(l.date)} ${l.depTime}`.trim(), ref(l.conf)])] };
  }
  if (r.kind === 'stay') {
    const s = r.stay;
    return r.at === 'in'
      ? { ...base, icon: 'stay', status: s.status, local: localLines(s.local),
          title: `Check in: ${s.name || 'Stay'}`,
          details: [s.address, join([s.phone, ref(s.conf), s.checkOut && `out ${fmtLong(s.checkOut)}${s.checkOutTime ? ` by ${s.checkOutTime}` : ''}`, price(s.price)]), note(s.notes)].filter(Boolean) }
      : { ...base, icon: 'stay', status: s.status, local: [], title: `Check out: ${s.name || 'Stay'}`, details: [] };
  }
  const it = r.item, p = r.placement;
  const where = it.place?.name && it.place.name !== it.title ? it.place.name : '';
  return {
    ...base, icon: it.kind === 'restaurant' ? 'restaurant' : it.category || 'other', status: it.status, local: localLines(it.local),
    title: (it.mustDo ? '★ ' : '') + (it.title || 'Untitled'),
    details: [join([p.meal ? MEAL_LABEL[p.meal] : p.slot ? SLOT_LABEL[p.slot] : '', where, it.kind === 'activity' ? ref(it.booking) : it.booking, it.phone, price(it.price)]), it.place?.address, note(it.notes)].filter((s): s is string => !!s),
  };
}

function tonight(x: Derived['info'][string]): string {
  const n = x.night;
  if (n.kind === 'end') return 'Last day of the trip';
  if (n.kind === 'plane') return `Night on the plane (${flightLabel(n.flight)})`;
  if (n.kind === 'transit') return `Night on the way (${legName(n.leg)})`;
  if (n.kind === 'none') return 'No stay booked';
  return join([n.stay.name || 'Stay', n.kind !== 'booked' && STATUS_LABEL[n.kind]]);
}

const stayRow = (s: Stay, o: ItinOptions): ItinBooking => ({
  title: s.name || 'Stay', status: s.status,
  when: `${fmtShort(s.checkIn)} – ${fmtShort(s.checkOut)} · ${nightsOf(s)} night${nightsOf(s) === 1 ? '' : 's'}`,
  details: [s.address, join([s.phone, ref(s.conf), o.costs && s.price && fmtPrice(s.price)]), ...localLines(s.local)].filter((v): v is string => !!v),
});
const flightRow = (f: Flight, o: ItinOptions): ItinBooking => ({
  title: `${flightLabel(f)} ${f.from || '?'} → ${f.to || '?'}`, status: f.status,
  when: `${fmtShort(f.depDate)} ${f.depTime} → ${f.arrDate && f.arrDate !== f.depDate ? fmtShort(f.arrDate) + ' ' : ''}${f.arrTime}`.trim(),
  details: [join([f.flightNo && f.airline, ref(f.conf), o.costs && f.price && fmtPrice(f.price)])].filter(Boolean),
});
const legRow = (l: TransportLeg, dv: Derived, o: ItinOptions): ItinBooking => {
  const area = (id?: string) => (id ? dv.locById.get(id)?.name : undefined);
  const from = l.fromName || area(l.fromLocationId), to = l.toName || area(l.toLocationId);
  return {
    title: `${legName(l)}${from || to ? ` · ${from || '?'} → ${to || '?'}` : ''}`, status: l.status,
    when: `${l.date ? fmtShort(l.date) : 'No date'} ${l.depTime}${l.arrDate ? ` → ${fmtShort(l.arrDate)} ${l.arrTime}` : l.arrTime ? `–${l.arrTime}` : ''}`.trim(),
    details: [join([l.operator && MODE_LABEL[l.mode], ref(l.conf), o.costs && l.price && fmtPrice(l.price)])].filter(Boolean),
  };
};

/** The trip as a printable itinerary: a summary of stays and travel, then each day in time order. */
export function itinerary(doc: TripDoc, dv: Derived, o: ItinOptions = ITIN_DEFAULTS): Itinerary {
  const keep = (s: Status) => o.ideas || s !== 'idea';
  const days = dv.dates.map((d, i): ItinDay => {
    const x = dv.info[d];
    const rows = agenda(doc, dv, d).filter((r) => keep(r.kind === 'flight' ? r.flight.status : r.kind === 'leg' ? r.leg.status : r.kind === 'stay' ? r.stay.status : r.item.status));
    return {
      date: d, dayNo: i + 1, heading: fmtLong(d),
      place: x.loc ? x.loc.a.name + (x.loc.b ? ' → ' + x.loc.b.name : '') : '',
      lines: rows.map((r) => line(r, dv, o)),
      tonight: tonight(x),
      notes: o.notes ? x.notes.trim() : '',
      tasks: doc.tasks.filter((t) => t.date === d).map((t) => ({ text: t.text, done: !!t.done })),
    };
  });
  const { start, end } = doc.trip;
  return {
    name: doc.trip.name || 'Trip',
    dates: dv.dates.length ? `${fmtLong(start)} – ${fmtLong(end)} · ${dv.dates.length} day${dv.dates.length === 1 ? '' : 's'}` : '',
    days,
    stays: dv.stays.filter((s) => keep(s.status) && s.checkIn).map((s) => stayRow(s, o)),
    travel: [
      ...dv.flights.filter((f) => keep(f.status)).map((f) => ({ k: `${f.depDate || '9999'} ${f.depTime}`, b: flightRow(f, o) })),
      ...dv.legs.filter((l) => keep(l.status)).map((l) => ({ k: `${l.date || '9999'} ${l.depTime}`, b: legRow(l, dv, o) })),
    ].sort((a, b) => a.k.localeCompare(b.k)).map((x) => x.b),
  };
}
