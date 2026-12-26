import { fetchTable, parseRawParams, cleanDescription } from "../parse-params.js"
import type { TypedListParamSet, TypedListRule } from "../types.js"

const PREFIX_PATTERNS = ["SKY_", "WATER_", "ENVIRONMENT_DAYINFO"]

/**
 * Scrape environment constants from the llGetEnvironment wiki page.
 *
 * Table format: constant | value | return values (as comma-separated typed params)
 */
export async function scrapeEnvironment(): Promise<TypedListParamSet[]> {
  const { $, table } = await fetchTable(
    "https://wiki.secondlife.com/wiki/LlGetEnvironment",
    ["SKY_AMBIENT", "WATER_FOG", "SKY_CLOUDS"],
    "Could not find environment params table on wiki page",
  )

  const params: TypedListRule[] = []

  table.find("tr").each((_, row) => {
    const cells = $(row).children("td")

    if (cells.length < 3) {
      return
    }

    const flag = cells.eq(0).text().trim()
    const value = parseInt(cells.eq(1).text().trim(), 10)

    if (isNaN(value)) {
      return
    }

    if (!PREFIX_PATTERNS.some((p) => flag.startsWith(p))) {
      return
    }

    // Column 2: comma-separated return types like "vector color, float coverage, ..."
    const returnText = cells.eq(2).text().trim()
    const returns = returnText ? parseRawParams(returnText) : []

    // Column 3: description
    const comment = cells.length > 3 ? cleanDescription(cells.eq(3).text()) : ""

    if (returns.length > 0) {
      params.push({ name: flag, value, args: [], returns, ...(comment ? { comment } : {}) })
    }
  })

  return [
    {
      name: "EnvironmentParam",
      functions: ["llGetEnvironment"],
      params,
    },
  ]
}
