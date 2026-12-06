const { test } = require('node:test'), assert = require('node:assert/strict');
const createGift = require('../src/gameplay/gift.cjs'), { Writer, validate } = require('../src/network/codec.cjs');
const { itemDefinitions } = require('../src/gameplay/inventory.cjs');
const events = require('../data/gift-events.json').events;

// A reader that mirrors the client's chunk-HGOYDMSI parsers (zt List, Qt Info, ee Dots).
function reader(b) { let o = 0; const r = { get left() { return b.length - o; } };
  const num = (m, n) => () => { const v = b[m](o); o += n; return v; };
  Object.assign(r, { u8: num('readUInt8', 1), u16: num('readUInt16BE', 2), i32: num('readInt32BE', 4),
    str() { const n = r.u16(); const s = b.toString('utf8', o, o + n); o += n; return s; } });
  return r; }
const ints = (...v) => { const w = new Writer(); for (const x of v) w.i32(x); return w.bytes(); };

function setup({ level = 1, room = Infinity } = {}) {
  const sent = [], ws = { ready: true, role: { id: 1, level, inventory: { slots: [] } } };
  let saves = 0, changes = 0;
  const gift = createGift({
    send: (peer, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, b: w.bytes() }); },
    save: () => saves++, onChange: () => changes++, now: () => 1234,
    grant: (role, id, count) => { if (role.inventory.slots.length >= room) return false; role.inventory.slots.push({ id, count }); return true; },
  });
  const last = id => sent.filter(p => p.id === id).at(-1);
  const texts = () => sent.filter(p => p.id === 112).map(p => reader(p.b.subarray(1)).str());
  return { ws, gift, sent, last, texts, counts: () => ({ saves, changes }) };
}
const dots = b => { const r = reader(b), out = []; for (let n = r.u16(); n > 0; n--) out.push(r.i32()); assert.equal(r.u8(), 0); assert.equal(r.left, 0); return out; };
function infoRows(b) {
  const r = reader(b), id = r.i32(), rows = [];
  for (let n = r.u16(); n > 0; n--) {
    const row = { event: r.i32(), view: r.u8(), text: r.str() };
    if (row.view === 3) {
      row.awards = []; for (let m = r.u8(); m > 0; m--) row.awards.push({ id: r.i32(), count: r.i32(), name: r.str(), icon: r.i32(), bind: r.u8() });
      row.order = r.i32(); row.btn = r.str();
    }
    rows.push(row);
  }
  assert.equal(r.u8(), 0); assert.equal(r.left, 0);
  return { id, rows };
}

test('gift catalog is LOCAL, uses real item ids, and claim sizes are validated', () => {
  assert.match(require('../data/gift-events.json').source, /^LOCAL/);
  const known = new Set(itemDefinitions.map(d => d.id));
  for (const e of events) for (const t of e.tiers) for (const rw of t.rewards) assert.ok(known.has(rw.id), 'item ' + rw.id);
  assert.doesNotThrow(() => validate(1242, Buffer.alloc(12)));
  assert.throws(() => validate(1242, Buffer.alloc(8)), /packet length/);
});

test('list and info answer the panel in the client layout', () => {
  const { ws, gift, last } = setup({ level: 25 });
  assert.equal(gift.handle(ws, 1240, ints(1)), true);
  const r = reader(last(1260).b);
  assert.equal(r.i32(), 1); r.str();
  assert.equal(r.u16(), events.length);
  assert.deepEqual([r.i32(), r.str(), r.u8()], [1, 'Quà Thăng Cấp', 0]);
  assert.equal(r.u16(), 0); assert.equal(r.left, 0);
  gift.handle(ws, 1241, ints(1));
  const { id, rows } = infoRows(last(1261).b);
  assert.equal(id, 1);
  assert.equal(rows[0].view, 51);
  const tiers = rows.slice(1);
  assert.deepEqual(tiers.map(t => t.order), events[0].tiers.map(t => t.level));
  assert.deepEqual(tiers.slice(0, 3).map(t => t.btn), ['Nhận', 'Nhận', 'Chưa đạt']);
  assert.ok(tiers[0].awards.every(a => a.name && a.bind === 1));
});

test('claim grants a reached tier once, persists it and clears the dot', () => {
  const { ws, gift, last, texts, counts } = setup({ level: 12 });
  gift.login(ws);
  assert.deepEqual(dots(last(1265).b), [1]);
  gift.handle(ws, 1242, ints(1, 3, 10));
  assert.deepEqual(ws.role.inventory.slots, events[0].tiers[0].rewards.map(r => ({ id: r.id, count: r.count })));
  assert.equal(ws.role.gift.claimed['1:10'], 1234);
  assert.deepEqual(counts(), { saves: 1, changes: 1 });
  assert.deepEqual(dots(last(1265).b), []);
  assert.equal(infoRows(last(1261).b).rows[1].btn, 'Đã nhận');
  gift.handle(ws, 1242, ints(1, 3, 10));
  assert.match(texts().at(-1), /đã nhận/);
  assert.equal(ws.role.inventory.slots.length, events[0].tiers[0].rewards.length);
});

test('claim refuses an unreached tier, an unknown row and a full bag without side effects', () => {
  const { ws, gift, texts, counts } = setup({ level: 12, room: 1 });
  gift.handle(ws, 1242, ints(1, 3, 20));
  assert.match(texts().at(-1), /Cần đạt cấp 20/);
  gift.handle(ws, 1242, ints(1, 3, 15));
  gift.handle(ws, 1242, ints(9, 3, 10));
  gift.handle(ws, 1242, ints(1, 7, 10));
  assert.equal(texts().filter(t => /không tồn tại/.test(t)).length, 3);
  gift.handle(ws, 1242, ints(1, 3, 10));
  assert.match(texts().at(-1), /Túi đồ đã đầy/);
  assert.deepEqual(ws.role.inventory.slots, [], 'a partial grant is rolled back');
  assert.equal(ws.role.gift.claimed['1:10'], undefined);
  assert.deepEqual(counts(), { saves: 0, changes: 0 });
});

test('a level-up refreshes the event-bar dot; other rows get a notice', () => {
  const { ws, gift, last, sent, texts } = setup({ level: 5 });
  gift.login(ws);
  assert.deepEqual(dots(last(1265).b), []);
  const before = sent.length;
  gift.tick(ws);
  assert.equal(sent.length, before, 'no change, no packet');
  ws.role.level = 10; gift.tick(ws);
  assert.deepEqual(dots(last(1265).b), [1]);
  gift.handle(ws, 1245, ints(1));
  assert.match(texts().at(-1), /chưa hỗ trợ/);
  assert.equal(gift.handle(ws, 1239, ints(1)), false);
});
