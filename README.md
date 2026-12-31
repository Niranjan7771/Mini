# Company search

**Live site: https://mini-self-eta.vercel.app**

People rarely type a company's name the way it's registered. This page searches a list of 600 made-up companies by name, old name or company number (CIN) and finds the right one anyway, spelling mistakes included.

## Run it

Needs Node 22 or newer.

```
npm install
npm run dev      # local site
npm test         # all tests
npm run build    # production build in dist/
```

There is no backend and there are no environment variables. On Vercel, the default Vite settings work.

## How results are ranked

Every match goes into a tier. A lower tier never beats a higher one.

1. Exact CIN
2. CIN with O/0 or I/1 mixed up, or just its last 6 digits
3. Exact current name
4. Exact old name
5. Name or CIN that starts with the search
6. Name that contains all the words, in any order
7. Indian spelling variants (Vasundhara / Vasundhra) and missing or extra spaces
8. Typos: 1 letter in words of 4 to 7 letters, 2 in longer ones
9. Partial match, shown only when no company has every word

Within a tier, closer matches come first, then Active companies, then CIN order, so the order never shifts between searches.

A state in the search ("Manthan Logistics Telangana") overrides the tiers: companies in that state are listed first, and the rest stay below.

## Why a custom matcher in the browser

- **The list is small.** The CSV is about 60 KB, so a search API would only add delay and hosting.
- **The order must be guaranteed.** Libraries such as Fuse.js and MiniSearch blend everything into one relevance score. Boosts can favour exact matches but can't promise they come first.
- **The names repeat.** All 600 use about 45 distinct words, so typos are checked against those words, not 600 full names. That keeps it fast and avoids odd matches.
- **CINs aren't words.** They need their own rules for O/0, I/1 and partial numbers.

The trade-off is more code to maintain than a library, which is why the tests cover the search closely. For tens of thousands of messier names, a search library or server would be the better choice.

## Edge cases handled

- **Same name, different company.** 308 of the 600 share their exact name with another. Every card shows CIN, state, status, incorporation date and capital, and says how many others have the same name.
- **"Pvt" and "Ltd"** never bring in companies when there's another word. "Infosys Pvt Ltd" finds nothing.
- **"India"** affects the order but isn't required, because people often add or drop it.
- **Joined or split words:** "manthanlogistics" and "blue peak" both work.
- **Unknown companies:** a partial match needs the brand word, so "Tata Steel" doesn't list every steel company.
- **Filters hiding results:** the page says how many match without them and clears them in one click.
- **No match:** the page suggests what to try next.
- **Long pasted text:** a CIN inside it is found. Otherwise the first 24 different words are searched.

Known limits: cities aren't recognised, and a real word close to a company word can match it ("Training" finds "Trading", labelled as a close spelling).

## Where things are

- `src/search/`: matching and ranking, with no UI code. Start with `engine.ts`.
- `src/ui/`: the page. The search and filters are kept in the URL so they can be shared.
- `src/data/`: reads `companies.csv`.
