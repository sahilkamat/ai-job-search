// CLI contract tests. Every case here fails validation before any request is
// made, so the suite stays network-free.
import { describe, expect, test } from "bun:test"
import { runCLI, parseJSON } from "./helpers.ts"

function expectJsonError(r: { exitCode: number; stdout: string; stderr: string }, code: string) {
  expect(r.exitCode).toBe(1)
  expect(r.stdout).toBe("")
  const err = JSON.parse(r.stderr)
  expect(err.code).toBe(code)
  expect(typeof err.error).toBe("string")
}

describe("cli contract", () => {
  test("unknown flag is rejected", async () => {
    expectJsonError(await runCLI(["search", "-q", "intern", "--bogus", "x"]), "UNKNOWN_FLAG")
  })
  test("missing query is rejected", async () => {
    expectJsonError(await runCLI(["search", "-l", "Paris"]), "BAD_ARG")
  })
  test("empty query is rejected", async () => {
    expectJsonError(await runCLI(["search", "-q", ""]), "BAD_ARG")
  })
  test("bad format is rejected", async () => {
    expectJsonError(await runCLI(["search", "-q", "intern", "--format", "xml"]), "BAD_ARG")
  })
  test("non-integer jobage is rejected", async () => {
    expectJsonError(await runCLI(["search", "-q", "intern", "--jobage", "0.5"]), "BAD_ARG")
  })
  test("unknown company key is rejected", async () => {
    expectJsonError(await runCLI(["search", "-q", "intern", "--company", "nope"]), "BAD_ARG")
  })
  test("detail with an unresolvable id is rejected", async () => {
    expectJsonError(await runCLI(["detail", "not-a-company:1"]), "BAD_ID")
    expectJsonError(await runCLI(["detail", "https://example.com/jobs/1"]), "BAD_ID")
  })
  test("companies lists the registry", async () => {
    const rows = parseJSON<{ key: string; ats: string }[]>(await runCLI(["companies"]))
    expect(rows.length).toBe(20)
    expect(rows.map((r) => r.key)).toContain("natixis")
  })
})
