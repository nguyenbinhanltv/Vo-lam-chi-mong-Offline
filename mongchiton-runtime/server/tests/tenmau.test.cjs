// Thẻ Sắc Danh (docs/FEATURE-BACKLOG.md E9u) against resolved-data/tenmau/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer, validate } = require('../src/network/codec.cjs');
const createTenMau = require('../src/gameplay/tenmau.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/tenmau/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id);

// The client's reader (main.js bG).
function read(hex) {
  const b = Buffer.from(hex, 'hex');
  assert.equal(b.length, 14);
  return { open: b[0] === 1, color: b[1], left: b.readUInt32BE(2), icon: b.readInt32BE(6), cards: b.readUInt32BE(10) };
}

const DAY = 86400000;
function harness(slots = []) {
  const sent = [];
  let t = Date.UTC(2026, 11, 6);
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push([id, w.bytes().toString('hex')]); };
  const take = (r, picks) => {
    const found = picks.map(p => r.inventory.slots.find(it => it.slot === p.slot && it.id === p.id && it.count >= p.count));
    if (found.some(it => !it)) return null;
    found.forEach((it, i) => { it.count -= picks[i].count; });
    r.inventory.slots = r.inventory.slots.filter(it => it.count > 0);
    return picks;
  };
  const ws = { role: { id: 1, inventory: { slots } } };
  return { tm: createTenMau({ send, take, now: () => t }), sent, ws, later: ms => { t += ms; } };
}

test('login replays the recorded state for a role with no card', () => {
  const { tm, sent, ws } = harness();
  tm.login(ws);
  assert.deepEqual(sent, [[2770, rows[0].hex]]);
  assert.ok(rows.every(r => r.hex === rows[0].hex));
});

test('using the card opens the panel; Set spends a card for 7 days, recolours free, then expires', () => {
  const { tm, sent, ws, later } = harness([{ slot: 100, id: 991402, count: 2 }, { slot: 3, id: 991402, count: 1 }]);
  assert.equal(tm.use(ws, { id: 991402 }), true);
  assert.deepEqual(read(sent.at(-1)[1]), { open: true, color: 0, left: 0, icon: 5591, cards: 2 });
  assert.equal(tm.use(ws, { id: 1 }), false);
  tm.handle(ws, 2771, Buffer.from([2, 0])); // nothing active yet
  assert.equal(sent.at(-1)[0], 112);
  validate(2771, Buffer.from([5, 1]));
  tm.handle(ws, 2771, Buffer.from([5, 1]));
  assert.deepEqual(read(sent.at(-1)[1]), { open: false, color: 5, left: 7 * 86400, icon: 5591, cards: 1 });
  later(DAY);
  tm.handle(ws, 2771, Buffer.from([8, 0]));
  assert.deepEqual(read(sent.at(-1)[1]), { open: false, color: 8, left: 6 * 86400, icon: 5591, cards: 1 });
  tm.handle(ws, 2771, Buffer.from([3, 1])); // a second card stacks on the end
  assert.deepEqual(read(sent.at(-1)[1]), { open: false, color: 3, left: 13 * 86400, icon: 5591, cards: 0 });
  assert.deepEqual(ws.role.inventory.slots, [{ slot: 3, id: 991402, count: 1 }]); // the worn-slot stack is not a bag card
  tm.handle(ws, 2771, Buffer.from([3, 1]));
  assert.equal(sent.at(-1)[0], 112);
  later(14 * DAY);
  tm.login(ws);
  assert.deepEqual(read(sent.at(-1)[1]), { open: false, color: 0, left: 0, icon: 5591, cards: 0 });
  sent.length = 0;
  tm.handle(ws, 2771, Buffer.from([9, 1])); // no such colour
  assert.equal(sent.length, 0);
  assert.equal(tm.handle(ws, 2770, Buffer.alloc(0)), false);
  assert.throws(() => validate(2771, Buffer.alloc(1)));
});
