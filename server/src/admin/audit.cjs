// Admin audit log: one JSON line per admin write (character edits, creation, deletion), kept in a file
// that outlives the process (ADMIN_AUDIT_FILE, default admin-audit.jsonl next to STATE_FILE, which is the
// persistent storage volume in deploy/k8s). The panel reads it back through GET /admin-api/audit.
// A row: { id, at, actor, ip, action, role, name, account, ok, message | error, body, changes, revert?, undoOf? }.
// `body` is the request with secrets masked; `changes` is { field: [before, after] } over snapshot();
// `actor` is the name of the admin token used; `revert` is what actions.cjs UNDO needs to take a safe edit
// back, and an "undo" row points at the row it reverted with `undoOf`.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SECRET = /password/i;
const MAX_BODY = 2000; // characters of the JSON request kept per row

// The fields an admin edit most often changes, cheap to read and meaningful in a diff.
function snapshot(r) {
  if (!r) return {};
  const inv = r.inventory || { slots: [] };
  return {
    name: r.name, level: r.level || 1, exp: r.exp || 0, free: r.free || 0,
    copper: r.copper || 0, gold: r.wallet?.gold || 0, locked: r.wallet?.locked || 0,
    zhenqi: r.zhenqi?.now || 0, scene: r.scene || 0, pages: inv.pages || 1,
    bag: inv.slots.filter(it => it.slot >= 100).length, worn: inv.slots.filter(it => it.slot < 100).length,
    mounts: r.mounts?.list?.length || 0, skills: Object.keys(r.known || {}).length,
  };
}
function diff(before, after) {
  const out = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)]))
    if (before[key] !== after[key]) out[key] = [before[key] ?? null, after[key] ?? null];
  return out;
}
function clean(body) {
  const safe = {};
  for (const [k, v] of Object.entries(body || {})) safe[k] = SECRET.test(k) ? '***' : v;
  const text = JSON.stringify(safe);
  return text.length > MAX_BODY ? { truncated: text.slice(0, MAX_BODY) } : safe;
}

module.exports = function createAudit({ file, now = Date.now, undoWindowMs = 10 * 60 * 1000 } = {}) {
  function record(row) {
    if (!file) return null;
    const entry = { id: crypto.randomBytes(8).toString('hex'), at: new Date(now()).toISOString(), ...row, body: clean(row.body) };
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.appendFileSync(file, JSON.stringify(entry) + '\n');
    } catch (error) { console.error('[admin] audit write failed:', error.message); }
    return entry;
  }
  function read() {
    let text = '';
    try { text = fs.readFileSync(file, 'utf8'); } catch { return []; }
    const rows = [];
    for (const line of text.split('\n')) { if (!line) continue; try { rows.push(JSON.parse(line)); } catch { /* a torn last line */ } }
    return rows;
  }
  // Who undid what: row id → the undo row's id.
  const undoneBy = rows => new Map(rows.filter(e => e.undoOf && e.ok).map(e => [e.undoOf, e.id]));
  // A row can be undone while it succeeded, kept a revert, is still inside the window and was not undone yet.
  const undoUntil = e => Date.parse(e.at) + undoWindowMs;
  const undoable = (e, undone) => e.ok === true && !!e.revert && !undone.has(e.id) && undoUntil(e) > now();
  // Newest first. Filters: role id, action name, ok (true/false), free text over name/account/action/ip/actor.
  // Rows go out without `revert`, with `undoable`, `undoUntil` and `undoneBy` worked out instead.
  function list({ role, action, ok, q, limit = 50, offset = 0 } = {}) {
    const text = String(q || '').trim().toLowerCase();
    const all = read(), undone = undoneBy(all);
    const rows = all.reverse().filter(e =>
      (!role || e.role === role) && (!action || e.action === action) && (ok === undefined || e.ok === ok) &&
      (!text || [e.name, e.account, e.action, e.ip, e.actor, e.message, e.error].some(v => String(v ?? '').toLowerCase().includes(text))));
    const entries = rows.slice(offset, offset + limit).map(({ revert, ...e }) => ({
      ...e, undoable: undoable({ ...e, revert }, undone), undoUntil: revert ? new Date(undoUntil(e)).toISOString() : null, undoneBy: undone.get(e.id) || null,
    }));
    return { total: rows.length, entries, actions: [...new Set(all.map(e => e.action))].sort() };
  }
  // One row with its revert, plus whether it can still be undone (and why not).
  function find(id) {
    const all = read(), e = all.find(v => v.id === id);
    if (!e) return null;
    const undone = undoneBy(all);
    return { entry: e, undoable: undoable(e, undone), undone: undone.has(e.id), expired: !!e.revert && undoUntil(e) <= now() };
  }
  // Every row newest first, for exports.
  const all = () => read().reverse();
  const countSince = ms => { const from = now() - ms; return read().filter(e => Date.parse(e.at) >= from).length; };
  return { record, list, find, all, countSince, file };
};
module.exports.snapshot = snapshot;
module.exports.diff = diff;
