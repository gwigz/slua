import { describe, expect, it } from "bun:test"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { CliUsageError } from "./args"
import { assertScaffoldable } from "./scaffold"

describe("assertScaffoldable", () => {
  it("accepts a missing or empty directory", () => {
    const empty = mkdtempSync(join(tmpdir(), "slua-create-"))

    expect(() => assertScaffoldable(join(empty, "new-project"), false)).not.toThrow()
    expect(() => assertScaffoldable(empty, false)).not.toThrow()
  })

  it("refuses a directory with files in it unless forced", () => {
    const existing = mkdtempSync(join(tmpdir(), "slua-create-"))

    writeFileSync(join(existing, "package.json"), "{}")

    expect(() => assertScaffoldable(existing, false)).toThrow(CliUsageError)
    expect(() => assertScaffoldable(existing, true)).not.toThrow()
  })
})
