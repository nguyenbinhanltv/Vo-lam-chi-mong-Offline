// Loop quests (docs/FEATURE-BACKLOG.md E9) against resolved-data/loop-task/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer } = require('../src/network/codec.cjs');
const create = require('../src/gameplay/tasks.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/loop-task/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id);
const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/tasks.json'), 'utf8'));
const daily = (catalog.tasks || catalog).find(d => d.id === 3002);
const npc = daily.acceptNpc;

// The client's reader k (chunk-2VQ6R7QO).
function readLoop(hex) {
  const b = Buffer.from(hex, 'hex');
  return { id: b.readInt32BE(0), type: b[4], loop: b.readUInt16BE(5), max: b.readUInt16BE(7), flags: b[9],
    difficulty: b[10], bonus: b[11], qi: b.readInt32BE(12), rest: b.subarray(16).toString('hex') };
}

function setup(roll = 0.35) {
  const sent = [];
  const ws = { ready: true, role: { level: 30, party: 1, scene: npc.sceneId, x: npc.x, y: npc.y, copper: 0 } };
  const t = create({ definitions: [daily], random: () => roll,
    send: (w, id, fn) => { const x = new Writer(); fn(x); sent.push([id, x.bytes().toString('hex')]); },
    save: () => {}, scenes: new Map([[npc.sceneId, { npcs: [npc] }]]), reward: () => {}, onChange: () => {},
    inventory: { grant: () => false, snapshot: () => {} } });
  return { t, ws, sent };
}
const loops = sent => sent.filter(p => p[0] === 1960).map(p => p[1]);
const ask = (id, quick = 0) => { const w = new Writer().i32(npc.id).i32(id).i16(0).i32(0).u8(quick); return w.bytes(); };

test('the recorded S1960 layouts parse with the client reader', () => {
  const s = rows.filter(r => r.id === 1960).map(r => readLoop(r.hex));
  assert.deepEqual(s.map(x => [x.id, x.type, x.loop, x.max, x.flags, x.difficulty, x.bonus, x.qi]), [
    [2100, 6, 0, 20, 0, 0, 0, 0], [3002, 3, 0, 20, 0, 0, 0, 0], [3002, 3, 0, 20, 3, 4, 3, 40],
    [3002, 3, 1, 20, 0, 0, 0, 0], [3002, 3, 1, 20, 3, 9, 3, 40]]);
  assert.equal(rows.find(r => r.dir === 'C').hex, ask(3002).toString('hex'));
});

test('login, accept and the C1940 hand-in replay the recorded S1960 bodies', () => {
  const { t, ws, sent } = setup(0.35); // difficulty 1 + floor(3.5) = 4, as recorded
  const at = tt => rows.filter(r => r.id === 1960 && r.t === tt).map(r => r.hex);
  t.login(ws);
  assert.deepEqual(loops(sent), at(12488341).slice(1));
  sent.length = 0;
  t.handle(ws, 302, new Writer().i32(npc.id).i32(3002).bytes());
  assert.deepEqual(loops(sent), at(13247290));
  sent.length = 0;
  t.handle(ws, 1940, ask(3002));
  assert.deepEqual(loops(sent), at(15973794));
  assert.equal(ws.role.tasks.active[3002], undefined);
});

test('twenty rounds a day, then the quest closes until tomorrow; quick, easier and richer get a notice', () => {
  const { t, ws, sent } = setup();
  const accept = () => t.handle(ws, 302, new Writer().i32(npc.id).i32(3002).bytes());
  for (let i = 0; i < 20; i++) { accept(); t.handle(ws, 1940, ask(3002)); }
  assert.equal(readLoop(loops(sent).at(-1)).loop, 20);
  sent.length = 0;
  accept();
  assert.equal(ws.role.tasks.active[3002], undefined);
  ws.role.tasks.loops[3002].day -= 86400000;
  accept();
  assert.ok(ws.role.tasks.active[3002]);
  sent.length = 0;
  t.handle(ws, 1940, ask(3002, 1));
  assert.equal(sent.at(-1)[0] !== 1960, true);
  assert.ok(ws.role.tasks.active[3002]);
  for (const id of [1941, 1942]) {
    sent.length = 0;
    assert.equal(t.handle(ws, id, new Writer().i32(3002).bytes()), true);
    assert.equal(sent.length, 1);
  }
  assert.throws(() => t.handle(ws, 1940, Buffer.alloc(8)), /length/);
});
