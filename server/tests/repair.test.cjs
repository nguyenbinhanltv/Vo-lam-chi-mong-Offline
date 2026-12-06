// Sửa đồ (docs/FEATURE-BACKLOG.md E2) against resolved-data/repair/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer, validate } = require('../src/network/codec.cjs');
const createRepair = require('../src/gameplay/repair.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/repair/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id);

function harness(slots, { copper = 1000, smith = () => true } = {}) {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, hex: w.bytes().toString('hex') }); };
  const writeItem = (w, it) => w.i16(it.slot).i32(it.id).i32(it.dur).i32(it.durMax);
  const rp = createRepair({ send, save: () => {}, writeItem, onCopper: () => sent.push({ id: 113 }), smith });
  const ws = { role: { id: 1, scene: 20001, x: 45, y: 96, copper, inventory: { pages: 1, slots } } };
  return { rp, sent, ws, r: ws.role };
}
const ask = (kind, npc) => { const b = Buffer.alloc(5); b[0] = kind; b.writeInt32BE(npc, 1); return b; };
const info = npc => { const b = Buffer.alloc(4); b.writeInt32BE(npc); return b; };

test('an npc that serves no repair gets the recorded notice byte for byte', () => {
  const { rp, sent, ws } = harness([], { smith: () => false });
  const c = rows.find(r => r.dir === 'C' && r.id === 714), body = Buffer.from(c.hex, 'hex');
  validate(714, body);
  assert.equal(rp.handle(ws, 714, body), true);
  assert.deepEqual(sent, rows.filter(r => r.dir === 'S').map(r => ({ id: r.id, hex: r.hex })));
});

test('the real Thợ Rèn of Chung Nam Sơn 2 is found by the default lookup, only when near', () => {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push(id); };
  const rp = createRepair({ send, save: () => {}, writeItem: () => {} });
  const ws = { role: { scene: 20001, x: 47, y: 99, inventory: { slots: [] } } };
  rp.handle(ws, 714, info(1010));
  ws.role.x = 80;
  rp.handle(ws, 714, info(1010));
  assert.deepEqual(sent, [725, 112]);
});

test('prices follow the missing durability; normal repair costs less and lowers the maximum', () => {
  const gear = () => [{ slot: 1, id: 101131, dur: 140, durMax: 150 }, { slot: 3, id: 103131, dur: 150, durMax: 150 },
    { slot: 100, id: 101131, dur: 10, durMax: 150 }];
  let { rp, sent, ws, r } = harness(gear());
  rp.handle(ws, 714, info(1010));
  assert.equal(sent[0].hex, Buffer.from([0, 0, 0, 20, 0, 0, 0, 50]).toString('hex'));
  sent.length = 0;
  rp.handle(ws, 715, ask(1, 1010));
  assert.deepEqual(sent.map(p => p.id), [242, 113, 726]);
  assert.equal(r.copper, 980);
  assert.deepEqual(r.inventory.slots.map(it => `${it.slot}:${it.dur}/${it.durMax}`), ['1:149/149', '3:150/150', '100:10/150']);
  ({ rp, sent, ws, r } = harness(gear()));
  rp.handle(ws, 715, ask(2, 1010));
  assert.equal(r.copper, 950);
  assert.equal(r.inventory.slots[0].durMax, 150);
});

test('nothing to repair, too little copper and unknown kinds change nothing', () => {
  let { rp, sent, ws, r } = harness([{ slot: 1, id: 101131, dur: 150, durMax: 150 }]);
  rp.handle(ws, 715, ask(1, 1010));
  assert.match(Buffer.from(sent[0].hex, 'hex').toString(), /Không có trang bị/);
  ({ rp, sent, ws, r } = harness([{ slot: 1, id: 101131, dur: 0, durMax: 150 }], { copper: 10 }));
  rp.handle(ws, 715, ask(2, 1010));
  rp.handle(ws, 715, ask(9, 1010));
  assert.equal(sent.length, 1);
  assert.equal(r.copper, 10);
  assert.equal(r.inventory.slots[0].dur, 0);
});
