// Printable itinerary: a clean page per day that the phone's Print / Share menu can save as a PDF.
import { useEffect, useMemo, useState } from 'react';
import { Icon, type IconName } from '../components/Icons';
import type { Derived } from '../domain/derive';
import { ITIN_DEFAULTS, itinerary, type ItinBooking, type ItinOptions } from '../domain/itinerary';
import { STATUS_LABEL } from '../domain/constants';
import type { TripDoc } from '../domain/types';

const OPTS_KEY = 'tripPlanner.printOptions';
type PrintOpts = ItinOptions & { pagePerDay: boolean; summary: boolean };
const DEFAULTS: PrintOpts = { ...ITIN_DEFAULTS, pagePerDay: true, summary: true };

function loadOpts(): PrintOpts {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(OPTS_KEY) || '{}') }; } catch { return DEFAULTS; }
}

export function PrintPage({ doc, dv, onBack }: { doc: TripDoc; dv: Derived; onBack: () => void }) {
  const [o, setO] = useState<PrintOpts>(loadOpts);
  const it = useMemo(() => itinerary(doc, dv, o), [doc, dv, o]);
  const set = (k: keyof PrintOpts) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = { ...o, [k]: e.target.checked };
    setO(next);
    try { localStorage.setItem(OPTS_KEY, JSON.stringify(next)); } catch { /* fine: options just aren't remembered */ }
  };
  // The PDF file name comes from the page title.
  useEffect(() => {
    const was = document.title;
    document.title = `${it.name} itinerary`;
    return () => { document.title = was; };
  }, [it.name]);

  if (!it.days.length) return (
    <div className="page"><h2 className="page-h">Printable itinerary</h2><p className="muted">Set the trip dates first.</p>
      <button className="btn" onClick={onBack}>Back</button></div>
  );

  return (
    <div className="page print-page">
      <div className="no-print print-bar">
        <h2 className="page-h">Printable itinerary</h2>
        <p className="muted small">Tap <b>Save as PDF</b>, then choose <b>Save as PDF</b> (Android) or use <b>Share → Save to Files</b> (iPhone) in the print screen. Works offline.</p>
        <div className="print-opts">
          <label className="check"><input type="checkbox" checked={o.summary} onChange={set('summary')} /> Bookings summary first</label>
          <label className="check"><input type="checkbox" checked={o.pagePerDay} onChange={set('pagePerDay')} /> New page for each day</label>
          <label className="check"><input type="checkbox" checked={o.notes} onChange={set('notes')} /> Notes</label>
          <label className="check"><input type="checkbox" checked={o.costs} onChange={set('costs')} /> Prices</label>
          <label className="check"><input type="checkbox" checked={o.ideas} onChange={set('ideas')} /> Ideas (not yet planned)</label>
        </div>
        <div className="row gap">
          <button className="btn primary" onClick={() => window.print()}>Save as PDF / Print</button>
          <button className="btn" onClick={onBack}>Back</button>
        </div>
      </div>

      <article className={'itin' + (o.pagePerDay ? ' per-page' : '')}>
        <header className="itin-head">
          <h1>{it.name}</h1>
          <p>{it.dates}</p>
        </header>

        {o.summary && (it.travel.length > 0 || it.stays.length > 0) && (
          <section className="itin-summary">
            {it.travel.length > 0 && <><h2>Travel</h2><Bookings rows={it.travel} /></>}
            {it.stays.length > 0 && <><h2>Stays</h2><Bookings rows={it.stays} /></>}
          </section>
        )}

        {it.days.map((d) => (
          <section className="itin-day" key={d.date}>
            <h2><span>Day {d.dayNo}</span> {d.heading}{d.place && <span className="itin-place"> · {d.place}</span>}</h2>
            {d.lines.length === 0 && <p className="itin-muted">Nothing planned.</p>}
            <ul className="itin-lines">
              {d.lines.map((l, i) => (
                <li key={i}>
                  <span className="itin-time">{l.approx ? (l.time ? `~${l.time}` : '') : l.time}</span>
                  <span className="itin-ico"><Icon name={l.icon as IconName} /></span>
                  <span className="itin-main">
                    <span><b>{l.title}</b>{l.status !== 'booked' && <span className="itin-status"> {STATUS_LABEL[l.status]}</span>}</span>
                    {l.details.map((t, j) => <span key={j} className="itin-detail">{t}</span>)}
                    {l.local.length > 0 && <span className="itin-local">{l.local.join(' · ')}</span>}
                  </span>
                </li>
              ))}
            </ul>
            {d.tasks.length > 0 && (
              <ul className="itin-tasks">{d.tasks.map((t, i) => <li key={i} className={t.done ? 'done' : ''}><span className="itin-box" />{t.text}</li>)}</ul>
            )}
            {d.notes && <p className="itin-notes">{d.notes}</p>}
            <p className="itin-night"><Icon name="stay" /> <b>Tonight:</b> {d.tonight}</p>
          </section>
        ))}
      </article>
    </div>
  );
}

function Bookings({ rows }: { rows: ItinBooking[] }) {
  return (
    <ul className="itin-book">
      {rows.map((b, i) => (
        <li key={i}>
          <span className="itin-when">{b.when}</span>
          <span className="itin-main"><span><b>{b.title}</b>{b.status !== 'booked' && <span className="itin-status"> {STATUS_LABEL[b.status]}</span>}</span>
            {b.details.map((t, j) => <span key={j} className="itin-detail">{t}</span>)}</span>
        </li>
      ))}
    </ul>
  );
}
