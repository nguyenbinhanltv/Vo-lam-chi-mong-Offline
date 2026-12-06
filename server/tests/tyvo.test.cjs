// "Tỷ Võ Liên Mạng" (build c4e0fb041d42, chunk-FCLJ5COX): the closed tournament answers every view with a body its
// reader takes whole.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const { MIRROR, LIVE } = require('../src/build.cjs');
const createTyvo = require('../src/gameplay/tyvo.cjs');

function harness(build = LIVE) {
  const sent = [];
  const m = createTyvo({ send: (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, b: w.bytes() }); }, build });
  return { m, sent, ws: { role: { id: 1 } } };
}
function reader(b) {
  let o = 0;
  const r = {
    u8: () => b[o++], u16: () => { const v = b.readUInt16BE(o); o += 2; return v; },
    i32: () => { const v = b.readInt32BE(o); o += 4; return v; }, u32: () => { const v = b.readUInt32BE(o); o += 4; return v; },
    f64: () => { const v = b.readDoubleBE(o); o += 8; return v; },
    str: () => { const n = b.readUInt16BE(o); const t = b.toString('utf8', o + 2, o + 2 + n); o += 2 + n; return t; },
    left: () => b.length - o,
  };
  return r;
}
// The client's server-name tail `u`: read only while bytes are left.
const names = q => { const out = []; if (q.left() > 0) for (let n = q.u8(); n > 0; n--) out.push([q.u16(), q.str()]); return out; };
const ask = (h, id, body = Buffer.alloc(0)) => { h.sent.length = 0; assert.equal(h.m.handle(h.ws, id, body), true); return h.sent; };

test('List, Bracket, Entries and Prizes answer empty bodies that the readers take whole', () => {
  const h = harness();
  let [s] = ask(h, 2964);
  assert.equal(s.id, 2982);
  let q = reader(s.b);
  assert.deepEqual([q.u8(), q.u8(), q.u8(), names(q), q.left()], [0, 0, 0, [], 0]);

  [s] = ask(h, 2965);
  assert.equal(s.id, 2983);
  q = reader(s.b);
  const round = q.u8(), times = Array.from({ length: 5 }, q.str), slots = q.u8(), wins = Array.from({ length: 5 }, q.u8);
  assert.deepEqual([round, times, slots, wins, names(q), q.left()], [0, ['', '', '', '', ''], 0, [0, 0, 0, 0, 0], [], 0]);

  const entries = Buffer.from([0, 2, 10, 0, 0]); // page 2, 10 per page, no name filter
  [s] = ask(h, 2966, entries);
  assert.equal(s.id, 2984);
  q = reader(s.b);
  const e = { ky: q.i32(), total: q.u32(), hits: q.u32(), page: q.u16(), pages: q.u16(), signed: q.u8(), rows: q.u8() };
  assert.deepEqual(e, { ky: 0, total: 0, hits: 0, page: 2, pages: 0, signed: 0, rows: 0 });
  assert.deepEqual([names(q), q.left()], [[], 0]);
  assert.throws(() => h.m.handle(h.ws, 2966, Buffer.alloc(2)), /length/);

  [s] = ask(h, 2967);
  assert.deepEqual([s.id, [...s.b]], [2987, [0]]);
});

test('Rules explains the closed tournament; Signup, Enter and Cheer get a notice; Leave clears the arena HUD', () => {
  const h = harness();
  let [s] = ask(h, 2961);
  assert.equal(s.id, 2980);
  assert.match(reader(s.b).str(), /nhiều máy chủ/);
  for (const [id, body] of [[2960, Buffer.from([1])], [2962, Buffer.alloc(0)], [2968, Buffer.alloc(6)]]) {
    [s] = ask(h, id, body);
    assert.equal(s.id, 112);
    assert.equal(reader(s.b.subarray(1)).str(), h.m.CLOSED);
  }
  [s] = ask(h, 2963);
  assert.deepEqual([s.id, [...s.b]], [2981, [0]]);
});

test('dormant on the mirrored build and never shows the head button by itself', () => {
  const h = harness(MIRROR);
  assert.equal(h.m.handle(h.ws, 2964, Buffer.alloc(0)), false);
  assert.equal(h.sent.length, 0);
  assert.equal('login' in harness().m, false, 'no login push: S2981 2 is never sent');
});
