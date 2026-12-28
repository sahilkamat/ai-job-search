# careers-search-cli

Searches employers' own careers sites through the public JSON feeds behind them
(Workday, Oracle Recruiting Cloud, Eightfold, Greenhouse). Zero runtime
dependencies: `bun install` only pulls TypeScript dev types.

```bash
bun run src/cli.ts companies --format table
bun run src/cli.ts search -q intern -l Paris --jobage 14 --format table
bun run src/cli.ts detail natixis:22195 --format plain
bun run test        # network-free tests
bun run typecheck
```

Layout:
- `src/companies.ts` - employer registry (which ATS, tenant/site/board ids)
- `src/ats.ts` - one pure parser + fetch wrapper per ATS
- `src/helpers.ts` - fetch with backoff, output hygiene (`visibleHtml`, `stripInvisible`, copied from linkedin-search), HTML-to-text, dates
- `src/commands/` - `search` (fan-out, filter, merge, sort) and `detail`

See `../url-reference.md` for each endpoint's request/response shape.
Personal use only; see `../SKILL.md`.
