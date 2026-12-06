// Thu thập đồ cổ (docs/FEATURE-BACKLOG.md E9p), built from the decoded client (no recording yet).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer, validate } = require('../src/network/codec.cjs');
const createShouji = require('../src/gameplay/shouji.cjs');

const sets = createShouji.loadSets();

// The client's S1101 reader (chunk-LCWLR67Y q).
function readSets(hex) {
  const b = Buffer.from(hex, 'hex'); let o = 0;
  const out = new Map();
  for (let n = b[o++]; n > 0; n--) {
    const id = b.readInt32BE(o), state = b[o + 4]; o += 5;
    const got = new Map();
    for (let m = b[o++]; m > 0; m--) { got.set(b.readInt32BE(o), b.readInt32BE(o + 4)); o += 8; }
    out.set(id, { state, got });
  }
  assert.equal(o, b.length);
  return out;
}

function harness(role = {}) {
  const sent = [], changes = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push([id, w.bytes().toString('hex')]); };
  // A stand-in for inventory.take: exact {slot,id,count} picks, all or nothing.
  const take = (r, picks) => {
    const found = picks.map(p => r.inventory.slots.find(it => it.slot === p.slot && it.id === p.id && it.count >= p.count));
    if (found.some(it => !it)) return null;
    found.forEach((it, i) => { it.count -= picks[i].count; });
    r.inventory.slots = r.inventory.slots.filter(it => it.count > 0);
    return picks;
  };
  let i = 0;
  const random = () => [0.1, 0.3, 0.6, 0.9][i++ % 4];
  const ws = { role: { id: 1, points: [0, 0, 0, 0], inventory: { slots: [] }, ...role } };
  return { sj: createShouji({ send, take, random, changed: (w, stats) => changes.push(!!stats) }), sent, changes, ws };
}
const op = (o, id) => { const b = Buffer.alloc(id === undefined ? 1 : 5); b[0] = o; if (id !== undefined) b.writeInt32BE(id, 1); return b; };

test('the client data has 40 sets of 5 goods; the first gives 10 points', () => {
  assert.equal(sets.length, 40);
  assert.ok(sets.every(s => s.goods.length === 5 && s.grade > 0));
  assert.deepEqual(sets[0].goods.map(g => g.id), [20041, 20042, 20043, 20044, 20045]);
  assert.equal(createShouji.rewardPoints(sets[0]), 10);
});

test('Open lists nothing for a new role; Submit hands in what the bag holds, then the set completes', () => {
  const { sj, sent, changes, ws } = harness();
  assert.equal(sj.handle(ws, 1100, op(1)), true);
  assert.deepEqual(sent.at(-1), [1101, '00']);
  sj.handle(ws, 1100, op(2, 1));
  assert.equal(sent.at(-1)[0], 112); // nothing to hand in
  assert.deepEqual(ws.role.shouji, {});
  ws.role.inventory.slots = [{ slot: 100, id: 20041, count: 12 }, { slot: 101, id: 20041, count: 30 }, { slot: 102, id: 20045, count: 1 }, { slot: 3, id: 20042, count: 50 }];
  sj.handle(ws, 1100, op(2, 1));
  let s = readSets(sent.at(-1)[1]).get(1);
  assert.equal(s.state, 1);
  assert.deepEqual([...s.got], [[20041, 20], [20042, 0], [20043, 0], [20044, 0], [20045, 1]]);
  assert.deepEqual(ws.role.inventory.slots, [{ slot: 101, id: 20041, count: 22 }, { slot: 3, id: 20042, count: 50 }]); // worn slot 3 untouched
  sj.handle(ws, 1100, op(3, 1));
  assert.equal(sent.at(-1)[0], 112); // not complete
  ws.role.inventory.slots.push({ slot: 110, id: 20042, count: 15 }, { slot: 111, id: 20043, count: 10 }, { slot: 112, id: 20044, count: 5 }, { slot: 113, id: 20045, count: 4 });
  sj.handle(ws, 1100, op(2, 1));
  s = readSets(sent.at(-1)[1]).get(1);
  assert.equal(s.state, 3);
  assert.deepEqual(ws.role.inventory.slots.find(it => it.slot === 113), { slot: 113, id: 20045, count: 3 });
  assert.deepEqual(changes, [false, false]);
});

test('Reward splits the points, answers S1102, and the set stays rewarded', () => {
  const { sj, sent, changes, ws } = harness({ shouji: { 1: { state: 3, got: { 20041: 20 } } }, points: [1, 0, 0, 0] });
  sj.handle(ws, 1100, op(3, 1));
  const b = Buffer.from(sent.at(-1)[1], 'hex');
  assert.equal(sent.at(-1)[0], 1102);
  assert.equal(b.readInt32BE(0), 1);
  const parts = [0, 1, 2, 3].map(i => b.readInt16BE(4 + i * 2));
  assert.equal(parts.reduce((a, n) => a + n, 0), 10);
  assert.deepEqual(ws.role.points, [1 + parts[0], parts[1], parts[2], parts[3]]);
  assert.deepEqual(changes, [true]);
  assert.equal(ws.role.shoujiPoints, 10);
  sj.handle(ws, 1100, op(1));
  assert.equal(readSets(sent.at(-1)[1]).get(1).state, 2);
  sj.handle(ws, 1100, op(3, 1));
  assert.equal(sent.at(-1)[0], 112);
  sj.handle(ws, 1100, op(2, 1)); // a rewarded set takes nothing more
  assert.equal(readSets(sent.at(-1)[1]).get(1).state, 2);
});

test('unknown sets, bad lengths and other ids are ignored', () => {
  const { sj, sent, ws } = harness();
  sj.handle(ws, 1100, op(2, 999));
  sj.handle(ws, 1100, Buffer.from([2, 0]));
  sj.handle(ws, 1100, Buffer.alloc(0));
  assert.equal(sent.length, 0);
  assert.equal(sj.handle(ws, 1101, op(1)), false);
  validate(1100, op(1));
  validate(1100, op(2, 1));
});
