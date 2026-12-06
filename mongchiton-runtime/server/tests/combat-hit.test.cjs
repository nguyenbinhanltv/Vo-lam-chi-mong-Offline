// S109 hit layout and the monster basic-attack rhythm (S824 swing, then S109), both as recorded on the
// original server (combat/hit.cjs).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const { writeHit, writeSwing, SWING_MS, LETHAL } = require('../src/combat/hit.cjs');
const monsterAI = require('../src/gameplay/monster-ai.cjs');

const bytes = (fn) => { const w = new Writer(); fn(w); return w.bytes(); };

test('S109 is attacker, target, skill, damage, flags, hp left (client landHit order)', () => {
  // Recorded: a monster's basic attack for 1 damage, the player left on 6315 HP.
  const recorded = Buffer.from('40007a8800c6d980000000000000000100000018ab', 'hex');
  assert.deepEqual(bytes((w) => writeHit(w, { attacker: 0x40007a88, target: 0xc6d980, skill: 0, damage: 1, hp: 6315 })), recorded);
  const kill = bytes((w) => writeHit(w, { attacker: 1, target: 2, skill: 50000, damage: 30, hp: 0 }));
  assert.equal(kill.readInt32BE(8), 50000);
  assert.equal(kill[16], LETHAL, 'a killing blow carries the lethal flag');
  assert.equal(kill.readInt32BE(17), 0);
});

test('S824 swing body matches the recording', () => {
  assert.deepEqual(bytes((w) => writeSwing(w, 0x40007b10, 0xc6d980, 1235)), Buffer.from('40007b1000c6d98004d3', 'hex'));
});

function setup() {
  const sent = [], hurts = [];
  const player = { id: 7, x: 11, y: 10, peer: { ready: true, role: { id: 7 } } };
  const monster = { id: 0x40000001, cfgId: 100, hp: 50, x: 10, y: 10, spawnX: 10, spawnY: 10, entity: { id: 0x40000001, scene: 1 } };
  const entities = new Map([[7, player], [monster.id, monster.entity]]);
  const world = { instances: new Map([[1, { entities }]]), observers: () => [player.peer], move() {} };
  const ai = monsterAI({
    world, collision: { canStep: () => true }, effects: { blocked: () => false },
    send: (ws, id, fn) => sent.push({ id, b: bytes(fn) }),
    alive: () => true, hurt: (ws, d) => hurts.push([ws.role.id, d.id]), random: () => 0,
  });
  ai.engage(monster, player.peer);
  return { ai, sent, hurts, player, monster, actors: new Map([[monster.id, monster]]) };
}

test('a monster swings (S824, no S214) and the hit lands SWING_MS later', () => {
  const s = setup();
  s.ai.tick(1, s.actors, 1000);
  assert.deepEqual(s.sent.map((p) => p.id), [824]);
  assert.equal(s.sent[0].b.readUInt16BE(8), SWING_MS);
  assert.equal(s.hurts.length, 0, 'nothing lands with the swing');
  s.ai.tick(1, s.actors, 1000 + SWING_MS - 1);
  assert.equal(s.hurts.length, 0);
  s.ai.tick(1, s.actors, 1000 + SWING_MS);
  assert.deepEqual(s.hurts, [[7, s.monster.id]]);
});

test('a swing does not land if the target ran out of reach or the monster died', () => {
  const s = setup();
  s.ai.tick(1, s.actors, 1000);
  s.player.x = 20;
  s.ai.tick(1, s.actors, 1000 + SWING_MS);
  assert.equal(s.hurts.length, 0);
  const t = setup();
  t.ai.tick(1, t.actors, 1000);
  t.monster.hp = 0;
  t.ai.tick(1, t.actors, 1000 + SWING_MS);
  assert.equal(t.hurts.length, 0);
});
