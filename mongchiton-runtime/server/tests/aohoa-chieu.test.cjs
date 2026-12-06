// "Ảo hoá chiêu thức" (build c4e0fb041d42, chunk-XVGAVLHZ): C3250 / S3251.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const { MIRROR, LIVE } = require('../src/build.cjs');
const createAohoa = require('../src/gameplay/aohoa-chieu.cjs');

const NOW = 1_800_000_000_000;
function harness(role, build = LIVE) {
  const sent = []; let saves = 0;
  const m = createAohoa({ send: (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, b: w.bytes() }); },
    save: () => saves++, build, now: () => NOW });
  return { m, sent, ws: { role }, saves: () => saves };
}
// The client's reader D.
function read(b) {
  let o = 0;
  const u8 = () => b[o++], i32 = () => { const v = b.readInt32BE(o); o += 4; return v; };
  const str = () => { const n = b.readUInt16BE(o); const t = b.toString('utf8', o + 2, o + 2 + n); o += 2 + n; return t; };
  const f64 = () => { const v = b.readDoubleBE(o); o += 8; return v; };
  const s = { open: u8() === 1, mau: [], skills: [], them: [] };
  for (let n = u8(); n > 0; n--) s.mau.push({ id: i32(), item: i32(), name: str(), end: f64() });
  for (let n = u8(); n > 0; n--) s.skills.push({ id: i32(), mau: i32() });
  for (let n = o < b.length ? u8() : 0; n > 0; n--) s.them.push({ id: i32(), item: i32() });
  assert.equal(o, b.length);
  return s;
}
const act = (mode, skill, skin) => { const b = Buffer.alloc(9); b[0] = mode; b.writeInt32BE(skill, 1); b.writeInt32BE(skin, 5); return b; };
// Party 1 role knowing a ranged attack (51012, range 16), a melee one (50000, range 3) and another party's (51022).
const role = () => ({ id: 1, party: 1, known: { 51012: 1, 50000: 1, 51022: 1 } });

test('opening lists the learned ranged attack skills on the original look, with no skin unlocked', () => {
  const h = harness(role());
  assert.equal(h.m.handle(h.ws, 3250, act(0, 0, 0)), true);
  assert.equal(h.sent[0].id, 3251);
  assert.deepEqual(read(h.sent[0].b), { open: false, mau: [], skills: [{ id: 51012, mau: 0 }], them: [] });
  assert.throws(() => h.m.handle(h.ws, 3250, Buffer.alloc(5)), /length/);
});

test('a skin is set only when unlocked and unexpired; 0 goes back to the original look', () => {
  const r = role();
  r.aohoa = { skins: [{ id: 7, item: 900001, name: 'Mẫu thử', end: NOW + 60000 }, { id: 8, item: 900002, name: 'Hết hạn', end: NOW - 1 }], use: {} };
  const h = harness(r);
  h.m.handle(h.ws, 3250, act(1, 51012, 8));
  assert.deepEqual(r.aohoa.use, {}, 'an expired skin is refused');
  h.m.handle(h.ws, 3250, act(1, 50000, 7));
  assert.deepEqual(r.aohoa.use, {}, 'a melee skill takes no skin');
  h.m.handle(h.ws, 3250, act(1, 51012, 7));
  assert.deepEqual(r.aohoa.use, { 51012: 7 });
  const s = read(h.sent.at(-1).b);
  assert.deepEqual(s.mau.map(m => m.id), [7]);
  assert.deepEqual(s.skills, [{ id: 51012, mau: 7 }]);
  h.m.handle(h.ws, 3250, act(1, 51012, 0));
  assert.deepEqual(r.aohoa.use, {});
  assert.equal(h.saves(), 2);
});

test('dormant on the mirrored build', () => {
  const h = harness(role(), MIRROR);
  assert.equal(h.m.handle(h.ws, 3250, act(0, 0, 0)), false);
  assert.equal(h.sent.length, 0);
});
