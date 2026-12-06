// Thu thập đồ cổ (antique set collection; docs/FEATURE-BACKLOG.md E9p). main.js plugin "shouji" (window class
// and the C1100 sender in main.js, readers in chunk-LCWLR67Y, build 7c1bebf98598). The panel opens from NPC
// function 17 (Trần Mặc "Đồ Cổ", Tương Dương) and reads data/shouji.json (resolved-data/client-data/shouji.json:
// 40 sets by grade, each with 5 goods, a count to hand in, and the monster/scene that drops them).
//   C 1100 u8 op: 1 Open (sent when the window opens), 2 Submit i32 setId, 3 Reward i32 setId
//   S 1101 Sets   u8 n x (i32 setId, u8 state, u8 m x (i32 itemId, i32 handed in))
//                 state 1 collecting (Submit enabled, bar = handed in / total), 3 complete (Reward enabled),
//                 2 rewarded; a set the server does not list counts as 1 with nothing handed in
//   S 1102 Reward i32 setId, i16 points x 4 (attack, defence, agility, health); the client marks the set 2 and
//                 shows "Chúc mừng bạn hoàn thành ... nhận được N điểm tiềm năng" with the four parts
// Not recorded on the original yet (the panel sits on an NPC in Tương Dương). Built from the decoded client.
// LOCAL: Submit hands in what the bag holds of each good, up to the count still missing, and the set becomes
// complete once every good is full. Reward gives the rewardDesc's points (10 by default), split at random
// over the four potential points and added straight to role.points ("hệ thống tự phân phối"); role.shoujiPoints
// keeps the total so the admin allowance check does not take them back.
// Drops: the collection items 20041-20240 are defined by the publisher catalog (resolved-data/publisher/goods.json),
// and each good in the table names the monster and scene that drops it. collectDrops() turns that into drops.cjs
// entries; which monster drops which good is the client's, the chance is LOCAL: count / collectKillsPerGood
// (server/data/drop-rules.json), so a good needed 20 times drops more often than one needed twice.
const fs = require('node:fs');
const path = require('node:path');

const C_SHOUJI = 1100, S_SETS = 1101, S_REWARD = 1102, S_NOTICE = 112;
const COLLECTING = 1, REWARDED = 2, COMPLETE = 3;
const BAG_FIRST = 100;

function loadSets(file = path.join(__dirname, '../../../resolved-data/client-data/shouji.json')) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')).sets || []; } catch { return []; }
}
const rewardPoints = set => Number((/(\d+)\s*điểm tiềm năng/.exec(set.rewardDesc || '') || [])[1]) || 10;

module.exports = function createShouji({ send, save = () => {}, take, changed = () => {}, sets = loadSets(), random = Math.random }) {
  const byId = new Map(sets.map(s => [s.id, s]));
  const notice = (ws, text) => send(ws, S_NOTICE, w => w.u8(1).str(text));
  const book = r => (r.shouji ||= {});
  const entry = (r, id) => book(r)[id] ||= { state: COLLECTING, got: {} };

  function list(ws) {
    const b = book(ws.role), ids = Object.keys(b).map(Number).filter(id => byId.has(id));
    send(ws, S_SETS, w => {
      w.u8(ids.length);
      for (const id of ids) {
        const e = b[id], goods = byId.get(id).goods;
        w.i32(id).u8(e.state).u8(goods.length);
        for (const g of goods) w.i32(g.id).i32(e.got[g.id] || 0);
      }
    });
  }

  function submit(ws, set) {
    const r = ws.role, e = entry(r, set.id);
    if (e.state !== COLLECTING) return list(ws);
    const picks = [];
    for (const g of set.goods) {
      let need = g.count - (e.got[g.id] || 0);
      for (const it of (r.inventory?.slots || []).filter(it => it.id === g.id && it.slot >= BAG_FIRST)) {
        if (need <= 0) break;
        const n = Math.min(need, it.count);
        picks.push({ slot: it.slot, id: g.id, count: n });
        need -= n;
      }
    }
    if (!picks.length) { if (!Object.keys(e.got).length) delete book(r)[set.id]; return notice(ws, 'Trong túi không có đồ cổ của bộ này.'); }
    if (!take(r, picks)) return notice(ws, 'Nộp đồ cổ thất bại.');
    for (const p of picks) e.got[p.id] = (e.got[p.id] || 0) + p.count;
    if (set.goods.every(g => (e.got[g.id] || 0) >= g.count)) e.state = COMPLETE;
    save();
    changed(ws);
    list(ws);
  }

  function reward(ws, set) {
    const r = ws.role, e = book(r)[set.id];
    if (!e || e.state !== COMPLETE) return notice(ws, 'Chưa thu thập đủ bộ này.');
    const parts = [0, 0, 0, 0];
    for (let i = rewardPoints(set); i > 0; i--) parts[Math.floor(random() * 4)]++;
    r.points = (r.points || [0, 0, 0, 0]).map((n, i) => n + parts[i]);
    r.shoujiPoints = (r.shoujiPoints || 0) + rewardPoints(set); // admin/actions.cjs counts these in the allowance
    e.state = REWARDED;
    save();
    send(ws, S_REWARD, w => { w.i32(set.id); for (const n of parts) w.i16(n); });
    changed(ws, true);
  }

  function handle(ws, id, b) {
    if (id !== C_SHOUJI) return false;
    if (!ws.role || b.length < 1) return true;
    const op = b[0];
    if (op === 1 && b.length === 1) return list(ws), true;
    if ((op === 2 || op === 3) && b.length === 5) {
      const set = byId.get(b.readInt32BE(1));
      if (!set) return true;
      if (op === 2) submit(ws, set); else reward(ws, set);
    }
    return true;
  }
  return { handle };
};
// C1100 is 1 or 5 bytes depending on op, so it has no fixed size.
module.exports.SIZES = {};
module.exports.loadSets = loadSets;
module.exports.rewardPoints = rewardPoints;
// One drops.cjs entry per good: { sceneId, monster (name), item, chance }.
module.exports.collectDrops = (sets = loadSets(), killsPerGood = 400) => sets.flatMap(set => set.goods
  .filter(g => Number.isInteger(g.scene) && g.monster && Number.isInteger(g.id))
  .map(g => ({ sceneId: g.scene, monster: g.monster, item: g.id, chance: Math.min(1, (g.count || 1) / killsPerGood) })));
