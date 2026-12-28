// Registry of employers whose own careers sites this CLI reads, grouped by the
// applicant-tracking system (ATS) that serves their public job feed. Every
// endpoint here was verified live during /add-portal reconnaissance
// (2026-11-15); see ../../url-reference.md for the request/response shapes.
//
// To add an employer: find which ATS its "Apply" button lands on, copy the
// tenant/site/board identifiers from that URL, add an entry, and run a live
// `search --company <key>` before relying on it.

export type Ats = "workday" | "oracle" | "eightfold" | "greenhouse"

export interface WorkdayCompany {
  key: string
  name: string
  ats: "workday"
  tenant: string // subdomain, e.g. "citi" in citi.wd5.myworkdayjobs.com
  wd: string // datacentre shard, e.g. "wd5"
  site: string // career site id, e.g. "2" for Citi
}

export interface OracleCompany {
  key: string
  name: string
  ats: "oracle"
  host: string // e.g. jpmc.fa.oraclecloud.com
  site: string // siteNumber, e.g. CX_1001
}

export interface EightfoldCompany {
  key: string
  name: string
  ats: "eightfold"
  host: string // e.g. portal.careers.hsbc.com
  domain: string // e.g. hsbc.com
}

export interface GreenhouseCompany {
  key: string
  name: string
  ats: "greenhouse"
  board: string // board token, e.g. "imc"
}

export type Company = WorkdayCompany | OracleCompany | EightfoldCompany | GreenhouseCompany

export const COMPANIES: Company[] = [
  // --- Banks on Workday ---
  { key: "citi", name: "Citi", ats: "workday", tenant: "citi", wd: "wd5", site: "2" },
  { key: "deutsche-bank", name: "Deutsche Bank", ats: "workday", tenant: "db", wd: "wd3", site: "DBWebsite" },
  { key: "morgan-stanley", name: "Morgan Stanley", ats: "workday", tenant: "ms", wd: "wd5", site: "External" },
  { key: "barclays", name: "Barclays", ats: "workday", tenant: "barclays", wd: "wd3", site: "External_Career_Site_Barclays" },
  { key: "bank-of-america", name: "Bank of America", ats: "workday", tenant: "ghr", wd: "wd1", site: "Lateral-US" },
  { key: "blackrock", name: "BlackRock", ats: "workday", tenant: "blackrock", wd: "wd1", site: "BlackRock_Professional" },
  { key: "state-street", name: "State Street", ats: "workday", tenant: "statestreet", wd: "wd1", site: "Global" },
  // --- Oracle Recruiting Cloud ---
  { key: "jpmorgan", name: "JPMorganChase", ats: "oracle", host: "jpmc.fa.oraclecloud.com", site: "CX_1001" },
  { key: "natixis", name: "Natixis CIB", ats: "oracle", host: "ekez.fa.em2.oraclecloud.com", site: "CX" },
  // --- Eightfold ---
  { key: "hsbc", name: "HSBC", ats: "eightfold", host: "portal.careers.hsbc.com", domain: "hsbc.com" },
  // --- Trading / quant firms on Greenhouse ---
  { key: "jane-street", name: "Jane Street", ats: "greenhouse", board: "janestreet" },
  { key: "imc", name: "IMC Trading", ats: "greenhouse", board: "imc" },
  { key: "squarepoint", name: "Squarepoint Capital", ats: "greenhouse", board: "squarepointcapital" },
  { key: "hrt", name: "Hudson River Trading", ats: "greenhouse", board: "wehrtyou" },
  { key: "jump", name: "Jump Trading", ats: "greenhouse", board: "jumptrading" },
  { key: "tower", name: "Tower Research Capital", ats: "greenhouse", board: "towerresearchcapital" },
  { key: "drw", name: "DRW", ats: "greenhouse", board: "drweng" },
  { key: "flow-traders", name: "Flow Traders", ats: "greenhouse", board: "flowtraders" },
  { key: "cfm", name: "Capital Fund Management (CFM)", ats: "greenhouse", board: "cfm" },
  { key: "capstone", name: "Capstone Investment Advisors", ats: "greenhouse", board: "capstoneinvestmentadvisors" },
]

export function findCompany(key: string): Company | undefined {
  return COMPANIES.find((c) => c.key === key.toLowerCase())
}

/** Map a careers-site URL back to the company whose feed serves it. */
export function companyForUrl(url: string): Company | undefined {
  let host: string
  let path: string
  try {
    const u = new URL(url)
    host = u.hostname.toLowerCase()
    path = u.pathname
  } catch {
    return undefined
  }
  return COMPANIES.find((c) => {
    switch (c.ats) {
      case "workday":
        return host === `${c.tenant}.${c.wd}.myworkdayjobs.com` && path.includes(`/${c.site}/`)
      case "oracle":
        return host === c.host && path.includes(`/sites/${c.site}/`)
      case "eightfold":
        return host === c.host
      case "greenhouse":
        return /(^|\.)greenhouse\.io$/.test(host) && path.split("/").includes(c.board)
    }
  })
}
