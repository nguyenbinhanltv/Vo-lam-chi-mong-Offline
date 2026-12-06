// Bảo rương khóa (bag safety lock; docs/FEATURE-BACKLOG.md E9b). main.js plugin "bagpass" and chunk-XLMYXBDA
// (build 7c1bebf98598). The bag shows a lock button (no lock / locked / unlocked skins) and a "set or change"
// button. Wire (big-endian, str = u16 length + UTF-8):
//   C 2240 Set     str password, str again        (only when there is no lock)
//   C 2241 Change  str old, str new, str again    (the client lets new / again be empty)
//   C 2242 Open    str password                   (unlock)
//   C 2243 Lock    (empty)                        (the lock button while unlocked)
//   C 2244 Forget  u8 0 ask / 1 start / 2 cancel  ("Phá khóa": the lock resets three days after the request)
//   S 2260 State   u8 has, u8 unlocked, u8 done   (done 1 / 4 closes the set / open window, 2 / 3 the change one)
//   S 2261 Forget  i32 seconds left (< 0 = not started: the client asks to start)
// Client rules: passwords are 4-10 characters, both entries must match, the old one must not be empty.
// Recorded on the original: only S2260 0,0,0 at login and scene loads (a role with no lock). Setting or typing
// a password on the real account is not done, so the rest is LOCAL: the done codes as 1 set, 2 change, 3 reset
// after a finished forget, 4 open; a lock starts unlocked when set and locked at each login; Change with an
// empty new password removes the lock; five wrong passwords block tries for five minutes; the password is kept
// as a salted scrypt hash; while locked, trade offers (items, money, mounts) and stall listings are refused.
// C2245 Rename belongs to the character rename card (NPC function 1007) and is not handled here.
const crypto = require('crypto');

const C_SET = 2240, C_CHANGE = 2241, C_OPEN = 2242, C_LOCK = 2243, C_FORGET = 2244;
const S_STATE = 2260, S_FORGET = 2261, S_NOTICE = 112;
const DONE = { none: 0, set: 1, change: 2, reset: 3, open: 4 };
const FORGET = { ask: 0, start: 1, cancel: 2 };
const RULES = { min: 4, max: 10, forgetMs: 3 * 86400000, tries: 5, blockMs: 5 * 60000 };
const TRADE = 870, TRADE_GUARDED = [4, 6, 7], STALL_LIST = 2120;

const hash = (pw, salt) => crypto.scryptSync(String(pw), salt, 32).toString('hex');
function readStrs(b, n) {
  const out = []; let o = 0;
  for (let i = 0; i < n; i++) {
    if (o + 2 > b.length) return null;
    const len = b.readUInt16BE(o); o += 2;
    if (o + len > b.length) return null;
    out.push(b.subarray(o, o + len).toString('utf8')); o += len;
  }
  return o === b.length ? out : null;
}
const badLen = (s) => s.length < RULES.min || s.length > RULES.max;

module.exports = function createBagLock({ send, save = () => {}, now = () => Date.now() }) {
  const notice = (ws, text) => send(ws, S_NOTICE, (w) => w.u8(1).str(text));
  const unlocked = new WeakSet();          // per socket: a lock always starts locked at login
  const fails = new Map();                 // role id -> { n, until }; keyed by role so a reconnect does not reset it
  const has = (r) => !!r.bagLock?.hash;
  function expire(r) {
    if (has(r) && r.bagLock.forgetAt && now() >= r.bagLock.forgetAt) { delete r.bagLock; save(); return true; }
    return false;
  }
  function state(ws, done = DONE.none) {
    const r = ws.role;
    send(ws, S_STATE, (w) => w.u8(has(r) ? 1 : 0).u8(has(r) && unlocked.has(ws) ? 1 : 0).u8(done));
  }
  function check(ws, pw) {
    const f = fails.get(ws.role.id) || { n: 0, until: 0 };
    if (f.until > now()) { notice(ws, 'Nhập sai mật khẩu quá nhiều lần, vui lòng thử lại sau.'); return false; }
    const lock = ws.role.bagLock;
    const ok = crypto.timingSafeEqual(Buffer.from(hash(pw, lock.salt), 'hex'), Buffer.from(lock.hash, 'hex'));
    if (ok) { fails.delete(ws.role.id); return true; }
    f.n++;
    if (f.n >= RULES.tries) { f.n = 0; f.until = now() + RULES.blockMs; }
    fails.set(ws.role.id, f);
    notice(ws, 'Mật khẩu không đúng! Vui lòng nhập lại.');
    return false;
  }
  function store(r, pw) { const salt = crypto.randomBytes(16).toString('hex'); r.bagLock = { salt, hash: hash(pw, salt) }; }

  function set(ws, [pw, again]) {
    const r = ws.role;
    if (has(r)) return notice(ws, 'Đã có khóa an toàn.');
    if (!pw || !again) return notice(ws, 'Mật khẩu không được để trống! Vui lòng nhập lại.');
    if (badLen(pw) || badLen(again)) return notice(ws, 'Mật khẩu phải từ 4 đến 10 ký tự! Vui lòng nhập lại.');
    if (pw !== again) return notice(ws, 'Hai lần mật khẩu không giống nhau, vui lòng nhập lại.');
    store(r, pw); unlocked.add(ws); save();
    notice(ws, 'Đã đặt khóa rương.');
    state(ws, DONE.set);
  }
  function change(ws, [old, pw, again]) {
    const r = ws.role;
    if (!has(r)) return notice(ws, 'Bạn hãy đặt khóa an toàn trước!');
    if (!old) return notice(ws, 'Mật khẩu cũ không được để trống! Vui lòng nhập lại.');
    if ((pw || again) && (badLen(pw) || badLen(again))) return notice(ws, 'Mật khẩu mới phải từ 4 đến 10 ký tự! Vui lòng nhập lại.');
    if (pw !== again) return notice(ws, 'Hai lần mật khẩu không giống nhau, vui lòng nhập lại.');
    if (!check(ws, old)) return;
    if (pw) { store(r, pw); notice(ws, 'Đã đổi mật khẩu khóa rương.'); }
    else { delete r.bagLock; unlocked.delete(ws); notice(ws, 'Đã bỏ khóa rương.'); }
    save(); state(ws, DONE.change);
  }
  function open(ws, [pw]) {
    if (!has(ws.role)) return notice(ws, 'Bạn hãy đặt khóa an toàn trước!');
    if (!pw || badLen(pw)) return notice(ws, 'Mật khẩu phải từ 4 đến 10 ký tự! Vui lòng nhập lại.');
    if (!check(ws, pw)) return;
    unlocked.add(ws);
    state(ws, DONE.open);
  }
  function forget(ws, op) {
    const r = ws.role;
    if (expire(r)) return state(ws, DONE.reset);
    if (!has(r)) return notice(ws, 'Bạn hãy đặt khóa an toàn trước!');
    const left = () => Math.ceil((r.bagLock.forgetAt - now()) / 1000);
    if (op === FORGET.ask) return send(ws, S_FORGET, (w) => w.i32(r.bagLock.forgetAt ? left() : -1));
    if (op === FORGET.start) {
      r.bagLock.forgetAt ||= now() + RULES.forgetMs; save();
      return send(ws, S_FORGET, (w) => w.i32(left()));
    }
    if (op === FORGET.cancel && r.bagLock.forgetAt) { delete r.bagLock.forgetAt; save(); notice(ws, 'Đã hủy phá khóa.'); }
  }

  // True while the role has a lock it has not opened this session.
  const locked = (ws) => !!ws.role && has(ws.role) && !unlocked.has(ws);
  function guard(ws, id, b) {
    const hit = (id === TRADE && TRADE_GUARDED.includes(b[0])) || id === STALL_LIST;
    if (!hit || !locked(ws)) return false;
    notice(ws, 'Rương đồ đang khóa, hãy mở khóa trước.');
    return true;
  }
  function handle(ws, id, b) {
    if (id < C_SET || id > C_FORGET) return guard(ws, id, b);
    if (!ws.role) return true;
    if (id === C_LOCK) { unlocked.delete(ws); state(ws); return true; }
    if (id === C_FORGET) { forget(ws, b[0]); return true; }
    const strs = readStrs(b, id === C_CHANGE ? 3 : id === C_SET ? 2 : 1);
    if (!strs) throw Error('bag lock length');
    if (id === C_SET) set(ws, strs);
    else if (id === C_CHANGE) change(ws, strs);
    else open(ws, strs);
    return true;
  }
  return {
    handle,
    locked,
    // Sent at login and on every scene load (as on the original); a new socket starts locked.
    login(ws) { if (!ws.role) return; state(ws, expire(ws.role) ? DONE.reset : DONE.none); },
  };
};
module.exports.SIZES = { [C_LOCK]: 0, [C_FORGET]: 1 };
