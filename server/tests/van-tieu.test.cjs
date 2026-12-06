// Vận tiêu cá nhân (docs/FEATURE-BACKLOG.md E8a): S1063 State, C1040 Carts, C1041 Accept, C1044 Reward,
// C1045 Deliver, C1046 Cancel (LOCAL rules, see van-tieu.cjs). The idle S1063 matches the recording.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer, validate } = require('../src/network/codec.cjs');
const vanTieu = require('../src/gameplay/van-tieu.cjs');
const evidence = require('../../resolved-data/van-tieu/evidence.json');

const scenes = new Map([[20002, { name: 'Tương Dương' }], [20005, { name: 'Tuyệt Tình Cốc' }], [20013, { name: 'Chung Nam Sơn 1' }], [20015, { name: 'Hoa Sơn' }]]);
const body = (fn) => { const w = new Writer(); fn(w); return w.bytes(); };

function harness({ guild = true, level = 45, copper = 100000 } = {}) {
  const sent = [], notes = [], granted = [], t = { now: new Date(2026, 11, 6, 9, 0).getTime() };
  const send = (ws, id, fn) => sent.push({ id, body: body(fn) });
  const gm = { id: 1, gong: 0 };
  const mod = vanTieu({ send, save: () => {}, scenes, notice: (ws, s) => notes.push(s), now: () => t.now,
    inGuild: () => guild, member: () => (guild ? gm : null), item: id => ({ name: `Lệnh ${id}`, icon: 7 }),
    reward: (r, exp, c) => { r.exp = (r.exp || 0) + exp; r.copper += c; return 0; }, grant: (r, id, n) => { granted.push([id, n]); return true; } });
  const ws = { ready: true, role: { id: 1, level, copper, scene: 20002, x: 140, y: 78, zhenqi: { now: 0, max: 1e6 } } };
  return { mod, ws, sent, notes, granted, gm, t, last: id => sent.filter(s => s.id === id).at(-1)?.body };
}
const state = b => ({ type: b[0], status: b[1], endNpc: b.readInt32BE(2), dest: b.readInt32BE(6), left: b.readInt32BE(10),
  canSelf: b[14], cart: b.readInt32BE(16), canReceive: b[20], owner: b[21] });

test('the idle S1063 of a role without a guild is the recorded bytes; a guild member may take a cart', () => {
  const h = harness({ guild: false });
  h.mod.login(h.ws);
  assert.equal(h.last(1063).toString('hex'), evidence.S1063.hex);
  const g = harness();
  g.mod.login(g.ws);
  assert.equal(state(g.last(1063)).canSelf, 1);
});

test('carts, accept, arrive, reward, deliver: the deposit comes back with the prize', () => {
  const h = harness();
  h.mod.handle(h.ws, 1040, Buffer.from([1]));
  const c = h.last(1060);
  assert.equal(c[0], 1); assert.equal(c[1], 3, 'three carts');
  assert.equal(c[2], 1, 'level 45 may take the first cart');
  assert.equal(c.at(-2), 2, 'two runs left (recorded panel)'); assert.equal(c.at(-1), 0);
  h.mod.handle(h.ws, 1040, Buffer.from([2]));
  assert.deepEqual([...h.last(1060)], [2, 0, 0, 0], 'no guild carts yet');

  h.mod.handle(h.ws, 1041, body(w => w.u8(1).i32(2).i32(20015)));
  assert.deepEqual([...h.last(1069)], [1, 1]);
  assert.equal(h.ws.role.copper, 50000, 'deposit paid');
  let s = state(h.last(1063));
  assert.deepEqual(s, { type: 1, status: 0, endNpc: 1480, dest: 20015, left: 1800, canSelf: 0, cart: 2, canReceive: 0, owner: 1 });
  assert.ok(h.last(1063).includes(Buffer.from('Kim Mãn Sơn')));

  h.mod.handle(h.ws, 1044, Buffer.alloc(0));
  assert.match(h.notes.at(-1), /chưa đến đích/);
  assert.equal(h.last(1065), undefined);

  Object.assign(h.ws.role, { scene: 20015, x: 25, y: 90 });
  h.t.now += 60000; h.mod.tick(h.ws);
  s = state(h.last(1063));
  assert.equal(s.status, 10); assert.equal(s.canReceive, 1); assert.equal(s.left, 1740);
  assert.deepEqual([...h.last(1066)], [1]);

  h.mod.handle(h.ws, 1044, Buffer.alloc(0));
  const r = h.last(1065);
  assert.equal(r.readInt32BE(0), 20); assert.equal(r.readDoubleBE(4), 50000); assert.equal(r.readInt32BE(12), 500);
  assert.equal(r[24], 4, 'four tokens to pick from');

  h.mod.handle(h.ws, 1045, body(w => w.i32(9999)));
  assert.deepEqual([...h.last(1069)], [2, 0]);
  h.mod.handle(h.ws, 1045, body(w => w.i32(2032)));
  assert.deepEqual([...h.last(1069)], [2, 1]);
  assert.deepEqual(h.granted, [[2032, 1]]);
  assert.equal(h.ws.role.copper, 50000 + 75000 + 50000);
  assert.equal(h.ws.role.zhenqi.now, 500);
  assert.equal(h.gm.gong, 20);
  s = state(h.last(1063));
  assert.equal(s.type, 0); assert.equal(s.canSelf, 1, 'one run left today');
});

test('the 30-minute limit fails the run; cancel gives up without the deposit; refusals', () => {
  const h = harness();
  h.mod.handle(h.ws, 1041, body(w => w.u8(1).i32(3).i32(20005)));
  assert.deepEqual([...h.last(1069)], [1, 0], 'level 45 cannot take the gold cart');
  h.mod.handle(h.ws, 1041, body(w => w.u8(1).i32(1).i32(20005)));
  h.mod.handle(h.ws, 1041, body(w => w.u8(1).i32(1).i32(20005)));
  assert.match(h.notes.at(-1), /trạng thái vận tiêu/);
  h.t.now += 1801 * 1000; h.mod.tick(h.ws);
  assert.equal(state(h.last(1063)).status, 13);
  assert.deepEqual([...h.last(1066)], [2]);
  h.mod.handle(h.ws, 1044, Buffer.alloc(0));
  assert.match(h.notes.at(-1), /thất bại/);
  h.mod.handle(h.ws, 1046, Buffer.alloc(0));
  assert.deepEqual([...h.last(1069)], [3, 1]);
  assert.equal(state(h.last(1063)).type, 0);
  assert.equal(h.ws.role.copper, 82000, 'deposit lost (18000, recorded)');
  for (let i = 0; i < 1; i++) { h.mod.handle(h.ws, 1041, body(w => w.u8(1).i32(1).i32(20005))); h.mod.handle(h.ws, 1046, Buffer.alloc(0)); }
  h.mod.handle(h.ws, 1041, body(w => w.u8(1).i32(1).i32(20005)));
  assert.match(h.notes.at(-1), /hết lượt/);
  assert.equal(state(h.last(1063)).canSelf, 0);
  h.t.now += 86400000; h.mod.login(h.ws);
  assert.equal(state(h.last(1063)).canSelf, 1, 'a new day');
  const far = harness(); far.ws.role.x = 10;
  far.mod.handle(far.ws, 1041, body(w => w.u8(1).i32(1).i32(20005)));
  assert.match(far.notes.at(-1), /Hàn Nã Sơn/);
  const none = harness({ guild: false });
  none.mod.handle(none.ws, 1041, body(w => w.u8(1).i32(1).i32(20005)));
  assert.match(none.notes.at(-1), /bang hội/);
});

test('the codec takes the fixed Vận tiêu bodies', () => {
  validate(1040, Buffer.from([1])); validate(1041, Buffer.alloc(9)); validate(1046, Buffer.alloc(0));
  assert.throws(() => validate(1041, Buffer.alloc(8)));
  assert.throws(() => validate(1045, Buffer.alloc(0)));
});
