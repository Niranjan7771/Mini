import { useEffect, useRef } from 'react';
import type { SearchResponse } from '../search/engine';
import { STATES, STATUSES } from './data';
import { companyCount } from './format';
import { NO_FILTERS, type Filters } from './useSearchState';

interface Props { filters: Filters; onChange: (filters: Filters) => void; facets: SearchResponse['facets'] }

const toggle = (list: string[], value: string) =>
  list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

function OptionGroup({ title, options, selected, counts, onToggle }: {
  title: string; options: string[]; selected: string[]; counts: Record<string, number>; onToggle: (value: string) => void;
}) {
  return (
    <fieldset className="filter-group">
      <legend>{title}</legend>
      {options.map((option) => (
        <label key={option} className={counts[option] ? 'option' : 'option option-none'}>
          <input type="checkbox" checked={selected.includes(option)} onChange={() => onToggle(option)} />
          <span>{option}</span>
          <span className="option-count">{counts[option] ?? 0}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function FilterOptions({ filters, onChange, facets }: Props) {
  return (
    <>
      <OptionGroup title="Status" options={STATUSES} selected={filters.statuses} counts={facets.statuses}
        onToggle={(v) => onChange({ ...filters, statuses: toggle(filters.statuses, v) })} />
      <OptionGroup title="State" options={STATES} selected={filters.states} counts={facets.states}
        onToggle={(v) => onChange({ ...filters, states: toggle(filters.states, v) })} />
    </>
  );
}

/** Phone version: the same options in a sheet. */
export function FilterSheet({ open, onClose, total, ...props }: Props & { open: boolean; onClose: () => void; total: number }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) ref.current?.showModal();
    else ref.current?.close();
  }, [open]);

  return (
    <dialog ref={ref} className="sheet" aria-labelledby="sheet-title" onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="sheet-body">
        <header className="sheet-head">
          <h2 id="sheet-title">Filters</h2>
          <button type="button" className="link" onClick={() => props.onChange(NO_FILTERS)}>Clear all</button>
        </header>
        <div className="sheet-options"><FilterOptions {...props} /></div>
        <footer className="sheet-foot">
          <button type="button" className="button" onClick={onClose}>Show {companyCount(total)}</button>
        </footer>
      </div>
    </dialog>
  );
}

export function ActiveFilters({ filters, onChange }: Omit<Props, 'facets'>) {
  const chips = [
    ...filters.statuses.map((v) => ({ v, remove: () => onChange({ ...filters, statuses: toggle(filters.statuses, v) }) })),
    ...filters.states.map((v) => ({ v, remove: () => onChange({ ...filters, states: toggle(filters.states, v) }) })),
  ];
  if (!chips.length) return null;
  return (
    <div className="chips">
      {chips.map(({ v, remove }) => (
        <button key={v} type="button" className="chip" onClick={remove} aria-label={`Remove filter ${v}`}>
          {v}<span aria-hidden="true">×</span>
        </button>
      ))}
      <button type="button" className="link" onClick={() => onChange(NO_FILTERS)}>{chips.length === 1 ? 'Clear filter' : 'Clear filters'}</button>
    </div>
  );
}
