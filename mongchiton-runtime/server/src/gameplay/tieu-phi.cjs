// Tiêu phí / "Tích Tiêu" (TPoint spending rewards), docs/FEATURE-BACKLOG.md C8b. main.js plugin "tieuphi",
// view class `Lk`, reader `Mq` (build 7c1bebf98598):
//   C 2645 Open (empty)  -> S 2646 Tabs
//   S 2646 Tabs  u8 n x tab: i32 id, str name, str span, i32 seconds left, i32 spent, u8 daily, mocs,
//                then for a daily tab: i32 today, u16 n x (i32 day, i32 spent, mocs)
//                mocs = u16 n x (i32 order, i32 need, u8 status 0 not reached / 1 claimable / 2 claimed,
//                                u16 k x (i32 item, i32 count, u8 bind))
//   S 2647 Button u8 shown, u8 dot     (the event-bar "Tích tiêu" button)
//   C 1242 Claim  i32 tab id, i32 0, i32 order (shared with Nhận quà, gift.cjs; claimed here when the id is a tab)
// Recorded (resolved-data/tieu-phi/capture.jsonl, the original on 2026-12-06 02:44, nothing spent): S2647 1,0 at
// login; S2646 with two tabs, "Băng Hồ Tiêu Ngày" (daily, 14 days, today = day 2, left = seconds to 23:59:59)
// and "Băng Hồ Tiêu Tích Luỹ" (whole event, left = seconds to the end). The tables are in
// ../../data/tieu-phi.json. A past day's reached mocs can still be claimed ("nhận bù tới hết sự kiện").
// LOCAL: the event repeats every 14 days from the recorded start; spending is any drop of the role's
// TPoint (wallet.gold) while online; status 2 for claimed; reward items this server lacks are skipped.
const cfg = require('../../data/tieu-phi.json');

const C_OPEN = 2645, C_CLAIM = 1242, S_TABS = 2646, S_BUTTON = 2647, S_NOTICE = 112;
const DAY = 86400000;
const pad = n => String(n).padStart(2, '0');
const stamp = (t, hm) => { const d = new Date(t); return `${hm} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
const midnight = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

function cycleOf(t, start = new Date(cfg.start).getTime(), days = cfg.days) {
  const n = Math.floor((t - start) / (days * DAY));
  const from = start + n * days * DAY;
  return { n, from, to: from + days * DAY, day: Math.round((midnight(t) - midnight(from)) / DAY) + 1, days };
}

module.exports = function createTieuPhi({ send, save, grant, has = () => true, onChange = () => {}, now = Date.now }) {
  const tabs = new Map(cfg.tabs.map(t => [t.id, t]));
  function state(r) {
    const c = cycleOf(now());
    if (!r.tieuPhi || r.tieuPhi.cycle !== c.n) r.tieuPhi = { cycle: c.n, total: 0, byDay: {}, claimed: {} };
    return r.tieuPhi;
  }
  const status = (s, key, spent, need, open) => (s.claimed[key] ? 2 : open && spent >= need ? 1 : 0);
  function writeMocs(w, s, tab, day, list, spent, open) {
    w.u16(list.length);
    for (const m of list) {
      w.i32(m.order).i32(m.need).u8(status(s, `${tab.id}:${m.order}`, spent, m.need, open)).u16(m.items.length);
      for (const [id, count, bind] of m.items) w.i32(id).i32(count).u8(bind);
    }
  }
  function claimable(r) {
    const s = state(r), c = cycleOf(now());
    for (const tab of cfg.tabs) {
      const lists = tab.daily ? tab.daily.map((l, i) => [l, s.byDay[i + 1] || 0, i + 1 <= c.day]) : [[tab.mocs, s.total, true]];
      for (const [list, spent, open] of lists) if (list.some(m => status(s, `${tab.id}:${m.order}`, spent, m.need, open) === 1)) return true;
    }
    return false;
  }
  const button = ws => send(ws, S_BUTTON, w => w.u8(1).u8(claimable(ws.role) ? 1 : 0));
  function list(ws) {
    const r = ws.role, s = state(r), t = now(), c = cycleOf(t);
    send(ws, S_TABS, w => {
      w.u8(cfg.tabs.length);
      for (const tab of cfg.tabs) {
        const dayEnd = midnight(t) + DAY - 1000, end = tab.daily ? dayEnd : c.to - 1000;
        const span = `${stamp(c.from, '10:00')} - ${tab.daily ? stamp(c.to - DAY, '23:59') : stamp(c.to, '10:00')}`;
        const today = Math.min(c.day, c.days), spent = tab.daily ? (s.byDay[today] || 0) : s.total;
        w.i32(tab.id).str(tab.name).str(span).i32(Math.max(0, Math.ceil((end - t) / 1000))).i32(spent).u8(tab.daily ? 1 : 0);
        writeMocs(w, s, tab, today, tab.daily ? tab.daily[today - 1] : tab.mocs, spent, true);
        if (tab.daily) {
          w.i32(today).u16(tab.daily.length);
          tab.daily.forEach((l, i) => { w.i32(i + 1).i32(s.byDay[i + 1] || 0); writeMocs(w, s, tab, i + 1, l, s.byDay[i + 1] || 0, i + 1 <= today); });
        }
      }
    });
  }
  const notice = (ws, text) => send(ws, S_NOTICE, w => w.u8(1).str(text));
  function claim(ws, tabId, order) {
    const r = ws.role, s = state(r), tab = tabs.get(tabId), c = cycleOf(now());
    let moc = null, spent = 0, open = true;
    if (tab.daily) {
      const day = Math.floor(order / 100);
      moc = tab.daily[day - 1]?.find(m => m.order === order);
      spent = s.byDay[day] || 0; open = day <= c.day;
    } else { moc = tab.mocs.find(m => m.order === order); spent = s.total; }
    const key = `${tabId}:${order}`;
    if (!moc) return notice(ws, 'Mốc thưởng không tồn tại.');
    if (s.claimed[key]) return notice(ws, 'Đã nhận mốc này rồi.');
    if (!open || spent < moc.need) return notice(ws, `Cần tiêu ${moc.need} TPoint mới nhận được.`);
    const staged = JSON.parse(JSON.stringify(r));
    let skipped = 0;
    for (const [id, count] of moc.items) {
      if (!has(id)) { skipped++; continue; }
      if (!grant(staged, id, count)) return notice(ws, 'Túi đồ đã đầy, hãy dọn bớt rồi nhận lại.');
    }
    if (staged.inventory) r.inventory = staged.inventory;
    s.claimed[key] = now();
    save(); onChange(ws);
    notice(ws, skipped ? `Đã nhận thưởng (${skipped} vật phẩm chưa có trên máy chủ này).` : 'Đã nhận thưởng tích tiêu.');
    list(ws); button(ws);
  }
  // TPoint spent while online: any drop of wallet.gold since the last look.
  function tick(ws) {
    const r = ws.role;
    if (!ws.ready || !r?.wallet) return;
    const gold = r.wallet.gold || 0;
    if (ws.tieuPhiGold === undefined) { ws.tieuPhiGold = gold; return; }
    if (gold < ws.tieuPhiGold) {
      const spent = ws.tieuPhiGold - gold, s = state(r), day = Math.min(cycleOf(now()).day, cfg.days);
      s.total += spent; s.byDay[day] = (s.byDay[day] || 0) + spent;
      save(); button(ws);
    }
    ws.tieuPhiGold = gold;
  }
  function handle(ws, id, b) {
    if (id === C_OPEN) { if (ws.role) list(ws); return true; }
    if (id === C_CLAIM && b.length === 12 && tabs.has(b.readInt32BE(0))) {
      if (ws.role) claim(ws, b.readInt32BE(0), b.readInt32BE(8));
      return true;
    }
    return false;
  }
  return { handle, tick, list, login: ws => { ws.tieuPhiGold = ws.role.wallet?.gold || 0; button(ws); } };
};
module.exports.cycleOf = cycleOf;
module.exports.SIZES = { [C_OPEN]: 0 };
