import type { FunctionDeclaration } from "ts-morph"

export interface ApiFunction {
  name: string
  signature: string
  jsdoc: string
  deprecated: string | null
}

export function extractJsDoc(
  fn: FunctionDeclaration,
  escapeMdx: (text: string) => string,
  description: "first" | "last",
) {
  let jsdoc = ""
  let deprecated: string | null = null

  for (const doc of fn.getJsDocs()) {
    for (const tag of doc.getTags()) {
      if (tag.getTagName() === "deprecated") {
        deprecated = tag.getCommentText()?.trim() || "This function is deprecated."
      }
    }

    const comment = doc.getCommentText()?.trim()

    if (comment && (description === "last" || !jsdoc)) {
      jsdoc = escapeMdx(comment)
    }
  }

  return { jsdoc, deprecated }
}

export function renderFunctionBody(fn: ApiFunction, escapeMdx: (text: string) => string) {
  const lines: string[] = []

  if (fn.deprecated) {
    lines.push(`<Callout type="warn" title="Deprecated">`)
    lines.push(escapeMdx(fn.deprecated))
    lines.push(`</Callout>`)
    lines.push(``)
  }

  if (fn.jsdoc) {
    lines.push(fn.jsdoc)
    lines.push(``)
  }

  lines.push("```ts")
  lines.push(fn.signature)
  lines.push("```")
  lines.push(``)

  return lines
}
