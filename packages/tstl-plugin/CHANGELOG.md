# @gwigz/slua-tstl-plugin

## 1.13.1

### Patch Changes

- [`52af394`](https://github.com/gwigz/slua/commit/52af394449667d2e833e60c0b1b400cbc2eaf50c) Thanks [@gwigz](https://github.com/gwigz)! - Validate tagged JSON keys and values, restore testing globals on teardown, and preserve variable bindings, callbacks and exports during compilation. Correct generated API types and improve viewer request handling and log streaming.

- [#222](https://github.com/gwigz/slua/pull/222) [`875ac74`](https://github.com/gwigz/slua/commit/875ac7433e60917acbbb2b6bda02b2b50bc1ed63) Thanks [@gwigz](https://github.com/gwigz)! - Use the same Lua syntax tree traversal for identifier shortening and expression transforms, preserving the order in which names are assigned.
- Updated dependencies [[`52af394`](https://github.com/gwigz/slua/commit/52af394449667d2e833e60c0b1b400cbc2eaf50c)]:
  - @gwigz/slua-types@1.7.1

## 1.13.0

### Minor Changes

- [#220](https://github.com/gwigz/slua/pull/220) [`ab35830`](https://github.com/gwigz/slua/commit/ab3583035ee307178bed341cb1673fd80ac9636e) Thanks [@gwigz](https://github.com/gwigz)! - A record with the keys 1 to n in order, such as `{ [Field.Score]: 0, [Field.Name]: "" }` with `const enum` members, compiles to a plain list, `{0, ""}`. The table is the same and the script is smaller. A field that starts as `undefined` is written as `nil` in its place. Records with a gap or another key keep their keys, and so do ones made mostly of locals, which a list would have to copy

## 1.12.4

### Patch Changes

- [#218](https://github.com/gwigz/slua/pull/218) [`5c60496`](https://github.com/gwigz/slua/commit/5c604962eee3cc3c8a9edfc94cb57f66e5391a72) Thanks [@gwigz](https://github.com/gwigz)! - Scripts can call `bit32` directly: `bit32.countrz(x)` no longer stops with "Invalid ambient identifier name 'bit32'", and a script's own variable named `bit32` is no longer read as the library

- [#218](https://github.com/gwigz/slua/pull/218) [`5c60496`](https://github.com/gwigz/slua/commit/5c604962eee3cc3c8a9edfc94cb57f66e5391a72) Thanks [@gwigz](https://github.com/gwigz)! - A minus in front of a negative value, such as `-Row.Start` with `Start = -380` or `-(-x)`, compiles to `-(-380)` instead of `--380`, which Luau read as a comment

## 1.12.3

### Patch Changes

- [#216](https://github.com/gwigz/slua/pull/216) [`c6f89df`](https://github.com/gwigz/slua/commit/c6f89df9c8fe9662b39ff52110d13c0c7e129899) Thanks [@gwigz](https://github.com/gwigz)! - `arr.push(...rest)` and `arr = [...arr, ...rest]` on a function's own rest parameter no longer compile to an undeclared variable

## 1.12.2

### Patch Changes

- [#206](https://github.com/gwigz/slua/pull/206) [`05ee6d7`](https://github.com/gwigz/slua/commit/05ee6d7b44ad74e8c36b25563e567465cf733598) Thanks [@gwigz](https://github.com/gwigz)! - The filter optimization no longer crashes on optional calls (`fn?.(x)`), and its temps no longer shadow an optional chain's

## 1.12.1

### Patch Changes

- [#204](https://github.com/gwigz/slua/pull/204) [`089835e`](https://github.com/gwigz/slua/commit/089835edfcbf52e2393bf982415862c4b0a3066c) Thanks [@gwigz](https://github.com/gwigz)! - Keep `tostring` when a template literal is a single number interpolation (`` `${n}` ``) with `numericConcat` on, so the result is a string

## 1.12.0

### Minor Changes

- [`84e7eec`](https://github.com/gwigz/slua/commit/84e7eec5bd56e3c4f7412f9ca3b41560ee36a01c) Thanks [@gwigz](https://github.com/gwigz)! - type pcall, xpcall and string.match as LuaMultiReturn so destructuring them works, and report error 90030 when a multi-return call is used whole as a condition or an equality operand. breaking: `pcall(f) === true` and `if (pcall(f))` no longer compile, use `pcall(f)[0]`

### Patch Changes

- [`57dba84`](https://github.com/gwigz/slua/commit/57dba84c37bb24ab89f939b4105e4acb304b94c2) Thanks [@gwigz](https://github.com/gwigz)! - `() => fn()` collapses to `fn` only when `fn` is a function declaration, an import or a const declared before the arrow, and `() => { fn() }` only when `fn` returns nothing

- [`9d66a54`](https://github.com/gwigz/slua/commit/9d66a548aa683b847279af5fd4a0244657e02c18) Thanks [@gwigz](https://github.com/gwigz)! - a builder callback with statements besides its `return`, and a `$` builder the plugin can't flatten, report error 90020 instead of dropping code or failing on TSTL's invalid ambient identifier

- [`c8c744b`](https://github.com/gwigz/slua/commit/c8c744b53b65998c9e15f960e2bb4a26242451f7) Thanks [@gwigz](https://github.com/gwigz)! - a compound bitwise assignment such as `arr[next()] |= 4` evaluates its table and key once

- [`6ce3eb8`](https://github.com/gwigz/slua/commit/6ce3eb8057063148044eb17512e9715330c629b2) Thanks [@gwigz](https://github.com/gwigz)! - define folding keeps a folded branch's locals in their own scope, leaves parameters and locals that share a define's name alone, replaces shorthand `{ DEBUG }`, and folds `&&`, `||` and `?:` with JS truthiness

- [`7f0f1d5`](https://github.com/gwigz/slua/commit/7f0f1d531a6fcfa4f6ff173040ea2ffb8ec24027) Thanks [@gwigz](https://github.com/gwigz)! - the filter optimization only inlines callbacks that take the value alone, so a callback reading the index or the array keeps TSTL's filter

- [`1a54880`](https://github.com/gwigz/slua/commit/1a548805df42ba7228a752b36b2ea3f1340816de) Thanks [@gwigz](https://github.com/gwigz)! - foldBitwise no longer writes a `--[[ a | b ]]` comment into the printed text, which could land inside a string or a decimal, and leaves shifts by 32 or more to bit32

- [`889277b`](https://github.com/gwigz/slua/commit/889277b6ba94f8c1d9e859c96fe39aa5ccb9643f) Thanks [@gwigz](https://github.com/gwigz)! - negative literal and constant `@indexArg` values pass through unchanged, and a DetectedEvent index is made 0-based when destructured, read through `?.` or read as `event["index"]`

- [`99325e4`](https://github.com/gwigz/slua/commit/99325e4af750481708e791a5648b1d1497000672) Thanks [@gwigz](https://github.com/gwigz)! - the indexOf optimization keeps a bare `string.find` only in conditions and compares it with nil where the presence check is used as a value

- [`b854c4a`](https://github.com/gwigz/slua/commit/b854c4af7096393663e77992b527296fa6deccdd) Thanks [@gwigz](https://github.com/gwigz)! - `continue` in a `for` or `do` loop no longer skips the increment or the condition, and `continue` inside a `switch` continues the loop instead of only leaving the switch

- [`0eb8407`](https://github.com/gwigz/slua/commit/0eb840764bdf8aa49a8e29ec0296c8fdff2ebb3f) Thanks [@gwigz](https://github.com/gwigz)! - minifyNames no longer gives an inner local a name an enclosing block still uses, and names a local function before renaming its body so recursion keeps working

- [`2caa5b7`](https://github.com/gwigz/slua/commit/2caa5b74347436504d1433ae3943fe7d06fec606) Thanks [@gwigz](https://github.com/gwigz)! - shaking keeps the declarations a module's top-level statements use, so `add("boot")` no longer outlives `add`

- [`504044d`](https://github.com/gwigz/slua/commit/504044dfbc3e4f4f051c5016c63d99afd21b3407) Thanks [@gwigz](https://github.com/gwigz)! - lljson options take no required replacer, Luau `{}` maps to any table, a callback whose return is optional stays required, the event name aliases list their events again, and `lljson.null_` emits as `lljson.null`. breaking: getfenv, setfenv, loadstring, collectgarbage, graphheap and graphuserheap are no longer declared, since SLua removed them or runs them only locally

- [`5a726c5`](https://github.com/gwigz/slua/commit/5a726c5bdfd80b6f2afdcdb28fc9012d974aa6ba) Thanks [@gwigz](https://github.com/gwigz)! - `replace` and `replaceAll` map to `ll.ReplaceSubString` only with a string search and replacement, `substring` follows JS for negative and reversed literal bounds, and a JSON reviver, replacer or indent reports error 90021 instead of reaching lljson
- Updated dependencies [[`edf5d26`](https://github.com/gwigz/slua/commit/edf5d26222e84fbd1ff3ca82b7962f0ae3e91f1a), [`7f6997f`](https://github.com/gwigz/slua/commit/7f6997f655c0a4239878ad894b9998b67189d808), [`f12381d`](https://github.com/gwigz/slua/commit/f12381d90d9f1f5b1a6a0be7dc93547cfa55b74f), [`c33fe4b`](https://github.com/gwigz/slua/commit/c33fe4ba1a6a4719a3dabd32f4e278e3b9cfb4be), [`f12107f`](https://github.com/gwigz/slua/commit/f12107fee737eb87884bb81b99d503ea748e96ec), [`84e7eec`](https://github.com/gwigz/slua/commit/84e7eec5bd56e3c4f7412f9ca3b41560ee36a01c), [`9d25975`](https://github.com/gwigz/slua/commit/9d25975de8f1dec0cb597fd8fdbe1b1bdb0179d9), [`504044d`](https://github.com/gwigz/slua/commit/504044dfbc3e4f4f051c5016c63d99afd21b3407), [`9bb2568`](https://github.com/gwigz/slua/commit/9bb2568654d54a7cfe7e2bcb1357964f6c088147)]:
  - @gwigz/slua-types@1.7.0

## 1.11.0

### Minor Changes

- [#191](https://github.com/gwigz/slua/pull/191) [`1351506`](https://github.com/gwigz/slua/commit/1351506cf21e296969491ffb24039307a689690c) Thanks [@gwigz](https://github.com/gwigz)! - emit string concatenation flat: `+` chains and template literals print as `a .. b .. c` instead of `(a .. b) .. c`, which Luau compiles to one `CONCAT` and darklua parses without the nesting slowdown

- [#173](https://github.com/gwigz/slua/pull/173) [`70442ca`](https://github.com/gwigz/slua/commit/70442ca9602e7185d4de3e18381c1ad734b38b07) Thanks [@gwigz](https://github.com/gwigz)! - rename camelCase ruleset dict keys to their snake_case lua keys, report keys that can't be renamed at compile time

### Patch Changes

- Updated dependencies [[`60d3cf0`](https://github.com/gwigz/slua/commit/60d3cf022d5c9a07463d030162dff673425ce571), [`70442ca`](https://github.com/gwigz/slua/commit/70442ca9602e7185d4de3e18381c1ad734b38b07), [`70442ca`](https://github.com/gwigz/slua/commit/70442ca9602e7185d4de3e18381c1ad734b38b07)]:
  - @gwigz/slua-types@1.6.0

## 1.10.0

### Minor Changes

- [`91254d0`](https://github.com/gwigz/slua/commit/91254d02bc0290bbe75eeca7b719868afe100d42) Thanks [@gwigz](https://github.com/gwigz)! - include `tableClear` in `optimize: true`, since `table.clear` keeps the same capacity as `__TS__ArraySetLength` without the helper

### Patch Changes

- [`4d3e69a`](https://github.com/gwigz/slua/commit/4d3e69a3693b0682f13b3ab3500070f0b39ebafe) Thanks [@gwigz](https://github.com/gwigz)! - parenthesize `if` expressions used as operands, callees, or indexed tables, so `(ok ? 1 : 2) + n` no longer compiles to `if ok then 1 else 2 + n`

## 1.9.0

### Minor Changes

- [`b57aad1`](https://github.com/gwigz/slua/commit/b57aad107cc48ee43c836e2f38984d72219234ea) Thanks [@gwigz](https://github.com/gwigz)! - add `reportLualib` option to warn with the lualib helpers each output file uses, and native alternatives where known

- [`c33ae67`](https://github.com/gwigz/slua/commit/c33ae67d2480206e4b847ff120f263d698ab744f) Thanks [@gwigz](https://github.com/gwigz)! - add `tableClear` optimize flag to compile `arr.length = 0` to `table.clear(arr)` instead of the `__TS__ArraySetLength` lualib helper

### Patch Changes

- [`850000a`](https://github.com/gwigz/slua/commit/850000aaadff69c37c7e583b7db0d12ad95e3797) Thanks [@gwigz](https://github.com/gwigz)! - leave `push` on `any`-typed values to TSTL instead of rewriting it to `table.append`/`table.extend`

## 1.8.1

### Patch Changes

- [`5cabddd`](https://github.com/gwigz/slua/commit/5cabdddc04101f8c6d66d97dd7c227c372682947) Thanks [@gwigz](https://github.com/gwigz)! - transpile multi-value and spread `arr.push()` statements to native `table.append`/`table.extend` instead of the `__TS__ArrayPush` lualib helper
- Updated dependencies [[`543a638`](https://github.com/gwigz/slua/commit/543a638fa9a10bcd74d429cdce0e365da1429b2a)]:
  - @gwigz/slua-types@1.5.2

## 1.8.0

### Minor Changes

- [#113](https://github.com/gwigz/slua/pull/113) [`0acf6d4`](https://github.com/gwigz/slua/commit/0acf6d46c7abbc273977b4af1acc74f293b8b600) Thanks [@gwigz](https://github.com/gwigz)! - fix lualib warning and filter inlining for bundled builds

## 1.7.0

### Minor Changes

- [#104](https://github.com/gwigz/slua/pull/104) [`4e28ded`](https://github.com/gwigz/slua/commit/4e28ded6567e9e8ffdc61234f9891d27da8f3fa7) Thanks [@gwigz](https://github.com/gwigz)! - warn when luaLibImport is not "inline"

### Patch Changes

- [#109](https://github.com/gwigz/slua/pull/109) [`7e4d9de`](https://github.com/gwigz/slua/commit/7e4d9de96ac6b06747f7917a0d81d2442d996e7c) Thanks [@gwigz](https://github.com/gwigz)! - spread tuple options like `customHeader` into the flat parameter list instead of emitting a nested table

- [#109](https://github.com/gwigz/slua/pull/109) [`7e4d9de`](https://github.com/gwigz/slua/commit/7e4d9de96ac6b06747f7917a0d81d2442d996e7c) Thanks [@gwigz](https://github.com/gwigz)! - add prepack scripts so packing always builds fresh output

- Updated dependencies [[`0e5436f`](https://github.com/gwigz/slua/commit/0e5436f91d911530e52c69621755ab16e5e212e5)]:
  - @gwigz/slua-types@1.5.0

## 1.6.0

### Minor Changes

- [`0fa449d`](https://github.com/gwigz/slua/commit/0fa449d288f936d2f266b3177379257179cda260) Thanks [@gwigz](https://github.com/gwigz)! - add `simplifyNilChecks` optimize flag to rewrite `not (x ~= nil)` as `x == nil`

- [`2de3436`](https://github.com/gwigz/slua/commit/2de3436709e66565f5ba1622c34741c8e823949e) Thanks [@gwigz](https://github.com/gwigz)! - optimized string transforms for literal needles:
  - drop the `1, true` plain-text args from `string.find` (`indexOf`/`includes`/`startsWith`) when the needle is a magic-free string literal ([#69](https://github.com/gwigz/slua/issues/69))
  - compile `startsWith`/`endsWith` with a literal needle to a `string.sub` comparison, empty literal folds to `true` ([#68](https://github.com/gwigz/slua/issues/68))

### Patch Changes

- [`0b86fd0`](https://github.com/gwigz/slua/commit/0b86fd01cdb2c48d0dc5a0f2fa2eb97daa4a09f2) Thanks [@gwigz](https://github.com/gwigz)! - generate the minifier's reserved global-name set from the SLua definitions

- [`5869ca1`](https://github.com/gwigz/slua/commit/5869ca116ddc01d9139f6601f1298dadb7e18aa8) Thanks [@gwigz](https://github.com/gwigz)! - transpile variable `str.endsWith(x)` to a native suffix compare instead of the `__TS__StringEndsWith` lualib helper

- [`02ca356`](https://github.com/gwigz/slua/commit/02ca356b57b75c0b7b7696e79a791da74faf0ec1) Thanks [@gwigz](https://github.com/gwigz)! - extend `shortenTemps` to cover all plugin-generated `____<name>_<n>` temps, not just TSTL destructuring results

- Updated dependencies [[`6225982`](https://github.com/gwigz/slua/commit/6225982123548d13b5e92ffacc5f339bf1b6299d), [`b09c9b3`](https://github.com/gwigz/slua/commit/b09c9b3eeb0c8d65bdd97045394d30574c34907e)]:
  - @gwigz/slua-types@1.4.1

## 1.5.0

### Minor Changes

- [`f1decd2`](https://github.com/gwigz/slua/commit/f1decd288d7f3128b1e7ff0f66f7cda77ef8adae) Thanks [@gwigz](https://github.com/gwigz)! - add `setGltfOverrides` fluent builder for gltf material override parameter lists

- [`02eb635`](https://github.com/gwigz/slua/commit/02eb635b9e7e595826f3ff5f7cefad42443405cb) Thanks [@gwigz](https://github.com/gwigz)! - BREAKING: replace `castRay` and `httpRequest` fluent builders with options-object overloads that compile to flat parameter lists at build time, enabling use as expressions

- [`19fbb83`](https://github.com/gwigz/slua/commit/19fbb838ac5ab39353f0f144f05c8dc50627916c) Thanks [@gwigz](https://github.com/gwigz)! - BREAKING: prefix plugin globals with `$` to avoid collisions with user code (`setPrimParams` → `$setPrimParams`, `castRay` → `$castRay`, etc.)

- [`bf54421`](https://github.com/gwigz/slua/commit/bf54421d2e299c6e8144f46e9614cfc0d118739d) Thanks [@gwigz](https://github.com/gwigz)! - compile-time constant folding for bitwise expressions with inline comment annotation

### Patch Changes

- Updated dependencies [[`f1decd2`](https://github.com/gwigz/slua/commit/f1decd288d7f3128b1e7ff0f66f7cda77ef8adae), [`6d9a857`](https://github.com/gwigz/slua/commit/6d9a8570901c7c2ec4cb27fa7069bcd660ea66e1), [`02eb635`](https://github.com/gwigz/slua/commit/02eb635b9e7e595826f3ff5f7cefad42443405cb), [`19fbb83`](https://github.com/gwigz/slua/commit/19fbb838ac5ab39353f0f144f05c8dc50627916c), [`bf54421`](https://github.com/gwigz/slua/commit/bf54421d2e299c6e8144f46e9614cfc0d118739d), [`7ecee67`](https://github.com/gwigz/slua/commit/7ecee67d1d9cc3721cd88034f6fd659917256e03)]:
  - @gwigz/slua-types@1.4.0

## 1.4.0

### Minor Changes

- [`bf433d8`](https://github.com/gwigz/slua/commit/bf433d89df35c7dabedcc16613008b01c634398e) Thanks [@gwigz](https://github.com/gwigz)! - zero-cost fluent builder chains for prim, particle, camera, http, cast-ray, character, and rez parameter lists

### Patch Changes

- Updated dependencies [[`bf433d8`](https://github.com/gwigz/slua/commit/bf433d89df35c7dabedcc16613008b01c634398e)]:
  - @gwigz/slua-types@1.3.0

## 1.3.1

### Patch Changes

- [`491e4c5`](https://github.com/gwigz/slua/commit/491e4c546629de8b5894bbf9a39d1ac9ae274a0a) Thanks [@gwigz](https://github.com/gwigz)! - fix `workspace:^` dependency on `@gwigz/slua-types`

## 1.3.0

### Minor Changes

- [`5b1619b`](https://github.com/gwigz/slua/commit/5b1619b1ccccf8e6e3166a34882fc512e4463fea) Thanks [@gwigz](https://github.com/gwigz)! - add opt-in tree-shaking via `./shake` export

## 1.2.0

### Minor Changes

- [`c8d8b88`](https://github.com/gwigz/slua/commit/c8d8b88b752927587385190836294330ed130650) Thanks [@gwigz](https://github.com/gwigz)! - add compile-time `define` option with dead code elimination

## 1.1.0

### Minor Changes

- [`0fbecf9`](https://github.com/gwigz/slua/commit/0fbecf99e8ce448fee0b29a7a572ae6bc1ed2286) Thanks [@gwigz](https://github.com/gwigz)! - add `optimize` option with output optimization flags and new string transforms

## 1.0.0

### Patch Changes

- Updated dependencies [[`206ed57`](https://github.com/gwigz/slua/commit/206ed5781ef2708769e367e6efa4bf00587499e9)]:
  - @gwigz/slua-types@1.0.0
