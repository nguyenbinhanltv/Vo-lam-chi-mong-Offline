// Thần khí / nguyên liệu (docs/FEATURE-BACKLOG.md E5) against resolved-data/material-merge/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer, validate } = require('../src/network/codec.cjs');
const create = require('../src/gameplay/material-merge.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/material-merge/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.id);

test('the recorded merge ask gets the recorded refusal byte for byte', () => {
  const sent = [], m = create({ send: (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, hex: w.bytes().toString('hex') }); } });
  const ask = rows.find((r) => r.dir === 'C'), body = Buffer.from(ask.hex, 'hex');
  validate(2202, body);
  assert.equal(m.handle({ role: {} }, 2202, body), true);
  assert.deepEqual(sent, rows.filter((r) => r.dir === 'S').map((r) => ({ id: r.id, hex: r.hex })));
});

test('every E5 request is consumed at its client size; other ids pass through', () => {
  const sent = [], m = create({ send: (ws, id) => sent.push(id) });
  for (const [id, n] of Object.entries(create.SIZES)) { validate(+id, Buffer.alloc(n)); assert.equal(m.handle({ role: {} }, +id, Buffer.alloc(n)), true); }
  assert.equal(sent.length, 7);
  assert.equal(m.handle({ role: {} }, 2199, Buffer.alloc(0)), false);
  assert.throws(() => validate(2202, Buffer.alloc(6)), /length/);
});
