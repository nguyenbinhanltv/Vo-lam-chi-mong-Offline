// Hòm quà / Sóc Báu (docs/FEATURE-BACKLOG.md E9q), built from the decoded client (no recording yet).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer, validate } = require('../src/network/codec.cjs');
const createTwitchGift = require('../src/gameplay/twitchgift.cjs');

// The client's readers (chunk-I7TJOWW2 H, bt, Et, mt).
function reader(hex) {
  const b = Buffer.from(hex, 'hex'); let o = 0;
  const r = { u8: () => b[o++], i16: () => { o += 2; return b.readInt16BE(o - 2); }, i32: () => { o += 4; return b.readInt32BE(o - 4); }, end: () => o === b.length };
  return r;
}
function award(z) {
  const a = { id: z.i32(), pos: z.i32(), quality: z.u8(), count: z.i16(), hot: z.u8() === 1, stars: z.u8(), opts: [] };
  for (let n = z.u8(); n > 0; n--) a.opts.push({ type: z.u8(), val: z.i32() });
  a.bind = z.u8() === 1;
  return a;
}
function readWheel(hex) {
  const z = reader(hex), panel = z.u8(), mode = z.u8(), awards = [];
  for (let n = z.u8(); n > 0; n--) awards.push(award(z));
  const hit = award(z), box = z.i32();
  assert.ok(z.end());
  return { panel, mode, awards, hit, box };
}
const readRoll = hex => { const z = reader(hex); return { effect: z.u8() === 1, box: z.i32(), pos: z.i32() }; };
function readFriend(hex) { const z = reader(hex), points = z.i32(), awards = []; for (let n = z.u8(); n > 0; n--) awards.push(z.i16()); assert.ok(z.end()); return { points, awards }; }

const pool = Array.from({ length: 16 }, (_, i) => ({ id: 9107, count: i + 1, quality: i % 4 }));
function harness(slots = []) {
  const sent = [], granted = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push([id, w.bytes().toString('hex')]); };
  const take = (r, picks) => {
    const found = picks.map(p => r.inventory.slots.find(it => it.slot === p.slot && it.id === p.id && it.count >= p.count));
    if (found.some(it => !it)) return null;
    found.forEach((it, i) => { it.count -= picks[i].count; });
    r.inventory.slots = r.inventory.slots.filter(it => it.count > 0);
    return picks;
  };
  let full = false;
  const grant = (r, id, n) => { if (full) return false; granted.push([id, n]); return true; };
  const ws = { role: { id: 1, inventory: { slots } } };
  const tg = createTwitchGift({ send, take, grant, pools: { 3300: pool, 9221: pool }, random: () => 0.5, now: () => Date.UTC(2026, 11, 6) });
  return { tg, sent, granted, ws, setFull: v => { full = v; } };
}
const i32 = n => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };

test('Friend reports today\'s friendship and the five gold nut kinds', () => {
  const { tg, sent, ws } = harness();
  assert.equal(tg.handle(ws, 1113, Buffer.alloc(0)), true);
  assert.deepEqual(readFriend(sent[0][1]), { points: 0, awards: [0, 0, 0, 0, 0] });
});

test('Open needs a nut and a prize table; the wheel parses with the client reader', () => {
  const { tg, sent, ws } = harness();
  tg.handle(ws, 1108, i32(3300));
  assert.match(Buffer.from(sent.at(-1)[1], 'hex').toString(), /Thông lam/);
  tg.handle(ws, 1108, i32(7004)); // no table for this box
  assert.equal(sent.at(-1)[0], 112);
  tg.handle(ws, 1108, i32(9221));
  const wheel = readWheel(sent.at(-1)[1]);
  assert.equal(wheel.box, 9221);
  assert.equal(wheel.mode, 0);
  assert.deepEqual(wheel.awards.map(a => a.pos), Array.from({ length: 16 }, (_, i) => i + 1));
  assert.equal(wheel.hit.pos, 0);
});

test('Roll spends a nut and names a slot; Receive grants it, clears and offers the next nut', () => {
  const { tg, sent, granted, ws } = harness([{ slot: 100, id: 3300, count: 1 }, { slot: 101, id: 3200, count: 2 }]);
  tg.handle(ws, 1109, i32(3300)); // nothing open
  assert.deepEqual(readRoll(sent.at(-1)[1]), { effect: false, box: 3300, pos: 0 });
  tg.handle(ws, 1108, i32(3300));
  tg.handle(ws, 1109, i32(3300));
  assert.deepEqual(readRoll(sent.at(-1)[1]), { effect: true, box: 3300, pos: 9 });
  assert.deepEqual(ws.role.inventory.slots, [{ slot: 101, id: 3200, count: 2 }]);
  tg.handle(ws, 1109, i32(3300)); // already rolled
  assert.equal(readRoll(sent.at(-1)[1]).effect, false);
  // Closing with the prize still there: Check reminds, and reopening resumes with the hit.
  tg.handle(ws, 1112, Buffer.alloc(0));
  assert.deepEqual(sent.at(-1), [1306, '00000ce4']);
  tg.handle(ws, 1108, i32(3300));
  const resumed = readWheel(sent.at(-1)[1]);
  assert.deepEqual([resumed.mode, resumed.hit.pos, resumed.hit.count], [2, 9, 9]);
  sent.length = 0;
  tg.handle(ws, 1110, Buffer.from('00000ce400', 'hex'));
  assert.deepEqual(granted, [[9107, 9]]);
  assert.deepEqual(sent, [[1302, '00000ce4'], [1303, '00000c80']]);
  tg.handle(ws, 1113, Buffer.alloc(0));
  assert.equal(readFriend(sent.at(-1)[1]).points, 10);
  sent.length = 0;
  tg.handle(ws, 1112, Buffer.alloc(0));
  assert.equal(sent.length, 0);
});

test('a full bag keeps the prize; the forge and the rest answer a notice; sizes are enforced', () => {
  const { tg, sent, granted, ws, setFull } = harness();
  tg.handle(ws, 1108, i32(9221));
  tg.handle(ws, 1109, i32(9221));
  setFull(true);
  tg.handle(ws, 1110, Buffer.from('0000240500', 'hex'));
  assert.equal(sent.at(-1)[0], 112);
  assert.ok(ws.role.twitchGift.hit);
  setFull(false);
  tg.handle(ws, 1111, i32(9221));
  assert.deepEqual(granted, [[9107, 9]]);
  assert.deepEqual(sent.at(-1), [1302, '00002405']);
  sent.length = 0;
  tg.handle(ws, 1116, i32(3003));
  assert.deepEqual(sent.map(s => s[0]), [1310, 112]);
  assert.equal(sent[0][1], '00');
  for (const [id, body] of [[1114, ''], [1115, '000000010002'], [1118, '0064000023a10100000bbb'], [1119, '00000001000201']]) {
    validate(id, Buffer.from(body, 'hex'));
    sent.length = 0;
    tg.handle(ws, id, Buffer.from(body, 'hex'));
    assert.deepEqual(sent.map(s => s[0]), [112], `C${id}`);
  }
  assert.equal(tg.handle(ws, 1300, Buffer.alloc(0)), false);
  assert.throws(() => validate(1110, Buffer.alloc(4)));
});
