import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { SearchResponse } from '../search/engine';
import { CompanyCard } from './CompanyCard';
import { companies, search } from './data';
import { HiddenByFilters, NoMatch, StartState } from './EmptyStates';
import { ActiveFilters, FilterOptions, FilterSheet } from './Filters';
import { companyCount, shorten } from './format';
import { SearchBar } from './SearchBar';
import { NO_FILTERS, useSearchState, type Filters } from './useSearchState';

const PAGE_SIZE = 25;

function ResultList({ response }: { response: SearchResponse }) {
  const [shown, setShown] = useState(PAGE_SIZE);
  const left = response.total - shown;
  return (
    <>
      <ul className="results">
        {response.results.slice(0, shown).map((r) => <CompanyCard key={r.company.companyNumber} result={r} />)}
      </ul>
      {left > 0 && (
        <button type="button" className="button button-quiet more" onClick={() => setShown(shown + PAGE_SIZE)}>
          Show {Math.min(PAGE_SIZE, left)} more of {left} left
        </button>
      )}
    </>
  );
}

function Summary({ query, response, filterCount }: { query: string; response: SearchResponse; filterCount: number }) {
  const { outcome, total, totalUnfiltered, queryStates, unknownWords, truncated, results } = response;
  const inQueryState = results.some((r) => queryStates.includes(r.company.state));
  const onlyState = results[0]?.match.type === 'state';
  const states = queryStates.join(' and ');
  return (
    <div className="summary">
      <h2>
        {outcome === 'partial' ? `No exact match. ${companyCount(total)} close to` : companyCount(total)}
        {query.trim() && <>{outcome === 'partial' ? ' ' : ' for '}“{shorten(query)}”</>}
      </h2>
      {total < totalUnfiltered && outcome !== 'browse' && <p>{totalUnfiltered.toLocaleString('en-IN')} without {filterCount === 1 ? 'the filter' : 'filters'}</p>}
      {unknownWords.length > 0 && (
        <p>Not in any company name: {shorten(unknownWords.map((w) => shorten(w, 20)).join(', '), 90)}</p>
      )}
      {states && !onlyState && (
        <p>{inQueryState ? `Companies in ${states} are listed first.` : `None of these are in ${states}.`}</p>
      )}
      {truncated && <p>That’s a lot of text, so only the start was searched. For a better match, paste just the name or CIN.</p>}
    </div>
  );
}

export function App() {
  const { query, setQuery, filters, setFilters } = useSearchState();
  const [sheetOpen, setSheetOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Typing stays instant; results catch up a moment later if the device is slow.
  const searched = useDeferredValue(query);
  const response = useMemo(() => search(searched, filters), [searched, filters]);

  useEffect(() => {
    // On phones this would pop the keyboard over the page.
    if (window.matchMedia('(pointer: fine)').matches) inputRef.current?.focus();
  }, []);

  const runSearch = (text: string) => { setQuery(text); window.scrollTo(0, 0); };
  const changeFilters = (next: Filters) => { setFilters(next); window.scrollTo(0, 0); };
  const clear = () => { runSearch(''); inputRef.current?.focus(); };

  const filterCount = filters.states.length + filters.statuses.length;
  const isStart = response.outcome === 'browse' && !filterCount;

  return (
    <>
      <header className="top">
        <div className="top-inner">
          <h1>Company search <span>Sample data for FileSure</span></h1>
          <SearchBar query={query} onChange={runSearch} inputRef={inputRef} />
          <button type="button" className="filter-button" onClick={() => setSheetOpen(true)}>
            Filters{filterCount > 0 && <span className="filter-count">{filterCount}</span>}
          </button>
        </div>
      </header>

      <div className="layout">
        <aside className="sidebar" aria-label="Filters">
          <FilterOptions filters={filters} onChange={changeFilters} facets={response.facets} />
        </aside>

        <main>
          <ActiveFilters filters={filters} onChange={changeFilters} />
          <p className="visually-hidden" role="status">{isStart ? '' : `${companyCount(response.total)} found`}</p>
          {isStart ? <StartState onSearch={runSearch} />
            : response.total > 0 ? (
              <>
                <Summary query={searched} response={response} filterCount={filterCount} />
                <ResultList key={JSON.stringify([searched, filters])} response={response} />
              </>
            )
            : response.totalUnfiltered > 0 ? (
              <HiddenByFilters query={searched} filters={filters} total={response.totalUnfiltered}
                onReset={() => changeFilters(NO_FILTERS)} />
            )
            : <NoMatch query={searched} response={response} onSearch={runSearch} onClear={clear} />}
        </main>
      </div>

      <footer className="foot">These {companyCount(companies.length)} are made up. For real records, use <a href="https://www.filesure.in/search">filesure.in</a>.</footer>

      <FilterSheet open={sheetOpen} onClose={() => setSheetOpen(false)} total={response.total}
        filters={filters} onChange={changeFilters} facets={response.facets} />
    </>
  );
}
