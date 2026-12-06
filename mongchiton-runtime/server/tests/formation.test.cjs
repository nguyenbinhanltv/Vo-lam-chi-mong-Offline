// Trận pháp (docs/FEATURE-BACKLOG.md E9) against resolved-data/formation/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer, validate } = require('../src/network/codec.cjs');
const createFormation = require('../src/gameplay/formation.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/formation/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id);
const recorded = id => rows.find(r => r.id === id).hex;

function harness(role = {}) {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push([id, w.bytes().toString('hex')]); };
  const ws = { role: { id: 1, ...role } };
  return { fm: createFormation({ send }), sent, ws };
}

test('login state and the list replay byte for byte', () => {
  const { fm, sent, ws } = harness();
  fm.login(ws);
  validate(2280, Buffer.alloc(0));
  fm.handle(ws, 2280, Buffer.alloc(0));
  assert.deepEqual(sent, [[2291, recorded(2291)], [2290, recorded(2290)]]);
});

test('Use needs a learned formation, then sets and pushes the state', () => {
  const { fm, sent, ws } = harness({ formations: [3] });
  fm.handle(ws, 2280, Buffer.alloc(0));
  assert.equal(sent[0][1], '0801000200030104000500060007000800');
  fm.handle(ws, 2281, Buffer.from([1]));
  assert.equal(sent.at(-1)[0], 112);
  fm.handle(ws, 2281, Buffer.from([3]));
  assert.deepEqual(sent.at(-1), [2291, '03']);
  assert.equal(ws.role.formation, 3);
  sent.length = 0;
  fm.handle(ws, 2281, Buffer.from([9]));
  assert.equal(sent.length, 0);
  assert.equal(fm.handle(ws, 2290, Buffer.alloc(0)), false);
  assert.throws(() => validate(2281, Buffer.alloc(0)));
});
