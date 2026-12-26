import type { Extras } from "../prompts.js"
import { VERSIONS } from "./versions.js"

export const GITIGNORE = `node_modules/
dist/
out/
.slua/
`

export const VSCODE_SETTINGS = `{
  "files.associations": {
    "*.slua": "lua"
  },
  "editor.formatOnSave": true,
  "editor.formatOnSaveMode": "file",
  "editor.codeActionsOnSave": {
    "source.fixAll.oxc": "explicit"
  },
  "[typescript]": {
    "editor.defaultFormatter": "oxc.oxc-vscode"
  }
}
`

export const VSCODE_EXTENSIONS = `{
  "recommendations": ["oxc.oxc-vscode"]
}
`

export const EDITORCONFIG = `root = true

[*]
indent_style = space
indent_size = 2
end_of_line = lf
insert_final_newline = true
trim_trailing_whitespace = true
`

export function templateDependencies(extras: Extras) {
  const devDependencies: Record<string, string> = {
    "@gwigz/slua-tstl-plugin": VERSIONS["@gwigz/slua-tstl-plugin"],
    "@gwigz/slua-types": VERSIONS["@gwigz/slua-types"],
    "@gwigz/slua-viewer-client": VERSIONS["@gwigz/slua-viewer-client"],
    "@gwigz/tstl-bundle-flatten": VERSIONS["@gwigz/tstl-bundle-flatten"],
    "@typescript-to-lua/language-extensions": VERSIONS["@typescript-to-lua/language-extensions"],
    "darklua-wasm": VERSIONS["darklua-wasm"],
    typescript: VERSIONS["typescript"],
    "typescript-to-lua": VERSIONS["typescript-to-lua"],
  }

  if (extras.jsx) {
    devDependencies["@gwigz/jsx-inline"] = VERSIONS["@gwigz/jsx-inline"]
  }

  if (extras.stylua) {
    devDependencies["@johnnymorganz/stylua-bin"] = VERSIONS["@johnnymorganz/stylua-bin"]
  }

  if (extras.linting) {
    devDependencies["@gwigz/slua-oxlint-config"] = VERSIONS["@gwigz/slua-oxlint-config"]
    devDependencies["oxlint"] = VERSIONS["oxlint"]
    devDependencies["oxlint-plugin-eslint"] = VERSIONS["oxlint-plugin-eslint"]
    devDependencies["oxlint-tsgolint"] = VERSIONS["oxlint-tsgolint"]
  }

  if (extras.formatting) {
    devDependencies["oxfmt"] = VERSIONS["oxfmt"]
  }

  return devDependencies
}

export function templateCompilerOptions(extras: Extras, rootDir: string) {
  const compilerOptions: Record<string, unknown> = {
    target: "ESNext",
    module: "ESNext",
    moduleResolution: "bundler",
    strict: true,
    moduleDetection: "force",
    skipLibCheck: true,
    // Lets @gwigz/slua-viewer-client report compile errors against these
    // sources rather than the generated Lua
    sourceMap: true,
    lib: ["ESNext"],
    types: ["@typescript-to-lua/language-extensions", "@gwigz/slua-types"],
    rootDir,
    // Matches what "slua-viewer link" records, so the session started by
    // "dev" resolves the target its watch build writes.
    outDir: "dist",
  }

  if (extras.jsx) {
    compilerOptions.jsx = "react"
    compilerOptions.jsxFactory = "h"
    compilerOptions.jsxFragmentFactory = "Fragment"
  }

  return compilerOptions
}

export function addEditorFiles(files: Record<string, string>, extras: Extras) {
  files[".vscode/settings.json"] = VSCODE_SETTINGS

  if (extras.linting || extras.formatting) {
    files[".vscode/extensions.json"] = VSCODE_EXTENSIONS
  }

  files[".gitignore"] = GITIGNORE
  files[".editorconfig"] = EDITORCONFIG
}
