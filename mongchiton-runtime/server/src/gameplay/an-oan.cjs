// Trợ Chiến Ân Oán ("Sổ Ân Oán": who killed the role; docs/FEATURE-BACKLOG.md C1d). Client build 7c1bebf98598:
// reader `de` in chunk-5CCUKVRP, panel `TK` in main.js.
//   C50689 AnOanOpen (empty)            -> S50690 AnOan: u8 enabled, i32 flags, u8 max entries,
//          u8 n x (i32 role, str name, i32 killed me, i32 revenge, str last time, str map, u8 online, i16 level,
//          u8 in Truy kích)
//   C50691 AnOanAction u8 action, i32 role: 1 "TRUY KÍCH" (pursue), 2 "Xoá khỏi sổ", 3 "XÓA SỔ" (role 0)
//   C50625 Save section 0x0a, i32 flags: bits 0-1 the reaction "Khi bị tấn công" (0 Mặc kệ, 1 Đánh trả,
//          2 Lánh mặt), 4 "Tự đưa kẻ hạ mình vào Truy kích", 8 "Báo ngay khi bị tấn công lúc Trợ Chiến chạy".
// Recorded (resolved-data/tro-chien/panels.jsonl, free package): S50690 enabled, flags 0x40000008, max 20,
// no entries; the client had saved section 0x0a = 8. The panel is a VIP feature and its actions were not used.
// LOCAL: the book lists the players who killed the role (pvp.cjs), newest first, up to 20; revenge counts
// the role's revenge kills on them. Truy kích goes through pvp.avenge (only someone who still owes blood);
// with flag 4 a killer is pursued at once. Flag 8 gates the "BỊ TẤN CÔNG!" toast (S50692 type 1, sent only
// while Trợ Chiến runs); the death and revenge toasts are always sent. The reactions (Đánh trả, Lánh mặt)
// are stored but not acted on.
// The Truy kích tab (panel `QK`, reader `ce`) shows the same list (role.pkPursue, pvp.cjs pkExempt "revenge"):
//   C50633 TruyKichOpen (empty)      -> S50634 TruyKich: u8 enabled, u8 max targets, u8 max windows, u8 priority,
//          u8 n x (i16 start, i16 end minutes), u8 m x (i32 role, str name, u8 online, i16 level), Status
//   C50637 TruyKichTarget u8 action: 1 + str name "THÊM", 2 + i32 role remove, 3 + i32 role "Lên" (to the top)
//   C50625 Save section 0x04: u8 priority (0 Theo thứ tự, 1 Gần nhất, 2 Ít máu nhất, 3 Cấp thấp nhất),
//          u8 n x (i16 start, i16 end) "Khung giờ truy kích"
// Recorded (panels.jsonl): enabled, 10 targets, 3 windows, priority 0, no windows, no targets, then the Status.
// LOCAL: a name is added only when it is a saved role that still owes the role blood (pvp.avenge, the same
// rule as Báo thù), at most 10; the panel answers each edit. Priority and windows come back from section 0x04.
const C_OPEN = 50689, S_INFO = 50690, C_ACTION = 50691, C_TK_OPEN = 50633, S_TK = 50634, C_TK_TARGET = 50637;
const TK_MAX = 10, TK_WINDOWS = 3, TK_SECTION = 0x04; // recorded
const FLAG = { React: 0x3, AutoPursue: 0x4, Alert: 0x8 };
const SAVED_BIT = 0x40000000, DEFAULT_FLAGS = FLAG.Alert, MAX = 20, SECTION = 0x0a; // recorded

module.exports = function anOan({ send, save, roles, online = () => null, sceneName = () => '', pursue = () => {},
  running = () => false, toast = () => {}, notice = () => {}, writeStatus = () => {}, currentStatus = () => ({}), now = Date.now }) {
  const book = r => (r.anOan ||= { book: {} }).book;
  function flags(r) {
    const hex = r.troChien?.saved?.[SECTION];
    return typeof hex === 'string' && hex.length === 8 ? Buffer.from(hex, 'hex').readInt32BE(0) : DEFAULT_FLAGS;
  }
  const pad = n => String(n).padStart(2, '0');
  const when = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`; };
  function info(ws) {
    const r = ws.role, b = book(r), all = roles();
    const rows = Object.entries(b).map(([id, e]) => ({ id: +id, e, who: all.find(x => x.id === +id) }))
      .filter(x => x.who).sort((x, y) => y.e.at - x.e.at || x.id - y.id).slice(0, MAX);
    send(ws, S_INFO, w => {
      w.u8(1).i32(flags(r) | SAVED_BIT).u8(MAX).u8(rows.length);
      for (const { id, e, who } of rows)
        w.i32(id).str(who.name || '').i32(e.killed).i32(e.revenge).str(when(e.at)).str(sceneName(e.scene))
          .u8(online(id) ? 1 : 0).i16(who.level || 0).u8((r.pkPursue || []).includes(id) ? 1 : 0);
    });
  }
  function action(ws, b) {
    const r = ws.role, act = b[0], id = b.readInt32BE(1), list = book(r);
    if (act === 1 && list[id]) pursue(ws, id);
    else if (act === 2) delete list[id];
    else if (act === 3) for (const k of Object.keys(list)) delete list[k];
    else return;
    save();
    info(ws);
  }
  // pvp.cjs events (see pvp.cjs alert): 1 attacked, 2 killed by `other`, 3 avenged on `other`.
  function event(ws, type, other, count) {
    if (!ws?.role || !other) return;
    const r = ws.role;
    if (type === 1) { if (flags(r) & FLAG.Alert && running(ws)) toast(ws, 1, other, 0); return; }
    if (type === 2) {
      const e = (book(r)[other.id] ||= { killed: 0, revenge: 0, at: 0, scene: 0 });
      e.killed++; e.at = now(); e.scene = r.scene;
      if (flags(r) & FLAG.AutoPursue) pursue(ws, other.id);
      save();
      toast(ws, 2, other, e.killed);
      return;
    }
    if (type === 3) {
      const e = book(r)[other.id];
      if (e) { e.revenge++; save(); }
      toast(ws, 3, other, count);
    }
  }
  // Section 0x04 as saved by the client: { priority, windows }.
  function tkSettings(r) {
    const hex = r.troChien?.saved?.[TK_SECTION], b = typeof hex === 'string' ? Buffer.from(hex, 'hex') : null;
    if (!b || b.length < 2 || b.length < 2 + 4 * b[1]) return { priority: 0, windows: [] };
    const windows = [];
    for (let i = 0; i < Math.min(b[1], TK_WINDOWS); i++) windows.push([b.readInt16BE(2 + 4 * i), b.readInt16BE(4 + 4 * i)]);
    return { priority: Math.min(b[0], 3), windows };
  }
  function truyKich(ws) {
    const r = ws.role, all = roles(), { priority, windows } = tkSettings(r);
    const targets = (r.pkPursue || []).map(id => all.find(x => x.id === id)).filter(Boolean).slice(0, TK_MAX);
    send(ws, S_TK, w => {
      w.u8(1).u8(TK_MAX).u8(TK_WINDOWS).u8(priority).u8(windows.length);
      for (const [a, z] of windows) w.i16(a).i16(z);
      w.u8(targets.length);
      for (const t of targets) w.i32(t.id).str(t.name || '').u8(online(t.id) ? 1 : 0).i16(t.level || 0);
      writeStatus(w, currentStatus(ws));
    });
  }
  function target(ws, b) {
    const r = ws.role, act = b[0];
    if (act === 1 && b.length >= 3 && b.length === 3 + b.readUInt16BE(1)) {
      const name = b.subarray(3).toString().trim(), who = roles().find(x => x.name === name);
      if (!who || who.id === r.id) notice(ws, 'Không tìm thấy nhân vật này.');
      else if ((r.pkPursue || []).includes(who.id)) notice(ws, 'Nhân vật này đã có trong danh sách truy kích.');
      else if ((r.pkPursue || []).length >= TK_MAX) notice(ws, `Danh sách truy kích tối đa ${TK_MAX} người.`);
      else { pursue(ws, who.id); save(); }
    } else if ((act === 2 || act === 3) && b.length === 5) {
      const id = b.readInt32BE(1), list = r.pkPursue || [], i = list.indexOf(id);
      if (i < 0) return truyKich(ws);
      list.splice(i, 1);
      if (act === 3) list.unshift(id);
      save();
    } else return;
    truyKich(ws);
  }
  function handle(ws, id, b) {
    if (!ws.role) return false;
    if (id === C_OPEN) { info(ws); return true; }
    if (id === C_ACTION) { action(ws, b); return true; }
    if (id === C_TK_OPEN) { truyKich(ws); return true; }
    if (id === C_TK_TARGET) { target(ws, b); return true; }
    return false;
  }
  return { handle, event, info, flags };
};
module.exports.SIZES = { [C_OPEN]: 0, [C_ACTION]: 5, [C_TK_OPEN]: 0 };
module.exports.FLAG = FLAG;
