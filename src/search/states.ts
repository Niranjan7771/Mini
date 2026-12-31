import { editDistance, spellingKey } from './text';

/**
 * Pulls state names out of the query, so "Manthan Logistics Telangana" can put Telangana first.
 * Accepts "tamilnadu", "New Delhi" and small slips like "Telengana".
 */
export function extractStates(
  tokens: string[], states: readonly string[], isNameWord: (word: string) => boolean,
): { states: string[]; rest: string[] } {
  const found = new Set<string>();
  const rest: string[] = [];
  const lookUp = (typed: string) => states.find((state) => {
    const target = state.toLowerCase().replace(/[^a-z]/g, '');
    return typed === target
      || (typed.length >= 6 && (spellingKey(typed) === spellingKey(target) || editDistance(typed, target, 1) <= 1));
  });
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    const next = tokens[i + 1];
    const pair = next && !isNameWord(token) && !isNameWord(next)
      ? (token === 'new' && next === 'delhi' ? lookUp(next) : lookUp(token + next)) : undefined;
    const state = pair ?? (isNameWord(token) ? undefined : lookUp(token));
    if (state) {
      found.add(state);
      if (pair) i++;
    } else rest.push(token);
  }
  return { states: [...found], rest };
}
