// "Tinh Linh" (build c4e0fb041d42, main.js plugin "tinhlinh"): C3151 Open / C3153 Pick, S3152 State.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const { MIRROR, LIVE } = require('../src/build.cjs');
const createTinhLinh = require('../src/gameplay/tinh-linh.cjs');

function harness(role = { id: 1 }, build = LIVE) {
  const sent = []; let saves = 0;
  const m = createTinhLinh({ send: (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, b: w.bytes() }); }, save: () => saves++, build });
  return { m, sent, ws: { role }, saves: () => saves };
}
// The client's reader Mj: u8 open, i32 pick.
const state = b => { assert.equal(b.length, 5); return { open: b[0], pick: b.readInt32BE(1) }; };
const pick = (id, on) => { const b = Buffer.alloc(5); b.writeInt32BE(id, 0); b[4] = on ? 1 : 0; return b; };

test('Open answers closed with the saved pick', () => {
  const h = harness({ id: 1, tinhLinhPick: 734354 });
  assert.equal(h.m.handle(h.ws, 3151, Buffer.alloc(0)), true);
  assert.equal(h.sent[0].id, 3152);
  assert.deepEqual(state(h.sent[0].b), { open: 0, pick: 734354 });
  assert.throws(() => h.m.handle(h.ws, 3151, Buffer.from([0])), /length/);
});

test('Pick of a spirit never used gets the notice and changes nothing', () => {
  const h = harness();
  h.m.handle(h.ws, 3153, pick(734354, true));
  assert.deepEqual(h.sent.map(s => s.id), [112, 3152]);
  assert.deepEqual(state(h.sent[1].b), { open: 0, pick: 0 });
  assert.equal(h.saves(), 0);
  assert.throws(() => h.m.handle(h.ws, 3153, Buffer.alloc(4)), /length/);
});

test('a used spirit can be picked and unpicked, and is saved', () => {
  const h = harness({ id: 1, itemUsed: { 734354: 1, 734503: 2 } });
  h.m.handle(h.ws, 3153, pick(734503, true));
  assert.equal(h.ws.role.tinhLinhPick, 734503);
  assert.deepEqual(state(h.sent.at(-1).b).pick, 734503);
  h.m.handle(h.ws, 3153, pick(734354, false));
  assert.equal(h.ws.role.tinhLinhPick, 734503, 'unticking another spirit keeps the pick');
  h.m.handle(h.ws, 3153, pick(734503, false));
  assert.equal(h.ws.role.tinhLinhPick, 0);
  assert.equal(h.saves(), 2);
});

test('dormant on the mirrored build', () => {
  const h = harness({ id: 1 }, MIRROR);
  assert.equal(h.m.handle(h.ws, 3151, Buffer.alloc(0)), false);
  assert.equal(h.sent.length, 0);
});
