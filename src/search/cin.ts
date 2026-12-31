import type { Company } from '../data/companies';
import { editDistance } from './text';

export type CinMatchType = 'cin_exact' | 'cin_corrected' | 'cin_tail' | 'cin_prefix' | 'cin_typo';
export interface CinHit {
  company: Company;
  type: CinMatchType;
  distance: number;
  /** Which characters of the company number matched. Null for a typo. */
  range: [number, number] | null;
}

const CIN_IN_TEXT = /\b[UL][\dOIL]{5}[A-Z]{2}[\dOIL]{4}[A-Z]{3}[\dOIL]{6}\b/g;

/** Treats characters people mix up as the same: O and 0, I, l and 1. */
const fold = (s: string) => s.replace(/O/g, '0').replace(/[IL]/g, '1');

/** Finds companies by full, partial or slightly wrong company number. Empty if it isn't one. */
export function searchCin(query: string, companies: { company: Company }[]): CinHit[] {
  const upper = query.toUpperCase();
  // A full number inside longer pasted text.
  const embedded = upper.match(CIN_IN_TEXT);
  if (embedded) {
    const hits = [...new Set(embedded)].flatMap((cin) => lookUp(cin, companies));
    if (hits.length) return hits;
  }
  const compact = upper.replace(/\b(CIN|COMPANY|NUMBER|NO)\b/g, '').replace(/[^A-Z0-9]/g, '');
  if (compact.length < 4 || compact.length > 23) return [];
  return lookUp(compact, companies);
}

function lookUp(typed: string, companies: { company: Company }[]): CinHit[] {
  const folded = fold(typed);
  const isTail = /^\d{6}$/.test(folded);
  if (!isTail && !/\d/.test(typed)) return [];

  const find = (type: CinMatchType, test: (cin: string) => boolean): CinHit[] =>
    companies.filter((c) => test(c.company.companyNumber)).map(({ company }) => {
      const length = company.companyNumber.length;
      const start = type === 'cin_tail' ? length - typed.length : 0;
      return { company, type, distance: 0, range: [start, type === 'cin_prefix' ? typed.length : length] };
    });

  let hits = find('cin_exact', (cin) => cin === typed);
  if (!hits.length) hits = find('cin_corrected', (cin) => fold(cin) === folded);
  if (!hits.length && typed.length >= 6) hits = find('cin_tail', (cin) => fold(cin).endsWith(folded));
  if (!hits.length) hits = find('cin_prefix', (cin) => fold(cin).startsWith(folded));
  if (hits.length) return hits;

  // Wrong characters: up to 2 in a full number, 1 in the last six digits.
  const isFull = typed.length >= 19 && (typed.match(/\d/g)?.length ?? 0) >= 8;
  if (!isFull && !isTail) return [];
  let best = isFull ? 2 : 1;
  for (const { company } of companies) {
    const target = fold(isFull ? company.companyNumber : company.companyNumber.slice(-6));
    if (isTail && target.length !== folded.length) continue;
    const distance = editDistance(folded, target, best);
    if (distance > best) continue;
    if (distance < best) { best = distance; hits.length = 0; }
    hits.push({ company, type: 'cin_typo', distance, range: null });
  }
  return hits;
}
