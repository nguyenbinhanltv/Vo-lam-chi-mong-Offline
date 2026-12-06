// "Nguồn tiềm năng" (potential sources) of the character panel, build c4e0fb041d42 only. The id is 'Potential'
// 0x4c0 in chunk-JJMMCCKY; the mirrored build 7c1bebf98598 has no such packet, so this stays dormant there.
//   S1216 Potential  u8 present (0 = no panel), then reader d(k, true):
//     u8 n x {i32 points, i32 cap}         sources, by index VP 0 (Vật phẩm), DG 1, JY 2, CA 3, BQ 4,
//                                          DC 5 (Đồ cổ), CAP 6 (Lên cấp), RL 7, DD 8
//     u8 n x {i32 id, used, limit, points, min, max, inBag, canUse, lost}   potential items
//     i32 old
//     (optional, the reader stops when the body ends) u8 n x {u8 on, i32 up, down, need} hidden kungfu
//     (dg, jy, ca, bq, rl, dd), i32 sets, i32 setsMax, then u8 1 + vpMon {i32 chua, u8 chuaDao,
//     u8 n x {i32 id, used, points, per}}
// main.js stores it as the panel's `pot` and draws a bar per source; the item rows' "Dùng" uses the normal bag
// path and "Đến" only opens other panels, so there is no request packet. The other-player view is S1513 (look).
// Never recorded on the original (no capture yet). What this server fills is what it tracks itself:
//   CAP: 10 at level 1 + 5 per level (actions.cjs pointsAllowance), cap = the same at MAX_LEVEL.
//   DC:  role.shoujiPoints (antique sets, shouji.cjs), cap = the sum of every set's reward.
// Every other source is 0 with cap 0, no item rows, old 0, and the optional tail is left out. The caps and the
// moments it is sent (login and with every attribute refresh, S1210) are LOCAL.
// S1513 Potential (look plugin, chunk-XP72R2DQ; enum d.Potential 0x5e9 in chunk-XCLXKWX6) is the same body for another
// player: u32 role id, then the same reader with its "other" flag (no leading present byte; an item row is 4 i32
// and its min / max ride in the optional tail). Sent right after S1510 when a player is looked at.
const { isLive } = require('../build.cjs');
const { MAX_LEVEL } = require('./progression.cjs');

const S_POTENTIAL = 1216, S_LOOK = 1513;
const SOURCES = 9, DC = 5, CAP = 6;
// Sum of every antique set's reward, read like shouji.cjs (rewardDesc "N điểm tiềm năng", 10 by default).
function shoujiTotal(file = require('node:path').join(__dirname, '../../../resolved-data/client-data/shouji.json')) {
  try { return (JSON.parse(require('node:fs').readFileSync(file, 'utf8')).sets || [])
    .reduce((a, set) => a + (Number((/(\d+)\s*điểm tiềm năng/.exec(set.rewardDesc || '') || [])[1]) || 10), 0); } catch { return 0; }
}
const levelPoints = level => 10 + 5 * (Math.max(1, level | 0) - 1);

module.exports = function createPotential({ send, build, shoujiCap = shoujiTotal() }) {
  const live = isLive(build);
  function sources(r) {
    const rows = Array.from({ length: SOURCES }, () => [0, 0]);
    rows[CAP] = [levelPoints(r.level), levelPoints(MAX_LEVEL)];
    const dc = Math.max(0, r.shoujiPoints | 0);
    rows[DC] = [dc, Math.max(dc, shoujiCap)];
    return rows;
  }
  const body = (w, r) => { w.u8(SOURCES); for (const [points, cap] of sources(r)) w.i32(points).i32(cap); w.u8(0).i32(0); };
  function push(ws) {
    if (!live || !ws?.role) return;
    send(ws, S_POTENTIAL, w => body(w.u8(1), ws.role));
  }
  function lookAt(ws, r) {
    if (!live || !r) return;
    send(ws, S_LOOK, w => body(w.u32(r.id >>> 0), r));
  }
  return { push, login: push, lookAt, sources };
};
