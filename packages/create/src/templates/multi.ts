import type { ProjectOptions } from "../prompts.js"
import { formatJson, sortKeys } from "../utils.js"
import { VERSIONS } from "./versions.js"
import { addEditorFiles, templateCompilerOptions, templateDependencies } from "./common.js"
import {
  mainTsContent,
  buildTsContent,
  moduleDefine,
  vendoredModuleFiles,
  oxlintrcContent,
  oxfmtrcContent,
} from "./snippets.js"

export function generateMultiTemplate(options: ProjectOptions): Record<string, string> {
  const { extras, projectName, packageManager } = options
  const ext = extras.jsx ? "tsx" : "ts"
  const isBun = packageManager === "bun"
  const run = isBun ? "bun" : "npx tsx"
  const files: Record<string, string> = {}

  // package.json

  const devDependencies = templateDependencies(extras)

  devDependencies["@types/node"] = VERSIONS["@types/node"]

  if (!isBun) {
    devDependencies["tsx"] = VERSIONS["tsx"]
  }

  const scripts: Record<string, string> = {
    build: `${run} build.ts`,
    // One command to learn: the session runs the watch build, pushes what it
    // produces and tails the script's output, in one terminal.
    dev: `slua-viewer connect --exec "${run} build.ts --watch"`,
    "build:watch": `${run} build.ts --watch`,
  }

  if (extras.linting) {
    scripts.lint = "oxlint --type-aware"
  }

  if (extras.formatting) {
    scripts.fmt = "oxfmt --write ."
  }

  const pkg: Record<string, unknown> = {
    name: projectName,
    private: true,
    type: "module",
    scripts,
    devDependencies: sortKeys(devDependencies),
  }

  if (extras.stylua) {
    pkg.trustedDependencies = ["@johnnymorganz/stylua-bin"]
  }

  files["package.json"] = formatJson(pkg)

  // tsconfig.json

  const compilerOptions = templateCompilerOptions(extras, "src")

  const includes: string[] = ["src"]

  const pluginEntry: Record<string, unknown> = { name: "@gwigz/slua-tstl-plugin", optimize: true }
  const define = moduleDefine(extras)

  if (Object.keys(define).length > 0) {
    pluginEntry.define = define
  }

  const luaPlugins: Record<string, unknown>[] = [
    pluginEntry,
    { name: "@gwigz/tstl-bundle-flatten", shake: true },
  ]

  const tsconfig = {
    $schema:
      "https://raw.githubusercontent.com/TypeScriptToLua/TypeScriptToLua/master/tsconfig-schema.json",
    include: includes,
    compilerOptions,
    tstl: {
      extension: "slua",
      luaTarget: "Luau",
      luaLibImport: "inline",
      noImplicitSelf: true,
      noImplicitGlobalVariables: true,
      luaPlugins,
    },
  }

  files["tsconfig.json"] = formatJson(tsconfig)

  // Source files

  files["build.ts"] = buildTsContent(extras, packageManager)
  files[`src/new-script/index.${ext}`] = mainTsContent()

  Object.assign(files, vendoredModuleFiles(extras, "src/modules/"))

  if (extras.linting) {
    // Vendored src/modules/ is module source the user shouldn't have to lint
    files[".oxlintrc.json"] = oxlintrcContent([
      "build.ts",
      ...(extras.config || extras.utilities || extras.yield ? ["src/modules/"] : []),
    ])
  }

  if (extras.formatting) {
    files[".oxfmtrc.json"] = oxfmtrcContent()
  }

  addEditorFiles(files, extras)

  return files
}
