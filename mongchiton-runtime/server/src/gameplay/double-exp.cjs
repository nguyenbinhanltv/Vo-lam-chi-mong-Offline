// Giờ nhân đôi kinh nghiệm (double-EXP hours) and the activity "Hoạt động đã mở!" banner.
// Protocol decoded from the shipped client, build 7c1bebf98598 (docs/PROTOCOL-NHAN-DOI.md):
//   chunk-JPJB2LUO   S enum `o`: Boss 970, List 971, Open 972, Dots 973, X2 974.
//   chunk-ZGNVUAGO   the X2 reader and notice: u8 state (0 none, 1 running, 2 upcoming), i32 secs
//                    (left until the end when running, until the start when upcoming), u8 from, u8 to
//                    (hours). Text: "Giờ nhân đôi kinh nghiệm đang diễn ra (20:00 - 22:00), còn ...".
//   chunk-R7R6YKHH   the Open reader `p`: u8 kind, str name. main.js `activity` shows a clickable banner
//                    "<name> / Hoạt động đã mở!"; a click re-emits `activity:banner` with the kind, which
//                    only kind 4 (Hoa Sơn) and the guild siege kind consume. Kind 0 is display-only.
//
// The schedule and the multiplier are LOCAL rules (server/data/double-exp.json). The multiplier applies
// to monster-kill EXP (gameplay.cjs `killed`).
const fs = require('fs'), path = require('path');
const S = { Open: 972, Dots: 973, X2: 974 };
const BANNER_KIND = 0;
const configFile = path.join(__dirname, '../../data/double-exp.json');

function phaseAt(t, config) {
  const d = new Date(t), hour = d.getHours(), secOfDay = hour * 3600 + d.getMinutes() * 60 + d.getSeconds();
  const before = (config.announceBeforeMinutes ?? 60) * 60;
  for (const win of config.windows || []) {
    const start = win.from * 3600, end = win.to * 3600;
    if (secOfDay >= start && secOfDay < end) return { state: 1, secs: end - secOfDay, from: win.from, to: win.to };
  }
  for (const win of config.windows || []) {
    const start = win.from * 3600;
    if (secOfDay < start && start - secOfDay <= before) return { state: 2, secs: start - secOfDay, from: win.from, to: win.to };
  }
  return { state: 0, secs: 0, from: 0, to: 0 };
}

module.exports = function doubleExp({ send, now = Date.now, config = JSON.parse(fs.readFileSync(configFile)) }) {
  const phase = () => phaseAt(now(), config);
  const keyOf = p => `${p.state}:${p.from}`;
  function x2(ws, p = phase()) { send(ws, S.X2, w => w.u8(p.state).i32(p.secs).u8(p.from).u8(p.to)); }
  function banner(ws, p) { send(ws, S.Open, w => w.u8(BANNER_KIND).str(`Giờ nhân đôi kinh nghiệm ${String(p.from).padStart(2, '0')}:00 - ${String(p.to).padStart(2, '0')}:00`)); }
  return {
    login(ws) { const p = phase(); ws.x2Key = keyOf(p); x2(ws, p); },
    // Called per player tick: pushes the notice when the phase changes, and the banner when a window opens.
    tick(ws) {
      if (!ws.ready || !ws.role) return;
      const p = phase(), key = keyOf(p);
      if (ws.x2Key === key) return;
      const was = ws.x2Key;
      ws.x2Key = key;
      x2(ws, p);
      if (p.state === 1 && was !== undefined) banner(ws, p);
    },
    multiplier() { return phase().state === 1 ? (config.multiplier || 1) : 1; },
    phase, S,
  };
};
module.exports.phaseAt = phaseAt;
module.exports.S = S;
