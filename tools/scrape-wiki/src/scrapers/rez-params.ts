import { parseRawParams, fetchTable, cleanDescription } from "../parse-params.js"
import type { TypedListParamSet, TypedListRule } from "../types.js"

const WIKI_URL = "https://wiki.secondlife.com/wiki/LlRezObjectWithParams"

export async function scrapeRezParams(): Promise<TypedListParamSet[]> {
  const { $, table } = await fetchTable(
    WIKI_URL,
    ["REZ_PARAM", "REZ_FLAGS", "REZ_POS"],
    "Could not find rez params table",
  )

  const params: TypedListRule[] = []

  table.find("tr").each((_, row) => {
    const cells = $(row).children("td")

    if (cells.length < 3) {
      return
    }

    const flag = cells.eq(0).text().trim()
    const value = parseInt(cells.eq(1).text().trim(), 10)
    const valuesText = cells.eq(2).text().trim()

    if (!flag.startsWith("REZ_") || isNaN(value)) {
      return
    }

    // Skip bitmask values for REZ_FLAGS
    if (flag.startsWith("REZ_FLAG_")) {
      return
    }

    const args = parseRawParams(valuesText)

    // Column 3: description
    const comment = cells.length > 3 ? cleanDescription(cells.eq(3).text()) : ""

    params.push({ name: flag, value, args, ...(comment ? { comment } : {}) })
  })

  return [
    {
      name: "RezParam",
      functions: ["llRezObjectWithParams"],
      params,
    },
  ]
}
