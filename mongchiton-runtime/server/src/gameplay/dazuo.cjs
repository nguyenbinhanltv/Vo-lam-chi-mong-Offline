// Đả tọa pairs: song tu (double cultivation) and liệu thương (healing) (docs/FEATURE-BACKLOG.md E9). While
// sitting, the client's dazuo bar (main.js plugin "dazuo", readers in chunk-7CPKDRQF, look modes in
// chunk-RULH24N7) offers a search for partners; a name menu or a list row sends a pair request, which the
// other player gets as an invitation tip.
//   C 1000 Search u8 kind (1 song tu, 2 liệu thương), i16 page, str name
//   C 1001 Pair   u8 kind, u32 roleId              (sent once within 2 tiles of the target)
//   C 1002 Reply  u8 kind, u32 requester, u8 accept [, u8 1 = blocked by the Trợ Chiến spam filter]
//   C 1003 Doll   (empty; asks for S1012)
//   S 1010 List   u8 kind, i16 page, u8 n x (u32 id, str name, u16 level, u8 party)
//   S 1011 Invite u8 kind, u32 id, str name, u16 level, str guild, u8 party, u8 head
//   S 1012 Doll   u8 tab, u16 soul count, u16 times, u16 super soul count, i16 slot (the soul-doll window)
//   S 1013 Treat  u32 id, i32 branch, i32 exp
// A pair shows through the look (S116): kind 7 sitting plus kind 20 (song tu), 21 (healing) or 22 (being
// healed) with the partner's id; the client then faces the pair and adds the pair buffs on its own.
// Not recorded: the original needs a second player. LOCAL: search lists online players in the same place
// (song tu: sitting and unpaired; liệu thương: hurt), 10 a page; a request needs the target within 3 tiles; on
// acceptance both sit as a pair (song tu: both 20; liệu thương: the requester heals, 21, the target 22), and the
// pair ends for both when either stands up. No extra gain is given for a pair. The soul doll and Treat are not
// served (C1003 gets a notice).
const C = { search: 1000, pair: 1001, reply: 1002, doll: 1003 }, S = { list: 1010, invite: 1011, notice: 112 };
const PAGE = 10, RANGE = 3, INVITE_MS = 60000, SONG_TU = 1, HEAL = 2;

module.exports = function createDazuo({ send, clients, meditation, hurt = () => false, guild = () => '', now = () => Date.now() }) {
  const invites = new Map();
  const notice = (ws, text) => send(ws, S.notice, w => w.u8(1).str(text));
  const placeOf = p => p.entity ? (p.entity.place ?? p.entity.scene) : p.role.scene;
  const peer = id => [...clients].find(p => p.ready && p.role?.id === id);
  const reader = b => { let o = 0; return { u8: () => b[o++], i16: () => { const v = b.readInt16BE(o); o += 2; return v; },
    u32: () => { const v = b.readUInt32BE(o); o += 4; return v; },
    str: () => { const n = b.readUInt16BE(o); const s = b.toString('utf8', o + 2, o + 2 + n); o += 2 + n; return s; },
    get left() { return b.length - o; } }; };
  function search(ws, kind, page, name) {
    const here = placeOf(ws);
    const rows = [...clients].filter(p => p.ready && p.role && p !== ws && placeOf(p) === here && !p.role.dazuo
      && (!name || p.role.name.includes(name)) && (kind === SONG_TU ? p.role.meditating : hurt(p)));
    const at = Math.max(0, page - 1) * PAGE, shown = rows.slice(at, at + PAGE);
    send(ws, S.list, w => { w.u8(kind).i16(page).u8(shown.length); for (const p of shown) w.u32(p.role.id).str(p.role.name).u16(p.role.level || 1).u8(p.role.party || 0); });
  }
  function pair(ws, kind, id) {
    const t = peer(id);
    if (!t || t === ws || placeOf(t) !== placeOf(ws)) return notice(ws, 'Không tìm thấy người chơi này.');
    if (Math.max(Math.abs(t.role.x - ws.role.x), Math.abs(t.role.y - ws.role.y)) > RANGE) return notice(ws, 'Đối phương ở quá xa.');
    if (ws.role.dazuo || t.role.dazuo) return notice(ws, 'Đối phương đang song tu hoặc liệu thương.');
    if (kind === HEAL && !hurt(t)) return notice(ws, 'Đối phương không bị thương.');
    invites.set(`${kind}:${ws.role.id}:${id}`, now() + INVITE_MS);
    const r = ws.role;
    send(t, S.invite, w => w.u8(kind).u32(r.id).str(r.name).u16(r.level || 1).str(guild(r)).u8(r.party || 0).u8(r.head || 0));
    notice(ws, 'Đã gửi lời mời.');
  }
  function reply(ws, kind, from, accept) {
    const key = `${kind}:${from}:${ws.role.id}`, until = invites.get(key);
    invites.delete(key);
    const asker = peer(from);
    if (!until || until < now() || !asker) return;
    if (!accept) return notice(asker, `${ws.role.name} đã từ chối.`);
    if (asker.role.dazuo || ws.role.dazuo || placeOf(asker) !== placeOf(ws)) return notice(ws, 'Không thể ghép đôi lúc này.');
    if (!meditation.allowed(asker) || !meditation.allowed(ws)) return notice(ws, 'Không thể ngồi thiền lúc này.');
    asker.role.dazuo = { kind: kind === SONG_TU ? 20 : 21, partner: ws.role.id };
    ws.role.dazuo = { kind: kind === SONG_TU ? 20 : 22, partner: asker.role.id };
    meditation.start(asker); meditation.start(ws);
  }
  // meditation.stop -> here: the partner stands up as well, and both drop the pair look.
  function stopped(ws) {
    const d = ws.role?.dazuo;
    if (!d) return;
    delete ws.role.dazuo;
    const p = peer(d.partner);
    if (p?.role?.dazuo?.partner === ws.role.id) { delete p.role.dazuo; meditation.sync(p); }
  }
  function handle(ws, id, b) {
    if (id < C.search || id > C.doll) return false;
    if (!ws.role || !ws.ready) return true;
    if ((id === C.search && b.length < 5) || (id === C.reply && b.length < 6)) return true;
    const q = reader(b);
    if (id === C.search) { const kind = q.u8(), page = q.i16(), name = q.str(); if (kind === SONG_TU || kind === HEAL) search(ws, kind, page, name.trim()); }
    else if (id === C.pair) { const kind = q.u8(), target = q.u32(); if (kind === SONG_TU || kind === HEAL) pair(ws, kind, target); }
    else if (id === C.reply) { const kind = q.u8(), from = q.u32(), accept = q.u8(); reply(ws, kind, from, accept === 1); }
    else notice(ws, 'Người gỗ song tu chưa mở.');
    return true;
  }
  return { handle, stopped };
};
// C1000 carries a string and C1002 an optional byte, so neither has a fixed size.
module.exports.SIZES = { [C.pair]: 5, [C.doll]: 0 };
