import { expect, test } from "bun:test"
import { formatLua } from "./format-lua"

test("keeps multiline table arguments intact", () => {
  const input = `    send(
        1,
        {
            a = 1,
            b = 2,
            c = 3,
            d = 4,
            e = 5
        },
        3,
        4,
        5
    )`

  expect(formatLua(input)).toBe(input)
})

test("still collapses complete arguments and nested calls", () => {
  const input = "send(\n    1,\n    f(\n        2,\n        3\n    )\n)"

  expect(formatLua(input)).toBe("send(1, f(2, 3))")
})
