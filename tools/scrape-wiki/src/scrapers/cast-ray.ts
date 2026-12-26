import { parseRawParams, fetchTable, cleanDescription } from "../parse-params.js"
import type { TypedListParamSet, TypedListRule } from "../types.js"

const WIKI_URL = "https://wiki.secondlife.com/wiki/LlCastRay"

export async function scrapeCastRay(): Promise<TypedListParamSet[]> {
  const { $, table } = await fetchTable(
    WIKI_URL,
    ["RC_REJECT_TYPES", "RC_MAX_HITS", "RC_DATA_FLAGS"],
    "Could not find cast ray options table",
  )

  const params: TypedListRule[] = []

  table.find("tr").each((_, row) => {
    const cells = $(row).children("td")

    if (cells.length < 3) {
      return
    }

    // Flag names are wrapped in brackets: "[ RC_REJECT_TYPES ]"
    const flagCell = cells.eq(0).text().trim()
    const flagMatch = flagCell.match(/\[\s*(RC_\w+)\s*\]/)

    if (!flagMatch) {
      return
    }

    const flag = flagMatch[1]
    const value = parseInt(cells.eq(1).text().trim(), 10)
    const paramText = cells.eq(2).text().trim()

    if (isNaN(value)) {
      return
    }

    const inner = paramText.replace(/^\[?\s*/, "").replace(/\s*\]?\s*$/, "")
    const args = parseRawParams(inner)

    // Column 4 is "Description"
    const comment = cells.length > 4 ? cleanDescription(cells.eq(4).text()) : ""

    params.push({ name: flag, value, args, ...(comment ? { comment } : {}) })
  })

  return [
    {
      name: "CastRayParam",
      functions: ["llCastRay"],
      params,
    },
  ]
}
