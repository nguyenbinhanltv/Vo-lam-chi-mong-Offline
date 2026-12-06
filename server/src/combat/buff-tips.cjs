// Buff tooltips for build c4e0fb041d42 (main.js plugin "buff"; tip lines built by chunk-E2W7MZV6 `It` / `rt`).
//   S 617 BuffTip i32 buff id, u8 cat (1 "Khống chế" red, 2 "Bất lợi" orange, 3 "Bị động" green; 0 is ignored),
//                 str name, str effect (one "•" line per \n), str cure ("Cách giải / kháng:", one line per \n),
//                 str from ("Nguồn: ", shown for cat 3 only; it also sets the source of the role's own buff)
// The client asks for a tip through C630 (the same u8 n x i32 list as the buff texts) only for the faces of its
// cooldown row (S616); the buff bar uses a tip when it has one. The mirrored build 7c1bebf98598 has none of it.
// Never recorded on the original. LOCAL: the table covers this server's harmful effects (skill-effects.json):
// control for the stun and the blind, harmful for the others; effect = the "Tác dụng" line of the skill description, cure = the
// passive that resists it (resist_id) plus Dịch Cân Hoạt Huyết for the jump lock. Buffs get no tip.
const { isLive } = require('../build.cjs');

const S_TIP = 617, CONTROL = 1, HARMFUL = 2;
const CONTROLS = new Set([53010, 58006]);
const HARMS = new Set([52002, 52003, 52004, 52005, 53012, 53019, 53021, 53023, 53025, 58004]);

function buildTips({ rules = require('../../config/skill-effects.json').skills, skills = require('../../data/skills.json') } = {}) {
  const defs = new Map((Array.isArray(skills) ? skills : (skills.skills || Object.values(skills))).map(d => [d.id, d]));
  const name = id => defs.get(id)?.name || '';
  const tips = new Map();
  for (const r of rules) {
    const cat = CONTROLS.has(r.id) ? CONTROL : HARMS.has(r.id) ? HARMFUL : 0;
    if (!cat) continue;
    const cure = [];
    const resist = r.parameters?.resist_id;
    if (resist && name(resist)) cure.push(`${name(resist)} giảm tỉ lệ trúng`);
    if (r.id === 58004 || r.id === 58006) cure.push(`${name(58008)} có thể hoá giải`);
    if (r.id === 52003) cure.push(`${name(90001)} giải và miễn nhiễm`);
    tips.set(r.id, { cat, name: name(r.id), effect: effectLine(defs.get(r.id)?.desc), cure: cure.join('\n'), from: '' });
  }
  return tips;
}

// The skill description holds per-level text too; the tip keeps only what the effect does.
function effectLine(desc = '') {
  const lines = String(desc).split('\n').map(l => l.replace(/^[\s　]+/, '').trim()).filter(Boolean);
  const hit = lines.find(l => l.startsWith('Tác dụng:'));
  if (hit) { const t = hit.slice('Tác dụng:'.length).trim(); return t.charAt(0).toUpperCase() + t.slice(1); }
  return lines.find(l => !l.startsWith('[') && !/:$/.test(l)) || '';
}

function writeTip(w, id, t) { return w.i32(id).u8(t.cat).str(t.name).str(t.effect).str(t.cure).str(t.from); }

module.exports = { buildTips, writeTip, S_TIP, tipsFor: build => (isLive(build) ? buildTips() : null) };
