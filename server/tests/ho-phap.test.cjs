// Hộ Pháp Trợ Chiến and saved training points (docs/FEATURE-BACKLOG.md C1b).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer } = require('../src/network/codec.cjs');
const hoPhapModule = require('../src/gameplay/ho-phap.cjs');
const troChien = require('../src/gameplay/tro-chien.cjs');

const recorded = fs.readFileSync(path.join(__dirname, '../../resolved-data/tro-chien/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id).map(r => ({ ...r, body: Buffer.from(r.hex, 'hex') }));

function harness(t = { now: new Date(2026, 11, 6, 10).getTime() }) {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, body: w.bytes() }); };
  const changed = [];
  const hoPhap = hoPhapModule({ send, save: () => {}, changed: ws => changed.push(ws), now: () => t.now });
  const ws = { ready: true, role: { id: 1, level: 13, scene: 20001, x: 85, y: 92, copper: 0 } };
  return { hoPhap, ws, sent, changed, t, send };
}

test('a fresh Hộ Pháp is the recorded one byte for byte', () => {
  const { hoPhap, ws, sent } = harness();
  hoPhap.handle(ws, 50697, Buffer.alloc(0));
  const theirs = recorded.find(r => r.id === 50698).body;
  assert.equal(sent[0].body.toString('hex'), theirs.toString('hex'));
});

test('training earns 1 tu vi a minute up to 240, the train task counts minutes, kills count', () => {
  const { hoPhap, ws, t } = harness();
  for (let i = 0; i < 300; i++) hoPhap.trained(ws.role, 60000);
  let s = hoPhap.state(ws.role);
  assert.equal(s.minuteExp, 240); assert.equal(s.exp, 240); assert.equal(s.progress[0], 300);
  assert.equal(hoPhap.level(ws.role), 2); // 240 >= 100 (level 2), < 300 (level 3)
  hoPhap.killed(ws.role);
  assert.equal(s.progress[2], 1);
  t.now += 24 * 3600 * 1000; // a new day at 0h resets the daily part, not the exp
  s = hoPhap.state(ws.role);
  assert.deepEqual([s.minuteExp, s.progress, s.exp], [0, [0, 0, 0], 240]);
});

test('claims pay once a task is done; the completion reward needs all three', () => {
  const { hoPhap, ws, sent, changed } = harness();
  const claim = i => hoPhap.handle(ws, 50699, Buffer.from([i]));
  claim(0);
  assert.equal(ws.role.copper, 0, 'not done yet');
  for (let i = 0; i < 60; i++) hoPhap.trained(ws.role, 60000);
  claim(0); claim(0);
  assert.equal(ws.role.copper, 2000);
  assert.equal(hoPhap.state(ws.role).exp, 60 + 40);
  assert.equal(changed.length, 1);
  claim(3);
  assert.equal(hoPhap.state(ws.role).allClaimed, 0);
  assert.ok(sent.every(p => p.id === 50698));
});

test('saved points: save, list in Train, train at one, delete', () => {
  const { hoPhap, ws, sent, send, t } = harness();
  const auto = { handle: w => { w.auto = {}; }, stop: w => { w.auto = null; } };
  const warps = [];
  const tc = troChien({ send, save: () => {}, auto, hoPhap, now: () => t.now,
    warp: (w, scene, x, y) => { warps.push([scene, x, y]); w.ready = false; }, spotTile: () => null });
  tc.handle(ws, 50629, Buffer.from([1]));
  tc.handle(ws, 50629, Buffer.from([1])); // the same tile once
  ws.role.x = 90; tc.handle(ws, 50629, Buffer.from([1]));
  ws.role.x = 95; tc.handle(ws, 50629, Buffer.from([1])); // only two at Hộ Pháp level 1
  assert.deepEqual(tc.state(ws.role).marks, [{ scene: 20001, x: 85, y: 92 }, { scene: 20001, x: 90, y: 92 }]);
  const train = sent.filter(p => p.id === 50618).at(-1).body;
  assert.equal(train[5], 5, 'maxSelect 5 at level 1');
  assert.ok(train.includes(Buffer.concat([Buffer.from('00004e21005a005c', 'hex'), Buffer.from([0, 16]), Buffer.from('Chung Nam Sơn 2')])));
  const pick = Buffer.alloc(13); pick[0] = 1; pick.writeInt32BE(20001, 1); pick.writeInt16BE(85, 9); pick.writeInt16BE(92, 11);
  tc.handle(ws, 50619, pick);
  t.now += 1000; tc.tick(ws);
  assert.deepEqual(warps, [[20001, 85, 92]]);
  assert.match(sent.filter(p => p.id === 50614).at(-1).body.toString(), /điểm treo - Chung Nam Sơn 2/);
  const del = Buffer.alloc(9); del[0] = 2; del.writeInt32BE(20001, 1); del.writeInt16BE(85, 5); del.writeInt16BE(92, 7);
  tc.handle(ws, 50629, del);
  assert.deepEqual(tc.state(ws.role).marks, [{ scene: 20001, x: 90, y: 92 }]);
});

test('Hộ Pháp unlocks at levels 3, 6 and 9 raise the chosen spots and saved points', () => {
  const { hoPhap, ws } = harness();
  hoPhap.state(ws.role).exp = 300; // level 3
  assert.equal(hoPhap.level(ws.role), 3);
  assert.equal(hoPhap.trainUnlocks(ws.role), 1);
  hoPhap.state(ws.role).exp = 4500; // level 10
  assert.equal(hoPhap.level(ws.role), 10);
  assert.equal(hoPhap.title(ws.role), 'Thần Long Hộ Pháp');
  assert.equal(hoPhap.trainUnlocks(ws.role), 3);
});
