import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseCompanies, type Company } from '../data/companies';
import { createSearch } from './engine';
import { spellingKey } from './text';

const companies = parseCompanies(readFileSync(new URL('../../companies.csv', import.meta.url), 'utf8'));
const search = createSearch(companies);

const cins = (q: string) => search(q).results.map((r) => r.company.companyNumber);
const names = (q: string) => search(q).results.map((r) => r.company.name);
const types = (q: string) => search(q).results.map((r) => r.match.type);
const count = (test: (c: Company) => boolean) => companies.filter(test).length;
/** Companies whose current or old name has the word. */
const withWord = (w: string) => count((c) => `${c.name} ${c.oldName ?? ''}`.split(/\W+/).includes(w));

const MANTHAN = 'U16488TG1997PTC100685';

describe('data', () => {
  it('loads all 600 rows', () => {
    expect(companies).toHaveLength(600);
    expect(count((c) => c.oldName !== null)).toBe(90);
  });
  it('rejects a malformed file', () => {
    expect(() => parseCompanies('a,b\n1,2')).toThrow(/header/);
  });
  it('gives every real name word its own spelling key', () => {
    const words = [...new Set(companies.flatMap((c) => c.name.toLowerCase().match(/[a-z]+/g) ?? []))];
    expect(new Set(words.map(spellingKey)).size).toBe(words.length);
  });
});

describe('company number', () => {
  it('finds every company by its full number and by its last 6 digits', () => {
    for (const { companyNumber } of companies) {
      expect(cins(companyNumber)).toEqual([companyNumber]);
      expect(cins(companyNumber.slice(-6))).toEqual([companyNumber]);
    }
  });
  it.each([
    ['lowercase', 'u16488tg1997ptc100685', 'cin_exact'],
    ['spaces and dashes', 'U16488 TG-1997 PTC 100685', 'cin_exact'],
    ['a label', 'CIN: U16488TG1997PTC100685', 'cin_exact'],
    ['O for 0', 'U16488TG1997PTC1OO685', 'cin_corrected'],
    ['I for 1', 'UI6488TGI997PTCI00685', 'cin_corrected'],
    ['last 6 with O and I', 'IOO685', 'cin_tail'],
    ['last 6 with a lowercase l', 'l00685', 'cin_tail'],
    ['a missing first letter', '16488TG1997PTC100685', 'cin_tail'],
    ['only the start', 'U16488TG', 'cin_prefix'],
    ['one wrong digit', 'U16488TG1997PTC100585', 'cin_typo'],
    ['two swapped digits', 'U16488TG1997PTC100658', 'cin_typo'],
  ])('handles %s', (_, query, type) => {
    const { results } = search(query);
    expect(results.map((r) => [r.company.companyNumber, r.match.type])).toEqual([[MANTHAN, type]]);
  });
  it('finds a number inside pasted text', () => {
    expect(cins(`Invoice from Vasundhra Foods, CIN ${MANTHAN}, dated today`)).toEqual([MANTHAN]);
  });
  it('returns nothing for a number that is not close to any company', () => {
    expect(search('U99999ZZ1900PTC999999')).toMatchObject({ outcome: 'none', total: 0 });
    expect(search('999999').total).toBe(0);
  });
});

describe('ranking', () => {
  it('goes exact name, then old name, then prefix', () => {
    const order = types('Harbourly Electricals');
    expect(new Set(order)).toEqual(new Set(['name_exact', 'old_name_exact', 'prefix']));
    const rank = ['name_exact', 'old_name_exact', 'prefix'];
    expect(order.map((t) => rank.indexOf(t))).toEqual(order.map((t) => rank.indexOf(t)).sort());
  });
  it('finds every company by its exact current name in the exact tier', () => {
    for (const c of companies) {
      const hit = search(c.name).results.find((r) => r.company === c);
      expect(hit?.match.type).toBe('name_exact');
    }
  });
  it('finds every renamed company by its old name', () => {
    for (const c of companies.filter((x) => x.oldName)) {
      const hit = search(c.oldName!).results.find((r) => r.company === c);
      expect(hit?.match).toMatchObject({ type: 'old_name_exact', field: 'old_name' });
    }
  });
  it('breaks ties Active first, then by company number', () => {
    expect(cins('Manthan Logistics Private Limited').slice(0, 5)).toEqual([
      'U10578RJ2006PTC147813', // Active
      'U16488TG1997PTC100685', // Active
      'U41667KA1994PTC104110', // Active
      'U98736TG2000PTC157129', // Active
      'U36240MH2012PTC125756', // Amalgamated
    ]);
  });
  it('uses Ltd vs Pvt Ltd to pick the right one of two lookalikes', () => {
    expect(names('Manthan Logistics Ltd')[0]).toBe('Manthan Logistics Limited');
    expect(names('Indrayani Textiles India Pvt Ltd')[0]).toBe('Indrayani Textiles (India) Private Limited');
    expect(names('Indrayani Textiles India Ltd')[0]).toBe('Indrayani Textiles (India) Limited');
  });
  it('puts literal spelling above an Indian spelling variant, both ways round', () => {
    // The real list has no pair like this, so add a Vasundhara next to a real Vasundhra.
    const real = companies.find((c) => c.name === 'Vasundhra Chemicals Private Limited' && c.status === 'Active')!;
    const variant = { ...real, companyNumber: 'U00000AA2000PTC000001', name: 'Vasundhara Chemicals Private Limited' };
    const both = createSearch([{ ...real, status: 'Strike Off' }, variant]);
    expect(both('Vasundhra Chemicals').results.map((r) => [r.company.name, r.match.type])).toEqual([
      [real.name, 'name_exact'], [variant.name, 'spelling']]);
    expect(both('Vasundhara Chemicals').results.map((r) => [r.company.name, r.match.type])).toEqual([
      [variant.name, 'name_exact'], [real.name, 'spelling']]);
  });
});

describe('spelling', () => {
  it.each([
    ['Vasundhara Chemicals', 'Vasundhra Chemicals', 'spelling'],
    ['Arohan', 'Aarohan', 'spelling'],
    ['Parvathiya Trading', 'Parvatiya Trading', 'spelling'],
    ['Nilgirika', 'Nilgirica', 'spelling'],
    ['Zefirus', 'Zephyrus', 'spelling'],
    ['Manthn Logistics', 'Manthan Logistics', 'spelling'],
    ['Manthen Logistics', 'Manthan Logistics', 'typo'],
    ['Mnathan Logisitcs', 'Manthan Logistics', 'spelling|typo'],
    ['Quilon Steels', 'Quillon Steels', 'spelling|typo'],
    ['Harborly', 'Harbourly', 'typo'],
    ['Falconri Softwear', 'Falconry Software', 'typo'],
  ])('%s finds %s', (query, start, type) => {
    const [first] = search(query).results;
    expect(first?.company.name.startsWith(start)).toBe(true);
    expect(first?.match.type).toMatch(new RegExp(`^(${type})$`));
  });
  it('says what it corrected', () => {
    expect(search('Manthn Logistics').results[0]!.match.corrections).toEqual([{ typed: 'manthn', readAs: 'manthan' }]);
  });
  it('still finds the company after any one letter is dropped from its first word', () => {
    for (const brand of new Set(companies.map((c) => c.name.split(' ')[0]!))) {
      for (let i = 0; i < brand.length; i++) {
        const typo = brand.slice(0, i) + brand.slice(i + 1);
        expect(names(typo).some((n) => n.startsWith(brand)), typo).toBe(true);
      }
    }
  });
});

describe('spacing and punctuation', () => {
  it.each([
    ['manthanlogistics', 'Manthan Logistics'],
    ['manthanlogisticspvtltd', 'Manthan Logistics'],
    ['vasundharachemicals', 'Vasundhra Chemicals'],
    ['blue peak infra', 'Bluepeak Infra'],
    ['lotus field health care', 'Lotusfield Healthcare'],
    ['  MANTHAN   Logistics,  Pvt. Ltd. ', 'Manthan Logistics Private Limited'],
    ['M/s Manthan Logistics (P) Ltd', 'Manthan Logistics Private Limited'],
  ])('%s finds %s', (query, start) => {
    const { outcome, results } = search(query);
    expect(outcome).toBe('full');
    expect(results[0]!.company.name.startsWith(start)).toBe(true);
  });
  it('does not split a normal word into a false match', () => {
    const { results, unknownWords } = search('harborly electronics');
    expect(unknownWords).toEqual(['electronics']);
    expect(results.every((r) => /Harbourly/.test(`${r.company.name} ${r.company.oldName}`))).toBe(true);
  });
  it('vasundharatech finds the Vasundhra companies and reports "tech" as unknown', () => {
    const r = search('vasundharatech');
    expect(r).toMatchObject({ outcome: 'partial', unknownWords: ['tech'], totalUnfiltered: withWord('Vasundhra') });
    expect(r.results[0]!.match).toMatchObject({ type: 'partial', missing: ['tech'] });
  });
});

describe('Pvt and Ltd', () => {
  it.each(['pvt', 'ltd', 'Pvt Ltd', 'private limited', 'limted'])('"%s" adds no companies to "Manthan"', (legal) => {
    expect(new Set(cins(`Manthan ${legal}`))).toEqual(new Set(cins('Manthan')));
    expect(search(`Manthan ${legal}`).total).toBe(withWord('Manthan'));
  });
  it('finds nothing when the real word is unknown', () => {
    for (const q of ['Infosys Pvt Ltd', 'Reliance Limited', 'xyzqw ltd']) {
      expect(search(q)).toMatchObject({ outcome: 'none', total: 0 });
    }
  });
  it('matches by company type when nothing else is typed', () => {
    expect(search('Pvt Ltd').total).toBe(count((c) => /Private|Pvt/.test(`${c.name} ${c.oldName ?? ''}`)));
  });
  it('never drops results while the legal suffix is being typed', () => {
    const suffix = 'Private Limited';
    for (let i = 1; i <= suffix.length; i++) {
      const r = search(`Manthan Logistics ${suffix.slice(0, i)}`);
      expect(r.outcome).toBe('full');
      expect(r.results[0]!.company.name).toBe('Manthan Logistics Private Limited');
    }
  });
});

describe('state names in the query', () => {
  it.each(['Manthan Logistics Telangana', 'telangana manthan logistics', 'Manthan Logistics Pvt Ltd, Telengana'])(
    '%s puts Telangana first and keeps the rest', (q) => {
      const r = search(q);
      expect(r).toMatchObject({ outcome: 'full', unknownWords: [], queryStates: ['Telangana'], total: 7 });
      expect(r.results.map((x) => x.company.state === 'Telangana')).toEqual([true, true, false, false, false, false, false]);
      expect(r.results[0]!.match.type).toBe('name_exact');
    });
  it.each([['Tamil Nadu', 52], ['tamilnadu', 52], ['New Delhi', 70], ['Gujrat', 67], ['west bengal', 57]])(
    '"%s" alone lists that state', (q, total) => {
      expect(search(q)).toMatchObject({ outcome: 'full', total });
    });
  it('recognises every state in the list and no company name word', () => {
    for (const state of new Set(companies.map((c) => c.state))) expect(search(state).queryStates).toEqual([state]);
    for (const c of companies) expect(search(c.name).queryStates).toEqual([]);
  });
  it('does not rescue an unknown company', () => {
    expect(search('Infosys Karnataka')).toMatchObject({ outcome: 'none', unknownWords: ['infosys'] });
  });
});

describe('details for the UI', () => {
  it('marks what to highlight', () => {
    expect(search('Manthan Log').results[0]!.match.highlight).toEqual([
      { word: 'manthan', length: 7 }, { word: 'logistics', length: 3 }]);
    expect(search('100685').results[0]!.match.cinRange).toEqual([15, 21]);
  });
  it('counts each filter option with the other filter applied', () => {
    const r = search('', { states: ['Delhi'] });
    expect(r.facets.states).toMatchObject({ Delhi: 70, Kerala: 52 });
    expect(Object.values(r.facets.statuses).reduce((a, b) => a + b)).toBe(70);
  });
  it('separates known from unknown words', () => {
    expect(search('Tata Steel')).toMatchObject({ outcome: 'none', knownWords: ['steel'], unknownWords: ['tata'] });
  });
});

describe('no match', () => {
  it.each(['Infosys', 'Tata Steel', 'Wipro Software', 'Google India', 'Adani', 'Mahindra', 'Bajaj Finance',
    'Hindustan Unilever', 'Larsen and Toubro', 'Sunrise Enterprises', 'Kalyani Industries', '!!!', 'मंथन'])('%s finds nothing', (q) => {
    expect(search(q)).toMatchObject({ outcome: 'none', total: 0, totalUnfiltered: 0 });
  });
});

describe('filters', () => {
  it('counts matches with and without filters', () => {
    const r = search('Manthan Logistics Private Limited', { states: ['Telangana'], statuses: ['Active'] });
    expect(r.results.every((x) => x.company.state === 'Telangana' && x.company.status === 'Active')).toBe(true);
    expect(r.total).toBe(r.results.length);
    expect(r.totalUnfiltered).toBe(search('Manthan Logistics Private Limited').total);
    expect(r.total).toBeLessThan(r.totalUnfiltered);
  });
  it('shows when filters are hiding the only match', () => {
    expect(search(MANTHAN, { states: ['Kerala'] })).toMatchObject({ outcome: 'full', total: 0, totalUnfiltered: 1 });
  });
  it('lists everything, Active first, with no query', () => {
    const r = search('  ', { states: ['Delhi'] });
    expect(r).toMatchObject({ outcome: 'browse', total: 70, totalUnfiltered: 600 });
    expect(r.results[0]!.company.status).toBe('Active');
  });
});

describe('long queries', () => {
  const filler = 'please find the attached invoice regarding payment due '.repeat(12);
  it('finds a name in 500+ characters of text', () => {
    const q = `Manthan Logistics Private Limited ${filler}`;
    expect(q.length).toBeGreaterThan(500);
    expect(names(q).every((n) => n.startsWith('Manthan Logistics'))).toBe(true);
  });
  it('finds a number at the end of 500+ characters', () => {
    expect(cins(`${filler} ${MANTHAN}`)).toEqual([MANTHAN]);
  });
  it('stays fast on hostile input', () => {
    const random = Array.from({ length: 400 }, (_, i) => `vasundharx${i.toString(36)}manthn`).join(' ');
    for (const q of [random, 'a'.repeat(5000), 'manthan'.repeat(700), '1'.repeat(5000)]) {
      const start = performance.now();
      search(q);
      expect(performance.now() - start).toBeLessThan(250);
    }
  });
});
