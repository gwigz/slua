import { loadConstantValues, fetchTable, cleanDescription } from "../parse-params.js"
import type { TypedListParamSet, TypedListRule } from "../types.js"

const WIKI_URL = "https://wiki.secondlife.com/wiki/LlCreateCharacter"

export async function scrapeCharacter(): Promise<TypedListParamSet[]> {
  const { $, table } = await fetchTable(
    WIKI_URL,
    ["CHARACTER_DESIRED_SPEED", "CHARACTER_RADIUS"],
    "Could not find character options table",
  )
  const constants = loadConstantValues("CHARACTER_")

  const params: TypedListRule[] = []

  table.find("tr").each((_, row) => {
    const cells = $(row).children("td")

    if (cells.length < 3) {
      return
    }

    const flag = cells.eq(0).text().trim()

    if (!flag.startsWith("CHARACTER_")) {
      return
    }

    const value = constants[flag]

    if (value === undefined) {
      return
    }

    const rangeText = cells.eq(2).text().trim()

    const isFloat = /\d+\.\d+/.test(rangeText)
    const argType = isFloat ? "float" : "integer"
    const argName = flag.replace(/^CHARACTER_/, "").toLowerCase()

    // Column 4 is "Description"
    const comment = cells.length > 4 ? cleanDescription(cells.eq(4).text()) : ""

    params.push({
      name: flag,
      value,
      args: [{ type: argType, name: argName }],
      ...(comment ? { comment } : {}),
    })
  })

  return [
    {
      name: "CharacterParam",
      functions: ["llCreateCharacter", "llUpdateCharacter"],
      params,
    },
  ]
}
