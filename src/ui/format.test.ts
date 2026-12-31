import { expect, it } from 'vitest';
import { formatCapital, formatDate, highlightParts, shorten } from './format';

it('formats dates', () => {
  expect(formatDate('1997-10-23')).toBe('23 Oct 1997');
  expect(formatDate('1985-01-05')).toBe('5 Jan 1985');
});
it('formats capital in Lakhs or Cr', () => {
  expect(formatCapital(200000)).toBe('₹2 Lakhs');
  expect(formatCapital(100000)).toBe('₹1 Lakh');
  expect(formatCapital(9900000)).toBe('₹99 Lakhs');
  expect(formatCapital(10000000)).toBe('₹1.00 Cr');
  expect(formatCapital(42900000)).toBe('₹4.29 Cr');
});
it('marks whole and half-typed words', () => {
  expect(highlightParts('Manthan Logistics (India) Limited', [
    { word: 'logistics', length: 3 }, { word: 'india', length: 5 },
  ])).toEqual([
    { text: 'Manthan ', marked: false }, { text: 'Log', marked: true }, { text: 'istics (', marked: false },
    { text: 'India', marked: true }, { text: ') Limited', marked: false },
  ]);
});
it('shortens long text', () => {
  expect(shorten('a\n b')).toBe('a b');
  expect(shorten('x'.repeat(500))).toHaveLength(61);
});
