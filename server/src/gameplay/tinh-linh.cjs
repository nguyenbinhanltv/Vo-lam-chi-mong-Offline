// "Tinh Linh" tab of the character panel, build c4e0fb041d42 only (main.js plugin "tinhlinh", page and the 8 spirits in
// chunk-6JH5DMCD; the mirrored build 7c1bebf98598 has none of it, and 29ee050459b0 used these ids for m-tinh-linh).
//   C 3151 Open  (empty, when the tab is shown)
//   S 3152 State u8 open (0 draws "Chức năng chưa mở"), i32 picked spirit item id
//   C 3153 Pick  i32 spirit item id, u8 on
//   S 3150 ItemUsed u16 n x (i32 item id, i32 times used): the client's shared "itemused" map (main.js `_ft` 0xc4e).
//          A spirit row and its check box show only for an item used at least once; Lục Long reads the same map.
// The spirits are items 734354 Hỏa Phượng Tinh Linh, 734503 Bạch Hổ Kim Tinh, 734504 Bạch Lộ Ngưng Sương, 734590 Nhược
// Thủy Tam Thiên and four more (resolved-data/publisher/goods.json); none is in this server's item catalog, and the tab
// needs feature 2163 (0x873), which unlocks.cjs leaves closed. Never recorded on the original. LOCAL: Open answers
// closed with the saved pick, and a Pick is accepted only for an item the role has used (role.itemUsed), which nothing
// here can do yet, so it answers closed with a notice. S3150 is not sent: the client starts from an empty map.
const { isLive } = require('../build.cjs');

const C_OPEN = 3151, C_PICK = 3153, S_STATE = 3152, S_NOTICE = 112;
const CLOSED = 'Tinh Linh chưa mở trên máy chủ này.';

module.exports = function createTinhLinh({ send, save = () => {}, build }) {
  const live = isLive(build);
  const used = (r, id) => (r.itemUsed?.[id] | 0) > 0;
  const state = ws => send(ws, S_STATE, w => w.u8(0).i32(ws.role.tinhLinhPick | 0));
  function handle(ws, id, b) {
    if (!live || (id !== C_OPEN && id !== C_PICK)) return false;
    if (!ws.role) return true;
    if (id === C_OPEN) {
      if (b.length !== 0) throw Error('tinh linh open length');
    } else {
      if (b.length !== 5) throw Error('tinh linh pick length');
      const item = b.readInt32BE(0), on = b[4] === 1, r = ws.role;
      if (!used(r, item)) send(ws, S_NOTICE, w => w.u8(1).str(CLOSED));
      else {
        const pick = on ? item : (r.tinhLinhPick === item ? 0 : r.tinhLinhPick | 0);
        if (pick !== (r.tinhLinhPick | 0)) { r.tinhLinhPick = pick; save(); }
      }
    }
    state(ws);
    return true;
  }
  return { handle, CLOSED };
};
