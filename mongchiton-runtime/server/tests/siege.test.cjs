// Công Thành panel (docs/FEATURE-BACKLOG.md E6) against resolved-data/siege/evidence.json.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer, validate } = require('../src/network/codec.cjs');
const createSiege = require('../src/gameplay/siege.cjs');
const createSiegeHead = require('../src/gameplay/siege-head.cjs');

const evidence = JSON.parse(fs.readFileSync(path.join(__dirname, '../../resolved-data/siege/evidence.json'), 'utf8'));
const recorded = id => evidence.packets.find(p => p.id === id).decoded;

// The client's readers (chunk-7OQ5SQ62 M, R, A).
function reader(hex) {
  const b = Buffer.from(hex, 'hex'); let o = 0;
  const take = n => { o += n; return o - n; };
  return { u8: () => b[take(1)], u16: () => b.readUInt16BE(take(2)), i32: () => b.readInt32BE(take(4)), f64: () => b.readDoubleBE(take(8)),
    str() { const n = this.u16(); return b.toString('utf8', take(n), o); }, rest: () => b.length - o };
}
const readLord = f => { const j = { guildId: f.i32(), leader: f.str(), guildName: f.str(), officers: [] }; const n = f.u8();
  for (let i = 0; i < n; i++) j.officers.push({ key: f.u8(), id: f.i32(), name: f.str() }); j.trailing = f.i32(); return j; };
const readTax = f => ({ rate: f.i32(), yesterday: f.f64(), left: f.f64(), a: f.u8(), b: f.u8(), c: f.u8() });

function harness(holder = null, officers = []) {
  const sent = [], clients = new Set();
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ to: ws, id, hex: w.bytes().toString('hex') }); };
  const siegeHead = createSiegeHead({ send, clients, holder: () => holder });
  const siege = createSiege({ send, siegeHead, officers: () => officers, now: () => Date.UTC(2026, 11, 6, 6) });
  const ws = { ready: true, role: { id: 7, copper: 0 } };
  clients.add(ws);
  const ask = (id, body = Buffer.alloc(0)) => { validate(id, body); sent.length = 0; assert.equal(siege.handle(ws, id, body), true); return sent.map(p => p.id); };
  return { siege, sent, ws, ask, siegeHead };
}

test('Lord answers with the head then S1600 in the recorded layout, five officer rows and the recorded tail', () => {
  const rec = recorded(1600);
  const officers = rec.officers.map((o, i) => ({ key: o.key, id: 100 + i, name: o.name }));
  const { ask, sent } = harness({ guildId: 42, lordId: 100, guildName: rec.guildName }, officers);
  assert.deepEqual(ask(1580), [1615, 1600]); // recorded order
  const f = reader(sent[1].hex), lord = readLord(f);
  assert.equal(lord.guildId, 42);
  assert.equal(lord.leader, rec.leader);
  assert.equal(lord.guildName, rec.guildName);
  assert.deepEqual(lord.officers.map(o => [o.key, o.name]), rec.officers.map(o => [o.key, o.name]));
  assert.equal(lord.trailing, rec.trailing);
  assert.equal(sent[1].hex.slice(-rec.unreadTailHex.length), rec.unreadTailHex);
  // Same byte count as recorded once the placeholder names are swapped back: header + rows + tail.
  assert.equal(f.rest(), rec.unreadTailHex.length / 2);
});

test('with no holder Lord carries guild 0 and no rows; List is empty; Date is the coming Sunday', () => {
  const { ask, sent } = harness();
  ask(1580);
  const lord = readLord(reader(sent[1].hex));
  assert.deepEqual([lord.guildId, lord.leader, lord.guildName, lord.officers.length], [0, '', '', 0]);
  assert.deepEqual(ask(1582), [1602]);
  assert.equal(sent[0].hex, '00');
  assert.deepEqual(ask(1583), [1603]);
  const f = reader(sent[0].hex);
  // The recorded List row's date was that Sunday at 00:00 +07; the test clock is that same Sunday.
  assert.equal(f.f64(), recorded(1602).rows[0].at);
  assert.deepEqual([f.u8(), f.u8(), f.rest()], [0, 0, 0]);
});

test('TaxInfo sends S1616 then S1605 with the recorded rate and limits; only the lord sets or takes tax', () => {
  const { ask, sent, ws, siegeHead, siege } = harness({ guildId: 42, lordId: 100, guildName: 'g' });
  assert.deepEqual(ask(1585), [1616, 1605]); // recorded order
  const rec = recorded(1605), tax = readTax(reader(sent[1].hex));
  assert.deepEqual([tax.rate, tax.a, tax.b, tax.c], [rec.rate, rec.a, rec.b, rec.c]);
  assert.equal(sent[0].hex, '000003e8');
  const rate = n => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };
  assert.deepEqual(ask(1586, rate(500)), [112]);
  assert.deepEqual(ask(1587), [112]);
  ws.role.id = 100;
  assert.deepEqual(ask(1586, rate(1500)), []); // above the 10% cap
  assert.deepEqual(ask(1586, rate(500)), [1606, 1616]);
  assert.equal(siegeHead.taxRate(), 500);
  assert.equal(siege.tax().rate, 500);
  assert.deepEqual(ask(1587), [112]); // nothing collected locally
});

test('register, cannon, sword, enter and auto answer with the closed notice; sizes are enforced', () => {
  const { ask, sent } = harness();
  for (const [id, n] of [[1584, 0], [1588, 8], [1589, 12], [1590, 12], [1591, 4], [1592, 4], [1593, 1]]) {
    assert.deepEqual(ask(id, Buffer.alloc(n)), [112], `C${id}`);
    assert.match(Buffer.from(sent[0].hex, 'hex').toString(), /chưa mở/);
  }
  assert.throws(() => validate(1586, Buffer.alloc(2)));
  assert.throws(() => validate(1580, Buffer.alloc(1)));
});
