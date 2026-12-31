import { memo, useEffect, useState } from 'react';
import type { MatchInfo, SearchResult } from '../search/engine';
import { othersWithName } from './data';
import { formatCapital, formatDate, highlightParts, plural, shorten } from './format';

const capitalise = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** Quotes up to three words; pasted text can have dozens. */
function quoted(words: string[]): string {
  const extra = words.length - 3;
  return words.slice(0, 3).map((w) => `“${shorten(w, 20)}”`).join(', ') + (extra > 0 ? ` and ${extra} more` : '');
}

function Marked({ text, words }: { text: string; words: MatchInfo['highlight'] }) {
  return highlightParts(text, words).map((p, i) => (p.marked ? <mark key={i}>{p.text}</mark> : p.text));
}

function Cin({ value, range }: { value: string; range: MatchInfo['cinRange'] }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  const [start, end] = range ?? [0, 0];
  const copy = () => navigator.clipboard?.writeText(value).then(() => setCopied(true), () => {});
  return (
    <>
      <span className="cin">
        {value.slice(0, start)}{end > start && <mark>{value.slice(start, end)}</mark>}{value.slice(end)}
      </span>
      <button type="button" className="copy" onClick={copy} aria-label={`Copy CIN ${value}`}>
        {copied ? 'Copied' : 'Copy'}
      </button>
    </>
  );
}

/** Why this company is here, when it isn't obvious from the name. */
function notes(match: MatchInfo): string[] {
  const out: string[] = [];
  const respelled = match.corrections.filter((c) => c.typed !== c.readAs);
  if (respelled.length) {
    out.push(`Close spelling: ${
      respelled.map((c) => `“${shorten(c.typed, 20)}” read as “${capitalise(c.readAs)}”`).join(', ')}`);
  } else if (match.type === 'spelling') out.push('Same name, spaced differently from your search');
  if (match.missing.length) out.push(`Doesn’t include ${quoted(match.missing)}`);
  if (match.type === 'cin_typo' || match.type === 'cin_corrected') out.push(match.reason);
  return out;
}

export const CompanyCard = memo(function CompanyCard({ result: { company, match } }: { result: SearchResult }) {
  const viaOldName = match.field === 'old_name';
  const others = othersWithName(company.name);
  return (
    <li className="card">
      <div className="card-head">
        <h3>{viaOldName ? company.name : <Marked text={company.name} words={match.highlight} />}</h3>
        <span className={`status status-${company.status.toLowerCase().replace(/ /g, '-')}`}>{company.status}</span>
      </div>
      {company.oldName && (
        <p className={viaOldName ? 'old-name old-name-hit' : 'old-name'}>
          {viaOldName ? 'Matched old name: ' : 'Formerly '}
          <span>{viaOldName ? <Marked text={company.oldName} words={match.highlight} /> : company.oldName}</span>
        </p>
      )}
      {notes(match).map((note) => <p key={note} className="note">{note}</p>)}
      <dl className="facts">
        <div className="fact-cin"><dt>CIN</dt><dd><Cin value={company.companyNumber} range={match.cinRange} /></dd></div>
        <div><dt>State</dt><dd>{company.state}</dd></div>
        <div><dt>Incorporated</dt><dd><time dateTime={company.incorporated}>{formatDate(company.incorporated)}</time></dd></div>
        <div><dt>Paid-up capital</dt><dd>{formatCapital(company.paidUpCapitalInr)}</dd></div>
      </dl>
      {others > 0 && (
        <p className="same-name">{plural(others, 'other company has', 'other companies have')} this exact name. Check the CIN.</p>
      )}
    </li>
  );
});
