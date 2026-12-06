// 12 Con Giáp (build c4e0fb041d42): closed state, no table.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer, validate } = require('../src/network/codec.cjs');
const createConGiap = require('../src/gameplay/con-giap.cjs');
const { MIRROR, LIVE } = require('../src/build.cjs');

function harness(build) {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push([id, w.bytes().toString('hex')]); };
  return { cg: createConGiap({ send, build }), sent, ws: { role: { id: 1 } } };
}

test('live build: Open answers the closed state; Act adds a notice', () => {
  const { cg, sent, ws } = harness(LIVE);
  validate(3040, Buffer.alloc(0));
  assert.equal(cg.handle(ws, 3040, Buffer.alloc(0)), true);
  assert.deepEqual(sent, [[3041, '0000000000']]); // open 0, hour 0, level 0, no rows, not active
  sent.length = 0;
  validate(3042, Buffer.from([3]));
  assert.equal(cg.handle(ws, 3042, Buffer.from([3])), true);
  assert.equal(sent[0][0], 112);
  assert.match(Buffer.from(sent[0][1], 'hex').toString(), /chưa mở/);
  assert.deepEqual(sent[1], [3041, '0000000000']);
  assert.throws(() => validate(3042, Buffer.alloc(0)));
  assert.equal(cg.handle(ws, 3041, Buffer.alloc(0)), false);
});

test('mirror build: not consumed', () => {
  const { cg, sent, ws } = harness(MIRROR);
  assert.equal(cg.handle(ws, 3040, Buffer.alloc(0)), false);
  assert.equal(sent.length, 0);
});
