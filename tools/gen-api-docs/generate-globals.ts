/**
 * Generates the global functions API reference page for Fumadocs.
 *
 * Uses ts-morph to parse packages/types/index.d.ts, extracts all top-level
 * declare function statements (excluding the ll namespace), and outputs an
 * MDX page with:
 * - Lua standard globals and SLua-specific globals grouped separately
 * - Each function with its JSDoc description and typed signature
 *
 * Usage: bun tools/gen-api-docs/generate-globals.ts
 */

import { writeFileSync } from "node:fs"
import { resolve, dirname } from "node:path"
import { fileURLToPath } from "node:url"
import { Project, type FunctionDeclaration } from "ts-morph"

const __dirname = dirname(fileURLToPath(import.meta.url))

const ROOT = resolve(__dirname, "../..")
const TYPES_FILE = resolve(ROOT, "packages/types/index.d.ts")
const OUTPUT_FILE = resolve(ROOT, "apps/web/content/docs/slua/api/globals.mdx")

const SLUA_GLOBALS = new Set(["touuid", "tovector", "toquaternion", "torotation"])
const PLUGIN_GLOBALS = new Set([
  "$castRay",
  "$createCharacter",
  "$httpRequest",
  "$linkParticleSystem",
  "$particleSystem",
  "$rezObjectWithParams",
  "$setCameraParams",
  "$setGltfOverrides",
  "$setPrimParams",
  "$updateCharacter",
])
const OMIT_GLOBALS = new Set<string>(["dangerouslyexecuterequiredmodule"])

/** Escape MDX syntax outside inline code spans, where backslashes would render literally. */
function escapeMdx(s: string): string {
  return s
    .split(/(`[^`]*`)/)
    .map((part) => (part.startsWith("`") ? part : escapeMdxText(part)))
    .join("")
}

function escapeMdxText(s: string): string {
  return s
    .replace(/</g, "\\<")
    .replace(/>/g, "\\>")
    .replace(/\{/g, "\\{")
    .replace(/\}/g, "\\}")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]")
}

function buildSignature(fn: FunctionDeclaration): string {
  const name = fn.getName()!
  const typeParams = fn.getTypeParameters()

  const typeParamStr =
    typeParams.length > 0 ? `<${typeParams.map((tp) => tp.getText()).join(", ")}>` : ""

  const params = fn.getParameters().map((p) => {
    const paramName = (p.isRestParameter() ? "..." : "") + p.getName()
    const optional = p.hasQuestionToken() ? "?" : ""
    const type = p.getTypeNode()?.getText() ?? "unknown"

    return `${paramName}${optional}: ${type}`
  })

  const returnType = fn.getReturnTypeNode()?.getText() ?? "void"

  return `function ${name}${typeParamStr}(${params.join(", ")}): ${returnType}`
}

function extractJsDoc(fn: FunctionDeclaration): { jsdoc: string; deprecated: string | null } {
  let jsdoc = ""
  let deprecated: string | null = null

  for (const doc of fn.getJsDocs()) {
    for (const tag of doc.getTags()) {
      if (tag.getTagName() === "deprecated") {
        deprecated = tag.getCommentText()?.trim() || "This function is deprecated."
      }
    }

    const comment = doc.getCommentText()?.trim()

    if (comment && !jsdoc) {
      jsdoc = escapeMdx(comment)
    }
  }

  return { jsdoc, deprecated }
}

interface GlobalFunction {
  name: string
  signature: string
  jsdoc: string
  deprecated: string | null
}

function renderFunctions(fns: GlobalFunction[]): string[] {
  const lines: string[] = []

  for (const fn of fns) {
    lines.push(fn.deprecated ? `### ~~\`${fn.name}\`~~` : `### \`${fn.name}\``)
    lines.push(``)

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
  }

  return lines
}

function generateMdx(
  luaFns: GlobalFunction[],
  sluaFns: GlobalFunction[],
  pluginFns: GlobalFunction[],
): string {
  const lines: string[] = []

  lines.push(`---`)
  lines.push(`title: Global Functions`)
  lines.push(`description: Lua and SLua global functions`)
  lines.push(`---`)
  lines.push(``)
  lines.push(`## Lua standard globals`)
  lines.push(``)
  lines.push(`Standard Lua functions available in the SLua runtime:`)
  lines.push(``)
  lines.push(...renderFunctions(luaFns))
  lines.push(`## SLua-specific globals`)
  lines.push(``)
  lines.push(...renderFunctions(sluaFns))
  lines.push(`## Plugin globals`)
  lines.push(``)
  lines.push(
    `These globals come from the [transpiler plugin](/docs/slua/transpiler-plugin), not the SLua runtime.`,
  )
  lines.push(``)
  lines.push(...renderFunctions(pluginFns))

  return lines.join("\n")
}

// Main
const project = new Project({ compilerOptions: { strict: true } })
const sourceFile = project.addSourceFileAtPath(TYPES_FILE)

const allFunctions = sourceFile.getFunctions()

const luaFns: GlobalFunction[] = []
const sluaFns: GlobalFunction[] = []
const pluginFns: GlobalFunction[] = []

for (const fn of allFunctions) {
  const name = fn.getName()

  if (!name || OMIT_GLOBALS.has(name)) {
    continue
  }

  const signature = buildSignature(fn)
  const { jsdoc, deprecated } = extractJsDoc(fn)
  const entry: GlobalFunction = { name, signature, jsdoc, deprecated }

  if (SLUA_GLOBALS.has(name)) {
    sluaFns.push(entry)
  } else if (PLUGIN_GLOBALS.has(name)) {
    pluginFns.push(entry)
  } else {
    luaFns.push(entry)
  }
}

// Sort alphabetically
luaFns.sort((a, b) => a.name.localeCompare(b.name))
sluaFns.sort((a, b) => a.name.localeCompare(b.name))
pluginFns.sort((a, b) => a.name.localeCompare(b.name))

console.log(
  `Parsed ${luaFns.length} Lua standard globals, ${sluaFns.length} SLua-specific globals, and ${pluginFns.length} plugin globals`,
)

const mdx = generateMdx(luaFns, sluaFns, pluginFns)

writeFileSync(OUTPUT_FILE, mdx)

console.log(`Generated ${OUTPUT_FILE}`)
