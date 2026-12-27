import { describe, it, expect } from 'vitest';
import { barsInWeek, packLanes, weeksCovering } from './month';
import { range } from './dates';

describe('month view layout', () => {
  it('gives continuous weeks across a month boundary', () => {
    const w = weeksCovering('2027-01-29', '2027-02-02');
    expect(w.map((x) => x[0])).toEqual(['2027-01-25', '2027-02-01']);
  });

  it('packs back-to-back stays in one lane and overlaps in another', () => {
    const p = packLanes([
      { item: 'a', start: '2027-01-01', end: '2027-01-04' },
      { item: 'b', start: '2027-01-04', end: '2027-01-06' },
      { item: 'c', start: '2027-01-05', end: '2027-01-07' },
    ]);
    expect(Object.fromEntries(p.map((x) => [x.item, x.lane]))).toEqual({ a: 0, b: 0, c: 1 });
  });

  it('places bars from midday check-in to midday check-out, split across weeks', () => {
    const wk1 = range('2027-01-04', '2027-01-10');
    const wk2 = range('2027-01-11', '2027-01-17');
    const bars = [{ item: 'x', start: '2027-01-08', end: '2027-01-12', lane: 0 }];
    expect(barsInWeek(bars, wk1)).toEqual([{ item: 'x', lane: 0, from: 10, to: 15, openLeft: false, openRight: true }]);
    expect(barsInWeek(bars, wk2)).toEqual([{ item: 'x', lane: 0, from: 1, to: 4, openLeft: true, openRight: false }]);
  });
});

import { locationRuns } from './month';
describe('place names in the calendar stripe', () => {
  const hk = { id: 'hk', name: 'Hong Kong' }, sap = { id: 's', name: 'Sapporo' };
  const stay = (a: typeof hk) => ({ stripeLoc: { a, b: null }, segments: [{ at: 'a' as const, from: 0, to: 1 }] });
  const move = (a: { id?: string; name: string }, b: typeof hk) => ({ stripeLoc: { a, b }, segments: [{ at: 'a' as const, from: 0, to: 0.4 }, { at: 'air' as const, from: 0.4, to: 0.7 }, { at: 'b' as const, from: 0.7, to: 1 }] });
  it('names sit on their own colour: from landing to leaving, across days', () => {
    const days: Record<string, ReturnType<typeof move> | ReturnType<typeof stay> | undefined> = { d1: undefined, d2: move({ name: 'BNE' }, hk), d3: move(hk, sap), d4: stay(sap) };
    expect(locationRuns(Object.keys(days), (d) => days[d])).toEqual([{ from: 1.7, to: 2.4, ...hk }, { from: 2.7, to: 4, ...sap }]);
  });
  it('one name while you stay put, a new one after a gap', () => {
    expect(locationRuns(['a', 'b', 'c', 'd'], (d) => (d === 'c' ? undefined : stay(hk)))).toEqual([{ from: 0, to: 2, ...hk }, { from: 3, to: 4, ...hk }]);
  });
  it('a day set by hand still shows home before flying out and after flying back', () => {
    const d = doc('2027-01-22', '2027-01-24', ['Hong Kong']), id = d.locations[0].id;
    d.stays.push(mkStay({ name: 'Regala', locationId: id, checkIn: '2027-01-22', checkOut: '2027-01-24' }));
    d.flights.push(flight({ from: 'BNE', to: 'HKG', depDate: '2027-01-22', depTime: '12:00', arrDate: '2027-01-22', arrTime: '18:00' }),
      flight({ from: 'HKG', to: 'BNE', depDate: '2027-01-24', depTime: '12:00', arrDate: '2027-01-24', arrTime: '18:00' }));
    for (const x of ['2027-01-22', '2027-01-23', '2027-01-24']) d.days[x] = { locationId: id };
    const dv = derive(d);
    expect(dv.info['2027-01-22'].loc?.a.name).toBe('Hong Kong'); // the day itself keeps the place you chose
    expect(locationRuns(dv.dates, (x) => dv.info[x])).toEqual([{ from: 0.75, to: 2.5, id, name: 'Hong Kong' }]);
  });
});

import { derive } from './derive';
import { doc, flight, stay as mkStay } from './testutil';
import { placeCode, suggestCode } from './locations';
import { normalizeDoc } from './normalize';
describe('3-letter place codes (optional)', () => {
  it('suggests one when there is none', () => {
    expect(['Hong Kong', 'Sapporo', 'Jozankei', 'Rusutsu', 'Tokyo', 'New Chitose', 'Niseko Hirafu Village', 'Ōsaka'].map(suggestCode))
      .toEqual(['HKG', 'SAP', 'JOZ', 'RUS', 'TOK', 'NCE', 'NHE', 'OSA']);
  });
  it('uses yours if set; it’s optional and old trips load without it', () => {
    expect(placeCode({ name: 'Sapporo', code: 'SPK' })).toBe('SPK');
    expect(placeCode({ name: 'Sapporo' })).toBe('SAP');
    const d = normalizeDoc({ locations: [{ id: 'a', name: 'Sapporo', code: 'spk' }, { id: 'b', name: 'Tokyo', code: 'TOKYO' }, { id: 'c', name: 'Old' }] });
    expect(d.locations.map((l) => l.code)).toEqual(['SPK', undefined, undefined]);
  });
});
