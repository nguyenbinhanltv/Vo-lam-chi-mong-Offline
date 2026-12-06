// "Gói Đặc Quyền Ví" (build c4e0fb041d42, chunk-ZAGIPW7D): C2648 List / C2649 Buy, S2650 List.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const { MIRROR, LIVE } = require('../src/build.cjs');
const createWalletPacks = require('../src/gameplay/wallet-packs.cjs');

function harness(build = LIVE) {
  const sent = [];
  const m = createWalletPacks({ send: (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, b: w.bytes() }); }, build });
  return { m, sent, ws: { role: { id: 1, wallet: { gold: 321 } } } };
}
// The client's reader `di`: u8 open, f64 bag, u16 n packs.
function read(b) {
  const open = b[0] === 1, bag = b.readDoubleBE(1), n = b.readUInt16BE(9);
  assert.equal(b.length, 11, 'no pack rows');
  return { open, bag, n };
}

test('C2648 is answered with the tab closed, no packs and the bag TPoint', () => {
  const h = harness();
  assert.equal(h.m.handle(h.ws, 2648, Buffer.alloc(0)), true);
  assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0].id, 2650);
  assert.deepEqual(read(h.sent[0].b), { open: false, bag: 321, n: 0 });
  assert.throws(() => h.m.handle(h.ws, 2648, Buffer.from([0])), /length/);
});

test('C2649 buys nothing: the closed notice and the list again', () => {
  const h = harness();
  const buy = Buffer.alloc(8); buy.writeInt32BE(5, 0); buy.writeInt32BE(100, 4);
  assert.equal(h.m.handle(h.ws, 2649, buy), true);
  assert.deepEqual(h.sent.map(s => s.id), [112, 2650]);
  assert.match(h.sent[0].b.toString('utf8', 3), /tạm đóng/);
  assert.equal(h.ws.role.wallet.gold, 321, 'nothing is charged');
  assert.throws(() => h.m.handle(h.ws, 2649, Buffer.alloc(4)), /length/);
});

test('dormant on the mirrored build', () => {
  const h = harness(MIRROR);
  assert.equal(h.m.handle(h.ws, 2648, Buffer.alloc(0)), false);
  assert.equal(h.sent.length, 0);
});
