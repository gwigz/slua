import {
  parseInlineParam,
  loadConstantValues,
  fetchTable,
  cleanDescription,
} from "../parse-params.js"
import type { TypedListParamSet, TypedListRule } from "../types.js"

const WIKI_URL = "https://wiki.secondlife.com/wiki/LlParticleSystem"

export async function scrapeParticleSystem(): Promise<TypedListParamSet[]> {
  const { $, table } = await fetchTable(
    WIKI_URL,
    ["PSYS_PART_FLAGS", "PSYS_SRC_PATTERN", "PSYS_SRC_MAX_AGE"],
    "Could not find particle system rules table",
  )
  const constants = loadConstantValues("PSYS_")

  const params: TypedListRule[] = []
  const seen = new Set<string>()

  table.find("tr").each((_, row) => {
    const cells = $(row).children("td")

    if (cells.length < 2) {
      return
    }

    const flag = cells.eq(0).text().trim()

    if (
      !flag.startsWith("PSYS_") ||
      flag.includes("MASK") ||
      flag.startsWith("PSYS_PART_BF_") ||
      flag.startsWith("PSYS_SRC_PATTERN_")
    ) {
      return
    }

    if (seen.has(flag)) {
      return
    }

    seen.add(flag)

    const value = constants[flag]

    if (value === undefined) {
      return
    }

    const paramText = cells.eq(1).text().trim()
    const args = parseInlineParam(paramText)

    // Column 2 is "Description" (column 3 is the value)
    const comment = cells.length > 2 ? cleanDescription(cells.eq(2).text()) : ""

    params.push({ name: flag, value, args, ...(comment ? { comment } : {}) })
  })

  return [
    {
      name: "ParticleSystemParam",
      functions: ["llParticleSystem", "llLinkParticleSystem"],
      params,
    },
  ]
}
