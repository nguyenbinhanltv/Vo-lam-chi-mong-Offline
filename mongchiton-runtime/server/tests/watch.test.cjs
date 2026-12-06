// Xem trận (docs/FEATURE-BACKLOG.md E9) against resolved-data/watch/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer, validate } = require('../src/network/codec.cjs');
const createWatch = require('../src/gameplay/watch.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/watch/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id);

// The client's reader (chunk-YYDHWSAG M).
function readList(hex) {
  const b = Buffer.from(hex, 'hex'); let o = 0;
  const kind = b[o++], n = b.readUInt16BE(o); o += 2;
  const out = { kind, n, sched: null };
  if (o < b.length) out.sched = { state: b[o], secs: b.readUInt32BE(o + 1), hhmm: b.readUInt16BE(o + 5) };
  return out;
}

test('the recorded answers parse with the client reader: no rows, one schedule per kind', () => {
  const lists = rows.filter(r => r.id === 1730).slice(0, 4).map(r => readList(r.hex));
  assert.deepEqual(lists.map(l => [l.kind, l.n, l.sched.state, l.sched.hhmm]),
    [[1, 0, 0, 540], [2, 0, 0, 1260], [3, 0, 2, 0xffff], [4, 0, 0, 1200]]);
});

test('List answers the asked kind with the recorded header and no rows; Go and Follow get a notice', () => {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push([id, w.bytes().toString('hex')]); };
  const watch = createWatch({ send }), ws = { role: { id: 1 } };
  for (const ask of rows.filter(r => r.dir === 'C').slice(0, 4)) {
    const body = Buffer.from(ask.hex, 'hex');
    validate(ask.id, body);
    sent.length = 0;
    assert.equal(watch.handle(ws, ask.id, body), true);
    const theirs = rows.find(r => r.dir === 'S' && r.t >= ask.t && r.hex.startsWith(ask.hex));
    assert.equal(sent[0][0], 1730);
    assert.equal(sent[0][1], theirs.hex.slice(0, 6)); // kind and the empty row count, as recorded
    assert.equal(readList(sent[0][1]).sched, null);
  }
  watch.handle(ws, 1721, Buffer.alloc(9));
  assert.equal(sent.at(-1)[0], 112);
  watch.handle(ws, 1722, Buffer.from('000000000000', 'hex'));
  assert.equal(sent.at(-1)[0], 112);
  assert.equal(watch.handle(ws, 1730, Buffer.alloc(0)), false);
  assert.throws(() => validate(1720, Buffer.alloc(2)));
});
