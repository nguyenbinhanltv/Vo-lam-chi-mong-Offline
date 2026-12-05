# Giờ nhân đôi kinh nghiệm (double-EXP hours)

Server: `server/src/gameplay/double-exp.cjs`. Decoded from build `7c1bebf98598`:

- `chunk-JPJB2LUO`: S enum `o` (Boss 970, List 971, Open 972, Dots 973, X2 974).
- `chunk-ZGNVUAGO`: the X2 reader and the notice text "Giờ nhân đôi kinh nghiệm đang diễn ra (… - …), còn …".
- `chunk-R7R6YKHH`: the Open reader. The `activity` code in `main.js` shows the clickable banner "<name> / Hoạt động đã mở!".

## Server → client

| id | name | body |
|---|---|---|
| 974 | X2 | `u8 state, i32 secs, u8 from, u8 to` |
| 972 | Open | `u8 kind, str name` |

In S 974, `state` is 0 (none), 1 (running) or 2 (upcoming). When running, `secs` counts down to the
end of the window; when upcoming, it counts down to the start. `from` and `to` are whole hours.

In S 972, a click on the banner re-emits `activity:banner` with the kind. Only kind 4 (Hoa Sơn) and
the guild siege kind act on it, so the server uses kind 0, which is display-only.

## Behaviour

- On login, S 974 is pushed with the current phase.
- On every player tick, the phase is checked. On a change, S 974 is pushed again.
- When a window opens while the player is online, the S 972 banner "Giờ nhân đôi kinh nghiệm HH:00 - HH:00" is also pushed. It is not pushed at login.
- While a window runs, monster-kill EXP in `gameplay.cjs` `killed` is multiplied by `multiplier`,
  on top of item buffs. The kill notice adds "(giờ nhân đôi xN)".

## Rules (LOCAL)

The client ships no schedule. `server/data/double-exp.json` is a local rule:

| field | meaning |
|---|---|
| `multiplier` | EXP multiplier while a window runs |
| `announceBeforeMinutes` | how long before a window the "upcoming" state is shown |
| `windows` | server-local hours `{from, to}`, with `to` exclusive |

The defaults are ×2 at 12:00–13:00 and 20:00–22:00, announced 60 minutes ahead.
