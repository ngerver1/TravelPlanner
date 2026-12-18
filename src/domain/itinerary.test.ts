import { describe, expect, it } from 'vitest';
import { derive } from './derive';
import { itinerary } from './itinerary';
import { doc, flight, leg, stay } from './testutil';
import type { Item } from './types';

const trip = () => {
  const d = doc('2027-01-24', '2027-01-26', ['Tokyo', 'Rusutsu']);
  d.trip.name = 'Japan';
  d.flights.push(flight({ flightNo: 'JL501', airline: 'JAL', from: 'HND', to: 'CTS', depDate: '2027-01-25', depTime: '11:00', arrDate: '2027-01-25', arrTime: '12:35', conf: 'ABC123', status: 'booked', price: { amount: 300, currency: 'AUD' } }));
  d.stays.push(stay({ name: 'Tokyo Inn', locationId: 'tokyo', checkIn: '2027-01-24', checkOut: '2027-01-25', status: 'booked', local: { name: '東京イン' } }));
  d.stays.push(stay({ name: 'Westin', locationId: 'rusutsu', checkIn: '2027-01-25', checkOut: '2027-01-26', checkInTime: '16:00', status: 'planned', address: '133 Izumikawa' }));
  d.legs.push(leg({ mode: 'bus', operator: 'Resort Liner', date: '2027-01-25', depTime: '13:30', arrTime: '15:45', fromName: 'CTS', toName: 'Rusutsu', status: 'booked' }));
  const item = (p: Partial<Item>): Item => ({ id: p.title!, locationId: 'rusutsu', kind: 'activity', title: '', status: 'planned', placements: [], ...p });
  d.items.push(item({ title: 'Ramen', kind: 'restaurant', notes: 'Cash only', placements: [{ date: '2027-01-25', meal: 'dinner', order: 0 }] }));
  d.items.push(item({ title: 'Maybe onsen', status: 'idea', placements: [{ date: '2027-01-25', slot: 'evening', order: 0 }] }));
  d.days['2027-01-25'] = { notes: 'Big travel day' };
  d.tasks.push({ id: 't1', text: 'Buy SIM', date: '2027-01-25' });
  return d;
};

describe('Printable itinerary', () => {
  it('lists each day in time order, leaving ideas, prices out by default', () => {
    const d = trip(), it = itinerary(d, derive(d));
    expect(it.name).toBe('Japan');
    expect(it.days.map((x) => x.dayNo)).toEqual([1, 2, 3]);
    const day2 = it.days[1];
    expect(day2.place).toBe('Tokyo → Rusutsu');
    expect(day2.lines.map((l) => `${l.approx ? '~' : ''}${l.time} ${l.title}`)).toEqual([
      '~10:00 Check out: Tokyo Inn', '11:00 JL501 HND → CTS', '13:30 Resort Liner · CTS → Rusutsu', '16:00 Check in: Westin', '~19:00 Ramen',
    ]);
    expect(day2.lines[1].details[0]).toBe('arrives 12:35 · JAL · Ref ABC123');
    expect(day2.lines[4].details).toEqual(['Dinner', 'Cash only']);
    expect(day2.tonight).toBe('Westin · Planned');
    expect(day2.notes).toBe('Big travel day');
    expect(day2.tasks).toEqual([{ text: 'Buy SIM', done: false }]);
    expect(it.days[0].lines[0].local).toEqual(['東京イン']);
    expect(it.days[2].tonight).toBe('Last day of the trip');
  });
  it('can add ideas and prices, and drop notes', () => {
    const d = trip(), it = itinerary(d, derive(d), { ideas: true, costs: true, notes: false });
    const day2 = it.days[1];
    expect(day2.lines.map((l) => l.title)).toContain('Maybe onsen');
    expect(day2.lines[1].details[0]).toContain('$300');
    expect(day2.lines.find((l) => l.title === 'Ramen')!.details).toEqual(['Dinner']);
    expect(day2.notes).toBe('');
  });
  it('sums up stays and travel in date order', () => {
    const d = trip(), it = itinerary(d, derive(d));
    expect(it.stays.map((s) => `${s.title} | ${s.when}`)).toEqual(['Tokyo Inn | 24 Jan – 25 Jan · 1 night', 'Westin | 25 Jan – 26 Jan · 1 night']);
    expect(it.travel.map((t) => t.title)).toEqual(['JL501 HND → CTS', 'Resort Liner · CTS → Rusutsu']);
  });
});
