# @gwigz/slua-json

## 0.0.4

### Patch Changes

- [`52af394`](https://github.com/gwigz/slua/commit/52af394449667d2e833e60c0b1b400cbc2eaf50c) Thanks [@gwigz](https://github.com/gwigz)! - Validate tagged JSON keys and values, restore testing globals on teardown, and preserve variable bindings, callbacks and exports during compilation. Correct generated API types and improve viewer request handling and log streaming.

## 0.0.3

### Patch Changes

- [`c710f36`](https://github.com/gwigz/slua/commit/c710f363f932afef0716e041a646a42770d8a138) Thanks [@gwigz](https://github.com/gwigz)! - slencode escapes object keys that start with `!`, large vector and quaternion components keep all their digits, a decoded `__proto__` key stays a plain property, and sldecode reads `!i` integer tags

## 0.0.2

### Patch Changes

- [#109](https://github.com/gwigz/slua/pull/109) [`7e4d9de`](https://github.com/gwigz/slua/commit/7e4d9de96ac6b06747f7917a0d81d2442d996e7c) Thanks [@gwigz](https://github.com/gwigz)! - add prepack scripts so packing always builds fresh output
