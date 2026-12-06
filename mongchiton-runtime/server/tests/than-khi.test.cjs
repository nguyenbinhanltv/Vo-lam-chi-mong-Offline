// "Thần Khí" (build c4e0fb041d42, chunk-SXKBTUWN): closed here, it answers C3110 / C3111 without changing anything.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const { MIRROR, LIVE } = require('../src/build.cjs');
const createThanKhi = require('../src/gameplay/than-khi.cjs');

function harness(build = LIVE) {
  const sent = [];
  const m = createThanKhi({ send: (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, b: w.bytes() }); }, build });
  return { m, sent, ws: { role: { id: 1, name: 'Tester' } } };
}
const str = (b, o) => { const n = b.readUInt16BE(o); return [b.toString('utf8', o + 2, o + 2 + n), o + 2 + n]; };

test('C3110 Open gets an empty S3115 that the client reader `ht` takes whole', () => {
  const h = harness();
  assert.equal(h.m.handle(h.ws, 3110, Buffer.alloc(4)), true);
  const { id, b } = h.sent[0];
  assert.equal(id, 3115);
  let [name, o] = str(b, 0);
  assert.equal(name, 'Tester');
  const shown = b.readInt32BE(o); o += 4;
  const worn = b[o++], low = b.readInt16BE(o); o += 2;
  const owned = b.readUInt16BE(o); o += 2;
  const lines = b[o++];
  const sums = Array.from({ length: 5 }, (_, i) => b.readInt32BE(o + i * 4)); o += 20;
  assert.deepEqual({ shown, worn, low, owned, lines, sums }, { shown: 0, worn: 0, low: -1, owned: 0, lines: 0, sums: [0, 0, 0, 0, 0] });
  assert.equal(o, b.length);
  assert.throws(() => h.m.handle(h.ws, 3110, Buffer.alloc(2)), /length/);
});

test('C3111 Forge closes the window with the notice and changes nothing', () => {
  const h = harness();
  const body = Buffer.from([0, 0, 0, 105, 1]);
  assert.equal(h.m.handle(h.ws, 3111, body), true);
  const { id, b } = h.sent[0];
  assert.equal(id, 3116);
  assert.deepEqual([b[0], b.readInt32BE(1), b.readInt32BE(5), b.readInt32BE(9)], [1, 105, 0, 0]);
  const [text, end] = str(b, 13);
  assert.deepEqual([text, end], [h.m.CLOSED, b.length]);
  assert.deepEqual(h.ws.role, { id: 1, name: 'Tester' });
  assert.throws(() => h.m.handle(h.ws, 3111, Buffer.alloc(4)), /length/);
});

test('dormant on the mirrored build; no S3117 config is ever sent', () => {
  const h = harness(MIRROR);
  assert.equal(h.m.handle(h.ws, 3110, Buffer.alloc(4)), false);
  assert.equal(h.sent.length, 0);
  assert.equal('login' in harness().m, false);
});
