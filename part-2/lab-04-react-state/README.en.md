# Lab 4. State management in a React application

DSLKit project (a web editor for diagrams as code). Task branch: `24`. Subject area: the list of a project's diagrams. Russian version: [`README.md`](README.md). No secrets and no environment variables, so there is no `.env.example`.

## What is done

CRUD of diagrams, `useState` and `useEffect`, `localStorage` with a damaged record removed on its own, search, status and notation filters, sorting, statistics, tab title, "saving" label with a 500 ms debounce (a label only: data is written at once), simulated 1 s load, validation with limits in `src/limits.json`, `memo`, 500 and network error pages.

## Run

```bash
cd part-2/lab-04-react-state
npm ci            # or npm install
npm run dev       # http://localhost:5301
npm test          # 114 tests, 100 % coverage enforced
npm run lint
npm run build
npm run preview   # http://localhost:5302
```

## Waiting for the owner

Interface screenshots (`docs/audit/part2/lab-04-SCREENSHOTS.md`), PDF upload, repository branch `24`, the decision on the 500 page (`docs/audit/part2/lab-04-500-VARIANTS.md`).
