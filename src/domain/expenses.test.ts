import { describe, expect, it } from 'vitest';
import { costReport, usedCurrencies } from './money';
import { emptyDoc, normalizeDoc } from './normalize';
import { restoreDropped } from '../sync/decide';
import type { TripDoc } from './types';

describe('other costs', () => {
  it('old trips load with none; bad ones are dropped', () => {
    expect(normalizeDoc({ trip: { name: 'Old' } }).expenses).toEqual([]);
    const d = normalizeDoc({ locations: [{ id: 'l', name: 'Rusutsu' }], expenses: [
      { id: 'a', title: ' eSIM ', price: { amount: 35, currency: 'AUD' } },
      { id: 'b', title: 'Ski hire', price: { amount: 18000, currency: 'JPY', perPerson: true }, status: 'planned', date: '2027-01-25', locationId: 'l', notes: '3 days' },
      { id: 'c', title: '' }, { id: 'd', title: 'Gloves', locationId: 'gone', date: 'soon', status: 'weird' },
    ] });
    expect(d.expenses).toEqual([
      { id: 'a', title: 'eSIM', status: 'booked', price: { amount: 35, currency: 'AUD' } },
      { id: 'b', title: 'Ski hire', status: 'planned', price: { amount: 18000, currency: 'JPY', perPerson: true }, date: '2027-01-25', locationId: 'l', notes: '3 days' },
      { id: 'd', title: 'Gloves', status: 'booked' },
    ]);
  });
  it('count in the total, under "Other", by place, per person and converted', () => {
    const d = normalizeDoc({ trip: { name: 'T', currency: 'AUD', people: 2 }, rates: { base: 'AUD', date: '2026-11-30', rates: { JPY: 100 } },
      locations: [{ id: 'l', name: 'Rusutsu' }],
      expenses: [{ id: 'a', title: 'Insurance', price: { amount: 300, currency: 'AUD' } }, { id: 'b', title: 'Ski hire', price: { amount: 18000, currency: 'JPY', perPerson: true }, locationId: 'l' }, { id: 'c', title: 'Gloves' }] });
    const r = costReport(d);
    expect(r.total).toBe(300 + 360);
    expect(r.byKind.other).toBe(660);
    expect(r.byLocation.get('l')).toBe(360);
    expect(r.byLocation.get('')).toBe(300);
    expect(r.missing.map((m) => m.title)).toEqual(['Gloves']);
    expect(usedCurrencies(d)).toEqual(['JPY']);
  });
  it('sync recovers other costs an older version dropped', () => {
    const remote: TripDoc = { ...emptyDoc(), rev: 2, expenses: [{ id: 'a', title: 'eSIM', status: 'booked' }] };
    const local: TripDoc = { ...emptyDoc(), rev: 2 };
    expect(restoreDropped(local, remote).expenses).toEqual(remote.expenses);
  });
});
