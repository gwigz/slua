import { describe, it, expect } from "bun:test"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import * as ts from "typescript"
import * as tstl from "typescript-to-lua"
import createPlugin from "../index"
import { createOptimizeTransforms } from "../optimize"
import {
  transpile as transpileSimple,
  transpileFull as transpile,
  transpileOptimized,
  transpileWithDefine,
  transpileWithOptimize,
  emitDiagnostics,
  initFull,
  createFullProgram,
} from "./helpers"

import type { SluaPluginOptions } from "../index"

const TYPES_PATH = resolve(import.meta.dir, "../../../../packages/types/index.d.ts")

const LANG_EXT_PATH = resolve(
  import.meta.dir,
  "../../../../node_modules/@typescript-to-lua/language-extensions/index.d.ts",
)

initFull(readFileSync(TYPES_PATH, "utf-8"), readFileSync(LANG_EXT_PATH, "utf-8"))

// beforeTransform scans source files for ruleset dict keys, so it needs a real program
const emptyProgram = ts.createProgram([], {})

describe("ts-slua plugin", () => {
  it("beforeTransform errors on non-Luau target", () => {
    const diagnostics = createPlugin().beforeTransform!(
      emptyProgram,
      {
        luaTarget: tstl.LuaTarget.Lua53,
        luaLibImport: tstl.LuaLibImportKind.Inline,
      } as tstl.CompilerOptions,
      {} as tstl.EmitHost,
    )

    expect(diagnostics).toHaveLength(1)
    expect((diagnostics as ts.Diagnostic[])[0].messageText).toContain("Luau")
  })

  it("beforeTransform warns when luaLibImport is not inline", () => {
    const diagnostics = createPlugin().beforeTransform!(
      emptyProgram,
      { luaTarget: tstl.LuaTarget.Luau } as tstl.CompilerOptions,
      {} as tstl.EmitHost,
    )

    expect(diagnostics).toHaveLength(1)
    expect((diagnostics as ts.Diagnostic[])[0].category).toBe(ts.DiagnosticCategory.Warning)
    expect((diagnostics as ts.Diagnostic[])[0].messageText).toContain("luaLibImport")
  })

  it("beforeTransform passes with correct config", () => {
    const diagnostics = createPlugin().beforeTransform!(
      emptyProgram,
      {
        luaTarget: tstl.LuaTarget.Luau,
        luaLibImport: tstl.LuaLibImportKind.None,
      } as tstl.CompilerOptions,
      {} as tstl.EmitHost,
    )

    expect(diagnostics).toHaveLength(0)
  })

  it("beforeTransform allows require kinds when bundling with tstl-bundle-flatten", () => {
    for (const luaLibImport of [
      tstl.LuaLibImportKind.Require,
      tstl.LuaLibImportKind.RequireMinimal,
    ]) {
      const diagnostics = createPlugin().beforeTransform!(
        emptyProgram,
        {
          luaTarget: tstl.LuaTarget.Luau,
          luaLibImport,
          luaBundle: "out.slua",
          luaBundleEntry: "main.ts",
          luaPlugins: [{ name: "@gwigz/slua-tstl-plugin" }, { name: "@gwigz/tstl-bundle-flatten" }],
        } as tstl.CompilerOptions,
        {} as tstl.EmitHost,
      )

      expect(diagnostics).toHaveLength(0)
    }
  })

  it("beforeTransform still warns on require-minimal without the flatten plugin", () => {
    const diagnostics = createPlugin().beforeTransform!(
      emptyProgram,
      {
        luaTarget: tstl.LuaTarget.Luau,
        luaLibImport: tstl.LuaLibImportKind.RequireMinimal,
        luaBundle: "out.slua",
        luaBundleEntry: "main.ts",
        luaPlugins: [{ name: "@gwigz/slua-tstl-plugin" }],
      } as tstl.CompilerOptions,
      {} as tstl.EmitHost,
    )

    expect(diagnostics).toHaveLength(1)
    expect((diagnostics as ts.Diagnostic[])[0].code).toBe(90001)
  })

  it("beforeTransform still warns on require-minimal with flatten but no luaBundle", () => {
    const diagnostics = createPlugin().beforeTransform!(
      emptyProgram,
      {
        luaTarget: tstl.LuaTarget.Luau,
        luaLibImport: tstl.LuaLibImportKind.RequireMinimal,
        luaPlugins: [{ name: "@gwigz/slua-tstl-plugin" }, { name: "@gwigz/tstl-bundle-flatten" }],
      } as tstl.CompilerOptions,
      {} as tstl.EmitHost,
    )

    expect(diagnostics).toHaveLength(1)
    expect((diagnostics as ts.Diagnostic[])[0].code).toBe(90001)
  })
})

function lualibReports(
  files: Record<string, string>,
  pluginOptions: SluaPluginOptions = { reportLualib: true },
  options?: tstl.CompilerOptions,
) {
  return emitDiagnostics(files, pluginOptions, options).filter((d) => d.code === 90002)
}

function reportText(diagnostic: ts.Diagnostic) {
  return ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")
}

describe("reportLualib", () => {
  describe("positive cases", () => {
    it("reports each output file's helpers and their dependencies", () => {
      const reports = lualibReports({
        "main.ts": "declare const arr: number[];\narr.splice(0, 1)",
        "clean.ts": "export const x = 1",
      })

      expect(reports).toHaveLength(1)
      expect(reports[0].category).toBe(ts.DiagnosticCategory.Warning)

      const text = reportText(reports[0])

      expect(text).toMatch(/^main\.lua uses 2 lualib helpers\n/)
      expect(text).toContain("\n  __TS__ArraySplice: rebuild the array in a loop instead")
      expect(text).toContain("\n  __TS__CountVarargs: pulled in by the helpers above")
      expect(text).not.toContain("clean.lua")
    })

    it("points helpers at native alternatives", () => {
      const reports = lualibReports({
        "main.ts": "declare const arr: number[];\nconst i = arr.indexOf(1, 2)",
      })

      expect(reportText(reports[0])).toMatch(/__TS__ArrayIndexOf: .*`table\.find`/)
    })

    it("reports a bundle once, naming the modules that use each helper", () => {
      const reports = lualibReports(
        {
          "main.ts": 'import { reset } from "./mod"\nreset()',
          "mod.ts": "const arr: number[] = []\nexport function reset() { arr.splice(0, 1) }",
        },
        { reportLualib: true },
        { luaBundle: "out.lua", luaBundleEntry: "main.ts" },
      )

      expect(reports).toHaveLength(1)

      const text = reportText(reports[0])

      expect(text).toMatch(/^out\.lua uses 2 lualib helpers\n/)
      expect(text).toContain("__TS__ArraySplice (mod.ts): ")
      expect(text).not.toContain("main.ts")
    })
  })

  describe("negative cases", () => {
    it("reports nothing without the option", () => {
      const reports = lualibReports(
        { "main.ts": "declare const arr: number[];\narr.splice(0, 1)" },
        {},
      )

      expect(reports).toHaveLength(0)
    })

    it("skips output files without helpers", () => {
      const reports = lualibReports({ "main.ts": "export const x = [1, 2].length" })

      expect(reports).toHaveLength(0)
    })

    it("drops a hint once its optimize flag is on", () => {
      // Two filter calls keep the shared helper even with the flag on
      const files = {
        "main.ts":
          "declare const arr: number[];\nconst a = arr.filter(x => x > 0);\nconst b = arr.filter(x => x < 9)",
      }

      expect(reportText(lualibReports(files)[0])).toContain("`filter` optimize flag")

      const withFlag = lualibReports(files, { reportLualib: true, optimize: { filter: true } })

      expect(reportText(withFlag[0])).toMatch(/\n {2}__TS__ArrayFilter$/)
    })

    it("drops the tableClear hint once the flag is on", () => {
      // `arr.length = 1` still needs the helper with the flag on
      const files = { "main.ts": "declare const arr: number[];\narr.length = 1" }

      expect(reportText(lualibReports(files)[0])).toMatch(
        /__TS__ArraySetLength: the `tableClear` optimize flag compiles `arr\.length = 0` to `table\.clear\(arr\)`/,
      )

      const withFlag = lualibReports(files, { reportLualib: true, optimize: { tableClear: true } })

      expect(reportText(withFlag[0])).toMatch(/\n {2}__TS__ArraySetLength$/)
    })
  })
})

describe("transpilation output", () => {
  it("does not inject self into LLEvents callbacks", () => {
    const lua = transpile(`
      LLEvents.on("touch_start", function(events) {
        ll.Say(0, "touched")
      })
    `)

    expect(lua).toContain("LLEvents:on")
    expect(lua).not.toMatch(/function\(self/)
  })

  it("does not inject self into LLTimers callbacks", () => {
    const lua = transpile(`
      LLTimers.every(10, function(scheduled, interval) {
        ll.Say(0, "tick")
      })
    `)

    expect(lua).toContain("LLTimers:every")
    expect(lua).not.toMatch(/function\(self/)
  })
})

describe("if-expression parentheses", () => {
  const conditional = (expression: string) =>
    transpileSimple(
      `declare const ok: boolean, n: number, a: number[], b: number[], f: () => number, g: () => number;\nexport const x = ${expression}`,
    )

  it("parenthesizes a left operand", () => {
    expect(conditional("(ok ? 1 : 2) + n")).toContain("(if ok then 1 else 2) + n")
  })

  it("parenthesizes an operand with more after it", () => {
    expect(conditional("n + (ok ? 1 : 2) + n")).toContain("n + (if ok then 1 else 2) + n")
  })

  it("parenthesizes a unary operand", () => {
    expect(conditional("-(ok ? 1 : 2) * n")).toContain("-(if ok then 1 else 2) * n")
  })

  it("parenthesizes an indexed table", () => {
    expect(conditional("(ok ? a : b)[0]")).toContain("(if ok then a else b)[1]")
  })

  it("parenthesizes a callee", () => {
    expect(conditional("(ok ? f : g)()")).toContain("(if ok then f else g)()")
  })

  it("leaves a whole right-hand side bare", () => {
    expect(conditional("ok ? 1 : 2")).toContain("x = if ok then 1 else 2")
  })
})

describe("double negation", () => {
  const declarations = `
    const enum Row { Start = -380, End = 380 }
    declare let n: number
    declare const o: { v: number }
  `

  const negated = (expression: string) =>
    transpileSimple(`${declarations}\nexport const x = ${expression}`)

  it("parenthesizes a negative const enum member", () => {
    expect(negated("-Row.Start")).toContain("x = -(-380)\n")
  })

  it("sees through brackets and casts", () => {
    expect(negated("-(Row.Start)")).toContain("x = -(-380)\n")
    expect(negated("-(Row.Start as number)")).toContain("x = -(-380)\n")
    expect(negated("-Row.Start!")).toContain("x = -(-380)\n")
    expect(negated('-Row["Start"]')).toContain("x = -(-380)\n")
  })

  it("parenthesizes nested minus signs", () => {
    expect(negated("-(-n)")).toContain("x = -(-n)\n")
    expect(negated("- - -n")).toContain("x = -(-(-n))\n")
    expect(negated("-(-5)")).toContain("x = -(-5)\n")
  })

  it("parenthesizes a negative infinity", () => {
    expect(negated("-Number.NEGATIVE_INFINITY")).toContain("x = -(-math.huge)\n")
  })

  it("parenthesizes a power with a negative base", () => {
    expect(negated("-(Row.Start ** 2)")).toMatch(/x = -\(.*380.*\^ 2\)\n/)
  })

  it("parenthesizes a negative define", () => {
    const lua = transpileWithDefine("declare const OFFSET: number\nexport const x = -OFFSET", {
      OFFSET: -380,
    })

    expect(lua).toContain("x = -(-380)\n")
  })

  it("keeps the code after it on the line", () => {
    expect(negated("n > 0 ? -Row.Start : 1")).toContain("x = if n > 0 then -(-380) else 1\n")
    expect(negated("[-Row.Start, 1]")).toContain("x = {-(-380), 1}\n")
  })

  it("covers the right-hand side of an assignment", () => {
    const code = `${declarations}\nn -= -Row.Start\no.v += -Row.Start`

    expect(transpileSimple(code)).toContain("n = n - -(-380)\no.v = o.v + -(-380)\n")
    expect(transpileOptimized(code)).toContain("n -= -(-380)\no.v = o.v + -(-380)\n")
  })

  it("leaves other minus signs bare", () => {
    expect(negated("-Row.End")).toContain("x = -380\n")
    expect(negated("n - -n")).toContain("x = n - -n\n")
    expect(negated("n - Row.Start")).toContain("x = n - -380\n")
    expect(negated("-(-n + 1)")).toContain("x = -(-n + 1)\n")
  })
})

describe("bit32 library", () => {
  // `main` holds the script's own diagnostics, `lua` its output
  const compile = (code: string) => {
    const result = tstl.transpileVirtualProject(
      { "main.ts": code, "slua.d.ts": readFileSync(TYPES_PATH, "utf-8") },
      {
        luaTarget: tstl.LuaTarget.Luau,
        luaLibImport: tstl.LuaLibImportKind.Inline,
        noImplicitSelf: true,
        noHeader: true,
        lib: ["lib.esnext.d.ts"],
        types: ["@typescript-to-lua/language-extensions"],
        luaPlugins: [{ plugin: createPlugin() as tstl.Plugin }],
      },
    )

    return {
      main: result.diagnostics
        .filter((diagnostic) => diagnostic.file?.fileName === "main.ts")
        .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")),
      lua: result.transpiledFiles.find((file) => file.outPath === "main.lua")?.lua,
    }
  }

  it("calls the library directly", () => {
    const { main, lua } = compile("print(bit32.countrz(8))")

    expect(main).toEqual([])
    expect(lua).toBe("print(bit32.countrz(8))\n")
  })

  it("reads the library as a value", () => {
    const { main, lua } = compile(`print(bit32["band"](1, 3))\nprint(bit32)`)

    expect(main).toEqual([])
    expect(lua).toBe("print(bit32.band(1, 3))\nprint(bit32)\n")
  })

  it("leaves a script's own bit32 renamed", () => {
    const { main, lua } = compile(`
      export {}
      function read(bit32: { size: number }, mask: number) { return bit32.size & mask }
      print(read({ size: 3 }, 1))
    `)

    expect(main).toEqual([])
    expect(lua).toContain("return bit32.band(____bit32.size, mask)")
  })

  it("compiles every other global the types declare", () => {
    const types = ts.createSourceFile(
      "slua.d.ts",
      readFileSync(TYPES_PATH, "utf-8"),
      ts.ScriptTarget.Latest,
    )

    const names = types.statements.flatMap((statement) => {
      if (ts.isVariableStatement(statement)) {
        return statement.declarationList.declarations.map(
          (declaration) => (declaration.name as ts.Identifier).text,
        )
      }

      return (ts.isFunctionDeclaration(statement) || ts.isModuleDeclaration(statement)) &&
        statement.name
        ? [statement.name.text]
        : []
    })

    // The `$` helpers only exist at compile time, so using one as a value is an error
    const globals = names.filter((name) => !name.startsWith("$"))
    const { main } = compile(`export {}\n${globals.map((name) => `print(${name})`).join("\n")}`)

    expect(globals).toContain("bit32")
    expect(main.filter((message) => message.includes("Invalid ambient identifier"))).toEqual([])
  })
})

describe("flat string concatenation", () => {
  const prelude =
    "declare const a: string, b: string, c: string, d: string, n: number, m: number, ok: boolean, o: object, f: (s: string) => void;\n"

  const plain = (code: string) => transpileSimple(prelude + code)
  const optimized = (code: string) => transpileOptimized(prelude + code)

  it("flattens a template literal on the default path", () => {
    expect(plain("export const x = `x=${n},${a},${o},${m}!`")).toContain(
      'x = "x=" .. tostring(n) .. "," .. a .. "," .. tostring(o) .. "," .. tostring(m) .. "!"',
    )
  })

  it("flattens a template literal on the numericConcat path", () => {
    expect(optimized("export const x = `x=${n},${a},${o},${m}!`")).toContain(
      'x = "x=" .. n .. "," .. a .. "," .. tostring(o) .. "," .. m .. "!"',
    )
  })

  it("flattens a + chain", () => {
    expect(plain("export const x = a + b + c")).toContain("x = a .. b .. c\n")
  })

  it("flattens a + chain with numbers", () => {
    expect(plain("export const x = a + n + m")).toContain("x = a .. tostring(n) .. tostring(m)\n")
  })

  it("flattens a chain that nests on both sides", () => {
    expect(plain("export const x = a + (b + c) + d")).toContain("x = a .. b .. c .. d\n")
    expect(plain("export const x = (a + b) + (c + d)")).toContain("x = a .. b .. c .. d\n")
  })

  it("flattens a chain in a call argument", () => {
    expect(plain("f(a + b + c)")).toContain("f(a .. b .. c)")
  })

  it("flattens a template inside a template", () => {
    expect(plain("export const x = `<${`${a}-${b}`}>${c}`")).toContain(
      'x = "<" .. a .. "-" .. b .. ">" .. c\n',
    )
  })

  it("leaves numeric addition inside a chain alone", () => {
    expect(plain("export const x = a + (n + m) + b")).toContain("x = a .. tostring(n + m) .. b\n")
    expect(plain("export const x = n + m + a")).toContain("x = tostring(n + m) .. a\n")
    expect(optimized("export const x = `s${n + m}!`")).toContain('x = "s" .. n + m .. "!"\n')
  })

  it("keeps parentheses around lower-precedence operands", () => {
    expect(plain("export const x = a + (b || c) + d")).toContain("x = a .. (b or c) .. d\n")
    expect(plain("export const x = `${ok ? a : b}|${c}`")).toContain(
      'x = (if ok then a else b) .. "|" .. c\n',
    )
  })

  it("keeps parentheses around a chain used as an operand", () => {
    expect(plain("export const x = (a + b + c).length")).toContain("x = #(a .. b .. c)\n")
  })

  it("leaves LuaConcat extension calls grouped as written", () => {
    const lua = transpile(`
      declare interface Rope { readonly rope: true }
      declare const join: LuaConcat<Rope, Rope, Rope>
      declare const show: LuaConcat<Rope, Rope, string>
      declare const prepend: LuaConcat<string, Rope, Rope>
      declare const p: Rope, q: Rope, r: Rope
      declare const s: string, t: string
      export const x1 = join(join(p, q), r)
      export const x2 = show(p, q) + "!" + s
      export const x3 = \`\${show(p, q)}!\${s}\`
      export const x4 = prepend(s + t + "!", r)
    `)

    expect(lua).toContain("x1 = (p .. q) .. r\n")
    expect(lua).toContain('x2 = (p .. q) .. "!" .. s\n')
    expect(lua).toContain('x3 = (p .. q) .. "!" .. s\n')
    expect(lua).toContain('x4 = (s .. t .. "!") .. r\n')
  })

  it.each([
    ["default", {}],
    ["numericConcat", { optimize: { numericConcat: true } }],
  ] as [string, SluaPluginOptions][])(
    "keeps operands mapped to their source lines (%s)",
    (_, pluginOptions) => {
      const source = [
        "declare const alpha: string, beta: string, gamma: string",
        "export const joined = alpha +",
        "  beta +",
        "  gamma",
        "export const quoted = `[${alpha}",
        "${beta}]`",
      ].join("\n")

      const { transpiledFiles } = tstl.transpileVirtualProject(
        { "main.ts": source },
        {
          luaTarget: tstl.LuaTarget.Luau,
          luaLibImport: tstl.LuaLibImportKind.None,
          noHeader: true,
          sourceMap: true,
          luaPlugins: [{ plugin: createPlugin(pluginOptions) as tstl.Plugin }],
        },
      )

      const file = transpiledFiles.find((f) => f.lua !== undefined)!
      const lines = file.lua!.split("\n")
      const mappings = decodeMappings(JSON.parse(file.luaSourceMap!).mappings)

      const sourceLineOf = (generated: string, token: string) => {
        const line = lines.findIndex((l) => l.includes(generated))
        const column = lines[line].indexOf(token, lines[line].indexOf("="))

        return mappings[line]?.find((segment) => segment.column === column)?.sourceLine
      }

      expect(lines).toContain("____exports.joined = alpha .. beta .. gamma")
      expect(sourceLineOf("joined", "alpha")).toBe(1)
      expect(sourceLineOf("joined", "beta")).toBe(2)
      expect(sourceLineOf("joined", "gamma")).toBe(3)
      expect(sourceLineOf("quoted", "alpha")).toBe(4)
      expect(sourceLineOf("quoted", "beta")).toBe(5)
    },
  )
})

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

/** Decode source map `mappings` into segments per generated line (0-based). */
function decodeMappings(mappings: string) {
  const result: { column: number; sourceLine: number }[][] = []

  let sourceLine = 0

  for (const line of mappings.split(";")) {
    const segments: { column: number; sourceLine: number }[] = []

    let column = 0

    for (const segment of line.split(",").filter((s) => s.length > 0)) {
      const fields: number[] = []

      let value = 0
      let shift = 0

      for (const char of segment) {
        const digit = BASE64.indexOf(char)

        value += (digit & 31) << shift
        shift += 5

        if ((digit & 32) === 0) {
          fields.push(value & 1 ? -(value >> 1) : value >> 1)
          value = 0
          shift = 0
        }
      }

      column += fields[0]

      if (fields.length >= 4) {
        sourceLine += fields[2]
        segments.push({ column, sourceLine })
      }
    }

    result.push(segments)
  }

  return result
}

describe("floor division", () => {
  it("translates Math.floor(a / b) to floor division operator", () => {
    const lua = transpileSimple("declare const a: number, b: number;\nconst x = Math.floor(a / b)")

    expect(lua).toContain("a // b")
    expect(lua).not.toContain("math.floor")
  })

  it("handles literal operands", () => {
    const lua = transpileSimple("const x = Math.floor(10 / 3)")

    expect(lua).toContain("10 // 3")
  })

  it("does not transform Math.floor with non-division argument", () => {
    const lua = transpileSimple("declare const a: number;\nconst x = Math.floor(a)")

    expect(lua).not.toContain("//")
    expect(lua).toContain("math.floor(a)")
  })

  it("does not transform Math.floor with complex non-division expression", () => {
    const lua = transpileSimple("declare const a: number, b: number;\nconst x = Math.floor(a + b)")

    expect(lua).not.toContain("//")
    expect(lua).toContain("math.floor")
  })
})

describe("bitwise operators", () => {
  it("translates & to bit32.band", () => {
    const lua = transpileSimple("const x = (1 as number) & (2 as number)")

    expect(lua).toContain("bit32.band(1, 2)")
  })

  it("translates | to bit32.bor", () => {
    const lua = transpileSimple("const x = (1 as number) | (2 as number)")

    expect(lua).toContain("bit32.bor(1, 2)")
  })

  it("translates ^ to bit32.bxor", () => {
    const lua = transpileSimple("const x = (1 as number) ^ (2 as number)")

    expect(lua).toContain("bit32.bxor(1, 2)")
  })

  it("translates << to bit32.lshift", () => {
    const lua = transpileSimple("const x = (1 as number) << (2 as number)")

    expect(lua).toContain("bit32.lshift(1, 2)")
  })

  it("translates >> to bit32.arshift", () => {
    const lua = transpileSimple("const x = (1 as number) >> (2 as number)")

    expect(lua).toContain("bit32.arshift(1, 2)")
  })

  it("translates >>> to bit32.rshift", () => {
    const lua = transpileSimple("const x = (1 as number) >>> (2 as number)")

    expect(lua).toContain("bit32.rshift(1, 2)")
  })

  it("translates ~ to bit32.bnot", () => {
    const lua = transpileSimple("const x = ~(1 as number)")

    expect(lua).toContain("bit32.bnot(1)")
  })

  describe("btest optimization", () => {
    it("translates (a & b) !== 0 to bit32.btest", () => {
      const lua = transpileSimple("declare const a: number, b: number;\nconst x = (a & b) !== 0")

      expect(lua).toContain("bit32.btest(a, b)")
      expect(lua).not.toContain("bit32.band")
    })

    it("translates (a & b) != 0 to bit32.btest", () => {
      const lua = transpileSimple("declare const a: number, b: number;\nconst x = (a & b) != 0")

      expect(lua).toContain("bit32.btest(a, b)")
    })

    it("translates (a & b) === 0 to not bit32.btest", () => {
      const lua = transpileSimple("declare const a: number, b: number;\nconst x = (a & b) === 0")

      expect(lua).toContain("not bit32.btest(a, b)")
    })

    it("translates (a & b) == 0 to not bit32.btest", () => {
      const lua = transpileSimple("declare const a: number, b: number;\nconst x = (a & b) == 0")

      expect(lua).toContain("not bit32.btest(a, b)")
    })

    it("translates 0 !== (a & b) to bit32.btest (flipped)", () => {
      const lua = transpileSimple("declare const a: number, b: number;\nconst x = 0 !== (a & b)")

      expect(lua).toContain("bit32.btest(a, b)")
    })
  })

  it("handles compound expressions: (a & b) | c", () => {
    const lua = transpileSimple(
      "declare const a: number, b: number, c: number;\nconst x = (a & b) | c",
    )

    expect(lua).toContain("bit32.bor(")
    expect(lua).toContain("bit32.band(a, b)")
    expect(lua).toMatch(/bit32\.bor\(\s*bit32\.band\(a, b\)/)
  })

  describe("compound bitwise assignments", () => {
    it("translates &= to bit32.band", () => {
      const lua = transpileSimple("declare let a: number; a &= 3")

      expect(lua).toContain("bit32.band(a, 3)")
    })

    it("translates |= to bit32.bor", () => {
      const lua = transpileSimple("declare let a: number; a |= 3")

      expect(lua).toContain("bit32.bor(a, 3)")
    })

    it("translates ^= to bit32.bxor", () => {
      const lua = transpileSimple("declare let a: number; a ^= 3")

      expect(lua).toContain("bit32.bxor(a, 3)")
    })

    it("translates <<= to bit32.lshift", () => {
      const lua = transpileSimple("declare let a: number; a <<= 3")

      expect(lua).toContain("bit32.lshift(a, 3)")
    })

    it("translates >>= to bit32.arshift", () => {
      const lua = transpileSimple("declare let a: number; a >>= 3")

      expect(lua).toContain("bit32.arshift(a, 3)")
    })

    it("translates >>>= to bit32.rshift", () => {
      const lua = transpileSimple("declare let a: number; a >>>= 3")

      expect(lua).toContain("bit32.rshift(a, 3)")
    })

    it("evaluates a computed target once", () => {
      const lua = transpileSimple(`
        declare const arr: number[]
        declare function idx(): number
        arr[idx()] |= 4
        const result = (arr[idx()] <<= 1)
      `)

      expect(lua.match(/idx\(\)/g)).toHaveLength(2)
    })

    it("leaves a plain target uncached", () => {
      const lua = transpileSimple(
        "declare const flags: number[]; declare const i: number; flags[i] |= 4",
      )

      expect(lua).toContain("flags[i + 1] = bit32.bor(flags[i + 1], 4)")
    })

    it("handles property access LHS", () => {
      const lua = transpileSimple("declare let obj: {prop: number}; obj.prop &= 3")

      expect(lua).toContain("bit32.band(")
      expect(lua).not.toMatch(/\s&\s/)
    })
  })

  it("does not affect non-bitwise binary operators", () => {
    const lua = transpileSimple("const x = 1 + 2")

    expect(lua).toContain("1 + 2")
    expect(lua).not.toContain("bit32")
  })

  it("does not affect non-bitwise unary operators", () => {
    const lua = transpileSimple("const x = -(1 as number)")

    expect(lua).toContain("-1")
    expect(lua).not.toContain("bit32")
  })
})

describe("bitwise constant folding", () => {
  it("folds two-operand OR to a single number", () => {
    const lua = transpileOptimized("const x = (2 as number) | (4 as number)")

    expect(lua).toContain("6")
    expect(lua).not.toContain("bit32.bor")
  })

  it("folds three-operand OR chain", () => {
    const lua = transpileOptimized("const x = (1 as number) | (2 as number) | (4 as number)")

    expect(lua).toContain("7")
    expect(lua).not.toContain("bit32")
  })

  it("folds mixed operators", () => {
    const lua = transpileOptimized(
      "const x = ((0xFF as number) & (0x0F as number)) | (0x100 as number)",
    )

    expect(lua).toContain("271")
    expect(lua).not.toContain("bit32")
  })

  it("folds bitwise NOT of constant", () => {
    const lua = transpileOptimized("const x = ~(0 as number)")

    expect(lua).toContain("4294967295")
    expect(lua).not.toContain("bit32.bnot")
  })

  it("folds shift operators", () => {
    const lua = transpileOptimized("const x = (1 as number) << (8 as number)")

    expect(lua).toContain("256")
    expect(lua).not.toContain("bit32.lshift")
  })

  it("does not fold when operands are non-constant", () => {
    const lua = transpileOptimized("declare const a: number;\nconst x = a | (2 as number)")

    expect(lua).toContain("bit32.bor")
  })

  it("does not fold without optimize flag", () => {
    const lua = transpileSimple("const x = (2 as number) | (4 as number)")

    expect(lua).toContain("bit32.bor(2, 4)")
  })

  it("leaves strings and decimals that match a folded value alone", () => {
    const lua = transpileOptimized(
      'const label = "3"\nconst flags = (1 as number) | (2 as number)\nconst x = 3.25',
    )

    expect(lua).toContain('label = "3"')
    expect(lua).toContain("flags = 3")
    expect(lua).toContain("x = 3.25")
    expect(lua).not.toContain("--[[")
  })

  it("leaves shifts of 32 or more to bit32", () => {
    const lua = transpileOptimized(
      "const a = (1 as number) << (32 as number)\nconst b = (0xff as number) >>> (32 as number)",
    )

    expect(lua).toContain("bit32.lshift(1, 32)")
    expect(lua).toContain("bit32.rshift(255, 32)")
  })

  it("folds identifiers with numeric literal types", () => {
    const lua = transpileOptimized(
      "declare const MASK_A: 256;\ndeclare const MASK_B: 1;\ndeclare const MASK_C: 2;\nconst x = MASK_A | MASK_B | MASK_C",
    )

    expect(lua).toContain("259")
    expect(lua).not.toContain("bit32")
  })

  it("does not fold identifiers typed as plain number", () => {
    const lua = transpileOptimized(
      "declare const MASK_A: number;\ndeclare const MASK_B: number;\nconst x = MASK_A | MASK_B",
    )

    expect(lua).toContain("bit32.bor")
  })
})

describe("JSON transforms", () => {
  it("translates JSON.stringify to lljson.encode", () => {
    const lua = transpileSimple("declare const obj: any;\nconst s = JSON.stringify(obj)")

    expect(lua).toContain("lljson.encode(obj)")
    expect(lua).not.toContain("JSON")
  })

  it("translates JSON.parse to lljson.decode", () => {
    const lua = transpileSimple("declare const s: string;\nconst obj = JSON.parse(s)")

    expect(lua).toContain("lljson.decode(s)")
    expect(lua).not.toContain("JSON")
  })
})

function jsonErrors(code: string) {
  return emitDiagnostics({ "main.ts": code }, {}).filter((diagnostic) => diagnostic.code === 90021)
}

describe("JSON transform arguments", () => {
  it("reports a reviver or an indent that lljson can't take", () => {
    const lua = transpileSimple(
      "declare const s: string;\nconst a = JSON.parse(s, (key, value) => value)\nconst b = JSON.stringify({ a: 1 }, null, 2)",
    )

    expect(lua).toContain("lljson.decode(s)")
    expect(lua).toContain("lljson.encode({a = 1})")
    expect(
      jsonErrors(
        "declare const s: string;\nconst a = JSON.parse(s, (key, value) => value)\nconst b = JSON.stringify({ a: 1 }, null, 2)",
      ),
    ).toHaveLength(2)
  })

  it("accepts undefined extra arguments", () => {
    expect(jsonErrors("const b = JSON.stringify({ a: 1 }, undefined)")).toEqual([])
  })
})

describe("base64 transforms", () => {
  it("translates btoa to llbase64.encode", () => {
    const lua = transpileSimple("declare const s: string;\nconst b = btoa(s)")

    expect(lua).toContain("llbase64.encode(s)")
    expect(lua).not.toContain("btoa")
  })

  it("translates atob to llbase64.decode", () => {
    const lua = transpileSimple("declare const b: string;\nconst s = atob(b)")

    expect(lua).toContain("llbase64.decode(b)")
    expect(lua).not.toContain("atob")
  })
})

describe("string ll.* transforms", () => {
  it("translates toUpperCase to ll.ToUpper", () => {
    const lua = transpileSimple('const s = "hello".toUpperCase()')

    expect(lua).toContain("ll.ToUpper")
  })

  it("translates toLowerCase to ll.ToLower", () => {
    const lua = transpileSimple('const s = "HELLO".toLowerCase()')

    expect(lua).toContain("ll.ToLower")
  })

  it("translates trim to ll.StringTrim with STRING_TRIM", () => {
    const lua = transpileSimple("declare const s: string;\nconst x = s.trim()")

    expect(lua).toContain("ll.StringTrim")
    expect(lua).toContain("STRING_TRIM")
  })

  it("translates trimStart to ll.StringTrim with STRING_TRIM_HEAD", () => {
    const lua = transpileSimple(
      "interface String { trimStart(): string; }\ndeclare const s: string;\nconst x = s.trimStart()",
    )

    expect(lua).toContain("ll.StringTrim")
    expect(lua).toContain("STRING_TRIM_HEAD")
  })

  it("translates trimEnd to ll.StringTrim with STRING_TRIM_TAIL", () => {
    const lua = transpileSimple(
      "interface String { trimEnd(): string; }\ndeclare const s: string;\nconst x = s.trimEnd()",
    )

    expect(lua).toContain("ll.StringTrim")
    expect(lua).toContain("STRING_TRIM_TAIL")
  })

  it("translates indexOf (1-arg) to string.find with - 1", () => {
    const lua = transpileSimple('declare const s: string;\nconst i = s.indexOf("x")')

    expect(lua).not.toContain("ll.SubStringIndex")
    // clean literal -> plain-text flag dropped
    expect(lua).toContain('string.find(s, "x")')
    expect(lua).toContain("or 0) - 1")
  })

  it("keeps the plain-text flag for indexOf with a magic-char literal", () => {
    const lua = transpileSimple('declare const s: string;\nconst i = s.indexOf("a.b")')

    expect(lua).toContain('string.find(s, "a.b", 1, true)')
  })

  it("keeps the plain-text flag for indexOf with a variable needle", () => {
    const lua = transpileSimple(
      "declare const s: string;\ndeclare const x: string;\nconst i = s.indexOf(x)",
    )

    expect(lua).toContain("string.find(s, x, 1, true)")
  })

  it("translates indexOf with literal fromIndex to string.find with constant folding", () => {
    const lua = transpileSimple('declare const s: string;\nconst i = s.indexOf("x", 5)')

    expect(lua).not.toContain("ll.SubStringIndex")
    // clean literal -> keep start index, drop the plain-text flag
    expect(lua).toContain('string.find(s, "x", 6)')
    expect(lua).toContain("(string.find(")
    expect(lua).toContain("or 0) - 1")
  })

  it("translates indexOf with expression fromIndex to string.find with + 1", () => {
    const lua = transpileSimple(
      'declare const s: string;\ndeclare const n: number;\nconst i = s.indexOf("x", n)',
    )

    expect(lua).toContain('string.find(s, "x", n + 1)')
    expect(lua).toContain("or 0) - 1")
  })

  it("keeps the plain-text flag for indexOf(magic, fromIndex)", () => {
    const lua = transpileSimple(
      'declare const s: string;\ndeclare const n: number;\nconst i = s.indexOf("a.b", n)',
    )

    expect(lua).toContain('string.find(s, "a.b", n + 1, true)')
  })
})

describe("string Luau stdlib transforms", () => {
  it("translates includes to string.find (clean literal drops plain-text flag)", () => {
    const lua = transpileSimple(
      'interface String { includes(searchString: string): boolean }\ndeclare const s: string;\nconst b = s.includes("x")',
    )

    expect(lua).toContain('string.find(s, "x") ~= nil')
    expect(lua).not.toContain("true")
  })

  it("keeps the plain-text flag for includes with a magic-char literal", () => {
    const lua = transpileSimple(
      'interface String { includes(searchString: string): boolean }\ndeclare const s: string;\nconst b = s.includes("a%b")',
    )

    expect(lua).toContain('string.find(s, "a%b", 1, true) ~= nil')
  })

  it("keeps the plain-text flag for includes with a variable needle", () => {
    const lua = transpileSimple(
      "interface String { includes(searchString: string): boolean }\ndeclare const s: string;\ndeclare const x: string;\nconst b = s.includes(x)",
    )

    expect(lua).toContain("string.find(s, x, 1, true) ~= nil")
  })

  it("translates split(sep) to string.split", () => {
    const lua = transpileSimple(
      'interface String { split(separator: string): string[] }\ndeclare const s: string;\nconst a = s.split(",")',
    )

    expect(lua).toContain("string.split(s,")
  })

  it("does not transform split() with no separator", () => {
    const lua = transpileSimple(
      "interface String { split(separator?: string): string[] }\ndeclare const s: string;\nconst a = s.split()",
    )

    expect(lua).not.toContain("string.split")
  })

  it("translates repeat to string.rep", () => {
    const lua = transpileSimple(
      "interface String { repeat(count: number): string }\ndeclare const s: string;\nconst r = s.repeat(3)",
    )

    expect(lua).toContain("string.rep(s, 3)")
  })

  it("translates startsWith with a literal to string.sub compare", () => {
    const lua = transpileSimple(
      'interface String { startsWith(searchString: string): boolean }\ndeclare const s: string;\nconst b = s.startsWith("pre")',
    )

    expect(lua).toContain('string.sub(s, 1, 3) == "pre"')
    expect(lua).not.toContain("string.find")
  })

  it("uses the literal byte length for startsWith with multi-byte chars", () => {
    const lua = transpileSimple(
      'interface String { startsWith(searchString: string): boolean }\ndeclare const s: string;\nconst b = s.startsWith("é")',
    )

    // assert the literal too, since the length is only correct if TSTL emits it as raw UTF-8
    expect(lua).toContain('string.sub(s, 1, 2) == "é"')
  })

  it("folds startsWith with an empty literal to true", () => {
    const lua = transpileSimple(
      'interface String { startsWith(searchString: string): boolean }\ndeclare const s: string;\nconst b = s.startsWith("")',
    )

    expect(lua).toContain("b = true")
    expect(lua).not.toContain("string.sub")
  })

  it("falls back to string.find == 1 for startsWith with a variable needle", () => {
    const lua = transpileSimple(
      "interface String { startsWith(searchString: string): boolean }\ndeclare const s: string;\ndeclare const x: string;\nconst b = s.startsWith(x)",
    )

    expect(lua).toContain("string.find(s, x, 1, true) == 1")
  })

  it("does not transform startsWith with position argument", () => {
    const lua = transpileSimple(
      'interface String { startsWith(searchString: string, position?: number): boolean }\ndeclare const s: string;\nconst b = s.startsWith("pre", 3)',
    )

    expect(lua).not.toContain("string.find")
    expect(lua).not.toContain("string.sub")
  })

  it("translates endsWith with a literal to string.sub compare", () => {
    const lua = transpileSimple(
      'interface String { endsWith(searchString: string): boolean }\ndeclare const s: string;\nconst b = s.endsWith("ing")',
    )

    expect(lua).toContain('string.sub(s, -3) == "ing"')
  })

  it("folds endsWith with an empty literal to true", () => {
    const lua = transpileSimple(
      'interface String { endsWith(searchString: string): boolean }\ndeclare const s: string;\nconst b = s.endsWith("")',
    )

    expect(lua).toContain("b = true")
    expect(lua).not.toContain("string.sub")
  })

  it("translates endsWith with a variable needle to a native suffix compare", () => {
    const lua = transpileSimple(
      "interface String { endsWith(searchString: string): boolean }\ndeclare const s: string;\ndeclare const x: string;\nconst b = s.endsWith(x)",
    )

    // hoisted temp (single eval), empty guard, native string.sub, no lualib helper
    expect(lua).toContain("= x")
    expect(lua).toMatch(/== "" or string\.sub\(s, -#/)
    expect(lua).not.toContain("__TS__StringEndsWith")
    expect(lua).not.toContain(":endsWith")
  })

  it("translates substring(start) to string.sub with constant folding", () => {
    const lua = transpileSimple("declare const s: string;\nconst x = s.substring(5)")

    expect(lua).toContain("string.sub(s, 6)")
  })

  it("translates substring(start, end) to string.sub with constant folding", () => {
    const lua = transpileSimple("declare const s: string;\nconst x = s.substring(1, 5)")

    expect(lua).toContain("string.sub(s, 2, 5)")
  })

  it("translates substring with expression arg to start + 1", () => {
    const lua = transpileSimple(
      "declare const s: string;\ndeclare const i: number;\nconst x = s.substring(i)",
    )

    expect(lua).toContain("string.sub(s, i + 1)")
  })

  it("leaves replace with a function replacement to the lualib", () => {
    const lua = transpileSimple(
      'declare const s: string;\nconst r = s.replace("x", (match) => match + match)',
    )

    expect(lua).not.toContain("ll.ReplaceSubString")
  })

  it("leaves replace with a RegExp search to TSTL", () => {
    const lua = transpileSimple(
      'declare const s: string;\ndeclare const re: RegExp;\nconst r = s.replace(re, "y")',
    )

    expect(lua).not.toContain("ll.ReplaceSubString")
  })

  it("clamps a negative literal substring start to the beginning", () => {
    const lua = transpileSimple("declare const s: string;\nconst x = s.substring(-3)")

    expect(lua).toContain("string.sub(s, 1)")
  })

  it("swaps literal substring bounds given in reverse", () => {
    const lua = transpileSimple("declare const s: string;\nconst x = s.substring(3, 1)")

    expect(lua).toContain("string.sub(s, 2, 3)")
  })

  it("translates replace to ll.ReplaceSubString with count 1", () => {
    const lua = transpileSimple('declare const s: string;\nconst r = s.replace("old", "new")')

    expect(lua).toContain('ll.ReplaceSubString(s, "old", "new", 1)')
  })

  it("translates replaceAll to ll.ReplaceSubString with count 0", () => {
    const lua = transpileSimple(
      'interface String { replaceAll(searchValue: string, replaceValue: string): string }\ndeclare const s: string;\nconst r = s.replaceAll("old", "new")',
    )

    expect(lua).toContain('ll.ReplaceSubString(s, "old", "new", 0)')
  })
})

describe("ll.* index-semantics", () => {
  it("adjusts literal index args (constant folding)", () => {
    const lua = transpile('const s = ll.GetSubString("hello", 0, 2)')

    expect(lua).toContain("ll.GetSubString")
    expect(lua).toContain('"hello", 1, 3')
  })

  it("adjusts expression index args with + 1", () => {
    const lua = transpile(
      'declare const i: number, j: number;\nconst s = ll.GetSubString("hello", i, j)',
    )

    expect(lua).toContain("i + 1")
    expect(lua).toContain("j + 1")
  })

  it("leaves negative literal index args alone", () => {
    const lua = transpile(
      'const s = ll.GetSubString("hello", 0, -1)\nconst t = ll.GetSubString("hello", 1, -2)',
    )

    expect(lua).toContain('ll.GetSubString("hello", 1, -1)')
    expect(lua).toContain('ll.GetSubString("hello", 2, -2)')
  })

  it("leaves negative constant index args alone", () => {
    const lua = transpile('const END = -1\nconst s = ll.GetSubString("hello", 0, END)')

    expect(lua).toContain('ll.GetSubString("hello", 1, END)')
  })

  it("adjusts index return with nil-safe - 1", () => {
    const lua = transpile("declare const a: list, b: list;\nconst idx = ll.ListFindList(a, b)")

    expect(lua).toContain("ll.ListFindList(a, b)")
    expect(lua).toMatch(/(____tmp_\d+) and \(\1 - 1\)/)
  })

  it("does not adjust non-index function args", () => {
    const lua = transpile('ll.Say(0, "hello")')

    expect(lua).toContain('ll.Say(0, "hello")')
    expect(lua).not.toContain("0 + 1")
    expect(lua).not.toContain("____tmp")
  })

  it("adjusts both args and return (mixed)", () => {
    const lua = transpile(
      "declare const a: list, b: list;\nconst idx = ll.ListFindStrided(a, b, 0, 10, 2)",
    )

    // Start (0->1) and End (10->11) are index args; Stride (2) is not
    expect(lua).toContain("ll.ListFindStrided")
    expect(lua).toMatch(/1,\s*\n\s*11,\s*\n\s*2/)
    // Return is index-return
    expect(lua).toMatch(/(____tmp_\d+) and \(\1 - 1\)/)
  })
})

describe("DetectedEvent.index", () => {
  it("emits obj.index - 1 to convert from 1-based SLua to 0-based TS", () => {
    const lua = transpile(`
      declare const evt: DetectedEvent
      const idx = evt.index
    `)

    expect(lua).toContain("evt.index - 1")
  })

  it("composes correctly with @indexArg (no double offset)", () => {
    const lua = transpile(`
      declare const evt: DetectedEvent
      const name = ll.DetectedName(evt.index)
    `)

    // The -1 and +1 cancel out; optimized to raw property access
    expect(lua).toContain("ll.DetectedName(evt.index)")
    expect(lua).not.toContain("+ 1")
    expect(lua).not.toContain("- 1")
  })

  it("adjusts an index destructured from a DetectedEvent", () => {
    const lua = transpile(`
      LLEvents.on("touch_start", (events) => {
        for (const event of events) {
          const { index } = event
          const position = index
          ll.OwnerSay(ll.DetectedName(index))
        }
      })
    `)

    expect(lua).toContain("local position = index - 1")
    expect(lua).toContain("ll.DetectedName(index)")
  })

  it("adjusts a destructured index in a shorthand property", () => {
    const lua = transpile(`
      declare const event: DetectedEvent
      const { index } = event
      const touch = { index }
    `)

    expect(lua).toContain("index = index - 1")
  })

  it("adjusts an index destructured in a for...of or a parameter", () => {
    const lua = transpile(`
      LLEvents.on("touch_start", (events) => {
        for (const { index: which } of events) {
          ll.OwnerSay(tostring(which))
        }
      })
      const name = ({ index }: DetectedEvent) => ll.DetectedName(index)
      const position = ({ index }: DetectedEvent) => index
    `)

    expect(lua).toContain("tostring(which - 1)")
    expect(lua).toContain("ll.DetectedName(index)")
    expect(lua).toContain("return index - 1")
  })

  it("adjusts an optional index once", () => {
    const lua = transpile(`
      declare const evt: DetectedEvent | undefined
      declare const known: DetectedEvent
      const idx = evt?.index
      const other = known?.index
    `)

    expect(lua).toContain("evt.index - 1")
    expect(lua).not.toContain("- 1) - 1")
    expect(lua).toContain("known.index - 1")
  })

  it("adjusts an index read by element access", () => {
    const lua = transpile(`
      declare const evt: DetectedEvent
      const idx = evt["index"]
      const name = ll.DetectedName(evt["index"])
    `)

    expect(lua).toContain("local idx = evt.index - 1")
    expect(lua).toContain("ll.DetectedName(evt.index)")
  })

  it("does not affect other DetectedEvent properties", () => {
    const lua = transpile(`
      declare const evt: DetectedEvent
      const v = evt.valid
    `)

    expect(lua).not.toContain("- 1")
  })
})

describe("array transforms", () => {
  it("translates includes to table.find ~= nil", () => {
    const lua = transpileSimple(
      "interface Array<T> { includes(searchElement: T): boolean; }\ndeclare const arr: number[];\nconst b = arr.includes(3)",
    )

    expect(lua).toContain("table.find(arr, 3)")
    expect(lua).toContain("~= nil")
  })

  it("translates indexOf (1-arg) to (table.find or 0) - 1", () => {
    const lua = transpileSimple(
      "interface Array<T> { indexOf(searchElement: T, fromIndex?: number): number; }\ndeclare const arr: number[];\nconst i = arr.indexOf(3)",
    )

    expect(lua).toContain("table.find(arr, 3)")
    expect(lua).toContain("- 1")
  })

  it("does not transform indexOf with fromIndex argument", () => {
    const lua = transpileSimple(
      "interface Array<T> { indexOf(searchElement: T, fromIndex?: number): number; }\ndeclare const arr: number[];\nconst i = arr.indexOf(3, 1)",
    )

    expect(lua).not.toContain("table.find")
  })
})

describe("array concat self-assignment", () => {
  describe("positive cases", () => {
    it("translates arr = arr.concat(b) to table.extend", () => {
      const lua = transpileSimple(
        "declare let arr: number[];\ndeclare const b: number[];\narr = arr.concat(b)",
      )

      expect(lua).toContain("table.extend(arr, b)")
    })

    it("translates arr = arr.concat(b, c) to nested table.extend", () => {
      const lua = transpileSimple(
        "declare let arr: number[];\ndeclare const b: number[], c: number[];\narr = arr.concat(b, c)",
      )

      expect(lua).toContain("table.extend(")
      expect(lua).toContain("table.extend(arr, b)")
      expect(lua).toMatch(/table\.extend\(\s*table\.extend\(arr, b\),\s*c\s*\)/)
    })

    it("translates arr = [...arr, ...b] to table.extend", () => {
      const lua = transpileSimple(
        "declare let arr: number[];\ndeclare const b: number[];\narr = [...arr, ...b]",
      )

      expect(lua).toContain("table.extend(arr, b)")
    })

    it("translates arr = [...arr, ...b, ...c] to nested table.extend", () => {
      const lua = transpileSimple(
        "declare let arr: number[];\ndeclare const b: number[], c: number[];\narr = [...arr, ...b, ...c]",
      )

      expect(lua).toContain("table.extend(arr, b)")
      expect(lua).toMatch(/table\.extend\(\s*table\.extend\(arr, b\),\s*c\s*\)/)
    })
  })

  describe("negative cases", () => {
    it("does not transform when concat arg is not array-typed", () => {
      const lua = transpileSimple(
        "declare let arr: number[];\ndeclare const val: number;\narr = arr.concat(val)",
      )

      expect(lua).not.toContain("table.extend")
    })

    it("does not transform when LHS differs from receiver", () => {
      const lua = transpileSimple(
        "declare let arr: number[];\ndeclare const other: number[];\narr = other.concat(arr)",
      )

      expect(lua).not.toContain("table.extend")
    })

    it("does not transform property access LHS", () => {
      const lua = transpileSimple(
        "declare const obj: { arr: number[] };\ndeclare const b: number[];\nobj.arr = obj.arr.concat(b)",
      )

      expect(lua).not.toContain("table.extend")
    })

    it("does not transform zero concat arguments", () => {
      const lua = transpileSimple("declare let arr: number[];\narr = arr.concat()")

      expect(lua).not.toContain("table.extend")
    })

    it("does not transform spread where first element is not LHS", () => {
      const lua = transpileSimple(
        "declare let arr: number[];\ndeclare const b: number[];\narr = [...b, ...arr]",
      )

      expect(lua).not.toContain("table.extend")
    })

    it("does not transform spread with non-spread elements", () => {
      const lua = transpileSimple("declare let arr: number[];\narr = [...arr, 1]")

      expect(lua).not.toContain("table.extend")
    })

    it("does not transform self-only spread", () => {
      const lua = transpileSimple("declare let arr: number[];\narr = [...arr]")

      expect(lua).not.toContain("table.extend")
    })

    it("does not transform non-statement context", () => {
      const lua = transpileSimple(
        "declare const arr: number[];\ndeclare const b: number[];\nconst result = arr.concat(b)",
      )

      expect(lua).not.toContain("table.extend")
    })
  })
})

describe("array push", () => {
  describe("positive cases", () => {
    it("translates arr.push(a, b) to table.append", () => {
      const lua = transpileSimple(
        "declare const arr: number[];\ndeclare const a: number, b: number;\narr.push(a, b)",
      )

      expect(lua).toContain("table.append(arr, a, b)")
      expect(lua).not.toContain("__TS__ArrayPush")
    })

    it("keeps argument order for many values", () => {
      const lua = transpileSimple(
        'declare const rules: unknown[];\ndeclare const face: number;\nrules.push("color", face, 1, 0.5)',
      )

      expect(lua).toMatch(/table\.append\(\s*rules,\s*"color",\s*face,\s*1,\s*0\.5\s*\)/)
    })

    it("translates a push on a property to table.append", () => {
      const lua = transpileSimple(
        "declare const state: { rules: number[] };\nstate.rules.push(1, 2)",
      )

      expect(lua).toContain("table.append(state.rules, 1, 2)")
    })

    it("translates arr.push(...b) to table.extend", () => {
      const lua = transpileSimple(
        "declare const arr: number[];\ndeclare const b: number[];\narr.push(...b)",
      )

      expect(lua).toContain("table.extend(arr, b)")
      expect(lua).not.toContain("__TS__ArrayPush")
    })

    it("translates arr.push(...b, ...c) to nested table.extend", () => {
      const lua = transpileSimple(
        "declare const arr: number[];\ndeclare const b: number[], c: number[];\narr.push(...b, ...c)",
      )

      expect(lua).toMatch(/table\.extend\(\s*table\.extend\(arr, b\),\s*c\s*\)/)
    })
  })

  // TSTL gives a rest parameter no local when it is only ever spread
  describe("rest parameters", () => {
    it("passes a spread rest parameter on as varargs", () => {
      const lua = transpileSimple(
        "function add(arr: number[], ...rest: number[]) { arr.push(...rest) }",
      )

      expect(lua).toContain("table.append(arr, ...)")
      expect(lua).not.toContain("rest")
    })

    it("sees a rest parameter through a cast", () => {
      const lua = transpileSimple(
        "function add(arr: number[], ...rest: unknown[]) { arr.push(...(rest as number[])) }",
      )

      expect(lua).toContain("table.append(arr, ...)")
    })

    it("packs the varargs beside another spread", () => {
      const lua = transpileSimple(
        "function add(arr: number[], b: number[], ...rest: number[]) { arr.push(...rest, ...b) }",
      )

      expect(lua).toMatch(/table\.extend\(\s*table\.extend\(arr, \{\.\.\.\}\),\s*b\s*\)/)
    })

    it("passes varargs on from arr = [...arr, ...rest]", () => {
      const lua = transpileSimple(
        "function add(arr: number[], ...rest: number[]) { arr = [...arr, ...rest]; return arr }",
      )

      expect(lua).toContain("table.append(arr, ...)")
    })

    it("uses the local of a rest parameter that was read first", () => {
      const lua = transpileSimple(
        "function add(arr: number[], ...rest: number[]) { rest.sort(); arr.push(...rest) }",
      )

      expect(lua).toContain("local rest = {...}")
      expect(lua).toContain("table.extend(arr, rest)")
    })

    it("uses the local of an outer function's rest parameter", () => {
      const lua = transpileSimple(
        "function add(arr: number[], ...rest: number[]) { return () => { arr.push(...rest) } }",
      )

      expect(lua).toContain("local rest = {...}")
      expect(lua).toContain("table.extend(arr, rest)")
    })
  })

  describe("negative cases", () => {
    it("leaves a single value to TSTL's inline append", () => {
      const lua = transpileSimple("declare const arr: number[];\narr.push(1)")

      expect(lua).toContain("arr[#arr + 1] = 1")
      expect(lua).not.toContain("table.append")
    })

    it("does not transform when the returned length is used", () => {
      const lua = transpileSimple("declare const arr: number[];\nconst n = arr.push(1, 2)")

      expect(lua).not.toContain("table.append")
    })

    it("does not transform mixed values and spreads", () => {
      const lua = transpileSimple(
        "declare const arr: number[];\ndeclare const b: number[];\narr.push(1, ...b)",
      )

      expect(lua).not.toContain("table.append")
      expect(lua).not.toContain("table.extend")
    })

    it("does not transform a spread that is not array-typed", () => {
      const lua = transpileSimple(
        "declare const arr: number[];\ndeclare const b: Iterable<number>;\narr.push(...b)",
      )

      expect(lua).not.toContain("table.extend")
    })

    it("does not transform push on a non-array receiver", () => {
      const lua = transpileSimple(
        "declare const stack: { push(a: number, b: number): void };\nstack.push(1, 2)",
      )

      expect(lua).not.toContain("table.append")
    })

    it("does not transform optional chaining", () => {
      const lua = transpileSimple("declare const arr: number[] | undefined;\narr?.push(1, 2)")

      expect(lua).not.toContain("table.append")
    })

    it("does not transform an any-typed receiver", () => {
      const lua = transpileSimple("declare const x: any;\nx.push(1, 2)")

      expect(lua).not.toContain("table.append")
    })

    it("does not transform an any-typed spread", () => {
      const lua = transpileSimple(
        "declare const arr: number[];\ndeclare const b: any;\narr.push(...b)",
      )

      expect(lua).not.toContain("table.extend")
    })
  })
})

describe("optimize: filter", () => {
  it("transforms arr.filter(cb) to inline ipairs loop", () => {
    const lua = transpileOptimized(
      "declare const arr: number[];\nconst result = arr.filter(x => x > 0)",
    )

    expect(lua).toContain("ipairs(arr)")
    expect(lua).toMatch(/function (\w+)\(x\)[\s\S]*for _, (\w+) in ipairs\(arr\) do\s+if \1\(\2\)/)
    expect(lua).not.toContain("__TS__ArrayFilter")
  })

  it("leaves a callback that reads the index to the lualib", () => {
    const lua = transpileOptimized(
      "declare const arr: number[];\nconst result = arr.filter((x, i) => i % 2 === 0)",
    )

    expect(lua).toContain("__TS__ArrayFilter")
    expect(lua).not.toContain("ipairs(arr)")
  })

  it("composes with table.find inside filter callback", () => {
    const lua = transpileOptimized(
      "interface Array<T> { includes(searchElement: T): boolean; }\ndeclare const arr: number[];\ndeclare const other: number[];\nconst result = arr.filter(x => other.includes(x))",
    )

    expect(lua).toContain("ipairs(arr)")
    expect(lua).toContain("table.find")
    expect(lua).not.toContain("__TS__ArrayFilter")
  })

  it("does not transform without optimize flag", () => {
    const lua = transpileSimple(
      "declare const arr: number[];\nconst result = arr.filter(x => x > 0)",
    )

    expect(lua).not.toContain("ipairs")
  })

  it("does not transform non-array filter", () => {
    const lua = transpileOptimized(
      "interface Foo { filter(cb: (x: number) => boolean): Foo }\ndeclare const foo: Foo;\nconst result = foo.filter(x => x > 0)",
    )

    expect(lua).not.toContain("ipairs")
  })

  it("does not transform filter with thisArg", () => {
    const lua = transpileOptimized(
      "declare const arr: number[];\nconst result = arr.filter(x => x > 0, {})",
    )

    expect(lua).not.toContain("ipairs")
  })

  it("does not inline when file has multiple filter calls", () => {
    const lua = transpileOptimized(
      "declare const arr: number[];\nconst a = arr.filter(x => x > 0);\nconst b = arr.filter(x => x < 10)",
    )

    expect(lua).not.toContain("ipairs")
    expect(lua).toContain("__TS__ArrayFilter")
  })

  it("compiles an optional call of a possibly undefined function", () => {
    const lua = transpileWithOptimize(
      'export function run(say?: (line: string) => void): void {\n  say?.("hello")\n}',
      { filter: true },
    )

    expect(lua).toContain("if say ~= nil then")
    expect(lua).toContain('say("hello")')
  })

  it("compiles an optional method call", () => {
    const lua = transpileWithOptimize(
      "declare const obj: { fn?: (x: number) => void }\nobj.fn?.(1)",
      { filter: true },
    )

    expect(lua).toContain("local ____opt_0 = obj.fn")
    expect(lua).toContain("if ____opt_0 ~= nil then")
    expect(lua).toContain("____opt_0(obj, 1)")
  })

  it("inlines a filter reached through an optional chain", () => {
    const lua = transpileWithOptimize(
      "declare const arr: number[]\nexport const result = arr?.filter(x => x > 0)",
      { filter: true },
    )

    expect(lua).toMatch(/for _, ____filter_v_\d+ in ipairs\(arr\) do/)
    expect(lua).not.toContain("__TS__ArrayFilter")
  })

  it("leaves a filter on a possibly undefined array to the lualib", () => {
    const lua = transpileWithOptimize(
      "declare let arr: number[] | undefined\nexport const result = arr?.filter(x => x > 0)",
      { filter: true },
    )

    expect(lua).toContain("local ____opt_0 = arr")
    expect(lua).toContain("____opt_0 and __TS__ArrayFilter(")
    expect(lua).not.toContain("ipairs")
  })

  it("leaves an optional filter to the lualib in a file with other filter calls", () => {
    const lua = transpileWithOptimize(
      "declare const arr: number[]\nconst a = arr?.filter(x => x > 0);\nconst b = arr.filter(x => x < 10)",
      { filter: true },
    )

    expect(lua).not.toContain("ipairs")
    expect(lua).toContain("__TS__ArrayFilter")
  })

  it("keeps an optional chain's temp apart from an inlined filter's", () => {
    const lua = transpileWithOptimize(
      "declare const arr: number[]\ndeclare function get(): { f(list: number[]): number } | undefined\nexport const result = get()?.f(arr.filter(x => x > 0))",
      { filter: true },
    )

    const filtered = lua.match(/local (____filter_\d+) = \{\}/)?.[1]

    expect(filtered).toBeDefined()
    expect(lua).toContain("local ____opt_0 = get()")
    expect(lua).toMatch(new RegExp(`____opt_0 = ____opt_0_f_\\d+\\(____opt_0, ${filtered}\\)`))
    expect(lua).not.toContain("local ____opt_0 = {}")
  })

  it("reads the skip list through a synthesized call's original node", () => {
    const program = createFullProgram(
      "declare const arr: number[]\nexport const result = arr.filter(x => x > 0)",
    )
    const source = program.getSourceFile("main.ts")!
    const statement = source.statements[1] as ts.VariableStatement
    const call = statement.declarationList.declarations[0]!.initializer as ts.CallExpression
    const access = call.expression as ts.PropertyAccessExpression

    // The shape TSTL's optional-chain transform builds: a parentless copy pointing back at the source call
    const synthesized = ts.factory.createCallExpression(
      ts.factory.createPropertyAccessExpression(access.expression, access.name),
      undefined,
      call.arguments,
    )

    ts.setOriginalNode(synthesized, call)

    const checker = program.getTypeChecker()
    const [inline] = createOptimizeTransforms(new Set())
    const [skipped] = createOptimizeTransforms(new Set([source.fileName]))

    expect(synthesized.parent).toBeUndefined()
    expect(inline!.match(synthesized, checker)).toBe(true)
    expect(skipped!.match(synthesized, checker)).toBe(false)
  })

  it("still inlines single filter even when other files have multiple", () => {
    // Each transpileOptimized call is a separate file, so a single filter should still inline
    const lua = transpileOptimized(
      "declare const arr: number[];\nconst result = arr.filter(x => x > 0)",
    )

    expect(lua).toContain("ipairs(arr)")
    expect(lua).not.toContain("__TS__ArrayFilter")
  })
})

describe("optimize: compoundAssignment", () => {
  it("rewrites x++ to x += 1", () => {
    const lua = transpileOptimized("declare let x: number;\nx++")

    expect(lua).toContain("x += 1")
    expect(lua).not.toMatch(/x = x \+ 1/)
  })

  it("rewrites x-- to x -= 1", () => {
    const lua = transpileOptimized("declare let x: number;\nx--")

    expect(lua).toContain("x -= 1")
    expect(lua).not.toMatch(/x = x - 1/)
  })

  it("rewrites x += n to compound assignment", () => {
    const lua = transpileOptimized("declare let x: number, n: number;\nx += n")

    expect(lua).toContain("x += n")
    expect(lua).not.toMatch(/x = x \+ n/)
  })

  it("does not rewrite without optimize flag", () => {
    const lua = transpileSimple("declare let x: number;\nx++")

    expect(lua).toContain("x = x + 1")
  })

  it("does not rewrite table index assignments", () => {
    const lua = transpileOptimized("declare const obj: { count: number };\nobj.count++")

    expect(lua).toContain("obj.count = obj.count + 1")
  })

  it("does not rewrite multi-operator RHS", () => {
    const lua = transpileOptimized("declare let x: number, y: number;\nx = x + y + 1")

    expect(lua).not.toContain("+=")
  })
})

describe("optimize: floorMultiply", () => {
  it("translates Math.floor((a / b) * c) to a * c // b", () => {
    const lua = transpileOptimized(
      "declare const used: number, limit: number;\nconst pct = Math.floor((used / limit) * 100)",
    )

    expect(lua).toContain("used * 100 // limit")
    expect(lua).not.toContain("math.floor")
  })

  it("translates Math.floor(c * (a / b)) to c * a // b", () => {
    const lua = transpileOptimized(
      "declare const a: number, b: number;\nconst x = Math.floor(100 * (a / b))",
    )

    expect(lua).toContain("a * 100 // b")
    expect(lua).not.toContain("math.floor")
  })

  it("does not optimize without floorMultiply flag", () => {
    const lua = transpileSimple(
      "declare const used: number, limit: number;\nconst pct = Math.floor((used / limit) * 100)",
    )

    expect(lua).toContain("math.floor")
    expect(lua).not.toContain("//")
  })

  it("still optimizes plain Math.floor(a / b) without flag", () => {
    const lua = transpileSimple("declare const a: number, b: number;\nconst x = Math.floor(a / b)")

    expect(lua).toContain("a // b")
    expect(lua).not.toContain("math.floor")
  })

  it("does not transform when arg is not multiply-of-division", () => {
    const lua = transpileOptimized(
      "declare const a: number, b: number;\nconst x = Math.floor(a * b)",
    )

    expect(lua).toContain("math.floor")
    expect(lua).not.toContain("//")
  })
})

describe("optimize: indexOf", () => {
  it("translates s.indexOf(x) >= 0 to bare string.find", () => {
    const lua = transpileOptimized('declare const s: string;\nconst b = s.indexOf("x") >= 0')

    // clean literal -> plain-text flag dropped
    expect(lua).toContain('string.find(s, "x")')
    expect(lua).not.toContain("or 0")
    expect(lua).not.toContain("- 1")
  })

  it("translates s.indexOf(x) !== -1 to bare string.find", () => {
    const lua = transpileOptimized('declare const s: string;\nconst b = s.indexOf("x") !== -1')

    expect(lua).toContain('string.find(s, "x")')
    expect(lua).not.toContain("or 0")
    expect(lua).not.toContain("- 1")
  })

  it("compares with nil when the presence check is a value", () => {
    const lua = transpileOptimized(`
      declare const s: string
      const found = s.indexOf("x") >= 0
      function has(y: string) {
        return s.indexOf(y) !== -1
      }
    `)

    expect(lua).toContain('found = string.find(s, "x") ~= nil')
    expect(lua).toContain("return string.find(s, y, 1, true) ~= nil")
  })

  it("keeps a bare find in conditions", () => {
    const lua = transpileOptimized(`
      declare const s: string
      if (s.indexOf("x") >= 0 && s.length > 2) {
        print(1)
      }
      const pick = s.indexOf("y") >= 0 ? 1 : 2
    `)

    expect(lua).toMatch(/if string\.find\(s, "x"\) and/)
    expect(lua).toContain('if string.find(s, "y") then 1 else 2')
    expect(lua).not.toContain("~= nil")
  })

  it("keeps the plain-text flag for s.indexOf(magic) >= 0", () => {
    const lua = transpileOptimized('declare const s: string;\nconst b = s.indexOf("a.b") >= 0')

    expect(lua).toContain('string.find(s, "a.b", 1, true)')
    expect(lua).not.toContain("or 0")
  })

  it("translates s.indexOf(x) === -1 to not string.find", () => {
    const lua = transpileOptimized('declare const s: string;\nconst b = s.indexOf("x") === -1')

    expect(lua).toContain('not string.find(s, "x")')
  })

  it("translates s.indexOf(x) < 0 to not string.find", () => {
    const lua = transpileOptimized('declare const s: string;\nconst b = s.indexOf("x") < 0')

    expect(lua).toContain('not string.find(s, "x")')
  })

  it("translates arr.indexOf(x) >= 0 to bare table.find", () => {
    const lua = transpileOptimized(
      "interface Array<T> { indexOf(searchElement: T, fromIndex?: number): number; }\ndeclare const arr: number[];\nconst b = arr.indexOf(3) >= 0",
    )

    expect(lua).toContain("table.find(arr, 3)")
    expect(lua).not.toContain("or 0")
  })

  it("translates arr.indexOf(x) === -1 to not table.find", () => {
    const lua = transpileOptimized(
      "interface Array<T> { indexOf(searchElement: T, fromIndex?: number): number; }\ndeclare const arr: number[];\nconst b = arr.indexOf(3) === -1",
    )

    expect(lua).toContain("not table.find(arr, 3)")
  })

  it("does not optimize without indexOf flag", () => {
    const lua = transpileSimple('declare const s: string;\nconst b = s.indexOf("x") >= 0')

    expect(lua).toContain("or 0) - 1")
  })

  it("bare indexOf without comparison still produces (find or 0) - 1", () => {
    const lua = transpileOptimized('declare const s: string;\nconst i = s.indexOf("x")')

    expect(lua).toContain("or 0) - 1")
  })
})

describe("optimize: shortenTemps", () => {
  const transpileShortenTemps = (code: string) =>
    transpileWithOptimize(code, { shortenTemps: true })

  it("preserves a user local across destructuring", () => {
    const lua = transpileShortenTemps(`
      declare function getObj(): { z: number, x: number }
      function probe() {
        const _r0 = 8
        const { z, x } = getObj()
        print(_r0, z, x)
      }
    `)

    expect(lua).toContain("local _r1 = getObj(")
    expect(lua).toContain("local z, x = _r1.z, _r1.x")
  })

  it("keeps a computed key after the declaration it reads", () => {
    const lua = transpileShortenTemps(`
      declare function getObj(): Record<string, string>
      function probe() {
        const { x: a, [a]: b } = getObj()
        return b
      }
    `)

    expect(lua).toMatch(/local a = _r0\.x\s+local b = _r0\[a\]/)
  })

  it("shortens destructured return temp names", () => {
    const lua = transpileShortenTemps(
      "declare function fn(): { a: number, b: number };\nconst { a, b } = fn()",
    )

    expect(lua).toContain("_r0")
    expect(lua).not.toContain("____fn_result")
  })

  it("shortens the endsWith variable-needle temp", () => {
    const lua = transpileShortenTemps(
      "interface String { endsWith(s: string): boolean }\ndeclare const s: string;\ndeclare const x: string;\nconst b = s.endsWith(x)",
    )

    expect(lua).toContain("_r0")
    expect(lua).not.toContain("____ends")
  })

  it("assigns distinct short names for multiple destructured calls", () => {
    const lua = transpileShortenTemps(
      "declare function fn(): { a: number, b: number };\ndeclare function gn(): { c: number, d: number };\nconst { a, b } = fn();\nconst { c, d } = gn()",
    )

    expect(lua).toContain("_r0")
    expect(lua).toContain("_r1")
    expect(lua).not.toContain("____fn_result")
    expect(lua).not.toContain("____gn_result")
  })

  it("does not shorten without shortenTemps flag", () => {
    const lua = transpileSimple(
      "declare function fn(): { a: number, b: number };\nconst { a, b } = fn()",
    )

    expect(lua).toContain("____fn_result")
    expect(lua).not.toContain("_r0")
  })

  it("does not affect non-destructured code", () => {
    const lua = transpileShortenTemps("declare function fn(): number;\nconst x = fn()")

    expect(lua).not.toContain("_r0")
  })

  it("collapses consecutive field accesses into multi-assignment", () => {
    const lua = transpileShortenTemps(
      "declare function fn(): { a: number, b: number };\nfunction test() { const { a, b } = fn(); return a + b }",
    )

    expect(lua).toContain("local a, b = _r0.a, _r0.b")
  })

  it("collapses three or more fields", () => {
    const lua = transpileShortenTemps(
      "declare function fn(): { a: number, b: number, c: string };\nfunction test() { const { a, b, c } = fn(); return a }",
    )

    expect(lua).toContain("local a, b, c = _r0.a, _r0.b, _r0.c")
  })

  it("does not collapse single field access", () => {
    const lua = transpileShortenTemps(
      "declare function fn(): { a: number, b: number };\nfunction test() { const { a } = fn(); return a }",
    )

    expect(lua).toContain("local a = _r0.a")
    expect(lua).not.toMatch(/local a,/)
  })
})

describe("optimize: inlineLocals", () => {
  it("merges forward-declared local with its assignment", () => {
    const lua = transpileOptimized("function test() {\n  let x: number\n  x = 5\n  return x\n}")

    expect(lua).toContain("local x = 5")
    expect(lua).not.toMatch(/^\s*local x\s*$/m)
  })

  it("merges multiple forward-declared locals", () => {
    const lua = transpileOptimized(
      "function test() {\n  let x: number\n  let y: string\n  x = 5\n  y = 'hello'\n  return x\n}",
    )

    expect(lua).toContain("local x = 5")
    expect(lua).toContain('local y = "hello"')
  })

  it("does not inline when variable is referenced before assignment", () => {
    const lua = transpileOptimized(
      "function test() {\n  let x: number\n  const y = x\n  x = 5\n  return y\n}",
    )

    expect(lua).toMatch(/^\s*local x\s*$/m)
  })

  it("does not inline without inlineLocals flag", () => {
    const lua = transpileSimple("function test() {\n  let x: number\n  x = 5\n  return x\n}")

    expect(lua).toMatch(/^\s*local x\s*$/m)
    expect(lua).not.toContain("local x = 5")
  })
})

describe("optimize: minifyNames", () => {
  it("never shadows an outer name an inner block still uses", () => {
    const lua = transpileWithOptimize(
      `export function run() {
        let total = 0
        for (let i = 0; i < 3; i++) {
          const alpha = 1, bravo = 2, charlie = 3, delta = 4, echo = 5, foxtrot = 6, golf = 7, hotel = 8, india = 9
          total += alpha + bravo + charlie + delta + echo + foxtrot + golf + hotel + india + i
        }
        return total
      }`,
      { minifyNames: true },
    )

    const outer = lua.match(/local (\w+) = 0\n/)![1]
    const inner = [...lua.matchAll(/local (\w+) = [1-9]\n/g)].map((match) => match[1])

    expect(inner).not.toContain(outer)
    expect(inner).not.toContain("i")
  })

  it("names a local function before renaming its body", () => {
    const lua = transpileWithOptimize(
      `export function outer() {
        function factorial(value: number): number {
          return value <= 1 ? 1 : value * factorial(value - 1)
        }
        return factorial(5)
      }`,
      { minifyNames: true },
    )

    const name = lua.match(/local function (\w+)\((\w+)\)/)!

    expect(name[1]).not.toBe(name[2])
    expect(lua).toContain(`* ${name[1]}(${name[2]} - 1)`)
  })

  it("renames locals and parameters while preserving property names", () => {
    const lua = transpileWithOptimize(
      "function test(longName: { value: number }, otherValue: number) { const resultValue = longName.value + otherValue; return resultValue }",
      { minifyNames: true },
    )

    expect(lua).toContain("function test(a, b)")
    expect(lua).toContain("local c = a.value + b")
    expect(lua).toContain("return c")
    expect(lua).toContain(".value")
    expect(lua).not.toContain("longName")
    expect(lua).not.toContain("otherValue")
    expect(lua).not.toContain("resultValue")
  })

  it("does not rename globals or method names", () => {
    const lua = transpileWithOptimize(
      "declare namespace ll { function Say(channel: number, message: string): void }\nfunction test(messageText: string) { ll.Say(0, messageText) }",
      { minifyNames: true },
    )

    expect(lua).toContain("ll.Say(0, a)")
    expect(lua).toContain("function test(a)")
    expect(lua).not.toContain("messageText")
  })

  it("preserves references before a local declaration", () => {
    const lua = transpileWithOptimize(
      "declare const value: number;\nfunction test() { const before = value; { const value = 2; const after = value; return after } return before }",
      { minifyNames: true },
    )

    expect(lua).toContain("local a = value")
    expect(lua).toMatch(/local (\w+) = 2\s+local (\w+) = \1\s+return \2/)
    expect(lua).toMatch(/end\s+return a\s+end/)
  })
})

describe("optimize: numericConcat", () => {
  it("strips tostring from number-typed variables in template literals", () => {
    const lua = transpileOptimized("declare const count: number;\nconst msg = `items: ${count}`")

    expect(lua).toContain(".. count")
    expect(lua).not.toContain("tostring(count)")
  })

  it("strips tostring from table length in template literals", () => {
    const lua = transpileOptimized(
      "declare const arr: number[];\nconst msg = `length: ${arr.length}`",
    )

    expect(lua).toContain(".. #arr")
    expect(lua).not.toContain("tostring(#arr)")
  })

  it("strips tostring from arithmetic expressions in template literals", () => {
    const lua = transpileOptimized(
      "declare const a: number, b: number;\nconst msg = `sum: ${a + b}`",
    )

    expect(lua).not.toContain("tostring")
  })

  it("keeps tostring for boolean-typed interpolations", () => {
    const lua = transpileOptimized("declare const flag: boolean;\nconst msg = `active: ${flag}`")

    expect(lua).toContain("tostring(flag)")
  })

  it("keeps tostring for any-typed interpolations", () => {
    const lua = transpileOptimized("declare const val: any;\nconst msg = `value: ${val}`")

    expect(lua).toContain("tostring(val)")
  })

  it("preserves string interpolations without tostring", () => {
    // Use `label` instead of `name` to avoid conflict with global Window.name
    const lua = transpileOptimized("declare const label: string;\nconst msg = `hello ${label}`")

    expect(lua).not.toContain("tostring")
  })

  it("handles mixed types in template literals", () => {
    const lua = transpileOptimized(
      "declare const label: string;\ndeclare const count: number;\ndeclare const flag: boolean;\nconst msg = `${label}: ${count} (${flag})`",
    )

    expect(lua).not.toContain("tostring(label)")
    expect(lua).not.toContain("tostring(count)")
    expect(lua).toContain("tostring(flag)")
  })

  it("keeps tostring when a number is the whole template", () => {
    const lua = transpileOptimized("declare const count: number;\nconst msg = `${count}`")

    expect(lua).toContain("tostring(count)")
  })

  it("leaves a lone string interpolation bare", () => {
    const lua = transpileOptimized("declare const label: string;\nconst msg = `${label}`")

    expect(lua).toContain("msg = label")
    expect(lua).not.toContain("tostring")
  })

  it("strips tostring when numbers are joined to each other", () => {
    const lua = transpileOptimized("declare const a: number, b: number;\nconst msg = `${a}${b}`")

    expect(lua).toContain("a .. b")
    expect(lua).not.toContain("tostring")
  })

  it("does not strip tostring without numericConcat flag", () => {
    const lua = transpileSimple("declare const count: number;\nconst msg = `items: ${count}`")

    expect(lua).toContain("tostring(count)")
  })
})

describe("optimize: defaultParams", () => {
  it("collapses string default to or-expression", () => {
    const lua = transpileOptimized('function test(x = "") { return x }')

    expect(lua).toContain('x = x or ""')
    expect(lua).not.toContain("if x == nil then")
  })

  it("collapses non-empty string default", () => {
    const lua = transpileOptimized('function test(x = "hello") { return x }')

    expect(lua).toContain('x = x or "hello"')
    expect(lua).not.toContain("if x == nil then")
  })

  it("collapses number default", () => {
    const lua = transpileOptimized("function test(x = 42) { return x }")

    expect(lua).toContain("x = x or 42")
    expect(lua).not.toContain("if x == nil then")
  })

  it("collapses zero default", () => {
    const lua = transpileOptimized("function test(x = 0) { return x }")

    expect(lua).toContain("x = x or 0")
    expect(lua).not.toContain("if x == nil then")
  })

  it("does not collapse false default", () => {
    const lua = transpileOptimized("function test(x = false) { return x }")

    expect(lua).toContain("if x == nil then")
    expect(lua).not.toContain("x = x or")
  })

  it("does not collapse without defaultParams flag", () => {
    const lua = transpileSimple('function test(x = "") { return x }')

    expect(lua).toContain("if x == nil then")
    expect(lua).not.toContain("x = x or")
  })
})

describe("optimize: simplifyNilChecks", () => {
  it("rewrites `not (x ~= nil)` in an if condition", () => {
    const lua = transpileOptimized(
      "declare const x: string | null;\nif (!(x !== null)) { print('n') }",
    )

    expect(lua).toContain("if x == nil then")
    expect(lua).not.toContain("not (x ~= nil)")
  })

  it("rewrites inside return expressions", () => {
    const lua = transpileOptimized(
      "declare const x: string | null;\nexport function f() { return !(x !== null) }",
    )

    expect(lua).toContain("return x == nil")
    expect(lua).not.toContain("not (x ~= nil)")
  })

  it("leaves non-nil inequality untouched", () => {
    const lua = transpileOptimized("declare const x: number;\nif (!(x !== 1)) { print('eq') }")

    // `not (x ~= 1)` is left alone, only nil comparisons simplify.
    expect(lua).toContain("not (x ~= 1)")
  })

  it("does not rewrite without simplifyNilChecks flag", () => {
    const lua = transpileSimple(
      "declare const x: string | null;\nif (!(x !== null)) { print('n') }",
    )

    expect(lua).toContain("not (x ~= nil)")
    expect(lua).not.toContain("if x == nil then")
  })
})

describe("optimize: tableClear", () => {
  describe("positive cases", () => {
    it("translates arr.length = 0 to table.clear", () => {
      const lua = transpileWithOptimize("declare const arr: number[];\narr.length = 0", {
        tableClear: true,
      })

      expect(lua).toContain("table.clear(arr)")
      expect(lua).not.toContain("__TS__ArraySetLength")
    })

    it("translates a length reset on a property", () => {
      const lua = transpileWithOptimize(
        "declare const state: { queue: string[] };\nstate.queue.length = 0",
        { tableClear: true },
      )

      expect(lua).toMatch(/table\.clear\(\s*state\.queue\s*\)/)
    })

    it("is enabled by optimize: true", () => {
      const lua = transpileOptimized("declare const arr: number[];\narr.length = 0")

      expect(lua).toContain("table.clear(arr)")
      expect(lua).not.toContain("__TS__ArraySetLength")
    })
  })

  describe("negative cases", () => {
    it("does not transform without the tableClear flag", () => {
      const lua = transpileSimple("declare const arr: number[];\narr.length = 0")

      expect(lua).toContain("__TS__ArraySetLength(arr, 0)")
      expect(lua).not.toContain("table.clear")
    })

    it("does not transform other lengths", () => {
      const lua = transpileWithOptimize(
        "declare const arr: number[];\ndeclare const n: number;\narr.length = 1;\narr.length = n",
        { tableClear: true },
      )

      expect(lua).toContain("__TS__ArraySetLength(arr, 1)")
      expect(lua).toContain("__TS__ArraySetLength(arr, n)")
      expect(lua).not.toContain("table.clear")
    })

    it("does not transform non-statement context", () => {
      const lua = transpileWithOptimize(
        "declare const arr: number[];\nconst n = (arr.length = 0)",
        { tableClear: true },
      )

      expect(lua).toContain("__TS__ArraySetLength(arr, 0)")
      expect(lua).not.toContain("table.clear")
    })

    it("does not transform a non-array receiver", () => {
      const lua = transpileWithOptimize("declare const box: { length: number };\nbox.length = 0", {
        tableClear: true,
      })

      expect(lua).toContain("box.length = 0")
      expect(lua).not.toContain("table.clear")
    })

    it("does not transform an any-typed receiver", () => {
      const lua = transpileWithOptimize("declare const x: any;\nx.length = 0", {
        tableClear: true,
      })

      expect(lua).toContain("x.length = 0")
      expect(lua).not.toContain("table.clear")
    })
  })
})

/** The record's Lua, with its line breaks and indents closed up. */
function recordLua(code: string, name = "t") {
  const lua = transpile(code).replace(/\s+/g, " ")

  return lua.match(new RegExp(`(?:${name} = |return )(\\{.*?\\})(?= |$)`))?.[1]
}

describe("numbered records", () => {
  describe("positive cases", () => {
    it("writes keys 1 to n as a list", () => {
      expect(recordLua(`export const t = { [1]: "a", [2]: "b" }`)).toBe(`{"a", "b"}`)
      expect(recordLua(`export const t = { 1: "a", 2: "b", 3: "c" }`)).toBe(`{"a", "b", "c"}`)
    })

    it("resolves const enum keys", () => {
      expect(
        recordLua(`
          const enum Key { Score = 1, Name, Done }
          export const t = { [Key.Score]: 0, [Key.Name]: "", [Key.Done]: false }
        `),
      ).toBe(`{0, "", false}`)
    })

    it("writes a record inside another", () => {
      expect(
        recordLua(`export const t = { [1]: { [1]: 1, [2]: 2 }, [2]: {}, [3]: { x: 1 } }`),
      ).toBe(`{{1, 2}, {}, {x = 1}}`)
    })

    it("keeps a last call to its first result", () => {
      const lua = recordLua(`
        declare function pair(): LuaMultiReturn<[number, number]>
        declare function one(): number
        declare const o: { m(): number }
        export const t = { [1]: one(), [2]: { [1]: 1, [2]: o.m() }, [3]: one() }
      `)

      expect(lua).toBe("{ one(), {1, (o:m())}, (one()) }")
    })

    it("keeps values in the order they are written", () => {
      const lua = transpile(`
        declare function next(): number
        let i = 0
        export const t = { [1]: next(), [2]: i++, [3]: next(), [4]: next() }
      `)

      expect(lua).toMatch(
        /(\w+) = next\(\)\s+local (\w+) = i\s[^]*\{\s*\1,\s*\2,\s*next\(\),\s*\(next\(\)\)\s*\}/,
      )
    })

    it("writes a method and a value that may be undefined", () => {
      const lua = transpile(`
        declare const maybe: number | undefined
        export const t = { [1]() { return 1 }, [2]: maybe, [3]: 0 }
      `)

      expect(lua).not.toMatch(/\[[123]\] =/)
    })

    it("writes a nil value in its place", () => {
      expect(recordLua(`export const t = { [1]: undefined, [2]: "b", [3]: "c" }`)).toBe(
        `{nil, "b", "c"}`,
      )
      expect(recordLua(`export const t = { [1]: "a", [2]: undefined, [3]: "c" }`)).toBe(
        `{"a", nil, "c"}`,
      )
      expect(recordLua(`export const t = { [1]: "a", [2]: "b", [3]: undefined }`)).toBe(
        `{"a", "b", nil}`,
      )
      expect(recordLua(`export const t = { [1]: undefined, [2]: null, [3]: undefined }`)).toBe(
        `{nil, nil, nil}`,
      )
      expect(
        recordLua(`export const t = { [1]: "a", [2]: undefined as string | undefined, [3]: 0 }`),
      ).toBe(`{"a", nil, 0}`)
    })

    it("keeps the place of a field that starts nil and is set later", () => {
      const lua = transpile(`
        const enum S { Score = 1, Rival, Name, Timer }
        interface State {
          [S.Score]: number
          [S.Rival]: string | undefined
          [S.Name]: string
          [S.Timer]: number | undefined
        }
        const state: State = {
          [S.Score]: 0,
          [S.Rival]: undefined,
          [S.Name]: "",
          [S.Timer]: undefined,
        }
        state[S.Rival] = "nya"
        state[S.Timer] = 5
        for (const key in state) { print(key) }
        print((state as unknown as unknown[]).length)
      `)

      expect(lua).toMatch(/local state = \{\s*0,\s*nil,\s*"",\s*nil\s*\}/)
      expect(lua).toContain(`state[2] = "nya"`)
      expect(lua).toContain("state[4] = 5")
      expect(lua).toContain("in pairs(state)")
      expect(lua).toContain("#state")
    })

    it("loads an upvalue either way, so a record of them becomes a list", () => {
      expect(
        recordLua(`
          declare function roll(): number
          let a = roll(), b = roll()
          export function f() { return { [1]: a, [2]: b } }
        `),
      ).toBe("{a, b}")
    })
  })

  describe("negative cases", () => {
    const keyed = (code: string) => expect(transpile(code)).toMatch(/\[-?\d+\] =/)

    it("keeps keys that start at 0, skip a number or are out of order", () => {
      keyed(`export const t = { [0]: "a", [1]: "b", [2]: "c" }`)
      keyed(`export const t = { [1]: "a", [2]: "b", [4]: "c" }`)
      keyed(`export const t = { [2]: "a", [1]: "b" }`)
    })

    it("keeps the keys of a record with any other key", () => {
      keyed(`export const t = { [1]: "a", [2]: "b", name: "c" }`)
      keyed(`declare const k: number; export const t = { [1]: "a", [2]: "b", [k]: "c" }`)
      expect(transpile(`export const t = { "1": "a", "2": "b" }`)).toContain(`["1"] = "a"`)
    })

    it("keeps the keys next to a spread", () => {
      keyed(`declare const o: { x: number }; export const t = { [1]: "a", [2]: "b", ...o }`)
    })

    it("keeps the keys when copying locals would make a list bigger", () => {
      keyed(`
        export function f(a: number, b: number, c: number) {
          return { [1]: a, [2]: b, [3]: c as number, [4]: 0 }
        }
      `)
    })
  })

  it("counts an exported top-level local, which a flattened bundle keeps in a register", () => {
    const top = (statement: string) => `
      declare function roll(): number
      export const a = roll(), b = roll()
      ${statement}
    `

    expect(transpile(top("export const t = { [1]: a, [2]: b }"))).toMatch(/\[1\] =/)
    expect(transpile(top("export const f = () => ({ [1]: a, [2]: b })"))).not.toMatch(/\[1\] =/)
  })

  it("needs two values that aren't locals for every 16 in the record", () => {
    const code = (locals: number, others: number) => {
      const names = Array.from({ length: locals }, (_, i) => `p${i}`)
      const values = [...names, ...Array.from({ length: others }, () => "0")]
      const fields = values.map((value, i) => `[${i + 1}]: ${value}`)

      return `export function f(${names.map((n) => `${n}: number`)}) { return { ${fields} } }`
    }

    expect(transpile(code(14, 2))).not.toMatch(/\[1\] =/)
    expect(transpile(code(15, 1))).toMatch(/\[1\] =/)
    expect(transpile(code(13, 4))).not.toMatch(/\[1\] =/)
    expect(transpile(code(14, 3))).toMatch(/\[1\] =/)
  })
})

describe("passthrough arrow closures", () => {
  it("collapses () => fn() to fn when callee has zero params", () => {
    const lua = transpileSimple(
      "declare function fn(): void\ndeclare function cb(f: () => void): void\ncb(() => fn())",
    )

    expect(lua).toContain("cb(fn)")
    expect(lua).not.toContain("function()")
  })

  it("collapses block body () => { fn() }", () => {
    const lua = transpileSimple(
      "declare function fn(): void\ndeclare function cb(f: () => void): void\ncb(() => { fn() })",
    )

    expect(lua).toContain("cb(fn)")
  })

  it("collapses block body with return", () => {
    const lua = transpileSimple(
      "declare function fn(): void\ndeclare function cb(f: () => void): void\ncb(() => { return fn() })",
    )

    expect(lua).toContain("cb(fn)")
  })

  it("keeps wrapper when callee has parameters", () => {
    const lua = transpileSimple(
      "declare function fn(x?: number): void\ndeclare function cb(f: () => void): void\ncb(() => fn())",
    )

    expect(lua).not.toMatch(/cb\(fn\)/)
    expect(lua).toContain("function()")
  })

  it("keeps wrapper when arrow has parameters", () => {
    const lua = transpileSimple(
      "declare function fn(): void\ndeclare function cb(f: (x: number) => void): void\ncb((_x) => fn())",
    )

    expect(lua).not.toMatch(/cb\(fn\)/)
  })

  it("keeps wrapper when call passes arguments", () => {
    const lua = transpileSimple(
      "declare function fn(x: number): void\ndeclare function cb(f: () => void): void\ndeclare const val: number\ncb(() => fn(val))",
    )

    expect(lua).toContain("function()")
  })

  it("keeps wrapper when the callee is a let that may change", () => {
    const lua = transpileSimple(`
      declare function cb(f: () => void): void
      let handler = () => {}
      cb(() => handler())
      handler = () => {}
    `)

    expect(lua).not.toMatch(/cb\(handler\)/)
  })

  it("keeps wrapper when the callee is declared after the arrow", () => {
    const lua = transpileSimple(`
      declare function cb(f: () => void): void
      cb(() => later())
      const later = () => {}
    `)

    expect(lua).not.toMatch(/cb\(later\)/)
  })

  it("keeps a block body wrapper when the callee returns a value", () => {
    const lua = transpileSimple(`
      declare function next(): number
      declare function cb(f: () => void): void
      cb(() => { next() })
    `)

    expect(lua).not.toMatch(/cb\(next\)/)
  })

  it("collapses a const callee declared before the arrow", () => {
    const lua = transpileSimple(`
      declare function cb(f: () => void): void
      const tick = () => {}
      cb(() => tick())
    `)

    expect(lua).toContain("cb(tick)")
  })

  it("keeps wrapper for property access calls", () => {
    const lua = transpileSimple(
      "declare const obj: { method(): void }\ndeclare function cb(f: () => void): void\ncb(() => obj.method())",
    )

    expect(lua).toContain("function()")
  })
})

describe("define", () => {
  it("replaces boolean define with literal", () => {
    const lua = transpileWithDefine("declare const FEATURE_X: boolean\nconst x = FEATURE_X", {
      FEATURE_X: true,
    })

    expect(lua).toContain("x = true")
    expect(lua).not.toContain("FEATURE_X")
  })

  it("replaces numeric define with literal", () => {
    const lua = transpileWithDefine("declare const VERSION: number\nconst v = VERSION", {
      VERSION: 42,
    })

    expect(lua).toContain("v = 42")
    expect(lua).not.toContain("VERSION")
  })

  it("replaces string define with literal", () => {
    const lua = transpileWithDefine("declare const MODE: string\nconst m = MODE", {
      MODE: "production",
    })

    expect(lua).toContain('"production"')
    expect(lua).not.toContain("MODE")
  })

  it("does not replace property access names", () => {
    const lua = transpileWithDefine(
      "declare const obj: { FEATURE_X: boolean }\nconst x = obj.FEATURE_X",
      { FEATURE_X: true },
    )

    expect(lua).toContain("obj.FEATURE_X")
  })

  it("does not replace declaration names", () => {
    const lua = transpileWithDefine("const FEATURE_X = 123", { FEATURE_X: true })

    expect(lua).toContain("FEATURE_X")
    expect(lua).toContain("123")
  })

  it("leaves undefined identifiers untouched", () => {
    const lua = transpileWithDefine("declare const OTHER: boolean\nconst x = OTHER", {
      FEATURE_X: true,
    })

    expect(lua).toContain("OTHER")
  })

  it("leaves a parameter that shares a define's name alone", () => {
    const lua = transpileWithDefine(
      `function report(DEBUG: boolean) {
  if (DEBUG) {
    ll.OwnerSay("on")
  }
  return DEBUG
}`,
      { DEBUG: false },
    )

    expect(lua).toContain("if DEBUG then")
    expect(lua).toContain('ll.OwnerSay("on")')
    expect(lua).toContain("return DEBUG")
  })

  it("leaves a local that shares a define's name alone", () => {
    const lua = transpileWithDefine(
      `declare const DEBUG: boolean
function report() {
  const DEBUG = 5
  return DEBUG
}`,
      { DEBUG: false },
    )

    expect(lua).toContain("return DEBUG")
  })

  it("replaces a shorthand property value", () => {
    const lua = transpileWithDefine("declare const DEBUG: boolean\nconst options = { DEBUG }", {
      DEBUG: true,
    })

    expect(lua).toContain("DEBUG = true")
    expect(lua).not.toContain("DEBUG = DEBUG")
  })

  it("folds && and || with JS truthiness", () => {
    const lua = transpileWithDefine(
      `declare const LEVEL: number
declare const ready: boolean
const both = LEVEL && ready
const either = LEVEL || ready`,
      { LEVEL: 0 },
    )

    expect(lua).toContain("both = 0")
    expect(lua).toContain("either = ready")
  })

  it("folds a conditional expression with JS truthiness", () => {
    const lua = transpileWithDefine("declare const LEVEL: number\nconst pick = LEVEL ? 1 : 2", {
      LEVEL: 0,
    })

    expect(lua).toContain("pick = 2")
  })
})

describe("@define JSDoc tag", () => {
  it("strips function when flag is false", () => {
    const lua = transpileWithDefine(`/** @define FEATURE_X */\nfunction helper() { return 1 }`, {
      FEATURE_X: false,
    })

    expect(lua).not.toContain("helper")
  })

  it("keeps function when flag is true", () => {
    const lua = transpileWithDefine(`/** @define FEATURE_X */\nfunction helper() { return 1 }`, {
      FEATURE_X: true,
    })

    expect(lua).toContain("helper")
  })

  it("strips variable when flag is false", () => {
    const lua = transpileWithDefine(`/** @define FEATURE_X */\nconst MAGIC = 42`, {
      FEATURE_X: false,
    })

    expect(lua).not.toContain("MAGIC")
    expect(lua).not.toContain("42")
  })

  it("keeps variable when flag is true", () => {
    const lua = transpileWithDefine(`/** @define FEATURE_X */\nconst MAGIC = 42`, {
      FEATURE_X: true,
    })

    expect(lua).toContain("42")
  })

  it("keeps declaration when flag is not in define map", () => {
    const lua = transpileWithDefine(`/** @define UNKNOWN */\nfunction helper() { return 1 }`, {
      FEATURE_X: true,
    })

    expect(lua).toContain("helper")
  })

  it("strips @define tag from Lua output", () => {
    const lua = transpileWithDefine(`/** @define FEATURE_X */\nfunction helper() { return 1 }`, {
      FEATURE_X: true,
    })

    expect(lua).not.toContain("@define")
  })

  it("strips multi-line @define JSDoc completely", () => {
    const lua = transpileWithDefine(
      `/**
 * @define FEATURE_X
 * compile time gate for YAML parsing
 */
function helper() { return 1 }`,
      { FEATURE_X: true },
    )

    expect(lua).not.toContain("@define")
    expect(lua).not.toContain("compile time")
    expect(lua).toContain("helper")
  })
})

describe("dead code elimination", () => {
  it("keeps a folded branch's locals in their own scope", () => {
    const lua = transpileWithDefine(
      `declare const DEBUG: boolean
function count() {
  let total = 0
  if (DEBUG) {
    let total = 5
    ll.OwnerSay(tostring(total))
  }
  total += 1
  return total
}`,
      { DEBUG: true },
    )

    expect(lua).toMatch(/local total = 0\s+do\s+local total = 5[\s\S]*end\s+total = total \+ 1/)
  })

  it("splices a folded branch without locals into its parent", () => {
    const lua = transpileWithDefine(
      `declare const DEBUG: boolean
if (DEBUG) {
  ll.OwnerSay("on")
}`,
      { DEBUG: true },
    )

    expect(lua).not.toContain("do")
  })

  it("keeps then-branch when condition is true", () => {
    const lua = transpileWithDefine(
      `declare const FEATURE: boolean
if (FEATURE) {
  const x = 1
}`,
      { FEATURE: true },
    )

    expect(lua).toContain("x = 1")
    expect(lua).not.toContain("if")
  })

  it("eliminates entire block when condition is false and no else", () => {
    const lua = transpileWithDefine(
      `declare const FEATURE: boolean
if (FEATURE) {
  const x = 1
}`,
      { FEATURE: false },
    )

    expect(lua).not.toContain("x =")
    expect(lua).not.toContain("if")
  })

  it("keeps else-branch when condition is false", () => {
    const lua = transpileWithDefine(
      `declare const FEATURE: boolean
if (FEATURE) {
  const x = 1
} else {
  const y = 2
}`,
      { FEATURE: false },
    )

    expect(lua).not.toContain("x = 1")
    expect(lua).toContain("y = 2")
    expect(lua).not.toContain("if")
  })

  it("handles negation: !FLAG", () => {
    const lua = transpileWithDefine(
      `declare const FEATURE: boolean
if (!FEATURE) {
  const x = 1
}`,
      { FEATURE: true },
    )

    expect(lua).not.toContain("x =")
    expect(lua).not.toContain("if")
  })

  it("handles strict equality: FLAG === true", () => {
    const lua = transpileWithDefine(
      `declare const FEATURE: boolean
if (FEATURE === true) {
  const x = 1
}`,
      { FEATURE: true },
    )

    expect(lua).toContain("x = 1")
    expect(lua).not.toContain("if")
  })

  it("handles strict inequality: FLAG !== false", () => {
    const lua = transpileWithDefine(
      `declare const FEATURE: boolean
if (FEATURE !== false) {
  const x = 1
}`,
      { FEATURE: true },
    )

    expect(lua).toContain("x = 1")
    expect(lua).not.toContain("if")
  })

  it("handles else-if chains", () => {
    const lua = transpileWithDefine(
      `declare const A: boolean
declare const B: boolean
if (A) {
  const x = 1
} else if (B) {
  const y = 2
} else {
  const z = 3
}`,
      { A: false, B: true },
    )

    expect(lua).not.toContain("x = 1")
    expect(lua).toContain("y = 2")
    expect(lua).not.toContain("z = 3")
  })

  it("falls through else-if chain to else", () => {
    const lua = transpileWithDefine(
      `declare const A: boolean
declare const B: boolean
if (A) {
  const x = 1
} else if (B) {
  const y = 2
} else {
  const z = 3
}`,
      { A: false, B: false },
    )

    expect(lua).not.toContain("x = 1")
    expect(lua).not.toContain("y = 2")
    expect(lua).toContain("z = 3")
  })

  it("does not wrap kept then-branch in do...end", () => {
    const lua = transpileWithDefine(
      `declare const FEATURE: boolean
if (FEATURE) {
  ll.OwnerSay("x")
}`,
      { FEATURE: true },
    )

    expect(lua).toContain('ll.OwnerSay("x")')
    expect(lua).not.toContain("do")
    expect(lua).not.toContain("end")
  })

  it("does not wrap kept else-branch in do...end", () => {
    const lua = transpileWithDefine(
      `declare const FEATURE: boolean
if (FEATURE) {
  ll.OwnerSay("x")
} else {
  ll.OwnerSay("y")
}`,
      { FEATURE: false },
    )

    expect(lua).toContain('ll.OwnerSay("y")')
    expect(lua).not.toContain("do")
    expect(lua).not.toContain("end")
  })

  it("delegates unresolvable conditions to normal transpiler", () => {
    const lua = transpileWithDefine(
      `declare const runtime: boolean
if (runtime) {
  const x = 1
}`,
      { FEATURE: true },
    )

    expect(lua).toContain("if runtime then")
  })
})

describe("continue", () => {
  const nativeContinue = /^\s*continue$/m

  it("keeps the increment of a for loop", () => {
    const lua = transpileSimple(`
      for (let i = 0; i < 4; i++) {
        if (i === 1) {
          continue
        }
        print(i)
      }
    `)

    expect(lua).not.toMatch(nativeContinue)
    expect(lua).toMatch(/__continue\d+ = true\s+break/)
    expect(lua).toMatch(/until true\s+if not __continue\d+ then\s+break\s+end[\s\S]*i = i \+ 1/)
  })

  it("keeps the condition of a do loop", () => {
    const lua = transpileSimple(`
      let j = 0
      do {
        j++
        if (j === 2) {
          continue
        }
        print(j)
      } while (j < 4)
    `)

    expect(lua).not.toMatch(nativeContinue)
    expect(lua).toMatch(/__continue\d+ = true\s+break/)
  })

  it("continues a for loop from inside a try", () => {
    const lua = transpileSimple(`
      for (let i = 0; i < 3; i++) {
        try {
          if (i === 1) {
            continue
          }
          print(i)
        } catch (error) {
          print(error)
        }
      }
    `)

    expect(lua).not.toMatch(nativeContinue)
    expect(lua).toMatch(/if ____hasContinued then\s+__continue\d+ = true\s+break\s+end/)
  })

  it("continues the loop, not the switch, from inside a switch", () => {
    const lua = transpileSimple(`
      let k = 0
      while (k < 3) {
        k++
        switch (k) {
          case 2:
            continue
          default:
            print(k)
        }
        print("after", k)
      }
    `)

    expect(lua).not.toMatch(nativeContinue)
    expect(lua).toMatch(
      /until true\s+if __continue\d+ then\s+break\s+end\s+print\([^)]*"after", k\)/,
    )
  })

  it("keeps a native continue in a while loop", () => {
    const lua = transpileSimple(`
      let k = 0
      while (k < 3) {
        k++
        if (k === 2) {
          continue
        }
        print(k)
      }
    `)

    expect(lua).toMatch(nativeContinue)
    expect(lua).not.toContain("__continue")
  })
})

it("leaves ordinary calls named after prototype members out of builder diagnostics", () => {
  const diagnostics = emitDiagnostics(
    { "main.ts": "function valueOf() { return 1 }\nexport const x = valueOf()" },
    {},
  )

  expect(diagnostics.map((diagnostic) => diagnostic.code)).not.toContain(90020)
})

it("leaves property reads on objects named after prototype members intact", () => {
  const lua = transpileSimple("const valueOf = { x: 42 }; export const x = valueOf.x")

  expect(lua).toContain("valueOf.x")
})

it("keeps a captured outer parameter distinct from a one-letter inner parameter", () => {
  const lua = transpileWithOptimize(
    "function outer(longValue: number) { return (a: number) => longValue + a }",
    { minifyNames: true },
  )

  const addition = lua.match(/return (\w+) \+ (\w+)/)!

  expect(addition[1]).not.toBe(addition[2])
  expect(lua).toContain(`function outer(${addition[1]})`)
  expect(lua).toContain(`function(${addition[2]})`)
})

it("passes a filter predicate its value after any implicit self argument", () => {
  const code =
    "declare const arr: number[]; function positive(value: number) { return value > 0 }\nconst x = arr.filter(positive)"

  expect(transpileWithOptimize(code, { filter: true }, false)).toMatch(
    /____filter_fn_\d+\(nil, ____filter_v_\d+\)/,
  )
  expect(transpileWithOptimize(code, { filter: true })).toMatch(
    /____filter_fn_\d+\(____filter_v_\d+\)/,
  )
})

it("does not treat any as evidence of an array", () => {
  const lua = transpileSimple(`
    declare let value: any;
    declare const numbers: number[];
    value.includes("a")
    value = [...value, ...numbers]
  `)

  expect(lua).not.toContain("table.find")
  expect(lua).not.toContain("table.extend")
})

it("preserves a non-array concat method even with array arguments", () => {
  const lua = transpileSimple(`
    interface Custom { concat(xs: number[]): Custom }
    declare let value: Custom
    declare const numbers: number[]
    value = value.concat(numbers)
  `)

  expect(lua).not.toContain("table.extend")
  expect(lua).toContain("value = value:concat(numbers)")
})

it("adjusts independent index results on both sides of a bitwise operation", () => {
  const lua = transpile('const mask = ll.SubStringIndex("a", "a")! | ll.SubStringIndex("bc", "c")!')
  const temps = [...lua.matchAll(/local (\w+) = ll.SubStringIndex/g)].map((match) => match[1])

  expect(temps).toHaveLength(2)
  expect(temps[0]).not.toBe(temps[1])
  expect(lua).toContain(`${temps[0]} - 1`)
  expect(lua).toContain(`${temps[1]} - 1`)
})
