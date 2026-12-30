# @gwigz/slua-modules

## 0.7.2

### Patch Changes

- [`52af394`](https://github.com/gwigz/slua/commit/52af394449667d2e833e60c0b1b400cbc2eaf50c) Thanks [@gwigz](https://github.com/gwigz)! - Validate tagged JSON keys and values, restore testing globals on teardown, and preserve variable bindings, callbacks and exports during compilation. Correct generated API types and improve viewer request handling and log streaming.

- [#222](https://github.com/gwigz/slua/pull/222) [`875ac74`](https://github.com/gwigz/slua/commit/875ac7433e60917acbbb2b6bda02b2b50bc1ed63) Thanks [@gwigz](https://github.com/gwigz)! - Share response handling for `kvCreate`, `kvUpdate` and `kvDelete` so scripts using all three emit less Lua.
- Updated dependencies [[`52af394`](https://github.com/gwigz/slua/commit/52af394449667d2e833e60c0b1b400cbc2eaf50c)]:
  - @gwigz/slua-types@1.7.1

## 0.7.1

### Patch Changes

- [`2c86deb`](https://github.com/gwigz/slua/commit/2c86debf01d51a4b335bc50a43b4020223c6d166) Thanks [@gwigz](https://github.com/gwigz)! - onConfigChanged reloads a notecard that is not full perm on every inventory change, since its key always reads as NULL_KEY

- [`16ef4d4`](https://github.com/gwigz/slua/commit/16ef4d4f2cae2e7cf608ceb7e20cbc1750e28153) Thanks [@gwigz](https://github.com/gwigz)! - config values may be vectors, rotations and keys, which the lljson format decodes natively

- [`8c6d847`](https://github.com/gwigz/slua/commit/8c6d847178a664a6f9d8badf7daff485049c407a) Thanks [@gwigz](https://github.com/gwigz)! - fetch reports a throttled request at once instead of waiting out its timeout

- [`0a8884a`](https://github.com/gwigz/slua/commit/0a8884a3208137487b4f46a675b3355f0cf89cfd) Thanks [@gwigz](https://github.com/gwigz)! - config and yield raise errors from their coroutines instead of dropping them, and config reports a timeout or an lljson notecard that doesn't decode to an object through its callback

- [`56bc1e5`](https://github.com/gwigz/slua/commit/56bc1e5d5cee3bd0de201d50a202155860486df4) Thanks [@gwigz](https://github.com/gwigz)! - throttle keeps working after the wrapped function throws

- [`a410e55`](https://github.com/gwigz/slua/commit/a410e55f349afeb3d8857c0d1b2e14caa2f523d8) Thanks [@gwigz](https://github.com/gwigz)! - `slua-modules add` rejects names inherited from Object, such as `toString`, instead of crashing

- [`c7886ba`](https://github.com/gwigz/slua/commit/c7886bac484fb8dbd8efe2bd5c0c2b9d4923e8c3) Thanks [@gwigz](https://github.com/gwigz)! - kvSize reads the `1,used,total` reply and reports a failed request, and dialog and textBox ignore other avatars speaking on the same channel
- Updated dependencies [[`edf5d26`](https://github.com/gwigz/slua/commit/edf5d26222e84fbd1ff3ca82b7962f0ae3e91f1a), [`7f6997f`](https://github.com/gwigz/slua/commit/7f6997f655c0a4239878ad894b9998b67189d808), [`f12381d`](https://github.com/gwigz/slua/commit/f12381d90d9f1f5b1a6a0be7dc93547cfa55b74f), [`c33fe4b`](https://github.com/gwigz/slua/commit/c33fe4ba1a6a4719a3dabd32f4e278e3b9cfb4be), [`f12107f`](https://github.com/gwigz/slua/commit/f12107fee737eb87884bb81b99d503ea748e96ec), [`84e7eec`](https://github.com/gwigz/slua/commit/84e7eec5bd56e3c4f7412f9ca3b41560ee36a01c), [`9d25975`](https://github.com/gwigz/slua/commit/9d25975de8f1dec0cb597fd8fdbe1b1bdb0179d9), [`504044d`](https://github.com/gwigz/slua/commit/504044dfbc3e4f4f051c5016c63d99afd21b3407), [`9bb2568`](https://github.com/gwigz/slua/commit/9bb2568654d54a7cfe7e2bcb1357964f6c088147)]:
  - @gwigz/slua-types@1.7.0

## 0.7.0

### Minor Changes

- [#113](https://github.com/gwigz/slua/pull/113) [`0acf6d4`](https://github.com/gwigz/slua/commit/0acf6d46c7abbc273977b4af1acc74f293b8b600) Thanks [@gwigz](https://github.com/gwigz)! - more accurate testing mocks

## 0.6.0

### Minor Changes

- [#106](https://github.com/gwigz/slua/pull/106) [`badc8c6`](https://github.com/gwigz/slua/commit/badc8c6b8691cc6c071682836997ae4558bd7b27) Thanks [@gwigz](https://github.com/gwigz)! - vendoring cli, `add <module>` copies module source into your project

### Patch Changes

- [#109](https://github.com/gwigz/slua/pull/109) [`7e4d9de`](https://github.com/gwigz/slua/commit/7e4d9de96ac6b06747f7917a0d81d2442d996e7c) Thanks [@gwigz](https://github.com/gwigz)! - exclude test files from the published tarball

- [#109](https://github.com/gwigz/slua/pull/109) [`7e4d9de`](https://github.com/gwigz/slua/commit/7e4d9de96ac6b06747f7917a0d81d2442d996e7c) Thanks [@gwigz](https://github.com/gwigz)! - fix vendored yield builds, `fetch` now builds the `ll.HTTPRequest` parameter list at runtime instead of relying on the `$httpRequest` inline transform

- Updated dependencies [[`0e5436f`](https://github.com/gwigz/slua/commit/0e5436f91d911530e52c69621755ab16e5e212e5)]:
  - @gwigz/slua-types@1.5.0

## 0.5.0

### Minor Changes

- [`be8cebb`](https://github.com/gwigz/slua/commit/be8cebbf9c40bb98725fdfc7e2eddbf6c8c03eb7) Thanks [@gwigz](https://github.com/gwigz)! - add utilities module with debounce, throttle, and cooldown

### Patch Changes

- [`3ce1aa6`](https://github.com/gwigz/slua/commit/3ce1aa64b76bbea025cce9e37a3dfb71c865ca2c) Thanks [@gwigz](https://github.com/gwigz)! - use sync notecard reading in yield module with async fallback on cache miss

- Updated dependencies [[`6225982`](https://github.com/gwigz/slua/commit/6225982123548d13b5e92ffacc5f339bf1b6299d), [`b09c9b3`](https://github.com/gwigz/slua/commit/b09c9b3eeb0c8d65bdd97045394d30574c34907e)]:
  - @gwigz/slua-types@1.4.1

## 0.4.0

### Minor Changes

- [`9c932fa`](https://github.com/gwigz/slua/commit/9c932fa8948c3bf28a7ef8c39a2c9daebefa86dd) Thanks [@gwigz](https://github.com/gwigz)! - rename yield `httpRequest` to `fetch` with options object matching the plugin's `httpRequest` global

### Patch Changes

- Updated dependencies [[`f1decd2`](https://github.com/gwigz/slua/commit/f1decd288d7f3128b1e7ff0f66f7cda77ef8adae), [`6d9a857`](https://github.com/gwigz/slua/commit/6d9a8570901c7c2ec4cb27fa7069bcd660ea66e1), [`02eb635`](https://github.com/gwigz/slua/commit/02eb635b9e7e595826f3ff5f7cefad42443405cb), [`19fbb83`](https://github.com/gwigz/slua/commit/19fbb838ac5ab39353f0f144f05c8dc50627916c), [`bf54421`](https://github.com/gwigz/slua/commit/bf54421d2e299c6e8144f46e9614cfc0d118739d), [`7ecee67`](https://github.com/gwigz/slua/commit/7ecee67d1d9cc3721cd88034f6fd659917256e03)]:
  - @gwigz/slua-types@1.4.0

## 0.3.1

### Patch Changes

- [`491e4c5`](https://github.com/gwigz/slua/commit/491e4c546629de8b5894bbf9a39d1ac9ae274a0a) Thanks [@gwigz](https://github.com/gwigz)! - fix `workspace:^` dependency on `@gwigz/slua-types`

## 0.3.0

### Minor Changes

- [`2eb2b30`](https://github.com/gwigz/slua/commit/2eb2b302bee6a4619900cec6a21b253b997145bd) Thanks [@gwigz](https://github.com/gwigz)! - `yield` module with coroutine-based wrappers

### Patch Changes

- Updated dependencies [[`0870221`](https://github.com/gwigz/slua/commit/087022161caf9a5bf74728a4b0dfdebfd140cc4d)]:
  - @gwigz/slua-types@1.1.1

## 0.2.0

### Minor Changes

- [`c8d8b88`](https://github.com/gwigz/slua/commit/c8d8b88b752927587385190836294330ed130650) Thanks [@gwigz](https://github.com/gwigz)! - rework config API to use `{ config, type? }` options with optional lljson support
