// "12 Con Giáp" (cầm tinh: collect each zodiac's item to activate it for a permanent stat bonus and an EXP blessing
// for its hours), build c4e0fb041d42 only (main.js plugin "congiap", enums g2 / b2; window `d` and strings in
// chunk-OJT3SHUF; art res/data/mc/yuncheng). Its tab sits in the character window next to Luyện Thể and shows only
// when feature 2060 is open in S1190. The mirrored build 7c1bebf98598 has none of it.
//   C 3040 Open (empty; sent when the tab opens and again when the bag changes while it is open)
//   C 3042 Act u8 zodiac id
//   S 3041 State u8 open (0 = "Chức năng chưa mở"), u8 blessing hour, u8 level (zodiacs activated),
//                u8 n x (u8 id, str name, str branch, i32 item id, i32 need, i32 have, i32 atk, i32 def, i32 hp,
//                        i32 mp, i32 sp, i32 extra, str desc, str time), u8 active
//   S 3043 Result u8 zodiac id, u8 ok (1 plays the activation effect)
// The character look view reads the same S3041 layout as its "12 Con Giáp" page.
// Never recorded on the original. The twelve rows (items, counts, stats, hours) are the original server's table;
// the publisher goods list only names two of the items (9524 Hổ Phách-Tý, 9525 Hổ Phách-Sửu), so nothing can be
// activated here. LOCAL: feature 2060 stays closed (unlocks.cjs), and if the tab is reached anyway Open answers
// the closed state the client draws as "Chức năng chưa mở"; Act gets a notice and the same state.
const { isLive } = require('../build.cjs');

const C_OPEN = 3040, C_ACT = 3042, S_STATE = 3041, S_NOTICE = 112;
const CLOSED = '12 Con Giáp chưa mở trên máy chủ này.';

module.exports = function createConGiap({ send, build }) {
  const live = isLive(build);
  const state = ws => send(ws, S_STATE, w => w.u8(0).u8(0).u8(0).u8(0).u8(0));
  function handle(ws, id) {
    if (!live || (id !== C_OPEN && id !== C_ACT)) return false;
    if (!ws.role) return true;
    if (id === C_ACT) send(ws, S_NOTICE, w => w.u8(1).str(CLOSED));
    state(ws);
    return true;
  }
  return { handle };
};
module.exports.SIZES = { [C_OPEN]: 0, [C_ACT]: 1 };
module.exports.CLOSED = CLOSED;
