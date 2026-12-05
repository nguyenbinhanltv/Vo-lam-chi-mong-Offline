---
name: decode-client-feature
description: Reverse-engineer a feature of the obfuscated Mộng Chí Tôn H5 client (mongchiton-runtime/client) to get its packet ids, directions, body layouts, field names and data tables before writing server code. Use when a panel/system needs a backend, when a packet id or body layout is unknown or disputed, or when asked "what does the client send/expect for X".
---

# Decode a client feature

Paths are relative to `mongchiton-runtime/`. The client is never edited — only read.
Mirrored build: `client/cdn-mct.tepaylink.vn/h5/v/7c1bebf98598/src/` (call it `$SRC`).
Background: `docs/CLIENT-CHUNKS.md`. Fidelity rule: ids, field order and sizes come from the client,
never from guesses or from another game's protocol.

The output of this skill is an **evidence note** (step 6) that `add-gameplay-module` consumes.

## 1. Find the panel chunk

Panels are `$SRC/m-<vietnamese-slug>-<HASH>.js` (e.g. `m-bi-quan-*` = Bế Quan, `m-binh-khi-*` = Binh khí):

```bash
ls $SRC | grep '^m-'
```

No match? Search the UI art index (`art/program526/skin/ui.tse/`) or grep decoded strings for the
Chinese name (panel titles look like `AffirmancePanel#闭关设定与收益`).

## 2. Decode its string table

```bash
node server/scripts/decode-chunk.cjs $SRC/m-<slug>-<HASH>.js > /tmp/panel.json
```

This yields model field names, UI copy and class names — **not** packet ids. Note which fields the
panel reads (`claim`, `double`, `autoLocked`, ...): they become the server's state.

## 3. Follow the imports

The first lines of the panel import its helpers:

```
import{i as B,n as C,p as E}from'./chunk-R36NKMCD.js'   <- opcode enums + body readers
import{a as z}from'./chunk-VBLOGMJZ.js'                <- store / view model
```

Decode each imported chunk the same way. The one that defines the opcode enums is the one you need.

## 4. Get the opcode ids

```bash
node ../.claude/skills/decode-client-feature/scripts/find-opcodes.cjs <name-or-id>
# e.g. find-opcodes.cjs biguan   /   find-opcodes.cjs 744   /   --src <other build src>   /   --json
```

It scans every chunk for frozen enum literals (`var p=Object[..]({'Open':0x2e4,'Biguan':0x2e8})`)
and prints `name id hex chunk (enumVar)`. Enums come in families inside one chunk: typically one
for client→server requests, one for server→client messages, and small ones for op/status/system
discriminators (e.g. `x.Biguan = 4` is the system byte in a shared Open packet).
**Confirm direction** from usage — the request enum is used where the panel sends, the message enum
where the dispatcher registers readers — never from the variable letter alone.

## 5. Read the body layouts

Body readers/writers sit in the same chunk as the enums, as small functions over a stream object:

```js
function y(i){return{'sec':i[e(0x16b)](),'exp':i[e(0x16b)](),'zhenqi':i[e(0x16b)]()};}
```

Resolve the obfuscated method names with that chunk's decoded table (`0x16b` → `"i32"`).
The stream methods are `u8 u16 u32 i32 f64 str` — the same names as the server `Writer`
(`server/src/network/codec.cjs`), big-endian, `str` = u16 length + UTF-8. So the line above is
`S BiguanState: i32 sec, i32 exp, i32 zhenqi` (12 bytes).

Watch for: loops (`let s=l.u8(); for(..s..)` = u8 count + repeated records), conditional fields,
and shared packets with a discriminator byte (the module must return `false` for other values).
Map each reader to its message id through the dispatcher registration (search the chunk and
`main.js` for the reader's name next to the enum member).

## 6. Data tables (balance) — optional

`node server/scripts/client-data.cjs` decrypts `.vres` tables into `resolved-data/client-data/`
(`_index.json` lists sources). A decoded table means balance data exists, not that the protocol is known.
Anything the client does not carry is a LOCAL rule on the server side.

## 7. Write the evidence note

Keep it in the task / PR description, then fold it into `docs/PROTOCOL-<FEATURE>.md`:

```
Feature: Bế Quan (biguan)            Build: 7c1bebf98598
Panel:   m-bi-quan-WWRRQ2LJ.js       Enums/readers: chunk-R36NKMCD.js   Store: chunk-VBLOGMJZ.js
C 740 Open   u8 system(=4), i32 counter      (enum p.Open; x.Biguan=4)
C 744 Biguan u8 op (1 Claim, 2 ClaimDouble)  (enum p.Biguan; op enum n)
S 756 BiguanState i32 sec, i32 exp, i32 zhenqi   (enum f.BiguanState; reader y)
Fields the panel uses: claim, double, autoLocked, ...
Unknown / local: exp per hour, cap, double item  -> data/biguan-rules.json
```

Every line cites a chunk and symbol. If a value could not be found, say "unknown" — do not fill it in.

## Newer build 29ee050459b0
Features only in the newer build are documented in `docs/BUILD-29ee050459b0.md`. Its chunks are not
the served client; pass `--src` to the script if you have that tree, and keep any resulting server
module dormant (see `add-gameplay-module`).
