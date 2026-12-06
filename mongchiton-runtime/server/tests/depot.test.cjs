// Kho đồ (docs/FEATURE-BACKLOG.md E1) against resolved-data/depot/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer, validate } = require('../src/network/codec.cjs');
const createDepot = require('../src/gameplay/depot.cjs');
const { writeInstanceTail } = require('../src/gameplay/inventory.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/depot/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id); // in capture order
const after = (t, dir = 'S') => rows.filter(r => r.dir === dir && r.t > t && r.t < t + 100);

// The bag record as inventory.bagRecord writes it (quality 1 here, as recorded).
const record = it => { const w = new Writer(); w.i16(it.slot).i32(it.id).i32(it.count).u8(it.quality ?? 1).u8(1); writeInstanceTail(w, it); return w.bytes(); };
function harness(slots = [], copper = 500) {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, hex: w.bytes().toString('hex') }); };
  const ws = { role: { id: 1, copper, inventory: { pages: 1, slots } } };
  const pay = (r, id, n) => { const it = r.inventory.slots.find(x => x.id === id && x.count >= n); if (!it) return false; it.count -= n; r.inventory.slots = r.inventory.slots.filter(x => x.count > 0); return true; };
  const dp = createDepot({ send, save: () => {}, record, pay, onBag: () => sent.push({ id: 'bag' }), onCopper: () => sent.push({ id: 113 }) });
  return { dp, sent, ws, r: ws.role };
}
const move = (from, way, to) => { const b = Buffer.alloc(5); b.writeInt16BE(from); b[2] = way; b.writeInt16BE(to, 3); return b; };
const ids = list => list.map(it => `${it.id}x${it.count}@${it.slot}`).sort();

test('the recorded session replays byte for byte: open, store, fetch, save and take 1 đồng', () => {
  // Slots 100-102 were taken in the recorded bag, so 103 is its first free slot.
  const { dp, sent, ws, r } = harness([100, 101, 102].map(slot => ({ slot, id: 900001, count: 1 })).concat({ slot: 103, id: 51032, count: 1 }), 1260);
  for (const ask of rows.filter(x => x.dir === 'C')) {
    const body = Buffer.from(ask.hex, 'hex');
    validate(ask.id, body);
    sent.length = 0;
    assert.equal(dp.handle(ws, ask.id, body), true);
    const theirs = after(ask.t).map(x => [x.id, x.id === 242 || x.id === 243 || x.id === 113 ? 'bag' : x.hex]);
    const mine = sent.map(p => [p.id === 'bag' ? (ask.id === 1484 ? 113 : theirs.find(x => x[1] === 'bag')?.[0]) : p.id, p.hex ?? 'bag']);
    assert.deepEqual(mine, theirs, `C${ask.id} at ${ask.t}`);
  }
  assert.deepEqual(ids(r.inventory.slots).filter(x => x.startsWith('51032')), ['51032x1@103']);
  assert.equal(r.copper, 1260);
});

test('merge onto the same item, swap with another, arrange inside the depot, refuse past the open pages', () => {
  const { dp, sent, ws, r } = harness([{ slot: 100, id: 900001, count: 5 }, { slot: 101, id: 900001, count: 3 }, { slot: 102, id: 101131, count: 1 }]);
  dp.handle(ws, 1481, move(100, 3, 0));
  dp.handle(ws, 1481, move(101, 3, 1000));
  assert.deepEqual(ids(dp.state(r).slots), ['900001x8@1000']);
  dp.handle(ws, 1481, move(102, 3, 1000));
  assert.deepEqual(ids(dp.state(r).slots), ['101131x1@1000']);
  assert.deepEqual(ids(r.inventory.slots), ['900001x8@102']);
  sent.length = 0;
  dp.handle(ws, 1481, move(1000, 3, 1005));
  assert.deepEqual(sent.map(p => p.id), [1473, 1472]);
  sent.length = 0;
  dp.handle(ws, 1481, move(102, 3, 1030));
  assert.deepEqual(sent.map(p => p.id), [112]);
});

test('expand pays 5 Bùa Mở Rương per page; copper stays within what each side holds; sort packs stacks', () => {
  const { dp, sent, ws, r } = harness([{ slot: 100, id: 1013, count: 7 }, { slot: 101, id: 900001, count: 2 }, { slot: 102, id: 900001, count: 4 }]);
  dp.handle(ws, 1483, Buffer.alloc(0));
  assert.equal(dp.state(r).pages, 2);
  assert.equal(sent.at(-1).hex.slice(0, 4), '0214');
  dp.handle(ws, 1483, Buffer.alloc(0));
  assert.match(Buffer.from(sent.at(-1).hex, 'hex').toString(), /cần 5 Bùa/);
  const coins = (way, n) => { const b = Buffer.alloc(9); b[0] = way; b.writeDoubleBE(n, 1); return b; };
  dp.handle(ws, 1484, coins(2, 1));
  assert.match(Buffer.from(sent.at(-1).hex, 'hex').toString(), /không đủ/);
  dp.handle(ws, 1484, coins(1, 1.5));
  assert.equal(r.copper, 500);
  dp.handle(ws, 1481, move(101, 3, 1034));
  dp.handle(ws, 1481, move(102, 3, 1009));
  dp.handle(ws, 1482, Buffer.alloc(0));
  assert.deepEqual(ids(dp.state(r).slots), ['900001x6@1000']);
});
