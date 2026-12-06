// S815 ArrivalEffect (docs/FEATURE-BACKLOG.md C10) against resolved-data/arrival/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer } = require('../src/network/codec.cjs');
const { arrived } = require('../src/gameplay/arrival.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/arrival/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id);

function harness(peers) {
  const sent = [];
  const send = (peer, id, fn) => { const w = new Writer(); fn(w); sent.push({ peer, id, hex: w.bytes().toString('hex') }); };
  return { sent, deps: { send, observers: () => peers } };
}

test('a teleport arrival sends each recorded body to the others in view, not to the arriving role', () => {
  assert.equal(rows.length, 43);
  for (const r of rows) {
    const ws = { role: { id: Buffer.from(r.hex, 'hex').readUInt32BE(0) }, entity: {} };
    const { sent, deps } = harness([ws, 'a', 'b']);
    assert.equal(arrived(deps, ws, undefined), 2);
    assert.deepEqual(sent.map(p => [p.peer, p.id, p.hex]), [['a', 815, r.hex], ['b', 815, r.hex]]);
  }
});

test('portal walks and the login entry send nothing', () => {
  const ws = { role: { id: 7 }, entity: {} };
  for (const kind of ['portal', 'login']) {
    const { sent, deps } = harness([ws, 'a']);
    assert.equal(arrived(deps, ws, kind), 0);
    assert.equal(sent.length, 0);
  }
  const { sent, deps } = harness(['a']);
  arrived(deps, { role: { id: 7 }, entity: null });
  assert.equal(sent.length, 0, 'no entity, no effect');
});
