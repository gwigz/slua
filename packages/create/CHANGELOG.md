# @gwigz/slua-create

## 0.6.2

### Patch Changes

- [`aa93e81`](https://github.com/gwigz/slua/commit/aa93e8192cb614c8d9733b90cad76d11e7d78fb0) Thanks [@gwigz](https://github.com/gwigz)! - new projects install viewer-client ^0.2.1, which has `connect`, the multi template's build writes source maps, and slua-create refuses a directory that already has files unless given `--force`
- Updated dependencies [[`2c86deb`](https://github.com/gwigz/slua/commit/2c86debf01d51a4b335bc50a43b4020223c6d166), [`16ef4d4`](https://github.com/gwigz/slua/commit/16ef4d4f2cae2e7cf608ceb7e20cbc1750e28153), [`8c6d847`](https://github.com/gwigz/slua/commit/8c6d847178a664a6f9d8badf7daff485049c407a), [`0a8884a`](https://github.com/gwigz/slua/commit/0a8884a3208137487b4f46a675b3355f0cf89cfd), [`56bc1e5`](https://github.com/gwigz/slua/commit/56bc1e5d5cee3bd0de201d50a202155860486df4), [`a410e55`](https://github.com/gwigz/slua/commit/a410e55f349afeb3d8857c0d1b2e14caa2f523d8), [`c7886ba`](https://github.com/gwigz/slua/commit/c7886bac484fb8dbd8efe2bd5c0c2b9d4923e8c3)]:
  - @gwigz/slua-modules@0.7.1

## 0.6.1

### Patch Changes

- [`28a2d45`](https://github.com/gwigz/slua/commit/28a2d4591afe641e42178cdc04d4b7d26432df69) Thanks [@gwigz](https://github.com/gwigz)! - new projects install tstl-bundle-flatten ^1.4.1, which no longer stalls shaking deeply nested concatenations

## 0.6.0

### Minor Changes

- [#124](https://github.com/gwigz/slua/pull/124) [`a19a38c`](https://github.com/gwigz/slua/commit/a19a38cdc254905e644bce958c6f2900aa8a4e42) Thanks [@gwigz](https://github.com/gwigz)! - scaffolded `dev` now runs `slua-viewer connect`, and the watch build moves to `build:watch`

## 0.5.0

### Minor Changes

- [#113](https://github.com/gwigz/slua/pull/113) [`0acf6d4`](https://github.com/gwigz/slua/commit/0acf6d46c7abbc273977b4af1acc74f293b8b600) Thanks [@gwigz](https://github.com/gwigz)! - cli flags for non-interactive scaffolding

- [#121](https://github.com/gwigz/slua/pull/121) [`acc797b`](https://github.com/gwigz/slua/commit/acc797ba80ea2134bd4ee8e84c1276df8bd54916) Thanks [@gwigz](https://github.com/gwigz)! - emit source maps so viewer compile errors map back to typescript, and require tstl-bundle-flatten 1.2.0, which keeps the map in step with the flattened output

### Patch Changes

- Updated dependencies [[`0acf6d4`](https://github.com/gwigz/slua/commit/0acf6d46c7abbc273977b4af1acc74f293b8b600)]:
  - @gwigz/slua-modules@0.7.0

## 0.4.0

### Minor Changes

- [#111](https://github.com/gwigz/slua/pull/111) [`8771e4e`](https://github.com/gwigz/slua/commit/8771e4e319ea6ec11005811e5d872cb4e3f237af) Thanks [@gwigz](https://github.com/gwigz)! - tree shake bundled output via tstl-bundle-flatten

## 0.3.0

### Minor Changes

- [#106](https://github.com/gwigz/slua/pull/106) [`badc8c6`](https://github.com/gwigz/slua/commit/badc8c6b8691cc6c071682836997ae4558bd7b27) Thanks [@gwigz](https://github.com/gwigz)! - vendor module source into scaffolds instead of installing the package

### Patch Changes

- [#109](https://github.com/gwigz/slua/pull/109) [`7e4d9de`](https://github.com/gwigz/slua/commit/7e4d9de96ac6b06747f7917a0d81d2442d996e7c) Thanks [@gwigz](https://github.com/gwigz)! - single template bundles to one `.slua` output, multi template `build.ts` tree-shakes vendored modules

- [#104](https://github.com/gwigz/slua/pull/104) [`4e28ded`](https://github.com/gwigz/slua/commit/4e28ded6567e9e8ffdc61234f9891d27da8f3fa7) Thanks [@gwigz](https://github.com/gwigz)! - bump template dependency versions

- [#104](https://github.com/gwigz/slua/pull/104) [`4e28ded`](https://github.com/gwigz/slua/commit/4e28ded6567e9e8ffdc61234f9891d27da8f3fa7) Thanks [@gwigz](https://github.com/gwigz)! - fix scaffolded templates for typescript 6 and current oxlint tooling

- Updated dependencies [[`7e4d9de`](https://github.com/gwigz/slua/commit/7e4d9de96ac6b06747f7917a0d81d2442d996e7c), [`badc8c6`](https://github.com/gwigz/slua/commit/badc8c6b8691cc6c071682836997ae4558bd7b27), [`7e4d9de`](https://github.com/gwigz/slua/commit/7e4d9de96ac6b06747f7917a0d81d2442d996e7c)]:
  - @gwigz/slua-modules@0.6.0

## 0.2.1

### Patch Changes

- [`6453e2b`](https://github.com/gwigz/slua/commit/6453e2b522e44fa26a5adca9b3b109c6ef94a221) Thanks [@gwigz](https://github.com/gwigz)! - fix directory prompt `validate` type to accept `undefined` so the package builds

## 0.2.0

### Minor Changes

- [`8b146e3`](https://github.com/gwigz/slua/commit/8b146e3730f547426cb1991a66223ea003e60651) Thanks [@gwigz](https://github.com/gwigz)! - lint script now runs `oxlint --type-aware`

## 0.1.1

### Patch Changes

- [`67eed54`](https://github.com/gwigz/slua/commit/67eed54755e36b1b9c522e321bb1d84652d13d86) Thanks [@gwigz](https://github.com/gwigz)! - fix published package missing `dist/` by adding `prepack` script

## 0.1.0

### Minor Changes

- [`7f106d1`](https://github.com/gwigz/slua/commit/7f106d170835b57e2b1ce99809c0e897a79220aa) Thanks [@gwigz](https://github.com/gwigz)! - include `yield` module toggle

- [`059c83a`](https://github.com/gwigz/slua/commit/059c83ad140e4950ad9e86e726f63eae93614822) Thanks [@gwigz](https://github.com/gwigz)! - new `oxlint` preset
