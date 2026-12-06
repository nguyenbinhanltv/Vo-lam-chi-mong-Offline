// Nạp tích lũy (docs/FEATURE-BACKLOG.md E9s) against resolved-data/nap-tich-luy/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer, validate } = require('../src/network/codec.cjs');
const createNapTichLuy = require('../src/gameplay/nap-tich-luy.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/nap-tich-luy/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id);
// The recorded answer gives 18/12 23:59:59 minus 1113363 s: 02:43:56 local on 06/12/2026.
const RECORDED_AT = new Date(2026, 11, 6, 2, 43, 56).getTime();

function harness(opts = {}) {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push([id, w.bytes().toString('hex')]); };
  return { ntl: createNapTichLuy({ send, now: () => RECORDED_AT, ...opts }), sent, ws: { role: { id: 1 } } };
}

test('with the button shown, login and the ask replay the recording byte for byte', () => {
  const { ntl, sent, ws } = harness({ shown: true });
  ntl.login(ws);
  validate(2642, Buffer.alloc(0));
  assert.equal(ntl.handle(ws, 2642, Buffer.alloc(0)), true);
  assert.deepEqual(sent, rows.filter(r => r.dir === 'S').map(r => [r.id, r.hex]));
});

test('the button is hidden by default; claims on these lines get a notice, others pass through', () => {
  const { ntl, sent, ws } = harness();
  ntl.login(ws);
  assert.deepEqual(sent, [[2644, '0000']]);
  const claim = (line, order) => { const b = Buffer.alloc(12); b.writeInt32BE(line); b.writeInt32BE(order, 8); return b; };
  assert.equal(ntl.handle(ws, 1242, claim(18301, 101)), true);
  assert.equal(sent.at(-1)[0], 112);
  assert.equal(ntl.handle(ws, 1242, claim(18303, 101)), false); // Tích tiêu's tab
  assert.equal(ntl.handle(ws, 2643, Buffer.alloc(0)), false);
  assert.throws(() => validate(2642, Buffer.alloc(1)));
});

test('a later day moves today and the day statuses', () => {
  const { ntl, sent, ws } = harness({ now: () => new Date(2026, 11, 10, 12, 0, 0).getTime() });
  ntl.handle(ws, 2642, Buffer.alloc(0));
  const b = Buffer.from(sent[0][1], 'hex');
  let o = 2 + 4; o += 2 + b.readUInt16BE(o); o += 2 + b.readUInt16BE(o); // name, span
  o += 1 + 4 + 4 + 4;
  assert.deepEqual([b.readUInt16BE(o), b.readUInt16BE(o + 2)], [14, 6]);
});
