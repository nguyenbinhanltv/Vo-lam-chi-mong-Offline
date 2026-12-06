// Thẻ bài lật / Túi Như Ý (docs/FEATURE-BACKLOG.md E3): S1314 on use, C1143-1147 -> S1315-1320 with the reader
// layouts of chunk-J6NVVHPN (mode 3 Thường, 4 Càn Khôn Nhất Trịch; draw kinds 1 / 2, 3 super).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer, validate } = require('../src/network/codec.cjs');
const createCardBoard = require('../src/gameplay/card-board.cjs');
const defs = new Map(require('../src/gameplay/inventory.cjs').itemDefinitions.map(d => [d.id, d]));

function harness(slots, rolls = [0]) {
  const sent = [], granted = [];
  const ws = { role: { id: 1, inventory: { slots } } };
  let k = 0;
  const take = (r, picks) => picks.every(p => { const it = slots.find(s => s.slot === p.slot && s.id === p.id && s.count >= p.count); if (it) it.count -= p.count; return !!it; });
  const m = createCardBoard({
    send: (w2, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, b: w.bytes() }); },
    take, grant: (r, id, n) => { granted.push([id, n]); return true; }, defs, random: () => rolls[k++ % rolls.length],
  });
  const last = id => sent.filter(s => s.id === id).at(-1)?.b;
  const notice = () => { const b = last(112); return b && b.subarray(3).toString(); };
  return { m, ws, last, notice, granted, count: id => slots.filter(s => s.id === id).reduce((n, s) => n + s.count, 0) };
}
// The client's readers (chunk-J6NVVHPN c / h / y / M).
function reader(b) {
  let o = 0;
  const r = { i32: () => { o += 4; return b.readInt32BE(o - 4); }, i16: () => { o += 2; return b.readInt16BE(o - 2); }, u8: () => b[o++],
    str: () => { const n = b.readUInt16BE(o); o += 2 + n; return b.subarray(o - n, o).toString(); }, end: () => o === b.length };
  r.rec = () => { const c = { id: r.i32(), count: r.i16(), quality: r.u8(), hot: r.u8() }; r.i32(); r.u8(); r.u8(); for (let n = r.u8(); n > 0; n--) { r.u8(); r.i32(); } return c; };
  r.list = () => { const l = []; for (let n = r.u8(); n > 0; n--) l.push(r.rec()); return l; };
  return r;
}
const start = (mode, refresh = 0) => new Writer().i32(9256).u8(mode).u8(refresh).bytes();
const flip = (mode, card) => new Writer().i32(9256).u8(mode).u8(card).bytes();
const readBoard = b => { const r = reader(b); const v = { goods: r.i32(), mode: r.u8(), list: r.list(), hunDun: r.u8(), hot: r.str(), refresh: r.u8(), started: r.u8() }; assert.ok(r.end()); return v; };
const readFlip = b => { const r = reader(b); const v = { goods: r.i32(), mode: r.u8(), card: r.u8(), item: r.rec(), hunDun: r.u8(), flips: r.u8(), next: r.i16(), super: r.u8() }; assert.ok(r.end()); return v; };

test('using Túi Như Ý asks for the mode; a Thường game costs the bag and 1 Đá Huyền Hoàng', () => {
  const h = harness([{ slot: 100, id: 9256, count: 1 }, { slot: 101, id: 9150, count: 1 }]);
  assert.equal(h.m.use(h.ws, { id: 9256 }), true);
  assert.equal(h.last(1314).readInt32BE(0), 9256);
  validate(1143, start(3));
  h.m.handle(h.ws, 1143, start(3));
  const board = readBoard(h.last(1315));
  assert.deepEqual([board.goods, board.mode, board.list.length, board.hunDun, board.refresh, board.started], [9256, 3, 8, 0, 3, 0]);
  assert.match(board.hot, /Ngọc Tỉ Thuần/);
  assert.deepEqual([h.count(9256), h.count(9150)], [0, 0]);
  h.m.handle(h.ws, 1143, start(3, 1));
  assert.equal(readBoard(h.last(1315)).refresh, 2, 'a free refresh before the first flip');
  const none = harness([{ slot: 100, id: 9256, count: 1 }]);
  none.m.handle(none.ws, 1143, start(4));
  assert.equal(none.notice(), 'Cần 15 Đá Huyền Hoàng.');
});

test('four Thường flips pay out at once, then the free draw opens', () => {
  const h = harness([{ slot: 100, id: 9256, count: 1 }, { slot: 101, id: 9150, count: 1 }]);
  h.m.handle(h.ws, 1143, start(3));
  const list = readBoard(h.last(1315)).list;
  for (let c = 0; c < 4; c++) h.m.handle(h.ws, 1144, flip(3, c));
  const f = readFlip(h.last(1316));
  assert.deepEqual([f.card, f.flips, f.next, f.super, f.hunDun], [3, 4, -1, 0, 10]);
  assert.deepEqual(f.item.id, list[3].id);
  assert.equal(h.granted.length, 4);
  h.m.handle(h.ws, 1144, flip(3, 5));
  assert.equal(h.granted.length, 4, 'no fifth flip');
  h.m.handle(h.ws, 1145, new Writer().i32(9256).u8(3).bytes());
  assert.equal(reader(h.last(1317)).i32(), 9256);
  h.m.handle(h.ws, 1146, new Writer().i32(9256).u8(1).bytes());
  const r = reader(h.last(1318));
  assert.deepEqual([r.i32(), r.u8(), r.list().length], [9256, 1, 8]);
  assert.equal(h.granted.length, 5);
  h.m.handle(h.ws, 1146, new Writer().i32(9256).u8(1).bytes());
  assert.equal(h.notice(), 'Không có lượt rút thưởng.');
});

test('Càn Khôn flips cost more stones, hold their rewards, and the claim can give 5 stones back', () => {
  const h = harness([{ slot: 100, id: 9256, count: 2 }, { slot: 101, id: 9150, count: 20 }]);
  h.m.handle(h.ws, 1143, start(4));
  assert.equal(readBoard(h.last(1315)).list[0].count % 3, 0, 'Càn Khôn cards are x3');
  h.m.handle(h.ws, 1144, flip(4, 0));
  assert.equal(readFlip(h.last(1316)).next, 1);
  h.m.handle(h.ws, 1144, flip(4, 1));
  h.m.handle(h.ws, 1144, flip(4, 2));
  assert.equal(h.count(9150), 2);
  h.m.handle(h.ws, 1144, flip(4, 3));
  assert.equal(h.notice(), 'Lần thứ 4 quay Kính Bát Quái cần 3 Đá Huyền Hoàng.');
  h.ws.role.inventory.slots.push({ slot: 102, id: 9150, count: 1 });
  h.m.handle(h.ws, 1144, flip(4, 3));
  assert.deepEqual([readFlip(h.last(1316)).next, h.granted.length], [0, 0]);
  // logging out here keeps the rewards: the next start shows them as unclaimed (mode 0)
  h.m.handle(h.ws, 1143, start(3));
  const r = reader(h.last(1320));
  assert.deepEqual([r.i32(), r.u8(), r.list().length], [9256, 0, 4]);
  h.m.handle(h.ws, 1147, new Writer().i32(9256).u8(4).u8(1).bytes());
  assert.deepEqual(h.granted, [[9150, 5]]);
  assert.deepEqual([...h.last(1319)], [0, 0, 0x24, 0x28, 4, 0, 0xfe]);
  h.m.handle(h.ws, 1146, new Writer().i32(9256).u8(2).bytes());
  assert.equal(h.granted.length, 2);
  assert.throws(() => validate(1147, Buffer.alloc(5)));
});

test('a full Hỗn Độn Khí gives the super draw on the last flip', () => {
  const h = harness([{ slot: 100, id: 9256, count: 1 }, { slot: 101, id: 9150, count: 1 }]);
  h.ws.role.cardHunDun = 95;
  h.m.handle(h.ws, 1143, start(3));
  for (let c = 0; c < 4; c++) h.m.handle(h.ws, 1144, flip(3, c));
  const f = readFlip(h.last(1316));
  assert.deepEqual([f.super, f.hunDun], [1, 0]);
  h.m.handle(h.ws, 1146, new Writer().i32(9256).u8(3).bytes());
  const r = reader(h.last(1318)); r.i32(); r.u8();
  assert.ok(r.list().every(c => c.count >= 1));
});
