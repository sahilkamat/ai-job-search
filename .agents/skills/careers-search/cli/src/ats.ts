// Per-ATS adapters. Each has a pure parser (JSON in, normalised jobs out -
// exercised offline by the tests against captured fixtures) and a thin fetch
// wrapper. Request/response shapes are documented in ../../url-reference.md.

import type { Company, EightfoldCompany, GreenhouseCompany, OracleCompany, WorkdayCompany } from "./companies.js"
import { cleanText, htmlToText, isoDate, jsonFetch, matchesAllWords, parseWorkdayPosted } from "./helpers.js"

export interface Job {
  id: string // "<company-key>:<native id>" - what `detail` takes
  title: string
  company: string
  companyKey: string
  location: string | null
  date: string | null // YYYY-MM-DD posting date, null when the site gives none
  olderThan30: boolean // Workday's open-ended "30+ days ago" bucket
  url: string
  source: string // the ATS
}

export interface JobDetail extends Job {
  description: string | null
  employmentType: string | null
  deadline: string | null
}

type Json = any

// ---------------------------------------------------------------- Workday

const wdBase = (c: WorkdayCompany) => `https://${c.tenant}.${c.wd}.myworkdayjobs.com`
const WD_PAGE = 20 // the cxs endpoint rejects limit > 20

export function parseWorkdaySearch(c: WorkdayCompany, data: Json, now = new Date()): Job[] {
  const out: Job[] = []
  for (const p of Array.isArray(data?.jobPostings) ? data.jobPostings : []) {
    try {
      const path = typeof p.externalPath === "string" ? p.externalPath : null
      const title = cleanText(p.title)
      if (!path || !title) continue
      const posted = parseWorkdayPosted(p.postedOn, now)
      out.push({
        id: `${c.key}:${path}`,
        title,
        company: c.name,
        companyKey: c.key,
        location: cleanText(p.locationsText),
        date: posted.date,
        olderThan30: posted.olderThan30,
        url: `${wdBase(c)}/en-US/${c.site}${path}`,
        source: "workday",
      })
    } catch {
      /* one malformed posting must not break the rest */
    }
  }
  return out
}

export async function searchWorkday(c: WorkdayCompany, query: string, maxResults: number): Promise<Job[]> {
  const jobs: Job[] = []
  for (let offset = 0; offset < maxResults; offset += WD_PAGE) {
    const data = await jsonFetch(`${wdBase(c)}/wday/cxs/${c.tenant}/${c.site}/jobs`, {
      appliedFacets: {},
      limit: WD_PAGE,
      offset,
      searchText: query,
    })
    const page = parseWorkdaySearch(c, data)
    jobs.push(...page)
    const total = (data as Json)?.total
    if (page.length < WD_PAGE || (typeof total === "number" && offset + WD_PAGE >= total)) break
  }
  return jobs
}

export function parseWorkdayDetail(c: WorkdayCompany, path: string, data: Json): JobDetail | null {
  const info = data?.jobPostingInfo
  if (!info) return null
  return {
    id: `${c.key}:${path}`,
    title: cleanText(info.title) ?? "",
    company: c.name,
    companyKey: c.key,
    location: cleanText(info.location),
    date: typeof info.startDate === "string" ? info.startDate.slice(0, 10) : null,
    olderThan30: false,
    url: typeof info.externalUrl === "string" ? info.externalUrl : `${wdBase(c)}/en-US/${c.site}${path}`,
    source: "workday",
    description: htmlToText(info.jobDescription),
    employmentType: cleanText(info.timeType),
    deadline: null,
  }
}

async function detailWorkday(c: WorkdayCompany, path: string): Promise<JobDetail | null> {
  return parseWorkdayDetail(c, path, await jsonFetch(`${wdBase(c)}/wday/cxs/${c.tenant}/${c.site}${path}`))
}

// ---------------------------------------------------------------- Oracle

const ORA_PAGE = 50

function oracleUrl(c: OracleCompany, id: string): string {
  return `https://${c.host}/hcmUI/CandidateExperience/en/sites/${c.site}/job/${id}`
}

export function parseOracleSearch(c: OracleCompany, data: Json): Job[] {
  const out: Job[] = []
  const list = data?.items?.[0]?.requisitionList
  for (const r of Array.isArray(list) ? list : []) {
    try {
      const id = r?.Id != null ? String(r.Id) : null
      const title = cleanText(r?.Title)
      if (!id || !title) continue
      const secondary = Array.isArray(r.secondaryLocations)
        ? r.secondaryLocations.map((s: Json) => cleanText(s?.Name)).filter(Boolean)
        : []
      const locs = [cleanText(r.PrimaryLocation), ...secondary].filter(Boolean)
      out.push({
        id: `${c.key}:${id}`,
        title,
        company: c.name,
        companyKey: c.key,
        location: locs.length ? locs.join(" | ") : null,
        date: typeof r.PostedDate === "string" ? r.PostedDate.slice(0, 10) : null,
        olderThan30: false,
        url: oracleUrl(c, id),
        source: "oracle",
      })
    } catch {
      /* skip malformed requisition */
    }
  }
  return out
}

export async function searchOracle(c: OracleCompany, query: string, maxResults: number): Promise<Job[]> {
  const jobs: Job[] = []
  for (let offset = 0; offset < maxResults; offset += ORA_PAGE) {
    // The finder is a ;-separated, comma-joined parameter list; the keyword is
    // double-quoted. Commas and semicolons inside the keyword would break it.
    const kw = query.replace(/[",;]/g, " ").trim()
    const finder = [`siteNumber=${c.site}`, kw ? `keyword="${kw}"` : null, `limit=${ORA_PAGE}`, `offset=${offset}`, "sortBy=POSTING_DATES_DESC"]
      .filter(Boolean)
      .join(",")
    const url =
      `https://${c.host}/hcmRestApi/resources/latest/recruitingCEJobRequisitions` +
      `?onlyData=true&expand=requisitionList.secondaryLocations&finder=findReqs;${encodeURIComponent(finder).replace(/%3D/g, "=").replace(/%2C/g, ",")}`
    const data = await jsonFetch(url)
    const page = parseOracleSearch(c, data)
    jobs.push(...page)
    const total = (data as Json)?.items?.[0]?.TotalJobsCount
    if (page.length < ORA_PAGE || (typeof total === "number" && offset + ORA_PAGE >= total)) break
  }
  return jobs
}

export function parseOracleDetail(c: OracleCompany, id: string, data: Json): JobDetail | null {
  const it = data?.items?.[0]
  if (!it) return null
  const parts = [it.ExternalDescriptionStr, it.ExternalResponsibilitiesStr, it.ExternalQualificationsStr]
    .map((h: unknown) => htmlToText(typeof h === "string" ? h : null))
    .filter(Boolean)
  return {
    id: `${c.key}:${id}`,
    title: cleanText(it.Title) ?? "",
    company: c.name,
    companyKey: c.key,
    location: cleanText(it.PrimaryLocation),
    date: typeof it.ExternalPostedStartDate === "string" ? it.ExternalPostedStartDate.slice(0, 10) : null,
    olderThan30: false,
    url: oracleUrl(c, id),
    source: "oracle",
    description: parts.length ? parts.join("\n\n") : null,
    employmentType: cleanText(it.JobSchedule) ?? cleanText(it.ContractType),
    deadline: typeof it.ExternalPostedEndDate === "string" ? it.ExternalPostedEndDate.slice(0, 10) : null,
  }
}

async function detailOracle(c: OracleCompany, id: string): Promise<JobDetail | null> {
  const url =
    `https://${c.host}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails` +
    `?expand=all&onlyData=true&finder=ById;Id=%22${encodeURIComponent(id)}%22,siteNumber=${c.site}`
  return parseOracleDetail(c, id, await jsonFetch(url))
}

// ---------------------------------------------------------------- Eightfold

const EF_PAGE = 50

function epochDate(v: unknown): string | null {
  return typeof v === "number" && v > 0 ? isoDate(new Date(v * 1000)) : null
}

export function parseEightfoldSearch(c: EightfoldCompany, data: Json): Job[] {
  const out: Job[] = []
  for (const p of Array.isArray(data?.positions) ? data.positions : []) {
    try {
      const id = p?.id != null ? String(p.id) : null
      const title = cleanText(p?.name)
      if (!id || !title) continue
      out.push({
        id: `${c.key}:${id}`,
        title,
        company: c.name,
        companyKey: c.key,
        location: cleanText(p.location),
        date: epochDate(p.t_create),
        olderThan30: false,
        url:
          typeof p.canonicalPositionUrl === "string" && p.canonicalPositionUrl
            ? p.canonicalPositionUrl
            : `https://${c.host}/careers/job?domain=${c.domain}&pid=${id}`,
        source: "eightfold",
      })
    } catch {
      /* skip */
    }
  }
  return out
}

export async function searchEightfold(c: EightfoldCompany, query: string, location: string | undefined, maxResults: number): Promise<Job[]> {
  const jobs: Job[] = []
  for (let start = 0; start < maxResults; start += EF_PAGE) {
    const params = new URLSearchParams({ domain: c.domain, query, start: String(start), num: String(EF_PAGE), sort_by: "timestamp" })
    if (location) params.set("location", location)
    const data = await jsonFetch(`https://${c.host}/api/apply/v2/jobs?${params}`)
    const page = parseEightfoldSearch(c, data)
    jobs.push(...page)
    const count = (data as Json)?.count
    if (page.length < EF_PAGE || (typeof count === "number" && start + EF_PAGE >= count)) break
  }
  return jobs
}

export function parseEightfoldDetail(c: EightfoldCompany, id: string, data: Json): JobDetail | null {
  if (!data || data.id == null) return null
  const [job] = parseEightfoldSearch(c, { positions: [data] })
  if (!job) return null
  return {
    ...job,
    description: htmlToText(data.job_description),
    // Eightfold's `type` is the record source ("ATS"), not an employment type.
    employmentType: null,
    deadline: null,
  }
}

async function detailEightfold(c: EightfoldCompany, id: string): Promise<JobDetail | null> {
  const data = await jsonFetch(`https://${c.host}/api/apply/v2/jobs/${encodeURIComponent(id)}?domain=${c.domain}`)
  return parseEightfoldDetail(c, id, data)
}

// ---------------------------------------------------------------- Greenhouse

// Thousands of employers share this host, so it is not written as a URL literal:
// /apply treats host literals in a portal CLI as boards that portal owns.
const GH_PUBLIC_HOST = "boards.greenhouse.io"
const ghApi = (c: GreenhouseCompany) => `https://boards-api.greenhouse.io/v1/boards/${c.board}/jobs`

function ghJob(c: GreenhouseCompany, j: Json): Job | null {
  const id = j?.id != null ? String(j.id) : null
  const title = cleanText(j?.title)
  if (!id || !title) return null
  const published = typeof j.first_published === "string" ? j.first_published : j.updated_at
  return {
    id: `${c.key}:${id}`,
    title,
    company: c.name,
    companyKey: c.key,
    location: cleanText(j.location?.name),
    date: typeof published === "string" ? isoDate(new Date(published)) : null,
    olderThan30: false,
    url: typeof j.absolute_url === "string" ? j.absolute_url : `https://${GH_PUBLIC_HOST}/${c.board}/jobs/${id}`,
    source: "greenhouse",
  }
}

/** Greenhouse has no server-side search: the board is listed whole and filtered here on title + department. */
export function parseGreenhouseSearch(c: GreenhouseCompany, data: Json, query: string): Job[] {
  const out: Job[] = []
  for (const j of Array.isArray(data?.jobs) ? data.jobs : []) {
    try {
      const job = ghJob(c, j)
      if (!job) continue
      const depts = Array.isArray(j.departments) ? j.departments.map((d: Json) => d?.name ?? "").join(" ") : ""
      if (query && !matchesAllWords(query, `${job.title} ${depts}`)) continue
      out.push(job)
    } catch {
      /* skip */
    }
  }
  return out
}

export async function searchGreenhouse(c: GreenhouseCompany, query: string): Promise<Job[]> {
  return parseGreenhouseSearch(c, await jsonFetch(ghApi(c)), query)
}

export function parseGreenhouseDetail(c: GreenhouseCompany, data: Json): JobDetail | null {
  const job = data ? ghJob(c, data) : null
  if (!job) return null
  return {
    ...job,
    description: htmlToText(data.content),
    employmentType: null,
    deadline: typeof data.application_deadline === "string" ? data.application_deadline.slice(0, 10) : null,
  }
}

async function detailGreenhouse(c: GreenhouseCompany, id: string): Promise<JobDetail | null> {
  return parseGreenhouseDetail(c, await jsonFetch(`${ghApi(c)}/${encodeURIComponent(id)}`))
}

// ---------------------------------------------------------------- dispatch

export async function searchCompany(c: Company, query: string, location: string | undefined, maxResults: number): Promise<Job[]> {
  switch (c.ats) {
    case "workday":
      return searchWorkday(c, query, maxResults)
    case "oracle":
      return searchOracle(c, query, maxResults)
    case "eightfold":
      return searchEightfold(c, query, location, maxResults)
    case "greenhouse":
      return searchGreenhouse(c, query)
  }
}

export async function detailCompany(c: Company, nativeId: string): Promise<JobDetail | null> {
  switch (c.ats) {
    case "workday":
      return detailWorkday(c, nativeId.startsWith("/") ? nativeId : `/${nativeId}`)
    case "oracle":
      return detailOracle(c, nativeId)
    case "eightfold":
      return detailEightfold(c, nativeId)
    case "greenhouse":
      return detailGreenhouse(c, nativeId)
  }
}

/** Pull the native posting id out of a careers-site URL for the given company. */
export function nativeIdFromUrl(c: Company, url: string): string | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  switch (c.ats) {
    case "workday": {
      const i = u.pathname.indexOf("/job/")
      return i >= 0 ? u.pathname.slice(i) : null
    }
    case "oracle": {
      const m = u.pathname.match(/\/job\/(\d+)/)
      return m ? m[1] : null
    }
    case "eightfold":
      return u.searchParams.get("pid")
    case "greenhouse": {
      const m = u.pathname.match(/\/jobs\/(\d+)/)
      return m ? m[1] : u.searchParams.get("gh_jid")
    }
  }
}
