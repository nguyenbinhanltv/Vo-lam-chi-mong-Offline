// Channels (Đổi kênh), docs/FEATURE-BACKLOG.md B1. Layouts from the client channel module (main.js,
// build 7c1bebf98598) and the original's replies in resolved-data/channels/:
//   C1900 List (empty)  -> S1910: i32 server no, u8 n, n x (u8 id, str name, i32 players), i32 capacity,
//                          u8 n phone-only ids, u8 phoneOK, [str why]
//   C1901 Change (u8 id) -> in combat only S112 type 1 with the seconds left; otherwise the role
//                          re-enters the same scene on the other channel: S102, then S1911.
//   S1911 Info: u8 id, str name, u8 mode (0 quiet, 1 changed, 2 routed, 3 mobile), u8 mobile.
//   S1913 MapCount: u16 players on the role's map, re-sent when it changes.
// A channel is a world place key `<scene>@<channel>` (world.cjs); channel 1 is the plain scene, so
// everything that already compares place keys (AOI, monsters, PvP, drops) keeps channels apart.
// LOCAL: everyone logs in on channel 1 (the original balances: our recording logged in on Kênh 2);
// there is no phone-only channel; the combat wait is the local combat window, not the original 30 s.
const NAME = id => `Kênh ${id}`;
const CAPACITY = 2000; // recorded
const MODE = { Quiet: 0, Changed: 1 };

module.exports = function channels({ send, world, clients, stop, maintenance = null, count = Number(process.env.CHANNELS) || 8,
  serverNo = Number(process.env.SERVER_NO) || 1, now = () => Date.now() }) {
  const keyOf = (scene, ch) => (ch > 1 ? `${scene}@${ch}` : scene);
  const channelOf = ws => ws.channel || 1;
  // The place key of a role standing in an open (non-dungeon) scene.
  const place = ws => keyOf(ws.role.scene, channelOf(ws));
  const players = (key) => [...clients].filter(p => p.ready && p.role && !p.place && place(p) === key).length;

  function list(ws) {
    const rows = [];
    for (let id = 1; id <= count; id++) rows.push({ id, players: [...clients].filter(p => p.role && channelOf(p) === id).length });
    send(ws, 1910, w => {
      w.i32(serverNo).u8(rows.length);
      for (const r of rows) w.u8(r.id).str(NAME(r.id)).i32(r.players);
      w.i32(CAPACITY).u8(0).u8(1);
    });
  }
  function busyFor(r) {
    const c = r.combat || {};
    return Math.max(c.inCombatUntil || 0, c.pvpUntil || 0) - now();
  }
  function change(ws, id) {
    const r = ws.role;
    if (!ws.ready || !ws.entity || id < 1 || id > count || id === channelOf(ws)) return;
    if (ws.place) { send(ws, 112, w => w.u8(1).str('Không thể đổi kênh trong phó bản.')); return; }
    const wait = busyFor(r);
    if (wait > 0) {
      send(ws, 112, w => w.u8(1).str(`Sau khi rời trạng thái chiến đấu có thể đổi kênh, còn: ${Math.ceil(wait / 1000)} giây`));
      return;
    }
    stop?.(ws);
    world.remove(ws.entity);
    ws.entity = null; ws.itemShop = null; ws.ready = false;
    ws.channel = id; ws.channelMode = MODE.Changed;
    send(ws, 102, w => w.i32(r.scene).i16(r.x).i16(r.y).u8(0));
    send(ws, 1911, w => w.u8(id).str(NAME(id)).u8(MODE.Changed).u8(0));
    ws.channelShown = id;
  }
  function handle(ws, id, b) {
    if (id === 1900) { list(ws); return true; }
    if (id === 1901) { change(ws, b[0]); return true; }
    return false;
  }
  // S1911 once per session (the login one is mode 0), S1913 on each scene entry and whenever the head count changes.
  function tick(ws) {
    if (!ws.ready || !ws.role) return;
    if (ws.channelShown === undefined) {
      ws.channelShown = channelOf(ws);
      send(ws, 1911, w => w.u8(ws.channelShown).str(NAME(ws.channelShown)).u8(MODE.Quiet).u8(0));
      // S1912 MaintIP: maintenance is on and this address is on the allow-list (src/maintenance.cjs).
      if (maintenance?.on) send(ws, 1912, w => w.u8(1));
    }
    const key = ws.place ? ws.place.key : place(ws);
    // The client hides the count on every scene entry, so a new entity always gets it again.
    if (ws.mapCount?.entity !== ws.entity) ws.mapCount = null;
    if (ws.mapCount?.key === key && now() - ws.mapCount.at < 2000) return; // the original re-counts about every 2 s
    const n = ws.place ? 1 : players(key);
    const same = ws.mapCount?.key === key && ws.mapCount.n === n;
    ws.mapCount = { key, n, at: now(), entity: ws.entity };
    if (same) return;
    send(ws, 1913, w => w.u16(n));
  }
  return { handle, tick, place, keyOf, channelOf, SIZES: { 1900: 0, 1901: 1 } };
};
module.exports.SIZES = { 1900: 0, 1901: 1 };
