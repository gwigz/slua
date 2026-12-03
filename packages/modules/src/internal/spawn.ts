/**
 * @internal Run `fn` in a new coroutine. The coroutine starts immediately.
 *
 * Shared by `config` and `yield` modules so the create + resume
 * boilerplate isn't duplicated in the Lua output.
 */
export function spawn(fn: (this: void) => void) {
  const co = coroutine.create(fn)

  resume(co)

  return co
}

/**
 * @internal Resume `co` and raise any error it ended with. A bare
 * `coroutine.resume` returns the error as a value, so a failure inside
 * a spawned body would otherwise vanish.
 */
export function resume(co: LuaThread, ...args: any[]) {
  const [ok, message] = coroutine.resume(co, ...args)

  if (!ok) {
    error(message, 0)
  }
}
