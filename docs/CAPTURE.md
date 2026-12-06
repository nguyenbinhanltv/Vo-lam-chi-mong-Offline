# Capturing the original game's traffic

The mirrored client tells us the **protocol**: packet ids, field order, names and on-screen text. It
does not contain the **server rules**: rewards, prices, success rates, schedules, limits. To build a
feature faithfully, record what the original server sends while you play it with your own account,
then compare this server's answers against the recording.

Three scripts do this. All of them are read-only toward the game server: they never send a packet.

| script | does |
|---|---|
| `server/scripts/client-opcodes.cjs` | extracts every packet id from the mirrored client into `resolved-data/client-opcodes-<build>.json` |
| `server/scripts/capture-ws.cjs` | records the game's WebSocket frames from a Chrome you play in |
| `server/scripts/capture-decode.cjs` | names, shows, exports (cleaned) and compares recordings |

## 1. Opcode table

```bash
node server/scripts/client-opcodes.cjs            # build 7c1bebf98598 -> resolved-data/client-opcodes-7c1bebf98598.json
node server/scripts/client-opcodes.cjs <build>    # another mirrored build
```

Each chunk's string table is decoded and inlined (`scripts/lib/chunk-strings.cjs`, also used by
`decode-chunk.cjs`). Packet ids are the `X = Object.freeze({'List': 0x4d8, ...})` enums. The
direction comes from how the enum is used, in its own chunk and in every chunk that imports it:

- `send(X.Name` means C (client → server).
- `on(X.Name` means S (server → client).

Ids the client sends or listens to as bare numbers, such as `['on'](0x4a6, ...)`, are added with
`name: null`.

Rows are `{id, name, dir, enum, chunk}`, where `dir` is `C`, `S`, `CS` or `?`. The `?` rows are
enums never used directly: sound ids, constants, or ids sent through a wrapper function.

Known gap: a few S ids are registered through a table instead of a call (for example 360–363,
781–795, 821 and 879 in build `7c1bebf98598`). These show as "không có trong client" until they are
named by hand from the decoded chunk.

## 2. Recording

1. Start Chrome with its own profile and a debugging port. Use a separate profile so your normal
   browser profile is not exposed on the port (PowerShell):

   ```powershell
   & "C:\Program Files\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222 --user-data-dir="$env:TEMP\vlcm-capture"
   ```

2. Start the recorder before opening the game:

   ```bash
   node server/scripts/capture-ws.cjs                # writes server/storage/captures/capture-<time>.jsonl
   node server/scripts/capture-ws.cjs --out x.jsonl --port 9222 [--ws-match text] [--all]
   ```

3. Log in and play. For the feature you are recording:
   - open the panel and press every button;
   - also trigger the failure cases (not enough money, full bag, level too low).

   Ctrl+C stops the recorder and closes the file.

The tab opened by "Mở game" is attached before it runs (`Target.setAutoAttach` with
`waitForDebuggerOnStart`), so the socket is recorded from its first frame. A tab that was already
open when the recorder started must be reloaded.

A payload is kept only if it is made of whole game frames (`u16 length | i32 id | body`), or if its
socket URL contains `--ws-match`. `--all` keeps every payload. The page's `data-build` is written
next to each socket, so a recording made on a newer build is flagged when it is decoded.

The file format is JSON Lines:
- `{"meta": {...}}` rows hold the tool, browser, socket URL, build, and stop counts;
- `{"t", "dir", "ws", "b64"}` rows hold one WebSocket message each.

### Privacy

Raw recordings contain secrets and other people's data:
- login tickets and session keys (in the C 1 hello and in the socket URL);
- your account name;
- other players' names.

They are written under `server/storage/captures/`, which is git-ignored. Never commit a raw
recording. Only cleaned exports (step 3) go into `resolved-data/`. Do not record other people's
sessions.

## 3. Reading a recording

```bash
node server/scripts/capture-decode.cjs summary <file>
node server/scripts/capture-decode.cjs show <file> --ids 1240-1265 [--dir S] [--hex] [--limit 50]
```

- `summary` lists every id seen, with its client name, count, bytes, and whether `server/src` uses
  the number at all (`server ✗` means nothing handles it yet).
- `show` prints packets in order, with the strings found in each body (u16-prefixed UTF-8, found
  without knowing the layout).

A `?` after a name means the id was matched only by an enum whose direction is unknown.

## 4. Exporting evidence

```bash
node server/scripts/capture-decode.cjs export <file> --ids 1240-1265 --out resolved-data/<feature>/capture.jsonl --redact "Tên Nhân Vật,tài khoản"
```

The export keeps only the requested ids, as hex bodies with client names, and cleans them:
- the C 1 hello body (it carries the ticket) is dropped;
- any string that looks like a ticket (`v1.…`) or a long hex token is overwritten with `x` bytes of
  the same length, so every offset stays valid;
- every `--redact` literal is overwritten the same way: your own name, your account, and the names
  of other players who appear.

Read the exported file before committing it. Add a `source.json` next to it saying when and how it
was recorded, as the other `resolved-data/` packs do.

## 5. Checking this server against the original

Record the same actions twice: once on the original game, once on this server (point Chrome at
`http://localhost:3100/`). Then compare:

```bash
node server/scripts/capture-decode.cjs diff original.jsonl local.jsonl --ids 1240-1265
```

For each id, the bodies are compared in order of appearance. The output reports:
- ids present on only one side;
- different counts;
- the first byte where a body differs.

Some fields always differ (role ids, timestamps, random rolls). Read those differences against the
protocol doc before calling something a bug.

## Workflow per feature

1. Decode the panel from the client (`decode-client-feature` skill): ids, layouts, text.
2. Record it on the original game (step 2), including the failure cases.
3. Write the rules you observed into `resolved-data/<feature>/` with the cleaned export.
4. Mark anything inferred rather than observed as LOCAL.
5. Implement the module (`add-gameplay-module` skill) and its tests (`protocol-spawn-test` skill).
6. Record the same actions on this server and `diff` against the original.
