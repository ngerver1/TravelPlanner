import { describe, it, expect, beforeEach, vi } from 'vitest';
import worker, { type Env } from './index';

const ME = 'me@gmail.com';
let gist: { content?: string };
let patches = 0;

beforeEach(() => {
  gist = {}; patches = 0;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    expect(String(url)).toBe('https://api.github.com/gists/G1');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer ghp_test');
    if (init?.method === 'PATCH') { gist.content = JSON.parse(String(init.body)).files['inbox.json'].content; patches++; return new Response('{}'); }
    return new Response(JSON.stringify({ files: { 'trip.json': { content: JSON.stringify({ trip: { start: '2027-01-22', end: '2027-02-08' } }) }, ...(gist.content ? { 'inbox.json': { content: gist.content } } : {}) } }));
  }));
});

const env = (ai?: (input: unknown) => unknown): Env => ({
  AI: { run: vi.fn(async (_m: string, input: unknown) => { if (!ai) throw new Error('quota'); return ai(input); }) } as unknown as Ai,
  AI_MODEL: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', GITHUB_TOKEN: 'ghp_test', GIST_ID: 'G1', ALLOWED_SENDERS: `${ME.toUpperCase()}, other@example.com`, SETTLE_MS: 0,
});
function msg(from: string, subject: string, body: string, html = false) {
  const raw = [`From: ${from}`, `To: trips@aleagueapart.com`, `Subject: ${subject}`, 'MIME-Version: 1.0',
    `Content-Type: ${html ? 'text/html' : 'text/plain'}; charset=utf-8`, '', body].join('\r\n');
  let rejected = '';
  return {
    m: { from, to: 'trips@aleagueapart.com', raw: new Response(raw).body!, headers: new Headers(), rawSize: raw.length, canBeForwarded: true,
      setReject: (r: string) => { rejected = r; }, forward: async () => ({}), reply: async () => {} } as unknown as ForwardableEmailMessage,
    rejected: () => rejected,
  };
}
const inbox = () => JSON.parse(gist.content!).entries;

describe('email worker', () => {
  it('rejects anyone not on the allowed list, and stores nothing', async () => {
    const t = msg('stranger@spam.com', 'hi', 'buy now');
    await worker.email(t.m, env());
    expect(t.rejected()).toMatch(/only accepts/);
    expect(patches).toBe(0);
  });

  it('reads booking markup without using the AI', async () => {
    const ld = { '@type': 'FlightReservation', reservationNumber: 'ABC123', reservationFor: { flightNumber: '581', airline: { iataCode: 'CX', name: 'Cathay' },
      departureAirport: { iataCode: 'CTS' }, arrivalAirport: { iataCode: 'HKG' }, departureTime: '2027-01-28T16:05:00+09:00', arrivalTime: '2027-01-28T21:10:00+08:00' } };
    const e = env(() => { throw new Error('should not be called'); });
    await worker.email(msg(ME, 'Fwd: Your booking', `<script type="application/ld+json">${JSON.stringify(ld)}</script><p>Thanks</p>`, true).m, e);
    const [entry] = inbox();
    expect(entry).toMatchObject({ source: 'markup', subject: 'Your booking', bookings: [{ type: 'flight', flightNo: 'CX581', conf: 'ABC123' }] });
    expect(e.AI.run).not.toHaveBeenCalled();
  });

  it('falls back to Workers AI, and appends to what is already there', async () => {
    gist.content = JSON.stringify({ entries: [{ id: 'old', receivedAt: '2026-11-01T00:00:00Z', subject: 'Older', text: 'x', bookings: [] }] });
    const e = env(() => ({ response: { bookings: [{ type: 'stay', name: 'Snow Lodge', city: 'Rusutsu', checkIn: '2027-01-24', checkOut: '2027-01-26', conf: 'H-77', priceAmount: 42000, priceCurrency: 'JPY' }] } }));
    await worker.email(msg(ME, 'Booking confirmed', '---------- Forwarded message ---------\nFrom: Rusutsu Resort <stay@rusutsu.example>\nYour stay is confirmed...').m, e);
    const entries = inbox();
    expect(entries).toHaveLength(2);
    expect(entries[1]).toMatchObject({ source: 'ai', sender: 'Rusutsu Resort', bookings: [{ type: 'stay', name: 'Snow Lodge', price: { amount: 42000, currency: 'JPY' } }] });
    const input = (e.AI.run as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(input.response_format.type).toBe('json_schema');
  });

  it('gives the AI the trip dates and numbered links; reads loose dates; attaches the booking link', async () => {
    const e = env((input) => {
      const user = (input as { messages: { content: string }[] }).messages[1].content;
      expect(user).toContain('Trip dates: 2027-01-22 to 2027-02-08');
      expect(user).toContain('[1] View your tickets — https://tl.example/t/9');
      return { response: { bookings: [{ type: 'activity', name: 'teamLab Planets', date: 'Fri 29 Jan', time: '10:00 AM', linkIndex: 1 }] } };
    });
    const html = '<p>Your tickets for Fri 29 Jan, 10:00 AM</p><a href="https://tl.example/t/9">View your tickets</a><a href="https://x.example/unsubscribe">Unsubscribe</a>';
    await worker.email(msg(ME, 'Fwd: teamLab tickets', html, true).m, e);
    const [entry] = inbox();
    expect(entry.bookings[0]).toEqual({ type: 'activity', name: 'teamLab Planets', date: '2027-01-29', time: '10:00', link: 'https://tl.example/t/9' });
    expect(entry.links).toEqual([{ text: 'View your tickets', url: 'https://tl.example/t/9' }]);
  });

  it('fills in reference, price, manage link, maps link and cancellation the AI missed', async () => {
    const body = ['Your booking is confirmed', 'Booking number: 4821.993.120', 'Shinjuku Granbell Hotel, Tue 26 Jan - Thu 28 Jan 2027',
      'Free cancellation until 23:59 on 24 January 2027', 'Total price', '¥ 52,400',
      'Manage booking: https://secure.booking.example/mybooking.html?bn=4821993120', 'Get directions <https://maps.app.goo.gl/AbC123>'].join('\n');
    await worker.email(msg(ME, 'Fwd: Booking confirmed', body).m, env(() => ({ response: { bookings: [{ type: 'stay', name: 'Shinjuku Granbell Hotel', checkIn: 'Tue 26 Jan', checkOut: 'Thu 28 Jan' }] } })));
    expect(inbox()[0].bookings[0]).toEqual({
      type: 'stay', name: 'Shinjuku Granbell Hotel', checkIn: '2027-01-26', checkOut: '2027-01-28', conf: '4821.993.120',
      price: { amount: 52400, currency: 'JPY' }, link: 'https://secure.booking.example/mybooking.html?bn=4821993120',
      mapsUrl: 'https://maps.app.goo.gl/AbC123', cancelBy: 'Free cancellation until 24 Jan 23:59',
    });
  });

  it('keeps the complete bookings when the AI answer is cut off', async () => {
    const cut = '{"bookings":[{"type":"flight","flightNo":"CX581","from":"CTS","to":"HKG","depDate":"2027-01-28","depTime":"16:05"},{"type":"flight","flightNo":"CX5';
    await worker.email(msg(ME, 'Itinerary', 'Your flights...').m, env(() => ({ response: cut })));
    expect(inbox()[0]).toMatchObject({ source: 'ai', bookings: [{ type: 'flight', flightNo: 'CX581', depDate: '2027-01-28' }] });
  });

  it('keeps the email text for hand entry when nothing can be read (e.g. AI quota used up)', async () => {
    await worker.email(msg(ME, 'Ski school', 'Lesson Tuesday 9am, ref SK-1').m, env());
    const [entry] = inbox();
    expect(entry).toMatchObject({ source: 'none', bookings: [] });
    expect(entry.text).toContain('ref SK-1');
    expect(entry.note).toMatch(/Couldn’t read automatically/);
  });

  it('lets Gmail’s forwarding confirmation code through, without the AI', async () => {
    const e = env(() => ({ response: { bookings: [] } }));
    await worker.email(msg('forwarding-noreply@google.com', 'Gmail Forwarding Confirmation', 'Confirmation code: 123456').m, e);
    expect(inbox()[0]).toMatchObject({ note: expect.stringMatching(/forwarding confirmation/i) });
    expect(inbox()[0].text).toContain('123456');
    expect(e.AI.run).not.toHaveBeenCalled();
  });
});

import { senderAllowed } from './index';
describe('who may send', () => {
  const list = 'me@gmail.com, other@example.com';
  it('your address, plain or as Gmail forwards it automatically', () => {
    expect(senderAllowed('me@gmail.com', list)).toBe(true);
    expect(senderAllowed('Me+caf_=trips=aleagueapart.com@Gmail.com', list)).toBe(true);
    expect(senderAllowed('other@example.com', list)).toBe(true);
  });
  it('anyone else is turned away', () => {
    expect(senderAllowed('me@gmail.com.evil.com', list)).toBe(false);
    expect(senderAllowed('someone+me@gmail.com', list)).toBe(false);
    expect(senderAllowed('me@googlemail.com', list)).toBe(false);
    expect(senderAllowed('me@gmail.com', '')).toBe(false);
  });
});

describe('saving to the inbox when something else saves at the same moment', () => {
  it('re-adds an email that a simultaneous save dropped', async () => {
    // Right after our save, the app saves its own copy (from before the email arrived) over it, once.
    let clobbered = false;
    const orig = globalThis.fetch as unknown as (u: string, i?: RequestInit) => Promise<Response>;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const r = await orig(url, init);
      if (init?.method === 'PATCH' && !clobbered) { clobbered = true; gist.content = JSON.stringify({ entries: [] }); }
      return r;
    }));
    await worker.email(msg(ME, 'Your booking', 'Booking reference: ABC123. Hotel X, check in 25 Jan 2027').m, env());
    expect(inbox()).toHaveLength(1);
    expect(patches).toBe(2);
  });
  it('doesn’t add the same email twice', async () => {
    await worker.email(msg(ME, 'Your booking', 'Booking reference: ABC123').m, env());
    expect(inbox()).toHaveLength(1);
    expect(patches).toBe(1);
  });
});

import { choosePdfs } from './index';
describe('PDF attachments', () => {
  const pdf = (filename: string, bytes = 50_000) => ({ filename, mimeType: 'application/pdf', content: new Uint8Array(bytes) });
  it('skips the PDS, terms and booklets; reads the certificate first; at most two', () => {
    const r = choosePdfs([pdf('Product Disclosure Statement.pdf'), pdf('PDS_2026.pdf'), pdf('Policy Wording.pdf'), pdf('Notes.pdf'), pdf('Certificate of Insurance.pdf'),
      pdf('Tax Invoice.pdf'), { filename: 'logo.png', mimeType: 'image/png', content: new Uint8Array(10) }]);
    expect(r.read.map((a) => a.filename)).toEqual(['Certificate of Insurance.pdf', 'Tax Invoice.pdf']);
    expect(r.skipped).toEqual(['Product Disclosure Statement.pdf', 'PDS_2026.pdf', 'Policy Wording.pdf', 'Notes.pdf']);
  });
  it('skips anything huge (a booklet by another name)', () => {
    expect(choosePdfs([pdf('Schedule.pdf', 3_000_000)]).read).toEqual([]);
  });

  it('reads the price from the certificate, never the PDS, and doesn’t store the PDF text', async () => {
    const b64 = (s: string) => Buffer.from(s).toString('base64');
    const raw = [`From: ${ME}`, 'To: trips@aleagueapart.com', 'Subject: Fwd: Your travel insurance policy', 'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="B"', '', '--B', 'Content-Type: text/plain; charset=utf-8', '',
      'Thanks for choosing Cover-More. Your policy documents are attached.', '--B',
      'Content-Type: application/pdf; name="Certificate of Insurance.pdf"', 'Content-Disposition: attachment; filename="Certificate of Insurance.pdf"', 'Content-Transfer-Encoding: base64', '', b64('%PDF certificate'), '--B',
      'Content-Type: application/pdf; name="PDS.pdf"', 'Content-Disposition: attachment; filename="PDS.pdf"', 'Content-Transfer-Encoding: base64', '', b64('%PDF pds'), '--B--', ''].join('\r\n');
    const m = { from: ME, to: 'trips@aleagueapart.com', raw: new Response(raw).body!, headers: new Headers(), rawSize: raw.length, canBeForwarded: true,
      setReject: () => {}, forward: async () => ({}), reply: async () => {} } as unknown as ForwardableEmailMessage;
    const e = env((input) => {
      const msgs = (input as { messages: { content: string }[] }).messages;
      expect(msgs[1].content).toContain('Total premium: $412.50 AUD');
      return { response: JSON.stringify({ bookings: [{ type: 'other', name: 'Cover-More travel insurance', priceAmount: 412.5, priceCurrency: 'AUD', conf: 'CM123456' }] }) };
    });
    const converted: string[] = [];
    (e.AI as unknown as { toMarkdown: unknown }).toMarkdown = vi.fn(async (docs: { name: string }[]) => docs.map((d) => {
      converted.push(d.name);
      return { id: '1', name: d.name, mimeType: 'application/pdf', format: 'markdown', tokens: 50, data: 'Policy number CM123456\nTotal premium: $412.50 AUD\nTravellers: N. Gerver, DOB 01/01/1980' };
    }));
    await worker.email(m, e);
    expect(converted).toEqual(['Certificate of Insurance.pdf']);
    const [entry] = inbox();
    expect(entry.bookings[0]).toMatchObject({ type: 'other', name: 'Cover-More travel insurance', price: { amount: 412.5, currency: 'AUD' }, conf: 'CM123456' });
    expect(entry.note).toBe('Also read the attached Certificate of Insurance.pdf. Skipped PDS.pdf.');
    expect(entry.text).not.toContain('DOB');
    expect(entry.text).not.toContain('412.50');
  });
});

import { readFileSync } from 'fs';
describe('a real forwarded Agoda confirmation (details changed)', () => {
  const agoda = readFileSync(new URL('./fixtures/agoda-forwarded.txt', import.meta.url), 'utf8');
  it('when the AI can’t read it, simple rules still give a complete stay', async () => {
    await worker.email(msg(ME, 'Fwd: Booking confirmation with Agoda - Booking ID: 1234567890', agoda).m, env()); // env(): the AI fails
    const [e] = inbox();
    expect(e.source).toBe('rules');
    expect(e.bookings).toHaveLength(1);
    expect(e.bookings[0]).toMatchObject({
      type: 'stay', name: 'Regala Skycity Hotel by Regal Hotels', localName: '麗豪航天城酒店 (富豪酒店集團旗下)',
      checkIn: '2027-01-22', checkInTime: '15:00', checkOut: '2027-01-23', checkOutTime: '12:00',
      conf: '1234567890', price: { amount: 154.64, currency: 'USD' }, cancelBy: 'Free cancellation until 8 Jan',
    });
    expect(e.bookings[0].link).toMatch(/^http:\/\/agoda\.onelink\.me/);
    expect(e.bookings[0].mapsUrl).toMatch(/query=Regala\+Skycity/); // the "Directions" link
    expect(e.text).not.toMatch(/onelink|\[image:/);
  });
  it('the AI gets the email without tracking links (about half the size)', async () => {
    let sent = '';
    await worker.email(msg(ME, 'Fwd: Booking confirmation with Agoda', agoda).m, env((input) => {
      sent = (input as { messages: { content: string }[] }).messages[1].content;
      return { response: JSON.stringify({ bookings: [{ type: 'stay', name: 'Regala Skycity Hotel by Regal Hotels', checkIn: '2027-01-22', checkOut: '2027-01-23' }] }) };
    }));
    expect(sent).not.toMatch(/af_sub3|bookingToken=|\[image:/);
    expect(sent).toContain('Price Now USD 154.64');
    expect(sent).toContain('Cancellation Policy');
    expect(sent.length).toBeLessThan(6500);
    expect(inbox()[0].source).toBe('ai');
  });
});
