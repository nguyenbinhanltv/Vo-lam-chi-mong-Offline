// Weapon look choice (docs/FEATURE-BACKLOG.md A6): S254 at login after S1441, C271 picks which worn
// weapon-look item (slots 17, 18, 14, 52) the client shows.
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
  const pick = (id) => { const b = Buffer.alloc(4); b.writeInt32BE(id); packets.length = 0; game.handle(ws, 271, b); };
  return { ws, game, packets, pick };
}

test('C271 picks a worn weapon-look item and S254 echoes it; anything else is refused', () => {
  const s = setup();
  s.ws.role.inventory.slots.push({ slot: 17, id: 115101, count: 1 }, { slot: 18, id: 116101, count: 1 }, { slot: 105, id: 114999, count: 1 });
  s.pick(116101);
  assert.equal(s.packets.find((p) => p.id === 254).b.readInt32BE(0), 116101);
  assert.equal(s.ws.role.weaponLook, 116101);
  s.pick(114999);
  assert.equal(s.packets.length, 0, 'an item in the bag is not a weapon look');
  s.pick(0);
  assert.equal(s.packets.find((p) => p.id === 254).b.readInt32BE(0), 0);
});

test('login sends S254 right after S1441, 0 when the saved pick is no longer worn', () => {
  const s = setup();
  s.ws.role.weaponLook = 115101;
  s.packets.length = 0;
  s.game.inventory.login(s.ws);
  const ids = s.packets.map((p) => p.id);
  assert.equal(ids[ids.indexOf(1441) + 1], 254);
  assert.equal(s.packets.find((p) => p.id === 254).b.readInt32BE(0), 0);
});
