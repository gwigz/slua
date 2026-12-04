import { describe, it, expect } from "bun:test"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import * as ts from "typescript"
import { transpileFull as transpile, initFull, createFullProgram, emitDiagnostics } from "./helpers"
import { checkMultiReturnUse, MULTI_RETURN_DIAGNOSTIC_CODE } from "../multi-return"

const TYPES_PATH = resolve(import.meta.dir, "../../../../packages/types/index.d.ts")

const LANG_EXT_PATH = resolve(
  import.meta.dir,
  "../../../../node_modules/@typescript-to-lua/language-extensions/index.d.ts",
)

initFull(readFileSync(TYPES_PATH, "utf-8"), readFileSync(LANG_EXT_PATH, "utf-8"))

function typeErrors(code: string) {
  const program = createFullProgram(code)
  const main = program.getSourceFile("main.ts")

  return ts
    .getPreEmitDiagnostics(program, main)
    .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"))
}

describe("stdlib multi-return typings", () => {
  it("destructures select into locals", () => {
    const code = `
      declare const a: number
      declare const b: number
      const [x, y] = select(1, a, b)
    `

    expect(typeErrors(code)).toEqual([])
    expect(transpile(code)).toContain("local x, y = select(1, a, b)")
  })

  it("types select('#') as a count", () => {
    expect(typeErrors(`const count: number = select("#", 1, 2)`)).toEqual([])
  })

  it("destructures unpack and table.unpack into locals", () => {
    const code = `
      const values = [1, 2, 3]
      const [a, b] = unpack(values)
      const [c, d] = table.unpack(values, 2)
    `

    expect(typeErrors(code)).toEqual([])

    const lua = transpile(code)

    expect(lua).toContain("local a, b = unpack(values)")
    expect(lua).toContain("local c, d = table.unpack(values, 2)")
  })

  it("destructures a byte range and codepoints into locals", () => {
    const code = `
      const [first, second] = string.byte("ab", 1, 2)
      const [cp] = utf8.codepoint("ab", 1, 2)
      const single: number = string.byte("a")
    `

    expect(typeErrors(code)).toEqual([])

    const lua = transpile(code)

    expect(lua).toContain('local first, second = string.byte("ab", 1, 2)')
    expect(lua).toContain('local cp = utf8.codepoint("ab", 1, 2)')
  })

  it("destructures coroutine.yield into locals", () => {
    const code = `
      const co = coroutine.create(() => {
        const [message, count] = coroutine.yield("ready")
        print(message, count)
      })
    `

    expect(typeErrors(code)).toEqual([])
    expect(transpile(code)).toContain('local message, count = coroutine.yield("ready")')
  })

  it("iterates string.gmatch captures", () => {
    const code = `
      for (const [key, value] of string.gmatch("a=1,b=2", "(%w+)=(%w+)")) {
        print(key, value)
      }
    `

    expect(typeErrors(code)).toEqual([])
    expect(transpile(code)).toContain(
      'for key, value in string.gmatch("a=1,b=2", "(%w+)=(%w+)") do',
    )
  })

  it("destructures string.unpack into locals", () => {
    const code = `const [a, b] = string.unpack("BB", "ab")`

    expect(typeErrors(code)).toEqual([])
    expect(transpile(code)).toContain('local a, b = string.unpack("BB", "ab")')
  })

  it("destructures pcall and xpcall into locals", () => {
    const code = `
      declare function risky(this: void, value: number): number
      declare function onError(this: void, error: string): string
      const [ok, result] = pcall(risky, 1)
      const [handled, value] = xpcall(risky, onError, 2)
      print(ok, result, handled, value)
    `

    expect(typeErrors(code)).toEqual([])

    const lua = transpile(code)

    expect(lua).toContain("local ok, result = pcall(risky, 1)")
    expect(lua).toContain("local handled, value = xpcall(risky, onError, 2)")
    expect(lua).not.toContain("unpack")
  })

  it("reads the first pcall value without a table", () => {
    const code = `
      declare function risky(this: void): void
      const ok: boolean = pcall(risky)[0]
      if (pcall(risky)[0] === true) {
        print(ok)
      }
    `

    expect(typeErrors(code)).toEqual([])

    const lua = transpile(code)

    expect(lua).toContain("local ok = (pcall(risky))")
    expect(lua).toContain("if (pcall(risky)) == true then")
  })

  it("destructures string.match captures into locals", () => {
    const code = `
      const [key, value] = string.match("a=1", "(%w+)=(%w+)")
      const whole = string.match("a=1", "%w+")[0]
      print(key, value, whole)
    `

    expect(typeErrors(code)).toEqual([])

    const lua = transpile(code)

    expect(lua).toContain('local key, value = string.match("a=1", "(%w+)=(%w+)")')
    expect(lua).toContain('local whole = (string.match("a=1", "%w+"))')
  })

  it("accepts void callbacks for coroutine.create and coroutine.wrap", () => {
    expect(
      typeErrors(`
        const co = coroutine.create(() => {
          ll.Sleep(1)
        })
        const step = coroutine.wrap(() => {
          ll.Sleep(1)
        })
      `),
    ).toEqual([])
  })
})

describe("stdlib declarations", () => {
  it("emits lljson.null_ as the runtime's lljson.null", () => {
    expect(transpile("const encoded = lljson.encode([lljson.null_])")).toContain(
      "lljson.encode({lljson.null})",
    )
  })

  it("lets lljson options leave out the replacer", () => {
    expect(typeErrors("const encoded = lljson.encode({ a: 1 }, { tight: true })")).toEqual([])
  })

  it("accepts any table where Luau takes {}", () => {
    expect(
      typeErrors(`
        table.clear({ a: 1 })
        const empty: Record<string, number> = lljson.empty_object
      `),
    ).toEqual([])
  })

  it("requires the callback a callback's optional return belongs to", () => {
    expect(typeErrors("table.foreach({ a: 1 })")).not.toEqual([])
  })

  it("leaves out globals SLua removed or runs only locally", () => {
    for (const name of ["getfenv", "setfenv", "loadstring", "collectgarbage", "graphheap"]) {
      expect(typeErrors(`const fn = ${name}`)).not.toEqual([])
    }
  })
})

describe("declarations that resolved to any", () => {
  it("types list functions by their element type", () => {
    expect(
      typeErrors(`
        const kept: number[] = ll.DeleteSubList([1, 2, 3], 0, 0)
        const wrong: string[] = ll.DeleteSubList([1, 2, 3], 0, 0)
      `),
    ).toHaveLength(1)
  })

  it("types rotation as the quaternion library", () => {
    expect(
      typeErrors(`
        const identity: Quaternion = rotation.identity
        const wrong: string = rotation.identity
      `),
    ).toHaveLength(1)
  })
})

describe("asset parameters", () => {
  it("accept an inventory name or a UUID", () => {
    expect(
      typeErrors(`
        declare const sound: UUID
        ll.PlaySound(sound, 1)
        ll.PlaySound("chime", 1)
      `),
    ).toEqual([])
  })
})

describe("typed lists", () => {
  it("accept a list built at runtime", () => {
    expect(
      typeErrors(`
        declare const rules: list
        ll.SetLinkPrimitiveParamsFast(LINK_THIS, rules)
      `),
    ).toEqual([])
  })

  it("still check a literal list", () => {
    expect(typeErrors("ll.SetLinkPrimitiveParamsFast(LINK_THIS, [PRIM_COLOR, 0])")).not.toEqual([])
  })
})

function multiReturnErrors(code: string) {
  return checkMultiReturnUse(createFullProgram(code)).map((diagnostic) => {
    expect(diagnostic.code).toBe(MULTI_RETURN_DIAGNOSTIC_CODE)
    expect(diagnostic.category).toBe(ts.DiagnosticCategory.Error)

    return diagnostic.file!.text.slice(diagnostic.start, diagnostic.start! + diagnostic.length!)
  })
}

describe("multi-return values used whole", () => {
  const prelude = `
    declare function risky(this: void): void
    declare const expected: any
  `

  it("reports a multi-return call used as a condition", () => {
    expect(
      multiReturnErrors(`
        ${prelude}
        if (pcall(risky)) {}
        while (!pcall(risky)) {}
        do {} while ((pcall(risky)))
        for (; string.match("a", "a"); ) {}
        const picked = xpcall(risky, print) ? 1 : 2
        const both = pcall(risky) && true
        const either = false || coroutine.resume(coroutine.running())
      `),
    ).toEqual([
      "pcall(risky)",
      "pcall(risky)",
      "pcall(risky)",
      'string.match("a", "a")',
      "xpcall(risky, print)",
      "pcall(risky)",
      "coroutine.resume(coroutine.running())",
    ])
  })

  it("reports a multi-return call used as an equality operand", () => {
    expect(
      multiReturnErrors(`
        ${prelude}
        const a = (pcall(risky) as any) === true
        const b = expected !== xpcall(risky, print)
        const c = string.match("a", "a") as any == undefined
        const d = expected != pcall(risky)
      `),
    ).toEqual(["pcall(risky)", "xpcall(risky, print)", 'string.match("a", "a")', "pcall(risky)"])
  })

  it("fails the build through the plugin", () => {
    const diagnostics = emitDiagnostics(
      {
        "main.ts": "declare function risky(this: void): void\nif (pcall(risky)) {}",
        "slua.d.ts": readFileSync(TYPES_PATH, "utf-8"),
        "language-extensions.d.ts": readFileSync(LANG_EXT_PATH, "utf-8"),
      },
      {},
    ).filter((diagnostic) => diagnostic.code === MULTI_RETURN_DIAGNOSTIC_CODE)

    expect(diagnostics).toHaveLength(1)
  })

  it("points at reading the first value", () => {
    const [diagnostic] = checkMultiReturnUse(
      createFullProgram(`
        declare function risky(this: void): void
        if (pcall(risky)) {}
      `),
    )

    expect(diagnostic.messageText).toContain("'pcall(...)[0]'")
    expect(diagnostic.messageText).toContain("always truthy")
  })

  it("accepts the first value, destructuring and single-value calls", () => {
    expect(
      multiReturnErrors(`
        ${prelude}
        declare function single(this: void): boolean
        declare function anything(this: void): any
        if (pcall(risky)[0]) {}
        const ok = pcall(risky)[0] === true
        const [succeeded] = pcall(risky)
        const [capture] = string.match("a", "(a)")
        if (!succeeded || capture === undefined) {}
        if (single() && anything() === true) {}
        pcall(risky)
        const values = [...string.match("ab", "(a)(b)")]
      `),
    ).toEqual([])
  })
})
