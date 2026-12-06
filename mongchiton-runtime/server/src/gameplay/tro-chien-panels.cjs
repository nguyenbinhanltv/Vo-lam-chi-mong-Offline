// The other Trợ Chiến tabs (docs/FEATURE-BACKLOG.md C1c): what the client shows when each tab is opened.
// Readers in chunk-5CCUKVRP (build 7c1bebf98598); every recorded reply (resolved-data/tro-chien/capture.jsonl,
// a free-package role at level 18) decodes with them to the last byte.
//   C50611 PhoBanOpen     -> S50612 PhoBan     reader se
//   C50621 VanTieuOpen    -> S50622 VanTieu    reader ue
//   C50633 TruyKichOpen   -> S50634 TruyKich   reader ce (an-oan.cjs)
//   C50639 SanLungOpen    -> S50640 SanLung    reader le
//   C50649 NhatTrinhOpen  -> S50650 NhatTrinh  reader re
//   C50655 SatTranOpen    -> S50656 SatTran    reader xe (sat-tran.cjs)
//   C50685 NhiemVuOpen    -> S50686 NhiemVu    reader he
//   C50689 AnOanOpen      -> S50690 AnOan      reader de (an-oan.cjs)
// Hành Trang (C50693) is hanh-trang.cjs. Every reply but AnOan ends with the Status (tro-chien.cjs writeStatus).
// Only the views are served: starting these modes is not implemented (most need the Premium package on the
// original, and the client keeps their start buttons locked on the free package).
// Sourced: the lists, names, times, limits and flag words, as recorded. LOCAL: the progress values (enter
// counts, scores, kills, Thu Lộc source states) are 0 / not done. Vận tiêu (S50622: u8 enabled, u8 can use,
// str hint, i16 times left, i32 deposit, i32 cống hiến needed, i32 cống hiến now, i32 picked cart, i32 picked
// scene, i32 picked reward, u8 n x (i32 cart, str name, u8 learnt, i32 hp, i32 speed, u8 m x (i32 scene, str
// map, i16 level), u8 k x (i32 item, str name, i16 count)), Status): a role without a guild gets the recorded
// reply; a guild member gets van-tieu.cjs's carts (LOCAL) and the picks saved in C50625 section 0x03. The recorded Sát Trận top list held other players'
// names and is replaced by an empty one.
const PHO_BAN = [ // id, map, name, level, max a day, open today ('' = every day), days, order
  [1, 20032, 'Liên Trảm', 15, 2, 'Mỗi ngày'], [2, 20038, 'Thiên Quan', 20, 2, 'Mỗi ngày'],
  [3, 20060, 'Doanh Trại', 25, 2, 'Mỗi ngày'], [4, 20175, 'Phu Tử Trận', 30, 2, 'T2, T4, T6'],
  [5, 20176, 'Lưỡng nghi Trận', 35, 2, 'Mỗi ngày'], [6, 20033, 'Mê Cung Trận', 40, 2, 'T3, T5, T7'],
  [7, 20195, 'Vạn Thú Trận', 50, 2, 'Mỗi ngày'], [13, 20231, 'Tàng Kinh Các', 60, 2, 'Mỗi ngày'],
];
const SAN_LUNG = [['13:00', 1], ['06:00', 0], ['08:30', 0], ['T3, T5, CN 20:10', 0], ['14:00', 1]]; // next time, alive (recorded)
const NHAT_TRINH = {
  flags: 0x4000001f,
  steps: [[1, 'Thu Lộc'], [2, 'Phó bản'], [4, 'Vận tiêu'], [8, 'Nhiệm vụ vòng'], [16, 'Train quái']],
  actives: [ // name, max, score, covered by
    ['Báo danh ngày', 1, 5, 'Thu Lộc'], ['Tân Thủ', 1, 5, 'Tự tăng khi trực tuyến'], ['Thiết Cang', 1, 10, 'Tự tăng khi trực tuyến'],
    ['Thủ Hộ', 1, 20, 'Tự tăng khi trực tuyến'], ['Tiểu Thi Thân Thủ', 5, 10, 'Train quái'], ['Hùng Phong', 5, 30, 'Train quái'],
    ['Chuột Vàng', 5, 30, 'Săn lùng'], ['BOSS đột kích', 2, 50, 'Săn lùng'], ['NV hàng ngày', 20, 1, 'Nhiệm vụ vòng'],
    ['Áp tiêu cá nhân', 2, 70, 'Vận tiêu'], ['Liên Trảm', 2, 30, 'Phó bản'], ['Thiên Quan', 2, 30, 'Phó bản'],
    ['Doanh Trại', 2, 30, 'Phó bản'], ['Quân Mông Cổ', 2, 30, 'Săn lùng'], ['Đoạt Cờ Bang Hội', 2, 30, ''], ['Công Thành Chiến', 2, 30, ''],
  ],
  awards: [[721589, 'Bảo Rương Thanh Đồng', 30], [9221, 'Rương Tử Kim', 100], [9222, 'Rương Kim Cương', 500], [9180, 'Kho Báu Vô Tận', 700]],
  maxScore: 100,
  thuLocFlags: 0x4000013f,
  thuLoc: [[1, 'Báo danh'], [2, 'Điểm danh tháng'], [4, 'Quà đăng nhập tuần'], [8, 'Hộp quà online'], [16, 'Quà chưa nhận'], [32, 'Rương năng động']],
};
const NHIEM_VU = { flags: 0x40000018, tasks: [[3002, 'Nhiệm Vụ Ngày', 20, 20], [3001, 'Nhiệm Vụ Tuần', 25, 200]] }; // id, name, level, max loops
const WEEKDAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const openToday = (days, t) => days === 'Mỗi ngày' || days.split(', ').includes(WEEKDAY[new Date(t).getDay()]);

module.exports = function troChienPanels({ send, writeStatus, currentStatus, inGuild = () => false, escort = null, saved = () => null, now = Date.now }) {
  const status = (w, ws) => writeStatus(w, currentStatus(ws));
  const writers = {
    50611: [50612, (w, ws) => {
      w.u8(1).u8(0).u8(0).u8(1).u16(PHO_BAN.length); // following, flowers, auto-accept team: recorded defaults
      PHO_BAN.forEach(([id, map, name, level, max, days], order) =>
        w.i32(id).i32(map).str(name).i16(level).i16(0).i16(max).u8(openToday(days, now()) ? 1 : 0).str(days).u8(0));
      status(w, ws);
      w.u8(0).u8(1).str('Sơ').u16(0);
    }],
    50621: [50622, (w, ws) => {
      const v = escort ? escort.info(ws) : { guild: inGuild(ws.role), canUse: false, timesLeft: 2, copperCost: 18000, gong: 0, carts: [] };
      const hex = saved(ws.role), pick = hex && hex.length === 24 ? Buffer.from(hex, 'hex') : null;
      const [cart, scene, item] = pick ? [pick.readInt32BE(0), pick.readInt32BE(4), pick.readInt32BE(8)] : [0, 0, 0];
      const hint = !v.guild ? 'Cần gia nhập bang hội' : v.canUse ? '' : 'Cần cấp 30'; // the first: recorded
      const cost = v.carts.find(c => c.id === cart)?.deposit || v.copperCost;
      w.u8(1).u8(v.canUse ? 1 : 0).str(hint).i16(v.timesLeft).i32(cost).i32(0).i32(v.gong).i32(cart).i32(scene).i32(item).u8(v.carts.length);
      for (const c of v.carts) {
        w.i32(c.id).str(c.name).u8(c.learn ? 1 : 0).i32(c.hp).i32(c.speed).u8(c.dests.length);
        for (const d of c.dests) w.i32(d.scene).str(d.name).i16(d.level);
        w.u8(c.rewards.length);
        for (const x of c.rewards) w.i32(x.id).str(x.name).i16(x.count);
      }
      status(w, ws);
    }],
    50639: [50640, (w, ws) => {
      w.u8(1).i32(15);
      for (const [next] of SAN_LUNG) w.str(next).i16(0);
      status(w, ws);
    }],
    50649: [50650, (w, ws) => {
      const n = NHAT_TRINH;
      w.u8(1).i32(n.flags).u8(n.steps.length);
      for (const [flag, name] of n.steps) w.i32(flag).str(name).u8(0).str('');
      w.i32(0).i32(n.maxScore).u8(n.actives.length);
      for (const [name, max, score, by] of n.actives) w.str(name).i32(0).i32(max).i32(score).str(by);
      w.u8(n.awards.length);
      for (const [item, name, score] of n.awards) w.i32(item).str(name).i32(score).u8(0);
      w.i32(n.thuLocFlags).u8(n.thuLoc.length);
      for (const [flag, name] of n.thuLoc) w.i32(flag).str(name).u8(0).str('');
      status(w, ws);
    }],
    50685: [50686, (w, ws) => {
      w.u8(1).i32(NHIEM_VU.flags).u8(NHIEM_VU.tasks.length);
      for (const [id, name, level, max] of NHIEM_VU.tasks)
        w.i32(id).str(name).i16(level).u8((ws.role.level || 1) >= level ? 1 : 0).i16(0).i16(max).u8(0).str('').i32(0).i32(0);
      w.i16(0);
      status(w, ws);
    }],
  };
  function handle(ws, id) {
    const entry = writers[id];
    if (!entry || !ws.role) return false;
    send(ws, entry[0], w => entry[1](w, ws));
    return true;
  }
  return { handle };
};
module.exports.SIZES = { 50611: 0, 50621: 0, 50639: 0, 50649: 0, 50685: 0 }; // 50633, 50689: an-oan.cjs; 50655: sat-tran.cjs
module.exports.openToday = openToday;
module.exports.PHO_BAN = PHO_BAN;
