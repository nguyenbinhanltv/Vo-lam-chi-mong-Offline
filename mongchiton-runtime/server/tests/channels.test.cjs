// Channels (docs/FEATURE-BACKLOG.md B1): layouts and order checked against resolved-data/channels/.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer, validate } = require('../src/network/codec.cjs');

function setup(clock = { t: 1e6 }) {
  const packets = [], removed = [];
  const mk = (id, ch) => ({ ready: true, channel: ch, entity: { id }, role: { id, scene: 20001, x: 90, y: 94, combat: {} } });
  const a = mk(1, 1), b = mk(2, 1), c = mk(3, 2);
  const ch = require('../src/gameplay/channels.cjs')({
    send: (peer, id, fn) => { const w = new Writer(); fn(w); packets.push({ peer, id, b: w.bytes() }); },
    world: { remove: (e) => removed.push(e) }, clients: new Set([a, b, c]), now: () => clock.t,
  });
  const send = (ws, id, body) => { validate(id, body); packets.length = 0; ch.handle(ws, id, body); };
  return { ch, a, b, c, packets, removed, send, clock };
}
const str = (b, o) => { const n = b.readUInt16BE(o); return [b.toString('utf8', o + 2, o + 2 + n), o + 2 + n]; };

test('C1900 lists every channel with its players, capacity 2000 and no phone-only channel', () => {
  const s = setup();
  s.send(s.a, 1900, Buffer.alloc(0));
  const p = s.packets.find((x) => x.id === 1910).b;
  assert.equal(p.readInt32BE(0), 1, 'server number');
  assert.equal(p[4], 8);
  let o = 5; const rows = [];
  for (let i = 0; i < p[4]; i++) { const id = p[o]; const [name, next] = str(p, o + 1); rows.push([id, name, p.readInt32BE(next)]); o = next + 4; }
  assert.deepEqual(rows.slice(0, 2), [[1, 'Kênh 1', 2], [2, 'Kênh 2', 1]]);
  assert.deepEqual([p.readInt32BE(o), p[o + 4], p[o + 5], p.length], [2000, 0, 1, o + 6]);
});

test('C1901 in combat only answers with the seconds left; out of combat re-enters the scene on the channel', () => {
  const s = setup();
  s.a.role.combat.inCombatUntil = s.clock.t + 8200;
  s.send(s.a, 1901, Buffer.from([3]));
  assert.deepEqual(s.packets.map((x) => x.id), [112]);
  assert.equal(str(s.packets[0].b, 1)[0], 'Sau khi rời trạng thái chiến đấu có thể đổi kênh, còn: 9 giây');
  s.clock.t += 9000;
  s.send(s.a, 1901, Buffer.from([3]));
  assert.deepEqual(s.packets.map((x) => x.id), [102, 1911]);
  assert.deepEqual([...s.packets[0].b], [0, 0, 0x4e, 0x21, 0, 90, 0, 94, 0], 'same scene and tile');
  // Recorded after a switch to Kênh 1: 01 "Kênh 1" 01 00.
  assert.equal(s.packets[1].b.toString('hex'), '0300074bc3aa6e6820330100');
  assert.equal(s.a.channel, 3);
  assert.equal(s.a.ready, false);
  assert.equal(s.removed.length, 1);
  s.send(s.a, 1901, Buffer.from([3]));
  assert.equal(s.packets.length, 0, 'already there (the client says so itself)');
});

test('the login S1911 is mode 0, and S1913 counts players on the same scene and channel', () => {
  const s = setup();
  s.packets.length = 0;
  s.ch.tick(s.a);
  assert.deepEqual(s.packets.map((x) => x.id), [1911, 1913]);
  assert.equal(s.packets[0].b.toString('hex'), '0100074bc3aa6e6820310000');
  assert.equal(s.packets[1].b.readUInt16BE(0), 2, 'c is on channel 2');
  s.packets.length = 0;
  s.ch.tick(s.a); s.clock.t += 2500; s.ch.tick(s.a);
  assert.equal(s.packets.length, 0, 'unchanged count is not re-sent');
  s.b.channel = 2; s.clock.t += 2500; s.ch.tick(s.a);
  assert.equal(s.packets.find((x) => x.id === 1913).b.readUInt16BE(0), 1);
});

test('a player on channel 2 joins its own copy of the scene in the world', () => {
  const World = require('../src/world/world.cjs');
  const world = new World.World({ enter() {}, leave() {} });
  const on = (ch, id) => ({ id, scene: 20001, x: 90, y: 94, peer: { channel: ch }, write() {} });
  const one = on(1, 11), two = on(2, 12), three = on(2, 13);
  for (const e of [one, two, three]) world.add(e);
  assert.equal(world.key(one), 20001);
  assert.equal(world.key(two), '20001@2');
  const near = [...world.nearby(world.key(two), 90, 94)].map((e) => e.id);
  assert.deepEqual(near.sort(), [12, 13], 'channel 1 is not seen from channel 2');
});

test('S1913 goes out again after every scene entry, since the client hides it on entry', () => {
  const s = setup();
  s.ch.tick(s.a);
  s.packets.length = 0;
  s.a.entity = { id: 1 }; // a new entity: the role re-entered a scene
  s.ch.tick(s.a);
  assert.deepEqual(s.packets.map((x) => x.id), [1913]);
});
