// "Gói Đặc Quyền Ví" tab of the gift-events window, build c4e0fb041d42 only (chunk-ZAGIPW7D `Ye` / `Fe`; the
// mirrored build 7c1bebf98598 has neither the tab nor the ids):
//   C2648 List  empty. Sent every time the gift-events window opens (main.js `rutList`) and when the tab is chosen.
//   C2649 Buy   i32 pack id, i32 price.
//   S2650 List  u8 open, f64 bag (TPoint in the bag, shown as "không đổi"), u16 n x {i32 id, str group, str name,
//               str desc, i32 price, u8 bind, i32 limit, u8 byAccount, u8 perDay, i32 bought, u32 end, u32 soon,
//               u8 n x {i32 id, i32 count, str name, i32 icon, i32 hours}}
// The client's own text says what it is: packs bought by withdrawing TPoint straight from the publisher's TPL
// wallet (real money), never from the TPoint in the game. This server has no such wallet, so it answers every
// List with the tab closed and no packs; with no packs the client hides the tab. A Buy (which this client cannot
// reach without packs) gets the client's own "đang tạm đóng" text. Never recorded on the original: List is free,
// but no capture was made (Chrome on port 9222 was not open), and a Buy spends real money, so it never will be.
const { isLive } = require('../build.cjs');

const C_LIST = 2648, C_BUY = 2649, S_LIST = 2650, S_NOTICE = 112;
const CLOSED = 'Gói Đặc Quyền Ví đang tạm đóng.';

module.exports = function createWalletPacks({ send, build }) {
  const live = isLive(build);
  function list(ws) {
    send(ws, S_LIST, w => w.u8(0).f64(Math.max(0, Number(ws.role.wallet?.gold) || 0)).u16(0));
  }
  function handle(ws, id, b) {
    if (!live || (id !== C_LIST && id !== C_BUY)) return false;
    if (id === C_LIST) {
      if (b.length !== 0) throw Error('wallet packs list length');
      list(ws);
    } else {
      if (b.length !== 8) throw Error('wallet packs buy length');
      send(ws, S_NOTICE, w => w.u8(1).str(CLOSED));
      list(ws);
    }
    return true;
  }
  return { handle, list };
};
