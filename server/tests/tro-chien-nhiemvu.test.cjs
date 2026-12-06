// Trợ Chiến Nhiệm vụ vòng (docs/FEATURE-BACKLOG.md C1d): C50687 NhiemVuStart takes and hands in the loop
// quests at Trưởng Lão through the real tasks.cjs (LOCAL rules, see tro-chien.cjs). Not recorded (Premium).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const troChien = require('../src/gameplay/tro-chien.cjs');
const createTasks = require('../src/gameplay/tasks.cjs');

const flagsBody = f => { const w = new Writer(); w.i32(f); return w.bytes(); };
const readStatus = b => { const n = b.readUInt16BE(7); return { running: b[0], mode: b[1], state: b[2], text: b.subarray(9, 9 + n).toString() }; };

function harness(level = 25) {
  const sent = [], t = { now: new Date(2026, 11, 6, 9, 0).getTime() }, warps = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, body: w.bytes() }); };
  const scenes = new Map([[20002, { npcs: [{ id: 1724, x: 92, y: 68 }] }]]);
  const tasks = createTasks({ send, save: () => {}, scenes, reward: () => {}, onChange: () => {},
    inventory: { grant: () => true, snapshot: () => {} }, now: () => t.now, random: () => 0.5 });
  const mod = troChien({ send, save: () => {}, auto: { handle: () => {}, stop: () => {} }, spotTile: () => null,
    warp: (ws, scene, x, y) => { warps.push([scene, x, y]); Object.assign(ws.role, { scene, x, y }); },
    quest: { progress: (ws, id) => tasks.progress(ws, id), handle: (ws, id, b) => tasks.handle(ws, id, b) }, now: () => t.now });
  const ws = { ready: true, role: { id: 1, level, scene: 20001, x: 5, y: 5, party: 1 } };
  return { mod, tasks, ws, sent, t, warps, statuses: () => sent.filter(s => s.id === 50614).map(s => readStatus(s.body)) };
}

test('Nhiệm vụ goes to Trưởng Lão, runs Nhiệm Vụ Ngày to 20/20, then Nhiệm Vụ Tuần, and reports', () => {
  const h = harness();
  h.mod.handle(h.ws, 50687, flagsBody(3));
  assert.deepEqual(h.statuses().at(-1), { running: 1, mode: 8, state: 1, text: 'Chuẩn bị khởi hành' });
  h.t.now += 1000; h.mod.tick(h.ws);
  assert.deepEqual(h.warps, [[20002, 92, 68]]);
  assert.equal(h.statuses().at(-1).text, 'Đang tới chỗ Trưởng Lão');
  for (let i = 0; i < 60 && h.ws.troChien; i++) { h.t.now += 3000; h.mod.tick(h.ws); }
  assert.equal(h.ws.troChien, null);
  assert.equal(h.tasks.progress(h.ws, 3002).done, 20);
  assert.equal(h.tasks.progress(h.ws, 3001).done, 1);
  assert.ok(h.statuses().some(s => s.text === 'Đang làm Nhiệm Vụ Ngày (20/20)'));
  assert.match(h.statuses().at(-1).text, /làm xong nhiệm vụ vòng/);
  const report = h.sent.filter(s => s.id === 50644).at(-1).body;
  assert.equal(report[2], 8);
  assert.ok(report.includes(Buffer.from('Nhiệm vụ vòng')));
  assert.equal(h.warps.length, 1, 'stays at the NPC');
});

test('a role below the level, a bad body or nothing left to take starts nothing', () => {
  const h = harness(10);
  h.mod.handle(h.ws, 50687, flagsBody(3));
  h.mod.handle(h.ws, 50687, Buffer.from([0, 3]));
  assert.equal(h.ws.troChien, undefined);
  assert.equal(h.sent.length, 0);
});
