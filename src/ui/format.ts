const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 1997-10-23 becomes 23 Oct 1997. Done by hand so time zones can't shift the day. */
export function formatDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`;
}

const trim = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 2 });

/** ₹1 crore and above in Cr, below that in Lakhs. */
export function formatCapital(rupees: number): string {
  if (rupees >= 1e7) return `₹${(rupees / 1e7).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Cr`;
  const lakhs = trim(rupees / 1e5);
  return `₹${lakhs} ${lakhs === '1' ? 'Lakh' : 'Lakhs'}`;
}

export const plural = (n: number, one: string, many: string) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;
export const companyCount = (n: number) => plural(n, 'company', 'companies');

/** Shortens pasted text so it can be quoted back in a sentence. */
export function shorten(text: string, max = 60): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  return clean.length > max ? `${clean.slice(0, max).trimEnd()}…` : clean;
}

export interface TextPart { text: string; marked: boolean }

/** Splits a name into marked and unmarked parts for the given words. */
export function highlightParts(text: string, words: { word: string; length: number }[]): TextPart[] {
  const lengths = new Map(words.map((w) => [w.word, w.length]));
  const parts: TextPart[] = [];
  let last = 0;
  for (const match of text.matchAll(/[A-Za-z0-9]+/g)) {
    const length = lengths.get(match[0].toLowerCase());
    if (!length) continue;
    if (match.index > last) parts.push({ text: text.slice(last, match.index), marked: false });
    parts.push({ text: match[0].slice(0, length), marked: true });
    last = match.index + length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), marked: false });
  return parts;
}
