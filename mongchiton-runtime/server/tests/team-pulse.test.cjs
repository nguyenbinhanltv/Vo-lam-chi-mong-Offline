// Team HUD rows (S436) and minimap dots (S441) (docs/FEATURE-BACKLOG.md E9), with the client's readers from
// main.js (team plugin: readMember, readMinimap). Not recorded: the original needs a team with other players.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const createSocial = require('../src/gameplay/social.cjs');

const readMember = b => ({ id: b.readInt32BE(0), level: b.readUInt16BE(4), hp: b.readInt32BE(6), maxHp: b.readInt32BE(10), rest: b.length - 14 });
function readMinimap(b) {
  const dots = []; let o = 1;
  for (let n = b[0]; n > 0; n--, o += 8) dots.push({ id: b.readInt32BE(o), x: b.readInt16BE(o + 4), y: b.readInt16BE(o + 6) });
  return { dots, rest: b.length - o };
}

function setup() {
  const sent = [];
  const mk = (id, name, scene, x, y, hp) => ({ ready: true, id, role: { id, name, level: 10 + id, scene, x, y, party: 1, combat: { hp } } });
  const a = mk(1, 'A', 5, 10, 20, 70), b = mk(2, 'B', 5, 30, 40, 50), c = mk(3, 'C', 9, 1, 2, 90);
  const clients = new Set([a, b, c]);
  const social = createSocial({ send: (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ to: ws.role.id, id, b: w.bytes() }); },
    clients, roles: () => [a.role, b.role, c.role], save: () => {}, scenes: new Map(), stats: () => ({ hp: 100 }) });
  const invite = (from, to) => {
    social.handle(from, 421, new Writer().u8(0).i32(to.role.id).bytes());
    social.handle(to, 422, new Writer().u8(1).i32(from.role.id).bytes());
  };
  invite(a, b); invite(a, c);
  return { social, sent, a, b, c };
}

test('every second a teammate gets the dots of teammates in the same place and a row per teammate', () => {
  const { social, sent, a, c } = setup();
  sent.length = 0;
  social.tick(a);
  const mine = sent.filter(p => p.to === 1);
  const dots = readMinimap(mine.find(p => p.id === 441).b);
  assert.deepEqual(dots, { dots: [{ id: 1, x: 10, y: 20 }, { id: 2, x: 30, y: 40 }], rest: 0 }); // C is on another map
  assert.deepEqual(mine.filter(p => p.id === 436).map(p => readMember(p.b)),
    [{ id: 1, level: 11, hp: 70, maxHp: 100, rest: 0 }, { id: 2, level: 12, hp: 50, maxHp: 100, rest: 0 }, { id: 3, level: 13, hp: 90, maxHp: 100, rest: 0 }]);
  sent.length = 0;
  social.tick(a);
  assert.equal(sent.length, 0); // not again within the second
  a.socialPulse -= 1000;
  c.entity = { scene: 5, place: '5#run' }; a.entity = { scene: 5 };
  social.tick(a);
  assert.deepEqual(readMinimap(sent.find(p => p.id === 441).b).dots.map(d => d.id), [1, 2]); // a dungeon copy is its own place
});

test('no team, no pulse; the full team info follows every 10 s', () => {
  const { social, sent, a } = setup();
  const lone = { ready: true, role: { id: 9, name: 'Z', scene: 5 } };
  sent.length = 0;
  social.tick(lone);
  assert.equal(sent.length, 0);
  a.socialUpdated = Date.now(); a.socialPulse = Date.now();
  social.tick(a);
  assert.equal(sent.filter(p => p.id === 435).length, 0);
  a.socialUpdated -= 10001; a.socialPulse = Date.now();
  social.tick(a);
  assert.deepEqual(sent.map(p => p.id), [435]);
});
