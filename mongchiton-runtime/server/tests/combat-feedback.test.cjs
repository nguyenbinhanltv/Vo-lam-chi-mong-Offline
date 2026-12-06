// Support-cast and level-up packets as recorded on the original server (docs/FEATURE-BACKLOG.md A3):
// a support cast is S214 with no target list plus S219 (e2 effect at the caster's tile) when the skill
// has one; a level-up is S112 type 0 "Chúc mừng đạt cấp N", S113, then S117 with the role id.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');

function setup() {
  const packets = [];
  const ws = {
    ready: true,
    entity: { id: 100001 },
    role: { id: 100001, party: 1, head: 10, level: 50, scene: 20001, x: 90, y: 94,
      known: { 52008: { level: 10, slot: 0 }, 52006: { level: 1, slot: 0 } } },
  };
  const game = require('../src/gameplay/gameplay.cjs')({
    send: (peer, id, fn) => { const w = new Writer(); fn(w); packets.push({ id, b: w.bytes() }); },
    clients: new Set([ws]), save: () => {}, world: { observers: () => [ws] },
  });
  game.init(ws.role);
  const cast = (skill) => {
    const b = Buffer.alloc(8);
    b.writeInt32BE(skill);
    b.writeUInt32BE(ws.role.id, 4);
    ws.role.combat.castUntil = 0;
    ws.role.combat.cooldowns = {};
    ws.role.combat.hp = 1;
    game.handle(ws, 200, b);
  };
  return { ws, packets, cast };
}

test('a support cast is S214 with no targets, then S219 at the caster tile for e2 skills', () => {
  const s = setup();
  s.cast(52008);
  const c = s.packets.find((p) => p.id === 214);
  assert.equal(c.b.length, 9, 'u32 caster, i32 skill, u8 0 targets');
  assert.equal(c.b[8], 0);
  const fx = s.packets.find((p) => p.id === 219);
  assert.deepEqual([fx.b.readUInt32BE(0), fx.b.readInt32BE(4), fx.b.readInt16BE(8), fx.b.readInt16BE(10)], [100001, 52008, 90, 94]);
  s.packets.length = 0;
  s.cast(52006);
  assert.ok(s.packets.some((p) => p.id === 214));
  assert.equal(s.packets.some((p) => p.id === 219), false, 'Cách Không has no e2 effect');
});

test('a level-up sends the congratulation, S113, then S117 to everyone around', () => {
  const s = setup();
  s.cast(52008);
  assert.equal(s.packets.some((p) => p.id === 117), false, 'no effect without a level change');
  s.packets.length = 0;
  s.ws.role.level = 51;
  s.cast(52008);
  const ids = s.packets.map((p) => p.id).filter((id) => [112, 113, 117].includes(id));
  const at = ids.indexOf(117);
  assert.ok(at > 0 && ids[at - 1] === 113, 'S117 follows S113');
  const msg = s.packets.find((p) => p.id === 112 && p.b[0] === 0 && p.b.subarray(3).toString().startsWith('Chúc mừng'));
  assert.equal(msg.b.subarray(3).toString(), 'Chúc mừng đạt cấp 51');
  assert.equal(s.packets.find((p) => p.id === 117).b.readUInt32BE(0), 100001);
});
