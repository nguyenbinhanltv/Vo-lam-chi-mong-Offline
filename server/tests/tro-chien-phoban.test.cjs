// Trợ Chiến Phó bản (docs/FEATURE-BACKLOG.md C1d): C50613 PhoBanStart runs the chosen dungeons through
// instances.cjs (stubbed here). Not recorded on the original (Premium, and starting is not a free action).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const troChien = require('../src/gameplay/tro-chien.cjs');

// The client's writer (main.js alo): u8 mua hoa, u8 auto-accept team, u8 n x i32 id, u8 mức.
const startBody = ids => { const w = new Writer(); w.u8(0).u8(1).u8(ids.length); for (const id of ids) w.i32(id); w.u8(0); return w.bytes(); };
const readStatus = b => { let o = 3 + 4; const n = b.readUInt16BE(o); return { running: b[0], mode: b[1], state: b[2], text: b.subarray(o + 2, o + 2 + n).toString() }; };

function harness() {
  const sent = [], t = { now: 0 }, entered = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, body: w.bytes() }); };
  // A fake dungeon: two floors; floor 1 clears, the gate is taken, floor 2 clears, the copy closes.
  let run = null;
  const dungeon = {
    enter: (ws, map) => {
      if (map === 20060) return 'cần đạt cấp 30.';
      entered.push(map); run = { map, floor: 1, cleared: false, done: false }; ws.place = { run: 1 }; ws.ready = false; return null;
    },
    progress: ws => {
      if (!run) return null;
      if (!ws.ready) return { wait: true };
      return { name: 'X', done: run.done, cleared: run.cleared, last: run.floor === 2, advance: () => { run.floor = 2; run.cleared = false; ws.ready = false; } };
    },
  };
  const auto = { handle: ws => { ws.auto = { on: true }; }, stop: ws => { ws.auto = null; } };
  const mod = troChien({ send, save: () => {}, auto, warp: () => {}, spotTile: () => null, dungeon, now: () => t.now });
  const ws = { ready: true, role: { id: 1, level: 25 } };
  const close = () => { run = null; ws.place = null; };
  return { mod, ws, sent, t, entered, getRun: () => run, close };
}

test('PhoBanStart enters the chosen dungeons in order, takes the gates, skips the ones it cannot enter, and reports', () => {
  const { mod, ws, sent, t, entered, getRun, close } = harness();
  mod.handle(ws, 50613, startBody([3, 2, 99])); // Doanh Trại (level too low), Thiên Quan, an unknown id
  assert.deepEqual(readStatus(sent.at(-1).body), { running: 1, mode: 1, state: 1, text: 'Chuẩn bị khởi hành' });
  t.now = 1000; mod.tick(ws);
  assert.match(sent.find(s => s.id === 112).body.toString(), /bỏ qua Doanh Trại: cần đạt cấp 30/);
  assert.deepEqual(entered, [20038]);
  assert.equal(readStatus(sent.at(-1).body).text, 'Đang vượt phó bản Thiên Quan (2/2)');
  mod.tick(ws); assert.equal(ws.auto, undefined, 'waits for the floor to load');
  ws.ready = true; mod.tick(ws);
  assert.ok(ws.auto);
  mod.killed(ws, { exp: 50, copper: 5 });
  getRun().cleared = true; t.now = 2000; mod.tick(ws);
  assert.equal(getRun().floor, 2, 'took the gate');
  ws.ready = true; mod.tick(ws);
  getRun().cleared = true; getRun().done = true; t.now = 3000; mod.tick(ws);
  close(); t.now = 4000; mod.tick(ws); // the copy closed and sent the role home
  sent.length = 0; t.now = 5000; mod.tick(ws);
  assert.equal(ws.troChien, null);
  assert.equal(ws.auto, null, 'the auto is turned off');
  assert.deepEqual(sent.map(s => s.id), [50614, 50644]);
  assert.match(readStatus(sent[0].body).text, /đã vượt xong/);
  const r = sent[1].body;
  assert.equal(r[2], 1, 'report mode Phó bản');
  assert.ok(r.includes(Buffer.from('Phó bản')));
});

test('PhoBanStart ignores malformed bodies, unknown ids and a start from inside a dungeon copy', () => {
  const { mod, ws, sent } = harness();
  mod.handle(ws, 50613, Buffer.from([0, 1, 2, 0, 0, 0, 2]));
  ws.place = { run: 9 };
  mod.handle(ws, 50613, startBody([2]));
  assert.equal(sent.length, 0);
  ws.place = null;
  mod.handle(ws, 50613, startBody([99]));
  assert.equal(sent.length, 0);
});
