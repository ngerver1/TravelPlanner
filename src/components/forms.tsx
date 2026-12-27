import { DateInput, TimeInput } from './inputs';
import { addDays, diffDays, fmt, isDate } from '../domain/dates';
import { CATEGORIES, MEALS, MEAL_LABEL, SIZES, SIZE_LABEL } from '../domain/constants';
import { CatIcon, Icon } from './Icons';
import type { ActivityCategory, Flight, ItemKind, ItemSize, Meal, Slot, Stay, Status } from '../domain/types';
import type { DayInfo } from '../domain/derive';
import { ConfirmDel, Field, Modal, Seg, StatusSelect, useForm } from './ui';
import { LocationSelect } from './LocationSelect';
import { parseMapsUrl, placeLink } from '../domain/maps';
import { hasGoogle, locatePlace, type GeoResult } from '../sync/google';
import { useEffect, useRef, useState } from 'react';
import { MoneyField, type MoneyDraft } from './MoneyField';
import { FindOnMap, type Pos } from './FindOnMap';
import { LocalFields } from './LocalFields';

const Footer = ({ isNew, onDelete, onClose, onSave, disabled, deleteLabel }: {
  isNew?: boolean; onDelete: () => void; onClose: () => void; onSave: () => void; disabled?: boolean; deleteLabel?: string;
}) => (
  <>
    {!isNew && <ConfirmDel onDelete={onDelete} label={deleteLabel} />}
    <span className="grow" />
    <button className="btn ghost" onClick={onClose}>Cancel</button>
    <button className="btn primary" onClick={onSave} disabled={disabled}>Save</button>
  </>
);

// ---------- flight ----------
export type FlightDraft = Flight & { _new?: boolean; priceDraft: MoneyDraft };

export function FlightForm({ initial, onSave, onDelete, onClose }: {
  initial: FlightDraft; onSave: (f: FlightDraft) => void; onDelete: () => void; onClose: () => void;
}) {
  const [f, setF, bind] = useForm(initial);
  const up = (v: string) => v.toUpperCase();
  const iata = (v: string) => v.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
  const bad = f.depDate && f.arrDate && (f.arrDate < f.depDate || (f.arrDate === f.depDate && f.arrTime && f.depTime && f.arrTime < f.depTime));
  const save = () => onSave({ ...f, arrDate: f.arrDate || f.depDate });
  return (
    <Modal title={initial._new ? 'Add flight' : 'Edit flight'} onClose={onClose}
      footer={<Footer isNew={initial._new} onDelete={onDelete} onClose={onClose} onSave={save} disabled={!f.depDate} />}>
      <div className="grid2">
        <Field label="Airline"><input {...bind('airline')} /></Field>
        <Field label="Flight number"><input {...bind('flightNo', up)} /></Field>
        <Field label="From (airport code)"><input {...bind('from', iata)} maxLength={3} autoCapitalize="characters" /></Field>
        <Field label="To (airport code)"><input {...bind('to', iata)} maxLength={3} autoCapitalize="characters" /></Field>
        <Field label="Departs (local date)"><DateInput {...bind('depDate')} onChange={(e) => { const v = e.target.value; setF((p) => ({ ...p, depDate: v, arrDate: !p.arrDate || p.arrDate < v ? v : p.arrDate })); }} /></Field>
        <Field label="Departure time (local)"><TimeInput {...bind('depTime')} /></Field>
        <Field label="Arrives (local date)" hint={bad ? 'Arrival looks earlier than departure' : 'Next day for overnight flights'}><DateInput {...bind('arrDate')} /></Field>
        <Field label="Arrival time (local)"><TimeInput {...bind('arrTime')} /></Field>
        <Field label="Status" span><StatusSelect value={f.status} onChange={(s) => setF((p) => ({ ...p, status: s }))} /></Field>
        <Field label="Confirmation #"><input {...bind('conf')} /></Field>
        <MoneyField label="Price (optional)" value={f.priceDraft} onChange={(v) => setF((p) => ({ ...p, priceDraft: v }))} />
        <Field label="Booking link" span><input {...bind('link')} placeholder="https://" inputMode="url" /></Field>
        <Field label="Notes" span><textarea rows={2} {...bind('notes')} /></Field>
      </div>
    </Modal>
  );
}

// ---------- stay ----------
export type StayDraft = Omit<Stay, 'locationId' | 'place' | 'price' | 'local' | 'phone'> & {
  locationName: string; mapsUrl: string; pos: Pos; priceDraft: MoneyDraft; localName: string; localAddress: string; phone: string; _new?: boolean;
};

export function StayForm({ initial, onSave, onDelete, onClose }: {
  initial: StayDraft; onSave: (s: StayDraft) => void; onDelete: () => void; onClose: () => void;
}) {
  const [f, setF, bind] = useForm(initial);
  const n = f.checkIn && f.checkOut ? diffDays(f.checkIn, f.checkOut) : 0;
  return (
    <Modal title={initial._new ? 'Add stay' : 'Edit stay'} onClose={onClose}
      footer={<Footer isNew={initial._new} onDelete={onDelete} onClose={onClose} onSave={() => onSave(f)} disabled={!f.checkIn || !f.checkOut || n < 1} />}>
      <div className="grid2">
        <Field label="Name" span><input {...bind('name')} placeholder="Hotel / apartment" autoFocus /></Field>
        <Field label="Location" hint="City or area: sets the day's location"><LocationSelect {...bind('locationName')} /></Field>
        <Field label="Address"><input {...bind('address')} /></Field>
        <LocalFields name={f.localName} address={f.localAddress} onChange={(v) => setF((p) => ({ ...p, ...v }))}
          english={f.name} context={f.address || f.locationName} pos={f.pos} />
        <Field label="Phone (optional)"><input {...bind('phone')} type="tel" inputMode="tel" /></Field>
        <MapsLinkField value={f.mapsUrl} onChange={(url, parsed) => setF((p) => ({ ...p, mapsUrl: url, name: p.name || parsed?.name || '', pos: parsed?.lat != null ? { lat: parsed.lat, lng: parsed.lng! } : p.pos }))}
          findWith={[f.name, f.address || f.locationName].filter(Boolean).join(', ')} near={f.pos}
          onLocated={(pos, r) => setF((p) => ({ ...p, pos, name: p.name || r.name, address: p.address || r.address.split(',').slice(0, 3).join(',') }))} />
        <FindOnMap value={f.pos} query={[f.name, f.address || f.locationName].filter(Boolean).join(', ')}
          onChange={(pos, r) => setF((p) => ({ ...p, pos, address: p.address || r?.address.split(',').slice(0, 3).join(',') || '', mapsUrl: p.mapsUrl || (r?.placeId ? placeLink(r.name, r.placeId) : '') }))} />
        <Field label="Check-in"><DateInput {...bind('checkIn')} onChange={(e) => { const v = e.target.value; setF((p) => ({ ...p, checkIn: v, checkOut: !p.checkOut || p.checkOut <= v ? (v ? addDays(v, 1) : '') : p.checkOut })); }} /></Field>
        <Field label="Check-out" hint={n > 0 ? `${n} night${n > 1 ? 's' : ''}` : f.checkIn && f.checkOut ? 'Check-out must be after check-in' : ''}><DateInput {...bind('checkOut')} /></Field>
        <Field label="Check-in time (optional)"><TimeInput {...bind('checkInTime')} /></Field>
        <Field label="Check-out time (optional)"><TimeInput {...bind('checkOutTime')} /></Field>
        <Field label="Status" span><StatusSelect value={f.status} onChange={(s) => setF((p) => ({ ...p, status: s }))} /></Field>
        <Field label="Confirmation #"><input {...bind('conf')} /></Field>
        <MoneyField label="Price for the whole stay (optional)" allowPerPerson={false} value={f.priceDraft} onChange={(v) => setF((p) => ({ ...p, priceDraft: v }))}
          hint={f.cost ? `Old note: ${f.cost}` : undefined} />
        <Field label="Link" span><input {...bind('link')} placeholder="https://" inputMode="url" /></Field>
        <Field label="Notes" span><textarea rows={2} {...bind('notes')} /></Field>
      </div>
    </Modal>
  );
}

// ---------- item (activity or restaurant) ----------
export interface ItemDraft {
  _new?: boolean;
  id: string;
  kind: ItemKind;
  title: string;
  locationName: string;
  category: ActivityCategory;
  size: ItemSize;
  includesEvening: boolean;
  meals: Meal[];
  cuisine: string;
  price: MoneyDraft;
  booking: string;
  status: Status;
  mustDo: boolean;
  done: boolean;
  placeName: string;
  placeAddress: string;
  localName: string;
  localAddress: string;
  phone: string;
  mapsUrl: string;
  pos: Pos;
  link: string;
  notes: string;
  /** The placement being edited (-1: none; a date then adds one). */
  pi: number;
  date: string;
  time: string;
  meal: Meal;
  /** Slot to use when placing a new idea from a slot's "+" (unless a time says otherwise). */
  slot?: Slot;
  /** Read-only summary of other placements. */
  elsewhere: string[];
}

export function ItemForm({ initial, trip, onSave, onDelete, onClose, onMove }: {
  initial: ItemDraft; trip: { start: string; end: string }; onSave: (f: ItemDraft) => void; onDelete: () => void; onClose: () => void; onMove?: () => void;
}) {
  const [f, setF, bind] = useForm(initial);
  const set = <K extends keyof ItemDraft>(k: K, v: ItemDraft[K]) => setF((p) => ({ ...p, [k]: v }));
  const outside = f.date && (!isDate(trip.start) || f.date < trip.start || f.date > trip.end);
  const placed = initial.pi >= 0;
  return (
    <Modal title={initial._new ? 'Add idea' : 'Edit'} onClose={onClose}
      footer={<>
        {!initial._new && onMove && <button className="btn" onClick={onMove} title="Move to another day, slot or meal (unsaved edits here are discarded)">Move to…</button>}
        <Footer isNew={initial._new} onDelete={onDelete} onClose={onClose} onSave={() => onSave(f)} disabled={!f.title.trim()} />
      </>}>
      <div className="grid2">
        <Field label="Title" span><input {...bind('title')} autoFocus={initial._new && !initial.title} /></Field>
        <Field label="Type" span>
          <Seg value={f.kind} onChange={(k) => set('kind', k)} options={[['activity', <><Icon name="activity" /> Thing to do</>], ['restaurant', <><Icon name="restaurant" /> Place to eat</>]]} />
        </Field>
        <Field label="Status" span><StatusSelect value={f.status} onChange={(s) => set('status', s)} /></Field>
        <Field label="Flags" span>
          <div className="row gap wrap">
            <button type="button" className={'btn sm' + (f.mustDo ? ' on' : '')} onClick={() => set('mustDo', !f.mustDo)}>★ Must do</button>
            <button type="button" className={'btn sm' + (f.done ? ' on' : '')} onClick={() => set('done', !f.done)}>✓ Done</button>
          </div>
        </Field>
        {f.kind === 'activity' ? (<>
          <Field label="How long" span>
            <div className="row gap wrap">
              <Seg value={f.size} onChange={(v) => set('size', v)} options={SIZES.map((z) => [z, SIZE_LABEL[z]] as [ItemSize, string])} />
              {f.size === 'full' && <label className="check"><input type="checkbox" checked={f.includesEvening} onChange={(e) => set('includesEvening', e.target.checked)} /> includes the evening</label>}
            </div>
          </Field>
          <Field label="Category" span>
            <div className="seg">{(Object.keys(CATEGORIES) as ActivityCategory[]).map((k) => (
              <button type="button" key={k} className={f.category === k ? 'on' : ''} onClick={() => set('category', k)}><CatIcon cat={k} /> {CATEGORIES[k].label}</button>
            ))}</div>
          </Field>
          <Field label="Confirmation #"><input {...bind('booking')} /></Field>
        </>) : (<>
          <Field label="Good for" span hint="Leave all off if it suits any meal">
            <div className="seg">{MEALS.map((m) => (
              <button type="button" key={m} className={f.meals.includes(m) ? 'on' : ''}
                onClick={() => set('meals', f.meals.includes(m) ? f.meals.filter((x) => x !== m) : [...f.meals, m])}>{MEAL_LABEL[m]}</button>
            ))}</div>
          </Field>
          <Field label="Cuisine"><input {...bind('cuisine')} /></Field>
          <Field label="Booking"><input {...bind('booking')} placeholder="e.g. booked 19:00, ref 1234" /></Field>
        </>)}
        <MoneyField label="Cost (optional)" value={f.price} onChange={(v) => set('price', v)} hint={f.kind === 'restaurant' ? 'Roughly what a meal costs' : undefined} />
        <Field label="Location" hint="Whose list of ideas it belongs to"><LocationSelect {...bind('locationName')} emptyLabel="— Choose —" /></Field>
        <MapsLinkField value={f.mapsUrl} onChange={(url, parsed) => setF((p) => ({
          ...p, mapsUrl: url, pos: parsed?.lat != null ? { lat: parsed.lat, lng: parsed.lng! } : p.pos,
          placeName: p.placeName || parsed?.name || '',
          title: p.title || parsed?.name || '',
        }))} findWith={[f.placeName || f.title, f.placeAddress || f.locationName].filter(Boolean).join(', ')} near={f.pos}
          onLocated={(pos, r) => setF((p) => ({ ...p, pos, title: p.title || r.name, placeAddress: p.placeAddress || r.address.split(',').slice(0, 3).join(',') }))} />
        <Field label="Place name"><input {...bind('placeName')} placeholder="If different from the title" /></Field>
        <Field label="Address"><input {...bind('placeAddress')} /></Field>
        <LocalFields name={f.localName} address={f.localAddress} onChange={(v) => setF((p) => ({ ...p, ...v }))}
          english={f.placeName || f.title} context={f.placeAddress || f.locationName} pos={f.pos} />
        <Field label="Phone (optional)"><input {...bind('phone')} type="tel" inputMode="tel" /></Field>
        <FindOnMap value={f.pos} query={[f.placeName || f.title, f.placeAddress || f.locationName].filter(Boolean).join(', ')}
          onChange={(pos, r) => setF((p) => ({ ...p, pos, placeAddress: p.placeAddress || r?.address.split(',').slice(0, 3).join(',') || '', mapsUrl: p.mapsUrl || (r?.placeId ? placeLink(r.name, r.placeId) : '') }))} />
        <Field label="Link" span><input {...bind('link')} placeholder="https://" inputMode="url" /></Field>
        <Field label="Notes" span><textarea rows={3} {...bind('notes')} /></Field>
        <div className="field span sub-h"><span>{placed ? 'On this day' : 'Put it on a day (optional)'}</span></div>
        <Field label="Day" hint={placed && !f.date ? 'Empty: goes back to the ideas list' : outside ? 'Outside the trip dates' : ''}>
          <DateInput {...bind('date')} />
        </Field>
        <Field label="Time (optional)"><TimeInput {...bind('time')} /></Field>
        {f.kind === 'restaurant' && f.date && (
          <Field label="Meal" span><Seg value={f.meal} onChange={(m) => set('meal', m)} options={MEALS.map((m) => [m, MEAL_LABEL[m]] as [Meal, string])} /></Field>
        )}
        {f.elsewhere.length > 0 && <p className="muted small span">Also an option on: {f.elsewhere.join(', ')}</p>}
      </div>
    </Modal>
  );
}

// ---------- locations ----------
export interface RangeDraft { from: string; to: string; loc: string; loc2: string; clear?: boolean }

export function RangeLocForm({ initial, trip, onApply, onClose }: {
  initial: RangeDraft; trip: { start: string; end: string }; onApply: (f: RangeDraft) => void; onClose: () => void;
}) {
  const [f, , bind] = useForm(initial);
  const valid = isDate(f.from) && isDate(f.to) && f.from <= f.to;
  const n = valid ? diffDays(f.from, f.to) + 1 : 0;
  return (
    <Modal title="Set location for a range of days" onClose={onClose}
      footer={<>
        <button className="btn ghost" disabled={!valid} onClick={() => onApply({ ...f, clear: true })}>Reset range to auto</button>
        <span className="grow" />
        <button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!valid || !f.loc.trim()} onClick={() => onApply(f)}>Set {n ? `${n} day${n > 1 ? 's' : ''}` : ''}</button>
      </>}>
      <div className="grid2">
        <Field label="From"><DateInput {...bind('from')} min={trip.start} max={trip.end} /></Field>
        <Field label="To"><DateInput {...bind('to')} min={trip.start} max={trip.end} /></Field>
        <Field label="Location"><LocationSelect {...bind('loc')} emptyLabel="— Choose —" /></Field>
        <Field label="Travelling to (optional)" hint="For travel days, e.g. Sapporo → Tokyo"><LocationSelect {...bind('loc2')} emptyLabel="— Not travelling —" /></Field>
      </div>
      <p className="muted small">These days become manual. “Reset range to auto” goes back to locations worked out from your stays and flights.</p>
    </Modal>
  );
}

export interface DayDraft { loc: string; loc2: string; notes: string }

export function DayForm({ date, info, onSave, onReset, onClose }: {
  date: string; info: DayInfo; onSave: (f: DayDraft) => void; onReset: () => void; onClose: () => void; colorOf?: unknown;
}) {
  const m = info.loc?.manual ? info.loc : null;
  const [f, , bind] = useForm<DayDraft>({ loc: m?.a.name || '', loc2: m?.b?.name || '', notes: info.notes || '' });
  const auto = info.auto ? info.auto.a.name + (info.auto.b ? ' → ' + info.auto.b.name : '') : '';
  return (
    <Modal title={fmt(date, { weekday: 'long', day: 'numeric', month: 'long' })} onClose={onClose}
      footer={<>
        {m && <button className="btn ghost" onClick={onReset}>Reset to automatic</button>}
        <span className="grow" />
        <button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={() => onSave(f)}>Save</button>
      </>}>
      <div className="grid2">
        <Field label="Location" hint={auto ? `Automatic: ${auto} (from your stays and flights)` : 'Nothing automatic yet: add a stay or flight, or choose one'}>
          <LocationSelect {...bind('loc')} emptyLabel={auto ? `Automatic (${auto})` : '— None —'} />
        </Field>
        <Field label="Travelling to (optional)" hint="For travel days, e.g. Sapporo → Tokyo">
          <LocationSelect {...bind('loc2')} emptyLabel="— Not travelling —" />
        </Field>
        <Field label="Notes" span><textarea rows={3} {...bind('notes')} /></Field>
      </div>
    </Modal>
  );
}

/** Paste a Google Maps link (Share → Copy link). The name and position are read from it where possible. */
export function MapsLinkField({ value, onChange, findWith = '', near, onLocated }: {
  value: string; onChange: (url: string, parsed: ReturnType<typeof parseMapsUrl>) => void;
  /** For a link with no position (short share links): the name and area to look it up with, and where to put what's found. */
  findWith?: string; near?: Pos; onLocated?: (pos: NonNullable<Pos>, r: GeoResult) => void;
}) {
  const parsed = value ? parseMapsUrl(value) : null;
  const bad = !!value.trim() && !parsed;
  const [found, setFound] = useState('');
  const looked = useRef('');
  const initial = useRef(value); // the link the editor opened with: not looked up again
  // A newly pasted link without a position: find it on Google once (by its place id, else by name), shortly after pasting.
  useEffect(() => {
    if (!parsed || parsed.lat != null || !onLocated || !hasGoogle() || !navigator.onLine) return;
    if (value === initial.current || looked.current === parsed.mapsUrl || (!parsed.googlePlaceId && !findWith.trim())) return;
    const t = setTimeout(async () => {
      looked.current = parsed.mapsUrl;
      setFound('Finding its map position…');
      try {
        const r = await locatePlace({ placeId: parsed.googlePlaceId, query: parsed.name || findWith, near });
        if (r) { onLocated({ lat: r.lat, lng: r.lng, placeId: r.placeId }, r); setFound(`Map position found: ${r.name}${r.address ? `, ${r.address.split(',').slice(0, 2).join(',')}` : ''}. Not right? Use Find on map.`); }
        else setFound('Couldn’t find its map position: use Find on map below.');
      } catch { setFound('Couldn’t look up its map position: use Find on map below.'); }
    }, 700);
    return () => clearTimeout(t);
  }, [parsed?.mapsUrl, findWith]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Field label="Google Maps link (optional)" span
      hint={bad ? 'That doesn’t look like a Google Maps link' : found && parsed ? found : parsed ? (parsed.lat != null ? 'Linked, with its map position' : 'Linked') : 'In Google Maps: Share → Copy link, then paste here (or use Find on map: the link fills in)'}>
      <span className="row gap">
        <input className="grow" value={value} inputMode="url" placeholder="https://maps.app.goo.gl/…"
          onChange={(e) => { const v = e.target.value; onChange(v, parseMapsUrl(v)); }} />
        {parsed && <a className="btn sm" href={parsed.mapsUrl} target="_blank" rel="noreferrer">Open ↗</a>}
      </span>
    </Field>
  );
}

// ---------- other cost (not a booking) ----------
export interface ExpenseDraft { _new?: boolean; id: string; title: string; priceDraft: MoneyDraft; status: Status; date: string; locationName: string; notes: string }

export function ExpenseForm({ initial, onSave, onDelete, onClose }: {
  initial: ExpenseDraft; onSave: (e: ExpenseDraft) => void; onDelete: () => void; onClose: () => void;
}) {
  const [f, setF, bind] = useForm(initial);
  return (
    <Modal title={initial._new ? 'Add a cost' : 'Edit cost'} onClose={onClose}
      footer={<Footer isNew={initial._new} onDelete={onDelete} onClose={onClose} onSave={() => onSave(f)} disabled={!f.title.trim()} />}>
      <div className="grid2">
        <Field label="What" span><input {...bind('title')} placeholder="e.g. eSIM, travel insurance, winter clothes" autoFocus={initial._new} /></Field>
        <MoneyField label="Cost" value={f.priceDraft} onChange={(v) => setF((p) => ({ ...p, priceDraft: v }))} />
        <Field label="Status" span><StatusSelect value={f.status} onChange={(s) => setF((p) => ({ ...p, status: s }))} /></Field>
        <Field label="Date (optional)" hint="When you pay or use it"><DateInput {...bind('date')} /></Field>
        <Field label="Place (optional)" hint="Counts towards that place in “By location”"><LocationSelect {...bind('locationName')} emptyLabel="— Whole trip —" /></Field>
        <Field label="Notes" span><textarea rows={2} {...bind('notes')} /></Field>
      </div>
    </Modal>
  );
}
