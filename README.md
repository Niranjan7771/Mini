# Company search

Finds the right company in a list of 600 made-up ones by name, old name or company number (CIN), even with a spelling mistake.

```
npm install
npm run dev      # local site
npm test         # search and formatting tests
npm run build    # production build in dist/
```

## How it works

Everything runs in the browser. `companies.csv` is bundled with the site, so there is no backend.

- `src/search/` is the search. `engine.ts` ranks results in fixed tiers: exact CIN, exact name, old name, prefix, other word matches, spelling variant, typo, partial. A lower tier never outranks a higher one. Ties go to Active companies, then CIN order.
- A state in the query ("Manthan Logistics Telangana") lists that state first without hiding the rest.
- "Pvt", "Ltd" and similar words never bring in companies on their own if there is another word.
- `src/ui/` is the page. The query and filters are kept in the URL, so a search can be shared.
