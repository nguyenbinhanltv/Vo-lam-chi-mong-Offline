// Bộ trang bị (the character window's star icon, "[Danh sách trang bị tổ hợp tự động kích hoạt]"),
// docs/FEATURE-BACKLOG.md C3.
//   S 1214 sets = u8 n, n x u8 counts   (reader `O` in chunk-EPVNXJQC, build 7c1bebf98598; it feeds
//   `ala.star.set(counts)`, class C in chunk-E7IVD3HZ). No client request: the original sends it at login.
// The client lists five sets, in this order, each active at 12 worn pieces (params [12,5,5], [12,10,5]):
//   0 same equipment level      dodge +5%, max thể lực (pp) +5%
//   1 purple gear               crit +5%, sinh lực (hp) +5%
//   2 full-star gear            attack +5%, defence +5%
//   3 full gems (5 gems lv>=5)  max nội lực (mp) +5%
//   4 full innate (100%)        every attribute +5%, sinh lực +10%
// The star icon shows how many sets are active. Recorded (resolved-data/equip-sets/capture.jsonl): a role
// wearing six level-1 white pieces gets n=6, counts [6,0,0,0,0,0] (the sixth count is not shown by this
// build; the live build appends more bytes this reader never takes).
// Build c4e0fb041d42 (live) appends the sets' parameters: u8 n sets, each u8 m x i32 (value x 100), read by
// `P` in chunk-JJMMCCKY (`left <= 0` -> null, so the mirror build never sees it). The recording gives six
// sets: [12,5,5] x3, [12,5,5,5], [12,10,5], [12,120,5,5,5,5,2]. LIVE_PARAMS repeats it byte for byte; the
// server writes it only for the live build (src/build.cjs).
// LOCAL: the counting rules — "same level" is the most common limitGrade among worn gear; purple is
// quality >= 4 (drops.cjs label colours); full star is the strengthen cap; full gems is every socket
// filled (the local gem catalog has no gem levels); full innate is the innate cap. The sixth count is 0.
const up = require('./equip-upgrade.cjs');
const { itemDefinitions } = require('./inventory.cjs');
const { isLive } = require('../build.cjs');

const S_SETS = 1214, NEED = 12, COUNTS = 6, PURPLE = 4;
// Recorded per-set parameters of the live build (resolved-data/equip-sets/capture.jsonl), not local.
const LIVE_PARAMS = [[12, 5, 5], [12, 5, 5], [12, 5, 5], [12, 5, 5, 5], [12, 10, 5], [12, 120, 5, 5, 5, 5, 2]];
const defs = new Map(itemDefinitions.map(d => [d.id, d]));

function worn(r) {
  return (r?.inventory?.slots || []).filter(it => it.slot < 100 && defs.get(it.id)?.kind === 2);
}
function counts(r, qualityOf = () => 0) {
  const gear = worn(r), out = Array(COUNTS).fill(0), byLevel = new Map();
  for (const it of gear) {
    const lv = defs.get(it.id).limitGrade || 0;
    byLevel.set(lv, (byLevel.get(lv) || 0) + 1);
    if ((qualityOf(it) || 0) >= PURPLE) out[1]++;
    if (up.starLevel(it) >= up.cfg.strengthen.maxLevel) out[2]++;
    if ((it.gems || []).length >= up.cfg.gems.maxSockets) out[3]++;
    if ((it.innate || 0) >= up.cfg.innate.maxLevel) out[4]++;
  }
  out[0] = Math.max(0, ...byLevel.values());
  return out;
}
const active = c => c.slice(0, 5).map(n => n >= NEED);
// Scales a stats object by the active sets' percentages.
function scale(c, s) {
  const [level, purple, star, gems, innate] = active(c);
  const pct = { hp: 0, mp: 0, pp: 0, atk: 0, def: 0, crit: 0, dodge: 0 };
  if (level) { pct.dodge += 5; pct.pp += 5; }
  if (purple) { pct.crit += 5; pct.hp += 5; }
  if (star) { pct.atk += 5; pct.def += 5; }
  if (gems) pct.mp += 5;
  if (innate) { for (const k in pct) pct[k] += 5; pct.hp += 10; }
  for (const k in pct) if (pct[k] && typeof s[k] === 'number') s[k] = Math.floor(s[k] * (100 + pct[k]) / 100);
  return s;
}

module.exports = function createEquipSets({ send, qualityOf = () => 0, build }) {
  const live = isLive(build);
  const of = r => counts(r, qualityOf);
  function write(ws, c) {
    ws.equipSetsShown = c.join(',');
    send(ws, S_SETS, w => { w.u8(c.length); for (const n of c) w.u8(Math.min(255, n));
      if (live) { w.u8(LIVE_PARAMS.length); for (const p of LIVE_PARAMS) { w.u8(p.length); for (const v of p) w.i32(v * 100); } }
    });
  }
  return {
    counts: of,
    scale: (r, s) => scale(of(r), s),
    login: ws => write(ws, of(ws.role)),
    // After a stats refresh: only when a count moved.
    refresh(ws) { if (!ws.role) return; const c = of(ws.role); if (c.join(',') !== ws.equipSetsShown) write(ws, c); },
  };
};
module.exports.counts = counts;
module.exports.scale = scale;
module.exports.NEED = NEED;
module.exports.S_SETS = S_SETS;
module.exports.LIVE_PARAMS = LIVE_PARAMS;
