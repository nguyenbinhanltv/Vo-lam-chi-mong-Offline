// Forge panel Info (docs/FEATURE-BACKLOG.md E2b) against resolved-data/forge-info/capture.jsonl: every
// C700 the original answered for an unenhanced Lục Thiết Khuyên (bag slot 100), replayed byte for byte
// through the two modules that share C700 in gameplay.cjs (tuteng first, then equip-upgrade).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer, validate } = require('../src/network/codec.cjs');
const createTuteng = require('../src/gameplay/tuteng.cjs');
const createEquip = require('../src/gameplay/equip-upgrade.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/forge-info/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id);

function harness() {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, hex: w.bytes().toString('hex') }); };
  const deps = { send, save: () => {}, inventory: { snapshot() {}, body() {} } };
  const mods = [createTuteng(deps), createEquip(deps)];
  const ws = { ready: true, role: { id: 1, level: 19, copper: 1260, inventory: { pages: 1, slots: [{ slot: 100, id: 101131, count: 1, quality: 2 }] } } };
  const handle = (id, b) => mods.some(m => m.handle(ws, id, b));
  return { sent, handle };
}

test('each recorded C700 gets the recorded answer: six S720 and the level-60 notice for Khắc chiến văn', () => {
  const { sent, handle } = harness();
  const asks = rows.filter(r => r.dir === 'C');
  assert.equal(asks.length, 7);
  for (const ask of asks) {
    const body = Buffer.from(ask.hex, 'hex');
    validate(700, body);
    sent.length = 0;
    assert.equal(handle(700, body), true, `op ${body[0]}`);
    const theirs = rows.find(r => r.dir === 'S' && r.t > ask.t);
    assert.deepEqual(sent, [{ id: theirs.id, hex: theirs.hex }], `op ${body[0]}`);
  }
});

test('the starts of the view-only panels (restar, rows, values) answer with a notice', () => {
  const { sent, handle } = harness();
  for (const id of [702, 705, 706]) {
    const b = Buffer.from('0064000003ea00', 'hex');
    validate(id, b);
    sent.length = 0;
    assert.equal(handle(id, b), true);
    assert.deepEqual(sent.map(p => p.id), [112]);
  }
});
