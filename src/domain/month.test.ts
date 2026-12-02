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
  it('one name per run of days in the same place, per week', () => {
    const where: Record<string, { id: string; name: string } | null> = {
      '2027-01-18': null, '2027-01-19': null, '2027-01-20': null, '2027-01-21': null,
      '2027-01-22': { id: 'hk', name: 'Hong Kong' }, '2027-01-23': { id: 's', name: 'Sapporo' }, '2027-01-24': { id: 'r', name: 'Rusutsu' },
    };
    expect(locationRuns(Object.keys(where), (d) => where[d])).toEqual([
      { from: 9, to: 11, id: 'hk', name: 'Hong Kong' }, { from: 11, to: 13, id: 's', name: 'Sapporo' }, { from: 13, to: 15, id: 'r', name: 'Rusutsu' }]);
    const r = { id: 'r', name: 'Rusutsu' };
    expect(locationRuns(['a', 'b', 'c', 'd'], (d) => (d === 'c' ? null : r))).toEqual([{ from: 1, to: 5, id: 'r', name: 'Rusutsu' }, { from: 7, to: 9, id: 'r', name: 'Rusutsu' }]);
  });
});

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
