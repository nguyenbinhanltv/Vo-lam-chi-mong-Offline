# Nhận quà (gift events)

The event-bar button "Nhận quà" opens the "Thời hạn túi quà" panel. Server: `server/src/gameplay/gift.cjs`.
Decoded from build `7c1bebf98598`: chunk `chunk-HGOYDMSI` (enums `qt` C→S and `$t` S→C, readers `zt`, `Qt`,
`ee`, the panel class) and the `gift` and `eventbar` plugins in `main.js`.

The button appears when S 1190 opens a feature id ≤ 100 (`XIANSHI_MAX`). `unlocks.cjs` opens id 1 for
this reason. See [FEATURE-UNLOCKS.md](FEATURE-UNLOCKS.md).

## Client → server

| id | name | body | handling |
|---|---|---|---|
| 1240 | List | `i32 tab` | the panel always asks for tab 1 |
| 1241 | Info | `i32 eventId` | rows of one event |
| 1242 | Claim | `i32 eventId, i32 view, i32 order` | `view` 3 is a plain award row, `order` is the row's order |
| 1243 | Quote | 8 bytes | shop row; answered with a notice |
| 1244 | Buy | 12 bytes | shop row; answered with a notice |
| 1245 | SkillPill | 4 bytes | skill-pill row; answered with a notice |
| 1246 | NpcClaim | 8 bytes | NPC row; answered with a notice |

All sizes are fixed and listed in `gift.SIZES`, which `codec.cjs` `validate()` spreads in.

## Server → client

| id | name | body |
|---|---|---|
| 1260 | List | `i32 tab, str desc, u16 n × {i32 id, str name, u8 isNew}, u16 0` (the trailing u16 is the empty npc-event map) |
| 1261 | Info | `i32 id, u16 n × row, u8 0` (no countdown span) |
| 1265 | Dots | `u16 n × i32 eventId, u8 fresh`: events with something to claim |

A row starts with `i32 eventId, u8 view, str text`. View 51 is text only and is used as a header that
carries the event description. View 3 continues with
`u8 m × {i32 id, i32 count, str name, i32 icon, u8 bind}, i32 order, str button`.

The button text is "Nhận" when the tier is reached, "Đã nhận" after the claim, and "Chưa đạt" otherwise.

## Rules (LOCAL)

The client ships no event table. Every event, level tier and reward in `server/data/gift-events.json`
is a local rule, with real catalog item ids.

- A tier can be claimed once per character when `role.level >= tier.level`.
- Claims are kept in `role.gift.claimed["<event>:<level>"]`, holding the time of the claim.
- Rewards are granted on a copy of the role. If the bag cannot take all of them, nothing changes and
  the player gets "Túi đồ đã đầy".
- On login and whenever the level changes, S 1265 is pushed again, so the event-bar dot stays current.
