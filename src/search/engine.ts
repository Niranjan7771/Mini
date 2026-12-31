import type { Company } from '../data/companies';
import { searchCin, type CinMatchType } from './cin';
import { extractStates } from './states';
import { legalWords, tokenize } from './text';
import { Vocabulary, type QueryWord, type WordMatch } from './vocabulary';

export type MatchType =
  | CinMatchType
  | 'name_exact' | 'old_name_exact' | 'prefix' | 'words' | 'spelling' | 'typo' | 'partial' | 'state' | 'browse';

/** Lower always ranks first. A result can never outrank one from a lower tier. */
const TIER: Record<MatchType, number> = {
  cin_exact: 0, cin_corrected: 1, cin_tail: 1,
  name_exact: 2, old_name_exact: 3,
  prefix: 4, cin_prefix: 4,
  words: 5, state: 5, spelling: 6,
  typo: 7, cin_typo: 7,
  partial: 8, browse: 9,
};

export interface MatchInfo {
  type: MatchType;
  /** The field that matched. Null when browsing with no query. */
  field: 'company_number' | 'name' | 'old_name' | 'state' | null;
  /** Plain-English reason, ready to show. */
  reason: string;
  /** What we read differently from what was typed. */
  corrections: { typed: string; readAs: string }[];
  /** Typed words that this company does not have. */
  missing: string[];
  /** Words to highlight in the matched name, and how many of their letters. */
  highlight: { word: string; length: number }[];
  /** Characters to highlight in the company number. */
  cinRange: [number, number] | null;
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
  /** Matches per option, with the other filter applied. */
  facets: { states: Record<string, number>; statuses: Record<string, number> };
  /** Typed words that match no company at all. */
  unknownWords: string[];
  /** Typed words that do appear in some company name. */
  knownWords: string[];
  /** States named in the query. They rank first; they don't remove other results. */
  queryStates: string[];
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
type Context = Pick<SearchResponse, 'unknownWords' | 'knownWords' | 'queryStates' | 'truncated'>;

const NO_MATCH_DETAIL = { corrections: [], missing: [], highlight: [], cinRange: null };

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
  const allStates = [...new Set(companies.map((c) => c.state))];

  return function search(query: string, filters: SearchFilters = {}): SearchResponse {
    const context: Context = {
      unknownWords: [], knownWords: [], queryStates: [], truncated: query.length > MAX_CHARS,
    };
    const text = query.slice(0, MAX_CHARS).trim();
    if (!text) {
      const all = index.map(({ company }) =>
        candidate(company, { ...NO_MATCH_DETAIL, type: 'browse', field: null, reason: '' }));
      return respond('browse', all, filters, context);
    }

    const cinHits = searchCin(text, index);
    if (cinHits.length) {
      const found = cinHits.map((h) => candidate(h.company, {
        ...NO_MATCH_DETAIL, type: h.type, field: 'company_number', reason: cinReason(h.type, h.distance), cinRange: h.range,
      }, h.distance));
      return respond('full', found, filters, context);
    }

    const tokens = [...new Set(tokenize(text))];
    if (tokens.length > MAX_WORDS) context.truncated = true;
    const { states, rest } = extractStates(
      tokens.slice(0, MAX_WORDS).map((t) => t.slice(0, MAX_WORD_LENGTH)), allStates, (w) => vocabulary.has(w));
    context.queryStates = states;
    const parsed = parseQuery(rest, vocabulary);
    context.unknownWords = parsed.required.filter((w) => !w.matches.length).map((w) => w.text);
    context.knownWords = parsed.required.filter((w) => w.matches.length).map((w) => w.text);

    if (states.length && !parsed.required.length) {
      // Only a state was typed, perhaps with "Pvt Ltd".
      const inState = index
        .filter((c) => states.includes(c.company.state) && parsed.optional.every((w) => c.names[0]!.legal.includes(w)))
        .map(({ company }) => candidate(company, {
          ...NO_MATCH_DETAIL, type: 'state', field: 'state', reason: `Registered in ${company.state}`,
        }));
      return respond('full', inState, filters, context);
    }

    let found = index.flatMap((c) => bestOf(c.names.map((n) => matchFull(c.company, n, parsed))));
    let outcome: SearchResponse['outcome'] = 'full';
    if (!found.length) {
      found = index.flatMap((c) => bestOf(c.names.map((n) => matchPartial(c.company, n, parsed))));
      const most = Math.max(0, ...found.map((f) => f.matched));
      found = found.filter((f) => f.matched === most);
      outcome = found.length ? 'partial' : 'none';
    }
    return respond(outcome, found, filters, context);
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
    return candidate(company, info('words', name, company, q));
  }
  if (name.full === q.full || (!q.hasLegal && name.core === q.core)) {
    return candidate(company, info(name.field === 'name' ? 'name_exact' : 'old_name_exact', name, company, q));
  }
  const isPrefix = name.full.startsWith(q.full) || name.core.startsWith(q.core);
  if (isPrefix) return candidate(company, info('prefix', name, company, q), 0, name.core !== q.core);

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
  return { ...candidate(company, info(type, name, company, q, corrections, missing), distance, extraWords), matched: matched.size };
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
  type: MatchType, name: IndexedName, company: Company, q: ParsedQuery,
  corrections: MatchInfo['corrections'] = [], missing: string[] = [],
): MatchInfo {
  const what = {
    name_exact: 'Exact name', old_name_exact: 'Exact former name', prefix: 'Name starts with your search',
    words: 'Name contains your words', spelling: 'Same name, different spelling or spacing',
    typo: 'Close spelling', partial: 'Only some words match',
  }[type as string] ?? '';
  const reason = name.field === 'old_name' ? `${what} (formerly ${company.oldName})` : what;
  const highlight = q.required.flatMap((w) => {
    const m = bestWord(w, name);
    return m ? [{ word: m.word, length: m.kind === 'prefix' ? w.text.length : m.word.length }] : [];
  });
  if (q.optional.includes('india') && name.words.includes('india')) highlight.push({ word: 'india', length: 5 });
  return { type, field: name.field, reason, corrections, missing, highlight, cinRange: null };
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
  outcome: SearchResponse['outcome'], found: Candidate[], filters: SearchFilters, context: Context,
): SearchResponse {
  const allowed = (list: readonly string[] | undefined, value: string) => !list?.length || list.includes(value);
  const outOfState = (c: Candidate) => Number(!context.queryStates.includes(c.company.state));
  const facets: SearchResponse['facets'] = { states: {}, statuses: {} };
  for (const { company: { state, status } } of found) {
    if (allowed(filters.statuses, status)) facets.states[state] = (facets.states[state] ?? 0) + 1;
    if (allowed(filters.states, state)) facets.statuses[status] = (facets.statuses[status] ?? 0) + 1;
  }
  const results = [...found].sort((a, b) => outOfState(a) - outOfState(b) || compare(a, b))
    .filter(({ company }) => allowed(filters.states, company.state) && allowed(filters.statuses, company.status))
    .map(({ company, match }) => ({ company, match }));
  return { outcome, results, total: results.length, totalUnfiltered: found.length, facets, ...context };
}
