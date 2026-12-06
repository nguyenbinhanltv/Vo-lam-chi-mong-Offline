// Công bố tỷ lệ (build c4e0fb041d42): the published odds are the ones the server rolls.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer, validate } = require('../src/network/codec.cjs');
const createCongBo = require('../src/gameplay/cong-bo.cjs');
const { MIRROR, LIVE } = require('../src/build.cjs');
const rules = require('../data/drop-rules.json');
const chienHon = require('../src/gameplay/chien-hon.cjs');

// The client's parser (chunk-22O5D5QP `E`): JSON with `the` an array whose every entry has an array `nhom`.
const parse = s => { try { const g = JSON.parse(s); return g && Array.isArray(g.the) && g.the.every(i => i && Array.isArray(i.nhom)) ? g : null; } catch { return null; } };

test('Open answers one string the client parser takes; tables match the rolled pools', () => {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push([id, w.bytes()]); };
  const cb = createCongBo({ send, build: LIVE });
  validate(3190, Buffer.alloc(0));
  assert.throws(() => validate(3190, Buffer.alloc(1)));
  assert.equal(cb.handle({ role: { id: 1 } }, 3190, Buffer.alloc(0)), true);
  const [[id, body]] = sent;
  assert.equal(id, 3191);
  const n = body.readUInt16BE(0);
  assert.equal(body.length, 2 + n);
  const c = parse(body.subarray(2).toString());
  assert.ok(c);
  assert.deepEqual(c.the.map(t => t.ten), ['Rơi đồ', 'Chiến Hồn']);
  for (const t of c.the) for (const g of t.nhom) for (const b of g.bang) for (const r of b.dong) assert.equal(r.o.length, b.cot.length);
  // generic drug pool: 4% per kill split by weight among the non-boss items (4, 4, 2)
  const drug = c.the[0].nhom[0].bang[rules.pools.findIndex(p => p.category === 'drug')];
  assert.deepEqual(drug.dong[0].o.slice(0, 3), ['Tục Mệnh Đơn', '1,6%', '17,14%']);
  assert.equal(drug.dong[3].o[1], '-'); // boss only
  assert.ok(drug.dong[0].icon > 0);
  const npc = c.the[1].nhom[0].bang[0];
  assert.deepEqual(npc.dong.map(r => r.o[0]), chienHon.RATES.map(r => r[1]));
  assert.deepEqual(c.the[1].nhom[0].bang[1].dong[0].o, ['Tím', '1', '80%']);
});

test('percent formatting and the mirror build', () => {
  const { pct } = createCongBo;
  assert.equal(pct(0.04), '4%');
  assert.equal(pct(0.0004), '0,04%');
  assert.equal(pct(0.000025), '0,0025%');
  const cb = createCongBo({ send: () => assert.fail(), build: MIRROR });
  assert.equal(cb.handle({ role: {} }, 3190, Buffer.alloc(0)), false);
});
