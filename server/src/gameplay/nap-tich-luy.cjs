// Nạp tích lũy (recharge rewards), docs/FEATURE-BACKLOG.md E9s. main.js plugin "naptichluy", view class `Ak`,
// reader `Cq` / `_q` (build 7c1bebf98598). Tabs: 1 "Nạp ngày" and 4 "Nạp tuần" are daily (a day list),
// 2 "Dài hạn" and 3 "Nạp Liên Tục" are flat (3 adds i32 threshold, u16 got per moc).
//   C 2642 Ask (empty; the event-bar button)  -> S 2643 once per part 1..4, then S 2644
//   S 2643 Part   u8 part, u8 has; when has: i32 line, str name, str span, u8 state, i32 seconds to the end,
//                 i32 seconds to midnight, i32 paid, then for a daily part u16 n days, u16 today,
//                 n x (u16 day, u8 0 past / 1 today / 2 later, mocs), else mocs; then str description
//                 mocs = u16 n x (i32 order, i32 need, u8 status, u16 k x (i32 item, i32 count, u8 bind)); status 0
//                 not reached, 3 on a day still to come (recorded)
//   S 2644 Button u8 shown, u8 dot
//   C 1242 Claim  i32 line, i32 0, i32 order (shared with Nhận quà, gift.cjs, and Tích tiêu, tieu-phi.cjs)
// Recorded (resolved-data/nap-tich-luy/capture.jsonl, the original, 2026-12-06 02:43, nothing paid): S2644 1,0 at
// login; Ask -> part 1 "Băng Hồ Nạp Ngày" (14 days x 6 mocs, today day 2), part 2 "Băng Hồ Nạp Tích Luỹ"
// (5 mocs), parts 3 and 4 empty, then S2644 1,0. The tables are in ../../data/nap-tich-luy.json; the
// event runs on the same 14-day cycle as Tích tiêu.
// LOCAL: recharge is real money and this server takes none, so paid is always 0, no moc is ever reached and a
// claim gets a notice. The button is hidden by default (the operator's choice for every recharge button);
// `shown` turns it on.
const cfg = require('../../data/nap-tich-luy.json');

const C_ASK = 2642, C_CLAIM = 1242, S_PART = 2643, S_BUTTON = 2644, S_NOTICE = 112;
const PARTS = 4, DAY = 86400000, RUNNING = 1;
const pad = n => String(n).padStart(2, '0');
const stamp = (t, hm) => { const d = new Date(t); return `${hm} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
const midnight = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

function cycleOf(t, start = new Date(cfg.start).getTime(), days = cfg.days) {
  const n = Math.floor((t - start) / (days * DAY));
  const from = start + n * days * DAY;
  return { from, to: from + days * DAY, day: Math.round((midnight(t) - midnight(from)) / DAY) + 1 };
}

module.exports = function createNapTichLuy({ send, shown = false, now = Date.now }) {
  const byPart = new Map(cfg.parts.map(p => [p.part, p]));
  const lines = new Set(cfg.parts.map(p => p.line));
  const button = ws => send(ws, S_BUTTON, w => w.u8(shown ? 1 : 0).u8(0));
  function writeMocs(w, list, status = 0) {
    w.u16(list.length);
    for (const m of list) {
      w.i32(m.order).i32(m.need).u8(status).u16(m.items.length);
      for (const [id, count, bind] of m.items) w.i32(id).i32(count).u8(bind);
    }
  }
  function part(ws, n) {
    const p = byPart.get(n), t = now(), c = cycleOf(t);
    send(ws, S_PART, w => {
      w.u8(n).u8(p ? 1 : 0);
      if (!p) return;
      const end = p.daily ? midnight(c.to - DAY) + DAY - 1000 : c.to - 1000;
      const span = `${stamp(c.from, '10:00')} - ${p.daily ? stamp(end, '23:59') : stamp(end, '09:59')}`;
      w.i32(p.line).str(p.name).str(span).u8(RUNNING).i32(Math.max(0, Math.round((end - t) / 1000)))
        .i32(Math.round((midnight(t) + DAY - t) / 1000)).i32(0);
      if (p.daily) {
        const today = Math.min(c.day, p.daily.length);
        w.u16(p.daily.length).u16(today);
        p.daily.forEach((list, i) => { w.u16(i + 1).u8(i + 1 < today ? 0 : i + 1 === today ? 1 : 2); writeMocs(w, list, i + 1 > today ? 3 : 0); });
      } else writeMocs(w, p.mocs);
      w.str(p.desc || '');
    });
  }
  function handle(ws, id, b) {
    if (id === C_ASK) {
      if (!ws.role) return true;
      for (let n = 1; n <= PARTS; n++) part(ws, n);
      button(ws);
      return true;
    }
    if (id === C_CLAIM && b.length === 12 && lines.has(b.readInt32BE(0))) {
      if (ws.role) send(ws, S_NOTICE, w => w.u8(1).str('Chưa đạt mốc nạp này.'));
      return true;
    }
    return false;
  }
  return { handle, login: ws => { if (ws.role) button(ws); } };
};
// C2642 is empty; C1242 is sized by gift.cjs.
module.exports.SIZES = { [C_ASK]: 0 };
