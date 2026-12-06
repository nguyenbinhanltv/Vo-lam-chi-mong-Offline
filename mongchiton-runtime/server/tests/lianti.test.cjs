// Luyện thể (docs/FEATURE-BACKLOG.md C2) against the original's replies in resolved-data/lianti/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { MIRROR } = require('../src/build.cjs'); // pinned: these tests check the mirrored build's bodies
const fs = require('node:fs');
const path = require('node:path');
const { Writer } = require('../src/network/codec.cjs');
const createLianti = require('../src/gameplay/lianti.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/lianti/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id);
const recorded = id => Buffer.from(rows.find(r => r.id === id && r.dir === 'S').hex, 'hex');

function harness(slots = [], rolls = []) {
  const sent = [], granted = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, body: w.bytes() }); };
  const lianti = createLianti({ send, save: () => {}, grant: (ws, id, n) => { granted.push([id, n]); return true; },
    random: () => (rolls.length ? rolls.shift() : 0.99), build: MIRROR });
  const ws = { ready: true, role: { id: 1, inventory: { pages: 1, slots } } };
  const open = Buffer.from([5, 0, 0, 0, 0]);
  const act = (a, v = 0) => { const b = Buffer.alloc(5); b[0] = a; b.writeInt32BE(v, 1); lianti.handle(ws, 745, b); };
  return { lianti, ws, sent, granted, open, act };
}

test('opening the tab sends the recorded config and a new role\'s state', () => {
  const { lianti, ws, sent, open } = harness();
  assert.equal(lianti.handle(ws, 740, open), true);
  assert.deepEqual(sent.map(p => p.id), [750, 757]);
  const theirs = recorded(750);
  // The live build appends 101 bytes the mirrored reader never reads.
  assert.equal(sent[0].body.toString('hex'), theirs.subarray(0, theirs.length - 101).toString('hex'));
  // So does its S757: 17 bytes past the 49 the reader takes, all 0.
  assert.equal(sent[1].body.toString('hex'), recorded(757).subarray(0, 49).toString('hex'));
  assert.equal(lianti.handle(ws, 740, Buffer.from([3, 0, 0, 0, 0])), false, 'other systems pass through');
});

test('on the live build S750 matches the recording byte for byte', () => {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, body: w.bytes() }); };
  const lianti = createLianti({ send, save() {}, build: 'c4e0fb041d42' });
  lianti.handle({ ready: true, role: { id: 1, inventory: { pages: 1, slots: [] } } }, 740, Buffer.from([5, 0, 0, 0, 0]));
  assert.equal(sent[0].body.toString('hex'), recorded(750).toString('hex'));
});

test('foods fill the bars to the realm caps, then upgrades take Bồ Đề Đơn', () => {
  const { lianti, ws, sent, act } = harness([{ slot: 100, id: 30501, count: 25 }, { slot: 101, id: 1222, count: 2 }], [0.9, 0.1]);
  const use = () => lianti.use(ws, { id: 30501 });
  act(2); // nothing eaten yet
  assert.equal(sent.at(-1).id, 757);
  assert.equal(sent.find(p => p.id === 758).body[2], 2, 'refused');
  for (let i = 0; i < 10; i++) use();
  assert.deepEqual(ws.role.lianti.values.slice(0, 5), [100, 7, 5, 30, 15]);
  for (let i = 0; i < 12; i++) use(); // two too many
  assert.equal(ws.role.lianti.used, 20);
  assert.deepEqual(ws.role.lianti.values.slice(0, 5), [200, 15, 10, 60, 30]);
  assert.equal(ws.role.inventory.slots.find(it => it.id === 30501).count, 5);
  assert.deepEqual(createLianti.add(ws.role), [60, 30, 0, 0, 200, 15, 10]);
  act(2); // roll 0.9 >= 50%: fails, +500 blessing
  assert.deepEqual([ws.role.lianti.realm, ws.role.lianti.lucky], [1, 500]);
  act(2); // roll 0.1: succeeds
  assert.deepEqual([ws.role.lianti.realm, ws.role.lianti.used, ws.role.lianti.lucky], [2, 0, 0]);
  assert.equal(ws.role.inventory.slots.some(it => it.id === 1222), false);
  sent.length = 0;
  assert.equal(lianti.use(ws, { id: 30501 }), true);
  assert.match(sent[0].body.toString(), /Thịt Cáo Đỏ/);
});

test('the magic pill needs realm 4 and always works; a full blessing always works', () => {
  const { ws, act } = harness([{ slot: 100, id: 9113, count: 2 }, { slot: 101, id: 1222, count: 9 }]);
  ws.role.lianti = { realm: 3, used: 34, lucky: 0, values: Array(10).fill(0) };
  act(3);
  assert.equal(ws.role.lianti.realm, 3);
  ws.role.lianti.lucky = 900;
  act(2);
  assert.equal(ws.role.lianti.realm, 4);
  ws.role.lianti.used = 40;
  act(3);
  assert.equal(ws.role.lianti.realm, 5);
  assert.equal(ws.role.inventory.slots.find(it => it.id === 9113).count, 1);
});

test('the realm foods drop from their monster in their map', () => {
  const { lianti, ws, granted } = harness([], [0.1, 0.9]);
  assert.equal(lianti.killed(ws, { name: 'Hươu', entity: { scene: 20001 } }), true);
  assert.equal(lianti.killed(ws, { name: 'Hươu', entity: { scene: 20003 } }), false, 'wrong map');
  assert.equal(lianti.killed(ws, { name: 'Cáo Đỏ', entity: { scene: 20003 } }), false, 'roll missed');
  assert.deepEqual(granted, [[30501, 1]]);
});
