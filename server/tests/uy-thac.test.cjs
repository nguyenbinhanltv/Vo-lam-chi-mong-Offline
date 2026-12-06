// "Ủy thác phó bản" (build c4e0fb041d42, main.js `cY`): every action answers the closed state the reader takes whole.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const { MIRROR, LIVE } = require('../src/build.cjs');
const createUyThac = require('../src/gameplay/uy-thac.cjs');

function harness(build = LIVE) {
  const sent = [];
  const m = createUyThac({ send: (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, b: w.bytes() }); }, build });
  return { m, sent, ws: { role: { id: 1 } } };
}
// The client reader `cY`.
function readState(b) {
  let o = 0;
  const u8 = () => b[o++], u16 = () => { const v = b.readUInt16BE(o); o += 2; return v; }, i32 = () => { const v = b.readInt32BE(o); o += 4; return v; };
  const str = () => { const n = u16(); const t = b.toString('utf8', o, o + n); o += n; return t; };
  const st = { ok: u8() === 1, note: str(), phut: u16(), pct: u16(), luotMax: u8(), daQua: u8() === 1, phoBan: [] };
  for (let n = u8(); n > 0; n--) st.phoBan.push([i32(), u8() - 1]);
  st.order = i32();
  assert.equal(o, b.length);
  return st;
}

test('view, start, cancel and claim all answer the closed state', () => {
  const h = harness();
  const start = Buffer.alloc(12); start[0] = 1; start.writeInt32BE(7, 1); start.writeInt32BE(3001, 5); start[9] = 1;
  for (const body of [Buffer.from([0]), start, Buffer.from([2]), Buffer.from([3])]) {
    h.sent.length = 0;
    assert.equal(h.m.handle(h.ws, 664, body), true);
    assert.equal(h.sent.length, 1);
    assert.equal(h.sent[0].id, 688);
    assert.deepEqual(readState(h.sent[0].b), { ok: false, note: h.m.CLOSED, phut: 0, pct: 0, luotMax: 0, daQua: false, phoBan: [], order: 0 });
  }
});

test('wrong sizes and unknown actions are rejected; dormant on the mirror', () => {
  const h = harness();
  for (const body of [Buffer.alloc(0), Buffer.from([1]), Buffer.from([0, 0]), Buffer.from([4])])
    assert.throws(() => h.m.handle(h.ws, 664, body), /length/);
  const mh = harness(MIRROR);
  assert.equal(mh.m.handle(mh.ws, 664, Buffer.from([0])), false);
});
