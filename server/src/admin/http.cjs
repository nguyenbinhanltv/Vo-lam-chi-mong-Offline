// Admin panel: the page at /admin/ and its JSON API at /admin-api/*.
// - Disabled (404) unless ADMIN_TOKEN is set to at least 16 characters, or ADMIN_LOCAL=1.
// - Only loopback clients by default: the site is plain HTTP, so the token must not cross the
//   network. Behind nginx, the client is X-Real-IP. Remote use: SSH tunnel, or ADMIN_REMOTE=1.
// - Requests carry the token in "X-VLCM-Admin-Token: <ADMIN_TOKEN>" (the page) or "Authorization: Bearer
//   <ADMIN_TOKEN>" (scripts); 10 failures per IP per 15 minutes → 429. The page leaves Authorization alone so
//   an ingress can put HTTP basic auth in front of /admin and /admin-api (deploy/k8s/ingress-admin.yaml).
// - ADMIN_TOKENS names several tokens, each with a role (admin, gm, support) that the API checks per route:
//   "name:role:token,name:role:token". ADMIN_TOKEN alone is one token named "admin" with the admin role.
// - ADMIN_LOCAL=1 (run.sh / run.bat): no token, admin role. Ignored together with ADMIN_REMOTE=1. Without a
//   secret, the browser is the attack surface, so the Host must be localhost (DNS rebinding).
// - Every API request needs the X-VLCM-Admin header: a cross-site page cannot add it without a
//   CORS preflight, which this server never grants (CSRF).
// Edits run in this process on the live role objects, so they never race the checkpoint writer.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Limiter } = require('../auth/limiter.cjs');
const { hashPassword, validPassword, PASSWORD_MIN, PASSWORD_MAX } = require('../auth/accounts.cjs');
const { requiredExp, MAX_LEVEL } = require('../gameplay/progression.cjs');
const { itemDefinitions } = require('../gameplay/inventory.cjs');
const skills = require('../../data/skills.json');
const mountModels = require('../../data/mount-models.json');
const growth = require('../gameplay/mount-growth.cjs');
const { definitions: titleDefinitions, holders: titleHolders } = require('../gameplay/titles.cjs');
const meridianCfg = require('../../data/meridian.json');
const itemBuffRules = require('../gameplay/item-buffs.cjs');
const { ACTIONS, UNDO, UNDOABLE, UNDO_WINDOW_MS, undoCapture, undoRecord, AdminError, int, TRAINING_STANCES, upgradeItems, kungfuSummary, POINT_NAMES, HEAD_MIN, HEAD_MAX, GUILD_RANKS, taskDefinitions, gearSets, TEST_PRESETS } = require('./actions.cjs');
const { grantable, SKILL_GROUPS } = require('./vip.cjs');
const createAudit = require('./audit.cjs');
const { snapshot, diff } = createAudit;

const PAGE = path.join(__dirname, '../../public/admin.html');
const JS_DIR = path.join(__dirname, '../../public/admin/js');
const MIN_TOKEN = 16;
const LOOPBACK = /^(::ffff:)?127\.\d+\.\d+\.\d+$|^::1$/;
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/i;
const HEADER = 'x-vlcm-admin';
// Scripts come only from /admin/js/ (no inline script); style attributes stay allowed for the DOM builder.
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'";
const TOKEN_HEADER = 'x-vlcm-admin-token';
const RELOGIN_NOTICE = 'Nhân vật vừa được quản trị viên cập nhật. Vui lòng vào lại game.';
const digest = s => crypto.createHash('sha256').update(String(s)).digest();
const skillById = new Map(skills.map(s => [s.id, s]));
const itemById = new Map(itemDefinitions.map(d => [d.id, d]));
// Icon URL (every catalog item has its small icon in the mirror) and the client's quality colour.
const itemAssets = require('../data/items.cjs');
const itemLook = d => ({ iconUrl: itemAssets.iconUrl(d), color: d?.quality ? itemAssets.assets.qualityColors[d.quality] : '' });

// Roles of an admin token and what each may do. `read` covers every GET except exports; `support` is
// kicking and teleporting; `edit` every other character edit; `account` passwords, locks, creating and
// deleting characters. Bulk runs and undo need their own permission on top of the action's.
const ROLES = {
  admin: { label: 'Quản trị', perms: ['read', 'export', 'support', 'edit', 'bulk', 'undo', 'account'] },
  gm: { label: 'Điều hành', perms: ['read', 'export', 'support', 'edit', 'bulk', 'undo'] },
  support: { label: 'Hỗ trợ', perms: ['read', 'support'] },
};
const PERM_LABELS = { read: 'xem', export: 'xuất dữ liệu', support: 'hỗ trợ người chơi', edit: 'sửa nhân vật', bulk: 'thao tác hàng loạt', undo: 'hoàn tác', account: 'quản lý tài khoản' };
const permissionFor = action =>
  action === 'kick' || action === 'teleport' ? 'support'
    : ['password', 'account-lock', 'delete', 'role-create'].includes(action) ? 'account' : 'edit';
// "name:role:token" entries, comma separated. Bad entries are reported and skipped, never half-trusted.
function parseTokens(text, warn = () => {}) {
  const out = [];
  for (const raw of String(text || '').split(',').map(v => v.trim()).filter(Boolean)) {
    const [name, role, ...rest] = raw.split(':'), secret = rest.join(':');
    if (!/^[\p{L}\p{N}._-]{1,32}$/u.test(name || '') || !ROLES[role] || secret.length < MIN_TOKEN) {
      warn(`ADMIN_TOKENS: bỏ qua mục "${String(name || '').slice(0, 32)}" (cần tên:vai-trò:mã, vai trò admin|gm|support, mã từ ${MIN_TOKEN} ký tự)`);
      continue;
    }
    if (out.some(t => t.name === name)) { warn(`ADMIN_TOKENS: tên "${name}" bị trùng, bỏ qua mục sau`); continue; }
    out.push({ name, role, digest: digest(secret) });
  }
  return out;
}
// Search ignores case and Vietnamese diacritics: "doan du" finds "Đoàn Dự".
const fold = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const BULK_MAX = 500;
const BULK_EXTRA = new Set(['kick', 'teleport']);
// CSV for Excel: UTF-8 BOM so Vietnamese text survives, CRLF rows, quoted fields, and text that Excel
// would run as a formula (player names are input) prefixed with an apostrophe.
function csv(header, rows, sep = ',') {
  const cell = v => {
    if (v === null || v === undefined) return '';
    let t = typeof v === 'string' ? v : typeof v === 'object' ? JSON.stringify(v) : String(v);
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(t)) t = "'" + t;
    return t.includes(sep) || /["\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return '\uFEFF' + [header, ...rows].map(row => row.map(cell).join(sep)).join('\r\n') + '\r\n';
}

module.exports = function createAdmin({
  token, tokens = '', allowRemote = false, local = false, roles, save, flush, init, grant, online, refresh, kick, notice,
  transfer, landing, scenes, accounts, createRole, removeRole, log = console.log, bugReports = () => [],
  auditFile = process.env.ADMIN_AUDIT_FILE || '', audit = createAudit({ file: auditFile, undoWindowMs: UNDO_WINDOW_MS }), health = () => null,
}) {
  const open = local === true && !allowRemote;
  const hasToken = typeof token === 'string' && token.length >= MIN_TOKEN;
  const tokenList = [...(hasToken ? [{ name: 'admin', role: 'admin', digest: digest(token) }] : []), ...parseTokens(tokens, log)];
  const enabled = open || tokenList.length > 0;
  const failures = new Limiter({ limit: 10, windowMs: 15 * 60 * 1000 });

  const catalog = {
    maxLevel: MAX_LEVEL,
    items: itemDefinitions.map(d => ({ id: d.id, name: d.name, kind: d.kind ?? 1, position: d.position || 0, stack: d.stack || 99, limitGrade: d.limitGrade ?? 1, icon: d.iconBig ?? d.icon, ...itemLook(d) })),
    skills: skills.map(s => ({ id: s.id, name: s.name, party: s.party, tab: s.tab })),
    skillGroups: SKILL_GROUPS.map(g => ({ key: g.key, name: g.name, tabs: g.tabs })),
    upgradeItems: upgradeItems.map(d => d.id),
    gearSets: [...gearSets.values()].map(s => ({ key: s.key, name: s.name, slots: s.rows.length })),
    testPresets: TEST_PRESETS.map(p => ({ key: p.key, name: p.name, level: p.level, note: p.note, items: p.items().filter(id => itemById.has(id)).length })),
    titles: titleDefinitions.map(d => ({ id: d.id, name: d.name, kind: d.value ? 'ranked' : d.earned ? 'earned' : 'granted' })),
    pointNames: POINT_NAMES,
    head: { min: HEAD_MIN, max: HEAD_MAX },
    guildRanks: GUILD_RANKS,
    tasks: taskDefinitions.map(d => ({ id: d.id, name: d.name, level: d.level, objectives: d.objectives.length })),
    buffs: Object.entries(itemBuffRules.rules).map(([id, rule]) => ({
      id: Number(id), name: itemById.get(Number(id))?.name || `#${id}`, duration: rule.duration,
    })),
    mounts: Object.entries(mountModels).map(([id, [name]]) => ({ id: Number(id), name })),
    mountSlotMax: growth.rules.maxSlots,
    mountGrade: growth.rules.maxGrade,
    trainingStances: TRAINING_STANCES,
    longChauMax: meridianCfg.longChauMax,
    scenes: [...scenes.values()].map(s => ({ id: s.id, name: s.name })).sort((a, b) => a.id - b.id),
  };

  function summary(r) {
    return { id: r.id, name: r.name, account: r.account, party: r.party, level: r.level || 1, scene: r.scene, online: !!online(r), vipTitle: r.vipTitle === true };
  }
  // `known` is false for an id the item catalog lacks: the client gets no definition for it and draws
  // its slot empty while still counting it. A count that is not positive is never drawn either.
  function itemRow(it) {
    const d = itemById.get(it.id);
    return { slot: it.slot, id: it.id, count: Number.isFinite(it.count) ? it.count : 1, known: !!d, name: d?.name || `#${it.id}`, kind: d?.kind ?? 1, position: d?.position || 0, icon: d ? d.iconBig ?? d.icon : 0, ...itemLook(d) };
  }
  // The guild this character belongs to, read the same way guild.cjs reads it.
  function guildOf(r) {
    const g = roles().map(v => v.guildData).filter(Boolean).find(g => g.members.some(m => m.id === r.id));
    if (!g) return null;
    const me = g.members.find(m => m.id === r.id);
    const leader = roles().find(v => v.id === g.members.find(m => m.rank === 1)?.id);
    return {
      id: g.id, name: g.name, notice: g.notice || '', flagName: g.flagName || '', autoJoin: g.autoJoin === true,
      members: g.members.length, copper: g.copper || 0, leader: leader?.name || '',
      rank: me.rank, title: me.title || '', gong: me.gong || 0,
    };
  }
  function detail(r) {
    init(r);
    const inv = r.inventory;
    return {
      ...summary(r),
      head: r.head, sex: r.sex,
      exp: r.exp || 0, expNext: requiredExp(r.level || 1), free: r.free, points: r.points,
      copper: r.copper, gold: r.wallet.gold, locked: r.wallet.locked || 0,
      zhenqi: r.zhenqi, sceneName: scenes.get(r.scene)?.name || '', x: r.x, y: r.y,
      pages: inv.pages,
      worn: inv.slots.filter(it => it.slot < 100).sort((a, b) => a.slot - b.slot).map(itemRow),
      bag: inv.slots.filter(it => it.slot >= 100).sort((a, b) => a.slot - b.slot).map(itemRow),
      bagIssues: {
        unknown: inv.slots.filter(it => it.slot >= 100 && !itemById.has(it.id)).length,
        empty: inv.slots.filter(it => it.slot >= 100 && Number.isFinite(it.count) && it.count <= 0).length,
      },
      skills: Object.entries(r.known).map(([id, k]) => ({ id: Number(id), level: k.level, name: skillById.get(Number(id))?.name || `#${id}` })).sort((a, b) => a.id - b.id),
      learnable: grantable(r).map(s => s.id),
      mounts: r.mounts.list.map(m => ({
        id: m.id, horseId: m.horseId, name: mountModels[m.horseId]?.[0] || `#${m.horseId}`,
        grade: m.grade, quality: m.quality, savvy: m.savvy, dream: m.dream, skillCount: (m.skills || []).length,
        riding: r.mounts.rideId === m.id, fighting: r.mounts.fightId === m.id, gear: (m.gear || []).map(itemRow),
      })),
      mountSlots: r.mounts.maxSlot,
      mountSkins: { unlocked: Object.keys(r.mounts.skins || {}).length, ride: r.mounts.rideSkin || 0, fight: r.mounts.fightSkin || 0 },
      meridian: {
        tier: r.meridian.tier, qihaiDone: r.meridian.qihai.filter(q => q.done).length, qihaiTotal: r.meridian.qihai.length,
        longChauUsed: r.meridian.longChauUsed || 0, hoThe: r.meridian.hoThe === true,
      },
      training: { stance: r.training?.dichCanKinhStance || 0 },
      kungfu: kungfuSummary(r),
      tasks: {
        active: Object.keys(r.tasks?.active || {}).map(Number),
        completed: Object.keys(r.tasks?.completed || {}).map(Number),
      },
      guild: guildOf(r),
      guilds: roles().map(v => v.guildData).filter(Boolean).map(g => ({ id: g.id, name: g.name, members: g.members.length })),
      buffs: Object.entries(r.combat?.effects || {})
        .filter(([id]) => itemBuffRules.rules[id])
        .map(([id, e]) => ({ id: Number(id), name: itemById.get(Number(id))?.name || `#${id}`, until: e.until || 0 })),
      seals: { foot: r.langbaSeals?.footUntil || 0, mount: r.langbaSeals?.mountUntil || 0, learned: !!r.known?.[58007] },
      mall: { day: r.mallPurchases?.day || '', rows: Object.keys(r.mallPurchases?.rows || {}).length },
      titleShowAll: r.titles?.showAll !== false,
      // `owned` is what the game shows (ranking, earned or granted); `granted` is the hand-out itself.
      titles: titleDefinitions.map(d => ({
        id: d.id, name: d.name,
        kind: d.value ? 'ranked' : d.earned ? 'earned' : 'granted',
        owned: titleHolders(d, roles()).has(r.id),
        granted: d.flag ? r[d.flag] === true : (r.titlesGranted || []).includes(d.id),
        hidden: (r.titles?.hidden || []).includes(d.id),
      })),
    };
  }

  function bearer(req) {
    const own = req.headers[TOKEN_HEADER];
    if (typeof own === 'string' && own) return own;
    const header = String(req.headers.authorization || '');
    return header.startsWith('Bearer ') ? header.slice(7) : '';
  }
  // The token's owner, or null. Every candidate is compared, so timing does not tell which one matched.
  function identify(given) {
    if (open) return { name: 'local', role: 'admin' };
    if (!given) return null;
    const d = digest(given);
    let found = null;
    for (const t of tokenList) if (crypto.timingSafeEqual(d, t.digest)) found = t;
    return found && { name: found.name, role: found.role };
  }
  const can = (actor, perm) => ROLES[actor.role].perms.includes(perm);
  class Forbidden extends Error {}
  function need(actor, perm) {
    if (!can(actor, perm)) throw new Forbidden(`Vai trò ${ROLES[actor.role].label} không được phép ${PERM_LABELS[perm]}.`);
  }

  async function body(req) {
    let raw = '';
    for await (const chunk of req) { raw += chunk; if (raw.length > 65536) throw new AdminError('Dữ liệu quá lớn.'); }
    if (!raw) return {};
    let b;
    try { b = JSON.parse(raw); } catch { throw new AdminError('JSON không hợp lệ.'); }
    if (!b || typeof b !== 'object' || Array.isArray(b)) throw new AdminError('JSON không hợp lệ.');
    return b;
  }

  // Runs one action on one role, persists it, then refreshes or re-logs the player if online.
  // `persist: false` leaves the flush to the caller (bulk runs flush once at the end); `spec` replaces the
  // action table entry (undo); `extra` is merged into the audit row.
  async function act(r, action, b, ip, actor, { persist = true, spec: override, extra = {} } = {}) {
    init(r);
    const ws = online(r), ctx = { roles, grant, relogin: false }, before = snapshot(r);
    const undoBefore = UNDOABLE.has(action) ? undoCapture(r) : null;
    let message;
    if (override) {
      message = override.run(r, b, ctx);
      if (!override.live) ctx.relogin = true;
    } else if (action === 'teleport') {
      const scene = int(b.scene, 1, 2 ** 31 - 1, 'Bản đồ');
      if (!scenes.has(scene)) throw new AdminError('Không có bản đồ này.');
      if (ws) { if (!ws.entity || !transfer(ws, scene)) throw new AdminError('Không dịch chuyển được lúc này (đang bay, bị khống chế hoặc chưa vào bản đồ).'); }
      else { const point = landing(scene); if (!point) throw new AdminError('Bản đồ này chưa có điểm đứng hợp lệ.'); Object.assign(r, { scene }, point); }
      message = `Đã dịch chuyển tới ${scenes.get(scene).name} (${r.x}, ${r.y}).`;
    } else if (action === 'kick') {
      if (!ws) throw new AdminError('Nhân vật không online.');
      ctx.relogin = true; message = 'Đã đưa nhân vật ra khỏi game.';
    } else if (action === 'password') {
      if (!validPassword(b.password)) throw new AdminError(`Mật khẩu cần ${PASSWORD_MIN}–${PASSWORD_MAX} ký tự.`);
      await accounts().setPassword(r.account, await hashPassword(b.password));
      message = `Đã đặt mật khẩu mới cho tài khoản ${r.account}.`;
    } else if (action === 'account-lock') {
      const store = accounts();
      if (typeof store.setLocked !== 'function') throw new AdminError('Kho tài khoản không hỗ trợ khóa.');
      const lock = b.locked !== false;
      if (lock && !await store.get(r.account)) throw new AdminError(`Tài khoản ${r.account} chưa có mật khẩu nên chưa đăng nhập được; không cần khóa.`);
      await store.setLocked(r.account, lock);
      // Locking takes a player offline: the session is dead, so the client cannot come back.
      if (lock) ctx.relogin = true;
      message = lock
        ? `Đã khóa tài khoản ${r.account}: không đăng nhập được cho tới khi mở khóa.`
        : `Đã mở khóa tài khoản ${r.account}.`;
    } else {
      const spec = ACTIONS[action];
      if (!spec) throw new AdminError('Thao tác không hợp lệ.');
      message = spec.run(r, b, ctx);
      if (!spec.live) ctx.relogin = true;
    }
    save();
    if (persist) await flush();
    const safe = { ...b }; if ('password' in safe) safe.password = '***';
    log(`[admin] ${ip} ${actor.name} ${action} role=${r.id} (${r.name}) ${JSON.stringify(safe)}`);
    const revert = undoBefore && undoRecord(undoBefore, r);
    const entry = audit.record({ ip, actor: actor.name, action, role: r.id, name: r.name, account: r.account, ok: true, message, body: b, changes: diff(before, snapshot(r)), ...(revert ? { revert } : {}), ...extra });
    if (ws && action !== 'password') {
      if (ctx.relogin) { notice(ws, RELOGIN_NOTICE); kick(ws); message += ' Người chơi đang online đã được đưa ra để vào lại game.'; }
      else if (action !== 'teleport') { refresh(ws); notice(ws, 'Nhân vật vừa được quản trị viên cập nhật.'); }
    }
    return { message, undo: entry && revert ? { id: entry.id, until: new Date(Date.parse(entry.at) + UNDO_WINDOW_MS).toISOString() } : null };
  }

  // Creates a character on an existing account, the same shape /api/role/create builds.
  async function create(b, ip, actor) {
    if (typeof createRole !== 'function') throw new AdminError('Máy chủ không hỗ trợ tạo nhân vật từ trang quản trị.');
    const account = String(b.account ?? '').trim().toLowerCase();
    if (!account) throw new AdminError('Cần tên tài khoản sở hữu nhân vật.');
    if (!roles().some(v => String(v.account).toLowerCase() === account) && !await accounts().get(account))
      throw new AdminError(`Tài khoản ${account} không tồn tại. Hãy đăng ký trước ở trang /dang-ky/.`);
    const name = String(b.name ?? '').trim();
    if (!name || name.length > 24 || [...name].some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127))
      throw new AdminError('Tên: 1–24 ký tự, không chứa ký tự điều khiển.');
    if (roles().some(v => v.name.toLowerCase() === name.toLowerCase())) throw new AdminError(`Tên "${name}" đã có nhân vật khác dùng.`);
    const role = createRole({
      account, name,
      party: int(b.party ?? 1, 1, 4, 'Phái'),
      head: int(b.head ?? 10, HEAD_MIN, HEAD_MAX, 'Kiểu đầu'),
      sex: int(b.sex ?? 0, 0, 1, 'Giới tính'),
    });
    init(role);
    save();
    await flush();
    log(`[admin] ${ip} ${actor.name} role-create role=${role.id} (${role.name}) account=${account}`);
    audit.record({ ip, actor: actor.name, action: 'role-create', role: role.id, name: role.name, account, ok: true, message: `Đã tạo nhân vật ${role.name}.`, body: b, changes: diff({}, snapshot(role)) });
    return { message: `Đã tạo nhân vật ${role.name} (ID ${role.id}) cho tài khoản ${account}.`, role: detail(role) };
  }

  // Deletes a character for good. The name must be retyped, so a stray click cannot do it.
  async function destroy(r, b, ip, actor) {
    if (typeof removeRole !== 'function') throw new AdminError('Máy chủ không hỗ trợ xóa nhân vật từ trang quản trị.');
    if (String(b.confirmName ?? '').trim() !== r.name) throw new AdminError(`Hãy nhập đúng tên "${r.name}" để xác nhận xóa.`);
    const ws = online(r);
    if (ws) { notice(ws, 'Nhân vật đã bị quản trị viên xóa.'); kick(ws); }
    // A guild lives on its founder's role, so deleting the founder would take the guild with it.
    const own = roles().map(v => v.guildData).filter(Boolean).find(g => g.members.some(m => m.id === r.id));
    const founder = !!r.guildData;
    if (own) {
      if (founder) { for (const v of roles()) if (v.guildData?.id === own.id) delete v.guildData; }
      else own.members = own.members.filter(m => m.id !== r.id);
    }
    const { id, name, account } = r;
    removeRole(r);
    save();
    await flush();
    log(`[admin] ${ip} ${actor.name} delete role=${id} (${name}) account=${account}`);
    audit.record({ ip, actor: actor.name, action: 'delete', role: id, name, account, ok: true, message: `Đã xóa nhân vật ${name}.`, body: b, changes: {} });
    return `Đã xóa vĩnh viễn nhân vật ${name} (ID ${id}) của tài khoản ${account}` +
      (own ? (founder ? `; bang ${own.name} do nhân vật này lập nên đã giải tán` : `; đã rút khỏi bang ${own.name}`) : '') + '.';
  }

  // A refused edit is audited too: it shows who tried what, and why the panel said no.
  // A permission refusal (403) on a character is recorded the same way.
  function failed(r, action, b, ip, actor, error) {
    if (error instanceof AdminError || error instanceof Forbidden) audit.record({ ip, actor: actor.name, action, role: r.id, name: r.name, account: r.account, ok: false, error: error.message, body: b, changes: {} });
  }
  const clamp = (v, lo, hi, dflt) => { const n = v == null || v === "" ? NaN : Number(v); return Number.isInteger(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };
  const SORTS = {
    id: r => r.id, name: r => r.name.toLowerCase(), account: r => String(r.account).toLowerCase(),
    level: r => r.level || 1, party: r => r.party || 0, online: r => (online(r) ? 1 : 0),
  };
  // Characters matching q (id, name or account), online=1|0 and vip=1, sorted by `sort` (SORTS key) and dir.
  function matchRoles(p) {
    const q = fold(String(p.get('q') || '').trim());
    const on = p.get('online'), vip = p.get('vip') === '1';
    const list = roles().filter(r => (!q || String(r.id) === q || fold(r.name).includes(q) || fold(r.account).includes(q)) &&
      (on !== '1' || online(r)) && (on !== '0' || !online(r)) && (!vip || r.vipTitle === true));
    const sort = SORTS[p.get('sort')] ? p.get('sort') : 'id', dir = p.get('dir') === 'desc' ? -1 : 1, key = SORTS[sort];
    return { sort, dir, list: [...list].sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : a.id - b.id) * dir; }) };
  }
  // List rows also carry the account's last login and lock, read from the account store only for them.
  const listRows = list => Promise.all(list.map(async r => {
    const row = await accounts().get(String(r.account).toLowerCase()).catch(() => null);
    return { ...summary(r), sceneName: scenes.get(r.scene)?.name || '', lastLoginAt: row?.lastLoginAt || null, accountLocked: !!row?.lockedAt };
  }));
  // Character list: the filters of matchRoles, page (1-based) and size (1–200, default 50). ids=1 returns
  // only the ids of every match instead, for "select all" in the panel.
  async function listRoles(p) {
    const { sort, dir, list } = matchRoles(p);
    if (p.get('ids') === '1') return { ok: true, total: list.length, ids: list.map(r => r.id) };
    const size = clamp(p.get('size'), 1, 200, 50), pages = Math.max(1, Math.ceil(list.length / size));
    const page = clamp(p.get('page'), 1, pages, 1);
    const rows = await listRows(list.slice((page - 1) * size, page * size));
    return { ok: true, total: list.length, page, pages, size, sort, dir: dir < 0 ? 'desc' : 'asc', roles: rows };
  }

  // Online characters, sampled every 10 s for a day (the overview chart), with the peak since start.
  const samples = [];
  let peak = { online: 0, at: null };
  function sample() {
    const n = roles().filter(r => online(r)).length, t = Date.now();
    samples.push([t, n]);
    if (samples.length > 8640) samples.shift();
    if (n > peak.online) peak = { online: n, at: new Date(t).toISOString() };
    return n;
  }
  if (enabled) { const timer = setInterval(sample, 10_000); timer.unref?.(); }
  // `health` is the exact /healthz body (app.cjs healthz()), so the two never disagree.
  function overview(p) {
    const h = health(), n = sample();
    const range = p.get('range') === '24h' ? 86_400_000 : 3_600_000, from = Date.now() - range;
    let points = samples.filter(([t]) => t >= from);
    if (points.length > 360) { const step = Math.ceil(points.length / 360); points = points.filter((_, i) => i % step === 0 || i === points.length - 1); }
    return {
      ok: true, health: h?.body ?? null, healthStatus: h?.status ?? null,
      characters: roles().length, online: n, peak, samples: points, range: range > 3_600_000 ? '24h' : '1h',
      bugReports: bugReports().length, adminWrites24h: audit.countSince(86_400_000),
    };
  }

  // One action on many characters. Every row runs on its own and records its own audit row; a refusal
  // stops only that row. dryRun answers which characters the run would touch, without touching them.
  async function bulk(b, ip, actor) {
    const action = String(b.action ?? '');
    if (!ACTIONS[action] && !BULK_EXTRA.has(action)) throw new AdminError('Thao tác này không chạy hàng loạt được.');
    need(actor, permissionFor(action));
    if (!Array.isArray(b.ids) || !b.ids.length) throw new AdminError('Chưa chọn nhân vật nào.');
    if (b.ids.length > BULK_MAX) throw new AdminError(`Mỗi lần chạy tối đa ${BULK_MAX} nhân vật.`);
    const ids = [...new Set(b.ids.map(v => int(v, 1, 2 ** 31 - 1, 'ID nhân vật')))];
    const body = b.body && typeof b.body === 'object' && !Array.isArray(b.body) ? b.body : {};
    if (action === 'basic' && 'name' in body) throw new AdminError('Không đổi tên hàng loạt được.');
    const byId = new Map(roles().map(r => [r.id, r]));
    if (b.dryRun === true) {
      return { ok: true, action, preview: ids.map(id => { const r = byId.get(id); return r ? { id, name: r.name, account: r.account, level: r.level || 1, online: !!online(r) } : { id, missing: true }; }) };
    }
    const results = [];
    for (const id of ids) {
      const r = byId.get(id);
      if (!r || !roles().includes(r)) { results.push({ id, ok: false, error: 'Không tìm thấy nhân vật.' }); continue; }
      try {
        const { message, undo } = await act(r, action, { ...body }, ip, actor, { persist: false });
        results.push({ id, name: r.name, ok: true, message, undo });
      } catch (error) {
        if (!(error instanceof AdminError)) { log(`[admin] bulk ${action} role=${id}: ${error.stack || error}`); results.push({ id, name: r.name, ok: false, error: 'Lỗi máy chủ.' }); continue; }
        failed(r, action, body, ip, actor, error);
        results.push({ id, name: r.name, ok: false, error: error.message });
      }
    }
    await flush();
    const done = results.filter(v => v.ok).length;
    return { ok: true, action, done, failed: results.length - done, results };
  }

  // Takes back one audited edit (actions.cjs UNDO) within the window.
  const undoing = new Set();
  async function undoEntry(id, ip, actor) {
    const found = audit.find(id);
    if (!found) throw new AdminError('Không tìm thấy bản ghi này trong nhật ký.');
    const { entry } = found;
    if (!found.undoable) {
      throw new AdminError(found.undone ? 'Thao tác này đã được hoàn tác rồi.'
        : !entry.revert ? 'Thao tác này không hoàn tác được.'
          : found.expired ? 'Đã quá 10 phút, không hoàn tác được nữa.' : 'Thao tác này không hoàn tác được.');
    }
    const r = roles().find(v => v.id === entry.role);
    if (!r) throw new AdminError('Nhân vật của thao tác này không còn nữa.');
    if (undoing.has(id)) throw new AdminError('Thao tác này đang được hoàn tác.');
    undoing.add(id);
    try {
      const spec = { run: x => UNDO.run(x, { revert: entry.revert }), live: true };
      return { role: r, ...await act(r, 'undo', { auditId: id }, ip, actor, { spec, extra: { undoOf: id } }) };
    } catch (error) { failed(r, 'undo', { auditId: id }, ip, actor, error); throw error; }
    finally { undoing.delete(id); }
  }

  // Exports: kind=roles (with the list filters) or audit; format=csv|json; sep=,|; for CSV.
  async function exportData(p) {
    const kind = p.get('kind') === 'audit' ? 'audit' : 'roles', format = p.get('format') === 'json' ? 'json' : 'csv';
    const sep = p.get('sep') === ';' ? ';' : ',';
    const day = new Date().toISOString().slice(0, 10);
    let header, rows, objects;
    if (kind === 'roles') {
      objects = await listRows(matchRoles(p).list);
      header = ['ID', 'Tên nhân vật', 'Tài khoản', 'Cấp', 'Phái', 'Mã bản đồ', 'Bản đồ', 'Online', 'VIP', 'Tài khoản bị khóa', 'Đăng nhập cuối'];
      rows = objects.map(r => [r.id, r.name, r.account, r.level, r.party, r.scene, r.sceneName, r.online ? 'có' : 'không', r.vipTitle ? 'có' : 'không',
        r.accountLocked ? 'có' : 'không', r.lastLoginAt ? new Date(r.lastLoginAt).toISOString() : '']);
    } else {
      objects = audit.all().map(({ revert, ...e }) => e);
      header = ['Thời gian', 'Người thực hiện', 'IP', 'Thao tác', 'ID nhân vật', 'Nhân vật', 'Tài khoản', 'Kết quả', 'Thông báo', 'Thay đổi'];
      rows = objects.map(e => [e.at, e.actor || '', e.ip, e.action, e.role, e.name, e.account, e.ok ? 'thành công' : 'từ chối', e.ok ? e.message : e.error, e.changes || {}]);
    }
    const name = `${kind === 'roles' ? 'nhan-vat' : 'nhat-ky-quan-tri'}-${day}.${format}`;
    const text = format === 'json'
      ? JSON.stringify({ exportedAt: new Date().toISOString(), kind, total: objects.length, rows: objects }, null, 2)
      : csv(header, rows, sep);
    return { name, type: format === 'json' ? 'application/json; charset=utf-8' : 'text/csv; charset=utf-8', text };
  }

  async function api(req, res, route, ip) {
    const json = (o, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
    if (!allowRemote && !LOOPBACK.test(ip)) return json({ ok: false, error: 'Trang quản trị chỉ mở cho truy cập từ chính máy chủ (localhost).' }, 403);
    if (open && !LOCAL_HOST.test(String(req.headers.host || ''))) return json({ ok: false, error: 'Hãy mở trang quản trị qua http://localhost.' }, 403);
    if (req.headers[HEADER] !== '1') return json({ ok: false, error: 'Thiếu header X-VLCM-Admin.' }, 403);
    const wait = failures.blocked(ip);
    if (wait) { res.setHeader('Retry-After', String(wait)); return json({ ok: false, error: 'Sai mã quá nhiều lần, thử lại sau.' }, 429); }
    const given = bearer(req);
    const actor = identify(given);
    if (!actor) {
      if (given) failures.hit(ip); // opening the page without a saved token is not a guess
      return json({ ok: false, error: given ? 'Mã quản trị không đúng.' : 'Cần mã quản trị.' }, 401);
    }
    try {
      if (req.method === 'GET' && route === 'me') return json({ ok: true, open, actor: { name: actor.name, role: actor.role, label: ROLES[actor.role].label }, perms: ROLES[actor.role].perms });
      if (req.method === 'GET' && route === 'overview') return json(overview(new URL(req.url, 'http://x').searchParams));
      if (req.method === 'GET' && route === 'export') {
        need(actor, 'export');
        const file = await exportData(new URL(req.url, 'http://x').searchParams);
        log(`[admin] ${ip} ${actor.name} export ${file.name}`);
        res.writeHead(200, { 'Content-Type': file.type, 'Content-Disposition': `attachment; filename="${file.name}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        res.end(file.text);
        return;
      }
      if (req.method === 'GET' && route === 'catalog') return json({ ok: true, ...catalog });
      // Players' reports from the in-game form (gameplay/bug-report.cjs), newest first.
      if (req.method === 'GET' && route === 'bug-reports') return json({ ok: true, reports: bugReports() });
      if (req.method === 'GET' && route === 'roles') return json(await listRoles(new URL(req.url, 'http://x').searchParams));
      if (req.method === 'GET' && route === 'audit') {
        const p = new URL(req.url, 'http://x').searchParams;
        const ok = p.get('ok') === '1' ? true : p.get('ok') === '0' ? false : undefined;
        return json({ ok: true, ...audit.list({
          role: Number(p.get('role')) || 0, action: p.get('action') || '', ok, q: p.get('q') || '',
          limit: clamp(p.get('size'), 1, 200, 50), offset: clamp(p.get('offset'), 0, 1e9, 0),
        }) });
      }
      if (req.method === 'POST' && route === 'role-create') {
        need(actor, 'account');
        const { message, role } = await create(await body(req), ip, actor);
        return json({ ok: true, message, role });
      }
      if (req.method === 'POST' && route === 'bulk') {
        need(actor, 'bulk');
        return json(await bulk(await body(req), ip, actor));
      }
      const u = /^audit\/([0-9a-f]{16})\/undo$/.exec(route);
      if (u && req.method === 'POST') {
        need(actor, 'undo'); need(actor, 'edit');
        const { role: r, message } = await undoEntry(u[1], ip, actor);
        const row = await accounts().get(String(r.account).toLowerCase());
        return json({ ok: true, message, role: { ...detail(r), accountKnown: !!row, accountLocked: !!row?.lockedAt } });
      }
      const m = /^roles\/(\d+)(?:\/([a-z-]+))?$/.exec(route);
      const r = m && roles().find(v => v.id === Number(m[1]));
      if (m && !r) return json({ ok: false, error: 'Không tìm thấy nhân vật.' }, 404);
      if (m && req.method === 'GET' && !m[2]) {
        const row = await accounts().get(String(r.account).toLowerCase());
        return json({ ok: true, role: { ...detail(r), accountKnown: !!row, accountLocked: !!row?.lockedAt } });
      }
      // Deleting removes the character, so there is no detail to send back afterwards.
      if (m && req.method === 'POST' && m[2]) {
        let b = {};
        try {
          b = await body(req);
          need(actor, permissionFor(m[2]));
          if (m[2] === 'delete') return json({ ok: true, message: await destroy(r, b, ip, actor), deleted: true });
        } catch (error) { failed(r, m[2], b, ip, actor, error); throw error; }
        let result;
        try { result = await act(r, m[2], b, ip, actor); } catch (error) { failed(r, m[2], b, ip, actor, error); throw error; }
        const row = await accounts().get(String(r.account).toLowerCase());
        return json({ ok: true, message: result.message, undo: result.undo, role: { ...detail(r), accountKnown: !!row, accountLocked: !!row?.lockedAt } });
      }
      return json({ ok: false, error: 'Không có API này.' }, 404);
    } catch (error) {
      if (error instanceof Forbidden) return json({ ok: false, error: error.message }, 403);
      if (error instanceof AdminError) return json({ ok: false, error: error.message }, 400);
      throw error;
    }
  }

  // Returns true when the request belonged to the admin panel.
  async function handle(req, res, p, ip) {
    if (p !== '/admin' && !p.startsWith('/admin/') && !p.startsWith('/admin-api/')) return false;
    if (!enabled) { res.writeHead(404); res.end('Not found'); return true; }
    // p is the WHATWG-normalized path ('\' becomes '/', dot segments collapse), but a proxy matches the raw
    // path: "/x\..\admin-api/me" misses the basic-auth ingress for /admin-api yet normalizes into it here.
    // Serve the panel only for a request whose raw path is already its own normal form.
    if (String(req.url || '').split('?')[0] !== p) { res.writeHead(400); res.end('Bad request'); return true; }
    if (p === '/admin') { res.writeHead(301, { Location: '/admin/' }); res.end(); return true; }
    if (p === '/admin/') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-cache',
        'Content-Security-Policy': CSP,
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      });
      res.end(fs.readFileSync(PAGE));
      return true;
    }
    // The page's ES modules (server/public/admin/js/*.js): flat names only, so no path can leave the folder.
    const js = /^\/admin\/js\/([a-z0-9-]+\.js)$/.exec(p);
    if (js) {
      let text;
      try { text = fs.readFileSync(path.join(JS_DIR, js[1])); } catch { res.writeHead(404); res.end('Not found'); return true; }
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
      res.end(text);
      return true;
    }
    if (p.startsWith('/admin-api/')) { await api(req, res, p.slice(11), ip); return true; }
    res.writeHead(404); res.end('Not found'); return true;
  }

  return { enabled, open, handle, detail };
};
module.exports.parseTokens = parseTokens;
module.exports.csv = csv;
module.exports.ROLES = ROLES;
