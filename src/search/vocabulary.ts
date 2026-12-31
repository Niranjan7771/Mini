import { editDistance, legalWords, spellingKey } from './text';

export type WordMatchKind = 'exact' | 'prefix' | 'variant' | 'typo';
export interface WordMatch { word: string; kind: WordMatchKind; distance: number }

/** One word of the query after spaces have been repaired. */
export interface QueryWord { text: string; matches: WordMatch[]; respaced: boolean }

const MIN_SPLIT_PIECE = 4;
const MAX_SPLIT_PIECE = 14;

const allowedTypos = (length: number) => (length < 4 ? 0 : length < 8 ? 1 : 2);

/** The distinct words used in company names. Typos are matched against these, not whole names. */
export class Vocabulary {
  private readonly words: { word: string; key: string }[];

  constructor(words: Iterable<string>) {
    this.words = [...new Set(words)].map((word) => ({ word, key: spellingKey(word) }));
  }

  has(word: string): boolean {
    return this.words.some((w) => w.word === word);
  }

  /** Every name word this token could mean. Typos count only if nothing closer fits. */
  match(token: string): WordMatch[] {
    const key = spellingKey(token);
    const found: WordMatch[] = [];
    for (const { word, key: wordKey } of this.words) {
      if (word === token) found.push({ word, kind: 'exact', distance: 0 });
      else if (word.startsWith(token)) found.push({ word, kind: 'prefix', distance: 0 });
      else if (key.length >= 3 && (wordKey === key || (key.length >= 4 && wordKey.startsWith(key)))) {
        found.push({ word, kind: 'variant', distance: 0 });
      }
    }
    if (found.length || /\d/.test(token)) return found;

    let best = allowedTypos(token.length);
    for (const { word } of this.words) {
      let distance = editDistance(token, word, best);
      // A half-typed word can have a typo too: "harbor" for "harbourly".
      if (token.length >= 5 && word.length > token.length) {
        for (const end of [token.length, token.length + 1]) {
          if (editDistance(token, word.slice(0, end), 1) === 1) distance = Math.min(distance, 1);
        }
      }
      if (distance > best || distance === 0) continue;
      if (distance < best) { best = distance; found.length = 0; }
      found.push({ word, kind: 'typo', distance });
    }
    return found;
  }

  /** Matches each token, repairing "blue peak" and "manthanlogistics" along the way. */
  read(tokens: string[]): QueryWord[] {
    const out: QueryWord[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i]!;
      const next = tokens[i + 1];
      if (next && !legalWords(token) && !legalWords(next)) {
        const joined = this.matchJoined(token, next);
        if (joined) {
          out.push({ text: token + next, matches: joined, respaced: true });
          i++;
          continue;
        }
      }
      const matches = this.match(token);
      const pieces = matches.length || legalWords(token) ? null : this.split(token);
      if (pieces) out.push(...pieces);
      else out.push({ text: token, matches, respaced: false });
    }
    return out;
  }

  private matchJoined(a: string, b: string): WordMatch[] | null {
    const joined = a + b;
    if (joined.length < 6 || joined.length > MAX_SPLIT_PIECE) return null;
    const matches = this.match(joined);
    const isWhole = (m: WordMatch) => m.kind === 'exact' || m.kind === 'variant';
    if (matches.some(isWhole)) return matches;
    const standsAlone = this.match(a).some(isWhole) || this.match(b).some(isWhole);
    return matches.length && !standsAlone ? matches : null;
  }

  /** Cheapest way to cut a run-together token into known words. Anything left at the end is unknown. */
  private split(token: string): QueryWord[] | null {
    type Plan = { cost: number; words: QueryWord[]; known: boolean };
    const plans: (Plan | undefined)[] = [{ cost: 0, words: [], known: false }];
    const consider = (end: number, from: Plan, cost: number, words: QueryWord[], known: boolean) => {
      const total = from.cost + cost;
      if (!plans[end] || total < plans[end]!.cost) {
        plans[end] = { cost: total, words: [...from.words, ...words], known: from.known || known };
      }
    };
    for (let start = 0; start < token.length; start++) {
      const plan = plans[start];
      if (!plan) continue;
      for (let end = start + 2; end <= token.length; end++) {
        const piece = token.slice(start, end);
        const isLast = end === token.length;
        if (isLast) consider(end, plan, 5 + piece.length, [{ text: piece, matches: [], respaced: true }], false);
        if (piece.length > MAX_SPLIT_PIECE) continue;
        if (/^(pvt|ltd|private|limited|pvtltd)$/.test(piece)) {
          consider(end, plan, 0, legalWords(piece)!.map((text) => ({ text, matches: [], respaced: true })), false);
        }
        if (piece.length < MIN_SPLIT_PIECE) continue;
        // Pieces must be whole words, except the last one, which may be half-typed.
        const matches = this.match(piece).filter((m) => {
          if (m.kind === 'typo') return piece.length >= 6 && m.distance === 1 && m.word.length - piece.length <= 1;
          return m.kind === 'exact' || spellingKey(piece) === spellingKey(m.word) || (isLast && plan.known);
        });
        if (matches.length) {
          const cost = Math.min(...matches.map((m) => ({ exact: 0, prefix: 1, variant: 1, typo: 3 })[m.kind]));
          consider(end, plan, cost, [{ text: piece, matches, respaced: true }], true);
        }
      }
    }
    const result = plans[token.length];
    return result?.known ? result.words : null;
  }
}
