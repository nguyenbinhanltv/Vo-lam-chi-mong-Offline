// Skill bar extras (docs/FEATURE-BACKLOG.md A4): S1404 QuickBar, S1405 Mental and S1406 Append follow
// S211; C1403 puts a bag item on the bar; C1402 picks the tâm pháp.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer, validate } = require('../src/network/codec.cjs');

function setup() {
  const packets = [];
  const ws = {
    ready: true,
    role: { id: 7, party: 1, head: 10, level: 20, scene: 20001, x: 90, y: 94,
      known: { 51011: { level: 1, slot: 1 }, 52008: { level: 1, slot: 0 } } },
  };
  const game = require('../src/gameplay/gameplay.cjs')({
    send: (peer, id, fn) => { const w = new Writer(); fn(w); packets.push({ id, b: w.bytes() }); },
    clients: new Set([ws]), save: () => {}, world: { observers: () => [ws] },
  });
  game.init(ws.role);
  ws.role.known = { 51011: { level: 1, slot: 1 }, 52008: { level: 1, slot: 0 } };
  ws.role.inventory.slots.push({ slot: 105, id: 1001, count: 3 });
  const send = (id, b) => { validate(id, b); packets.length = 0; game.handle(ws, id, b); };
  const barOf = () => {
    const p = packets.find((x) => x.id === 1404);
    const out = [];
    for (let i = 0; i < p.b[0]; i++) out.push([p.b[1 + i * 5], p.b.readInt32BE(2 + i * 5)]);
    return out;
  };
  return { ws, packets, send, barOf };
}

test('S1404/1405/1406 follow S211 with the skills on their slots', () => {
  const s = setup();
  s.send(201, Buffer.from([0, 0, 0xcb, 0x28, 3]));
  const ids = s.packets.map((p) => p.id);
  assert.deepEqual(ids.slice(ids.indexOf(211), ids.indexOf(211) + 4), [211, 1404, 1405, 1406]);
  const bar = s.barOf();
  assert.equal(bar.length, 10);
  assert.deepEqual(bar[0], [1, 51011]);
  assert.deepEqual(bar[2], [1, 52008]);
  assert.deepEqual(bar[4], [0, 0]);
  assert.equal(s.packets.find((p) => p.id === 1406).b.length, 1, 'no bonus levels');
});

test('C1403 puts a bag item on the bar, evicting the skill there, and 0 takes it off', () => {
  const s = setup();
  s.send(1403, Buffer.from([0, 105, 1]));
  assert.deepEqual(s.barOf()[0], [2, 1001]);
  assert.equal(s.ws.role.known[51011].slot, 0, 'the skill left slot 1');
  s.send(1403, Buffer.from([0, 105, 4]));
  const bar = s.barOf();
  assert.deepEqual([bar[0], bar[3]], [[0, 0], [2, 1001]], 'one bar entry per item');
  s.send(201, Buffer.from([0, 0, 0xc7, 0x43, 4]));
  assert.deepEqual(s.barOf()[3], [1, 51011], 'a skill dropped on the slot replaces the item');
  s.send(1403, Buffer.from([0, 105, 2]));
  s.send(1403, Buffer.from([0, 105, 0]));
  assert.deepEqual(s.barOf()[1], [0, 0]);
  s.send(1403, Buffer.from([0, 99, 2]));
  assert.equal(s.packets.length, 0, 'an empty bag slot is ignored');
});

test('C1402 picks a learned tâm pháp or clears it', () => {
  const s = setup();
  s.send(1402, Buffer.from([0, 0, 0xcb, 0x28]));
  assert.equal(s.packets.find((p) => p.id === 1405).b.readInt32BE(0), 52008);
  s.send(1402, Buffer.from([0, 0, 0x30, 0x39]));
  assert.equal(s.packets.length, 0, 'an unknown skill is refused');
  assert.equal(s.ws.role.mental, 52008);
});
