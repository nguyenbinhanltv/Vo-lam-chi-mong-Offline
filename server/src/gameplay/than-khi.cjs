// "Thần Khí" (forging the Hiên Viên set), build c4e0fb041d42 only (chunk-SXKBTUWN; plugin "thankhi" in main.js, mobile
// window m-forge). The mirrored build 7c1bebf98598 has none of it.
//   C 3110 Open  u32 cfg version (sent when the "Thần Khí" tab of the character panel opens, and again after S3117)
//   C 3111 Forge i32 bag slot, u8 use "Phù Cường Hóa"
//   S 3115 Info  str name, i32 shown, u8 n x i32 worn ids, i16 lowest star, u16 n x i32 owned ids,
//                u8 n x (u16 count, u8 tier), 5 x i32 sums (tấn công, phòng thủ, sinh lực, bạo kích, né tránh)
//   S 3116 Forge u8 result (0 success, 1 the piece is gone and the window closes, else failed), i32 slot, i32, i32 new
//                item id, str notice
//   S 3117 Cfg   u32 version, str JSON {tiLe[] rate per star, mon[] {ma base item id, o worn slot, ten, per-stat arrays,
//                phu}, nhom[] {ids, bo}, bo[] {sao, chu}, thienCongDo, phu, tieuMoiLan, phuMoiLan, thatBaiMatMon}
// The tab shows only while feature 990330 (0xf1c7a) is on in S1190, and the client sends nothing until S3117 arrives.
// Never recorded on the original, and this server has neither the config nor the Hiên Viên pieces (only Hiên Viên Cung
// is in the item catalog), so it sends no S3117 and leaves the feature closed. LOCAL: if C3110 / C3111 arrive anyway,
// Open gets an empty S3115 and Forge a "closed" S3116 that changes nothing. A capture of S3117 (free: open the tab on
// the original) would give the whole table.
const { isLive } = require('../build.cjs');

const C_OPEN = 3110, C_FORGE = 3111, S_INFO = 3115, S_FORGE = 3116;
const GONE_CLOSE = 1;
const CLOSED = 'Thần Khí chưa mở trên máy chủ này.';

module.exports = function createThanKhi({ send, build }) {
  const live = isLive(build);
  function handle(ws, id, b) {
    if (!live || (id !== C_OPEN && id !== C_FORGE)) return false;
    if (!ws.role) return true;
    if (id === C_OPEN) {
      if (b.length !== 4) throw Error('than khi open length');
      send(ws, S_INFO, w => { w.str(ws.role.name || '').i32(0).u8(0).i16(-1).u16(0).u8(0); for (let i = 0; i < 5; i++) w.i32(0); });
    } else {
      if (b.length !== 5) throw Error('than khi forge length');
      // Result 1 makes the client close its forge window; the notice explains why. Nothing is taken or changed.
      send(ws, S_FORGE, w => w.u8(GONE_CLOSE).i32(b.readInt32BE(0)).i32(0).i32(0).str(CLOSED));
    }
    return true;
  }
  return { handle, CLOSED };
};
