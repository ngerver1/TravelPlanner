import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon, ModeIcon } from '../components/Icons';
import { fmt, todayStr } from '../domain/dates';
import { STATUS_LABEL } from '../domain/constants';
import { flightLabel, type Derived } from '../domain/derive';
import { barsInWeek, locationRuns, monthBars, weeksCovering, type MonthBarItem } from '../domain/month';
import type { Flight, Stay, TransportLeg } from '../domain/types';
import { legChipText } from './Overview';
import { cssVars, dayStripe } from '../components/ui';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function MonthView({ dv, onDay, onStay, onFlight, onAddStay, onLeg, onAddLeg }: {
  dv: Derived; onDay: (d: string) => void; onStay: (s: Stay) => void; onFlight: (f: Flight) => void; onAddStay: (from: string, to: string) => void;
  onLeg: (l: TransportLeg) => void; onAddLeg: (d: string) => void;
}) {
  const { dates, colorOf, locById } = dv;
  const start = dates[0], end = dates[dates.length - 1];
  const weeks = useMemo(() => weeksCovering(start, end), [start, end]);
  const bars = useMemo(() => monthBars(dv.stays, dv.uncovered), [dv.stays, dv.uncovered]);
  const lanes = Math.max(1, ...bars.map((b) => b.lane + 1));
  const flightsOn = useMemo(() => {
    const m = new Map<string, { f: Flight; dep: boolean }[]>();
    const add = (d: string, f: Flight, dep: boolean) => { const l = m.get(d) || []; l.push({ f, dep }); m.set(d, l); };
    for (const f of dv.flights) {
      if (f.arrDate && f.arrDate !== f.depDate) add(f.arrDate, f, false);
      if (f.depDate) add(f.depDate, f, true);
    }
    return m;
  }, [dv.flights]);
  // Places whose name doesn't fit on at least one of their tags: they show their code (if set) on every tag.
  const [tight, setTight] = useState<Record<string, boolean>>({});
  const report = useCallback((key: string, over: boolean) => setTight((t) => (t[key] === over ? t : { ...t, [key]: over })), []);
  const tightIds = new Set(Object.entries(tight).filter(([, v]) => v).map(([k]) => k.split('|')[0]));
  const t = todayStr();
  const inTrip = (d: string) => d >= start && d <= end;

  const barText = (it: MonthBarItem) => {
    if (it.kind === 'gap') return 'NO STAY';
    return it.stay.name || 'Stay';
  };

  return (
    <div className="mv">
      <section className="mv-month">
          <div className="mv-head">{WEEKDAYS.map((d) => <div key={d}>{d}</div>)}</div>
          {weeks.map((wk) => {
            const wb = barsInWeek(bars, wk);
            return (
              <div key={wk[0]} className="mv-week" style={{ gridTemplateRows: `auto repeat(${lanes}, var(--lane)) minmax(var(--frow), auto)` }}>
                {wk.map((d, i) => {
                  const other = !inTrip(d);
                  const showMonth = d === start || d.endsWith('-01');
                  const x = dv.info[d];
                  const c = x?.endLoc ? colorOf(x.endLoc) : null;
                  const col = `${2 * i + 1} / span 2`;
                  return [
                    <div key={d} role="button" tabIndex={other || !inTrip(d) ? -1 : 0} aria-label={fmt(d, { weekday: 'long', day: 'numeric', month: 'long' })}
                      className={'mv-day' + (other ? ' other' : '') + (inTrip(d) ? ' trip' : ' off')}
                      style={cssVars({ gridColumn: col, '--dc': c?.solid, '--stripe': dayStripe(x, colorOf, 'to right') })}
                      onClick={() => inTrip(d) && onDay(d)} onKeyDown={(e) => e.key === 'Enter' && inTrip(d) && onDay(d)} />,
                    <div key={'l' + d} className={'mv-label' + (other ? ' other' : '') + (inTrip(d) ? ' trip' : ' off') + (d === t ? ' today' : '')} style={{ gridColumn: col }}>
                      <span className="mv-num">{fmt(d, { day: 'numeric' })}{showMonth && <span className="mv-mon"> {fmt(d, { month: 'short' })}</span>}</span>
                    </div>,
                  ];
                })}
                {/* The place's name, once per stay in the week, on its own part of the colour stripe. */}
                {locationRuns(wk, (d) => (inTrip(d) ? dv.info[d] : undefined)).map((r) => (
                  <div key={'p' + r.from + r.id} className="mv-place" style={{ marginLeft: `${(r.from / 7) * 100}%`, width: `${((r.to - r.from) / 7) * 100}%` }} aria-hidden="true">
                    <PlaceTag name={r.name} code={dv.locById.get(r.id)?.code} useCode={tightIds.has(r.id)}
                      color={dv.locById.get(r.id) ? colorOf(dv.locById.get(r.id)!).solid : undefined} onFit={(over) => report(`${r.id}|${wk[0]}|${r.from}`, over)} />
                  </div>
                ))}
                {wb.map((b) => {
                  const it = b.item;
                  const cls = 'mv-bar' + (it.kind === 'gap' ? ' gap' : ` st-${it.stay.status}`) + (b.openLeft ? ' ol' : '') + (b.openRight ? ' or' : '');
                  const where = it.kind === 'stay' && it.stay.locationId ? locById.get(it.stay.locationId)?.name : '';
                  const title = it.kind === 'gap' ? 'No stay booked: click to add one' : `${barText(it)}${where ? ' · ' + where : ''} · ${STATUS_LABEL[it.stay.status]}`;
                  return (
                    <button key={(it.kind === 'gap' ? 'g' + it.from : it.stay.id) + wk[0]} type="button" className={cls} title={title}
                      style={{ gridColumn: `${b.from} / ${b.to}`, gridRow: b.lane + 2 }}
                      onClick={() => (it.kind === 'gap' ? onAddStay(it.from, it.to) : onStay(it.stay))}>
                      {(!b.openLeft || b.to - b.from >= 4) && <span>{barText(it)}</span>}
                    </button>
                  );
                })}
                {wk.map((d, i) => {
                  const fl = flightsOn.get(d) || [];
                  const x = dv.info[d];
                  const legs = x ? [...x.legArr, ...x.legDep] : [];
                  if (!fl.length && !legs.length && !x?.noTransport) return null;
                  return (
                    <div key={'f' + d} className="mv-flights" style={{ gridColumn: `${2 * i + 1} / span 2`, gridRow: lanes + 2 }}>
                      {fl.map(({ f, dep }) => (
                        <button key={f.id + dep} type="button" className={`mv-fl st-${f.status}`} onClick={() => onFlight(f)}
                          title={`${flightLabel(f)} ${f.from}→${f.to} · dep ${f.depTime || '?'} · arr ${f.arrTime || '?'}`}>
                          <span className="long"><Icon name="flight" /> {f.flightNo || flightLabel(f)} {dep ? `${f.from || '?'}→${f.to || '?'} ${f.depTime}` : `→${f.to || '?'} ${f.arrTime}`}</span>
                          <span className="short"><Icon name="flight" />{f.to || '?'}</span>
                        </button>
                      ))}
                      {legs.map((l) => (
                        <button key={l.id + (l.date === d)} type="button" className={`mv-fl st-${l.status}`} onClick={() => onLeg(l)} title={`${l.operator || l.mode} ${l.fromName}→${l.toName}`}>
                          <span className="long"><ModeIcon mode={l.mode} /> {legChipText(l, d, dv)}</span>
                          <span className="short"><ModeIcon mode={l.mode} /></span>
                        </button>
                      ))}
                      {x?.noTransport && <button type="button" className="mv-fl notr" onClick={() => onAddLeg(d)} title="Location changes with no flight or transport booked"><span className="long">NO TRANSPORT</span><span className="short">NO TRANSP.</span></button>}
                    </div>
                  );
                })}
              </div>
            );
          })}
      </section>
      <div className="legend small muted">
        <span><i className="mv-key st-booked" /> stay booked</span>
        <span><i className="mv-key st-planned" /> planned</span>
        <span><i className="mv-key st-idea" /> idea</span>
        <span><i className="mv-key gap" /> no stay</span>
        <span>Coloured stripe = where you are (a split stripe: you move that day) · tap a bar or flight to edit, a day to open it</span>
      </div>
    </div>
  );
}

/** Width of some text in an element's font (no layout needed). */
const measure = (() => { let c: CanvasRenderingContext2D | null = null; return (text: string, el: Element) => {
  c ??= document.createElement('canvas').getContext('2d');
  if (!c) return 0;
  const st = getComputedStyle(el);
  c.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
  return c.measureText(text).width + parseFloat(st.paddingLeft) + parseFloat(st.paddingRight);
}; })();

/** Narrower than this (px), a name would be a letter and dots: show just the colour. */
const MIN_TAG = 30;

/**
 * A place's name on its own colour, left out where there's no room for even a few letters. Reports whether the full name fits its run of days, so the calendar can show
 * the place's code (if you set one) on all of its tags, never a mix of name and code for the same place.
 */
function PlaceTag({ name, code, useCode, color, onFit }: { name: string; code?: string; useCode: boolean; color?: string; onFit: (tooLong: boolean) => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [room, setRoom] = useState(true);
  useLayoutEffect(() => {
    const el = ref.current, box = el?.parentElement;
    if (!el || !box) return;
    const check = () => {
      const ok = box.clientWidth >= MIN_TAG;
      setRoom(ok);
      onFit(ok && measure(name, el) > box.clientWidth + 1);
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(box);
    return () => ro.disconnect();
  }, [name, onFit]);
  const shown = useCode && code ? code : name;
  return <span ref={ref} className={shown === code ? 'code' : ''} style={{ ...cssVars({ '--pc': color }), visibility: room ? undefined : 'hidden' }} title={name}>{shown}</span>;
}
