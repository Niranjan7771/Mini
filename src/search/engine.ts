import type { Company } from '../data/companies';
import { searchCin, type CinMatchType } from './cin';
import { legalWords, tokenize } from './text';
import { Vocabulary, type QueryWord, type WordMatch } from './vocabulary';

export type MatchType =
  | CinMatchType
  | 'name_exact' | 'old_name_exact' | 'prefix' | 'words' | 'spelling' | 'typo' | 'partial' | 'browse';

/** Lower always ranks first. A result can never outrank one from a lower tier. */
const TIER: Record<MatchType, number> = {
  cin_exact: 0, cin_corrected: 1, cin_tail: 1,
  name_exact: 2, old_name_exact: 3,
  prefix: 4, cin_prefix: 4,
  words: 5, spelling: 6,
  typo: 7, cin_typo: 7,
  partial: 8, browse: 9,
};

export interface MatchInfo {
  type: MatchType;
  /** The field that matched. Null when browsing with no query. */
  field: 'company_number' | 'name' | 'old_name' | null;
  /** Plain-English reason, ready to show. */
  reason: string;
  /** What we read differently from what was typed. */
  corrections: { typed: string; readAs: string }[];
  /** Typed words that this company does not have. */
  missing: string[];
}
export interface SearchResult { company: Company; match: MatchInfo }
export interface SearchFilters { states?: readonly string[]; statuses?: readonly string[] }
export interface SearchResponse {
  /** browse: no query. full: every word matched. partial: closest we have. none: nothing. */
  outcome: 'browse' | 'full' | 'partial' | 'none';
  results: SearchResult[];
  /** Matches with the filters applied. */
  total: number;
  /** Matches ignoring the filters. If total is 0 and this isn't, the filters are hiding them. */
  totalUnfiltered: number;
  /** Typed words that match no company at all. */
  unknownWords: string[];
  /** True if the query was too long and only the start was used. */
  truncated: boolean;
}

const MAX_CHARS = 2000;
const MAX_WORDS = 24;
const MAX_WORD_LENGTH = 64;

interface IndexedName { field: 'name' | 'old_name'; full: string; core: string; words: string[]; legal: string[] }
interface IndexedCompany { company: Company; names: IndexedName[] }
interface ParsedQuery {
  full: string;
  core: string;
  /** Words a company must have. */
  required: QueryWord[];
  /** Typed "India" and legal words: they affect order, not which companies match. */
  optional: string[];
  hasLegal: boolean;
  respaced: boolean;
}
interface Candidate extends SearchResult { distance: number; extraWords: boolean; matched: number }

const isLegal = (word: string) => legalWords(word) !== null;

function indexName(text: string, field: IndexedName['field']): IndexedName {
  const all = tokenize(text);
  const words = all.filter((w) => !isLegal(w));
  return { field, full: all.join(' '), core: words.join(' '), words, legal: all.filter(isLegal) };
}

export function createSearch(companies: readonly Company[]) {
  const index: IndexedCompany[] = companies.map((company) => ({
    company,
    names: [
      indexName(company.name, 'name'),
      ...(company.oldName ? [indexName(company.oldName, 'old_name')] : []),
    ],
  }));
  const vocabulary = new Vocabulary(index.flatMap((c) => c.names.flatMap((n) => n.words)));

  return function search(query: string, filters: SearchFilters = {}): SearchResponse {
    const text = query.slice(0, MAX_CHARS).trim();
    if (!text) {
      const all = index.map(({ company }) =>
        candidate(company, { type: 'browse', field: null, reason: '', corrections: [], missing: [] }));
      return respond('browse', all, filters, [], false);
    }

    const cinHits = searchCin(text, index);
    if (cinHits.length) {
      const found = cinHits.map((h) => candidate(h.company, {
        type: h.type, field: 'company_number', reason: cinReason(h.type, h.distance), corrections: [], missing: [],
      }, h.distance));
      return respond('full', found, filters, [], query.length > MAX_CHARS);
    }

    const tokens = [...new Set(tokenize(text))];
    const truncated = query.length > MAX_CHARS || tokens.length > MAX_WORDS;
    const parsed = parseQuery(tokens.slice(0, MAX_WORDS).map((t) => t.slice(0, MAX_WORD_LENGTH)), vocabulary);
    const unknown = parsed.required.filter((w) => !w.matches.length).map((w) => w.text);

    let found = index.flatMap((c) => bestOf(c.names.map((n) => matchFull(c.company, n, parsed))));
    let outcome: SearchResponse['outcome'] = 'full';
    if (!found.length) {
      found = index.flatMap((c) => bestOf(c.names.map((n) => matchPartial(c.company, n, parsed))));
      const most = Math.max(0, ...found.map((f) => f.matched));
      found = found.filter((f) => f.matched === most);
      outcome = found.length ? 'partial' : 'none';
    }
    return respond(outcome, found, filters, unknown, truncated);
  };
}

function parseQuery(tokens: string[], vocabulary: Vocabulary): ParsedQuery {
  const words = vocabulary.read(tokens);
  const legal = words.filter((w) => isLegal(w.text)).flatMap((w) => legalWords(w.text)!);
  const content = words.filter((w) => !isLegal(w.text));
  // "India" is in a third of all names, so it only counts as required when typed alone.
  const main = content.filter((w) => w.text !== 'india');
  const required = main.length ? main : content;
  return {
    full: tokens.join(' '),
    core: tokens.filter((t) => !isLegal(t)).join(' '),
    required,
    optional: [...(main.length < content.length && main.length ? ['india'] : []), ...new Set(legal)],
    hasLegal: legal.length > 0,
    respaced: words.some((w) => w.respaced),
  };
}

/** Matches one name if it has every required word. */
function matchFull(company: Company, name: IndexedName, q: ParsedQuery): Candidate | null {
  if (!q.required.length) {
    // Only legal words were typed, e.g. "private limited".
    if (!q.optional.length || !q.optional.every((w) => name.legal.includes(w))) return null;
    return candidate(company, info('words', name, company));
  }
  if (name.full === q.full || (!q.hasLegal && name.core === q.core)) {
    return candidate(company, info(name.field === 'name' ? 'name_exact' : 'old_name_exact', name, company));
  }
  const isPrefix = name.full.startsWith(q.full) || name.core.startsWith(q.core);
  if (isPrefix) return candidate(company, info('prefix', name, company), 0, name.core !== q.core);

  const used = q.required.map((w) => bestWord(w, name));
  if (used.some((m) => !m)) return null;
  const matches = used as WordMatch[];
  const type: MatchType = matches.some((m) => m.kind === 'typo') ? 'typo'
    : q.respaced || matches.some((m) => m.kind === 'variant') ? 'spelling'
    : 'words';
  return fromWords(company, name, q, type, matches);
}

/** Fallback when no company has every word: the brand (first) word must still match. */
function matchPartial(company: Company, name: IndexedName, q: ParsedQuery): Candidate | null {
  const used = q.required.map((w) => (w.text.length >= 4 ? bestWord(w, name) : undefined));
  if (!used.some((m) => m?.word === name.words[0])) return null;
  return fromWords(company, name, q, 'partial', used);
}

function fromWords(
  company: Company, name: IndexedName, q: ParsedQuery, type: MatchType, used: (WordMatch | undefined)[],
): Candidate {
  const have = [...name.words, ...name.legal];
  const missing = [
    ...q.required.filter((_, i) => !used[i]).map((w) => w.text),
    ...q.optional.filter((w) => !have.includes(w)),
  ];
  const corrections = q.required.flatMap((w, i) => {
    const m = used[i];
    return m && (m.kind === 'typo' || m.kind === 'variant' || (w.respaced && m.kind === 'exact'))
      ? [{ typed: w.text, readAs: m.word }] : [];
  });
  const matched = new Set(used.flatMap((m) => (m ? [m.word] : [])));
  const extraWords = name.words.some((w) => !matched.has(w) && !q.optional.includes(w));
  const distance = used.reduce((sum, m) => sum + (m?.distance ?? 0), 0);
  return { ...candidate(company, info(type, name, company, corrections, missing), distance, extraWords), matched: matched.size };
}

const KIND_ORDER = { exact: 0, prefix: 1, variant: 2, typo: 3 };
function bestWord(word: QueryWord, name: IndexedName): WordMatch | undefined {
  return word.matches
    .filter((m) => name.words.includes(m.word))
    .sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind])[0];
}

function candidate(company: Company, match: MatchInfo, distance = 0, extraWords = false): Candidate {
  return { company, match, distance, extraWords, matched: 0 };
}

function info(
  type: MatchType, name: IndexedName, company: Company,
  corrections: MatchInfo['corrections'] = [], missing: string[] = [],
): MatchInfo {
  const what = {
    name_exact: 'Exact name', old_name_exact: 'Exact former name', prefix: 'Name starts with your search',
    words: 'Name contains your words', spelling: 'Same name, different spelling or spacing',
    typo: 'Close spelling', partial: 'Only some words match',
  }[type as string] ?? '';
  const reason = name.field === 'old_name' ? `${what} (formerly ${company.oldName})` : what;
  return { type, field: name.field, reason, corrections, missing };
}

function cinReason(type: CinMatchType, distance: number): string {
  switch (type) {
    case 'cin_exact': return 'Exact company number';
    case 'cin_corrected': return 'Company number, reading O as 0 or I as 1';
    case 'cin_tail': return 'Company number ends with your search';
    case 'cin_prefix': return 'Company number starts with your search';
    case 'cin_typo': return `Company number is ${distance} character${distance > 1 ? 's' : ''} different`;
  }
}

function compare(a: Candidate, b: Candidate): number {
  return TIER[a.match.type] - TIER[b.match.type]
    || a.match.missing.length - b.match.missing.length
    || a.distance - b.distance
    || Number(a.match.field === 'old_name') - Number(b.match.field === 'old_name')
    || Number(a.extraWords) - Number(b.extraWords)
    || Number(a.company.status !== 'Active') - Number(b.company.status !== 'Active')
    || (a.company.companyNumber < b.company.companyNumber ? -1 : 1);
}

/** A company matching on both its current and old name appears once, with the better match. */
function bestOf(found: (Candidate | null)[]): Candidate[] {
  return found.filter((c) => c !== null).sort((a, b) => b.matched - a.matched || compare(a, b)).slice(0, 1);
}

function respond(
  outcome: SearchResponse['outcome'], found: Candidate[], filters: SearchFilters,
  unknownWords: string[], truncated: boolean,
): SearchResponse {
  const allowed = (list: readonly string[] | undefined, value: string) => !list?.length || list.includes(value);
  const results = [...found].sort(compare)
    .filter(({ company }) => allowed(filters.states, company.state) && allowed(filters.statuses, company.status))
    .map(({ company, match }) => ({ company, match }));
  return { outcome, results, total: results.length, totalUnfiltered: found.length, unknownWords, truncated };
}
