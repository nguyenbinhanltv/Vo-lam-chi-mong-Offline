// Nhận quà ("Thời hạn túi quà" event panel, opened from the event-bar button "Nhận quà").
// Protocol decoded from the shipped client, build 7c1bebf98598 (docs/PROTOCOL-NHAN-QUA.md):
//   chunk-HGOYDMSI  enums `qt` (C→S) / `$t` (S→C), body readers zt (List), Qt (Info), ee (Dots),
//                   the panel class (open/setList/setInfo/setClaimable/entry).
//   main.js         the `gift` plugin: list(tab)/info(id)/claim(id, view, order) senders and the
//                   socket readers; the `eventbar` plugin shows the button when S 1190 opens a
//                   feature id <= 100 (`qd.XIANSHI_MAX`) and dots it from S 1265.
//
// C 1240 List   i32 tab (the panel always asks for 1)
// C 1241 Info   i32 eventId
// C 1242 Claim  i32 eventId, i32 view (3 for a plain award row), i32 order (the row's `order`)
// C 1243 Quote / 1244 Buy / 1245 SkillPill / 1246 NpcClaim — shop, skill-pill and NPC rows; no event
//               here uses them, so they get a notice.
// S 1260 List   i32 tab, str desc, u16 n × {i32 id, str name, u8 isNew}, u16 0 (npc-event map)
// S 1261 Info   i32 id, u16 n × {i32 eventId, u8 view=3, str text, u8 m × award, i32 order, str btn},
//               u8 0 (no countdown span); the optional trailing tables are omitted.
//               award = i32 id, i32 count, str name, i32 icon, u8 bind
// S 1265 Dots   u16 n × i32 eventId with something to claim, u8 fresh
//
// Events, tiers and rewards are LOCAL rules in server/data/gift-events.json. Claims persist on
// `role.gift.claimed` ("<event>:<level>" -> time) and are once per character.
const fs = require('fs'), path = require('path');
const C = { List: 1240, Info: 1241, Claim: 1242, Quote: 1243, Buy: 1244, SkillPill: 1245, NpcClaim: 1246 };
const S = { List: 1260, Info: 1261, Dots: 1265 };
const VIEW_AWARDS = 3;
const SIZES = { 1240: 4, 1241: 4, 1242: 12, 1243: 8, 1244: 12, 1245: 4, 1246: 8 };
const configFile = path.join(__dirname, '../../data/gift-events.json');

module.exports = function gift({ send, save, grant, onChange = () => {}, now = Date.now,
  itemDefs = require('./inventory.cjs').itemDefinitions, config = JSON.parse(fs.readFileSync(configFile)) }) {
  const defs = new Map(itemDefs.map(d => [d.id, d]));
  const events = (config.events || []).map(e => ({ ...e, tiers: [...e.tiers].sort((a, b) => a.level - b.level) }));
  const byId = new Map(events.map(e => [e.id, e]));
  const notice = (ws, text) => send(ws, 112, w => w.u8(1).str(text));

  const init = r => (r.gift ||= { claimed: {} });
  const key = (e, t) => `${e.id}:${t.level}`;
  const claimed = (r, e, t) => !!init(r).claimed[key(e, t)];
  const ready = (r, e, t) => (r.level || 1) >= t.level && !claimed(r, e, t);
  const claimable = r => events.filter(e => e.tiers.some(t => ready(r, e, t))).map(e => e.id);

  function list(ws, tab = 1) {
    send(ws, S.List, w => {
      w.i32(tab).str(config.desc || 'Quà tặng cho đại hiệp.').u16(events.length);
      for (const e of events) w.i32(e.id).str(e.name).u8(0);
      w.u16(0);
    });
  }
  function info(ws, id) {
    const r = ws.role, e = byId.get(id);
    send(ws, S.Info, w => {
      w.i32(id).u16(e ? e.tiers.length + 1 : 0);
      if (e) {
        // A text-only header row (view 51 has no body) carrying the event description.
        w.i32(e.id).u8(51).str(e.desc || '');
        for (const t of e.tiers) {
          const done = claimed(r, e, t), reach = (r.level || 1) >= t.level;
          w.i32(e.id).u8(VIEW_AWARDS).str(`Đạt cấp ${t.level} nhận thưởng:`);
          w.u8(t.rewards.length);
          for (const rw of t.rewards) {
            const d = defs.get(rw.id);
            w.i32(rw.id).i32(rw.count).str(d?.name || String(rw.id)).i32(d?.icon || 0).u8(1);
          }
          w.i32(t.level).str(done ? 'Đã nhận' : reach ? 'Nhận' : 'Chưa đạt');
        }
      }
      w.u8(0);
    });
  }
  function dots(ws) {
    const ids = claimable(ws.role);
    send(ws, S.Dots, w => { w.u16(ids.length); for (const id of ids) w.i32(id); w.u8(0); });
  }
  function claim(ws, id, view, order) {
    const r = ws.role, e = byId.get(id), t = e?.tiers.find(x => x.level === order);
    if (!e || !t || view !== VIEW_AWARDS) return notice(ws, 'Phần quà không tồn tại.');
    if (claimed(r, e, t)) return notice(ws, 'Đại hiệp đã nhận phần quà này rồi.');
    if ((r.level || 1) < t.level) return notice(ws, `Cần đạt cấp ${t.level} mới nhận được phần quà này.`);
    const staged = JSON.parse(JSON.stringify(r));
    for (const rw of t.rewards) if (!grant(staged, rw.id, rw.count)) return notice(ws, 'Túi đồ đã đầy, hãy dọn bớt rồi nhận lại.');
    if (staged.inventory) r.inventory = staged.inventory;
    init(r).claimed[key(e, t)] = now();
    save();
    onChange(ws);
    notice(ws, `Đã nhận quà mốc cấp ${t.level}.`);
    info(ws, id);
    dots(ws);
  }

  function handle(ws, id, b) {
    if (!(id in SIZES)) return false;
    if (b.length !== SIZES[id]) return true;
    switch (id) {
      case C.List: list(ws, b.readInt32BE(0) || 1); break;
      case C.Info: info(ws, b.readInt32BE(0)); break;
      case C.Claim: claim(ws, b.readInt32BE(0), b.readInt32BE(4), b.readInt32BE(8)); break;
      default: notice(ws, 'Hệ thống chưa hỗ trợ tính năng này!');
    }
    return true;
  }
  return {
    handle,
    login(ws) { ws.giftLevel = ws.role.level || 1; dots(ws); },
    // Levels rise from many places; refresh the event-bar dot when one crosses.
    tick(ws) {
      if (!ws.ready || !ws.role) return;
      const level = ws.role.level || 1;
      if (ws.giftLevel !== level) { ws.giftLevel = level; dots(ws); }
    },
    claimable, events, C, S,
  };
};
module.exports.SIZES = SIZES;
module.exports.C = C;
module.exports.S = S;
