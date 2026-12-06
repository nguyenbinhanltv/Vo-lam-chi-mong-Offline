// Bàn Quay May Mắn / Viên Bàn (lucky spin wheel) — newer build 29ee050459b0, module m-yuanpan.
//   Panel + store/packets: src/chunk-VHO53SYQ.js (spin enums `w`/`C`; readers Q/$/z; wiring in-chunk).
//   C 0xc6c (3180) Open:  i32 (-1 reserved)
//   C 0xc6e (3182) Spin:  u8 mode (0=quay, 1=lại/re-spin)
//   C 0xc70 (3184) Claim: (empty)
//   S 0xc6d (3181) Info:  i32 (ignored), u8 waiting, i32 o, i32 ma, u8 monCount,
//                         monCount*(i32 itemId, u8 own), i32 tinhId, i32 tinhN, i32 maTId, i32 maTN,
//                         u8 maPer, [optional u8 tinhPer]
//   S 0xc6f (3183) Spin:  u8 ok, u8 kind, i32 o (landed slot), i32 ma
//   S 0xc71 (3185) Claim: u8 ok, i32 ma
//   Generic beast/attribute channel (shared, chunk-VHO53SYQ.js `B`/`F` enums):
//   C 0x12223 (74275) Open2: i32 (-1), u8 kind   -> consumed, dormant no-op (see below)
// ADD-SAFE: 3180-3185 / 74275-74277 are a fresh range the mirrored build 7c1bebf98598 never uses ->
// dormant for it. The prize wheel + costs are LOCAL (server/data/yuanpan.json). 74275-74277 is a SHARED
// multi-kind state/cfg channel for several no-packet sub-views (hoàng đạo / tinh linh beast / ...);
// each kind has a different body, so the server cannot emit one generic empty reply safely — it
// consumes C 0x12223 and stays dormant (sends nothing). See docs/PROTOCOL-YUANPAN.md.
// Build c4e0fb041d42 names the channel (chunk-666EEOHG `B` State 0x12224 / Cfg 0x12225, `F` Open 0x12223; registry
// `G`): exactly three kinds use it, each a character-panel tab of 12 worn pieces with per-piece stats:
//   kind 1 Hoàng Đạo (plugin "hoangdao", feature 2161, pieces from 722229), kind 2 Bàn Quay (plugin "banquay", feature
//   2162, pieces from 308353), kind 3 Vương Gia (plugin "vuonggia", feature 2248, pieces from 723563).
//   S 74276 State i32, u8 kind, then kinds 1 / 2: u8 n x u8 have; kind 3: u8 n x (u8 have, i32 id)
//   S 74277 Cfg   u8 kind, then kind 1: u8 n x (i32 pos, u8 slot, i32 item, 8 x f64 stats, i32 võ công), u8 n x (u8 count,
//                 f64 phòng thủ, i32 võ công), i32 võ công max; kind 2: the same with u8 chiến loại + i32 chiến % in place
//                 of the piece võ công and f64 tấn công in the set rows; kind 3: u8 n x (i32 pos, u8 slot, str name,
//                 u8 n x i32 star items), u8 n x (u8 star, 8 x f64, i32 võ công), u8 n x (i32 item, str name, str text),
//                 i32 võ công max
// None of the three piece sets is in this server's item catalog and the features stay closed, so the tabs never show.
// LOCAL: on the live build an Open for kind 1-3 gets an empty State and an empty Cfg (no pieces), so a tab reached
// anyway draws empty instead of waiting; other kinds stay unanswered.
const rules = require('../../data/yuanpan.json');

const C_OPEN = 0xc6c, C_SPIN = 0xc6e, C_CLAIM = 0xc70;
const S_INFO = 0xc6d, S_SPIN = 0xc6f, S_CLAIM = 0xc71;
const C_OPEN2 = 0x12223, S_STATE2 = 0x12224, S_CFG2 = 0x12225;
const { isLive } = require('../build.cjs');
const WHEEL = Array.isArray(rules.wheel) ? rules.wheel : [];

function init(r) {
  r.yuanpan ||= { waiting: false, o: -1, owned: {} };
  const y = r.yuanpan;
  y.waiting = !!y.waiting;
  if (typeof y.o !== 'number') y.o = -1;
  if (!y.owned || typeof y.owned !== 'object') y.owned = {};
  return y;
}
const bag = (r) => (r.inventory?.slots || []).filter((it) => (it.slot || 0) >= 100);
const count = (r, id) =>
  id ? bag(r).reduce((n, it) => (it.id === id ? n + (it.count || 0) : n), 0) : 0;
function spend(r, id, n) {
  if (count(r, id) < n) return false;
  let left = n;
  for (const it of bag(r)) if (it.id === id && left > 0) { const t = Math.min(left, it.count || 0); it.count -= t; left -= t; }
  if (r.inventory) r.inventory.slots = r.inventory.slots.filter((it) => it.count > 0);
  return true;
}
function rollSlot() {
  const total = WHEEL.reduce((s, w) => s + (w.weight || 0), 0) || 1;
  let n = Math.random() * total;
  for (let i = 0; i < WHEEL.length; i++) { n -= WHEEL[i].weight || 0; if (n < 0) return i; }
  return WHEEL.length - 1;
}

module.exports = function createYuanpan({ send, save = () => {}, grant = () => false, onChange = () => {}, build }) {
  const live = isLive(build);
  // Empty State / Cfg for the three known kinds (layouts above).
  function open2(ws, kind) {
    if (!live || kind < 1 || kind > 3) return;
    send(ws, S_STATE2, w => w.i32(0).u8(kind).u8(0));
    send(ws, S_CFG2, w => { w.u8(kind).u8(0).u8(0); if (kind === 3) w.u8(0); w.i32(0); });
  }
  const notice = (ws, text) => send(ws, 112, (w) => w.u8(1).str(text));
  function info(ws) {
    const r = ws.role, y = init(r);
    const maN = count(r, rules.materials.maThach);
    send(ws, S_INFO, (w) => {
      w.i32(0).u8(y.waiting ? 1 : 0).i32(y.o).i32(maN);
      w.u8(Math.min(255, WHEEL.length));
      for (const slot of WHEEL) w.i32(slot.itemId | 0).u8(y.owned[slot.itemId] ? 1 : 0);
      w.i32(rules.materials.tinhThach | 0).i32(count(r, rules.materials.tinhThach));
      w.i32(rules.materials.maThach | 0).i32(maN);
      w.u8(rules.respinCostMa | 0).u8(rules.spinCostTinh | 0);
    });
  }
  function spin(ws, mode) {
    const r = ws.role, y = init(r);
    if (mode === 1) {
      if (!y.waiting) { info(ws); return; }
      if (!spend(r, rules.materials.maThach, rules.respinCostMa)) { notice(ws, 'Không đủ Bàn Quay Ma Thạch'); send(ws, S_SPIN, (w) => w.u8(0).u8(mode).i32(0).i32(0)); return; }
    } else {
      if (!spend(r, rules.materials.tinhThach, rules.spinCostTinh)) { notice(ws, 'Không đủ Bàn Quay Tinh Thạch'); send(ws, S_SPIN, (w) => w.u8(0).u8(mode).i32(0).i32(0)); return; }
    }
    const o = rollSlot();
    y.waiting = true; y.o = o;
    save();
    send(ws, S_SPIN, (w) => w.u8(1).u8(mode).i32(o).i32(count(r, rules.materials.maThach)));
  }
  function claim(ws) {
    const r = ws.role, y = init(r);
    if (!y.waiting || y.o < 0 || y.o >= WHEEL.length) { send(ws, S_CLAIM, (w) => w.u8(0).i32(0)); return; }
    const prize = WHEEL[y.o];
    const given = grant(r, prize.itemId, 1);
    if (given) y.owned[prize.itemId] = true;
    y.waiting = false; y.o = -1;
    save();
    send(ws, S_CLAIM, (w) => w.u8(given ? 1 : 0).i32(0));
    if (given) { info(ws); onChange(ws); }
  }

  function handle(ws, id, b) {
    if (id === C_OPEN) { if (b.length !== 4) throw Error('yuanpan open length'); if (ws.ready) { init(ws.role); info(ws); } return true; }
    if (id === C_SPIN) { if (b.length !== 1) throw Error('yuanpan spin length'); if (ws.ready) spin(ws, b[0]); return true; }
    if (id === C_CLAIM) { if (b.length !== 0) throw Error('yuanpan claim length'); if (ws.ready) claim(ws); return true; }
    // Generic shared beast/attribute channel: consume and stay dormant (no safe generic reply).
    if (id === C_OPEN2) { if (b.length !== 5) throw Error('yuanpan open2 length'); if (ws.ready) open2(ws, b[4]); return true; }
    return false;
  }
  // Dormant for the mirror: only push if a spin is pending or the role has claimed a prize before.
  function login(ws) { const y = init(ws.role); if (y.waiting || Object.keys(y.owned).length > 0) info(ws); }

  return {
    init, handle, login, info,
    packets: {
      C_OPEN, C_SPIN, C_CLAIM, C_OPEN2, S_INFO, S_SPIN, S_CLAIM,
      sizes: { [C_OPEN]: 4, [C_SPIN]: 1, [C_CLAIM]: 0, [C_OPEN2]: 5 },
    },
  };
};
module.exports.init = init;
module.exports.packets = {
  C_OPEN, C_SPIN, C_CLAIM, C_OPEN2, S_INFO, S_SPIN, S_CLAIM,
  sizes: { [C_OPEN]: 4, [C_SPIN]: 1, [C_CLAIM]: 0, [C_OPEN2]: 5 },
};
module.exports.rules = rules;
