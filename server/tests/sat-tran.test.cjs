// Trợ Chiến Sát Trận panel, name list and PvP stats (docs/FEATURE-BACKLOG.md C1d), sat-tran.cjs, read with
// the client's reader `xe` and checked against resolved-data/tro-chien/panels.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer } = require('../src/network/codec.cjs');
const satTran = require('../src/gameplay/sat-tran.cjs');
const { writeStatus } = require('../src/gameplay/tro-chien.cjs');

function readXe(b) {
  let o = 0;
  const u8 = () => b[o++], i16 = () => { o += 2; return b.readInt16BE(o - 2); }, i32 = () => { o += 4; return b.readInt32BE(o - 4); };
  const str = () => { const n = b.readUInt16BE(o); o += 2 + n; return b.subarray(o - n, o).toString(); };
  const y = { enabled: u8(), the: u8(), flags: i32(), radius: i16(), maxRadius: i16(), leader: str(), zone: u8(), zoneText: str(), maxNames: u8(), names: [], tops: [] };
  for (let n = u8(); n > 0; n--) y.names.push({ id: i32(), name: str(), type: u8(), online: u8(), level: i16() });
  Object.assign(y, { kills: i32(), deaths: i32(), assists: i32(), streak: i16(), best: i16(), weekKills: i32(), weekRank: i16(), title: u8() });
  const topsAt = o;
  for (let n = u8(); n > 0; n--) y.tops.push({ name: str(), value: i32() });
  const topsEnd = o;
  Object.assign(y, { running: u8(), post: str(), confirm: i16() });
  y.status = b.subarray(o).toString('hex');
  y.withoutTops = Buffer.concat([b.subarray(0, topsAt), Buffer.from([0]), b.subarray(topsEnd)]).toString('hex');
  return y;
}

const recorded = Buffer.from(fs.readFileSync(path.join(__dirname, '../../resolved-data/tro-chien/panels.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).find(r => r.dir === 'S' && r.id === 50656).hex, 'hex');
const training = { running: 1, mode: 2, state: 14, target: 1010, text: 'Treo máy ở bãi Heo Rừng - Chung Nam Sơn 2 (1/5)' };

function harness() {
  const sent = [], notes = [], t = { now: new Date(2026, 11, 6, 12).getTime() }; // a Sunday
  const all = [{ id: 1, name: 'A', level: 30 }, { id: 2, name: 'B', level: 20 }, { id: 3, name: 'C', level: 25 }];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ to: ws.role.id, id, body: w.bytes() }); };
  const mod = satTran({ send, save: () => {}, roles: () => all, online: id => id === 2 ? {} : null, notice: (ws, s) => notes.push(s),
    writeStatus, currentStatus: () => training, now: () => t.now });
  const ws = all.map(role => ({ ready: true, role }));
  return { mod, ws, sent, notes, t };
}
const nameBody = (act, s) => { const w = new Writer(); w.u8(act).str(s); return w.bytes(); };

test('the empty panel matches the recording, but for the top list (other players there, this server\'s here)', () => {
  const { mod, ws, sent } = harness();
  assert.equal(mod.handle(ws[0], 50655, Buffer.alloc(0)), true);
  const mine = readXe(sent[0].body), theirs = readXe(recorded);
  assert.equal(theirs.tops.length, 10);
  assert.equal(mine.tops.length, 0);
  assert.equal(sent[0].body.toString('hex'), theirs.withoutTops);
  assert.equal(satTran.SIZES[50655], 0);
});

test('names are added as Bỏ qua or Ưu tiên, switched and removed; PvP kills count streaks, the week and the top list', () => {
  const { mod, ws, sent, notes, t } = harness();
  mod.handle(ws[0], 50659, nameBody(1, 'B'));
  mod.handle(ws[0], 50659, nameBody(2, 'C'));
  mod.handle(ws[0], 50659, nameBody(2, 'B'));
  mod.handle(ws[0], 50659, nameBody(1, 'Z'));
  assert.deepEqual(notes, ['Không tìm thấy nhân vật này.']);
  let p = readXe(sent.at(-1).body);
  assert.deepEqual(p.names, [{ id: 2, name: 'B', type: 1, online: 1, level: 20 }, { id: 3, name: 'C', type: 1, online: 0, level: 25 }]);
  const w = new Writer(); w.u8(3).i32(2);
  mod.handle(ws[0], 50659, w.bytes());
  assert.deepEqual(readXe(sent.at(-1).body).names.map(n => n.id), [3]);
  sent.length = 0;
  mod.killed(ws[0], ws[1]);
  assert.equal(sent.length, 0, 'no toast for a first kill');
  mod.killed(ws[0], ws[2]);
  assert.equal(sent[0].id, 50660);
  assert.equal(sent[0].body.toString('hex'), '01' + '00014' + '3' + '0002' + '0002' + '00000002');
  mod.killed(ws[1], ws[0]);
  mod.handle(ws[0], 50655, Buffer.alloc(0));
  p = readXe(sent.at(-1).body);
  assert.deepEqual([p.kills, p.deaths, p.streak, p.best, p.weekKills, p.weekRank], [2, 1, 0, 2, 2, 1]);
  assert.deepEqual(p.tops, [{ name: 'A', value: 2 }, { name: 'B', value: 1 }]);
  t.now += 86400000; // Monday: a new week
  mod.handle(ws[0], 50655, Buffer.alloc(0));
  p = readXe(sent.at(-1).body);
  assert.deepEqual([p.kills, p.weekKills, p.weekRank, p.tops.length], [2, 0, 0, 0]);
});
