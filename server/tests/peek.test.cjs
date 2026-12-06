// Item links in chat (docs/FEATURE-BACKLOG.md E9) against resolved-data/peek/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer, validate } = require('../src/network/codec.cjs');
const createPeek = require('../src/gameplay/peek.cjs');
const { writeInstanceTail } = require('../src/gameplay/inventory.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/peek/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id);
const ask = Buffer.from(rows.find(r => r.dir === 'C').hex, 'hex');
const theirs = rows.find(r => r.dir === 'S').hex;

// The client's S1662 reader (chunk-LTSCT4IL), with the bag record reader I cut to the fields used here.
function readPeek(hex) {
  const b = Buffer.from(hex, 'hex'); let o = 0;
  const u8 = () => b[o++], i16 = () => { const v = b.readInt16BE(o); o += 2; return v; };
  const i32 = () => { const v = b.readInt32BE(o); o += 4; return v; };
  const out = { role: b.readUInt32BE(0), slot: (o = 4, i16()), id: i32(), found: u8() === 1 };
  if (!out.found) return { ...out, rest: b.length - o };
  const n = b.readUInt16BE(o); out.owner = b.toString('utf8', o + 2, o + 2 + n); o += 2 + n;
  out.inst = { slot: i16(), id: i32(), count: i32(), quality: u8(), flags: u8(), dur: i32(), innate: u8() };
  for (let k = u8(); k > 0; k--) u8();
  for (let k = u8(); k > 0; k--) { u8(); i32(); }
  out.inst.durMax = i32();
  for (let k = u8(); k > 0; k--) { i32(); u8(); i32(); }
  o += 3; // cv type, cv value, ascend (no flag-gated parts for these records)
  out.copied = u8() === 1;
  out.rest = b.length - o;
  return out;
}

const writeItem = (w, it) => { w.i16(it.slot).i32(it.id).i32(it.count || 1).u8(1).u8(0); writeInstanceTail(w, it); };
function harness(list) {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push([id, w.bytes().toString('hex')]); };
  return { peek: createPeek({ send, roles: () => list, writeItem }), sent, ws: { role: { id: 2 } } };
}

test('the recorded answer parses with the client reader: found, a copy taken when the line was sent', () => {
  const r = readPeek(theirs);
  assert.deepEqual([r.role, r.slot, r.id, r.found, r.inst.slot, r.inst.id, r.inst.count, r.copied, r.rest],
    [1, 135, 53114, true, 135, 53114, 1, true, 0]);
});

test('Peek answers with the owner\'s current item, as recorded but live (copied 0)', () => {
  const owner = { id: 1, name: 'xxxxxxxxxxxx', inventory: { slots: [{ slot: 135, id: 53114, count: 1 }] } };
  const { peek, sent, ws } = harness([owner]);
  validate(1661, ask);
  assert.equal(peek.handle(ws, 1661, ask), true);
  assert.equal(sent[0][0], 1662);
  assert.equal(sent[0][1], theirs.slice(0, -2) + '00'); // byte for byte, but for the copied flag
  const mine = readPeek(sent[0][1]);
  assert.equal(mine.copied, false);
});

test('a moved, gone or unknown item answers found 0; bad sizes are refused', () => {
  const owner = { id: 1, name: 'A', inventory: { slots: [{ slot: 136, id: 53114, count: 1 }] } };
  const { peek, sent, ws } = harness([owner]);
  peek.handle(ws, 1661, ask);
  assert.deepEqual(readPeek(sent[0][1]), { role: 1, slot: 135, id: 53114, found: false, rest: 0 });
  owner.inventory.slots[0].slot = 135; owner.inventory.slots[0].id = 9;
  peek.handle(ws, 1661, ask);
  assert.equal(readPeek(sent[1][1]).found, false);
  const { peek: p2, sent: s2 } = harness([]);
  p2.handle(ws, 1661, ask);
  assert.equal(readPeek(s2[0][1]).found, false);
  assert.equal(peek.handle(ws, 1662, ask), false);
  assert.throws(() => validate(1661, Buffer.alloc(9)));
});
