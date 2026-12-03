/**
 * @module config
 *
 * Read and watch settings notecards with typed defaults.
 *
 * Supports two notecard formats, each gated by a compile-time flag
 * so unused parser code is stripped from the Lua output:
 *
 * - **yml** (`CONFIG_YAML_PARSER`) simple `key: value` pairs, one
 *   per line. Comments (`#`) and blank lines are ignored. Strings,
 *   numbers, and comma-separated arrays are coerced automatically
 *   based on the type of each default value.
 * - **lljson** (`CONFIG_LLJSON_PARSER`) full JSON via `lljson.sldecode`.
 *   Natively supports vectors, rotations, and UUIDs, but you still
 *   need to provide defaults for those types (e.g. `Vector.zero`,
 *   `Quaternion.identity`, `NULL_KEY`).
 *
 * @define Set flags via `@gwigz/slua-tstl-plugin` `define` option.
 * Code guarded by a flag set to `false` is stripped at compile time.
 *
 * @version 0.1.0
 */

/**
 * Supported value types for config entries.
 *
 * - `string` plain text (yml: `\\n` is unescaped to newline)
 * - `number` parsed via `tonumber`
 * - `string[]` yml: comma-separated list, lljson: JSON array
 * - `Vector`, `Quaternion`, `UUID` lljson only, which decodes them natively
 */
export type ConfigValue = string | number | string[] | Vector | Quaternion | UUID

/** A flat key-value config object where every value is a {@link ConfigValue}. */
export type ConfigObject = Record<string, ConfigValue>

/**
 * Options passed to {@link loadConfig} and {@link onConfigChanged}.
 *
 * @typeParam T - The shape of the config object, inferred from `config`.
 */
export interface ConfigOptions<T extends Record<string, ConfigValue>> {
  /**
   * The config object to read into. Mutated in-place by
   * {@link loadConfig} and {@link onConfigChanged}.
   *
   * Keys not present in `config` are ignored when parsing the
   * notecard. The type of each value determines how the raw
   * notecard entry is coerced (number, string, or string array).
   */
  config: T

  /**
   * Notecard format.
   *
   * - `"yml"` (default) simple `key: value` lines.
   * - `"lljson"` JSON decoded via `lljson.sldecode`. Requires
   *   `CONFIG_LLJSON_PARSER` to be set to `true` in the TSTL
   *   plugin define options. The lljson format natively supports
   *   vectors, rotations, and UUIDs, provide appropriate defaults
   *   such as `Vector.zero`, `Quaternion.identity`, or `NULL_KEY`.
   *
   * @default "yml"
   */
  type?: "yml" | "lljson"

  /**
   * Timeout in seconds for notecard reads. If the notecard is not
   * cached and the dataserver does not respond within this time,
   * the callback receives `ok = false`.
   *
   * @default 30
   */
  timeout?: number
}

/**
 * Callback for config operations. On failure `ok` is false and `error` is
 * `"timeout"` (the notecard read timed out) or `"invalid notecard"` (an lljson
 * notecard that doesn't decode to an object).
 */
export type ConfigCallback = (ok: boolean, error?: string) => void

import { spawn } from "../internal/spawn"
import { yieldDataserver } from "../internal/yield-dataserver"

/**
 * @internal Read a notecard line-by-line. If the notecard is not cached
 * (NAK), yields via {@link yieldDataserver} to force it into cache, then
 * retries. Must be called from within a coroutine.
 */
function readNotecardLines(notecard: string, timeout: number): [boolean, string[]] {
  let lines: string[] = []
  let lineNum = 0

  while (true) {
    const line = ll.GetNotecardLineSync(notecard, lineNum)

    if (line === NAK) {
      // Not cached, yield to force cache, then restart
      const [ok] = yieldDataserver(ll.GetNotecardLine(notecard, 0), timeout)

      if (!ok) {
        return [false, []]
      }

      lineNum = 0
      lines = []

      continue
    }

    if (line === EOF) {
      break
    }

    lines.push(line)
    lineNum++
  }

  return [true, lines]
}

/**
 * @internal Parse yml-style `key: value` lines into a flat string map.
 * @define CONFIG_YAML_PARSER
 */
function parseLines(lines: string[]): Record<string, string> {
  const parsed: Record<string, string> = {}

  for (const line of lines) {
    const trimmed = line.trim()

    if (trimmed === "" || trimmed.startsWith("#")) {
      continue
    }

    const sepIndex = trimmed.indexOf(":")

    if (sepIndex === -1) {
      continue
    }

    const key = trimmed.substring(0, sepIndex).trim()
    const value = trimmed.substring(sepIndex + 1).trim()

    parsed[key] = value
  }

  return parsed
}

/**
 * @internal Apply yml-parsed string values to a config object, coercing types based on defaults.
 * @define CONFIG_YAML_PARSER
 */
function applyConfig(config: ConfigObject, parsed: Record<string, string>) {
  for (const key in parsed) {
    if (config[key] === undefined) {
      continue
    }

    const value = parsed[key]
    const existing = config[key]

    if (typeof existing === "number") {
      const num = tonumber(value)

      if (num !== undefined) {
        config[key] = num
      }
    } else if (Array.isArray(existing)) {
      if (value === "") {
        config[key] = []
      } else {
        config[key] = value.split(",").map((s: string) => s.trim())
      }
    } else {
      config[key] = value.replaceAll("\\n", "\n")
    }
  }
}

/**
 * @internal Dispatch to the correct parser based on `type` and compile-time flags.
 *
 * @define Both `CONFIG_YAML_PARSER` and `CONFIG_LLJSON_PARSER` are evaluated at
 * compile time. When a flag is `false`, the entire guarded block (including any
 * helper functions it calls) is stripped from the Lua output by dead code elimination.
 */
function applyFromLines(
  config: ConfigObject,
  lines: string[],
  type: "yml" | "lljson",
): string | undefined {
  if (CONFIG_LLJSON_PARSER) {
    if (type === "lljson") {
      // Typed as a multi-return so the result destructures into two locals
      const tryDecode = pcall as (
        this: void,
        decode: typeof lljson.sldecode,
        text: string,
      ) => LuaMultiReturn<[boolean, unknown]>

      const [ok, decoded] = tryDecode(lljson.sldecode, lines.join("\n"))

      if (!ok || typeof decoded !== "object" || decoded === null) {
        return "invalid notecard"
      }

      // lljson decodes to proper types natively (including vectors,
      // rotations, UUIDs), so we just assign known keys directly.
      const values = decoded as Record<string, ConfigValue>

      for (const key in config) {
        if (key in values) {
          config[key] = values[key]
        }
      }

      return undefined
    }
  }

  if (CONFIG_YAML_PARSER) {
    applyConfig(config, parseLines(lines))
  }

  return undefined
}

/** @internal Read, apply and report one notecard load. Runs inside a coroutine. */
function reload(
  notecard: string,
  config: ConfigObject,
  type: "yml" | "lljson",
  timeout: number,
  callback: ConfigCallback,
) {
  const [ok, lines] = readNotecardLines(notecard, timeout)

  if (!ok) {
    callback(false, "timeout")

    return
  }

  const failure = applyFromLines(config, lines, type)

  if (failure === undefined) {
    callback(true)
  } else {
    callback(false, failure)
  }
}

/**
 * Read a settings notecard and apply values to `config` in-place.
 *
 * @typeParam T - Config shape, inferred from `options.config`.
 * @param notecard - Name of the notecard in the object's inventory.
 * @param options - Config options including the target object and optional format.
 * @param callback - Called once the notecard has been read and applied.
 *
 * @example
 * ```ts
 * const config = {
 *   PRIVATE_CHANNEL: -1731704569,
 *   WELCOME_MESSAGE: "Welcome",
 *   ADMIN_KEYS: ["00000000-0000-0000-0000-000000000000"],
 * }
 *
 * loadConfig("settings.yml", { config }, () => {
 *   ll.Say(config.PRIVATE_CHANNEL, config.WELCOME_MESSAGE)
 * })
 * ```
 *
 * @example Using lljson (requires `CONFIG_LLJSON_PARSER: true`):
 * ```ts
 * const config = {
 *   SPAWN_POS: Vector.zero,
 *   SPAWN_ROT: Quaternion.identity,
 *   OWNER: NULL_KEY,
 *   RADIUS: 10,
 * }
 *
 * loadConfig("config.json", { config, type: "lljson" }, () => {
 *   ll.SetPos(config.SPAWN_POS)
 * })
 * ```
 */
export function loadConfig<T extends Record<string, ConfigValue>>(
  notecard: string,
  options: ConfigOptions<T>,
  callback: ConfigCallback,
) {
  const config = options.config
  const type = options.type ?? "yml"
  const timeout = options.timeout ?? 30

  spawn(() => reload(notecard, config, type, timeout, callback))
}

/**
 * Watch for changes to a settings notecard and re-parse on update.
 *
 * Each time the notecard's inventory key changes, `config` is
 * reset to a snapshot taken at registration time, then re-parsed
 * from the updated notecard, the same object is mutated in-place. A notecard
 * that isn't full perm has no readable key, so it reloads on every inventory change.
 *
 * @typeParam T - Config shape, inferred from `options.config`.
 * @param notecard - Name of the notecard in the object's inventory.
 * @param options - Config options including the target object and optional format.
 * @param callback - Called once the config has been re-applied.
 *
 * @note Creates a persistent `changed` event listener. Call once per notecard.
 *
 * @example
 * ```ts
 * const config = { CHANNEL: 0, MESSAGE: "" }
 *
 * loadConfig("settings.yml", { config }, () => {
 *   onConfigChanged("settings.yml", { config }, () => {
 *     ll.Say(config.CHANNEL, "Config reloaded")
 *   })
 * })
 * ```
 */
export function onConfigChanged<T extends Record<string, ConfigValue>>(
  notecard: string,
  options: ConfigOptions<T>,
  callback: ConfigCallback,
) {
  let lastKey = ll.GetInventoryKey(notecard)
  const config = options.config
  const snapshot = { ...config } as T
  const type = options.type ?? "yml"
  const timeout = options.timeout ?? 30

  LLEvents.on("changed", (changed) => {
    if ((changed & CHANGED_INVENTORY) === 0) {
      return
    }

    const currentKey = ll.GetInventoryKey(notecard)

    // A notecard that isn't full perm always reads NULL_KEY, so any inventory
    // change might be an edit to it
    if (currentKey === lastKey && currentKey !== NULL_KEY) {
      return
    }

    lastKey = currentKey

    spawn(() => {
      // Reset to snapshot then re-apply
      for (const key in snapshot) {
        config[key] = snapshot[key]
      }

      reload(notecard, config, type, timeout, callback)
    })
  })
}
