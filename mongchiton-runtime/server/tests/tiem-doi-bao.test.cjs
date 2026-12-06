// Tiệm Đổi Bảo and Hồi Thu Đồ Dư (build c4e0fb041d42): closed state, no table.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer, validate } = require('../src/network/codec.cjs');
const create = require('../src/gameplay/tiem-doi-bao.cjs');
const { MIRROR, LIVE } = require('../src/build.cjs');

// The client's reader (chunk-ZAGIPW7D `Oe`), enough for the closed body.
const read = b => { assert.equal(b.length, 4); return { on: b[0] === 1, tp: b[1] === 1, tabs: b.readUInt16BE(2) }; };

for (const shop of create.SHOPS) test(`live build: ${shop.open} opens the closed ${shop.data}; ${shop.swap} adds a notice`, () => {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push([id, w.bytes()]); };
  const m = create({ send, build: LIVE });
  const ws = { role: { id: 1 } };
  validate(shop.open, Buffer.alloc(0));
  assert.throws(() => validate(shop.open, Buffer.alloc(1)));
  assert.equal(m.handle(ws, shop.open, Buffer.alloc(0)), true);
  assert.equal(sent[0][0], shop.data);
  assert.deepEqual(read(sent[0][1]), { on: false, tp: false, tabs: 0 });
  for (const n of [4, 5, 9]) {
    sent.length = 0;
    assert.equal(m.handle(ws, shop.swap, Buffer.alloc(n)), true);
    assert.equal(sent[0][0], 112);
    assert.equal(sent[0][1].subarray(3).toString(), shop.closed);
    assert.equal(sent[1][0], shop.data);
  }
  assert.throws(() => m.handle(ws, shop.swap, Buffer.alloc(6)));
  assert.equal(m.handle(ws, shop.data, Buffer.alloc(0)), false);
});

test('mirror build: not consumed', () => {
  const m = create({ send: () => assert.fail(), build: MIRROR });
  assert.equal(m.handle({ role: {} }, 13740, Buffer.alloc(0)), false);
});
