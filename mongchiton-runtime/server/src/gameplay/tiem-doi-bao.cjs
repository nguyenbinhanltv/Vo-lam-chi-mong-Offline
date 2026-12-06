// "Tiệm Đổi Bảo" (fixed material exchange) and "Hồi Thu Đồ Dư" (turn leftover items into Tiệm Đổi Bảo materials):
// two tabs of the gift / event window, build c4e0fb041d42 only (enums, reader `Oe` and button logic in chunk-ZAGIPW7D;
// wired in main.js plugin "gift" as dcdMo / dcdDoi / htMo / htDoi; mobile m-phuc-loi). Both windows read the same body.
//   C 13740 Mo (empty)   C 13741 Doi i32 row, then u8 picked reward + i32 times when times > 1, else u8 picked
//                        reward only when the row is "Chọn 1 món" (4, 5 or 9 bytes)       S 13742 Data
//   C 14880 Mo / C 14881 Doi / S 14882 Data: the same three for Hồi Thu Đồ Dư.
//   Data u8 on (0 shows "Tính năng tạm khoá, vui lòng thử lại sau."), u8 TPoint rows allowed,
//        u16 n tabs x (str name, u16 n sub-tabs x (str name, u16 n rows x (i32 row, u8 limit kind 0 none 1 day 2 week
//        3 per role, i32 max, i32 used, i32 level needed, u8 pick one, i32 TPoint price, str milestone, u8 milestone
//        reached, u8 n x (i32 id, i32 count, i32 have, str name, i32 icon) to hand in, u8 n x (i32 id, i32 count,
//        u8 bind, i32 hours, str name, i32 icon) to get)))
// The client re-asks Mo when the bag changes while a tab is open. Never recorded on the original. The client's guide
// names the original groups (Thần Khí, Thần Binh, Cấp Nhân Vật, ... Vé Thần Bí) and a few rows (45 Thiên Nguyên Tinh
// Hoa for a Thiên Nguyên Thăng Cấp Đơn, 100 Bách Bảo Lệnh for a Võ Công Đơn, 2 Kim Bài per feature milestone), but
// the materials (Bách Bảo Lệnh, Thiên Nguyên Tinh Hoa, Kim Bài) are in no catalog this server has, so no row can be
// built. LOCAL: both windows get the closed state; Doi gets a notice and the same state; nothing changes.
const { isLive } = require('../build.cjs');

const SHOPS = [
  { open: 13740, swap: 13741, data: 13742, closed: 'Tiệm Đổi Bảo chưa mở trên máy chủ này.' },
  { open: 14880, swap: 14881, data: 14882, closed: 'Hồi Thu Đồ Dư chưa mở trên máy chủ này.' },
];
const S_NOTICE = 112;
const SWAP_SIZES = new Set([4, 5, 9]);

module.exports = function createTiemDoiBao({ send, build }) {
  const live = isLive(build);
  const state = (ws, shop) => send(ws, shop.data, w => w.u8(0).u8(0).u16(0));
  function handle(ws, id, b) {
    if (!live) return false;
    const shop = SHOPS.find(s => s.open === id || s.swap === id);
    if (!shop) return false;
    if (!ws.role) return true;
    if (id === shop.swap) {
      if (!SWAP_SIZES.has(b.length)) throw Error('tiem doi bao length');
      send(ws, S_NOTICE, w => w.u8(1).str(shop.closed));
    }
    state(ws, shop);
    return true;
  }
  return { handle };
};
module.exports.SIZES = { 13740: 0, 14880: 0 };
module.exports.SHOPS = SHOPS;
