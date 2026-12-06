// "Ủy thác phó bản" (send a dungeon run off on its own and collect its clear rewards by mail later), build
// c4e0fb041d42 only (main.js plugin "instance": enums So.Uy 0x298 / Vo.Uy 0x2b0, window class `Zy` "pb-uy-win", state
// reader `cY`). The "Ủy thác" button sits in the dungeon list window (`Xy`) on every NPC that lists dungeons; the
// mirrored build 7c1bebf98598 has none of it.
//   C 664 Uy    u8 action: 0 view (sent when the window opens), 1 start + i32 npc id, i32 dungeon id, u8 runs,
//               u8 use Phó Bản Lệnh, u8 difficulty level; 2 cancel; 3 claim
//   S 688 State u8 ok, str note (shown in red, and disables "Ủy thác"), u16 minutes per run, u16 reward percent,
//               u8 most runs, u8 must have cleared, u8 n x (i32 dungeon id, u8 best cleared level + 1),
//               i32 order dungeon id (0 = none) [str name, u8 level, u8 runs, u8 lệnh, i32 s left, i32 s total,
//               u8 n x (i32 item id, i32 lo, i32 hi, str name)]
// After any answer to an action other than view the client asks the dungeon list again (C650 So.List).
// Never recorded on the original. LOCAL: this server has no delegated runs, so every answer is the closed state:
// the note explains it, no dungeon accepts delegation and there is no running order. The window then shows the
// note with the "Ủy thác" button disabled instead of "Đang tải..." forever. Start / cancel / claim change nothing.
const { isLive } = require('../build.cjs');

const C_UY = 664, S_STATE = 688;
const VIEW = 0, START = 1, CANCEL = 2, CLAIM = 3;
const SIZE = { [VIEW]: 1, [START]: 12, [CANCEL]: 1, [CLAIM]: 1 };
const CLOSED = 'Ủy thác phó bản chưa mở trên máy chủ này.';

module.exports = function createUyThac({ send, build }) {
  const live = isLive(build);
  const state = ws => send(ws, S_STATE, w => w.u8(0).str(CLOSED).u16(0).u16(0).u8(0).u8(0).u8(0).i32(0));
  function handle(ws, id, b) {
    if (!live || id !== C_UY) return false;
    if (!ws.role) return true;
    const size = SIZE[b[0]];
    if (size === undefined || b.length !== size) throw Error('uy thac length');
    state(ws);
    return true;
  }
  return { handle, CLOSED };
};
