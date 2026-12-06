// Xem trận (spectating arena fights; docs/FEATURE-BACKLOG.md E9). main.js plugin "watch" (enums and readers
// in chunk-YYDHWSAG, list window in pc-CEUZPOJ5 / m-xem-tran-DKQ4DFBO, build 7c1bebf98598). The window has
// two tabs, 3v3 (kind 1) and Hoa Sơn Luận Kiếm (kind 2), refreshed every 10 s while open; the HUD counts ask
// both kinds.
//   C 1720 List u8 kind     C 1721 Go u8 kind, i32 key, u32 0     C 1722 Follow u32 entity, str name
//   S 1730 List u8 kind, u16 n x (i32 id, str name, u16 fighters, u16 viewers, u16 cap, u8 yellow, u8 blue),
//               then, when bytes remain: u8 state (1 open, 2 closed, else the next opening), u32 seconds,
//               u16 hh*60+mm, and per row u32 left, u8 party, u8 n, u8 party, u8 n, str sword holder
//   S 1731 Start, S 1732 Viewers (u16 total, u16 n x str), S 1733 End (u8 reason, str, u8 seconds)
// Recorded (resolved-data/watch/capture.jsonl, the original, 2026-12-06): the live build polled kinds 1-4
// every 15 s while the siege panel's "Xem trận" box was up; every answer had no rows. Kind 1: next opening at
// 09:00, kind 2: 21:00 (Monday), kind 3: closed (state 2, hh:mm ffff), kind 4: 20:00 (the Sunday siege), each
// with the seconds left. Go and Follow were not sent (there was nothing to watch).
// LOCAL: no fight is broadcast for watching here, so List answers the asked kind with no rows and no schedule
// part (the client then shows no countdown, as for a closed kind); Go and Follow get a notice.
const C_LIST = 1720, C_GO = 1721, C_FOLLOW = 1722, S_LIST = 1730, S_NOTICE = 112;
const NOTHING = 'Hiện không có trận để xem.';

module.exports = function createWatch({ send }) {
  function handle(ws, id, b) {
    if (id < C_LIST || id > C_FOLLOW) return false;
    if (!ws.role) return true;
    if (id === C_LIST) {
      if (b.length !== 1) return true;
      send(ws, S_LIST, w => w.u8(b[0]).u16(0));
    } else send(ws, S_NOTICE, w => w.u8(1).str(NOTHING));
    return true;
  }
  return { handle };
};
// C1722 carries a string, so it has no fixed size.
module.exports.SIZES = { [C_LIST]: 1, [C_GO]: 9 };
module.exports.NOTHING = NOTHING;
