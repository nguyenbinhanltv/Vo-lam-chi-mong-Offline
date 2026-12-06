// Settings and the newbie guide (docs/FEATURE-BACKLOG.md C4) against resolved-data/guide-settings/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer } = require('../src/network/codec.cjs');
const createGuideSettings = require('../src/gameplay/guide-settings.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/guide-settings/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id).map(r => ({ ...r, body: Buffer.from(r.hex, 'hex') }));
const first = (dir, id) => rows.find(r => r.dir === dir && r.id === id).body;

function harness(role = { id: 1 }) {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, body: w.bytes() }); };
  const gs = createGuideSettings({ send, save: () => {} });
  return { gs, sent, ws: { role } };
}

test('a new role gets the recorded settings list and the recorded guide steps, not done', () => {
  const { gs, sent, ws } = harness();
  gs.login(ws);
  assert.deepEqual(sent.map(p => p.id), [595, 598]);
  assert.equal(sent[0].body.toString('hex'), first('S', 595).toString('hex'));
  const theirs = first('S', 598), mine = sent[1].body;
  assert.equal(mine.length, theirs.length);
  for (let i = 1; i < theirs.length; i += 4) assert.equal(mine[i + 2], theirs[i + 2], `step order at ${i}`);
  assert.ok([...mine.subarray(1)].every((v, i) => i % 4 === 2 || v === 0), 'type 0, not done, count 0');
});

test('the recorded settings toggle gets the recorded answer and is kept', () => {
  const { gs, sent, ws } = harness();
  assert.equal(gs.handle(ws, 590, first('C', 590)), true);
  assert.equal(sent[0].id, 596);
  assert.equal(sent[0].body.toString('hex'), rows.find(r => r.id === 596).body.toString('hex'));
  gs.login(ws);
  const list = sent.find(p => p.id === 595).body, at = list.indexOf(Buffer.from([12, 0, 0, 0]));
  assert.equal(list.readInt32BE(at + 1), 1);
});

test('the recorded guide saves are stored, unanswered, and come back at login', () => {
  const { gs, sent, ws } = harness();
  const saves = rows.filter(r => r.dir === 'C' && r.id === 592);
  assert.equal(saves.length, 5);
  for (const s of saves) assert.equal(gs.handle(ws, 592, s.body), true);
  assert.equal(sent.length, 0);
  gs.login(ws);
  const g = sent[1].body, records = [];
  for (let i = 1; i < g.length; i += 4) records.push([...g.subarray(i, i + 4)]);
  for (const s of saves) assert.ok(records.some(r => r.join() === [...s.body].join()), [...s.body].join());
  assert.equal(gs.handle(ws, 591, Buffer.alloc(0)), false);
});
