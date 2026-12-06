// Tăng tốc thăng cấp (docs/FEATURE-BACKLOG.md E2): C716 -> S727, C1362 -> S1371, C717 with the two irons -> S728,
// level-100 gear to its level-120 piece (client panel "eq-ascend", texts in resolved-data/client-data/equip.json).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer, validate } = require('../src/network/codec.cjs');
const createEquip = require('../src/gameplay/equip-upgrade.cjs');
const createInventory = require('../src/gameplay/inventory.cjs');

function harness(slots) {
  const sent = [];
  const inv = createInventory({ send() {}, save() {} });
  const ws = { ready: true, role: { id: 1, level: 120, copper: 0, inventory: { pages: 1, slots } } };
  const m = createEquip({
    send: (w2, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, b: w.bytes() }); },
    save: () => {}, inventory: { snapshot: () => {}, body: () => {}, writeItem: inv.writeItem, grant: (r, id, n) => inv.grant(r, id, n) },
    self: () => {}, sheet: () => {}, resources: () => {},
  });
  const last = id => sent.filter(s => s.id === id).at(-1)?.b;
  const notice = () => { const b = last(112); return b && b.subarray(3).toString(); };
  const count = id => ws.role.inventory.slots.filter(it => it.id === id).reduce((n, it) => n + it.count, 0);
  return { m, ws, sent, last, notice, count, at: s => ws.role.inventory.slots.find(it => it.slot === s) };
}
const askInfo = (id, slot) => new Writer().i32(id).i16(slot).bytes();
const ascend = (id, slot, mat) => new Writer().i32(id).i16(slot).i32(mat).bytes();
const readInfo = b => ({ itemId: b.readInt32BE(0), slot: b.readInt16BE(4), percent: b[6], reward: b.readInt32BE(7), count: b.readInt32BE(11), len: b.length });
const readResult = b => [b.readInt32BE(0), b.readInt16BE(4), b[6]];

test('the panel shows the progress and the level-120 target, with its preview record', () => {
  const h = harness([{ slot: 100, id: 101611, count: 1, stars: [1, 1] }]);
  validate(716, askInfo(101611, 100));
  h.m.handle(h.ws, 716, askInfo(101611, 100));
  assert.deepEqual(readInfo(h.last(727)), { itemId: 101611, slot: 100, percent: 0, reward: 101711, count: 4, len: 15 });
  validate(1362, new Writer().i16(100).u8(1).bytes());
  h.m.handle(h.ws, 1362, new Writer().i16(100).u8(1).bytes());
  const tip = h.last(1371);
  assert.deepEqual([tip.readInt16BE(0), tip[2], tip.readInt16BE(3), tip.readInt32BE(5)], [100, 1, 100, 101711]);
  const other = harness([{ slot: 100, id: 101131, count: 1 }]);
  other.m.handle(other.ws, 716, askInfo(101131, 100));
  assert.equal(other.last(727), undefined);
  assert.equal(other.notice(), 'Trang bị này không thể thăng cấp nhanh.');
});

test('Thượng Cổ Huyền Thiết adds 25%, Thần Đoàn Huyền Thiết finishes from 75%, and 100% makes the change', () => {
  const h = harness([{ slot: 100, id: 101611, count: 1, stars: [1, 1] }, { slot: 101, id: 9354, count: 5 }, { slot: 102, id: 9356, count: 1 }]);
  h.m.handle(h.ws, 717, ascend(101611, 100, 9356));
  assert.deepEqual(readResult(h.last(728)), [101611, 100, 0]);
  assert.match(h.notice(), /đạt 75% mới dùng được Thần Đoàn Huyền Thiết/);
  for (let i = 0; i < 3; i++) h.m.handle(h.ws, 717, ascend(101611, 100, 9354));
  assert.deepEqual(readResult(h.last(728)), [101611, 100, 1]);
  assert.equal(h.at(100).ascendPct, 75);
  h.m.handle(h.ws, 716, askInfo(101611, 100));
  assert.equal(readInfo(h.last(727)).percent, 75);
  h.m.handle(h.ws, 717, ascend(101611, 100, 9356));
  assert.deepEqual(readResult(h.last(728)), [101611, 100, 2]);
  const it = h.at(100);
  assert.equal(it.id, 101711);
  assert.equal(it.ascendPct, undefined);
  assert.deepEqual(it.stars, [1, 1], 'the forge state carries over');
  assert.equal(h.count(9354), 2);
  assert.equal(h.count(9356), 0);
});

test('four Thượng Cổ Huyền Thiết reach 100% without Thần Đoàn; no iron, no change', () => {
  const h = harness([{ slot: 100, id: 103611, count: 1 }, { slot: 101, id: 9354, count: 4 }]);
  for (let i = 0; i < 4; i++) h.m.handle(h.ws, 717, ascend(103611, 100, 9354));
  assert.deepEqual(readResult(h.last(728)), [103611, 100, 2]);
  assert.equal(h.at(100).id, 103711);
  h.m.handle(h.ws, 717, ascend(103711, 100, 9354));
  assert.equal(h.last(728)[6], 0, 'a level-120 piece has no target');
  const none = harness([{ slot: 100, id: 103611, count: 1 }]);
  none.m.handle(none.ws, 717, ascend(103611, 100, 9354));
  assert.equal(none.notice(), 'Không có Thượng Cổ Huyền Thiết trong túi.');
  assert.throws(() => validate(716, Buffer.alloc(5)));
});
