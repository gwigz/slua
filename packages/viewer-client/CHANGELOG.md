# @gwigz/slua-viewer-client

## 0.2.3

### Patch Changes

- [`52af394`](https://github.com/gwigz/slua/commit/52af394449667d2e833e60c0b1b400cbc2eaf50c) Thanks [@gwigz](https://github.com/gwigz)! - Validate tagged JSON keys and values, restore testing globals on teardown, and preserve variable bindings, callbacks and exports during compilation. Correct generated API types and improve viewer request handling and log streaming.

## 0.2.2

### Patch Changes

- [`008fcd1`](https://github.com/gwigz/slua/commit/008fcd1599d62af6f5997c3f904068b44f8aaf2d) Thanks [@gwigz](https://github.com/gwigz)! - a second connect on a project with a session running stops its build and watcher before exiting, instead of hanging

- [`c6325f4`](https://github.com/gwigz/slua/commit/c6325f4a5b270c712038e878461d2fcbc04de466) Thanks [@gwigz](https://github.com/gwigz)! - connect keeps pushing the rest of a batch when one target throws, pushes a target again when its save failed even if the file didn't change, and only says the item holds uncompiled source when the save went through

- [`4c1ceff`](https://github.com/gwigz/slua/commit/4c1ceff354fca2b3821b81763007065b0b4a24f5) Thanks [@gwigz](https://github.com/gwigz)! - `pull` writes base64 content as raw bytes instead of decoding it as UTF-8, and its JSON result says which encoding `content` uses

## 0.2.1

### Patch Changes

- [#126](https://github.com/gwigz/slua/pull/126) [`b39c732`](https://github.com/gwigz/slua/commit/b39c73281823de0261412e4e6ad3398d7b7c1def) Thanks [@gwigz](https://github.com/gwigz)! - concurrent deploys no longer collide in lock-step on a stale listing, since the retry backoff is now jittered

- [#126](https://github.com/gwigz/slua/pull/126) [`b39c732`](https://github.com/gwigz/slua/commit/b39c73281823de0261412e4e6ad3398d7b7c1def) Thanks [@gwigz](https://github.com/gwigz)! - `push` prints a heartbeat while a slow save is still running, so it no longer looks like the viewer has hung

- [#126](https://github.com/gwigz/slua/pull/126) [`b39c732`](https://github.com/gwigz/slua/commit/b39c73281823de0261412e4e6ad3398d7b7c1def) Thanks [@gwigz](https://github.com/gwigz)! - `push` reports the viewer's `stoi` compile-error failure in plain language instead of the raw internal error

## 0.2.0

### Minor Changes

- [#124](https://github.com/gwigz/slua/pull/124) [`a19a38c`](https://github.com/gwigz/slua/commit/a19a38cdc254905e644bce958c6f2900aa8a4e42) Thanks [@gwigz](https://github.com/gwigz)! - `push` now prints the output its own save produced, with `--tail` to keep listening and `--no-tail` to opt out

- [#124](https://github.com/gwigz/slua/pull/124) [`a19a38c`](https://github.com/gwigz/slua/commit/a19a38cdc254905e644bce958c6f2900aa8a4e42) Thanks [@gwigz](https://github.com/gwigz)! - `connect` holds one viewer session that watches, pushes and streams output in one terminal, reachable by agents over a control socket, an mcp server and `.slua/logs.jsonl`

## 0.1.0

### Minor Changes

- [#121](https://github.com/gwigz/slua/pull/121) [`acc797b`](https://github.com/gwigz/slua/commit/acc797ba80ea2134bd4ee8e84c1276df8bd54916) Thanks [@gwigz](https://github.com/gwigz)! - cli and typed client for the viewer's external script editor, mapping compile and runtime errors back to typescript, with `--wait` for the viewer's publish button
