// Trân Phẩm, the limited-time shop on the event bar ("Cửa hàng hạn giờ — mỗi ngày bán số lượng có hạn"),
// docs/FEATURE-BACKLOG.md C5 (the backlog first listed these ids as rankings). chunk-XBLYFBR6, build 7c1bebf98598:
//   C 2840 List (empty)           C 2841 Buy  i32 row id, u16 count
//   S 2850 List  u32 seconds to the 0h reset, u16 n, n x row, then (when bytes remain) u16 k, k x i32 hidden row id
//     row = i32 id, i32 item, str name, i32 iconBig, u8 money (1 TPoint, 2 TPoint khóa), i32 price,
//           i32 total (a day, whole server), i32 left, i32 hours (0 = forever), i32 perRole, i32 roleLeft,
//           u8 bind, i32 origin (crossed-out price when > price), i32 saleTotal, i32 saleLeft
//   S 2851 On    u8 shown (the event-bar button)
// Recorded (resolved-data/flash-shop/capture.jsonl): S2851 1 at login, C2840 answered with 17 rows and an
// empty hidden list. Rows, items, prices and limits are the recorded ones. Buying was not recorded (it
// spends TPoint on the original).
// LOCAL: every row starts the day with its whole `total` (the recording was mid-day); the server-wide
// counts live in memory and reset at local 0h (and on restart); a buy answers with a notice and a fresh
// list; rows whose item this server lacks are listed but refuse to sell.
const ROWS = [ // id, item, name, iconBig, price, total, perRole
  [11, 1209, 'Bang Chủ Lệnh', 3829, 600, 1, 0], [7, 9143, 'Võ Công Đơn', 5184, 688, 1, 0],
  [4, 3011, 'Thông Vàng-Kinh Nghiệm', 4338, 88, 1, 0], [5, 9298, 'Nguyên liệu cao cấp', 5477, 30, 68, 0],
  [6, 707440, 'Túi Đá Quý-Loại 5', 4534, 288, 1, 0], [8, 9709, 'Thích Khách Mật Lệnh', 7207, 10, 888, 0],
  [12, 2031, 'Thanh Long Lệnh', 3894, 5, 100, 0], [13, 2032, 'Bạch Hổ Lệnh', 3893, 5, 100, 0],
  [14, 2033, 'Chu Tước Lệnh', 3891, 5, 100, 0], [15, 2034, 'Huyền Vũ Lệnh', 3892, 5, 100, 0],
  [16, 9103, 'Cổ Thụ Phách', 3755, 120, 10, 0], [17, 9114, 'Đào Thực Tinh Túy', 4744, 88, 300, 10],
  [18, 1311, 'Hồn Thanh Long', 5246, 188, 1000, 20], [19, 1312, 'Hồn Bạch Hổ', 5247, 188, 1000, 20],
  [20, 1313, 'Hồn Chu Tước', 5249, 188, 1000, 20], [21, 1314, 'Hồn Huyền Vũ', 5248, 188, 1000, 20],
  [22, 731649, 'Túi Càn Khôn', 70906, 1200, 100, 1],
].map(([id, item, name, iconBig, price, total, perRole]) => ({ id, item, name, iconBig, money: 1, price, total, perRole }));
const C_LIST = 2840, C_BUY = 2841, S_LIST = 2850, S_ON = 2851, S_NOTICE = 112;
const MONEY_KEY = { 1: 'gold', 2: 'locked' };

const dayOf = t => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
function secondsToReset(t) {
  const next = new Date(t); next.setHours(24, 0, 0, 0);
  return Math.max(0, Math.ceil((next.getTime() - t) / 1000));
}

module.exports = function createFlashShop({ send, save, grant, wallet = () => {}, snapshot = () => {}, now = Date.now }) {
  let day = null, sold = new Map();
  function today() { const d = dayOf(now()); if (d !== day) { day = d; sold = new Map(); } return d; }
  function mine(r) {
    const d = today();
    if (!r.flashShop || r.flashShop.day !== d) r.flashShop = { day: d, bought: {} };
    return r.flashShop.bought;
  }
  const left = row => Math.max(0, row.total - (sold.get(row.id) || 0));
  const roleLeft = (r, row) => (row.perRole > 0 ? Math.max(0, row.perRole - (mine(r)[row.id] || 0)) : 0);
  function list(ws) {
    today();
    send(ws, S_LIST, w => {
      w.u32(secondsToReset(now())).u16(ROWS.length);
      for (const row of ROWS)
        w.i32(row.id).i32(row.item).str(row.name).i32(row.iconBig).u8(row.money).i32(row.price).i32(row.total)
          .i32(left(row)).i32(0).i32(row.perRole).i32(roleLeft(ws.role, row)).u8(1).i32(0).i32(0).i32(0);
      w.u16(0);
    });
  }
  const notice = (ws, text) => send(ws, S_NOTICE, w => w.u8(1).str(text));
  function buy(ws, id, count) {
    const r = ws.role, row = ROWS.find(x => x.id === id);
    if (!row || count < 1) return 'Vật phẩm không còn bán.';
    if (left(row) < count) return 'Đã bán hết.';
    if (row.perRole > 0 && roleLeft(r, row) < count) return 'Đã đạt giới hạn mua của bạn hôm nay.';
    const key = MONEY_KEY[row.money], cost = row.price * count;
    if (!r.wallet || (r.wallet[key] || 0) < cost) return 'Không đủ TPoint.';
    if (!grant(r, row.item, count)) return 'Vật phẩm này chưa có trên máy chủ hoặc túi đã đầy.';
    r.wallet[key] -= cost;
    sold.set(row.id, (sold.get(row.id) || 0) + count);
    if (row.perRole > 0) mine(r)[row.id] = (mine(r)[row.id] || 0) + count;
    save(); wallet(ws); snapshot(ws);
    notice(ws, `Mua thành công ${row.name} x${count}.`);
    return null;
  }
  function handle(ws, id, b) {
    if (id === C_LIST) { if (ws.role) list(ws); return true; }
    if (id !== C_BUY) return false;
    if (!ws.role) return true;
    const error = buy(ws, b.readInt32BE(0), b.readUInt16BE(4));
    if (error) notice(ws, error);
    list(ws);
    return true;
  }
  return { handle, list, login: ws => send(ws, S_ON, w => w.u8(1)) };
};
module.exports.ROWS = ROWS;
module.exports.secondsToReset = secondsToReset;
module.exports.SIZES = { [C_LIST]: 0, [C_BUY]: 6 };
