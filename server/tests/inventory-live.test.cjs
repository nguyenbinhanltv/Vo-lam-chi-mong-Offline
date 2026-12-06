// C260's second form on the live build c4e0fb041d42 (docs/BUILD-c4e0fb041d42.md): the reply to S255 UseAsk.
// CLIENT_BUILD is read when src/build.cjs loads, and node --test runs each file in its own process.
process.env.CLIENT_BUILD = 'c4e0fb041d42';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');

test('the live build takes the 15-byte confirm form of C260 without using anything', () => {
  const packets = [], ws = { role: { combat: { hp: 100, mp: 50 } } };
  const inv = require('../src/gameplay/inventory.cjs')({ send: (_, id, fn) => { const w = new Writer(); fn(w); packets.push({ id, b: w.bytes() }); },
    save: () => {}, stats: () => ({ hp: 1000, mp: 500 }), mana: () => ws.role.combat.mp, self: () => {}, sheet: () => {} });
  inv.login(ws);
  const before = JSON.stringify(ws.role.inventory.slots);
  const sent = packets.length;
  const confirm = new Writer().i32(900001).i16(100).i32(1).u8(1).i32(77).bytes();
  assert.equal(confirm.length, 15);
  assert.equal(inv.handle(ws, 260, confirm), true);
  assert.equal(JSON.stringify(ws.role.inventory.slots), before, 'no S255 was sent, so nothing is confirmed');
  assert.equal(packets.length, sent);
  // The plain 10-byte form still works on this build.
  assert.equal(inv.handle(ws, 260, new Writer().i32(900001).i16(100).i32(1).bytes()), true);
  assert.notEqual(JSON.stringify(ws.role.inventory.slots), before);
});
