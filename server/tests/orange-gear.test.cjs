// Trang bị cam (docs/FEATURE-BACKLOG.md E2): the two materials open the panel (S1370), C1360 / C1361 -> S722 op 27 / 28,
// and the legend line rides in the item record behind flag 8 (chunk-LTSCT4IL I).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer, validate } = require('../src/network/codec.cjs');
const createEquip = require('../src/gameplay/equip-upgrade.cjs');
const createInventory = require('../src/gameplay/inventory.cjs');

const FULL = Array(15).fill(1);
function harness(slots, rolls = [0.5]) {
  const sent = [];
  const inv = createInventory({ send() {}, save() {} });
  const ws = { ready: true, role: { id: 1, level: 60, copper: 0, inventory: { pages: 1, slots } } };
  let k = 0;
  const m = createEquip({
    send: (w2, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, b: w.bytes() }); },
    save: () => {}, inventory: { snapshot: () => {}, body: () => {}, writeItem: inv.writeItem },
    self: () => {}, sheet: () => {}, resources: () => {}, random: () => rolls[k++ % rolls.length],
  });
  const last = id => sent.filter(s => s.id === id).at(-1)?.b;
  const notice = () => { const b = last(112); return b && b.subarray(3).toString(); };
  return { m, ws, inv, last, notice, at: s => ws.role.inventory.slots.find(it => it.slot === s), count: id => ws.role.inventory.slots.filter(it => it.id === id).reduce((n, it) => n + it.count, 0) };
}
const slot = s => new Writer().i16(s).bytes();

test('the two materials open the orange panel', () => {
  const h = harness([]);
  for (const id of [9168, 9169]) {
    assert.equal(h.m.use(h.ws, { id }), true);
    assert.equal(h.last(1370).readInt32BE(0), id);
  }
});

test('purple full-star level-60 gear becomes orange with a legend line; reset rolls a new one', () => {
  const h = harness([{ slot: 100, id: 101411, count: 1, quality: 4, stars: FULL }, { slot: 101, id: 9168, count: 1 }, { slot: 102, id: 9169, count: 1 }], [0, 0.5]);
  validate(1360, slot(100));
  h.m.handle(h.ws, 1360, slot(100));
  assert.deepEqual([...h.last(722)], [27, 1, 0, 100]);
  const it = h.at(100);
  assert.equal(it.quality, 5);
  assert.deepEqual(it.orange, { type: 1, val: Math.round((20 + 0.5 * 60) * 2 + 80) });
  assert.equal(h.count(9168), 0);
  assert.ok(createEquip.bonuses({ equip: [it] }) !== undefined);

  // the record: flag byte 1|8, then the legend block after the ascend byte
  const w = new Writer(); h.inv.writeItem(w, it); const b = w.bytes();
  assert.equal(b[11], 9);
  assert.deepEqual([b[b.length - 5], b.readInt32BE(b.length - 4)], [it.orange.type, it.orange.val]);

  h.m.handle(h.ws, 1361, slot(100));
  assert.deepEqual([...h.last(722)], [28, 1, 0, 100]);
  assert.equal(h.count(9169), 0);
  h.m.handle(h.ws, 1361, slot(100));
  assert.equal(h.notice(), 'Không có Đá Tinh Luyện-TT trong túi.');
});

test('refusals: not purple, not full star, not orange for a reset, no material', () => {
  const h = harness([{ slot: 100, id: 101411, count: 1, quality: 3, stars: FULL }, { slot: 101, id: 101411, count: 1, quality: 4, stars: [1] },
    { slot: 102, id: 9168, count: 1 }, { slot: 103, id: 9169, count: 1 }, { slot: 104, id: 101411, count: 1, quality: 4, stars: FULL }]);
  h.m.handle(h.ws, 1360, slot(100));
  assert.equal(h.notice(), 'Chỉ đồ tím đầy sao từ cấp 60 mới chế tạo được trang bị cam.');
  h.m.handle(h.ws, 1360, slot(101));
  assert.equal(h.notice(), 'Chỉ đồ tím đầy sao từ cấp 60 mới chế tạo được trang bị cam.');
  h.m.handle(h.ws, 1361, slot(104));
  assert.equal(h.notice(), 'Chỉ trang bị cam mới có thể làm mới thuộc tính truyền thuyết.');
  h.m.handle(h.ws, 1360, slot(102));
  assert.equal(h.notice(), 'Vật phẩm bạn bỏ vào không phải trang bị');
  assert.deepEqual([...h.last(722)], [27, 0, 0, 102]);
  assert.equal(h.count(9168), 1);
  assert.throws(() => validate(1361, Buffer.alloc(3)));
});
