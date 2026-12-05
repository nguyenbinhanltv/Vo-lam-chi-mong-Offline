---
name: protocol-spawn-test
description: Write node:test tests for the Mộng Chí Tôn server (mongchiton-runtime/server/tests) — pure tests that call a gameplay module factory with a stub send, and black-box spawn tests that start server/index.cjs and speak the binary WebSocket protocol. Use when adding or changing a gameplay module, a packet handler, login pushes, or when reproducing a protocol bug.
---

# Protocol tests

Paths are relative to `mongchiton-runtime/`. Framework: `node:test` + `node:assert/strict`, no extra deps
(`ws` is already a dependency). Files: `server/tests/<name>.test.cjs` (run by `npm test`) or
`*.integration.cjs` (MySQL/Redis only, never run by `npm test`).

## Which test to write

| Kind | Template | When |
|---|---|---|
| Pure | [references/pure-test-template.cjs](references/pure-test-template.cjs) | **Always** for a module: state rules, packet bodies, sizes, refusals. Fast, deterministic. Real example: `server/tests/biguan.test.cjs` |
| Spawn | [references/spawn-test-template.cjs](references/spawn-test-template.cjs) | When the wire path matters: dispatch order in gameplay.cjs, `validate()` sizes, login pushes, multi-player visibility, persistence. Name it `<feature>.spawn.test.cjs` |

## Pure test rules
- Build inbound bodies with the server `Writer` exactly as the client writes them; decode outbound
  bodies field by field with the same layout as the client reader (cite it in a comment).
- Inject a fixed clock (`now: () => T`); never rely on `Date.now()` or timers.
- Assert: declared `packets.sizes` match real bodies; `handle` returns `false` for foreign ids
  (and for foreign discriminator values on shared packets); wrong sizes throw; `save()` is called
  after every mutation; refusals send the refusal status and do not mutate.

## Spawn test rules
- **Unique port.** Every spawning test file has its own fixed port. Pick one not already used:
  ```bash
  grep -ohE "\b(3[1-9][0-9]{3}|4[0-9]{4})\b" server/tests/*.cjs | sort -n | uniq | tail -3
  ```
  and take a number above the highest (the template uses 43700 — re-check before using it).
- **Isolated env** (the template's `startServer` does this): `OPEN_LOGIN=1`, `TRAINING_DUMMY=1`,
  `MYSQL_URL=''`, `REDIS_URL=''`, temp `STATE_FILE`, temp `CDN_MISS_LOG`, `OFFLINE=1`.
  Never point a test at a real database or at `server/storage/state.json`.
- **Login flow:** `/api/login {account}` → `/api/role/create` → WS `/ws` → C1 hello
  (`u16 3, u16 tokenLen, token, i32 roleId`) → wait S102 → C2 scene-ready (`i32 scene`) → wait S103.
- **Wait on packets, not on time:** use `until(() => messages.find(...))`. Fixed `setTimeout`
  sleeps make tests flaky (the current red `protocol.test.cjs` waits a fixed 40 ms).
- **Windows:** `child.kill()` is a hard kill there. A test that checks the SIGTERM graceful flush
  must add `skip: process.platform === "win32" && "needs POSIX SIGTERM"`. Tests that only kill
  the child in `finally` run fine on Windows — prefer those.
- Always clean up in `finally`: terminate sockets, kill the child and await `exit`, remove the temp dir.
- Give a timeout (`{ timeout: 20000 }`).

## Running
```bash
npm test                                                   # whole suite (must stay green)
node --test server/tests/<feature>.test.cjs                # one file
node --test --test-name-pattern="<feature>" server/tests/*.test.cjs
```

## Done when
- [ ] Pure test covers sizes, foreign ids, happy path, refusals, wrong size
- [ ] Spawn test (if the wire matters) uses a unique port and the isolated env, waits on packets
- [ ] `npm test` is fully green on your OS; nothing written outside the temp dir
