import {
  parseInlineParam,
  loadConstantValues,
  fetchTable,
  cleanDescription,
} from "../parse-params.js"
import type { TypedListParamSet, TypedListRule } from "../types.js"

const WIKI_URL = "https://wiki.secondlife.com/wiki/LlSetCameraParams"

export async function scrapeCameraParams(): Promise<TypedListParamSet[]> {
  const { $, table } = await fetchTable(
    WIKI_URL,
    ["CAMERA_ACTIVE", "CAMERA_DISTANCE"],
    "Could not find camera params table",
  )
  const constants = loadConstantValues("CAMERA_")

  const params: TypedListRule[] = []

  table.find("tr").each((_, row) => {
    const cells = $(row).children("td")

    if (cells.length < 3) {
      return
    }

    const flag = cells.eq(0).text().trim()

    if (!flag.startsWith("CAMERA_")) {
      return
    }

    const value = constants[flag]

    if (value === undefined) {
      return
    }

    // Column 2 is "Parameter" (column 1 is the integer value on the wiki)
    const paramText = cells.eq(2).text().trim()
    const args = parseInlineParam(paramText)

    // Column 5 is "Description"
    const comment = cells.length > 5 ? cleanDescription(cells.eq(5).text()) : ""

    params.push({ name: flag, value, args, ...(comment ? { comment } : {}) })
  })

  return [
    {
      name: "CameraParam",
      functions: ["llSetCameraParams"],
      params,
    },
  ]
}
