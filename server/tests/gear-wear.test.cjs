// Gear durability wear (docs/FEATURE-BACKLOG.md A4c, resolved-data/gear-wear/): an attack cast may take
// 1 durability off one worn piece, pushed as a single S242 record.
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
  ws.role.inventory.slots = ws.role.inventory.slots.filter((it) => it.slot >= 100);
  ws.role.inventory.slots.push({ slot: 1, id: 101131, count: 1 }, { slot: 3, id: 103131, count: 1 });
  return { ws, game, packets };
}
const seq = (...v) => () => v.shift();

test('gear from the catalog starts at full durability (150, as recorded)', () => {
  const s = setup();
  s.game.inventory.body(s.ws);
  const p = s.packets.find((x) => x.id === 241);
  // u8 kind, u8 pages, u16 n, then the record: slot, id, count, quality, flags, dur ... durMax
  assert.equal(p.b.readInt32BE(4 + 12), 150);
  assert.equal(s.ws.role.inventory.slots.find((it) => it.slot === 1).durMax, 150);
});

test('a wear roll takes 1 off one worn piece and pushes it as one S242 record', () => {
  const s = setup();
  assert.equal(s.game.inventory.wear(s.ws, seq(0.9)), false, 'most casts wear nothing');
  assert.equal(s.packets.length, 0);
  assert.equal(s.game.inventory.wear(s.ws, seq(0.01, 0.99)), true);
  const p = s.packets.find((x) => x.id === 242);
  assert.equal(p.b.readUInt16BE(0), 1);
  assert.equal(p.b.readInt16BE(2), 3, 'the second worn piece was picked');
  assert.equal(p.b.readInt32BE(14), 149);
  assert.equal(s.ws.role.inventory.slots.find((it) => it.slot === 3).dur, 149);
});

test('a piece at 0 does not wear further', () => {
  const s = setup();
  for (const it of s.ws.role.inventory.slots) if (it.slot < 100) { it.durMax = 150; it.dur = 0; }
  assert.equal(s.game.inventory.wear(s.ws, seq(0.01, 0)), false);
});
