// Bag deltas (docs/FEATURE-BACKLOG.md A4b): after the login S241, the original sends S242 Update with
// only the changed records and S243 Remove with the emptied slots (resolved-data/bag-deltas/).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');

function setup() {
  const packets = [];
  const ws = { ready: true, role: { id: 7, party: 1, head: 10, level: 60, scene: 20001, x: 90, y: 94 } };
  const game = require('../src/gameplay/gameplay.cjs')({
    send: (peer, id, fn) => { const w = new Writer(); fn(w); packets.push({ id, b: w.bytes() }); },
    clients: new Set([ws]), save: () => {}, world: { observers: () => [ws] },
  });
  game.init(ws.role);
  ws.role.inventory.slots = ws.role.inventory.slots.filter((it) => it.slot < 100);
  ws.role.inventory.slots.push({ slot: 108, id: 30201, count: 20, quality: 1 }, { slot: 110, id: 1001, count: 3 });
  const push = () => { packets.length = 0; game.inventory.snapshot(ws); return packets.map((p) => p.id); };
  return { ws, game, packets, push, slot: (n) => ws.role.inventory.slots.find((it) => it.slot === n) };
}

test('the first push is a full S241, then a count change is one S242 record shaped like the original', () => {
  const s = setup();
  assert.deepEqual(s.push(), [241]);
  s.slot(108).count = 19;
  assert.deepEqual(s.push(), [242]);
  // Recorded on the original after drinking a potion (slot 108, item 30201, 20 -> 19).
  assert.equal(s.packets[0].b.toString('hex'), '0001006c000075f9000000130101000000000000000000000000000000');
  assert.deepEqual(s.push(), [], 'nothing changed, nothing sent');
});

test('the last item of a stack is S243 with its slot; a new item is S242; a move is a full S241', () => {
  const s = setup();
  s.push();
  s.ws.role.inventory.slots = s.ws.role.inventory.slots.filter((it) => it.slot !== 108);
  assert.deepEqual(s.push(), [243]);
  assert.equal(s.packets[0].b.toString('hex'), '0001006c');
  s.ws.role.inventory.slots.push({ slot: 111, id: 1001, count: 1 });
  assert.deepEqual(s.push(), [242]);
  s.slot(110).slot = 112;
  assert.deepEqual(s.push(), [241], 'a slot filled and another emptied at once');
  s.ws.role.inventory.pages = 3;
  assert.deepEqual(s.push(), [241], 'a page change needs the list');
});

test('login forgets what was sent, so the next push is a full list again', () => {
  const s = setup();
  s.push();
  s.packets.length = 0;
  s.game.inventory.login(s.ws);
  assert.ok(s.packets.some((p) => p.id === 241 && p.b[0] === 2));
});
