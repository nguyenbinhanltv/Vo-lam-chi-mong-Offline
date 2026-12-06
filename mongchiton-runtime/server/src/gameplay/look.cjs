// "Xem tin": another player's info panel (docs/FEATURE-BACKLOG.md E9). The chat / name menu entry "Xem tin",
// the target frame's "Xem thông tin" button and the ranking ask for it (chunk-TSEFZ7XH; enums and the reader D in
// chunk-66XOTRMY, build 7c1bebf98598). Asking for oneself is refused by the client.
//   C 1500 Player i32 roleId [, u8 1 from the ranking]
//   C 1501 Page   u8 page, i32 roleId, u32 arg   (one tab of the panel: Mount 1, Meridian 2, Lianti 3, Jingjie 4,
//                 Dantian 5, ...; the client asks only for pages whose bit is set in S1510's mask)
//   S 1510 Player i32 id, str name, u16 level, u8 party, str guild, str spouse, f64 exp, f64 expNeed, i32 chân khí,
//                 i32 max, i32 hp, i32 maxHp, i32 mp, i32 mpMax, i32 pp, i32 ppMax, i32 atk, i32 def, i32 crit,
//                 i32 dodge, u16 attack speed, u16 move speed, f64 kungfu, f64 max, u16 meridian, u16 max,
//                 i32 achieve, i32 max, i32 prestige, i32 body, u8 n x (u8 kind, i32 avatar), u8 n x item record,
//                 u8 n x u8 set counts, u32 page mask, u8 flag, u8 away (0 online, 1 offline, 2 other server),
//                 f64 last seen, [str husband, str wife, f64 date]
//   S 1511 Page   u8 page, u32 roleId, page body          S 1512 FightDetail u32 roleId, u8 n x lines
//   S 1213 Fight  u32 roleId, 32 bytes of fight values (the "attr:fight" event)
// Recorded (resolved-data/look/capture.jsonl, the original, 2026-12-06; the viewed player's name and guild
// blanked): Player -> S1510 (a level-72 role, 12 worn items, set counts, page mask 0x02003ffe), S1213 with all
// values 0 and S1512 with no lines, in that order; then each tab -> its S1511 page.
// LOCAL: S1510 is built from the role as it is now (online or saved) with the server's own stat sheet; kungfu,
// meridian and achievement bars and prestige are 0, and the page mask is 0, so the client shows the base page
// only and asks for no tab (a Page that still arrives gets a notice). S1213 / S1512 are sent empty, as recorded.
const C_PLAYER = 1500, C_PAGE = 1501, S_PLAYER = 1510, S_FIGHT = 1213, S_DETAIL = 1512, S_NOTICE = 112;
const FIGHT_BYTES = 32;

module.exports = function createLook({ send, findRole, sheet, writeLook, writeItem, guild = () => '', spouse = () => '',
  sets = () => [], online = () => false, potential = () => {} }) {
  const notice = (ws, text) => send(ws, S_NOTICE, w => w.u8(1).str(text));
  function player(ws, id) {
    const r = findRole(id);
    if (!r || id === ws.role.id) return notice(ws, 'Không tìm thấy người chơi này.');
    const s = sheet(r), worn = (r.inventory?.slots || []).filter(it => it.slot > 0 && it.slot < 100);
    send(ws, S_PLAYER, w => {
      w.i32(r.id).str(r.name || '').u16(r.level || 1).u8(r.party || 0).str(guild(r)).str(spouse(r))
        .f64(r.exp || 0).f64(s.expNeed).i32(r.zhenqi?.now || 0).i32(r.zhenqi?.max || 0)
        .i32(s.hpNow).i32(s.hp).i32(s.mp).i32(s.mp).i32(s.pp).i32(s.pp)
        .i32(s.atk).i32(s.def).i32(s.crit).i32(s.dodge).u16(s.attackSpeed).u16(s.moveSpeed)
        .f64(0).f64(0).u16(0).u16(0).i32(0).i32(0).i32(0).i32(r.body || 0);
      writeLook(w, r);
      w.u8(worn.length); for (const it of worn) writeItem(w, it);
      const counts = sets(r); w.u8(counts.length); for (const c of counts) w.u8(c);
      w.u32(0).u8(0).u8(online(r.id) ? 0 : 1).f64(0);
    });
    send(ws, S_FIGHT, w => { w.u32(r.id); for (let i = 0; i < FIGHT_BYTES; i++) w.u8(0); });
    send(ws, S_DETAIL, w => w.u32(r.id).u8(0));
    potential(ws, r); // S1513, build c4e0fb041d42 only (potential.cjs)
  }
  function handle(ws, id, b) {
    if (id !== C_PLAYER && id !== C_PAGE) return false;
    if (!ws.role) return true;
    if (id === C_PLAYER) { if (b.length === 4 || b.length === 5) player(ws, b.readInt32BE(0)); }
    else if (b.length === 9) notice(ws, 'Chưa mở xem mục này.');
    return true;
  }
  return { handle };
};
// C1500 has an optional trailing byte, so it has no fixed size.
module.exports.SIZES = { [C_PAGE]: 9 };
