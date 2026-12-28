// Shared plumbing for careers-search: polite fetching with backoff, the
// output-hygiene helpers (copied verbatim from linkedin-search, as the
// add-portal contract requires), HTML-to-text, and date normalisation.
// Per-ATS response parsing lives in ats.ts.

export function writeError(error: string, code: string): void {
  process.stderr.write(JSON.stringify({ error, code }) + "\n")
}

export const UA = "Mozilla/5.0 (compatible; careers-search-cli/1.0)"

/**
 * Fetch JSON with exponential backoff (plus jitter) on 429/5xx, at most 6
 * retries. Returns null on a 404 so a vanished posting is not a crash. A POST
 * body is sent as JSON when given.
 */
export async function jsonFetch(url: string, body?: unknown): Promise<unknown | null> {
  const maxRetries = 6
  let delay = 500
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const headers: Record<string, string> = {
      "User-Agent": UA,
      Accept: "application/json",
      "Accept-Language": "en-GB,en;q=0.9,fr;q=0.8",
    }
    if (body !== undefined) headers["Content-Type"] = "application/json"
    const response = await fetch(url, {
      method: body !== undefined ? "POST" : "GET",
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      redirect: "follow",
      signal: AbortSignal.timeout(20000),
    })
    if (response.status === 429 || response.status >= 500) {
      if (attempt === maxRetries) {
        throw new Error(`Request failed: ${response.status} ${response.statusText}`)
      }
      const jitter = Math.floor(Math.random() * 500)
      await new Promise((r) => setTimeout(r, delay + jitter))
      delay = Math.min(delay * 2, 8000)
      continue
    }
    if (response.status === 404) return null
    if (!response.ok) {
      throw new Error(`Request failed: ${response.status} ${response.statusText}`)
    }
    return response.json()
  }
  throw new Error("Request failed after max retries")
}

/**
 * Convert a Unicode code point to a string. Uses `fromCodePoint` (not
 * `fromCharCode`) so supplementary-plane code points (e.g. emoji, U+1F600)
 * decode correctly, and drops out-of-range values instead of throwing.
 */
function numericEntity(cp: number): string {
  return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : ""
}

export function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    // Numeric character references: decimal (&#233;) and hexadecimal (&#xE9;).
    .replace(/&#(\d+);/g, (_, dec) => numericEntity(parseInt(dec, 10)))
    .replace(/&#[xX]([0-9a-fA-F]+);/g, (_, hex) => numericEntity(parseInt(hex, 16)))
    .replace(/&nbsp;/g, " ")
}

/**
 * Characters a reader of the posting never sees but a model reading this
 * output does: C0/C1 controls other than tab, newline and carriage return, the
 * soft hyphen, bidi marks/embeddings/overrides/isolates, zero-width characters
 * and invisible operators, the BOM, variation selectors, and Unicode tag
 * characters (U+E0000-E007F), which can spell out a whole hidden instruction.
 * Listing text is third-party data, and these arrive raw in a portal's JSON or
 * markup as easily as through a numeric entity.
 */
const INVISIBLE_CHARS =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F­؜᠎​-‏‪-‮⁠-⁯︀-️﻿\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/gu

/** Strip INVISIBLE_CHARS from every string in a result, recursively: the CLI's output boundary. */
export function stripInvisible<T>(value: T): T {
  if (typeof value === "string") return value.replace(INVISIBLE_CHARS, "") as T
  if (Array.isArray(value)) return value.map(stripInvisible) as T
  if (value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, stripInvisible(v)])) as T
  }
  return value
}

const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"])

/** Whether an opening tag's attributes keep it from rendering: `hidden`, or an inline style that hides it. */
function isHiddenTag(attrs: string): boolean {
  for (const m of attrs.matchAll(/([^\s"'=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
    const name = m[1].toLowerCase()
    const value = m[2] ?? m[3] ?? m[4] ?? ""
    if (name === "hidden") return true
    if (name === "style" && /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden|mso-hide\s*:\s*all)\b/i.test(value)) {
      return true
    }
  }
  return false
}

/**
 * Drop markup a browser never renders - comments (including Word's
 * conditional ones), <script>/<style>/<template> blocks, and elements marked
 * hidden - before tags are stripped. A plain tag strip keeps their text, which
 * hands the model words the posting's reader never saw. CSS-only tricks
 * (off-screen, zero font size) need a renderer and are not caught here.
 */
export function visibleHtml(html: string): string {
  const src = html
    .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
    .replace(/<(script|style|template)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, "")
  // One pass, collecting what is kept: slicing the string per hidden element
  // would make a page full of them quadratic.
  const open = /<([a-zA-Z][a-zA-Z0-9-]*)(\s[^>]*)?>/g
  const kept: string[] = []
  let from = 0
  let m: RegExpExecArray | null
  while ((m = open.exec(src)) !== null) {
    if (!m[2] || !isHiddenTag(m[2])) continue
    const tag = m[1].toLowerCase()
    let end = open.lastIndex
    if (!VOID_TAGS.has(tag) && !m[0].endsWith("/>")) {
      // Skip to the matching close tag, counting nested same-name elements. An
      // unclosed hidden element runs to the end: failing closed drops visible
      // text, failing open would leak the hidden text.
      const same = new RegExp(`<(/?)${tag}\\b[^>]*>`, "gi")
      same.lastIndex = end
      end = src.length
      let depth = 1
      let s: RegExpExecArray | null
      while ((s = same.exec(src)) !== null) {
        if (s[1]) depth--
        else if (!s[0].endsWith("/>")) depth++
        if (depth === 0) {
          end = same.lastIndex
          break
        }
      }
    }
    kept.push(src.slice(from, m.index))
    from = end
    open.lastIndex = end
  }
  kept.push(src.slice(from))
  return kept.join("")
}


/**
 * Convert posting HTML to readable plain text with paragraph breaks kept.
 * Greenhouse ships its HTML entity-escaped (&lt;p&gt;), so escaped markup is
 * decoded once first. Hidden elements and comments are dropped by visibleHtml
 * before any tag is stripped.
 */
export function htmlToText(html: string | null | undefined): string | null {
  if (!html) return null
  let src = html
  if (/&lt;\/?[a-zA-Z]/.test(src) && !/<[a-zA-Z]/.test(src)) src = decodeHtmlEntities(src)
  src = visibleHtml(src)
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\s*li\b[^>]*>/gi, "\n- ")
    .replace(/<\/\s*(p|div|h[1-6]|ul|ol|li|tr|section|article)\s*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
  const text = decodeHtmlEntities(src)
    .replace(/[ \t\u00a0]+/g, " ")
    .split("\n")
    .map((l) => l.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
  return text || null
}

/** Plain single-line text for titles and locations. */
export function cleanText(s: unknown): string | null {
  if (typeof s !== "string") return null
  // Some feeds (HSBC/Eightfold) double-encode entities ("&amp;amp;"), so decode
  // until stable, at most three passes.
  let t = s.replace(/<[^>]+>/g, " ")
  for (let i = 0; i < 3; i++) {
    const next = decodeHtmlEntities(t)
    if (next === t) break
    t = next
  }
  t = t.replace(/\s+/g, " ").trim()
  return t || null
}

/** YYYY-MM-DD in UTC, or null for anything unparseable. */
export function isoDate(d: Date): string | null {
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10)
}

export function daysAgo(n: number, now: Date = new Date()): string | null {
  return isoDate(new Date(now.getTime() - n * 86400000))
}

/**
 * Workday search only gives a relative label ("Posted Today", "Posted 3 Days
 * Ago", "Posted 30+ Days Ago"). The open-ended "30+" bucket has no exact date,
 * so it maps to null with `olderThan30` set, letting --jobage drop it.
 */
export function parseWorkdayPosted(label: unknown, now: Date = new Date()): { date: string | null; olderThan30: boolean } {
  if (typeof label !== "string") return { date: null, olderThan30: false }
  const l = label.toLowerCase()
  if (l.includes("30+")) return { date: null, olderThan30: true }
  if (l.includes("today")) return { date: daysAgo(0, now), olderThan30: false }
  if (l.includes("yesterday")) return { date: daysAgo(1, now), olderThan30: false }
  const m = l.match(/(\d+)\s+day/)
  if (m) return { date: daysAgo(parseInt(m[1], 10), now), olderThan30: false }
  return { date: null, olderThan30: false }
}

/** Case-insensitive, accent-insensitive normalisation for client-side matching. */
export function fold(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
}

/** True when every word of the query appears somewhere in the haystack. */
export function matchesAllWords(query: string, haystack: string): boolean {
  const h = fold(haystack)
  return fold(query)
    .split(/[^a-z0-9+#&]+/)
    .filter(Boolean)
    .every((w) => h.includes(w))
}
