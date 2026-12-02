import { norm, uid } from './ids';
import type { TripDoc } from './types';

/** Find a location by name (case-insensitive) or create it. Mutates doc. Returns its id, or undefined for an empty name. */
export function ensureLocation(doc: TripDoc, name: string): string | undefined {
  const n = name.trim();
  if (!n) return undefined;
  const found = doc.locations.find((l) => norm(l.name) === norm(n));
  if (found) return found.id;
  const id = uid();
  doc.locations.push({ id, name: n });
  return id;
}

export const locationName = (doc: TripDoc, id: string | undefined) =>
  (id && doc.locations.find((l) => l.id === id)?.name) || '';

/**
 * A suggested 3-letter code for a place: one word → its first three letters (Sapporo → SAP); two or more words →
 * the first letter of each word plus the last letter of the last word (Hong Kong → HKG, New Chitose → NCE).
 */
export function suggestCode(name: string): string {
  const words = name.normalize('NFKD').replace(/[^A-Za-z\s]/g, ' ').split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  const last = words[words.length - 1];
  return (words.slice(0, 2).map((w) => w[0]).join('') + last[last.length - 1]).toUpperCase().slice(0, 3);
}
/** The code shown for a place: yours if set, else the suggestion. */
export const placeCode = (l: { name: string; code?: string }) => l.code || suggestCode(l.name);
