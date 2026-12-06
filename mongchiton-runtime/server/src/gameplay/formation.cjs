// Trận pháp (team formations; docs/FEATURE-BACKLOG.md E9). main.js plugin "formation" (enums, the state class
// and readers in chunk-JZXHKH7C, build 7c1bebf98598). The team panel's "Trận pháp" button sends List and
// opens "Chọn trận pháp" (8 formations: Lưỡng Nghi, Tam Tài, Hổ Dực, Thái Ất, Phong Thỉ, Lưu Vân, Thiên Cang,
// Phục Hi; each learned from its bí kíp); "Sử dụng" sends Use for a learned one.
//   C 2280 List (empty)       C 2281 Use u8 formation
//   S 2290 List   u8 n x (u8 formation, u8 learned)
//   S 2291 State  u8 the team's formation (0 none; the team panel shows its name)
//   S 2292 Teams  u8 n x (i32 roleId, u8 formation)    S 2293 TeamMp u8 n x (i32 id, i32 mp, i32 maxMp)
// Recorded (resolved-data/formation/capture.jsonl, the original, role in no team, 2026-12-06): S2291 0 at
// login and on scene loads; List -> all 8 formations, none learned. Use was not sent (nothing is learned).
// LOCAL: formations are learned only through role.formations (nothing adds to it yet); Use of a learned one
// sets the role's formation and answers S2291; anything else gets a notice. Teams / TeamMp are not sent.
const C_LIST = 2280, C_USE = 2281, S_LIST = 2290, S_STATE = 2291, S_NOTICE = 112;
const COUNT = 8;

module.exports = function createFormation({ send, save = () => {} }) {
  const learned = r => new Set(r.formations || []);
  const notice = (ws, text) => send(ws, S_NOTICE, w => w.u8(1).str(text));
  const state = ws => send(ws, S_STATE, w => w.u8(ws.role.formation || 0));
  function list(ws) {
    const have = learned(ws.role);
    send(ws, S_LIST, w => { w.u8(COUNT); for (let id = 1; id <= COUNT; id++) w.u8(id).u8(have.has(id) ? 1 : 0); });
  }
  function use(ws, id) {
    if (id < 1 || id > COUNT) return;
    if (!learned(ws.role).has(id)) return notice(ws, 'Chưa học trận pháp này.');
    ws.role.formation = id;
    save();
    state(ws);
  }
  function handle(ws, id, b) {
    if (id !== C_LIST && id !== C_USE) return false;
    if (!ws.role) return true;
    if (id === C_LIST) list(ws); else use(ws, b[0]);
    return true;
  }
  return { handle, login: state };
};
module.exports.SIZES = { [C_LIST]: 0, [C_USE]: 1 };
