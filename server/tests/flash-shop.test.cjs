// Trân Phẩm limited-time shop (docs/FEATURE-BACKLOG.md C5) against resolved-data/flash-shop/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer } = require('../src/network/codec.cjs');
const createFlashShop = require('../src/gameplay/flash-shop.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/flash-shop/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id).map(r => ({ ...r, body: Buffer.from(r.hex, 'hex') }));
const recorded = id => rows.find(r => r.dir === 'S' && r.id === id).body;
// Recorded at 02:43:29 local (UTC+7), 76591 s before the reset.
const AT = new Date(2026, 11, 6, 2, 43, 29).getTime();

function harness(t = { now: AT }, gold = 1000) {
  const sent = [], bag = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, body: w.bytes() }); };
  const shop = createFlashShop({ send, save: () => {}, now: () => t.now,
    grant: (r, id, n) => (id === 1311 ? false : (bag.push([id, n]), true)) });
  const ws = { role: { id: 1, wallet: { gold, locked: 0 } } };
  return { shop, sent, ws, bag, t };
}
// The recorded list with every row's `left` set back to its total (the recording was mid-day).
function fullDay() {
  const b = Buffer.from(recorded(2850));
  let o = 6;
  for (let n = 0; n < b.readUInt16BE(4); n++) {
    o += 8; o += 2 + b.readUInt16BE(o); o += 4 + 1 + 4;
    const total = b.readInt32BE(o); b.writeInt32BE(total, o + 4);
    o += 8 + 4 + 4 + 4 + 1 + 12;
  }
  return b;
}

test('login shows the button; the list is the recorded one at the start of a day', () => {
  const { shop, sent, ws } = harness();
  shop.login(ws);
  assert.equal(sent[0].id, 2851);
  assert.equal(sent[0].body.toString('hex'), recorded(2851).toString('hex'));
  assert.equal(shop.handle(ws, 2840, Buffer.alloc(0)), true);
  assert.equal(sent[1].id, 2850);
  assert.equal(sent[1].body.toString('hex'), fullDay().toString('hex'));
});

test('buying pays TPoint, counts for the server and the role, and resets at 0h', () => {
  const { shop, sent, ws, bag, t } = harness();
  const buy = (id, n) => { const b = Buffer.alloc(6); b.writeInt32BE(id); b.writeUInt16BE(n, 4); shop.handle(ws, 2841, b); };
  buy(22, 1); // Túi Càn Khôn 1200 > 1000
  assert.match(sent.at(-2).body.toString(), /Không đủ TPoint/);
  buy(17, 11); // over the per-role 10
  assert.match(sent.at(-2).body.toString(), /giới hạn/);
  buy(17, 10);
  assert.deepEqual(bag, [[9114, 10]]);
  assert.equal(ws.role.wallet.gold, 1000 - 880);
  buy(4, 1); buy(4, 1); // one a day for the server
  assert.match(sent.at(-2).body.toString(), /bán hết/);
  assert.equal(ws.role.wallet.gold, 120 - 88);
  ws.role.wallet.gold = 500;
  buy(18, 1); // the item is not on this server
  assert.match(sent.at(-2).body.toString(), /chưa có/);
  assert.equal(ws.role.wallet.gold, 500);
  t.now += 24 * 3600 * 1000;
  shop.handle(ws, 2840, Buffer.alloc(0));
  assert.equal(sent.at(-1).body.toString('hex'), fullDay().toString('hex'));
});
