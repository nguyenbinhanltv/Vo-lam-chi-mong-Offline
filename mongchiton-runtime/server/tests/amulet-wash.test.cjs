// Thần Long Phù tẩy luyện (docs/FEATURE-BACKLOG.md E2): C1842 -> S1852 panel info, C1843 -> S1853 wash / restore /
// legend (main.js panel "eq-wash", catalog items 9609 / 9610 / 40864, Thần Long Phù 113601 -> 113701).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer, validate } = require('../src/network/codec.cjs');
const createEquip = require('../src/gameplay/equip-upgrade.cjs');

function harness(slots, rolls = [0.9]) {
  const sent = [];
  const ws = { ready: true, role: { id: 1, level: 60, copper: 0, inventory: { pages: 1, slots } } };
  let k = 0;
  const m = createEquip({
    send: (w2, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, b: w.bytes() }); },
    save: () => {}, inventory: { snapshot: () => {}, body: () => {} },
    self: () => {}, sheet: () => {}, resources: () => {}, random: () => rolls[k++ % rolls.length],
  });
  const last = id => sent.filter(s => s.id === id).at(-1)?.b;
  const notice = () => { const b = last(112); return b && b.subarray(3).toString(); };
  return { m, ws, last, notice, at: s => slots.find(it => it.slot === s), count: id => slots.filter(it => it.id === id).reduce((n, it) => n + it.count, 0) };
}
const body = (slot, u8) => new Writer().i16(slot).u8(u8).bytes();
const readInfo = b => ({ ok: b[0], material: b.readInt32BE(2), count: b.readInt16BE(6), level: b.readInt32BE(8), panel: b[12], len: b.length });
const readResult = b => ({ ok: b[0], slot: b.readInt16BE(1), result: b[3], material: b.readInt32BE(4), panel: b[8] });

test('the panel shows the material and the current võ công level; other items close it', () => {
  const h = harness([{ slot: 100, id: 113601, count: 1 }, { slot: 101, id: 101411, count: 1 }]);
  validate(1842, body(100, 0));
  h.m.handle(h.ws, 1842, body(100, 0));
  assert.deepEqual(readInfo(h.last(1852)), { ok: 1, material: 9609, count: 1, level: 15, panel: 0, len: 13 });
  h.m.handle(h.ws, 1842, body(100, 2));
  assert.equal(readInfo(h.last(1852)).material, 40864);
  h.m.handle(h.ws, 1842, body(101, 0));
  assert.deepEqual([...h.last(1852)], [0, 0]);
  assert.equal(h.notice(), 'Loại vật phẩm cho vào không phải Thần Long Phù');
});

test('a wash moves one level within 10..20; Hoàn Nguyên Đơn brings it back to 15', () => {
  const h = harness([{ slot: 100, id: 113601, count: 1 }, { slot: 101, id: 9609, count: 3 }, { slot: 102, id: 9610, count: 1 }], [0.1, 0.9, 0.9]);
  h.m.handle(h.ws, 1843, body(100, 1));
  assert.deepEqual(readResult(h.last(1853)), { ok: 1, slot: 100, result: 1, material: 9609, panel: 0 });
  assert.equal(h.at(100).wushu, 16);
  h.m.handle(h.ws, 1843, body(100, 2));
  assert.equal(h.notice(), 'Tầng võ công chưa dưới +15, không cần hoàn nguyên.');
  h.m.handle(h.ws, 1843, body(100, 1));
  h.m.handle(h.ws, 1843, body(100, 1));
  assert.equal(h.at(100).wushu, 14);
  assert.equal(readResult(h.last(1853)).result, 2);
  assert.equal(h.count(9609), 0);
  h.m.handle(h.ws, 1843, body(100, 1));
  assert.equal(h.notice(), 'Bỏ "Tịch Tà Kiếm Phổ" vào túi');
  h.m.handle(h.ws, 1843, body(100, 2));
  assert.deepEqual(readResult(h.last(1853)), { ok: 1, slot: 100, result: 2, material: 9610, panel: 0 });
  assert.equal(h.at(100).wushu, 15);

  const edge = harness([{ slot: 100, id: 113601, count: 1, wushu: 20 }, { slot: 101, id: 9609, count: 1 }], [0.1]);
  edge.m.handle(edge.ws, 1843, body(100, 1));
  assert.equal(edge.at(100).wushu, 19, 'the top level can only go down');
});

test('the legend wash turns Thần Long Phù into its Truyền Thuyết piece, once', () => {
  const h = harness([{ slot: 100, id: 113601, count: 1, wushu: 18 }, { slot: 101, id: 40864, count: 2 }]);
  h.m.handle(h.ws, 1843, body(100, 5));
  assert.deepEqual(readResult(h.last(1853)), { ok: 1, slot: 100, result: 5, material: 0, panel: 2 });
  assert.equal(h.at(100).id, 113701);
  assert.equal(h.at(100).wushu, 18, 'the state carries over');
  h.m.handle(h.ws, 1843, body(100, 5));
  assert.equal(h.notice(), 'Chỉ Thần Long Phù mới tẩy luyện truyền thuyết được.');
  assert.deepEqual([...h.last(1853)], [0, 2]);
  assert.equal(h.count(40864), 1);
  assert.throws(() => validate(1843, Buffer.alloc(2)));
});
