// Equipment repair, "Sửa đồ" (docs/FEATURE-BACKLOG.md E2). main.js forge store (enums in chunk-XO7GRDPU,
// build 7c1bebf98598; panel class `uk`, className "eq-repair"):
//   C 714 RepairInfo  i32 npcId                 -> S 725 RepairInfo  i32 normal price, i32 special price
//   C 715 Repair      u8 kind (1 normal, 2 special), i32 npcId -> S 726 RepairDone u8 1 (the client closes the panel)
// The panel opens from the shop's "Sửa" button (bag panel, only while an NPC shop is open) with the shop's
// npcId, shows both prices at 0 and asks RepairInfo. Its text: it repairs everything worn on the body and on
// the mount; normal repair is cheap but may lower the maximum durability, special repair costs more and
// does not.
// Recorded (resolved-data/repair/capture.jsonl, the original, Khúc Liên Thành "Thợ Rèn" shop in Chung Nam
// Sơn 2, 2026-12-06): C714 with the shop's npc id got no S725, only the S112 notice "Chưa tìm thấy NPC chỉ
// định" (type 1, trailing u8 2); the panel stayed at 0 / 0. Repair itself was not sent (it costs copper).
// LOCAL: gear wears down here (inventory.wear, A4c) and nothing else restores it, so a Thợ Rèn within 8
// tiles serves the repair: both prices come from the missing durability of the worn pieces (normal 2 đồng
// a point, special 5); normal repair lowers each repaired piece's maximum by 1 (never below half of the
// definition's); mount gear does not wear here and is not repaired. Any other npc id gets the recorded notice.
const fs = require('node:fs');
const path = require('node:path');
const { itemDefinitions } = require('./inventory.cjs');

const C_INFO = 714, C_REPAIR = 715, S_INFO = 725, S_DONE = 726, S_NOTICE = 112;
const NORMAL = 1, SPECIAL = 2, PRICE = { [NORMAL]: 2, [SPECIAL]: 5 }, RANGE = 8;
const NOT_FOUND = 'Chưa tìm thấy NPC chỉ định';
const defs = new Map(itemDefinitions.map(d => [d.id, d]));
const sceneDir = path.join(__dirname, '../../../resolved-data/scene');
const sceneCache = new Map();
function sceneNpcs(scene) {
  if (!sceneCache.has(scene)) {
    let npcs = [];
    try { npcs = JSON.parse(fs.readFileSync(path.join(sceneDir, scene + '.json'), 'utf8')).npcs || []; } catch {}
    sceneCache.set(scene, npcs);
  }
  return sceneCache.get(scene);
}
const smithNear = (r, id) => sceneNpcs(r.scene).find(n => n.id === id && n.nickname === 'Thợ Rèn' &&
  Math.max(Math.abs(n.x - r.x), Math.abs(n.y - r.y)) <= RANGE);

module.exports = function createRepair({ send, save, writeItem, onCopper = () => {}, smith = smithNear }) {
  // Worn pieces (slots below 100) that have lost durability.
  const worn = r => (r.inventory?.slots || []).filter(it => it.slot < 100 && it.durMax > 0 && (it.dur || 0) < it.durMax);
  const missing = r => worn(r).reduce((n, it) => n + it.durMax - (it.dur || 0), 0);
  const notice = (ws, text, tail) => send(ws, S_NOTICE, w => { w.u8(1).str(text); if (tail != null) w.u8(tail); });

  function info(ws, npcId) {
    const r = ws.role;
    if (!smith(r, npcId)) return notice(ws, NOT_FOUND, 2);
    const n = missing(r);
    send(ws, S_INFO, w => w.i32(n * PRICE[NORMAL]).i32(n * PRICE[SPECIAL]));
  }
  function repair(ws, kind, npcId) {
    const r = ws.role;
    if (!PRICE[kind]) return;
    if (!smith(r, npcId)) return notice(ws, NOT_FOUND, 2);
    const pieces = worn(r), cost = missing(r) * PRICE[kind];
    if (!pieces.length) return notice(ws, 'Không có trang bị cần sửa.');
    if ((r.copper || 0) < cost) return notice(ws, 'Không đủ đồng để sửa.');
    r.copper -= cost;
    for (const it of pieces) {
      if (kind === NORMAL) {
        const floor = Math.max(1, Math.ceil((defs.get(it.id)?.durability || it.durMax) / 2));
        it.durMax = Math.max(floor, it.durMax - 1);
      }
      it.dur = it.durMax;
    }
    save();
    send(ws, 242, w => { w.u16(pieces.length); for (const it of pieces) writeItem(w, it); });
    onCopper(ws);
    send(ws, S_DONE, w => w.u8(1));
  }
  function handle(ws, id, b) {
    if (id !== C_INFO && id !== C_REPAIR) return false;
    if (!ws.role) return true;
    if (id === C_INFO) info(ws, b.readInt32BE(0));
    else repair(ws, b[0], b.readInt32BE(1));
    return true;
  }
  return { handle, missing };
};
module.exports.SIZES = { [C_INFO]: 4, [C_REPAIR]: 5 };
module.exports.NOT_FOUND = NOT_FOUND;
