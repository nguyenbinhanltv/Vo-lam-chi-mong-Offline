// Ghép đá quý (docs/FEATURE-BACKLOG.md E2): C700 op 8 / 16 -> S720 (op 8), C709 GemMerge -> S724, rules from the client
// texts (3 of a kind -> 1 of the next grade, a failure loses 2 and gives 1 back, grade 6 is the top; Chân khí).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer, validate } = require('../src/network/codec.cjs');
const createEquip = require('../src/gameplay/equip-upgrade.cjs');
const createInventory = require('../src/gameplay/inventory.cjs');

function harness(slots, rolls = [0], qi = 10000) {
  const sent = [];
  const inv = createInventory({ send() {}, save() {} });
  const ws = { ready: true, role: { id: 1, level: 30, copper: 0, zhenqi: { now: qi, max: 1000000 }, inventory: { pages: 1, slots } } };
  let k = 0;
  const m = createEquip({
    send: (w2, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, b: w.bytes() }); },
    save: () => {}, inventory: { snapshot: () => {}, body: () => {}, grant: (r, id, n) => inv.grant(r, id, n) },
    self: () => {}, sheet: () => {}, resources: () => {}, random: () => rolls[k++ % rolls.length],
  });
  const count = id => ws.role.inventory.slots.filter(it => it.id === id).reduce((n, it) => n + it.count, 0);
  const last = id => sent.filter(s => s.id === id).at(-1)?.b;
  const notice = () => { const b = last(112); return b && b.subarray(3).toString(); };
  return { m, ws, sent, count, last, notice };
}
const info = (op, slot, id) => new Writer().u8(op).i16(slot).i32(id).bytes();
const merge = (slot, id, all) => new Writer().i16(slot).i32(id).u8(all ? 1 : 0).bytes();
function readInfo(b) {
  return { op: b[0], slot: b.readInt16BE(1), itemId: b.readInt32BE(3), rate: b.readInt32BE(7), cost: b.readInt32BE(11), material: b.readInt32BE(15), count: b.readInt32BE(19), reward: b.readInt32BE(23), extra: b.readInt32BE(27) };
}
function readMerge(b) {
  assert.equal(b.length, 17);
  return { ok: b[0], reward: b.readInt32BE(1), made: b.readInt16BE(5), itemId: b.readInt32BE(7), back: b.readInt16BE(11), remain: b.readInt16BE(13), slot: b.readInt16BE(15) };
}

test('the panel gets op 8 info for a gem, also when "all" (op 16) asks', () => {
  const h = harness([{ slot: 100, id: 6101, count: 7 }]);
  h.m.handle(h.ws, 700, info(8, 100, 6101));
  assert.deepEqual(readInfo(h.last(720)), { op: 8, slot: 100, itemId: 6101, rate: 90, cost: 50, material: 0, count: 3, reward: 6201, extra: 0 });
  h.m.handle(h.ws, 700, info(16, 100, 6101));
  assert.equal(readInfo(h.last(720)).op, 8);
  const top = harness([{ slot: 100, id: 6606, count: 3 }]);
  top.m.handle(top.ws, 700, info(8, 100, 6606));
  assert.equal(readInfo(top.last(720)).reward, 0, 'grade 6 is the top merge');
});

test('a stack merges in threes: successes make the next grade, failures keep 1 of 3', () => {
  const h = harness([{ slot: 100, id: 6102, count: 7 }, { slot: 101, id: 6102, count: 3 }], [0.1, 0.95]);
  validate(709, merge(100, 6102, false));
  h.m.handle(h.ws, 709, merge(100, 6102, false));
  const r = readMerge(h.last(724));
  assert.deepEqual([r.ok, r.reward, r.made, r.itemId, r.back, r.remain, r.slot], [1, 6202, 1, 6102, 1, 1, 100]);
  assert.equal(h.count(6202), 1);
  assert.equal(h.count(6102), 10 - 5, 'one success takes 3, one failure takes 2; the other stack is untouched');
  assert.equal(h.ws.role.zhenqi.now, 10000 - 2 * 50);
  assert.match(h.notice(), /Ghép thành công 1 viên đá loại 2, thất bại 1 lần/);
});

test('"all" pulls every same-bind stack of that gem', () => {
  const h = harness([{ slot: 100, id: 6203, count: 2 }, { slot: 101, id: 6203, count: 5 }, { slot: 102, id: 6203, count: 3, bind: 1 }]);
  h.m.handle(h.ws, 709, merge(100, 6203, true));
  const b = h.last(724);
  assert.equal(b.readInt16BE(5), 2, 'two merges from 7 unbound gems');
  assert.equal(b.readInt16BE(13), 1);
  assert.equal(h.count(6303), 2);
  assert.equal(h.count(6203), 1 + 3);
  assert.equal(h.ws.role.zhenqi.now, 10000 - 2 * 100);
});

test('refusals: no gem, under 3, the top grade, too little Chân khí', () => {
  let h = harness([{ slot: 100, id: 6104, count: 2 }]);
  h.m.handle(h.ws, 709, merge(100, 6104, false));
  assert.equal(h.last(724)[0], 0);
  assert.equal(h.notice(), 'Đá quý không đủ 3 viên');
  h.m.handle(h.ws, 709, merge(100, 6105, false));
  assert.equal(h.notice(), 'Hãy đặt đá quý vào');
  h = harness([{ slot: 100, id: 6606, count: 3 }]);
  h.m.handle(h.ws, 709, merge(100, 6606, false));
  assert.equal(h.notice(), 'Đá loại 6 là đá cao cấp nhất');
  h = harness([{ slot: 100, id: 6501, count: 3 }], [0], 100);
  h.m.handle(h.ws, 709, merge(100, 6501, false));
  assert.equal(h.notice(), 'Chân khí không đủ');
  assert.equal(h.count(6501), 3);
  assert.throws(() => validate(709, Buffer.alloc(6)));
});

test('higher-grade gems inlay with the grade-1 stat times the grade', () => {
  assert.deepEqual(createEquip.gemInfo(6301), { type: 1, val: 90, name: 'Hồng Ngọc', grade: 3 });
  assert.equal(createEquip.gemInfo(6107), null);
  assert.equal(createEquip.setGems({ id: 101131 }, [6201, 6101]), null);
});

// Hợp thành bảo thạch cấp cao: Ngọc Tỉ Thuần (9119) opens it with S1370, C700 op 18 -> S720, C712 -> S722 op 18.
test('Ngọc Tỉ Thuần opens the gem advance window and turns a grade-6 gem into grade 7', () => {
  const h = harness([{ slot: 100, id: 6603, count: 2 }, { slot: 101, id: 9119, count: 1 }, { slot: 102, id: 6503, count: 1 }]);
  assert.equal(h.m.use(h.ws, { id: 9119 }), true);
  assert.deepEqual([...h.last(1370)], [0, 0, 0x23, 0x9f]);
  assert.equal(h.m.use(h.ws, { id: 6603 }), false);
  h.m.handle(h.ws, 700, info(18, 100, 6603));
  assert.deepEqual(readInfo(h.last(720)), { op: 18, slot: 100, itemId: 6603, rate: 100, cost: 2000, material: 9119, count: 1, reward: 6703, extra: 0 });
  h.m.handle(h.ws, 700, info(18, 102, 6503));
  assert.equal(readInfo(h.last(720)).reward, 0, 'only grade 6');

  validate(712, new Writer().i16(100).bytes());
  h.m.handle(h.ws, 712, new Writer().i16(102).bytes());
  assert.deepEqual([...h.last(722)], [18, 0, 0, 102]);
  assert.equal(h.notice(), 'Đặt vào bảo thạch cấp 6');
  h.m.handle(h.ws, 712, new Writer().i16(100).bytes());
  assert.deepEqual([...h.last(722)], [18, 1, 0, 100]);
  assert.equal(h.count(6703), 1);
  assert.equal(h.count(6603), 1);
  assert.equal(h.count(9119), 0);
  assert.equal(h.ws.role.zhenqi.now, 8000);
  h.m.handle(h.ws, 712, new Writer().i16(100).bytes());
  assert.equal(h.notice(), 'Cần Ngọc Tỉ Thuần trong túi.');
  assert.deepEqual(createEquip.gemInfo(6703), { type: 6, val: 700, name: 'Lam Thủy Tinh', grade: 7 });
  assert.equal(createEquip.gemInfo(6801), null, '68xx are "Cấp 10" gems');
});
