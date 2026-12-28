---
name: careers-search
version: 1.0.0
description: >
  Use this skill to search employers' OWN careers sites directly - banks, asset
  managers and trading firms - instead of waiting for postings to reach
  LinkedIn. Covers Citi, Deutsche Bank, Morgan Stanley, Barclays, Bank of
  America, BlackRock, State Street (Workday), JPMorganChase and Natixis CIB
  (Oracle), HSBC (Eightfold), and Jane Street, IMC, Squarepoint, Hudson River
  Trading, Jump, Tower, DRW, Flow Traders, CFM and Capstone (Greenhouse).
  Works for any location (Paris, London, Frankfurt, Hong Kong, Singapore...),
  English and French postings. Trigger phrases: company careers site, search
  bank careers pages, internships at JPMorgan/Citi/HSBC/Natixis, quant
  internships, new postings before LinkedIn, offres de stage, stage en finance
  de marché, alternance banque, offres d'emploi sur le site de l'entreprise.
context: fork
enabled: true  # set to false to keep this portal installed but have /scrape skip it
allowed-tools: Bash(bun run .agents/skills/careers-search/cli/src/cli.ts *)
---

# Careers Search Skill

Searches the **public job feeds behind employers' own careers sites**, the same
JSON their "Search jobs" pages load. Postings usually appear here days before
they are syndicated to LinkedIn or job boards. One CLI covers 20 employers across
four applicant-tracking systems (Workday, Oracle Recruiting Cloud, Eightfold,
Greenhouse); `companies` lists them. No authentication, zero runtime
dependencies.

## ⚠️ Personal use only

These are public, unauthenticated endpoints, but they exist to serve each
employer's own careers page, not third-party tools. Keep volume low (one search
fans out to every employer), do not use it commercially or for bulk collection,
and run it on your own responsibility. JPMorganChase's `robots.txt` could not be
read during setup (blocked by its firewall), so its rules are unconfirmed.

## Commands

### Search

```bash
bun run .agents/skills/careers-search/cli/src/cli.ts search -q "<keywords>" [flags]
```

Query syntax: use one plain term per call, with no quotes and no OR. Each site interprets syntax differently (verified 2026-11-15): Workday ignores quotes but honours `OR`; Eightfold (HSBC) narrows on double quotes and honours `OR`; Oracle (JPMorgan, Natixis) has quotes stripped by the CLI and reads `OR` as a literal word; Greenhouse firms are filtered client-side, where every word must appear in the title or department.

Flags:
- `--query, -q <text>` - keywords. REQUIRED. Use the posting's language: French postings use "stage"/"alternance", English ones "intern"/"internship".
- `--company, -c <keys>` - comma-separated company keys (see `companies`). Default: all 20.
- `--location, -l <text>` - client-side filter on the posting's location text (accent- and case-insensitive substring, e.g. `Paris`, `London`). HSBC also receives it server-side.
- `--jobage <days>` - posted within N days. Workday only gives relative dates; its "30+ days ago" bucket is dropped for `--jobage` of 30 or less.
- `--page <n>` - 1-indexed page of the merged, date-sorted results.
- `--limit, -n <n>` - page size (default 50).
- `--format json|table|plain` - default `json`.

### Detail

```bash
bun run .agents/skills/careers-search/cli/src/cli.ts detail <company:id | careers URL> [--format json|plain]
```

Takes an `id` exactly as `search` prints it (e.g. `natixis:22195`,
`hsbc:563774612614896`, `deutsche-bank:/job/Paris/...`), or a careers-site URL
from one of the supported employers. Returns the full description, posting date,
deadline (Oracle and Greenhouse, when set) and employment type (when given).

### Companies

```bash
bun run .agents/skills/careers-search/cli/src/cli.ts companies --format table
```

## Usage examples

```bash
# Every Paris internship posted in the last 14 days, all employers
bun run .agents/skills/careers-search/cli/src/cli.ts search -q intern -l Paris --jobage 14 --format table

# French-language stages at the French-speaking sites
bun run .agents/skills/careers-search/cli/src/cli.ts search -q stage -c hsbc,natixis --jobage 30 --format table

# Quant research at trading firms, London
bun run .agents/skills/careers-search/cli/src/cli.ts search -q quantitative -c jane-street,imc,squarepoint,hrt,jump,tower,drw -l London --format table

# Off-cycle programmes at the banks
bun run .agents/skills/careers-search/cli/src/cli.ts search -q off-cycle -c jpmorgan,citi,morgan-stanley,barclays,deutsche-bank --format table

# Full posting
bun run .agents/skills/careers-search/cli/src/cli.ts detail natixis:22195 --format plain
```

## Output formats

| Format | Best for |
|--------|----------|
| `json` | Default - programmatic use; `meta.errors` lists any employer whose feed failed this run |
| `table` | Scanning: `date \| company \| title \| location \| id` |
| `plain` | Reading one posting with `detail` |

All errors go to **stderr** as `{ "error": "...", "code": "..." }` with exit code `1`.
A single employer's feed failing does not fail the search; it is reported in
`meta.errors` and the other employers' results are still returned.

## Notes

- Results are merged across employers and sorted newest first. Items with no
  date (Workday "30+ days ago") sort last.
- Greenhouse boards (the trading firms) have no server-side search: the whole
  board is fetched and filtered locally, so multi-word queries require every word.
- Some employers keep evergreen or very old postings live (e.g. 2020 Natixis
  requisitions, 2023 Squarepoint campus postings). Use `--jobage` to hide them.
- Bank of America's site is its US lateral site; its campus programmes may not
  appear.
- French banks (BNP Paribas, Société Générale, Crédit Agricole CIB, Amundi, AXA)
  use custom careers sites not covered here.
- To add an employer, see the header of `cli/src/companies.ts` and `url-reference.md`.
