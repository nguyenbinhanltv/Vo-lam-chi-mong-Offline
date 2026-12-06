// Gem inlay panel ("Khảm đá", docs/FEATURE-BACKLOG.md E2c) against resolved-data/gem-inlay/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer, validate } = require('../src/network/codec.cjs');
const createEquip = require('../src/gameplay/equip-upgrade.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/gem-inlay/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id);

function harness(slots) {
  const sent = [];
  const ws = { ready: true, role: { level: 20, copper: 1260, inventory: { pages: 1, slots } } };
  const m = createEquip({
    send: (w2, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, hex: w.bytes().toString('hex') }); },
    save: () => {}, inventory: { snapshot: () => {}, body: () => {}, grant: () => true },
    self: () => {}, sheet: () => {}, resources: () => {},
  });
  return { m, ws, sent, r: ws.role };
}

test('the recorded "Khảm đá" Info replays byte for byte', () => {
  const ask = rows.find(r => r.dir === 'C' && r.id === 700), reply = rows.find(r => r.dir === 'S' && r.id === 720);
  const body = Buffer.from(ask.hex, 'hex');
  validate(700, body);
  const { m, ws, sent } = harness([{ slot: 100, id: body.readInt32BE(3), count: 1 }]);
  assert.equal(m.handle(ws, 700, body), true);
  assert.deepEqual(sent, [{ id: 720, hex: reply.hex }]);
});

test("C710 and C717 take the client's layouts; a wrong equip id or gem slot is refused", () => {
  const inlay = (slot, equipId, gemSlot, gemId) => new Writer().i16(slot).i32(equipId).i16(gemSlot).i32(gemId).bytes();
  validate(710, inlay(100, 101131, 101, 6101));
  validate(717, new Writer().i32(101131).i16(100).i32(9109).bytes());
  const { m, ws, r } = harness([{ slot: 100, id: 101131, count: 1 }, { slot: 101, id: 6101, count: 2 }]);
  m.handle(ws, 710, inlay(100, 999, 101, 6101));
  m.handle(ws, 710, inlay(100, 101131, 102, 6101));
  assert.equal(r.inventory.slots[0].gems, undefined);
  m.handle(ws, 710, inlay(100, 101131, 101, 6101));
  assert.equal(r.inventory.slots[0].gems.length, 1);
  assert.equal(r.inventory.slots.find(it => it.slot === 101).count, 1);
  m.handle(ws, 711, new Writer().i16(100).i32(999).u8(0).bytes());
  assert.equal(r.inventory.slots[0].gems.length, 1, 'remove checks the equip id');
});
