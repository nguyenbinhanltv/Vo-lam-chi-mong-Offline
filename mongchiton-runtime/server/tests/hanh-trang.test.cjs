// Trợ Chiến "Hành Trang" (docs/FEATURE-BACKLOG.md C1d) against resolved-data/tro-chien/hanh-trang.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer, validate } = require('../src/network/codec.cjs');
const createHanhTrang = require('../src/gameplay/hanh-trang.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/tro-chien/hanh-trang.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id).map(r => ({ ...r, body: Buffer.from(r.hex, 'hex') }));
const after = (dir, id, t) => rows.find(r => r.dir === dir && r.id === id && r.t >= t);

// The recorded bag: 18 of 30 slots used, the two Lục equipments first.
function role() {
  const slots = [{ id: 101131, slot: 100, count: 1, quality: 2 }, { id: 103131, slot: 101, count: 1, quality: 2 }];
  for (let i = 0; i < 16; i++) slots.push({ id: 900001, slot: 102 + i, count: 1 });
  return { id: 1, copper: 0, inventory: { pages: 1, slots } };
}
function harness(r = role(), training = false) {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, body: w.bytes() }); };
  const ht = createHanhTrang({ send, save: () => {}, training: () => training });
  const ws = { ready: true, role: r };
  ht.state(r).flags = 0x00030201; // the recorded settings
  return { ht, sent, ws };
}

test('open and both Keep toggles give the recorded panels byte for byte', () => {
  const { ht, sent, ws } = harness();
  for (const ask of rows.filter(r => r.dir === 'C' && (r.id === 50693 || r.id === 50695))) {
    validate(ask.id, ask.body);
    sent.length = 0;
    assert.equal(ht.handle(ws, ask.id, ask.body), true);
    assert.equal(sent[0].id, 50694);
    assert.equal(sent[0].body.toString('hex'), after('S', 50694, ask.t).body.toString('hex'), `t=${ask.t}`);
  }
});

test('Save section 0x0b sets the flags; other sections pass on to Trợ Chiến', () => {
  const { ht, ws } = harness();
  for (const s of rows.filter(r => r.dir === 'C' && r.id === 50625)) {
    assert.equal(ht.handle(ws, 50625, s.body), s.body[0] === 0x0b, s.hex);
  }
  assert.equal(ht.state(ws.role).flags, 0x00030201);
  ht.handle(ws, 50625, Buffer.from('0b00040201', 'hex'));
  assert.deepEqual(createHanhTrang.parse(ht.state(ws.role).flags), { on: 1, quality: 2, threshold: 4 });
});

test('while training at the threshold the plain, unkept equipment is sold; kept and gemmed stay', () => {
  const r = role();
  for (let i = 0; i < 10; i++) r.inventory.slots.push({ id: 900001, slot: 118 + i, count: 1 }); // 2 free
  r.inventory.slots.push({ id: 103131, slot: 128, count: 1, quality: 2, gems: [{ id: 5, type: 1, val: 1 }] });
  const { ht, sent, ws } = harness(r, true);
  ht.handle(ws, 50695, Buffer.from('0100018b0b', 'hex')); // keep Thiết Khuyên
  ht.tick(ws);
  const left = r.inventory.slots.filter(it => it.id !== 900001).map(it => `${it.id}@${it.slot}`);
  assert.deepEqual(left, ['101131@100', '103131@128']);
  assert.match(sent.at(-1).body.toString(), /đã bán 1 trang bị/);
  sent.length = 0;
  ht.tick(ws);
  assert.equal(sent.length, 0, 'nothing left to sell');
});

test('nothing is sold when off, above the threshold or not training', () => {
  for (const [flags, training] of [[0x00030200, true], [0x00030201, false], [0x00010201, true]]) {
    const { ht, ws } = harness(role(), training);
    ht.state(ws.role).flags = flags;
    ht.tick(ws);
    assert.equal(ws.role.inventory.slots.length, 18);
  }
});
