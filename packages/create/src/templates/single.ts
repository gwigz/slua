import type { ProjectOptions } from "../prompts.js"
import { formatJson, sortKeys } from "../utils.js"
import { addEditorFiles, templateCompilerOptions, templateDependencies } from "./common.js"
import {
  mainTsContent,
  moduleDefine,
  moduleFlagsFiles,
  vendoredModuleFiles,
  oxlintrcContent,
  oxfmtrcContent,
} from "./snippets.js"

export function generateSingleTemplate(options: ProjectOptions): Record<string, string> {
  const { extras, projectName } = options
  const ext = extras.jsx ? "tsx" : "ts"
  const files: Record<string, string> = {}

  // package.json
  const devDependencies = templateDependencies(extras)

  const scripts: Record<string, string> = {
    build: "tstl -p tsconfig.json",
    // One command to learn: the session runs the watch build, pushes what it
    // produces and tails the script's output, in one terminal.
    dev: 'slua-viewer connect --exec "tstl -p tsconfig.json --watch"',
    "build:watch": "tstl -p tsconfig.json --watch",
  }

  if (extras.stylua) {
    scripts.format = "stylua --syntax luau dist/"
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
    scripts,
    devDependencies: sortKeys(devDependencies),
  }

  if (extras.stylua) {
    pkg.trustedDependencies = ["@johnnymorganz/stylua-bin"]
  }

  files["package.json"] = formatJson(pkg)

  // tsconfig.json

  const compilerOptions = templateCompilerOptions(extras, ".")

  const pluginEntry: Record<string, unknown> = { name: "@gwigz/slua-tstl-plugin" }
  const define = moduleDefine(extras)

  if (Object.keys(define).length > 0) {
    pluginEntry.define = define
  }

  const luaPlugins: Record<string, unknown>[] = [
    pluginEntry,
    { name: "@gwigz/tstl-bundle-flatten", shake: true },
  ]

  const includes: string[] = [`new-script.${ext}`, ...moduleFlagsFiles(extras, "modules/")]

  const tsconfig = {
    $schema:
      "https://raw.githubusercontent.com/TypeScriptToLua/TypeScriptToLua/master/tsconfig-schema.json",
    compilerOptions,
    tstl: {
      luaTarget: "Luau",
      // "require-minimal" + luaBundle + bundle-flatten emits each used lualib
      // helper exactly once, flattened to the top of the script
      luaLibImport: "require-minimal",
      luaBundle: "new-script.slua",
      luaBundleEntry: `new-script.${ext}`,
      noImplicitSelf: true,
      noImplicitGlobalVariables: true,
      luaPlugins,
      extension: "slua",
    },
    include: includes,
  }

  files["tsconfig.json"] = formatJson(tsconfig)

  // Source files

  files[`new-script.${ext}`] = mainTsContent()

  Object.assign(files, vendoredModuleFiles(extras, "modules/"))

  if (extras.linting) {
    // The vendored modules/ dir sits outside the tsconfig program (only its
    // flags.d.ts files are included), so type-aware lint cannot resolve it.
    files[".oxlintrc.json"] = oxlintrcContent(
      extras.config || extras.utilities || extras.yield ? ["modules/"] : [],
    )
  }

  if (extras.formatting) {
    files[".oxfmtrc.json"] = oxfmtrcContent()
  }

  addEditorFiles(files, extras)

  return files
}
