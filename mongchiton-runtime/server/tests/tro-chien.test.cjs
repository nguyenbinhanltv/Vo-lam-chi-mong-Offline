// Trợ Chiến (docs/FEATURE-BACKLOG.md C1): replies laid out byte for byte like the original's
// (resolved-data/tro-chien/capture.jsonl), and the train flow Ready -> Going -> Training -> stop.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer } = require('../src/network/codec.cjs');
const troChien = require('../src/gameplay/tro-chien.cjs');

const recorded = fs.readFileSync(path.join(__dirname, '../../resolved-data/tro-chien/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id)
  .map(r => ({ ...r, body: Buffer.from(r.hex, 'hex') }));
const first = id => recorded.find(r => r.id === id).body;

function harness({ level = 13, t = { now: 0 } } = {}) {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, body: w.bytes() }); };
  const autoCalls = [];
  const auto = {
    handle: (ws, id, b) => { autoCalls.push(b[0]); ws.auto = { on: true }; send(ws, 1131, w => w.u8(1)); },
    stop: ws => { ws.auto = null; send(ws, 1131, w => w.u8(0)); },
  };
  const warps = [];
  const mod = troChien({ send, save: () => {}, auto, now: () => t.now,
    warp: (ws, scene, x, y) => { warps.push([scene, x, y]); Object.assign(ws.role, { scene, x, y }); ws.ready = false; },
    spotTile: spot => (spot.monster === 1010 ? { x: 142, y: 17 } : null) });
  const ws = { ready: true, role: { id: 1, level, scene: 20002, x: 14, y: 80 } };
  return { mod, ws, sent, warps, autoCalls, t };
}

test('the recording has the packets this test compares against', () => {
  for (const id of [50614, 50618, 50626, 50664]) assert.ok(recorded.some(r => r.id === id), `S${id}`);
});

test('Setting and Goi match the original byte for byte (but for the seconds used today)', () => {
  const { mod, ws, sent } = harness();
  mod.handle(ws, 50627, Buffer.alloc(0));
  // The live build's Setting has a byte more after the buff count; build 7c1bebf98598 reads the Hộ Pháp level
  // byte just before the title instead. Same values otherwise.
  const live = first(50626), title = live.indexOf(Buffer.from([0, 20, 0x48]));
  const mirrored = Buffer.concat([live.subarray(0, 5), live.subarray(6, title), Buffer.from([0]), live.subarray(title)]);
  assert.equal(sent[0].body.toString('hex'), mirrored.toString('hex'));
  const goi = Buffer.from(first(50664)); goi.writeInt32BE(0, 10); // usedToday
  mod.handle(ws, 50663, Buffer.alloc(0));
  assert.equal(sent[1].body.toString('hex'), goi.toString('hex'));
});

// S50618 -> { picks, hash, lists (the raw map and spot rows), status }.
function readTrain(b) {
  let o = 8;
  const picks = b[o++]; o += picks * 12;
  const hash = b.readInt32BE(o); o += 4;
  const has = b[o++], from = o;
  const str = () => { o += 2 + b.readUInt16BE(o); };
  if (has) {
    for (let n = b.readUInt16BE((o += 2) - 2); n--;) { o += 4; str(); o += 2; }
    for (let n = b.readUInt16BE((o += 2) - 2); n--;) { o += 8; str(); o += 5; }
  }
  const lists = b.subarray(from, o);
  o += 1; // no bookmarks in either
  return { picks, hash, has, lists, status: b.subarray(o) };
}

test('Train carries the original spot lists, and none when the client already has them', () => {
  const { mod, ws, sent } = harness();
  mod.handle(ws, 50617, Buffer.alloc(4));
  const mine = readTrain(sent[0].body);
  const theirs = readTrain(recorded.filter(r => r.id === 50618).sort((a, b) => b.body.length - a.body.length)[0].body);
  assert.equal(sent[0].body.subarray(0, 8).toString('hex'), first(50618).subarray(0, 8).toString('hex'));
  assert.equal(mine.has, 1);
  // 12 maps and 48 spots with the same names, levels, counts and, at level 13, the same suggested flags.
  assert.equal(mine.lists.toString('hex'), theirs.lists.toString('hex'));
  assert.equal(mine.status.toString('hex'), '00000000000000000000000000');
  sent.length = 0;
  const hash = Buffer.alloc(4); hash.writeInt32BE(mod.listHash(13));
  mod.handle(ws, 50617, hash);
  assert.equal(readTrain(sent[0].body).has, 0);
});

test('TrainStart warps to the spot, starts the server auto, and Stop ends it', () => {
  const { mod, ws, sent, warps, autoCalls, t } = harness();
  const start = first(50619);
  mod.handle(ws, 50619, start);
  const status = sent.find(p => p.id === 50614).body;
  assert.equal(status.toString('hex'), recorded.find(r => r.id === 50614).body.toString('hex'), 'Chuẩn bị khởi hành');
  assert.equal(sent.filter(p => p.id === 50618).length, 1);
  sent.length = 0;
  t.now = 1000; mod.tick(ws);
  assert.deepEqual(warps, [[20001, 142, 17]]);
  const going = recorded.find(r => r.id === 50614 && r.body[2] === 13).body;
  assert.equal(sent[0].body.toString('hex'), going.toString('hex'));
  mod.tick(ws); assert.equal(autoCalls.length, 0, 'waits for the scene to load');
  ws.ready = true; t.now = 2000; mod.tick(ws);
  assert.deepEqual(autoCalls, [1]);
  const training = recorded.find(r => r.id === 50614 && r.body[2] === 14).body;
  assert.deepEqual(sent.map(p => p.id), [50614, 1131, 50614]);
  assert.equal(sent[2].body.toString('hex'), training.toString('hex'));
  sent.length = 0;
  t.now = 62000; mod.tick(ws);
  assert.equal(Math.round(mod.state(ws.role).used), 60);
  mod.handle(ws, 50615, Buffer.alloc(0));
  const stopped = recorded.filter(r => r.id === 50614 && r.body[0] === 0)[0].body;
  assert.deepEqual(sent.map(p => p.id), [1131, 50614, 50644]); // the local Chiến Báo follows the recorded pair
  assert.equal(sent[1].body.toString('hex'), stopped.toString('hex'));
  assert.equal(ws.troChien, null);
});

test('turning the auto off ends training with the original notice, and the free hours run out', () => {
  const { mod, ws, sent, t } = harness();
  mod.handle(ws, 50619, first(50619));
  t.now = 1000; mod.tick(ws); ws.ready = true; mod.tick(ws);
  ws.auto = null; sent.length = 0; mod.tick(ws);
  const off = recorded.find(r => r.id === 50614 && r.body.includes(Buffer.from('tắt treo máy'))).body;
  assert.equal(sent[0].body.toString('hex'), off.toString('hex'));
  mod.state(ws.role).used = troChien.FREE_SECONDS - 1;
  mod.handle(ws, 50619, first(50619));
  t.now = 3000; mod.tick(ws); mod.tick(ws);
  sent.length = 0; t.now = 5000; mod.tick(ws);
  assert.equal(ws.troChien, null);
  assert.match(sent.at(-1).body.toString('utf8'), /hết thời gian/);
});

test('parseStart rejects bodies that are not n picks of 12 bytes', () => {
  assert.equal(troChien.parseStart(Buffer.from([1, 0])), null);
  assert.equal(troChien.parseStart(Buffer.alloc(1 + 6 * 12, 6).fill(6, 0, 1)), null);
  assert.equal(troChien.parseStart(first(50619)).length, 5);
});

// Chiến Báo: S50644 read with the client's reader (chunk-5CCUKVRP Se).
function readReport(b) {
  let o = 0;
  const u8 = () => b[o++], i16 = () => { o += 2; return b.readInt16BE(o - 2); }, i32 = () => { o += 4; return b.readInt32BE(o - 4); };
  const f64 = () => { o += 8; return b.readDoubleBE(o - 8); }, str = () => { const n = b.readUInt16BE(o); o += 2 + n; return b.subarray(o - n, o).toString(); };
  if (u8() !== 1) { assert.equal(o, b.length); return null; }
  const p = { isNew: u8(), mode: u8(), modeName: str(), start: str(), seconds: i32(), exp: f64(), copper: i32(), sold: i32(), kills: i32(),
    elite: i32(), boss: i32(), pk: i32(), deaths: i32(), runs: i16(), reason: str(), items: u8() };
  Object.assign(p, { assists: i32(), streak: i16(), soldItems: i32(), repairs: i32(), repairCost: i32(), repairPoor: i32() });
  assert.equal(o, b.length);
  return p;
}

test('Chiến Báo: the original refuses the free role; locally a session ends with a report and ReportGet resends it', () => {
  const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/tro-chien/report.jsonl'), 'utf8')
    .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id);
  assert.deepEqual(rows.map(r => r.dir + r.id), ['C50643', 'S112']);
  assert.match(Buffer.from(rows[1].hex, 'hex').toString(), /cần gói VIP/);
  const { mod, ws, sent, t } = harness();
  mod.handle(ws, 50643, Buffer.alloc(0));
  assert.equal(readReport(sent.at(-1).body), null); // nothing trained yet
  mod.handle(ws, 50619, first(50619));
  mod.killed(ws, { exp: 99 }); // not training yet: not counted
  t.now = 1000; mod.tick(ws); ws.ready = true; t.now = 2000; mod.tick(ws);
  mod.killed(ws, { exp: 120, copper: 30 });
  mod.killed(ws, { exp: 80.5, copper: 20, elite: true });
  mod.killed(ws, { exp: 1000, copper: 0, boss: true });
  t.now = 2000 + 95000; sent.length = 0;
  mod.handle(ws, 50615, Buffer.alloc(0));
  assert.deepEqual(sent.map(p => p.id), [1131, 50614, 50644]);
  const p = readReport(sent[2].body);
  assert.deepEqual([p.isNew, p.mode, p.modeName, p.seconds, p.exp, p.copper, p.kills, p.elite, p.boss, p.deaths, p.runs, p.reason, p.items],
    [1, 2, 'Train quái', 95, 1200.5, 50, 3, 1, 1, 0, 5, 'theo yêu cầu của hiệp sĩ.', 0]);
  assert.match(p.start, /^\d\d:\d\d \d\d\/\d\d\/\d{4}$/);
  sent.length = 0;
  mod.handle(ws, 50643, Buffer.alloc(0));
  assert.deepEqual({ ...readReport(sent[0].body), isNew: 1 }, p);
  // A death turns the auto off: the report says so.
  mod.handle(ws, 50619, first(50619));
  t.now += 1000; mod.tick(ws); ws.ready = true; mod.tick(ws);
  ws.role.combat = { hp: 0 }; ws.auto = null; sent.length = 0; mod.tick(ws);
  assert.deepEqual(sent.map(p => p.id), [50614, 50644]);
  const d = readReport(sent[1].body);
  assert.deepEqual([d.kills, d.deaths, d.reason], [0, 1, 'hiệp sĩ đã trọng thương.']);
  // A session stopped before it reached its spot leaves the last report alone.
  ws.role.combat.hp = 10;
  mod.handle(ws, 50619, first(50619)); sent.length = 0;
  mod.handle(ws, 50615, Buffer.alloc(0));
  assert.ok(!sent.some(p => p.id === 50644));
});

test('Bảo Vật: rare pickups show the S50646 panel unless unticked (section 0x0d), and loot lands in the Chiến Báo', () => {
  const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/tro-chien/bao-vat.jsonl'), 'utf8')
    .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id);
  assert.deepEqual(rows.map(r => r.hex), ['0d00000000', '0d00000001']);
  const { mod, ws, sent, t } = harness();
  const rare = { itemId: 5001, count: 1, quality: 4, rare: true, name: 'Ngọc Bội', source: 'Kẻ Trộm', scene: 20001 };
  mod.picked(ws, rare);
  const b = sent.at(-1).body; let o = 0;
  const str = () => { const n = b.readUInt16BE(o); o += 2 + n; return b.subarray(o - n, o).toString(); };
  assert.equal(sent.at(-1).id, 50646);
  const panel = { item: (o += 4, b.readInt32BE(0)), name: str(), quality: b[o++], count: (o += 4, b.readInt32BE(o - 4)), source: str(), map: str() };
  assert.equal(o, b.length);
  assert.deepEqual(panel, { item: 5001, name: 'Ngọc Bội', quality: 4, count: 1, source: 'Kẻ Trộm', map: 'Chung Nam Sơn 2' }); // scene 20001 in the spot catalog
  sent.length = 0;
  mod.picked(ws, { ...rare, rare: false });
  mod.picked(ws, { itemId: -1, count: 50 });
  assert.equal(sent.length, 0);
  for (const r of rows) mod.handle(ws, 50625, Buffer.from(r.hex, 'hex'));
  mod.handle(ws, 50625, Buffer.from(rows[0].hex, 'hex')); // unticked
  mod.picked(ws, rare);
  assert.equal(sent.length, 0);
  mod.handle(ws, 50627, Buffer.alloc(0));
  assert.equal(sent[0].body.readInt32BE(9), 0, 'S50626 carries the saved flags');
  // While training, picks are listed in the report (same item merged).
  mod.handle(ws, 50619, first(50619));
  t.now = 1000; mod.tick(ws); ws.ready = true; t.now = 2000; mod.tick(ws);
  mod.picked(ws, { ...rare, rare: false, count: 2 });
  mod.picked(ws, { ...rare, rare: false, count: 3 });
  mod.picked(ws, { itemId: 7, count: 1, quality: 1, name: 'Thuốc' });
  sent.length = 0; t.now = 5000;
  mod.handle(ws, 50615, Buffer.alloc(0));
  const r = sent.find(p => p.id === 50644).body;
  const at = r.indexOf(Buffer.from('theo yêu cầu')) + Buffer.byteLength('theo yêu cầu của hiệp sĩ.');
  assert.equal(r[at], 2);
  assert.equal(r.readInt32BE(at + 1), 5001);
  assert.equal(r.readInt32BE(at + 1 + 4 + 2 + Buffer.byteLength('Ngọc Bội') + 1), 5);
});
