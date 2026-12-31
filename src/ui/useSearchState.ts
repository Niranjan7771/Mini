import { useEffect, useState } from 'react';
import { STATES, STATUSES } from './data';

export interface Filters { states: string[]; statuses: string[] }
export const NO_FILTERS: Filters = { states: [], statuses: [] };

/** The engine reads 2,000 characters; anything far beyond that is not worth keeping. */
const MAX_INPUT = 5000;
/** Long pasted text stays out of the address bar. */
const MAX_URL_QUERY = 200;

function readUrl(): { query: string; filters: Filters } {
  const params = new URLSearchParams(window.location.search);
  return {
    query: (params.get('q') ?? '').slice(0, MAX_INPUT),
    filters: {
      states: STATES.filter((s) => params.getAll('state').includes(s)),
      statuses: STATUSES.filter((s) => params.getAll('status').includes(s)),
    },
  };
}

/** Query and filters, kept in the URL so a search can be shared or reloaded. */
export function useSearchState() {
  const [initial] = useState(readUrl);
  const [query, setRawQuery] = useState(initial.query);
  const [filters, setFilters] = useState(initial.filters);

  useEffect(() => {
    // Browsers limit how often the URL may change, so wait for a pause in typing.
    const timer = setTimeout(() => {
      const params = new URLSearchParams();
      const q = query.trim();
      if (q && q.length <= MAX_URL_QUERY) params.set('q', q);
      filters.states.forEach((s) => params.append('state', s));
      filters.statuses.forEach((s) => params.append('status', s));
      const search = params.toString();
      window.history.replaceState(null, '', search ? `?${search}` : window.location.pathname);
    }, 300);
    return () => clearTimeout(timer);
  }, [query, filters]);

  const setQuery = (text: string) => setRawQuery(text.slice(0, MAX_INPUT));
  return { query, setQuery, filters, setFilters };
}
