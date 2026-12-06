// Thần binh Hổ Dực (docs/FEATURE-BACKLOG.md E2): C1840 -> S1850 panel info, C1841 -> S1851 for the five bag-menu
// ops (Open 29, Spirit 30, Wash 31, Legend 32, Expand 33; panel texts chunk-WPLZL73I, catalog items 9247 / 9248 /
// 9304 / 9306 / 9580 / 9657, Hổ Dực 119201 -> 119401 -> 119501).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer, validate } = require('../src/network/codec.cjs');
const createEquip = require('../src/gameplay/equip-upgrade.cjs');

function harness(slots, rolls = [0.95]) {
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
const body = (op, slot) => new Writer().u8(op).i16(slot).bytes();
function readInfo(b) {
  let o = 4; const mats = [];
  for (let n = b[3]; n > 0; n--, o += 6) mats.push([b.readInt32BE(o), b.readInt16BE(o + 4)]);
  return { op: b[0], slot: b.readInt16BE(1), mats, itemId: b.readInt32BE(o), kind: b[o + 4], value: b.readInt32BE(o + 5), len: b.length, end: o + 9 };
}

test('the panels list their materials; the legend panel carries attack +8888', () => {
  const h = harness([{ slot: 100, id: 119201, count: 1 }, { slot: 101, id: 101411, count: 1 }]);
  validate(1840, body(29, 100));
  h.m.handle(h.ws, 1840, body(29, 100));
  const info = readInfo(h.last(1850));
  assert.deepEqual(info.mats, [[9247, 1], [9248, 100]]);
  assert.equal(info.len, info.end);
  assert.deepEqual([info.op, info.slot, info.itemId, info.kind, info.value], [29, 100, 119201, 0, 0]);
  h.m.handle(h.ws, 1840, body(32, 100));
  assert.deepEqual(readInfo(h.last(1850)), { op: 32, slot: 100, mats: [[9657, 1]], itemId: 119201, kind: 1, value: 8888, len: 19, end: 19 });
  h.m.handle(h.ws, 1840, body(30, 100));
  assert.equal(h.notice(), 'Hổ Dực cần khai quang trước.');
  h.m.handle(h.ws, 1840, body(29, 101));
  assert.equal(h.notice(), 'Cần có thần binh Hổ Dực.');
});

test('khai quang, linh hóa and tẩy luyện walk Hổ Dực through its stages', () => {
  const h = harness([{ slot: 1, id: 119201, count: 1 }, { slot: 100, id: 9247, count: 1 }, { slot: 101, id: 9248, count: 99 }, { slot: 102, id: 9304, count: 100 }, { slot: 103, id: 9306, count: 2 }]);
  h.m.handle(h.ws, 1841, body(29, 1));
  assert.deepEqual([...h.last(1851)], [29, 0, 0, 1]);
  assert.match(h.notice(), /Không đủ .* \(cần 100\)\./);
  h.at(101).count = 100;
  h.m.handle(h.ws, 1841, body(29, 1));
  assert.deepEqual([...h.last(1851)], [29, 1, 0, 1]);
  assert.equal(h.at(1).id, 119401);
  assert.equal(h.count(9248), 0);
  const opened = createEquip.bonuses(h.ws.role);
  assert.ok(opened.atk >= 6500 && opened.hp >= 100000);
  h.m.handle(h.ws, 1841, body(30, 1));
  assert.equal(h.at(1).id, 119501);
  assert.deepEqual(h.at(1).huyi, [1, 1, 1, 1, 1, 1]);
  h.m.handle(h.ws, 1841, body(31, 1));
  assert.deepEqual(h.at(1).huyi, [11, 11, 11, 11, 11, 11]);
  h.at(1).huyi = [600, 595, 1, 1, 1, 1];
  h.m.handle(h.ws, 1841, body(31, 1));
  assert.deepEqual(h.at(1).huyi.slice(0, 3), [600, 600, 11], 'a line stops at 600');
  h.m.handle(h.ws, 1841, body(31, 1));
  assert.deepEqual([...h.last(1851)], [31, 0, 0, 1]);
  h.m.handle(h.ws, 1841, body(33, 1));
  assert.equal(h.notice(), 'Hổ Dực này không thể kích hoạt.');
});

test('kích hoạt and sử thi khai phong add their attack once each', () => {
  const h = harness([{ slot: 1, id: 119401, count: 1 }, { slot: 100, id: 9580, count: 2 }, { slot: 101, id: 9657, count: 2 }]);
  const before = createEquip.bonuses(h.ws.role).atk;
  h.m.handle(h.ws, 1841, body(33, 1));
  h.m.handle(h.ws, 1841, body(32, 1));
  assert.deepEqual([...h.last(1851)], [32, 1, 0, 1]);
  assert.equal(createEquip.bonuses(h.ws.role).atk - before, 5000 + 8888);
  h.m.handle(h.ws, 1841, body(33, 1));
  assert.equal(h.notice(), 'Hổ Dực đã kích hoạt.');
  h.m.handle(h.ws, 1841, body(32, 1));
  assert.equal(h.notice(), 'Hổ Dực đã khai phong.');
  assert.equal(h.count(9580), 1);
  assert.equal(h.count(9657), 1);
  assert.throws(() => validate(1841, Buffer.alloc(2)));
});
