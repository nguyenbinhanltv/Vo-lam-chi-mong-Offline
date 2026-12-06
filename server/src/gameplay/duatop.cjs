// Đua top (new-server ranking page; docs/FEATURE-BACKLOG.md E9t). main.js plugin "duatop" (reader and window
// in chunk-3VV4ULGO, build 7c1bebf98598). The HUD's "yn-rank" button opens "Bảng Xêp Hạng" with four tabs:
// 1 Lực chiến, 2 Cấp, 3 Thành Tựu, 4 Cảnh Giới; 10 rows a page, first/previous/next/last buttons, "Bảng Xếp
// Hạng hiện tại: N" (or "Chưa có"), "Ngày mở Máy Chủ: N ngày", and "Phần thưởng sẽ được gửi qua thư khi chốt
// bảng cuối mùa." (On the PC build the older ranking window, ranking.cjs, usually takes the same button.)
//   C 2700 Page u8 board, u16 page
//   S 2705 Page u8 board, u8 state, u16 days open, u32 start, u32 end, u16 page, u16 pages,
//               u8 n x (u16 rank, u32 id, str name, f64 value), u16 own rank (0 = not ranked)
// The window paints board, page, pages, days, rows and the own rank; state, start and end are read but unused.
// Not recorded on the original (the button opened the older ranking window there). Built from the client.
// LOCAL: boards rank every saved role (power from combat-power.cjs, level, achievement points, cảnh giới
// level), ties by id; state 1 and a 7-day season from the server's opening day. The opening day is
// SERVER_OPENED (an ISO date) or, without it, when this process started.
const C_PAGE = 2700, S_PAGE = 2705;
const PER_PAGE = 10, SEASON_DAYS = 7, DAY = 86400000;

module.exports = function createDuaTop({ send, roles, power = () => 0, now = () => Date.now(),
  openedAt = Date.parse(process.env.SERVER_OPENED || '') || Date.now() }) {
  const boards = {
    1: r => power(r),
    2: r => r.level || 1,
    3: r => r.achievements?.points || 0,
    4: r => r.jingjie?.level || 0,
  };
  function page(ws, board, asked) {
    const value = boards[board];
    if (!value) return;
    const all = roles().map(r => ({ r, v: Number(value(r)) || 0 })).sort((a, b) => b.v - a.v || a.r.id - b.r.id);
    const pages = Math.max(1, Math.ceil(all.length / PER_PAGE));
    const p = Math.max(1, Math.min(asked, pages));
    const rows = all.slice((p - 1) * PER_PAGE, p * PER_PAGE);
    const own = all.findIndex(x => x.r.id === ws.role.id) + 1;
    const days = Math.max(1, Math.floor((now() - openedAt) / DAY) + 1);
    const start = Math.floor(openedAt / 1000), end = start + SEASON_DAYS * 86400;
    send(ws, S_PAGE, w => {
      w.u8(board).u8(1).u16(Math.min(days, 65535)).u32(start).u32(end).u16(p).u16(pages).u8(rows.length);
      rows.forEach((x, i) => w.u16((p - 1) * PER_PAGE + i + 1).u32(x.r.id).str(x.r.name || '').f64(x.v));
      w.u16(Math.min(own, 65535));
    });
  }
  function handle(ws, id, b) {
    if (id !== C_PAGE) return false;
    if (ws.role) page(ws, b[0], b.readUInt16BE(1));
    return true;
  }
  return { handle };
};
module.exports.SIZES = { [C_PAGE]: 3 };
