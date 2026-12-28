#!/usr/bin/env bun
// careers-search: search employers' own careers sites (Workday, Oracle
// Recruiting Cloud, Eightfold, Greenhouse public job feeds). Zero runtime deps.
import { runSearch, formatSearch } from "./commands/search.js"
import { runDetail, formatDetail } from "./commands/detail.js"
import { COMPANIES } from "./companies.js"
import { writeError } from "./helpers.js"

const HELP = `careers-search - search banks' and trading firms' own careers sites

USAGE
  bun run src/cli.ts search -q "<keywords>" [--company a,b] [-l <city>] [--jobage <days>] [--limit n] [--page n] [--format json|table|plain]
  bun run src/cli.ts detail <company:id | careers URL> [--format json|plain]
  bun run src/cli.ts companies

EXAMPLES
  bun run src/cli.ts search -q intern -l Paris --jobage 14 --format table
  bun run src/cli.ts search -q "quantitative" --company jane-street,imc,squarepoint -l London --format table
  bun run src/cli.ts detail natixis:22195 --format plain
`

const KNOWN: Record<string, Set<string>> = {
  search: new Set(["query", "company", "location", "jobage", "page", "limit", "format", "help"]),
  detail: new Set(["format", "help"]),
  companies: new Set(["format", "help"]),
}

function parseFlags(argv: string[]) {
  const alias: Record<string, string> = { q: "query", l: "location", n: "limit", c: "company", h: "help" }
  const flags: Record<string, string | boolean> = {}
  const pos: string[] = []
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith("-")) {
      const k = alias[a.replace(/^-+/, "")] ?? a.replace(/^-+/, "")
      const next = argv[i + 1]
      if (next === undefined || next.startsWith("-")) flags[k] = true
      else {
        flags[k] = next
        i++
      }
    } else pos.push(a)
  }
  return { flags, pos }
}

function fail(error: string, code: string): number {
  writeError(error, code)
  return 1
}

function intFlag(v: string | boolean | undefined, name: string): number | undefined | null {
  if (v === undefined) return undefined
  const n = typeof v === "string" ? Number(v) : NaN
  if (!Number.isInteger(n) || n < 1) return null
  return n
}

async function main(): Promise<number> {
  const { flags, pos } = parseFlags(process.argv.slice(2))
  const cmd = pos[0]
  if (!cmd || flags.help) {
    process.stdout.write(HELP)
    return cmd ? 0 : 1
  }
  const known = KNOWN[cmd]
  if (!known) return fail(`unknown command "${cmd}"`, "BAD_ARG")
  for (const k of Object.keys(flags)) if (!known.has(k)) return fail(`unknown flag --${k} for '${cmd}'; see --help`, "UNKNOWN_FLAG")
  const fmt = flags.format === undefined ? "json" : String(flags.format)
  if (!["json", "table", "plain"].includes(fmt)) return fail(`--format must be json|table|plain, got "${fmt}"`, "BAD_ARG")

  if (cmd === "companies") {
    const rows = COMPANIES.map((c) => ({ key: c.key, name: c.name, ats: c.ats }))
    process.stdout.write((fmt === "json" ? JSON.stringify(rows, null, 2) : rows.map((r) => `${r.key} | ${r.name} | ${r.ats}`).join("\n")) + "\n")
    return 0
  }

  if (cmd === "detail") {
    const id = pos[1]
    if (!id) return fail("detail needs an id (<company>:<id>) or a careers-site URL", "BAD_ARG")
    try {
      const d = await runDetail(id)
      if (!d) return fail(`posting not found: ${id}`, "NOT_FOUND")
      process.stdout.write(formatDetail(d, fmt) + "\n")
      return 0
    } catch (e: any) {
      return fail(String(e?.message ?? e), e?.code ?? "FETCH_ERROR")
    }
  }

  // search
  if (typeof flags.query !== "string" || !flags.query.trim()) return fail("--query/-q requires a non-empty value", "BAD_ARG")
  const jobage = intFlag(flags.jobage, "jobage")
  const page = intFlag(flags.page, "page")
  const limit = intFlag(flags.limit, "limit")
  if (jobage === null || page === null || limit === null) return fail("--jobage, --page and --limit must be whole numbers >= 1", "BAD_ARG")
  if (flags.location !== undefined && (typeof flags.location !== "string" || !flags.location.trim())) return fail("--location requires a value", "BAD_ARG")
  if (flags.company !== undefined && typeof flags.company !== "string") return fail("--company requires a value", "BAD_ARG")
  try {
    const res = await runSearch({
      query: flags.query.trim(),
      companies: typeof flags.company === "string" ? flags.company.split(",").map((s) => s.trim()).filter(Boolean) : undefined,
      location: typeof flags.location === "string" ? flags.location.trim() : undefined,
      jobage: jobage ?? undefined,
      page: page ?? 1,
      limit: limit ?? undefined,
      format: fmt as "json",
    })
    process.stdout.write(formatSearch(res, fmt) + "\n")
    return 0
  } catch (e: any) {
    return fail(String(e?.message ?? e), e?.code ?? "FETCH_ERROR")
  }
}

process.exit(await main())
