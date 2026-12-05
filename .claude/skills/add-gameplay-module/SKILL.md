---
name: add-gameplay-module
description: Add or extend a server-side gameplay subsystem in the Mộng Chí Tôn runtime (mongchiton-runtime/server) — a new panel's backend, new inbound/outbound packets, or new role state. Use when implementing a feature decoded from the client, wiring a module into gameplay.cjs, or touching packet sizes in codec.cjs validate().
---

# Add a gameplay module

All paths are relative to `mongchiton-runtime/`. CommonJS (`.cjs`), no build, no linter.
Read `CLAUDE.md` first if you have not this session; this skill is the procedure, CLAUDE.md is the rules.

## 0. Evidence before code

Do not guess packet ids, field order or body sizes. You need, for every packet:
id, direction (C→S / S→C), body layout, and where in the client you read it.
If you don't have that yet, use the `decode-client-feature` skill first and come back.

Balance values the client does not carry (rates, caps, rewards) are **local rules**: put them in
`server/data/<feature>-rules.json` and say "LOCAL" in the module header and the doc.

## 1. Write the module

Create `server/src/gameplay/<feature>.cjs` from [references/module-template.cjs](references/module-template.cjs).
A good real example to read alongside it: `server/src/gameplay/biguan.cjs` (small, request-driven,
pure state helpers exported for tests).

Contract:
- `module.exports = function create<Feature>({ send, save, ...deps, now = Date.now })` returns
  `{ handle, login, tick?, ... }`. Take every collaborator as a dep (inventory grant, reward,
  refresh callbacks); never `require` another gameplay module's live instance.
- `handle(ws, id, b)` returns `true` only when it consumed the packet, `false` otherwise so the
  chain continues. Check `b.length` and throw on a wrong size; return `true` early if `!ws.ready`.
- Pure helpers that operate on a role (`init(role)`, computations) are module-level functions,
  exported on `module.exports` too, so tests can call them without a socket.
- Export `module.exports.packets = { C_*, S_*, ..., sizes: { [C_X]: n } }` with the exact body
  size of every fixed-size inbound packet.
- Outgoing packets: `send(ws, id, w => w.u8(..).i32(..).str(..))` (`Writer` in
  `server/src/network/codec.cjs`: `u8 u16 i16 u32 i32 f64 str`; big-endian; `str` is u16 length + bytes).
- Player-facing text is **Vietnamese**. Notices: `send(ws, 112, w => w.u8(1).str("..."))`.
- Mutate `ws.role`, then call `save()`. Never do DB/Redis I/O in handlers.
- Writing an item instance? Use `inventory.writeInstanceTail(w, it)`; a hand-rolled tail drops forge state.
- Anything that asks "same place?" compares `world.key(e)` (place key), not `role.scene`.

## 2. Wire it in

1. `server/src/gameplay/gameplay.cjs`
   - Instantiate next to similar modules (around the other `require("./<x>.cjs")({...})` lines) with a
     one-line comment naming the feature and its `docs/PROTOCOL-*.md`.
   - Add `if (<feature>.handle(ws, id, b)) return true;` in `handle()`.
   - If it has periodic work, call `<feature>.tick(ws)` in `tick()` (50 ms tick — keep it cheap).
   - If it owns role state, call its `init(r)` from gameplay `init(r)`.
   - Add it to the returned object.
2. `server/src/network/codec.cjs`: `require` its `packets.sizes` at the top and spread it into
   `systemSizes` in `validate()` with a comment listing the ids. **A size mismatch closes the socket**,
   so variable-length packets must not be listed — validate those inside `handle()` instead.
3. `server/src/app.cjs`: if the client expects state at login, add `gameplay.<feature>.login(ws)` to the
   login sequence (the `for (const m of [...]) m.login(ws)` lists) and to the admin `refresh` list.
4. Feature hidden behind a quest in the client? Open it in `server/src/gameplay/unlocks.cjs` (S1190).

### Newer-build (29ee050459b0) features
The served client is build `7c1bebf98598`. A module ported from the newer build must stay **dormant**:
`login` pushes nothing unless the role has already used the feature. Mark it "(newer build)" in comments.

## 3. Admin (only if useful)
Character edits go in `server/src/admin/actions.cjs` as `{ run, live }` with Vietnamese `AdminError`
messages. The admin page builds DOM with `textContent` only.

## 4. Test
Use the `protocol-spawn-test` skill:
- a **pure** test calling the factory with a stub `send` (always), and
- a **spawn** test over the real wire if the packet path or login push matters.

Run `npm test` from `mongchiton-runtime/`; it must be fully green before you finish.

## 5. Document
Write `docs/PROTOCOL-<FEATURE>.md` in **English** with: where it lives in the client (chunks,
symbols), opcodes, body layouts, server behaviour, local rules, wiring. Update the
"Gameplay đã có" list in the root `README.md` (Vietnamese) if the feature is player-visible.

## Checklist
- [ ] Every packet traced to client evidence; local rules isolated in `data/*-rules.json`
- [ ] `handle` returns false for packets it doesn't own; sizes checked
- [ ] Registered in gameplay.cjs (`handle`, `tick`/`init` if any, return object)
- [ ] `packets.sizes` spread into codec `validate()`
- [ ] Login/refresh push wired (or deliberately dormant)
- [ ] Vietnamese player text, `save()` after mutation
- [ ] Pure test (+ spawn test if wire matters); `npm test` green
- [ ] `docs/PROTOCOL-<FEATURE>.md` written
