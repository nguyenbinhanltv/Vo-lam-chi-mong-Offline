// Trợ Chiến Sát Trận (PvP: kills, streaks and the name list; docs/FEATURE-BACKLOG.md C1d). Client build
// 7c1bebf98598: reader `xe` and `ge` in chunk-5CCUKVRP, panel `FK` in main.js.
//   C50655 SatTranOpen (empty) -> S50656 SatTran: u8 enabled, u8 open Thế bits, i32 flags, i16 radius,
//          i16 max radius, str leader (Hộ Giá), u8 in a Lùng Sát zone, str zone text, u8 max names,
//          u8 n x (i32 role, str name, u8 type 1 Ưu tiên / 0 Bỏ qua, u8 online, i16 level),
//          i32 kills, i32 deaths, i32 assists, i16 streak, i16 best streak, i32 week kills, i16 week rank,
//          u8 title on ("Top 20 được danh hiệu Ma Đầu"), u8 n x (str name, i32 week kills) top list,
//          u8 running Thế (0xff none), str post text, i16 confirm seconds, Status
//   C50659 SatTranName u8 action: 1 + str name "BỎ QUA", 2 + str name "ƯU TIÊN", 3 + i32 role "Xoá"
//   S50660 Streak: u8 type, str name, i16 streak, i16 best, i32 week kills (a toast; type 1 plays "chuoi")
// The Thế (flags & 3): 0 Hộ Thân, 1 Hộ Giá, 2 Trấn Thủ, 3 Lùng Sát; C50657 SatTranStart (i32 flags, i16
// radius, str leader), S50662 SatAsk / C50661 SatTranConfirm (Lùng Sát's hourly question) are not served yet.
// Recorded (resolved-data/tro-chien/panels.jsonl, free package): enabled, Thế bits 15, flags 0x411e0af0,
// radius 12 of 25, no leader, not in a zone, the zone text, 20 names max, no names, all stats 0, title on,
// a top list of 10 (other players, redacted), no running Thế, no post text.
// LOCAL: the stats count this server's PvP kills (pvp.cjs, duels excluded): kills, deaths, the current and
// best streak, and kills this week (Monday to Sunday); the top list ranks this server's roles by week kills
// (up to 10, as recorded) and the week rank is the role's place in it. Assists stay 0. A kill that makes a
// streak of 2 or more sends the killer a type-1 Streak toast.
const C_OPEN = 50655, S_INFO = 50656, C_NAME = 50659, S_STREAK = 50660;
const SAT_TRAN = { the: 15, flags: 0x411e0af0, radius: 12, maxRadius: 25, zoneText: 'kênh 2, Cổ Mộ Mật Thất, Tàng Long Đàm, lúc Đoạt cờ', maxNames: 20 }; // recorded
const TOPS = 10; // recorded
const DAY = 86400000;

module.exports = function satTran({ send, save, roles, online = () => null, notice = () => {}, writeStatus = () => {},
  currentStatus = () => ({}), now = Date.now }) {
  // Monday-based week number in local time.
  const week = t => { const d = new Date(t); return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY + 3) / 7); };
  function stats(r) {
    const s = (r.satTran ||= { names: [], kills: 0, deaths: 0, streak: 0, best: 0, week: 0, weekKills: 0 });
    const w = week(now());
    if (s.week !== w) { s.week = w; s.weekKills = 0; }
    return s;
  }
  function tops() {
    const w = week(now());
    return roles().filter(r => r.satTran?.week === w && r.satTran.weekKills > 0)
      .sort((a, z) => z.satTran.weekKills - a.satTran.weekKills || a.id - z.id).slice(0, TOPS);
  }
  function info(ws) {
    const r = ws.role, s = stats(r), c = SAT_TRAN, all = roles(), top = tops();
    const names = s.names.map(n => ({ ...n, who: all.find(x => x.id === n.id) })).filter(n => n.who);
    send(ws, S_INFO, w => {
      w.u8(1).u8(c.the).i32(c.flags).i16(c.radius).i16(c.maxRadius).str('').u8(0).str(c.zoneText).u8(c.maxNames);
      w.u8(names.length);
      for (const n of names) w.i32(n.id).str(n.who.name || '').u8(n.type).u8(online(n.id) ? 1 : 0).i16(n.who.level || 0);
      const rank = top.findIndex(x => x.id === r.id) + 1;
      w.i32(s.kills).i32(s.deaths).i32(0).i16(Math.min(s.streak, 32767)).i16(Math.min(s.best, 32767)).i32(s.weekKills).i16(rank).u8(1);
      w.u8(top.length);
      for (const x of top) w.str(x.name || '').i32(x.satTran.weekKills);
      w.u8(0xff).str('').i16(0);
      writeStatus(w, currentStatus(ws));
    });
  }
  function name(ws, b) {
    const s = stats(ws.role), act = b[0];
    if ((act === 1 || act === 2) && b.length >= 3 && b.length === 3 + b.readUInt16BE(1)) {
      const text = b.subarray(3).toString().trim(), who = roles().find(x => x.name === text);
      if (!who || who.id === ws.role.id) { notice(ws, 'Không tìm thấy nhân vật này.'); return; }
      const type = act === 2 ? 1 : 0, old = s.names.find(n => n.id === who.id);
      if (old) old.type = type;
      else if (s.names.length >= SAT_TRAN.maxNames) { notice(ws, `Danh sách tối đa ${SAT_TRAN.maxNames} người.`); return; }
      else s.names.push({ id: who.id, type });
    } else if (act === 3 && b.length === 5) {
      const id = b.readInt32BE(1);
      s.names = s.names.filter(n => n.id !== id);
    } else return;
    save();
    info(ws);
  }
  // pvp.cjs: `killer` beat `victim` (both sockets; duels are not reported).
  function killed(killer, victim) {
    if (!killer?.role || !victim?.role) return;
    const k = stats(killer.role), v = stats(victim.role);
    k.kills++; k.streak++; k.weekKills++; k.best = Math.max(k.best, k.streak);
    v.deaths++; v.streak = 0;
    save();
    if (k.streak >= 2) send(killer, S_STREAK, w => w.u8(1).str(victim.role.name || '').i16(Math.min(k.streak, 32767)).i16(Math.min(k.best, 32767)).i32(k.weekKills));
  }
  function handle(ws, id, b) {
    if (!ws.role) return false;
    if (id === C_OPEN) { info(ws); return true; }
    if (id === C_NAME) { name(ws, b); return true; }
    return false;
  }
  return { handle, killed, info, stats };
};
module.exports.SIZES = { [C_OPEN]: 0 };
