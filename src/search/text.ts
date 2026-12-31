/** Words that only say what kind of company it is. They never pull in results on their own. */
const LEGAL_ALIASES: Record<string, string[]> = {
  private: ['private'], pvt: ['private'], pv: ['private'],
  limited: ['limited'], ltd: ['limited'], lt: ['limited'], lmt: ['limited'],
  pvtltd: ['private', 'limited'],
};
const STOP_WORDS = new Set(['and', 'the', 'of', 'co', 'company']);

/** Lowercase words with punctuation removed and Pvt/Ltd expanded. */
export function tokenize(text: string): string[] {
  const words = text
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\bm\/s\b/g, ' ')
    .replace(/['’]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOP_WORDS.has(w));
  return words.flatMap((w, i) => {
    // "(P) Ltd" and "P. Ltd"
    if (w === 'p' && /^(ltd|limited)$/.test(words[i + 1] ?? '')) return ['private'];
    return legalWords(w) ?? [w];
  });
}

/** The legal word(s) a token stands for, or null if it is part of the actual name. */
export function legalWords(word: string): string[] | null {
  if (Object.hasOwn(LEGAL_ALIASES, word)) return LEGAL_ALIASES[word]!;
  for (const full of ['private', 'limited']) {
    if (word.length >= 3 && full.startsWith(word)) return [full];
    if (word.length >= 6 && editDistance(word, full, 2) <= 2) return [full];
  }
  return null;
}

/**
 * Key that is equal for common spellings of the same Indian word:
 * Vasundhara/Vasundhra, Aarohan/Arohan, Parvathiya/Parvatiya, Westbrooke/Vestbrooke.
 */
export function spellingKey(word: string): string {
  return word
    .replace(/ph/g, 'f')
    .replace(/ksh|x/g, 'ks')
    .replace(/c(?!h)/g, 'k').replace(/ch/g, 'c')
    .replace(/([sbdtgkj])h/g, '$1')
    .replace(/w/g, 'v')
    .replace(/ee|y/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/(?!^)a/g, '')
    .replace(/(.)\1+/g, '$1');
}

/** Edits between a and b, counting a swapped pair as one. Returns max + 1 once it exceeds max. */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let beforePrev: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      let d = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d = Math.min(d, beforePrev[j - 2]! + 1);
      }
      row.push(d);
      if (d < best) best = d;
    }
    if (best > max) return max + 1;
    beforePrev = prev;
    prev = row;
  }
  return prev[b.length]!;
}
