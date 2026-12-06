// Buff cooldown row, build c4e0fb041d42 only (main.js plugin "buff" handler 0x268; reader `E` and row class `v` in
// chunk-UZKAJLAG). The mirrored build 7c1bebf98598 has none of it.
//   S 616 BuffCd u8 n x (i32 skill id, u32 ms left, u32 span ms): replaces the whole row of small faces under the buff
//                bar. Each face takes its name and icon from data/skilltip.json, shades by left / span, counts the
//                seconds down ("Còn {0} giây" / "Đang chờ hồi") and drops itself when it runs out; it asks for the
//                skill's tip (S617) through C630 for its tooltip line "Thời gian hồi chiêu: ".
// Never recorded on the original. LOCAL: the row shows this server's passive proc cooldowns (role.combat.procs:
// Đạn Chỉ Thần Thông 58004 and Ám Nhiên Tiêu Hồn Chưởng 58006, cooldown_ms in skill-effects.json). It is sent when
// a proc fires and at login while one is still cooling down; an empty row is never sent.
const { isLive } = require('../build.cjs');
const { rules } = require('./skill-runtime.cjs');

const S_CD = 616;

module.exports = function createBuffCd({ send, build, now = Date.now }) {
  const live = isLive(build);
  const span = id => rules.get(id)?.parameters?.cooldown_ms || 0;
  function rows(role) {
    const t = now(), out = [];
    for (const [id, until] of Object.entries(role?.combat?.procs || {})) {
      const left = until - t;
      if (left > 0) out.push([Number(id), left, Math.max(left, span(Number(id)))]);
    }
    return out.sort((a, b) => a[0] - b[0]);
  }
  function push(ws) {
    if (!live || !ws?.role) return;
    const list = rows(ws.role);
    if (!list.length) return;
    send(ws, S_CD, w => { w.u8(list.length); for (const [id, left, all] of list) w.i32(id).u32(Math.ceil(left)).u32(all); });
  }
  return { push, login: push, rows };
};
