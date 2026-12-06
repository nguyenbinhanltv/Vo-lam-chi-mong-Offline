// Luyện thể (Lianti, the character window's "Rèn luyện" tab) — system 5 of the
// "Mạch / Rèn luyện / Cảnh Giới / Đan điền" group, docs/FEATURE-BACKLOG.md C2.
//   C 740 open (u8 system 5, u32 version)   C 745 action (u8 act, i32 value): 1 Feed, 2 Upgrade, 3 UpgradeMagic
//   S 750 config (system 5)   S 757 state   S 758 result (u8 system, u8 act, u8 status, i32 a, i32 b)
// Readers (build 7c1bebf98598, chunk-R36NKMCD): config `D`, state `B` = u8 realm, i32 used, i32 lucky,
// 10 x i32 values. The config is the original's, recorded (../../data/lianti.json). What the panel shows
// (main.js class `Df`): a realm's bars are its values[] caps; the upgrade button opens once `used` reaches
// the realm's foodCount; the drawer spends itemCount x itemId (Bồ Đề Đơn) at prob/10000 with a blessing
// bar to luckyGoal (900), or, from realm magicMinRealm (4), one Bồ Đề Đơn thần kỳ. The food is used from
// the bag ("nhấn chuột trái 2 lần để sử dụng"); each item's text says which monster drops it.
// Recorded state of a new role: realm 1, nothing used (the live S757 has 17 more bytes, all 0).
// LOCAL: each food moves the bars evenly from the previous realm's caps to this realm's (so foodCount
// foods fill them); a failed upgrade adds luckyMin blessing and 900 always succeeds; values carry over
// a realm; the realm's food drops at 30% from its monster in its map; the resist values (7-9) are shown
// but not applied to combat.
// Build c4e0fb041d42 (live) reads one more optional block after the items (chunk-AMRV4QW2 `w`): u8 1, five
// "tune" i32s, then extra item rows. It feeds the hidden "Vô Tự Thiên Thư" part of the tab, which only
// opens once S757 also carries its state; the config alone shows nothing new. Recorded, cfg.live.
const cfg = require('../../data/lianti.json');
const { isLive } = require('../build.cjs');
const TUNE_KEYS = ['tangToiThieu', 'anThuong', 'anHa', 'anCan', 'anDiem'];

const SYSTEM = 5;
const C_OPEN = 740, C_ACT = 745, S_CONFIG = 750, S_STATE = 757, S_RESULT = 758, S_NOTICE = 112;
const ACT = { Feed: 1, Upgrade: 2, UpgradeMagic: 3 };
const STATUS = { Fail: 0, OK: 1, Refused: 2 };
const DROP_CHANCE = 0.3; // LOCAL
const foods = new Map(cfg.levels.map(l => [l.foodId, l]));

function init(r) {
  const l = (r.lianti ||= { realm: 1, used: 0, lucky: 0, values: Array(10).fill(0) });
  l.realm = Math.max(1, Math.min(cfg.top, l.realm | 0));
  if (!Array.isArray(l.values) || l.values.length !== 10) l.values = Array(10).fill(0);
  return l;
}
const row = realm => cfg.levels[realm - 1];
// The bars after `used` foods of this realm: from the previous realm's caps to this realm's.
function valuesAt(realm, used) {
  const cap = row(realm), prev = realm > 1 ? row(realm - 1).values : Array(10).fill(0);
  const f = cap.foodCount ? Math.min(1, used / cap.foodCount) : 1;
  return cap.values.map((v, k) => Math.floor(prev[k] + (v - prev[k]) * f));
}
// [atk, def, crit, dodge, hp, mp, pp], the shape stats() folds in for meridian/jingjie/dantian.
function add(r) {
  const v = init(r).values;
  return [v[3], v[4], v[5], v[6], v[0], v[1], v[2]];
}

module.exports = function createLianti({ send, save, onChange = () => {}, grant = () => false, random = Math.random, build }) {
  const live = isLive(build) && cfg.live;
  function config(ws) {
    send(ws, S_CONFIG, w => {
      w.u8(SYSTEM).u32(cfg.version).u8(cfg.top);
      for (const l of cfg.levels) {
        w.u8(l.id).str(l.name).str(l.desc).str(l.descTupo);
        for (const v of l.values) w.i32(v);
        w.i32(l.itemId).i32(l.itemCount).i32(l.luckyMin).i32(l.foodId).str(l.foodName).i32(l.foodCount)
          .str(l.foodMap).str(l.foodMonster).str(l.location).i32(l.prob);
      }
      w.i32(cfg.luckyGoal).i32(cfg.itemMagic).u8(cfg.magicMinRealm).i32(cfg.itemAdvanced).u8(cfg.items.length);
      for (const it of cfg.items) w.i32(it.id).str(it.name).i32(it.icon);
      if (live) {
        w.u8(1);
        for (const k of TUNE_KEYS) w.i32(live.tune[k]);
        w.u8(live.items.length);
        for (const it of live.items) w.i32(it.id).str(it.name).i32(it.icon);
      }
    });
  }
  function state(ws) {
    const l = init(ws.role);
    send(ws, S_STATE, w => { w.u8(l.realm).i32(l.used).i32(l.lucky); for (const v of l.values) w.i32(v); });
  }
  const result = (ws, act, status, a = 0, b = 0) => send(ws, S_RESULT, w => w.u8(SYSTEM).u8(act).u8(status).i32(a).i32(b));
  const notice = (ws, text) => send(ws, S_NOTICE, w => w.u8(1).str(text));
  function refuse(ws, act, text) { notice(ws, text); result(ws, act, STATUS.Refused); state(ws); return true; }
  const count = (r, id) => (r.inventory?.slots || []).filter(it => it.slot >= 100 && it.id === id).reduce((n, it) => n + it.count, 0);
  function take(r, id, n) {
    let left = n;
    for (const it of r.inventory.slots) if (left > 0 && it.slot >= 100 && it.id === id) { const k = Math.min(left, it.count); it.count -= k; left -= k; }
    r.inventory.slots = r.inventory.slots.filter(it => it.count > 0);
  }
  function changed(ws) { save(); state(ws); onChange(ws); }

  // One food of the current realm. Returns an error text, or null when eaten.
  function feed(ws, itemId) {
    const r = ws.role, l = init(r), cur = row(l.realm), food = foods.get(itemId);
    if (!food) return 'Vật phẩm này không dùng để luyện thể.';
    if (food.id !== cur.id) return `Cảnh giới hiện tại cần dùng [${cur.foodName}].`;
    if (l.used >= cur.foodCount) return 'Đã luyện đầy cảnh giới này, hãy nâng cảnh giới.';
    if (count(r, itemId) < 1) return `Không có [${cur.foodName}].`;
    take(r, itemId, 1);
    l.used++;
    l.values = valuesAt(l.realm, l.used);
    result(ws, ACT.Feed, STATUS.OK, l.realm, l.used);
    changed(ws);
    return null;
  }
  function upgrade(ws, magic) {
    const r = ws.role, l = init(r), cur = row(l.realm), act = magic ? ACT.UpgradeMagic : ACT.Upgrade;
    if (l.realm >= cfg.top) return refuse(ws, act, 'Đã đạt cảnh giới luyện thể cao nhất.');
    if (l.used < cur.foodCount) return refuse(ws, act, `Cần dùng đủ ${cur.foodCount} [${cur.foodName}] mới nâng được cảnh giới.`);
    const item = magic ? cfg.itemMagic : cur.itemId, need = magic ? 1 : cur.itemCount;
    if (magic && l.realm < cfg.magicMinRealm) return refuse(ws, act, 'Bồ Đề Đơn thần kỳ chỉ dùng từ cảnh giới Thoát Thai Hoán Cốt.');
    if (count(r, item) < need) return refuse(ws, act, `Không đủ ${cfg.items.find(it => it.id === item)?.name || 'vật phẩm'}.`);
    take(r, item, need);
    if (magic || l.lucky >= cfg.luckyGoal || random() * 10000 < cur.prob) {
      l.realm++; l.used = 0; l.lucky = 0;
      result(ws, act, STATUS.OK, l.realm, 0);
    } else {
      l.lucky = Math.min(cfg.luckyGoal, l.lucky + cur.luckyMin);
      result(ws, act, STATUS.Fail, l.realm, l.lucky);
    }
    changed(ws);
    return true;
  }
  function handle(ws, id, b) {
    if (id === C_OPEN) {
      if (b.length !== 5 || b[0] !== SYSTEM) return false;
      init(ws.role); config(ws); state(ws);
      return true;
    }
    if (id !== C_ACT) return false;
    if (b.length !== 5) throw Error('lianti action length');
    if (!ws.role) return true;
    const act = b[0], value = b.readInt32BE(1);
    if (act === ACT.Feed) { const error = feed(ws, value); if (error) refuse(ws, act, error); return true; }
    if (act === ACT.Upgrade || act === ACT.UpgradeMagic) return upgrade(ws, act === ACT.UpgradeMagic);
    return refuse(ws, act, 'Thao tác luyện thể không hợp lệ.');
  }
  // Using a food from the bag (inventory C260 chain). True when the item is a Luyện thể food.
  function use(ws, item) {
    if (!foods.has(item.id)) return false;
    const error = feed(ws, item.id);
    if (error) notice(ws, error);
    return true;
  }
  // A kill by the role: the food of the monster's realm row, when it is that row's monster and map.
  function killed(ws, d) {
    const scene = d.entity?.scene ?? d.scene;
    const l = cfg.levels.find(x => x.foodMonster === d.name && Number(x.location.split(',')[0]) === scene);
    if (!l || random() >= DROP_CHANCE) return false;
    return grant(ws, l.foodId, 1);
  }
  return { init, add, handle, use, killed, state, config, login: ws => state(ws) };
};
module.exports.init = init;
module.exports.add = add;
module.exports.valuesAt = valuesAt;
module.exports.packets = { SYSTEM, C_OPEN, C_ACT, S_CONFIG, S_STATE, S_RESULT, ACT, STATUS, sizes: { [C_ACT]: 5 } };
