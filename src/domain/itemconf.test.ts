import { describe, expect, it } from 'vitest';
import { restoreDropped } from '../sync/decide';
import { derive } from './derive';
import { findExisting } from './inbox';
import { itinerary } from './itinerary';
import { normalizeDoc } from './normalize';
import { doc } from './testutil';
import type { TripDoc } from './types';

const trip = (booking?: string): TripDoc => {
  const d = doc('2027-01-25', '2027-01-26', ['Rusutsu']);
  d.items.push({ id: 'ski', locationId: d.locations[0].id, kind: 'activity', category: 'activity', size: 'half', title: 'Ski lesson', status: 'booked', placements: [{ date: '2027-01-25', slot: 'morning', order: 0 }], ...(booking ? { booking } : {}) });
  return d;
};

describe('confirmation number on things to do', () => {
  it('is kept when the trip is loaded', () => {
    expect(normalizeDoc(JSON.parse(JSON.stringify(trip('KLK-88123')))).items[0].booking).toBe('KLK-88123');
  });
  it('prints as a reference, and a repeat email finds it', () => {
    const d = trip('KLK-88123');
    expect(itinerary(d, derive(d)).days[0].lines[0].details[0]).toBe('Morning · Ref KLK-88123');
    expect(findExisting(d, { type: 'activity', conf: 'klk-88123' })).toMatchObject({ type: 'item', id: 'ski' });
  });
  it('comes back on a device whose older app dropped it, without replacing yours', () => {
    expect(restoreDropped(trip(), trip('A1')).items[0].booking).toBe('A1');
    const mine = trip('B2');
    expect(restoreDropped(mine, trip('A1'))).toBe(mine);
  });
});
