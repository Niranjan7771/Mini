import type { ClipboardEvent, RefObject } from 'react';

interface Props { query: string; onChange: (query: string) => void; inputRef: RefObject<HTMLInputElement | null> }

export function SearchBar({ query, onChange, inputRef }: Props) {
  // Browsers glue pasted lines together ("ManthanLogistics"), so turn line breaks into spaces first.
  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text');
    if (!/[\r\n\t]/.test(text)) return;
    e.preventDefault();
    const { selectionStart, selectionEnd } = e.currentTarget;
    onChange(query.slice(0, selectionStart ?? 0) + text.replace(/\s+/g, ' ').trim() + query.slice(selectionEnd ?? query.length));
  };

  return (
    <form className="search" role="search" onSubmit={(e) => { e.preventDefault(); inputRef.current?.blur(); }}>
      <svg className="search-icon" viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="8.5" cy="8.5" r="5.5" /><path d="m13 13 4.5 4.5" />
      </svg>
      <input
        ref={inputRef}
        type="text"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        aria-label="Search by company name, old name or CIN"
        placeholder="Name, old name or CIN"
        value={query}
        onChange={(e) => onChange(e.target.value)}
        onPaste={onPaste}
      />
      {query && (
        <button type="button" className="search-clear" aria-label="Clear search"
          onClick={() => { onChange(''); inputRef.current?.focus(); }}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8" /></svg>
        </button>
      )}
      <button type="submit" className="button search-submit">Search</button>
    </form>
  );
}
