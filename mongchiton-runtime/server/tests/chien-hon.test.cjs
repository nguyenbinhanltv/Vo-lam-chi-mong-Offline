// Chiến hồn (docs/FEATURE-BACKLOG.md E7) against resolved-data/chien-hon/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer, validate } = require('../src/network/codec.cjs');
const createChienHon = require('../src/gameplay/chien-hon.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/chien-hon/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id);
const { MIRROR, LIVE } = require('../src/build.cjs');
const readBy = build => id => build === LIVE || id !== 2809; // S2809 exists only in the live build

function harness(copper, build = MIRROR) {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push([id, w.bytes().toString('hex')]); };
  const ws = { role: { id: 1, copper } };
  return { ch: createChienHon({ send, build }), sent, ws };
}

test('login sends the recorded empty soul bag', () => {
  const { ch, sent, ws } = harness(0);
  ch.login(ws);
  assert.deepEqual(sent, [[2780, rows.find(r => r.id === 2780).hex]]);
});

for (const build of [MIRROR, LIVE]) test(`the recorded views replay byte for byte on ${build}: two InlayOpen, PanelOpen (with S2809 on the live build), both shop tabs`, () => {
  // The recorded S2804 carries the role's copper; take it from there.
  const copper = Buffer.from(rows.find(r => r.id === 2804).hex, 'hex').readDoubleBE(4);
  const { ch, sent, ws } = harness(copper, build);
  const asks = rows.filter(r => r.dir === 'C');
  assert.equal(asks.length, 5);
  for (const ask of asks) {
    const body = Buffer.from(ask.hex, 'hex');
    validate(ask.id, body);
    sent.length = 0;
    assert.equal(ch.handle(ws, ask.id, body), true);
    const next = rows.find(r => r.dir === 'C' && r.t > ask.t)?.t ?? Infinity;
    const theirs = rows.filter(r => r.dir === 'S' && r.t >= ask.t && r.t < next && readBy(build)(r.id)).map(r => [r.id, r.hex]);
    assert.deepEqual(sent, theirs, `C${ask.id} at ${ask.t}`);
  }
});

test('another role\'s InlayOpen echoes its id; out-of-range equipment is ignored; costly actions get a notice', () => {
  const { ch, sent, ws } = harness(0);
  const open = (roleId, equip) => { const b = Buffer.alloc(5); b.writeInt32BE(roleId); b[4] = equip; return b; };
  ch.handle(ws, 2792, open(77, 12));
  assert.deepEqual(sent.pop(), [2783, '000000004d0c0100']);
  ch.handle(ws, 2792, open(-1, 13));
  assert.equal(sent.length, 0);
  for (const [id, n] of [[2790, 2], [2791, 3], [2793, 4], [2794, 3], [2795, 4], [2811, 4], [2812, 4], [2813, 2], [2814, 1], [2815, 0], [2816, 0], [2817, 0], [2819, 8], [2820, 4]]) {
    validate(id, Buffer.alloc(n));
    sent.length = 0;
    assert.equal(ch.handle(ws, id, Buffer.alloc(n)), true);
    assert.equal(sent[0][0], 112, `C${id}`);
    assert.match(Buffer.from(sent[0][1], 'hex').toString(), /chưa mở/);
  }
  assert.equal(ch.handle(ws, 2800, Buffer.alloc(0)), false); // S ids are not consumed
  assert.throws(() => validate(2792, Buffer.alloc(4)));
});

test('live build: ExchangePoint opens the point shop; PointBuy checks points and the weekly limit and takes nothing', () => {
  const { POINT_COST, NO_POINTS, WEEK_DONE, CLOSED } = createChienHon;
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push([id, w.bytes()]); };
  const ch = createChienHon({ send, build: LIVE, now: () => new Date(2026, 11, 9, 12).getTime() });
  const ws = { role: { id: 1, chienHon: { points: 10 } } };
  assert.equal(ch.handle(ws, 2815, Buffer.alloc(0)), true);
  const [[id, body]] = sent;
  assert.equal(id, 2808);
  let o = 0;
  const r = { i32: () => (o += 4, body.readInt32BE(o - 4)), u8: () => body[o++], str: () => { const n = body.readUInt16BE(o); o += 2 + n; return body.subarray(o - n, o).toString(); } };
  assert.equal(r.i32(), 10);
  assert.equal(r.u8(), 1);
  const row = { row: r.i32(), id: r.i32(), name: r.str(), icon: r.i32(), count: r.i32(), cost: r.i32(), dayLimit: r.i32(), dayUsed: r.i32(), weekLimit: r.i32(), weekUsed: r.i32(), bind: r.u8(), quality: r.u8() };
  assert.deepEqual(row, { row: 1, id: 0, name: 'Chiến Hồn Cam tự chọn', icon: 0, count: 1, cost: POINT_COST, dayLimit: 0, dayUsed: 0, weekLimit: 1, weekUsed: 0, bind: 1, quality: 6 });
  const gems = [];
  for (let n = r.u8(); n > 0; n--) gems.push([r.i32(), r.str(), r.u8(), r.str()]);
  assert.equal(gems.length, 10);
  assert.deepEqual(gems[0], [320006, 'Diệt Địa', 6, '1,360']);
  assert.equal(o, body.length);

  const buy = (row, soul) => { const b = Buffer.alloc(8); b.writeInt32BE(row); b.writeInt32BE(soul, 4); validate(2821, b); sent.length = 0; assert.equal(ch.handle(ws, 2821, b), true); return sent; };
  const text = s => s[0][1].subarray(3).toString();
  assert.equal(text(buy(1, 320006)), NO_POINTS);
  assert.equal(buy(1, 320006)[1][0], 2808); // the window refreshes
  ws.role.chienHon.points = POINT_COST;
  assert.equal(text(buy(1, 320060)), CLOSED);
  assert.equal(ws.role.chienHon.points, POINT_COST);
  ws.role.chienHon.pointWeek = { week: new Date(2026, 11, 7).getTime(), used: 1 };
  assert.equal(text(buy(1, 320006)), WEEK_DONE);
  assert.equal(buy(2, 320006).length, 0); // unknown row
  assert.equal(buy(1, 999).length, 0); // not a listed soul
});

test('mirror build: ExchangePoint keeps the notice and PointBuy is not consumed', () => {
  const { ch, sent, ws } = harness(0);
  ch.handle(ws, 2815, Buffer.alloc(0));
  assert.equal(sent[0][0], 112);
  assert.equal(ch.handle(ws, 2821, Buffer.alloc(8)), false);
});
