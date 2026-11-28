import { describe, expect, it } from 'vitest';
import { diverged } from '../sync/decide';
import { normalizeInbox } from './inbox';
import { mapsLink, webHref } from './maps';
import { normalizeDoc } from './normalize';
import { derive } from './derive';
import { agenda, rowMinutes } from './today';
import { doc, stay } from './testutil';

describe('two devices saving at the same moment', () => {
  it('is spotted: same save number, but not the copy we last saved or pulled', () => {
    expect(diverged(5, { rev: 5, updatedAt: 200 }, 100)).toBe(true);
    expect(diverged(5, { rev: 5, updatedAt: 100 }, 100)).toBe(false); // our own save
    expect(diverged(5, { rev: 6, updatedAt: 200 }, 100)).toBe(false); // newer: a normal pull/conflict
    expect(diverged(5, null, 100)).toBe(false);
    expect(diverged(0, { rev: 0, updatedAt: 1 }, null)).toBe(false); // never synced
  });
});

describe('inbox', () => {
  it('drops a repeated email (same id)', () => {
    const e = { id: 'a', receivedAt: '2026-11-28', subject: 'x', sender: '', source: 'none', bookings: [], text: 'x' };
    expect(normalizeInbox({ entries: [e, e, { ...e, id: 'b' }] }).map((x) => x.id)).toEqual(['a', 'b']);
  });
});

describe('links', () => {
  it('only web links open; bare domains get https', () => {
    expect(webHref('https://westin.com/x')).toBe('https://westin.com/x');
    expect(webHref('www.westin.com')).toBe('https://www.westin.com');
    expect(webHref('booking.com/mybooking?id=1')).toBe('https://booking.com/mybooking?id=1');
    expect(webHref('javascript:alert(1)')).toBeUndefined();
    expect(webHref('data:text/html,hi')).toBeUndefined();
    expect(webHref('call the hotel')).toBeUndefined();
    expect(mapsLink({ name: 'X', mapsUrl: 'javascript:alert(1)' }, 'X')).toMatch(/^https:\/\/www\.google\.com\/maps\/search/);
  });
  it('unsafe links in a trip file are dropped when it loads', () => {
    const d = normalizeDoc({ locations: [{ id: 'l', name: 'L' }],
      stays: [{ id: 's', name: 'S', link: 'javascript:alert(1)', place: { name: 'S', mapsUrl: 'javascript:x' } }],
      items: [{ id: 'i', locationId: 'l', kind: 'activity', title: 'I', link: 'www.example.com' }],
      legs: [{ id: 'g', link: 'data:text/html,x' }] });
    expect(d.stays[0].link).toBe('');
    expect(d.stays[0].place?.mapsUrl).toBeUndefined();
    expect(d.items[0].link).toBe('https://www.example.com');
    expect(d.legs[0].link).toBe('');
  });
});

describe('Today: what counts as already done', () => {
  it('goes by the (usual) time, so a plan without a time doesn’t hold back everything after it', () => {
    const d = doc('2027-01-24', '2027-01-26');
    d.stays.push(stay({ name: 'Inn', checkIn: '2027-01-24', checkOut: '2027-01-25' })); // check-out at ~10:00
    d.items.push({ id: 'x', locationId: '', kind: 'activity', title: 'Museum', status: 'idea', placements: [{ date: '2027-01-25', slot: 'afternoon', order: 0, time: '13:00' }] });
    const rows = agenda(d, derive(d), '2027-01-25');
    const now = 14 * 60;
    expect(rows.map((r) => rowMinutes(r) < now)).toEqual([true, true]); // both before 14:00, timed or not
  });
});
