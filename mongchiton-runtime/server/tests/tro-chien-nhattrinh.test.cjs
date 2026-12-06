// Trợ Chiến Nhật Trình (docs/FEATURE-BACKLOG.md C1d): C50651 NhatTrinhStart runs the chosen steps as one
// session (LOCAL rules, see tro-chien.cjs). Not recorded on the original (Premium; starting is not free).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const troChien = require('../src/gameplay/tro-chien.cjs');

const flagsBody = f => { const w = new Writer(); w.i32(f); return w.bytes(); };
const readStatus = b => { const n = b.readUInt16BE(7); return { running: b[0], mode: b[1], state: b[2], text: b.subarray(9, 9 + n).toString() }; };

function harness() {
  const sent = [], t = { now: new Date(2026, 11, 6, 9, 0).getTime() }, entered = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, body: w.bytes() }); };
  const dungeon = { enter: (ws, map) => { entered.push(map); return 'đã hết lượt hôm nay.'; }, progress: () => null };
  const auto = { handle: ws => { ws.auto = { on: true }; }, stop: ws => { ws.auto = null; } };
  const welfare = { thuLoc: () => ({ got: [], left: {} }) };
  const mod = troChien({ send, save: () => {}, auto, dungeon, welfare, spotTile: () => ({ x: 3, y: 4 }),
    warp: (ws, scene, x, y) => Object.assign(ws.role, { scene, x, y }), now: () => t.now });
  const ws = { ready: true, role: { id: 1, level: 22, scene: 1, x: 0, y: 0 } };
  return { mod, ws, sent, t, entered, statuses: () => sent.filter(s => s.id === 50614).map(s => readStatus(s.body)) };
}

test('Nhật Trình claims Thu Lộc, tries today\'s dungeons, skips Vận tiêu (and Nhiệm vụ with no quests), then trains until stopped', () => {
  const h = harness();
  h.mod.handle(h.ws, 50651, flagsBody(0x1f));
  assert.deepEqual(h.sent.map(s => s.id).slice(0, 1), [50648], 'Thu Lộc first');
  assert.deepEqual(h.statuses().at(-1), { running: 1, mode: 7, state: 1, text: 'Nhật Trình - Chuẩn bị khởi hành' });
  h.t.now += 1000; h.mod.tick(h.ws);
  assert.deepEqual(h.entered, [20032, 20038], 'Liên Trảm and Thiên Quan (level 22, Sunday)');
  const notes = h.sent.filter(s => s.id === 112).map(s => s.body.subarray(3).toString());
  assert.equal(notes.length, 3);
  assert.match(notes[2], /bỏ qua Vận tiêu/); // no quest module here: Nhiệm vụ vòng has nothing to take
  assert.ok(!h.statuses().some(s => s.running === 0), 'no stop between the steps');
  assert.ok(h.ws.troChien.spots, 'on to Train quái');
  h.t.now += 1000; h.mod.tick(h.ws); // warps to the spot
  h.ws.ready = true; h.mod.tick(h.ws);
  assert.ok(h.ws.auto);
  assert.match(h.statuses().at(-1).text, /^Nhật Trình - Treo máy ở bãi /);
  assert.equal(h.statuses().at(-1).mode, 7);
  h.mod.killed(h.ws, { exp: 10, copper: 2 });
  h.sent.length = 0;
  h.mod.handle(h.ws, 50615, Buffer.alloc(0));
  assert.equal(h.ws.troChien, null);
  const report = h.sent.find(s => s.id === 50644).body;
  assert.equal(report[2], 7);
  assert.ok(report.includes(Buffer.from('Nhật Trình')));
});

test('only Thu Lộc: the session ends at once with a report; bad bodies are ignored', () => {
  const h = harness();
  h.mod.handle(h.ws, 50651, Buffer.from([0, 0, 1]));
  h.mod.handle(h.ws, 50651, flagsBody(0));
  assert.equal(h.sent.length, 0);
  h.mod.handle(h.ws, 50651, flagsBody(1));
  assert.deepEqual(h.sent.map(s => s.id), [50648, 50614, 50644]);
  assert.match(h.statuses()[0].text, /đi xong Nhật Trình/);
  assert.equal(h.ws.troChien, null);
});
