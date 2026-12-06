// Chiến hồn (war souls socketed into gear; docs/FEATURE-BACKLOG.md E7). main.js plugin "chienhon" (enums and
// readers in chunk-IK26TID3, build 7c1bebf98598). The character panel gets a "Chiến hồn" tab: it asks
// InlayOpen(-1, 1) and each of the 12 equipment buttons asks InlayOpen(-1, n); its "Chiến Hồn" button sends
// PanelOpen, which opens the NPC board (5 NPCs, Tích điểm, Đồng, Chiến Hồn Thạch, "Cửa hàng" = ShopList).
//   C 2790 DevourAll i16 slot   C 2791 Lock i16 slot, u8 on   C 2792 InlayOpen i32 roleId (-1 self), u8 equip
//   C 2793 Inlay u8 equip, u8 hole, i16 bag slot   C 2794 InlayMove u8 equip, u8 from, u8 to
//   C 2795 InlayRemove u8 equip, u8 hole, i16 bag slot   C 2810 PanelOpen (empty)   C 2811 Pick i32 tid
//   C 2812 Sell i32 tid   C 2813 Click u8 npc, u8 useItem (costs copper)   C 2814 Auto u8 (VIP)
//   C 2815 ExchangePoint   C 2816 ChieuHon (200 tpoint)   C 2817 OrangeCard
//   C 2818 ShopList i32 0, i32 page (tab "Đổi Bảo thạch") | i32 1 (tab "Đổi Chiến Hồn")
//   C 2819 GemToStone i32 id, i32 count   C 2820 StoneToGem i32 id
//   S 2780 Bag u16 n x soul (+ i32, i16 slot, i16, i16 ahead of it; bag slots 600-619, upgrade slot 620)
//   S 2783 InlayInfo u8, i32 roleId, u8 equip, u8 holes, [u8 n x (soul, u8 hole), i32 points, 12 x i32 stats]
//   S 2800 Panel i32, u8 n x (u8 id, str name, str price text, u8 state), u8 n x board soul, i32 stones
//   S 2804 PointCopper i32 points, f64 copper
//   S 2805 ShopList i32 tab, i32 pages, i32 page, i32 n x (i32 id, str name, i32 level, i32 count, u8 quality,
//          str "stat,value", i32 price), i32 stones
//   soul = str name, u8 level, u8 quality, i32 id, i32 cur, i32 max, i32 devour, u8 locked, u8 bind, str desc
// Recorded (resolved-data/chien-hon/capture.jsonl, the original, level-20 role with no souls, 2026-12-06):
// login S2780 empty; InlayOpen(-1, 1) and (-1, 2) -> S2783 with 1 open hole and no souls; PanelOpen -> S2800
// (Đông Tà 30 vạn Đồng open, Tây Độc 60, Nam Đế 100, Bắc Cái 200, Trung Thần Thông 300 closed; no souls;
// 0 stones) and S2804 (0 points, the role's copper); ShopList tab 0 -> empty page 1/1; tab 1 -> the 10 orange
// souls below. The live build also sent S2809 Rates right before S2800 (build c4e0fb041d42 only; chunk-B4JXYGPN `Jt`):
//   S 2809 Rates u8 n x (u8 quality, str name), u8 n x (u8 npc, str name, one u8 percent per quality), i32 Chiêu
//          Hồn price in tpoint, u8 n x (u8 quality, u8 level, i32 percent x100)
// The client only shows it as the published drop rates (the orange line under the board and the rules page).
// Nothing that costs copper, tpoint or items was sent.
// Build c4e0fb041d42 adds the point shop (chunk-B4JXYGPN reader `o`/Dt, window `C`/ut "chp-pshop"): the board's
// "Tích điểm" button sends C2815 ExchangePoint, and the S2808 answer opens the window (any S2808 does).
//   S 2808 PointShop i32 points, u8 n x (i32 row, i32 item id, str name, i32 icon, i32 count, i32 cost,
//          i32 day limit, i32 day used, i32 week limit, i32 week used, u8 bind, u8 quality (>0 = pick a soul),
//          u8 n x (i32 soul id, str name, u8 quality, str "stat,value"))
//   C 2821 PointBuy i32 row, i32 soul id (0 for a row with no choice)
// Never recorded (the button was not pressed on the original). LOCAL: one row, "Chiến Hồn Cam tự chọn", that
// lets the role pick one of the ten recorded orange souls for POINT_COST points once a week (the client's own notes:
// points come from Chiêu Hồn paid in TPoint, the week resets at 0h Monday). Chiêu Hồn is closed here, so points
// stay 0, and a buy with enough points still gets the CLOSED notice and nothing is taken. The mirrored build keeps the old notice for C2815.
// LOCAL: no souls drop or are summoned here yet, so every action past the views answers with a notice; each
// equipment slot shows the recorded single open hole; another role's InlayOpen (the peek view) shows the same.
const S_BAG = 2780, S_INLAY_INFO = 2783, S_PANEL = 2800, S_POINT_COPPER = 2804, S_SHOP = 2805, S_NOTICE = 112;
const C_INLAY_OPEN = 2792, C_PANEL_OPEN = 2810, C_SHOP = 2818, FIRST = 2790, LAST = 2820;
const HOLES = 1;
const NPCS = [[1, 'Đông Tà', '30 vạn Đồng', 1], [2, 'Tây Độc', '60 vạn Đồng', 0], [3, 'Nam Đế', '100 vạn Đồng', 0],
  [4, 'Bắc Cái', '200 vạn Đồng', 0], [5, 'Trung Thần Thông', '300 vạn Đồng', 0]];
// Recorded ShopList tab 1: [id, name, level, count, quality, "stat,value", price].
const SHOP = [[320006, 'Diệt Địa', 1, 1, 6, '1,360', 300000], [320012, 'Bất Động', 1, 1, 6, '2,108', 300000],
  [320018, 'Thần Tung', 1, 1, 6, '4,180', 300000], [320024, 'Bất Thôi', 1, 1, 6, '3,90', 300000],
  [320030, 'Bất Xâm', 1, 1, 6, '25,20', 300000], [320036, 'Càn Khôn', 1, 1, 6, '32,20', 300000],
  [320042, 'Bách Biến', 1, 1, 6, '31,20', 300000], [320048, 'Hỏa Nhãn', 1, 1, 6, '33,20', 300000],
  [320054, 'Chân Nguyên', 1, 1, 6, '34,20', 300000], [320060, 'Tử Khí', 1, 1, 6, '5,1800', 300000]];
const CLOSED = 'Chiến hồn chưa mở trên máy chủ này.';
// Recorded S2809, decoded: quality names, the five NPCs' rates per quality (Xám..Cam), Chiêu Hồn price and its
// table [quality, level, percent x100]. It is the publisher's disclosure; no soul is rolled from it here yet.
const S_RATES = 2809;
const QUALITIES = [[1, 'Xám'], [2, 'Trắng'], [3, 'Lam'], [4, 'Lục'], [5, 'Tím'], [6, 'Cam']];
const RATES = [[1, 'Đông Tà', [50, 35, 15, 0, 0, 0]], [2, 'Tây Độc', [40, 35, 17, 8, 0, 0]],
  [3, 'Nam Đế', [30, 33, 22, 11, 4, 0]], [4, 'Bắc Cái', [20, 30, 25, 16, 8, 1]], [5, 'Trung Thần Thông', [10, 25, 27, 20, 15, 3]]];
const CHIEU_HON_TPOINT = 200;
const CHIEU_HON = [[5, 1, 8000], [5, 2, 1500], [5, 3, 300], [6, 1, 200]];
const { isLive } = require('../build.cjs');
const S_POINT_SHOP = 2808, C_EXCHANGE = 2815, C_POINT_BUY = 2821;
const POINT_COST = 3000, POINT_ROW = 1, POINT_WEEK = 1;
const NO_POINTS = 'Không đủ Tích điểm.', WEEK_DONE = 'Tuần này đã đổi đủ lượt.';

module.exports = function createChienHon({ send, build, now = Date.now }) {
  const live = isLive(build);
  function rates(ws) {
    send(ws, S_RATES, w => {
      w.u8(QUALITIES.length);
      for (const [q, name] of QUALITIES) w.u8(q).str(name);
      w.u8(RATES.length);
      for (const [id, name, pct] of RATES) { w.u8(id).str(name); for (const p of pct) w.u8(p); }
      w.i32(CHIEU_HON_TPOINT).u8(CHIEU_HON.length);
      for (const [q, level, pct] of CHIEU_HON) w.u8(q).u8(level).i32(pct);
    });
  }
  const stones = r => r.chienHon?.stones || 0;
  function inlayInfo(ws, roleId, equip) {
    if (equip < 1 || equip > 12) return;
    send(ws, S_INLAY_INFO, w => w.u8(0).i32(roleId).u8(equip).u8(HOLES).u8(0));
  }
  function panel(ws) {
    const r = ws.role;
    if (live) rates(ws);
    send(ws, S_PANEL, w => {
      w.i32(0).u8(NPCS.length);
      for (const [id, name, price, state] of NPCS) w.u8(id).str(name).str(price).u8(state);
      w.u8(0).i32(stones(r));
    });
    send(ws, S_POINT_COPPER, w => w.i32(r.chienHon?.points || 0).f64(r.copper || 0));
  }
  function shop(ws, b) {
    if (b.length !== 4 && b.length !== 8) return;
    const tab = b.readInt32BE(0);
    if (tab === 0) return send(ws, S_SHOP, w => w.i32(0).i32(1).i32(1).i32(0).i32(stones(ws.role)));
    if (tab !== 1) return;
    send(ws, S_SHOP, w => {
      w.i32(1).i32(1).i32(1).i32(SHOP.length);
      for (const [id, name, level, count, quality, desc, price] of SHOP) w.i32(id).str(name).i32(level).i32(count).u8(quality).str(desc).i32(price);
      w.i32(stones(ws.role));
    });
  }
  const points = r => r.chienHon?.points || 0;
  // Monday-based week key, local time.
  const weekOf = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d.getTime(); };
  const weekUsed = r => { const u = r.chienHon?.pointWeek; return u && u.week === weekOf(now()) ? u.used : 0; };
  function pointShop(ws) {
    const r = ws.role;
    send(ws, S_POINT_SHOP, w => {
      w.i32(points(r)).u8(1);
      w.i32(POINT_ROW).i32(0).str('Chiến Hồn Cam tự chọn').i32(0).i32(1).i32(POINT_COST).i32(0).i32(0).i32(POINT_WEEK).i32(weekUsed(r)).u8(1).u8(6);
      w.u8(SHOP.length);
      for (const [id, name, , , quality, desc] of SHOP) w.i32(id).str(name).u8(quality).str(desc);
    });
  }
  function pointBuy(ws, b) {
    const r = ws.role, row = b.readInt32BE(0), soul = b.readInt32BE(4);
    if (row !== POINT_ROW || !SHOP.some(s => s[0] === soul)) return;
    const say = text => send(ws, S_NOTICE, w => w.u8(1).str(text));
    if (weekUsed(r) >= POINT_WEEK) say(WEEK_DONE);
    else if (points(r) < POINT_COST) say(NO_POINTS);
    else say(CLOSED);
    pointShop(ws);
  }
  function handle(ws, id, b) {
    if (live && id === C_POINT_BUY) { if (ws.role) pointBuy(ws, b); return true; }
    if (id < FIRST || id > LAST || (id > 2795 && id < C_PANEL_OPEN)) return false;
    if (!ws.role) return true;
    if (live && id === C_EXCHANGE) pointShop(ws);
    else if (id === C_INLAY_OPEN) inlayInfo(ws, b.readInt32BE(0), b[4]);
    else if (id === C_PANEL_OPEN) panel(ws);
    else if (id === C_SHOP) shop(ws, b);
    else send(ws, S_NOTICE, w => w.u8(1).str(CLOSED));
    return true;
  }
  return { handle, login: ws => send(ws, S_BAG, w => w.u16(0)) };
};
// C2818 is 8 bytes on the first tab and 4 on the second, so it has no fixed size.
module.exports.SIZES = { 2790: 2, 2791: 3, [C_INLAY_OPEN]: 5, 2793: 4, 2794: 3, 2795: 4, [C_PANEL_OPEN]: 0, 2811: 4,
  2812: 4, 2813: 2, 2814: 1, 2815: 0, 2816: 0, 2817: 0, 2819: 8, 2820: 4, 2821: 8 };
Object.assign(module.exports, { CLOSED, POINT_COST, NO_POINTS, WEEK_DONE, QUALITIES, RATES, CHIEU_HON, CHIEU_HON_TPOINT });
