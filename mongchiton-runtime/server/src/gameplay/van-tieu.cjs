// Vận tiêu cá nhân and bang hội (docs/FEATURE-BACKLOG.md E8a, E8b, E8c). Client build 7c1bebf98598: enums kt/zt and readers an, sn, pn,
// cn, dn in chunk-NIOVY62M; store Tk, NPC rows oq and windows bn (carts) / wn (prize) / Sn (bar) in main.js
// partytask plugin. The windows open only for guild members and only after S1063 has arrived.
//   C1040 Carts u8 kind -> S1060 Carts: u8 kind, u8 n x (u8 enable, i32 id, str name, i32 hp, i32 recover,
//         i32 speed, i32 punish, u8 m x (i32 scene, u16 level, str name) route, u16 need level, f64 deposit,
//         i32 need cống hiến, i32 reward cống hiến, f64 exp, i32 chân khí, f64 copper, goods), u8 times, u8 vll
//   C1041 Accept u8 kind, i32 cart, i32 destination scene -> S1069 Result op 1
//   C1044 Reward (empty; the "giao tiêu" row at the end NPC) -> S1065 Reward: i32 cống hiến, f64 exp,
//         i32 chân khí, f64 copper, goods, u8 vll; the prize window makes the player pick one goods item
//   C1045 Deliver i32 item -> S1069 Result op 2;  C1046 Cancel -> S1069 Result op 3
//   S1063 State: u8 type (0 none, 1 self, 2 guild), u8 status (0, 10 arrived, 13 failed), i32 end NPC,
//         i32 destination, i32 seconds left, u8 can take self, u8 can take guild, i32 cart, u8 can receive,
//         u8 owner, NPC ref end, NPC ref accept (ref = i32 id, str name, i32 scene, str scene name, i16 x, i16 y)
//   Guild run (kind 2; the "guild" tab shows only for the guild leader, rank 1): the leader's C1041 kind 2 sends
//         every online member S1061 Invite: str leader, i32 destination, f64 exp, i32 chân khí, f64 copper,
//         goods, u16 seconds (the window counts down and answers no when closed); C1042 InviteAnswer u8 yes.
//         A member who says yes while busy gets S1062 Confirm u8 (1 "Hiện đang trong trạng thái vận tiêu cá
//         nhân / Xác nhận hủy nhiệm vụ vận tiêu cá nhân lần này / Có tham gia ... không", else "Hiện đang trong
//         phó bản / Xác nhận rời khỏi phó bản / Có tham gia ... lần nầy không"), answered by C1043 Switch u8
//         (1 give the other up and join). S1064 Teleport u8 ok, u8 seconds starts the client's 5-second
//         countdown (main.js git = 5) before the member is moved.
//   Cart upgrade (the leader's "Nâng Tiêu Xa" tab): C1047 UpgradeInfo (empty) -> S1067 u8 n x (u8 enable, i32 id,
//         str nick, str name, i32 hp, i32 recover, i32 speed, f64 copper, items) - the tab selects the last enabled
//         row and shows a row's copper / items as the upgrade cost; C1049 Upgrade (empty) -> Result op 4;
//         C1048 Rename i32 cart, str name (2-12 letters, client-checked) -> Result op 5; both refresh the tab.
//   S1066 Bar: u8 state (0 away from the cart: u16 minutes, u16 range, i16 x, i16 y, i32 scene, i32 seconds;
//         1 done; 2 failed).  goods = u8 n x (i32 item, i32 count, str name, i32 icon)
// Recorded (resolved-data/van-tieu/evidence.json): the idle S1063 at login and on every scene load, with the
// accept NPC Hàn Nã Sơn 1643 (Tương Dương 20002, 139,77); the role has no guild, so nothing else was seen.
// Sourced from the recorded Trợ Chiến Vận tiêu panel (S50622, tro-chien-panels.cjs): 2 runs a day and a
// deposit of 18000 copper (the first cart's; the Nhật Trình row "Áp tiêu cá nhân" also counts 2).
// LOCAL: the cart table, routes, end NPCs, the other prices and the rewards below; 30 minutes per run (the
// client text "đưa Tiêu Xa đến điểm đến trong 30 phút"); the deposit comes back on delivery and is lost on
// failure ("Vận tiêu thất bại sẽ không trả lại phí đã nộp"); there is no cart entity yet, so the run counts
// as arrived once the role stands near the end NPC and the "away from the cart" bar is never sent.
// The three destinations are the client's own escort routes (chunk-NIOVY62M Z: 20005, 20013, 20015, with the
// invite window's route art); the end NPCs on them are LOCAL picks from the scene data.
// Guild runs, LOCAL: one a day per guild, taken by the leader with the leader's deposit; each member who joins
// is moved beside the leader 5 s after S1064, shares the leader's end NPC and deadline (S1063 type 2, owner 0)
// and hands in for the same prize; the leader cancelling ends the members' runs. Flags (E8d) are not served.
// Cart names: the nine "Tiêu Xa ..." models of the operator-supplied play.volamcm.com reference pack
// (resolved-data/volamcm/monster-models.json, avatars 777804-777812), taken in avatar order as cart ids 1-9 to
// match the client's nine cart arts (yunbiao / shengji 1-9); that order is an inference. The server texts for
// upgrades and renames are that pack's notice table (1564-1582: the guild stock pays, "Bang không đủ đồng /
// [$0] để nâng cấp Tiêu Xa"). LOCAL: the guild cart starts at id 1 and climbs to 9; each level's stats,
// rewards, deposit and upgrade cost (copper and the four tokens from the guild stock) are the formulas below.
const C = { CARTS: 1040, ACCEPT: 1041, ANSWER: 1042, SWITCH: 1043, REWARD: 1044, DELIVER: 1045, CANCEL: 1046, UPGRADE_INFO: 1047, RENAME: 1048, UPGRADE: 1049 };
const S = { CARTS: 1060, INVITE: 1061, CONFIRM: 1062, STATE: 1063, TELEPORT: 1064, REWARD: 1065, BAR: 1066, UPGRADE_INFO: 1067, RESULT: 1069 };
const MAX_CART = 9;
const SELF = 1, GUILD = 2, ARRIVED = 10, FAILED = 13, LEADER = 1;
const INVITE_SECONDS = 60, GUILD_TIMES = 1; // LOCAL
const TELEPORT_SECONDS = 5; // the client's countdown (main.js git)
const ACCEPT_NPC = { id: 1643, name: 'Hàn Nã Sơn', scene: 20002, x: 139, y: 77 }; // recorded
const TIMES = 2, LIMIT = 30 * 60, NEAR = 12, ARRIVE = 6; // LOCAL (limit from the client text)
// LOCAL routes: one destination NPC per scene (scene data); the line level gates the destination.
const ROUTES = [
  { scene: 20005, level: 30, npc: { id: 1255, name: 'Dương Quá', x: 129, y: 25 } },
  { scene: 20013, level: 35, npc: { id: 1440, name: 'Khâu Xứ Cơ', x: 50, y: 129 } },
  { scene: 20015, level: 40, npc: { id: 1480, name: 'Kim Mãn Sơn', x: 23, y: 88 } },
];
const GOODS = [2031, 2032, 2033, 2034]; // the four guild tokens; the prize window picks one (LOCAL)
const CART_NAMES = ['Tiêu Xa Viêm Báo', 'Tiêu Xa Xích Thố', 'Tiêu Xa Sư Tử', 'Tiêu Xa Đích Lô', 'Tiêu Xa Kỳ Lân',
  'Tiêu Xa Sát Lang', 'Tiêu Xa Thánh Hổ', 'Tiêu Xa Hắc Mã', 'Tiêu Xa Kim Ngưu']; // reference pack, avatar order
const TOKENS = [2032, 2031, 2033, 2034]; // Bạch Hổ, Thanh Long, Chu Tước, Huyền Vũ (the notice table's order)
// The guild cart at level n (LOCAL formulas); n - 1 x 1,000,000 copper and 10 of each token to reach level n.
const guildCart = n => ({ id: n, name: CART_NAMES[n - 1], hp: 1000 * n, recover: 10 * n, speed: 100, punish: 10 * n, level: 30,
  deposit: 18000 * n, gong: 10 * n, exp: 30000 * n, qi: 300 * n, copper: 45000 * n,
  cost: n > 1 ? { copper: 1000000 * (n - 1), tokens: TOKENS.map(id => [id, 10 * (n - 1)]) } : { copper: 0, tokens: [] } });
// LOCAL self carts: the first three cart ids (art res/data/mc/biaoche/yunbiao/<id>.swf) and their names.
const CARTS = [
  { id: 1, name: CART_NAMES[0], hp: 1000, recover: 10, speed: 100, punish: 10, level: 30, deposit: 18000, gong: 10, exp: 20000, qi: 200, copper: 30000 },
  { id: 2, name: CART_NAMES[1], hp: 2000, recover: 20, speed: 100, punish: 20, level: 40, deposit: 50000, gong: 20, exp: 50000, qi: 500, copper: 75000 },
  { id: 3, name: CART_NAMES[2], hp: 4000, recover: 40, speed: 100, punish: 40, level: 50, deposit: 100000, gong: 40, exp: 100000, qi: 1000, copper: 150000 },
];

module.exports = function vanTieu({ send, save, notice = () => {}, scenes = new Map(), inGuild = () => false,
  member = () => null, guildOf = () => null, online = () => null, warp = () => {}, inDungeon = () => false, exitDungeon = () => {},
  item = () => null, reward = () => 0, grant = () => true, changed = () => {}, now = Date.now }) {
  const invites = new Map(); // member role id -> { leader, until, busy }
  const sceneName = id => scenes.get(id)?.name || '';
  const day = t => new Date(t).toDateString();
  function state(r) {
    const v = (r.vanTieu ||= { day: '', used: 0, run: null });
    const d = day(now());
    if (v.day !== d) Object.assign(v, { day: d, used: 0 });
    return v;
  }
  const left = run => Math.max(0, Math.ceil((run.until - now()) / 1000));
  const canSelf = r => inGuild(r) && state(r).used < TIMES && r.level >= CARTS[0].level;
  const guildLeft = g => (g.vanTieu?.day === day(now()) ? Math.max(0, GUILD_TIMES - g.vanTieu.used) : GUILD_TIMES);
  const leaderOf = r => { const x = guildOf(r); return x && x.m.rank === LEADER ? x.g : null; };
  const cartOf = g => (g.vanTieuCart ||= { level: 1, nick: '' });
  const guildCartOf = g => { const c = guildCart(cartOf(g).level); return { ...c, name: cartOf(g).nick || c.name }; };
  const canGuild = r => { const g = leaderOf(r); return !!g && guildLeft(g) > 0 && r.level >= CARTS[0].level; };
  const ref = (w, n, scene) => n ? w.i32(n.id).str(n.name).i32(scene).str(sceneName(scene)).i16(n.x).i16(n.y)
    : w.i32(0).str('').i32(0).str('').i16(0).i16(0);
  const goods = (w, ids) => { w.u8(ids.length); for (const id of ids) { const d = item(id) || {}; w.i32(id).i32(1).str(d.name || '').i32(d.icon || 0); } return w; };
  const route = scene => ROUTES.find(x => x.scene === scene);

  function pushState(ws) {
    const r = ws.role, v = state(r), run = v.run;
    send(ws, S.STATE, w => {
      if (!run) w.u8(0).u8(0).i32(0).i32(0).i32(0).u8(canSelf(r) ? 1 : 0).u8(canGuild(r) ? 1 : 0).i32(0).u8(0).u8(0);
      else w.u8(run.type || SELF).u8(run.status).i32(route(run.dest).npc.id).i32(run.dest).i32(left(run)).u8(0).u8(0)
        .i32(run.cart).u8(run.status === ARRIVED ? 1 : 0).u8(run.leader ? 0 : 1);
      ref(w, run && route(run.dest).npc, run ? run.dest : 0);
      ref(w, ACCEPT_NPC, ACCEPT_NPC.scene);
    });
  }
  const result = (ws, op, ok) => send(ws, S.RESULT, w => w.u8(op).u8(ok ? 1 : 0));
  const fail = (ws, op, text) => { notice(ws, text); result(ws, op, false); return true; };
  const near = (r, scene, x, y, d) => r.scene === scene && Math.abs(r.x - x) <= d && Math.abs(r.y - y) <= d;

  function carts(ws, kind) {
    const g = kind === GUILD ? leaderOf(ws.role) : null;
    const list = kind === SELF ? CARTS : g ? [guildCartOf(g)] : [];
    send(ws, S.CARTS, w => {
      w.u8(kind).u8(list.length);
      for (const c of list) {
        w.u8(ws.role.level >= c.level ? 1 : 0).i32(c.id).str(c.name).i32(c.hp).i32(c.recover).i32(c.speed).i32(c.punish);
        w.u8(ROUTES.length); for (const x of ROUTES) w.i32(x.scene).u16(x.level).str(sceneName(x.scene));
        w.u16(c.level).f64(c.deposit).i32(0).i32(c.gong).f64(c.exp).i32(c.qi).f64(c.copper);
        goods(w, GOODS);
      }
      w.u8(kind === SELF ? Math.max(0, TIMES - state(ws.role).used) : g ? guildLeft(g) : 0).u8(0);
    });
  }

  function accept(ws, kind, cartId, dest) {
    const r = ws.role, v = state(r), line = route(dest);
    const gc = kind === GUILD && leaderOf(r) ? guildCartOf(leaderOf(r)) : null;
    const c = kind === GUILD ? (gc && gc.id === cartId ? gc : null) : CARTS.find(x => x.id === cartId);
    if (kind !== SELF && kind !== GUILD) return fail(ws, 1, 'Loại vận tiêu không hợp lệ.');
    if (v.run) return fail(ws, 1, 'Hiện đang trong trạng thái vận tiêu cá nhân');
    if (!inGuild(r)) return fail(ws, 1, 'Cần gia nhập bang hội mới nhận được Vận tiêu.');
    const g = kind === GUILD ? leaderOf(r) : null;
    if (kind === GUILD && !g) return fail(ws, 1, 'Chỉ bang chủ mới nhận được Vận tiêu bang hội.');
    if (kind === SELF ? v.used >= TIMES : guildLeft(g) <= 0) return fail(ws, 1, 'Hôm nay đã hết lượt vận tiêu.');
    if (!near(r, ACCEPT_NPC.scene, ACCEPT_NPC.x, ACCEPT_NPC.y, NEAR)) return fail(ws, 1, 'Hãy đến gặp Tổng Tiêu Đầu Hàn Nã Sơn ở Tương Dương.');
    if (!c || !line) return fail(ws, 1, 'Tiêu Xa hoặc điểm đến không hợp lệ.');
    if (r.level < c.level || r.level < line.level) return fail(ws, 1, 'Cấp chưa đủ.');
    if ((r.copper || 0) < c.deposit) return fail(ws, 1, 'Không đủ đồng để nộp tiền bảo đảm.');
    r.copper -= c.deposit;
    if (kind === SELF) v.used++;
    else g.vanTieu = { day: day(now()), used: GUILD_TIMES - guildLeft(g) + 1 };
    v.run = { type: kind, cart: c.id, dest, deposit: c.deposit, status: 0, until: now() + LIMIT * 1000 };
    if (kind === GUILD) v.run.prize = { gong: c.gong, exp: c.exp, qi: c.qi, copper: c.copper };
    save(); changed(ws);
    result(ws, 1, true);
    pushState(ws);
    notice(ws, `Đã nhận Vận tiêu${kind === GUILD ? ' bang hội' : ''}: đưa ${c.name} đến ${line.npc.name} (${sceneName(dest)}) trong 30 phút.`);
    if (kind === GUILD) invite(ws, g, c, dest);
    return true;
  }

  // The leader's guild run: ask every online member to join.
  function invite(ws, g, c, dest) {
    const until = now() + INVITE_SECONDS * 1000;
    for (const m of g.members) {
      if (m.id === ws.role.id) continue;
      const peer = online(m.id);
      if (!peer?.role) continue;
      invites.set(m.id, { leader: ws.role.id, until, busy: 0 });
      send(peer, S.INVITE, w => { w.str(ws.role.name || '').i32(dest).f64(c.exp).i32(c.qi).f64(c.copper); goods(w, GOODS); w.u16(INVITE_SECONDS); });
    }
  }
  // The leader's run behind an invite, if it is still open.
  function inviter(r) {
    const inv = invites.get(r.id);
    if (!inv || now() > inv.until) { invites.delete(r.id); return null; }
    const lead = online(inv.leader), run = lead?.role?.vanTieu?.run;
    if (!run || run.type !== GUILD || run.leader || run.status) { invites.delete(r.id); return null; }
    return { inv, lead, run };
  }
  function answer(ws, yes) {
    const r = ws.role, x = inviter(r);
    if (!x) return;
    if (!yes) { invites.delete(r.id); return; }
    const busy = state(r).run ? 1 : inDungeon(ws) ? 2 : 0;
    if (busy) { x.inv.busy = busy; send(ws, S.CONFIRM, w => w.u8(busy)); return; }
    join(ws, x);
  }
  function switchTo(ws, yes) {
    const r = ws.role, x = inviter(r);
    if (!x || !x.inv.busy) return;
    if (!yes) { invites.delete(r.id); return; }
    if (x.inv.busy === 1 && state(r).run) { state(r).run = null; result(ws, 3, true); }
    if (x.inv.busy === 2 && inDungeon(ws)) exitDungeon(ws);
    join(ws, x);
  }
  function join(ws, { lead, run }) {
    const r = ws.role;
    invites.delete(r.id);
    if (state(r).run) return;
    state(r).run = { type: GUILD, cart: run.cart, dest: run.dest, deposit: 0, status: 0, until: run.until, leader: lead.role.id, prize: run.prize,
      moveAt: now() + TELEPORT_SECONDS * 1000 };
    save();
    send(ws, S.TELEPORT, w => w.u8(1).u8(TELEPORT_SECONDS));
    pushState(ws);
    notice(lead, `${r.name} đã nhận NV Vận tiêu BH`);
  }

  const prize = run => run.prize || CARTS.find(x => x.id === run.cart);

  // The leader's "Nâng Tiêu Xa" tab: the nine levels, the guild's own up to its level.
  function upgradeInfo(ws) {
    const g = leaderOf(ws.role);
    if (!g) { notice(ws, 'Bang chủ mới được xem và nâng cấp Tiêu Xa'); return; }
    const cur = cartOf(g);
    send(ws, S.UPGRADE_INFO, w => {
      w.u8(MAX_CART);
      for (let n = 1; n <= MAX_CART; n++) {
        const c = guildCart(n), nick = n === cur.level ? cur.nick : '';
        w.u8(n <= cur.level ? 1 : 0).i32(n).str(nick).str(c.name).i32(c.hp).i32(c.recover).i32(c.speed).f64(c.cost.copper);
        w.u8(c.cost.tokens.length);
        for (const [id, count] of c.cost.tokens) { const d = item(id) || {}; w.i32(id).i32(count).str(d.name || '').i32(d.icon || 0); }
      }
    });
  }
  // C1049: the next level, paid from the guild stock.
  function upgrade(ws) {
    const g = leaderOf(ws.role);
    if (!g) return fail(ws, 4, 'Bang chủ mới được xem và nâng cấp Tiêu Xa');
    const cur = cartOf(g);
    if (cur.level >= MAX_CART) return fail(ws, 4, 'Tiêu Xa đã nâng đến cấp tối đa.');
    const cost = guildCart(cur.level + 1).cost;
    if ((g.copper || 0) < cost.copper) return fail(ws, 4, 'Bang không đủ đồng để nâng cấp Tiêu Xa');
    const short = cost.tokens.find(([id, n]) => (g.tokens?.[id] || 0) < n);
    if (short) return fail(ws, 4, `Bang không đủ [${item(short[0])?.name || short[0]}] để nâng cấp Tiêu Xa`);
    g.copper -= cost.copper;
    for (const [id, n] of cost.tokens) g.tokens[id] -= n;
    cur.level++; cur.nick = '';
    save();
    notice(ws, 'Nâng cấp Tiêu Xa thành công');
    result(ws, 4, true);
    return true;
  }
  // C1048: the guild cart's own name (the client asks 2-12 letters).
  function rename(ws, cart, name) {
    const g = leaderOf(ws.role), n = name.trim().normalize('NFC'), len = [...n].length;
    if (!g) return fail(ws, 5, 'Bang chủ mới được xem và nâng cấp Tiêu Xa');
    if (cart !== cartOf(g).level) return fail(ws, 5, 'Tiêu Xa không tồn tại');
    if (len < 2 || len > 12 || !/^[\p{L}\p{N} ]+$/u.test(n)) return fail(ws, 5, 'Tên Tiêu Xa có từ ngữ không hợp lệ, hãy nhập lại');
    cartOf(g).nick = n;
    save();
    notice(ws, 'Sửa tên Tiêu Xa thành công');
    result(ws, 5, true);
    return true;
  }

  function handle(ws, id, b) {
    if (!Object.values(C).includes(id)) return false;
    const r = ws.role, v = state(r), run = v.run;
    if (id === C.CARTS) { if (b.length === 1) carts(ws, b[0]); return true; }
    if (id === C.ACCEPT) { if (b.length === 9) accept(ws, b[0], b.readInt32BE(1), b.readInt32BE(5)); return true; }
    if (id === C.ANSWER) { if (b.length === 1) answer(ws, b[0] === 1); return true; }
    if (id === C.UPGRADE_INFO) { upgradeInfo(ws); return true; }
    if (id === C.UPGRADE) { upgrade(ws); return true; }
    if (id === C.RENAME) { if (b.length >= 6 && b.readUInt16BE(4) + 6 === b.length) rename(ws, b.readInt32BE(0), b.subarray(6).toString('utf8')); return true; }
    if (id === C.SWITCH) { if (b.length === 1) switchTo(ws, b[0] === 1); return true; }
    if (id === C.REWARD) {
      if (!run) return true;
      tick(ws);
      if (run.status !== ARRIVED) { notice(ws, run.status === FAILED ? 'Nhiệm vụ vận tiêu lần này thất bại, xin hủy nhiệm vụ trước rồi nhận lại.' : 'Tiêu Xa chưa đến đích.'); return true; }
      const c = prize(run);
      send(ws, S.REWARD, w => { w.i32(c.gong).f64(c.exp).i32(c.qi).f64(c.copper); goods(w, GOODS); w.u8(0); });
      return true;
    }
    if (id === C.DELIVER) { if (b.length === 4) deliver(ws, b.readInt32BE(0)); return true; }
    if (id === C.CANCEL) {
      if (!run) return true;
      v.run = null; save();
      result(ws, 3, true);
      pushState(ws);
      if (run.type === GUILD && !run.leader) dropMembers(r.id);
      return true;
    }
  }

  // The leader gave the guild run up: the members' runs end too.
  function dropMembers(leaderId) {
    for (const [id, inv] of invites) if (inv.leader === leaderId) invites.delete(id);
    const g = guildOf({ id: leaderId })?.g;
    for (const m of g?.members || []) {
      const peer = online(m.id), run = peer?.role?.vanTieu?.run;
      if (!run || run.leader !== leaderId) continue;
      peer.role.vanTieu.run = null; save();
      result(peer, 3, true); pushState(peer);
      notice(peer, 'Bang chủ đã hủy nhiệm vụ Vận tiêu bang hội.');
    }
  }

  // Hand the cart in at the end NPC; returns the cart's prize, or null when refused.
  function deliver(ws, pick) {
    const r = ws.role, v = state(r), run = v.run;
    if (!run || run.status !== ARRIVED || !GOODS.includes(pick)) { fail(ws, 2, 'Không thể giao tiêu.'); return null; }
    const c = prize(run);
    if (!grant(r, pick, 1)) { fail(ws, 2, 'Túi đồ đã đầy.'); return null; }
    const levels = reward(r, c.exp, c.copper + run.deposit);
    if (r.zhenqi) r.zhenqi.now = Math.min(r.zhenqi.max, r.zhenqi.now + c.qi);
    const m = member(r); if (m) m.gong = (m.gong || 0) + c.gong;
    v.run = null; save(); changed(ws);
    result(ws, 2, true);
    pushState(ws);
    notice(ws, `Giao tiêu thành công: +${c.exp} EXP, +${c.copper} đồng, +${c.qi} chân khí, +${c.gong} cống hiến; hoàn ${run.deposit} đồng bảo đảm.${levels ? ` Đạt cấp ${r.level}!` : ''}`);
    return c;
  }

  // For the Trợ Chiến Vận tiêu helper (tro-chien.cjs, tro-chien-panels.cjs).
  const escort = {
    info(ws) {
      const r = ws.role, guild = inGuild(r), first = CARTS[0];
      return { guild, canUse: guild && r.level >= first.level, timesLeft: Math.max(0, TIMES - state(r).used), copperCost: first.deposit,
        gong: member(r)?.gong || 0,
        carts: guild ? CARTS.map(c => ({ id: c.id, name: c.name, learn: r.level >= c.level, hp: c.hp, speed: c.speed, deposit: c.deposit,
          dests: ROUTES.map(x => ({ scene: x.scene, name: sceneName(x.scene), level: x.level })),
          rewards: GOODS.map(id => ({ id, name: item(id)?.name || '', count: 1 })) })) : [] };
    },
    accept(ws, cart, dest) { accept(ws, SELF, cart, dest); return !!state(ws.role).run; },
    run: r => state(r).run,
    deliver,
    npc: dest => route(dest)?.npc || null,
    acceptNpc: ACCEPT_NPC,
  };

  // Arrival near the end NPC and the 30-minute limit; a member who joined a guild run is moved after the countdown.
  function tick(ws) {
    const r = ws.role, run = r?.vanTieu?.run;
    if (!run || run.status) return;
    if (run.moveAt && now() >= run.moveAt) {
      run.moveAt = 0;
      // Only to a leader who still runs this guild escort in the open world (not inside a dungeon copy).
      const lws = online(run.leader), lr = lws?.role, lrun = lr?.vanTieu?.run;
      if (lr && !lws.place && !ws.place && lrun?.type === GUILD && !lrun.status && lr.id === run.leader) warp(ws, lr.scene, lr.x, lr.y);
      save();
      return;
    }
    const npc = route(run.dest)?.npc;
    if (npc && near(r, run.dest, npc.x, npc.y, ARRIVE) && left(run) > 0) {
      run.status = ARRIVED; save(); pushState(ws); send(ws, S.BAR, w => w.u8(1));
    } else if (left(run) <= 0) {
      run.status = FAILED; save(); pushState(ws); send(ws, S.BAR, w => w.u8(2));
    }
  }

  return { handle, tick, login: pushState, state, escort };
};
module.exports.SIZES = { 1040: 1, 1041: 9, 1042: 1, 1043: 1, 1044: 0, 1045: 4, 1046: 0, 1047: 0, 1049: 0 };
module.exports.CART_NAMES = CART_NAMES;
module.exports.guildCart = guildCart;
module.exports.CARTS = CARTS;
module.exports.ROUTES = ROUTES;
module.exports.GOODS = GOODS;
module.exports.TIMES = TIMES;
