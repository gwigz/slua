import { describe, it, expect, beforeEach, afterEach } from "bun:test"
import { setup, teardown } from "../testing"
import { resume, spawn } from "./spawn"

beforeEach(() => setup())
afterEach(() => teardown())

describe("spawn", () => {
  it("raises an error thrown inside the coroutine", () => {
    expect(() =>
      spawn(() => {
        error("boom", 0)
      }),
    ).toThrow("boom")
  })
})

describe("resume", () => {
  it("raises an error thrown inside the coroutine", () => {
    const co = coroutine.create(() => {
      error("boom", 0)
    })

    expect(() => resume(co)).toThrow("boom")
  })
})
