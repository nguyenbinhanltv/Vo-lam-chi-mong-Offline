// Chiến hồn (docs/FEATURE-BACKLOG.md E7) against resolved-data/chien-hon/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer, validate } = require('../src/network/codec.cjs');
const createChienHon = require('../src/gameplay/chien-hon.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/chien-hon/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id);
const READ_BY_THIS_CLIENT = id => id !== 2809; // S2809 exists only in the live build

function harness(copper) {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push([id, w.bytes().toString('hex')]); };
  const ws = { role: { id: 1, copper } };
  return { ch: createChienHon({ send }), sent, ws };
}

test('login sends the recorded empty soul bag', () => {
  const { ch, sent, ws } = harness(0);
  ch.login(ws);
  assert.deepEqual(sent, [[2780, rows.find(r => r.id === 2780).hex]]);
});

test('the recorded views replay byte for byte: two InlayOpen, PanelOpen, both shop tabs', () => {
  // The recorded S2804 carries the role's copper; take it from there.
  const copper = Buffer.from(rows.find(r => r.id === 2804).hex, 'hex').readDoubleBE(4);
  const { ch, sent, ws } = harness(copper);
  const asks = rows.filter(r => r.dir === 'C');
  assert.equal(asks.length, 5);
  for (const ask of asks) {
    const body = Buffer.from(ask.hex, 'hex');
    validate(ask.id, body);
    sent.length = 0;
    assert.equal(ch.handle(ws, ask.id, body), true);
    const next = rows.find(r => r.dir === 'C' && r.t > ask.t)?.t ?? Infinity;
    const theirs = rows.filter(r => r.dir === 'S' && r.t >= ask.t && r.t < next && READ_BY_THIS_CLIENT(r.id)).map(r => [r.id, r.hex]);
    assert.deepEqual(sent, theirs, `C${ask.id} at ${ask.t}`);
  }
});

test('another role\'s InlayOpen echoes its id; out-of-range equipment is ignored; costly actions get a notice', () => {
  const { ch, sent, ws } = harness(0);
  const open = (roleId, equip) => { const b = Buffer.alloc(5); b.writeInt32BE(roleId); b[4] = equip; return b; };
  ch.handle(ws, 2792, open(77, 12));
  assert.deepEqual(sent.pop(), [2783, '000000004d0c0100']);
  ch.handle(ws, 2792, open(-1, 13));
  assert.equal(sent.length, 0);
  for (const [id, n] of [[2790, 2], [2791, 3], [2793, 4], [2794, 3], [2795, 4], [2811, 4], [2812, 4], [2813, 2], [2814, 1], [2815, 0], [2816, 0], [2817, 0], [2819, 8], [2820, 4]]) {
    validate(id, Buffer.alloc(n));
    sent.length = 0;
    assert.equal(ch.handle(ws, id, Buffer.alloc(n)), true);
    assert.equal(sent[0][0], 112, `C${id}`);
    assert.match(Buffer.from(sent[0][1], 'hex').toString(), /chưa mở/);
  }
  assert.equal(ch.handle(ws, 2800, Buffer.alloc(0)), false); // S ids are not consumed
  assert.throws(() => validate(2792, Buffer.alloc(4)));
});
