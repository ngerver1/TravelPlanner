// Layout for the month view: full calendar months covering the trip, with stays as bars
// (check-in midday → check-out midday) packed into lanes, and uncovered trip nights as gap bars.
import { addDays, dow, isDate, range } from './dates';
import type { DayInfo } from './derive';
import type { Stay } from './types';

export interface BarSpan<T> { item: T; start: string; end: string; lane: number } // start/end are the days the bar's ends sit on
export interface WeekBar<T> { item: T; lane: number; from: number; to: number; openLeft: boolean; openRight: boolean } // grid lines 1..15

/** Continuous Monday-start weeks from the week of a to the week of b. */
export function weeksCovering(a: string, b: string): string[][] {
  if (!isDate(a) || !isDate(b) || a > b) return [];
  const weeks: string[][] = [];
  for (let w = addDays(a, -((dow(a) + 6) % 7)); w <= b; w = addDays(w, 7)) weeks.push(range(w, addDays(w, 6)));
  return weeks;
}

/** Greedy lane packing. Bars touching at the same day (check-out/check-in) share a lane. */
export function packLanes<T>(spans: { item: T; start: string; end: string }[]): BarSpan<T>[] {
  const sorted = [...spans].sort((p, q) => p.start.localeCompare(q.start) || q.end.localeCompare(p.end));
  const laneEnds: string[] = [];
  return sorted.map((s) => {
    let lane = laneEnds.findIndex((e) => e <= s.start);
    if (lane < 0) { lane = laneEnds.length; laneEnds.push(s.end); } else laneEnds[lane] = s.end;
    return { ...s, lane };
  });
}

/** Where each bar sits in one week row (14 half-day columns → grid lines 1..15). */
export function barsInWeek<T>(bars: BarSpan<T>[], week: string[]): WeekBar<T>[] {
  const w0 = week[0], w6 = week[6];
  const out: WeekBar<T>[] = [];
  for (const b of bars) {
    if (b.start > w6 || b.end < w0) continue;
    const openLeft = b.start < w0, openRight = b.end > w6;
    const from = openLeft ? 1 : 2 * week.indexOf(b.start) + 2;
    const to = openRight ? 15 : 2 * week.indexOf(b.end) + 2;
    if (from < to) out.push({ item: b.item, lane: b.lane, from, to, openLeft, openRight });
  }
  return out;
}

export type MonthBarItem = { kind: 'stay'; stay: Stay } | { kind: 'gap'; from: string; to: string };

export function monthBars(stays: Stay[], uncovered: { from: string; to: string }[]): BarSpan<MonthBarItem>[] {
  const spans: { item: MonthBarItem; start: string; end: string }[] = [];
  for (const s of stays)
    if (isDate(s.checkIn) && isDate(s.checkOut) && s.checkIn < s.checkOut) spans.push({ item: { kind: 'stay', stay: s }, start: s.checkIn, end: s.checkOut });
  for (const u of uncovered) spans.push({ item: { kind: 'gap', ...u }, start: u.from, end: addDays(u.to, 1) });
  return packLanes(spans);
}

/**
 * Stretches of one calendar week spent in the same place, for writing the place's name on its own part of the
 * colour stripe. They follow the stripe exactly: from landing on one day to leaving on another, as fractions of the
 * week in days (0 = Monday 00:00, 7 = Sunday 24:00). Time in the air, and places that aren't trip locations, are left out.
 */
export function locationRuns(week: string[], day: (d: string) => Pick<DayInfo, 'stripeLoc' | 'segments'> | undefined): { from: number; to: number; id: string; name: string }[] {
  const runs: { from: number; to: number; id: string; name: string }[] = [];
  week.forEach((d, i) => {
    const x = day(d);
    for (const s of x?.stripeLoc ? x.segments : []) {
      const p = s.at === 'air' ? null : s.at === 'b' && x!.stripeLoc!.b ? x!.stripeLoc!.b : x!.stripeLoc!.a;
      if (!p?.id) continue;
      const last = runs[runs.length - 1];
      if (last && last.id === p.id && Math.abs(last.to - (i + s.from)) < 0.002) last.to = i + s.to;
      else runs.push({ from: i + s.from, to: i + s.to, id: p.id, name: p.name });
    }
  });
  return runs;
}
