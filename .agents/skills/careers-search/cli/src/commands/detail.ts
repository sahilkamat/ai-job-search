import { companyForUrl, findCompany } from "../companies.js"
import { detailCompany, nativeIdFromUrl, type JobDetail } from "../ats.js"
import { stripInvisible } from "../helpers.js"

/** Accepts "<company-key>:<native id>" (as printed by search) or a careers-site URL. */
export async function runDetail(input: string): Promise<JobDetail | null> {
  let company, nativeId: string | null
  if (/^https?:\/\//i.test(input)) {
    company = companyForUrl(input)
    nativeId = company ? nativeIdFromUrl(company, input) : null
  } else {
    const i = input.indexOf(":")
    company = i > 0 ? findCompany(input.slice(0, i)) : undefined
    nativeId = i > 0 ? input.slice(i + 1) : null
  }
  if (!company || !nativeId) {
    throw Object.assign(new Error(`cannot resolve "${input}" - pass an id from search (<company>:<id>) or a supported careers-site URL`), { code: "BAD_ID" })
  }
  const d = await detailCompany(company, nativeId)
  return d ? stripInvisible(d) : null
}

export function formatDetail(d: JobDetail, fmt: string): string {
  if (fmt === "json") return JSON.stringify(d, null, 2)
  return [
    `${d.title}`,
    `${d.company} - ${d.location ?? "?"}`,
    `Posted: ${d.date ?? "?"}   Deadline: ${d.deadline ?? "none stated"}   Type: ${d.employmentType ?? "?"}`,
    d.url,
    "",
    d.description ?? "(no description)",
  ].join("\n")
}
