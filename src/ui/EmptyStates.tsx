import type { SearchResponse } from '../search/engine';
import { companies } from './data';
import { companyCount, shorten } from './format';
import type { Filters } from './useSearchState';

const EXAMPLES = [
  { query: 'U16488TG1997PTC100685', label: 'A company number (CIN)' },
  { query: '181515', label: 'Just the last 6 digits of a CIN' },
  { query: 'Manthen Logistcs', label: 'A name with spelling mistakes' },
  { query: 'Harbourly Trading Pvt Ltd', label: 'An old name' },
  { query: 'Vasundhara Chemicals Kerala', label: 'A name and a state' },
];

export function StartState({ onSearch }: { onSearch: (query: string) => void }) {
  return (
    <section className="panel">
      <h2>Search {companyCount(companies.length)}</h2>
      <p>The name doesn’t have to be exact. Try one of these:</p>
      <ul className="examples">
        {EXAMPLES.map(({ query, label }) => (
          <li key={query}>
            <button type="button" onClick={() => onSearch(query)}>
              <span className="example-query">{query}</span>
              <span className="example-label">{label}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="hint">To browse without searching, pick a status or state in the filters.</p>
    </section>
  );
}

export function HiddenByFilters({ query, filters, total, onReset }: {
  query: string; filters: Filters; total: number; onReset: () => void;
}) {
  const one = filters.statuses.length + filters.states.length === 1;
  const active = [filters.statuses.join(' or '), filters.states.join(' or ')].filter(Boolean).join(', ');
  return (
    <section className="panel">
      <h2>Your {one ? 'filter is' : 'filters are'} hiding {total === 1 ? 'the only match' : `all ${total} matches`}</h2>
      <p>
        {companyCount(total)} {total === 1 ? 'matches' : 'match'}
        {query.trim() && <> “{shorten(query)}”</>}, but none with {one ? 'this filter' : 'these filters'}: {active}.
      </p>
      <button type="button" className="button" onClick={onReset}>Clear {one ? 'filter' : 'filters'} and show {companyCount(total)}</button>
    </section>
  );
}

export function NoMatch({ query, response, onSearch, onClear }: {
  query: string; response: SearchResponse; onSearch: (query: string) => void; onClear: () => void;
}) {
  const known = response.knownWords.slice(0, 5).join(' ');
  const typedNumber = /\d{4}/.test(query);
  return (
    <section className="panel">
      <h2>No company matches “{shorten(query)}”</h2>
      <p>We checked current names, old names and company numbers, and allowed for small spelling mistakes.</p>
      <h3>What to try next</h3>
      <ul className="steps">
        {query.length > 100 && <li>Paste just the company name or CIN, not the whole text.</li>}
        {typedNumber && <li>Check the number. A CIN has 21 characters, and the last 6 digits are enough to search.</li>}
        <li>Type only the first word of the name, without “Private Limited”.</li>
        <li>Try the company’s old name if it may have been renamed.</li>
        {!typedNumber && <li>Use the CIN from an invoice, letterhead or MCA filing. The last 6 digits are enough.</li>}
      </ul>
      <div className="actions">
        {known && (
          <button type="button" className="button" onClick={() => onSearch(known)}>Search only “{known}”</button>
        )}
        <button type="button" className={known ? 'button button-quiet' : 'button'} onClick={onClear}>Start a new search</button>
      </div>
    </section>
  );
}
