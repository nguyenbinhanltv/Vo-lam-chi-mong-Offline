// "Ảo hoá chiêu thức" (skill skins: only the projectile and hit look of a ranged skill change, damage and range do not),
// build c4e0fb041d42 only (plugin "aohoachieu" in chunk-XVGAVLHZ; bare ids, no enum; the "Ảo hoá" button sits on the
// skill panel, chunk-BLBIHD3I, and the mobile one in chunk-ZJ2GL3RQ). The mirrored build 7c1bebf98598 has none of it.
//   C 3250 u8 mode (0 = the window opened, 1 = set), i32 skill id, i32 skin id (0 = back to the original look)
//   S 3251 State u8 open (1 makes the client open the window), u8 n x (i32 skin id, i32 item id, str name, f64 end ms),
//              u8 n x (i32 skill id, i32 skin id in use), [u8 n x (i32 id, i32 item id): extra item defs to ask for]
// Skins come from "Hòm Ảo Hoá Chiêu Thức" boxes (events / gifts) that this server does not have, and nothing was recorded
// on the original. LOCAL: the skill rows are the role's learned attack skills with range >= 10 (skills.json), every
// row on the original look; no skin is ever unlocked here (role.aohoa.skins stays empty), so a Set is accepted only for
// skin 0 or an unexpired unlocked skin. The client then shows its own "Chưa mở mẫu nào" text.
const { isLive } = require('../build.cjs');
const { attackSkill, learned } = require('./skill-rules.cjs');

const C_ACT = 3250, S_STATE = 3251, OPENED = 0, SET = 1;
const RANGED = 10;

module.exports = function createAohoaChieu({ send, save = () => {}, build, skills = require('../../data/skills.json'),
  now = () => Date.now() }) {
  const live = isLive(build);
  const defs = Array.isArray(skills) ? skills : (skills.skills || Object.values(skills));
  const data = r => (r.aohoa ||= { skins: [], use: {} });
  const rows = r => defs.filter(d => attackSkill(d) && d.range >= RANGED && learned(r, d));
  const skins = r => (r.aohoa?.skins || []).filter(s => s.end > now());
  function state(ws, open = false) {
    const r = ws.role, use = r.aohoa?.use || {}, list = skins(r), ok = new Set(list.map(s => s.id));
    send(ws, S_STATE, w => {
      w.u8(open ? 1 : 0).u8(list.length);
      for (const s of list) w.i32(s.id).i32(s.item).str(s.name).f64(s.end);
      const mine = rows(r);
      w.u8(mine.length);
      for (const d of mine) w.i32(d.id).i32(ok.has(use[d.id]) ? use[d.id] : 0);
      w.u8(0);
    });
  }
  function handle(ws, id, b) {
    if (!live || id !== C_ACT) return false;
    if (!ws.role) return true;
    if (b.length !== 9) throw Error('aohoa length');
    const mode = b[0], skill = b.readInt32BE(1), skin = b.readInt32BE(5), r = ws.role;
    if (mode === SET && rows(r).some(d => d.id === skill) && (skin === 0 || skins(r).some(s => s.id === skin))) {
      const d = data(r);
      if ((d.use[skill] || 0) !== skin) { if (skin) d.use[skill] = skin; else delete d.use[skill]; save(); }
    }
    if (mode === OPENED || mode === SET) state(ws);
    return true;
  }
  return { handle, state };
};
