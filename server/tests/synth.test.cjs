// Hợp vật phẩm, "Thăng cấp trang bị" (docs/FEATURE-BACKLOG.md E2d) against resolved-data/synth/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer, validate } = require('../src/network/codec.cjs');
const createEquip = require('../src/gameplay/equip-upgrade.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/synth/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id);

function harness(slots, roll = 0) {
  const sent = [];
  const ws = { ready: true, role: { level: 20, copper: 20000, inventory: { pages: 1, slots } } };
  const m = createEquip({
    send: (w2, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, hex: w.bytes().toString('hex') }); },
    save: () => {}, inventory: { snapshot: () => {}, body: () => {}, grant: () => true },
    self: () => {}, sheet: () => {}, resources: () => {}, random: () => roll,
  });
  return { m, ws, sent, r: ws.role, at: s => ws.role.inventory.slots.find(it => it.slot === s), count: id => ws.role.inventory.slots.filter(it => it.id === id).reduce((n, it) => n + it.count, 0) };
}
const start = (slot, id, star, soul) => new Writer().i16(slot).i32(id).u8(star).u8(soul).bytes();

test('the recorded synth Info replays byte for byte', () => {
  const ask = rows.find(r => r.dir === 'C'), reply = rows.find(r => r.dir === 'S');
  const body = Buffer.from(ask.hex, 'hex');
  validate(700, body);
  const h = harness([{ slot: 100, id: 101131, count: 1 }]);
  assert.equal(h.m.handle(h.ws, 700, body), true);
  assert.deepEqual(h.sent, [{ id: 720, hex: reply.hex }]);
});

test('a success turns the item into the next tier; Tinh Phù keeps the stars, the lines go without Hồn Phù', () => {
  const h = harness([{ slot: 100, id: 101131, count: 1, stars: [1, 1], opts: [{ type: 1, val: 3 }] }, { slot: 101, id: 1004, count: 2 }, { slot: 102, id: 1005, count: 1 }]);
  validate(713, start(100, 101131, 1, 0));
  h.m.handle(h.ws, 713, start(100, 101131, 1, 0));
  const it = h.at(100);
  assert.equal(it.id, 101231);
  assert.deepEqual(it.stars, [1, 1]);
  assert.equal(it.opts, undefined);
  assert.equal(h.r.copper, 10000);
  assert.equal(h.count(1004), 1);
  assert.equal(h.count(1005), 0);
  assert.equal(h.sent.at(-1).hex, '05010064');
});

test('a failure takes the materials and keeps the item; refusals spend nothing', () => {
  const h = harness([{ slot: 100, id: 101131, count: 1, stars: [1] }, { slot: 101, id: 1004, count: 1 }], 0.99);
  h.m.handle(h.ws, 713, start(100, 101131, 0, 0));
  assert.equal(h.at(100).id, 101131);
  assert.deepEqual(h.at(100).stars, [1], 'a failure does not touch the item');
  assert.equal(h.count(1004), 0);
  assert.equal(h.sent.at(-1).hex, '05000064');
  const copper = h.r.copper;
  h.m.handle(h.ws, 713, start(100, 101131, 0, 0));
  assert.equal(h.r.copper, copper, 'no stone, no spend');
  h.m.handle(h.ws, 713, start(100, 999, 0, 0));
  assert.equal(h.r.copper, copper);
});
