// "Xem lực chiến": the combat power breakdown card (docs/FEATURE-BACKLOG.md C7). main.js module "power",
// reader `Z` in chunk-FWJWP3DG (build 7c1bebf98598):
//   C 1980 PowerInfo  i32 roleId, u8 kind (1 = the card, 0 = the ride variant); the client also asks for its
//                     own id 300 ms after changes and shows the total ("power:self").
//   S 1990 PowerInfo  u8 kind, i32 id, u8 head, str name, u16 level, u8 party, str spouse, f64 total, u16 rank,
//     i32 pact_LvNum, i32 pact_SpouseNum, f64 pact_PointNum, i32 skillActNum,
//     i32 x7 nact_ RouShen, DanTian, JingMai, AnQi, GongJian, DongXiao, CangJingGe,
//     i32 x5 equip_ LvNum, StarNum, ShuXingNum, HuShenFuNum, EquipColorNum, f64 equip_StongNum, i32 ZhanWenNum, i32 YuPei,
//     i32 x7 mount_ LvNum, PinJiNum, WuXingNum, JieDuanNum, SkillNum, MengHuanDuNum, PointNum,
//     i32 x3 nact_ XiangLongShiBaZhang, DuGuJiuJian, YiJinJing,
//     u8 n x (i32 id, i32 value) thần binh, i32 body, u8 n x (u8 kind, i32 avatar) look, u8 n x u8 set counts,
//     then (when bytes remain) u8 n x i32 slots, str guild.
// Build c4e0fb041d42 (live; reader `U`, imported by main.js as `St`) inserts two i32 after
// nact_CangJingGe (nact_XiuWei, nact_WuXingZhiRen) and seven after nact_YiJinJing (nact_XiSuiJing,
// wuxue_ShenZhaoJingNum, nact_TaiXuan, nact_ZiXia, nact_JiuYinZhenJing, nact_JiuYang, wuxue_LiuMaiShenJianNum);
// the first joins the basics sum and the rest the võ học sum. They are written on the live build only
// (src/build.cjs); no local system feeds them yet, so they are 0.
// The card sums the groups itself (player / basics / equipment / mount / võ học / thần binh).
// Recorded (resolved-data/power-info/capture.jsonl, the original answering its own client at login for a
// level-12 role): kind 1, pact_LvNum 120 = level x 10, total 882 = the sum of its parts. The live build
// writes a longer body (its equipment block and tail differ), so only the head of the body is compared.
// Sourced: the layout, level x 10, total = sum of the parts. LOCAL: every other part is the local power
// weights (combat-power.cjs) applied to what that system adds to the stats; the base stats and potential
// points go to pact_PointNum so the parts add up to the same total the Lực chiến ranking uses.
const { WEIGHTS } = require('./combat-power.cjs');
const { isLive } = require('../build.cjs');

const C_INFO = 1980, S_INFO = 1990;
// [atk, def, crit, dodge, hp, mp, pp] -> power, without the level term.
const weigh = a => Math.max(0, Math.floor((a[0] || 0) * WEIGHTS.atk + (a[1] || 0) * WEIGHTS.def + (a[2] || 0) * WEIGHTS.crit
  + (a[3] || 0) * WEIGHTS.dodge + (a[4] || 0) * WEIGHTS.hp + (a[5] || 0) * WEIGHTS.mp + (a[6] || 0) * WEIGHTS.pp));
const named = o => [o.atk, o.def, o.crit, o.dodge, o.hp, o.mp, o.pp ?? o.sp];

const PARTS = ['RouShen', 'DanTian', 'JingMai', 'AnQi', 'GongJian', 'DongXiao', 'CangJingGe',
  'eLv', 'eStar', 'eShuXing', 'eHuShenFu', 'eColor', 'eStone', 'eZhanWen', 'eYuPei',
  'mLv', 'mPinJi', 'mWuXing', 'mJieDuan', 'mSkill', 'mMengHuan', 'mPoint', 'XLSBZ', 'DGJJ', 'YJJ',
  'XiuWei', 'WuXing', 'XSJ', 'SZJ', 'TaiXuan', 'ZiXia', 'JYZJ', 'JiuYang', 'LMSJ'];
const LIVE_BASICS = ['XiuWei', 'WuXing'];
const LIVE_WUXUE = ['XSJ', 'SZJ', 'TaiXuan', 'ZiXia', 'JYZJ', 'JiuYang', 'LMSJ'];

// parts: the per-system contributions gameplay knows, each [atk,def,crit,dodge,hp,mp,pp] or a named object.
function breakdown(r, total, parts = {}) {
  const out = Object.fromEntries(PARTS.map(k => [k, 0]));
  for (const [k, v] of Object.entries(parts)) if (k in out) out[k] = weigh(Array.isArray(v) ? v : named(v));
  out.pLv = (r.level || 1) * WEIGHTS.level;
  out.pSp = 0;
  out.skill = Object.keys(r.known || {}).length;
  const used = out.pLv + out.skill + PARTS.reduce((n, k) => n + out[k], 0);
  out.pPt = Math.max(0, total - used);
  out.total = used + out.pPt;
  return out;
}

module.exports = function createPowerInfo({ send, findRole, total, parts, extra = () => ({}), build }) {
  const live = isLive(build);
  function write(ws, kind, r) {
    const b = breakdown(r, total(r), parts(r)), x = extra(r);
    send(ws, S_INFO, w => {
      w.u8(kind).i32(r.id).u8(r.head || 0).str(r.name || '').u16(r.level || 1).u8(r.party || 0).str(x.spouse || '')
        .f64(b.total).u16(x.rank || 0).i32(b.pLv).i32(b.pSp).f64(b.pPt).i32(b.skill);
      for (const k of ['RouShen', 'DanTian', 'JingMai', 'AnQi', 'GongJian', 'DongXiao', 'CangJingGe']) w.i32(b[k]);
      if (live) for (const k of LIVE_BASICS) w.i32(b[k]);
      for (const k of ['eLv', 'eStar', 'eShuXing', 'eHuShenFu', 'eColor']) w.i32(b[k]);
      w.f64(b.eStone).i32(b.eZhanWen).i32(b.eYuPei);
      for (const k of ['mLv', 'mPinJi', 'mWuXing', 'mJieDuan', 'mSkill', 'mMengHuan', 'mPoint', 'XLSBZ', 'DGJJ', 'YJJ']) w.i32(b[k]);
      if (live) for (const k of LIVE_WUXUE) w.i32(b[k]);
      w.u8(0).i32(0).u8(0); // no thần binh, body and look come from the scene
      const sets = x.sets || [];
      w.u8(sets.length); for (const n of sets) w.u8(Math.min(255, n));
      w.u8(0).str(x.guild || '');
    });
  }
  function handle(ws, id, b) {
    if (id !== C_INFO) return false;
    if (!ws.role) return true;
    const kind = b[4], r = findRole(b.readInt32BE(0));
    if (r) write(ws, kind, r);
    return true;
  }
  return { handle, write };
};
module.exports.breakdown = breakdown;
module.exports.SIZES = { [C_INFO]: 5 };
