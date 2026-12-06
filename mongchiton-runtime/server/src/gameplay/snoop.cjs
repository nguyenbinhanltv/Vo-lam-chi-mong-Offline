// Thám thính (snoop an enemy; docs/FEATURE-BACKLOG.md E9). The friends panel's enemy rows open "Thám thính
// người chơi" (main.js J4, SnoopEnemyPanel); "Thám thính" sends C808 and the answer fills name, level, map and
// coordinates, or "unknown" and the reason.
//   C 808 Snoop u32 roleId
//   S 809 Snoop u32 roleId, u8 ok; ok: u16 level, str map, u16 x, u16 y; else: str reason
// Not recorded: the original character has no enemies to snoop. LOCAL: free; the target must be on one's enemy
// list (r.pkEnemies, kept by pvp.cjs) and online; a target in a dungeon copy shows the copy's map.
const C_SNOOP = 808, S_SNOOP = 809;

module.exports = function createSnoop({ send, findRole, online, sceneName }) {
  function handle(ws, id, b) {
    if (id !== C_SNOOP) return false;
    if (!ws.role || b.length !== 4) return true;
    const target = b.readUInt32BE(0), fail = reason => send(ws, S_SNOOP, w => w.u32(target).u8(0).str(reason));
    if (!Object.hasOwn(ws.role.pkEnemies || {}, String(target))) return fail('Chỉ thám thính được kẻ thù của mình.');
    const r = findRole(target), peer = online(target);
    if (!r) return fail('Không tìm thấy người chơi này.');
    if (!peer) return fail('Người chơi không trực tuyến.');
    send(ws, S_SNOOP, w => w.u32(target).u8(1).u16(r.level || 1).str(sceneName(r.scene)).u16(Math.max(0, r.x | 0)).u16(Math.max(0, r.y | 0)));
    return true;
  }
  return { handle };
};
module.exports.SIZES = { [C_SNOOP]: 4 };
