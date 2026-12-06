// Cờ bang / Đoạt cờ (docs/FEATURE-BACKLOG.md E8d). Client build 7c1bebf98598: enums kt/zt and readers un, gn, Tn
// in chunk-NIOVY62M; the flag window te (and its rename / image / upgrade dialogs Vt / Xt / Wt) in chunk-QKHER6VI;
// the store Tk and the minimap marks ZG in main.js partytask plugin.
//   C1050 FlagList (empty) -> S1070 FlagList: u8 open, i32 seconds, u16 n x (i32 point, i32 scene, str scene name,
//         i16 x, i16 y, u8 taken; taken: u8 level, str flag name, u8 image, str guild, i32 hp, i32 max hp, u8 own),
//         i32 flags of mine, 2 x (str guild, i32 flags) top two (the window splits 16 points between them)
//   S1071 FlagInfo: u8 level, str name, u8 image (level x 10 + 1-4), f64 put / rename / image costs, u8 leader
//   C1051 FlagPut i32 point -> Result op 6;  C1052 FlagRename str (2-12 letters, client-checked) -> op 7;
//   C1053 FlagImage u8 (level x 10 + 1-4) -> op 8.  S1072 FlagTags u16 n x (u32 player, str guild, u8 level);
//   S1074 FlagHour u8 open (recorded once after login, 0).  S1073 FlagFight i32 seconds is not sent.
// Recorded (resolved-data/van-tieu/evidence.json): S1074 00 after login and S1072 tags for players of flag-holding
// guilds as they came into view. Sourced from the play.volamcm.com reference pack's notice table: the flag hours
// "19:00-20:00 thứ 2,4,6" (41), only the leader plants / renames / changes the image (210, 212, 220), the guild
// copper pays (213, 221, 779), "Vị trí này đã cắm cờ bang" (328), "Cấp cờ bang không đủ, không thể dùng cờ cấp
// $0." (504), "Bang chủ thay đổi tên cờ bang, tên mới: $0" (778), the news line (959); the client's own texts give
// the rename cost 10,000,000 and the image cost 20,000,000 đồng and the 16 points (tt). The flag models of the
// pack (Cờ Bang cấp 1-3 x 4 looks) match the client's image codes.
// LOCAL: the 16 points (the first training spots of resolved-data/original-monster-spots.json by level, at a
// real monster tile); the put cost 5,000,000 đồng; a flag's HP 100000 x level; a flag stands until the next flag
// hour opens; there is no attackable flag entity (nobody can take a flag down) and no exp aura yet; tags go to
// a role entering a scene, for the players there whose guild holds a flag in that scene.
const C = { LIST: 1050, PUT: 1051, RENAME: 1052, IMAGE: 1053 };
const S = { LIST: 1070, INFO: 1071, TAGS: 1072, HOUR: 1074, RESULT: 1069 };
const POINTS = 16, LEADER = 1;
const COST = { put: 5000000, rename: 10000000, image: 20000000 }; // put LOCAL; rename / image: client texts
const HOURS = { days: [1, 3, 5], from: 19, to: 20 }; // notice 41
const catalog = require('../../../resolved-data/original-monster-spots.json');
const mapName = new Map(catalog.maps.map(m => [m.sceneID, m.name]));
const SPOTS = catalog.spots.filter(s => mapName.has(s.sceneID))
  .sort((a, z) => a.level - z.level || a.sceneID - z.sceneID || a.monsterID - z.monsterID).slice(0, POINTS)
  .map((s, i) => ({ id: i + 1, scene: s.sceneID, monster: s.monsterID }));

module.exports = function guildFlag({ send, save, notice = () => {}, guildOf = () => null, guilds = () => [],
  peers = () => [], spotTile = () => null, news = () => {}, now = Date.now }) {
  const tiles = new Map();
  const tile = p => { if (!tiles.has(p.id)) tiles.set(p.id, spotTile({ scene: p.scene, monster: p.monster }) || { x: 0, y: 0 }); return tiles.get(p.id); };
  // The flag hour this moment is in (or the last one that opened), as [start, end] times.
  function window(t = now()) {
    const d = new Date(t);
    for (let back = 0; back < 8; back++) {
      const day = new Date(d.getFullYear(), d.getMonth(), d.getDate() - back, HOURS.from);
      if (!HOURS.days.includes(day.getDay()) || day.getTime() > t) continue;
      return [day.getTime(), day.getTime() + (HOURS.to - HOURS.from) * 3600000];
    }
    return [0, 0];
  }
  const isOpen = (t = now()) => { const [a, z] = window(t); return t >= a && t < z; };
  function nextOpen(t = now()) {
    const d = new Date(t);
    for (let k = 0; k < 8; k++) {
      const day = new Date(d.getFullYear(), d.getMonth(), d.getDate() + k, HOURS.from);
      if (HOURS.days.includes(day.getDay()) && day.getTime() > t) return day.getTime();
    }
    return t;
  }
  const level = g => g.flagLevel || 1;
  const image = g => g.flagLook || level(g) * 10 + (g.flagImg || 1);
  // Flags standing now: planted since the last flag hour opened.
  function standing() {
    const since = window()[0], out = new Map();
    for (const g of guilds()) for (const f of g.flags || []) if (f.at >= since) out.set(f.point, { g, f });
    return out;
  }
  const mine = r => { const x = guildOf(r); return x ? x : null; };

  function info(ws) {
    const x = mine(ws.role);
    if (!x) return;
    send(ws, S.INFO, w => w.u8(level(x.g)).str(x.g.flagName || '').u8(image(x.g)).f64(COST.put).f64(COST.rename).f64(COST.image)
      .u8(x.m.rank === LEADER ? 1 : 0));
  }
  function list(ws) {
    const x = mine(ws.role);
    if (!x) { notice(ws, 'Bạn vẫn chưa vào bang, không thể xem thông tin cờ bang'); return; }
    const flags = standing(), t = now(), open = isOpen(t);
    const counts = new Map();
    for (const { g } of flags.values()) counts.set(g, (counts.get(g) || 0) + 1);
    const top = [...counts].sort((a, z) => z[1] - a[1]).slice(0, 2);
    while (top.length < 2) top.push([null, 0]);
    send(ws, S.LIST, w => {
      w.u8(open ? 1 : 0).i32(Math.max(0, Math.round(((open ? window(t)[1] : nextOpen(t)) - t) / 1000))).u16(SPOTS.length);
      for (const p of SPOTS) {
        const at = tile(p), f = flags.get(p.id);
        w.i32(p.id).i32(p.scene).str(mapName.get(p.scene) || '').i16(at.x).i16(at.y).u8(f ? 1 : 0);
        if (f) w.u8(level(f.g)).str(f.g.flagName || '').u8(image(f.g)).str(f.g.name || '').i32(f.f.hp).i32(100000 * level(f.g)).u8(f.g === x.g ? 1 : 0);
      }
      w.i32(counts.get(x.g) || 0);
      for (const [g, n] of top) w.str(g?.name || '').i32(n);
    });
    info(ws);
  }
  const result = (ws, op, ok) => send(ws, S.RESULT, w => w.u8(op).u8(ok ? 1 : 0));
  const fail = (ws, op, text) => { notice(ws, text); result(ws, op, false); };
  function leader(ws, op, text) {
    const x = mine(ws.role);
    if (!x || x.m.rank !== LEADER) { fail(ws, op, text); return null; }
    return x.g;
  }
  function put(ws, point) {
    const g = leader(ws, 6, 'Chỉ bang chủ mới có thể cắm cờ bang');
    if (!g) return;
    const p = SPOTS.find(s => s.id === point);
    if (!p) return fail(ws, 6, 'Cờ này không tồn tại');
    if (!isOpen()) return fail(ws, 6, 'Xin lỗi, hiện tại không trong thời gian đoạt cờ (19:00-20:00 thứ 2,4,6 có thể cắm cờ hoặc nhổ cờ)');
    const flags = standing();
    if (flags.has(point)) return fail(ws, 6, 'Vị trí này đã cắm cờ bang, hãy chọn chỗ khác');
    if ((g.copper || 0) < COST.put) return fail(ws, 6, 'Đồng trong bang không đủ để cắm cờ bang');
    g.copper -= COST.put;
    g.flags = (g.flags || []).filter(f => f.at >= window()[0] && f.point !== point);
    g.flags.push({ point, at: now(), hp: 100000 * level(g) });
    save();
    result(ws, 6, true);
    news(`Bang ${g.name} đã cắm cờ bang mới trên bản đồ ${mapName.get(p.scene) || ''}, tốc độ luyện cấp của các thành viên trên bản đồ này được tăng lên`);
    list(ws);
  }
  function rename(ws, name) {
    const g = leader(ws, 7, 'Chỉ bang chủ mới có quyền đổi tên cờ bang');
    if (!g) return;
    const n = name.trim().normalize('NFC'), len = [...n].length;
    if (len < 2) return fail(ws, 7, 'Tên cờ bang quá ngắn.');
    if (len > 6) return fail(ws, 7, 'Tên cờ bang quá dài.');
    if (!/^[\p{L}\p{N} ]+$/u.test(n)) return fail(ws, 7, 'Tên cờ bang có ký tự không hợp lệ');
    if ((g.copper || 0) < COST.rename) return fail(ws, 7, 'Không đủ đồng để thay đổi tên cờ bang.');
    g.copper -= COST.rename; g.flagName = n;
    save();
    for (const p of peers()) if (guildOf(p.role)?.g === g) notice(p, `Bang chủ thay đổi tên cờ bang, tên mới: ${n}`);
    result(ws, 7, true);
    info(ws);
  }
  function setImage(ws, code) {
    const g = leader(ws, 8, 'Chỉ bang chủ mới có quyền đổi hình cờ');
    if (!g) return;
    const lv = Math.floor(code / 10), look = code % 10;
    if (lv < 1 || lv > 3 || look < 1 || look > 4) return fail(ws, 8, 'Hình cờ không hợp lệ.');
    if (lv > level(g)) return fail(ws, 8, `Cấp cờ bang không đủ, không thể dùng cờ cấp ${lv}.`);
    if ((g.copper || 0) < COST.image) return fail(ws, 8, 'Đồng trong bang hội không đủ để đổi hình cờ');
    g.copper -= COST.image; g.flagLook = code;
    save();
    for (const p of peers()) if (guildOf(p.role)?.g === g) notice(p, 'Bang chủ thay đổi hình cờ bang, mọi người hãy vào xem.');
    result(ws, 8, true);
    info(ws);
  }

  // On every scene load: the flag hour and the tags of the players here whose guild holds a flag in this scene.
  function login(ws) {
    send(ws, S.HOUR, w => w.u8(isOpen() ? 1 : 0));
    ws.flagHour = isOpen();
    const scene = ws.role.scene, held = new Set();
    for (const { g } of standing().values()) held.add(g);
    const here = [...held].filter(g => [...standing()].some(([pt, v]) => v.g === g && SPOTS.find(s => s.id === pt)?.scene === scene));
    const rows = peers().filter(p => p.role.scene === scene).map(p => ({ p, x: guildOf(p.role) })).filter(({ x }) => x && here.includes(x.g));
    if (rows.length) send(ws, S.TAGS, w => { w.u16(rows.length); for (const { p, x } of rows) w.u32(p.role.id).str(x.g.name || '').u8(level(x.g)); });
  }
  // The flag hour opening or closing.
  function tick(ws) {
    if (!ws.role || ws.flagHour === undefined) return;
    const open = isOpen();
    if (open !== ws.flagHour) { ws.flagHour = open; send(ws, S.HOUR, w => w.u8(open ? 1 : 0)); }
  }
  function handle(ws, id, b) {
    if (!Object.values(C).includes(id)) return false;
    if (id === C.LIST) list(ws);
    else if (id === C.PUT) { if (b.length === 4) put(ws, b.readInt32BE(0)); }
    else if (id === C.RENAME) { if (b.length >= 2 && b.readUInt16BE(0) + 2 === b.length) rename(ws, b.subarray(2).toString('utf8')); }
    else if (id === C.IMAGE) { if (b.length === 1) setImage(ws, b[0]); }
    return true;
  }
  return { handle, login, tick, info, image, isOpen, standing };
};
module.exports.SIZES = { 1050: 0, 1051: 4, 1053: 1 };
module.exports.SPOTS = SPOTS;
module.exports.COST = COST;
