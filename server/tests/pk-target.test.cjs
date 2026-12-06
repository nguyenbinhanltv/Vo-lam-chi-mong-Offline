// "PK mục tiêu" (build c4e0fb041d42, chunk-MNJTLVCH writer `P` / reader `j`): C806 is stored on the role and comes
// back once per connection as S819.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const { MIRROR, LIVE } = require('../src/build.cjs');
const createPkTarget = require('../src/gameplay/pk-target.cjs');

function harness(build = LIVE) {
  const sent = []; let saves = 0;
  const m = createPkTarget({ send: (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, b: w.bytes() }); }, save: () => saves++, build });
  return { m, sent, saves: () => saves };
}
// The client's writer `P`.
function body(flags, capX, lists) {
  const w = new Writer();
  w.u16(flags).u8(capX);
  for (const rows of lists) { w.u8(rows.length); for (const r of rows) w.u32(r.id).str(r.name).u16(r.level); }
  return w.bytes();
}

test('a saved config comes back as S819 1 + the same body, once per connection', () => {
  const h = harness();
  const ws = { role: { id: 1 } };
  const lists = [[{ id: 7, name: 'Người A', level: 30 }], [{ id: 9, name: 'Người B', level: 45 }]];
  const b = body(0b1001000011, 10, lists);
  assert.equal(h.m.handle(ws, 806, b), true);
  assert.equal(h.saves(), 1);
  assert.deepEqual(ws.role.pkTarget, { flags: 0b1001000011, capX: 10, lists });
  h.m.login(ws); h.m.login(ws);
  assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0].id, 819);
  assert.deepEqual([...h.sent[0].b], [1, ...b]);
});

test('nothing saved answers S819 0 so the client uploads its own copy', () => {
  const h = harness();
  h.m.login({ role: { id: 2 } });
  assert.deepEqual(h.sent.map(s => [s.id, [...s.b]]), [[819, [0]]]);
});

test('the body is normalised like the client does, and malformed bodies are rejected', () => {
  const ws = { role: { id: 1 } }, h = harness();
  h.m.handle(ws, 806, body(0xffff, 200, [[{ id: 5, name: 'x', level: 1 }, { id: 5, name: 'x', level: 1 }], [{ id: 5, name: 'x', level: 1 }, { id: 0, name: '', level: 0 }]]));
  assert.deepEqual(ws.role.pkTarget, { flags: 0x3ff, capX: 99, lists: [[{ id: 5, name: 'x', level: 1 }], []] });
  const many = Array.from({ length: 21 }, (_, i) => ({ id: i + 1, name: '', level: 1 }));
  for (const bad of [Buffer.alloc(2), body(0, 1, [many, []]), Buffer.concat([body(0, 1, [[], []]), Buffer.from([0])]), body(0, 1, [[{ id: 1, name: 'x'.repeat(65), level: 1 }], []])])
    assert.throws(() => h.m.handle(ws, 806, bad), /pk target/);
});

test('dormant on the mirrored build', () => {
  const h = harness(MIRROR);
  assert.equal(h.m.handle({ role: {} }, 806, body(0, 1, [[], []])), false);
  h.m.login({ role: { id: 1 } });
  assert.equal(h.sent.length, 0);
});
