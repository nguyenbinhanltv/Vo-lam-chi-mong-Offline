// Bảo rương khóa (docs/FEATURE-BACKLOG.md E9b): C2240-2244 -> S2260 State / S2261 Forget (chunk-XLMYXBDA), and
// the guard that keeps a locked role from offering items in a trade or listing a stall.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer, validate } = require('../src/network/codec.cjs');
const createBagLock = require('../src/gameplay/bag-lock.cjs');

// Test-only values, never a real password.
const PW = 'abcd12', PW2 = 'wxyz99';
function harness(role = { id: 1 }) {
  const sent = []; let t = 1e12;
  const m = createBagLock({ send: (w2, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, b: w.bytes() }); }, now: () => t });
  const ws = { role };
  const last = id => sent.filter(s => s.id === id).at(-1)?.b;
  const notice = () => { const b = last(112); return b && b.subarray(3).toString(); };
  return { m, ws, last, notice, state: () => [...last(2260)], advance: ms => { t += ms; } };
}
const strs = (...v) => { const w = new Writer(); for (const s of v) w.str(s); return w.bytes(); };

test('no lock: login sends 0,0,0 as recorded; set checks the client rules, then opens unlocked', () => {
  const h = harness();
  h.m.login(h.ws);
  assert.deepEqual(h.state(), [0, 0, 0]);
  h.m.handle(h.ws, 2240, strs('abc', 'abc'));
  assert.equal(h.notice(), 'Mật khẩu phải từ 4 đến 10 ký tự! Vui lòng nhập lại.');
  h.m.handle(h.ws, 2240, strs(PW, PW2));
  assert.equal(h.notice(), 'Hai lần mật khẩu không giống nhau, vui lòng nhập lại.');
  h.m.handle(h.ws, 2240, strs(PW, PW));
  assert.deepEqual(h.state(), [1, 1, 1]);
  assert.ok(h.ws.role.bagLock.hash && !JSON.stringify(h.ws.role.bagLock).includes(PW), 'only a salted hash is kept');
});

test('lock, wrong and right passwords, change, and removal with an empty new password', () => {
  const h = harness();
  h.m.handle(h.ws, 2240, strs(PW, PW));
  validate(2243, Buffer.alloc(0));
  h.m.handle(h.ws, 2243, Buffer.alloc(0));
  assert.deepEqual(h.state(), [1, 0, 0]);
  h.m.handle(h.ws, 2242, strs(PW2));
  assert.equal(h.notice(), 'Mật khẩu không đúng! Vui lòng nhập lại.');
  h.m.handle(h.ws, 2242, strs(PW));
  assert.deepEqual(h.state(), [1, 1, 4]);
  h.m.handle(h.ws, 2241, strs(PW, PW2, PW2));
  assert.deepEqual(h.state(), [1, 1, 2]);
  // a new socket for the same role starts locked
  const again = { role: h.ws.role };
  h.m.login(again);
  assert.deepEqual([...h.last(2260)], [1, 0, 0]);
  h.m.handle(again, 2242, strs(PW2));
  assert.deepEqual([...h.last(2260)], [1, 1, 4]);
  h.m.handle(again, 2241, strs(PW2, '', ''));
  assert.deepEqual([...h.last(2260)], [0, 0, 2]);
  assert.equal(h.ws.role.bagLock, undefined);
});

test('five wrong passwords block tries for five minutes', () => {
  const h = harness();
  h.m.handle(h.ws, 2240, strs(PW, PW));
  h.m.handle(h.ws, 2243, Buffer.alloc(0));
  for (let i = 0; i < 5; i++) h.m.handle(h.ws, 2242, strs(PW2));
  h.m.handle(h.ws, 2242, strs(PW));
  assert.equal(h.notice(), 'Nhập sai mật khẩu quá nhiều lần, vui lòng thử lại sau.');
  // The block follows the role, so a new socket (a reconnect) is still blocked.
  const again = { role: h.ws.role };
  h.m.handle(again, 2242, strs(PW));
  assert.equal(h.notice(), 'Nhập sai mật khẩu quá nhiều lần, vui lòng thử lại sau.');
  h.advance(5 * 60000);
  h.m.handle(h.ws, 2242, strs(PW));
  assert.deepEqual(h.state(), [1, 1, 4]);
});

test('Phá khóa: ask, start, the countdown, cancel, and the reset after three days', () => {
  const h = harness();
  h.m.handle(h.ws, 2240, strs(PW, PW));
  validate(2244, Buffer.from([0]));
  h.m.handle(h.ws, 2244, Buffer.from([0]));
  assert.equal(h.last(2261).readInt32BE(0), -1);
  h.m.handle(h.ws, 2244, Buffer.from([1]));
  assert.equal(h.last(2261).readInt32BE(0), 3 * 86400);
  h.advance(86400000);
  h.m.handle(h.ws, 2244, Buffer.from([0]));
  assert.equal(h.last(2261).readInt32BE(0), 2 * 86400);
  h.m.handle(h.ws, 2244, Buffer.from([2]));
  assert.equal(h.notice(), 'Đã hủy phá khóa.');
  h.m.handle(h.ws, 2244, Buffer.from([1]));
  h.advance(3 * 86400000);
  h.m.login({ role: h.ws.role });
  assert.deepEqual([...h.last(2260)], [0, 0, 3]);
  assert.throws(() => validate(2244, Buffer.alloc(2)));
});

test('a locked role cannot add items, money or mounts to a trade, nor list a stall', () => {
  const h = harness();
  h.m.handle(h.ws, 2240, strs(PW, PW));
  assert.equal(h.m.handle(h.ws, 870, Buffer.from([4, 0, 0, 0, 100])), false, 'unlocked: the trade goes on');
  h.m.handle(h.ws, 2243, Buffer.alloc(0));
  for (const op of [4, 6, 7]) assert.equal(h.m.handle(h.ws, 870, Buffer.from([op])), true);
  assert.equal(h.m.handle(h.ws, 870, Buffer.from([3])), false, 'cancel still works');
  assert.equal(h.m.handle(h.ws, 2120, Buffer.alloc(10)), true);
  assert.equal(h.notice(), 'Rương đồ đang khóa, hãy mở khóa trước.');
  const free = harness();
  assert.equal(free.m.handle(free.ws, 2120, Buffer.alloc(10)), false, 'no lock: nothing is refused');
});
