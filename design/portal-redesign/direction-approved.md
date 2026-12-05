# Portal redesign — direction gate

Scope: the pages before the game — portal login, server select (both built by the mirrored
`portal-main.js`), and our register page `/dang-ky/`. Behaviour must not change; the desktop
launcher button is removed (web-only project). New project icon for `mongchiton.alandev.io.vn`.

Workflow requested by the user: Codex draws concepts first, then huashu-design builds the UI.

## Shown (2026-12-05)

Concepts drawn with Codex (`concepts/`), applied as real themes on the running portal
(`mongchiton-runtime/server/public/portal-theme/drafts/{a,b,c}/`), screenshots in `drafts/`,
board: `drafts/_three-directions.jpg`.

| Direction | Icon | Page |
|---|---|---|
| A · Ấn son (Ink & Seal) | vermilion seal, sword + crescent | ink-wash mountains on rice paper, paper card, one vermilion accent |
| B · Sơn mài vàng (Lacquer & Gold) | black lacquer roundel, gold sword + moon | moonlit palace at night, black lacquer card, gold hairline and gold button |
| C · Ngọc bích (Jade Mist) | celadon jade disc, mountains, sword | jade karst at dawn, frosted glass card, jade-green button |

User feedback on round 1: the four sect heroes must stay visible; wanted much bolder concepts.

## Round 2 (2026-12-06)

Concepts in `concepts/r2/` (Codex, hero art as reference), drafts in
`mongchiton-runtime/server/public/portal-theme/drafts/{d,e,f}/`, board: `drafts/_r2-three-directions.jpg`.
All four sect heroes (Thiếu Lâm, Đào Hoa, Toàn Chân, Cổ Mộ) are composited from the mirrored art, with title plates.

| Direction | Icon | Page |
|---|---|---|
| D · Tứ Phái Tranh Hùng | blazing sun, crossed sword and spear | storm summit at dusk, ember card, orange-gold button, warm hero glow |
| E · Mộng Cảnh | gold moon ring, jade sword | sea of clouds under a giant moon, indigo glass card, moon-gold button |
| F · Tứ Phái Bảng | four-colour sect shield, sword | four sect homelands as slanted panels, white card with 4-colour bar |

Not checked yet: phone layout (`?mobile=1` serves the in-game mobile login, not the portal DOM).

## User's choice

**F · Tứ Phái Bảng** (2026-12-06), with the request to make the login and register forms more
professional. Project name not chosen yet: the brand still reads "Võ Lâm Chân Mệnh".
