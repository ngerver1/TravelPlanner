// Coerce anything (stored or imported) into a valid v2 TripDoc. Never throws.
import { isDate, isTime } from './dates';
import { uid } from './ids';
import { isCurrency, parseCost } from './money';
import { cleanPhone, toLocal } from './local';
import { webHref } from './maps';
import { CATEGORIES, MEALS, SIZES, SLOTS, STATUSES } from './constants';
import type {
  ActivityCategory, DayOverride, Flight, Item, Location, Meal, Money, Place, Placement, Rates, Slot, Status, Stay, Task, TransportLeg, TripDoc, Expense,
} from './types';

/** A Google Maps browser key ("AIza…"). Anything else is dropped, so nothing else can ride along in settings. */
export const isGoogleKey = (v: unknown): v is string => typeof v === 'string' && /^AIza[\w-]{20,60}$/.test(v.trim());

/** The trip as JSON for Download / Copy: without the Google Maps key unless you ask for it. */
export function exportJson(doc: TripDoc, includeKey = false): string {
  if (includeKey || !doc.settings?.googleMapsKey) return JSON.stringify(doc, null, 2);
  const { settings, ...rest } = doc;
  const { googleMapsKey: _k, ...others } = settings;
  return JSON.stringify(Object.keys(others).length ? { ...rest, settings: others } : rest, null, 2);
}

export function emptyDoc(): TripDoc {
  return {
    schema: 2, rev: 0, updatedAt: 0,
    trip: { name: 'My trip', start: '', end: '', currency: 'AUD', people: 1 },
    locations: [], days: {}, items: [], flights: [], stays: [], legs: [], tasks: [], expenses: [],
  };
}

type Raw = Record<string, unknown>;
const obj = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const str = (v: unknown) => (v == null ? '' : String(v));
const optStr = (v: unknown) => (str(v).trim() ? str(v) : undefined);
export const status = (v: unknown): Status => (STATUSES.includes(v as Status) ? (v as Status) : 'idea');
const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : undefined);

export function normMoney(v: unknown): Money | undefined {
  if (!obj(v)) return undefined;
  const amount = num(v.amount);
  if (amount == null || amount < 0 || !isCurrency(v.currency)) return undefined;
  const m: Money = { amount, currency: v.currency };
  if (v.perPerson === true) m.perPerson = true;
  return m;
}

export function normPlace(v: unknown): Place | undefined {
  if (!obj(v)) return undefined;
  const name = str(v.name).trim();
  const p: Place = { name };
  if (optStr(v.address)) p.address = str(v.address);
  if (num(v.lat) != null && num(v.lng) != null) { p.lat = num(v.lat); p.lng = num(v.lng); }
  if (optStr(v.googlePlaceId)) p.googlePlaceId = str(v.googlePlaceId);
  const maps = webHref(str(v.mapsUrl)); if (maps) p.mapsUrl = maps;
  if (!name && !p.address && !p.mapsUrl && p.lat == null) return undefined;
  return p;
}

/** Local-language name/address; anything else (or nothing) gives undefined, so old trips load unchanged. */
export function normLocal(v: unknown) {
  return obj(v) ? toLocal(typeof v.name === 'string' ? v.name : '', typeof v.address === 'string' ? v.address : '') : undefined;
}
/** Adds `local` and `phone` to a stay or item when they are valid. */
function withLocal(target: { local?: unknown; phone?: string }, raw: Raw) {
  const l = normLocal(raw.local); if (l) target.local = l;
  const ph = cleanPhone(raw.phone); if (ph) target.phone = ph;
}

export function normFlight(f: Raw): Flight {
  return {
    id: str(f.id) || uid(),
    airline: str(f.airline),
    flightNo: str(f.flightNo).toUpperCase(),
    from: str(f.from).toUpperCase(),
    to: str(f.to).toUpperCase(),
    depDate: isDate(f.depDate) ? f.depDate : '',
    depTime: isTime(f.depTime) ? f.depTime : '',
    arrDate: isDate(f.arrDate) ? f.arrDate : '',
    arrTime: isTime(f.arrTime) ? f.arrTime : '',
    status: status(f.status),
    conf: str(f.conf),
    notes: str(f.notes),
    ...(/^https?:\/\//.test(str(f.link)) ? { link: str(f.link) } : {}),
  };
}

function normPlacement(p: Raw, kind: Item['kind']): Placement | null {
  if (!isDate(p.date)) return null;
  const out: Placement = { date: p.date, order: num(p.order) ?? 0 };
  if (kind === 'activity' && SLOTS.includes(p.slot as Slot)) out.slot = p.slot as Slot;
  if (kind === 'restaurant') out.meal = MEALS.includes(p.meal as Meal) ? (p.meal as Meal) : 'lunch';
  if (isTime(p.time)) out.time = p.time;
  if (kind === 'restaurant' && p.chosen === true) out.chosen = true;
  return out;
}

export function normalizeDoc(raw: unknown): TripDoc {
  const base = emptyDoc();
  if (!obj(raw)) return base;
  const t = obj(raw.trip) ? raw.trip : {};
  const doc: TripDoc = {
    schema: 2,
    rev: Math.max(0, Math.floor(num(raw.rev) ?? 0)),
    updatedAt: num(raw.updatedAt) ?? 0,
    trip: {
      name: str(t.name) || base.trip.name,
      start: isDate(t.start) ? t.start : '',
      end: isDate(t.end) ? t.end : '',
      currency: isCurrency(t.currency) ? t.currency : 'AUD',
      people: Math.min(50, Math.max(1, Math.floor(num(t.people) ?? 1))),
    },
    locations: [], days: {}, items: [], flights: [], stays: [], legs: [], tasks: [], expenses: [],
  };
  for (const t of arr(raw.tasks)) {
    if (!obj(t) || !str(t.text).trim()) continue;
    const task: Task = { id: str(t.id) || uid(), text: str(t.text).trim() };
    if (t.done === true) task.done = true;
    if (isDate(t.date)) task.date = t.date; else if (isDate(t.by)) task.by = t.by;
    doc.tasks.push(task);
  }
  if (doc.trip.start && doc.trip.end && doc.trip.end < doc.trip.start) doc.trip.end = doc.trip.start;
  if (obj(raw.settings) && isGoogleKey(raw.settings.googleMapsKey)) doc.settings = { googleMapsKey: String(raw.settings.googleMapsKey).trim() };
  const home = doc.trip.currency!;
  if (obj(raw.rates) && isCurrency(raw.rates.base) && obj(raw.rates.rates)) {
    const r: Rates = { base: raw.rates.base, date: str(raw.rates.date), rates: {} };
    for (const [k, v] of Object.entries(raw.rates.rates)) if (isCurrency(k) && typeof v === 'number' && v > 0 && isFinite(v)) r.rates[k] = v;
    const manual = arr(raw.rates.manual).filter(isCurrency);
    if (manual.length) r.manual = manual;
    doc.rates = r;
  }

  const seen = new Set<string>();
  for (const l of arr(raw.locations)) {
    if (!obj(l)) continue;
    const loc: Location = { id: str(l.id) || uid(), name: str(l.name).trim() || 'Untitled' };
    if (seen.has(loc.id)) continue;
    seen.add(loc.id);
    if (num(l.colorIndex) != null) loc.colorIndex = Math.max(0, Math.floor(num(l.colorIndex)!));
    if (/^[A-Za-z]{3}$/.test(str(l.code).trim())) loc.code = str(l.code).trim().toUpperCase();
    const place = normPlace(l.place);
    if (place) loc.place = place;
    doc.locations.push(loc);
  }
  const locOk = (v: unknown) => (typeof v === 'string' && seen.has(v) ? v : undefined);

  if (obj(raw.days)) {
    for (const [d, v] of Object.entries(raw.days)) {
      if (!isDate(d) || !obj(v)) continue;
      const e: DayOverride = {};
      const a = locOk(v.locationId);
      if (a) { e.locationId = a; const b = locOk(v.toLocationId); if (b && b !== a) e.toLocationId = b; }
      if (str(v.notes).trim()) e.notes = str(v.notes);
      if (Object.keys(e).length) doc.days[d] = e;
    }
  }

  for (const f of arr(raw.flights)) if (obj(f)) { const fl = normFlight(f); const p = normMoney(f.price); if (p) fl.price = p; doc.flights.push(fl); }

  for (const s of arr(raw.stays)) {
    if (!obj(s)) continue;
    const stay: Stay = {
      id: str(s.id) || uid(),
      name: str(s.name),
      address: str(s.address),
      checkIn: isDate(s.checkIn) ? s.checkIn : '',
      checkOut: isDate(s.checkOut) ? s.checkOut : '',
      checkInTime: isTime(s.checkInTime) ? s.checkInTime : '',
      checkOutTime: isTime(s.checkOutTime) ? s.checkOutTime : '',
      status: status(s.status),
      conf: str(s.conf),
      cost: str(s.cost),
      link: webHref(str(s.link)) ?? '',
      notes: str(s.notes),
    };
    const lid = locOk(s.locationId);
    if (lid) stay.locationId = lid;
    const price = normMoney(s.price) ?? (stay.cost.trim() ? parseCost(stay.cost, home) : null);
    if (price) { stay.price = price; if (!s.price) stay.cost = ''; }
    const place = normPlace(s.place);
    if (place) stay.place = place;
    withLocal(stay, s);
    doc.stays.push(stay);
  }

  let unassigned: string | null = null;
  const fallbackLoc = () => {
    if (!unassigned) {
      const existing = doc.locations.find((l) => l.name.toLowerCase() === 'unassigned');
      unassigned = existing?.id ?? uid();
      if (!existing) { doc.locations.push({ id: unassigned, name: 'Unassigned' }); seen.add(unassigned); }
    }
    return unassigned;
  };
  for (const i of arr(raw.items)) {
    if (!obj(i)) continue;
    const kind: Item['kind'] = i.kind === 'restaurant' ? 'restaurant' : 'activity';
    const item: Item = {
      id: str(i.id) || uid(),
      locationId: locOk(i.locationId) ?? fallbackLoc(),
      kind,
      title: str(i.title),
      status: status(i.status),
      placements: [],
    };
    const place = normPlace(i.place);
    if (place) item.place = place;
    withLocal(item, i);
    const ilink = webHref(str(i.link)); if (ilink) item.link = ilink;
    if (optStr(i.notes)) item.notes = str(i.notes);
    const price = normMoney(i.price) ?? (optStr(i.cost) ? parseCost(str(i.cost), home) : null);
    if (price) item.price = price;
    if (i.mustDo === true) item.mustDo = true;
    if (i.done === true) item.done = true;
    if (kind === 'activity') {
      item.category = typeof i.category === "string" && i.category in CATEGORIES ? (i.category as ActivityCategory) : 'other';
      item.size = SIZES.includes(i.size as never) ? (i.size as Item['size']) : 'quick';
      if (i.includesEvening === true) item.includesEvening = true;
    } else {
      const meals = arr(i.meals).filter((m): m is Meal => MEALS.includes(m as Meal));
      if (meals.length) item.meals = [...new Set(meals)];
      if (optStr(i.cuisine)) item.cuisine = str(i.cuisine);
      if (optStr(i.booking)) item.booking = str(i.booking);
    }
    for (const p of arr(i.placements)) {
      if (!obj(p)) continue;
      const np = normPlacement(p, kind);
      if (np) item.placements.push(np);
    }
    if (kind === 'activity' && item.placements.length > 1) item.placements = item.placements.slice(0, 1);
    doc.items.push(item);
  }

  for (const e of arr(raw.expenses)) {
    if (!obj(e) || !str(e.title).trim()) continue;
    const ex: Expense = { id: str(e.id) || uid(), title: str(e.title).trim(), status: STATUSES.includes(e.status as Status) ? (e.status as Status) : 'booked' };
    const price = normMoney(e.price); if (price) ex.price = price;
    if (isDate(e.date)) ex.date = e.date;
    const lid = locOk(e.locationId); if (lid) ex.locationId = lid;
    if (str(e.notes).trim()) ex.notes = str(e.notes);
    doc.expenses.push(ex);
  }

  const itemIds = new Set(doc.items.map((i) => i.id));
  for (const l of arr(raw.legs)) {
    if (!obj(l)) continue;
    const modes = ['train', 'bus', 'ferry', 'car', 'transfer', 'other'];
    const leg: TransportLeg = {
      id: str(l.id) || uid(),
      mode: modes.includes(str(l.mode)) ? (l.mode as TransportLeg['mode']) : 'other',
      operator: str(l.operator),
      fromName: str(l.fromName),
      toName: str(l.toName),
      date: isDate(l.date) ? l.date : '',
      depTime: isTime(l.depTime) ? l.depTime : '',
      arrDate: isDate(l.arrDate) && isDate(l.date) && l.arrDate > l.date ? l.arrDate : '',
      arrTime: isTime(l.arrTime) ? l.arrTime : '',
      duration: str(l.duration),
      status: status(l.status),
      conf: str(l.conf),
      cost: str(l.cost),
      link: webHref(str(l.link)) ?? '',
      notes: str(l.notes),
    };
    const fl = normLocal(l.fromLocal); if (fl) leg.fromLocal = fl;
    const tl = normLocal(l.toLocal); if (tl) leg.toLocal = tl;
    const a = locOk(l.fromLocationId); if (a) leg.fromLocationId = a;
    const b = locOk(l.toLocationId); if (b) leg.toLocationId = b;
    const price = normMoney(l.price) ?? (leg.cost.trim() ? parseCost(leg.cost, home) : null);
    if (price) { leg.price = price; if (!l.price) leg.cost = ''; }
    if (typeof l.itemId === 'string' && itemIds.has(l.itemId)) { leg.itemId = l.itemId; leg.itemRole = l.itemRole === 'from' ? 'from' : 'to'; }
    doc.legs.push(leg);
  }
  return doc;
}
