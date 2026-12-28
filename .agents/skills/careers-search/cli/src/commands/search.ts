import { COMPANIES, findCompany, type Company } from "../companies.js"
import { searchCompany, type Job } from "../ats.js"
import { daysAgo, fold, stripInvisible } from "../helpers.js"

export interface SearchOpts {
  query: string
  companies?: string[]
  location?: string
  jobage?: number
  page: number
  limit?: number
  format: "json" | "table" | "plain"
}

const PER_COMPANY_MAX = 100

export async function runSearch(o: SearchOpts): Promise<{ meta: object; results: Job[] }> {
  let targets: Company[] = COMPANIES
  if (o.companies?.length) {
    targets = []
    for (const k of o.companies) {
      const c = findCompany(k)
      if (!c) throw Object.assign(new Error(`unknown company "${k}" - run 'companies' to list keys`), { code: "BAD_ARG" })
      targets.push(c)
    }
  }
  const errors: Record<string, string> = {}
  const settled = await Promise.all(
    targets.map((c) =>
      searchCompany(c, o.query, o.location, PER_COMPANY_MAX).catch((e) => {
        errors[c.key] = String(e?.message ?? e)
        return [] as Job[]
      }),
    ),
  )
  let jobs = settled.flat()
  if (o.location) {
    const loc = fold(o.location)
    jobs = jobs.filter((j) => j.location && fold(j.location).includes(loc))
  }
  if (o.jobage) {
    const cutoff = daysAgo(o.jobage)!
    jobs = jobs.filter((j) => (j.date ? j.date >= cutoff : !j.olderThan30 || o.jobage! > 30))
  }
  jobs.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))
  const size = o.limit ?? 50
  const pageJobs = jobs.slice((o.page - 1) * size, o.page * size)
  return stripInvisible({
    meta: { count: pageJobs.length, total: jobs.length, page: o.page, companies: targets.map((c) => c.key), errors },
    // The fields /scrape relies on, named here so a change in ats.ts cannot drop one.
    results: pageJobs.map((j) => ({
      ...j,
      title: j.title,
      company: j.company,
      location: j.location,
      date: j.date,
      url: j.url,
    })),
  })
}

export function formatSearch(res: { results: Job[] }, fmt: string): string {
  if (fmt === "json") return JSON.stringify(res, null, 2)
  return res.results
    .map((j) =>
      fmt === "table"
        ? [j.date ?? (j.olderThan30 ? "30+d" : "?"), j.company, j.title, j.location ?? "", j.id].join(" | ")
        : `${j.title}\n  ${j.company} - ${j.location ?? "?"} - ${j.date ?? "?"}\n  ${j.url}\n  id: ${j.id}`,
    )
    .join("\n")
}
