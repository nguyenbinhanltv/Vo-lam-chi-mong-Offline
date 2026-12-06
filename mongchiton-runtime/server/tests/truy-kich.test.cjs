// Trợ Chiến Truy kích tab (docs/FEATURE-BACKLOG.md C1d): C50633 -> S50634 and C50637 target edits, served by
// an-oan.cjs. The empty reply is checked against the recording (resolved-data/tro-chien/panels.jsonl).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer } = require('../src/network/codec.cjs');
const anOan = require('../src/gameplay/an-oan.cjs');
const { writeStatus } = require('../src/gameplay/tro-chien.cjs');

function readTk(b) {
  let o = 0;
  const u8 = () => b[o++], i16 = () => { o += 2; return b.readInt16BE(o - 2); }, i32 = () => { o += 4; return b.readInt32BE(o - 4); };
  const str = () => { const n = b.readUInt16BE(o); o += 2 + n; return b.subarray(o - n, o).toString(); };
  const out = { enabled: u8(), max: u8(), maxWindows: u8(), priority: u8(), windows: [], targets: [] };
  for (let n = u8(); n > 0; n--) out.windows.push([i16(), i16()]);
  for (let n = u8(); n > 0; n--) out.targets.push({ id: i32(), name: str(), online: u8(), level: i16() });
  out.rest = b.subarray(o).toString('hex');
  return out;
}

function harness(status) {
  const sent = [], notes = [];
  const me = { id: 1, name: 'A', level: 30, pkEnemies: { 2: 1, 3: 1 }, pkPursue: [] };
  const all = [me, { id: 2, name: 'B', level: 20 }, { id: 3, name: 'C', level: 25 }, { id: 4, name: 'D', level: 10 }];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, body: w.bytes() }); };
  const pursue = (ws, id) => { if (ws.role.pkEnemies[id] > 0 && !ws.role.pkPursue.includes(id)) ws.role.pkPursue.push(id); };
  const idle = { running: 0, mode: 0, state: 0, target: 0, text: '' };
  const mod = anOan({ send, save: () => {}, roles: () => all, online: id => id === 2 ? {} : null, pursue,
    notice: (ws, t) => notes.push(t), writeStatus, currentStatus: () => status || idle });
  return { mod, ws: { ready: true, role: me }, sent, notes, me };
}
const nameBody = s => { const w = new Writer(); w.u8(1).str(s); return w.bytes(); };
const idBody = (act, id) => { const w = new Writer(); w.u8(act).i32(id); return w.bytes(); };

test('the empty Truy kích panel matches the recording byte for byte', () => {
  const recorded = fs.readFileSync(path.join(__dirname, '../../resolved-data/tro-chien/panels.jsonl'), 'utf8')
    .split('\n').filter(Boolean).map(l => JSON.parse(l)).find(r => r.dir === 'S' && r.id === 50634).hex;
  const training = { running: 1, mode: 2, state: 14, target: 1010, text: 'Treo máy ở bãi Heo Rừng - Chung Nam Sơn 2 (1/5)' };
  const { mod, ws, sent } = harness(training);
  ws.role.pkPursue = [];
  assert.equal(mod.handle(ws, 50633, Buffer.alloc(0)), true);
  assert.equal(sent[0].id, 50634);
  assert.equal(sent[0].body.toString('hex'), recorded);
  assert.equal(anOan.SIZES[50633], 0);
});

test('targets are added by name (blood owed only), moved to the top and removed; settings come from section 4', () => {
  const { mod, ws, sent, notes, me } = harness();
  mod.handle(ws, 50637, nameBody('C'));
  mod.handle(ws, 50637, nameBody('B'));
  mod.handle(ws, 50637, nameBody('D')); // owes no blood: pvp.avenge refuses
  mod.handle(ws, 50637, nameBody('Z'));
  mod.handle(ws, 50637, nameBody('B'));
  assert.deepEqual(me.pkPursue, [3, 2]);
  assert.deepEqual(notes, ['Không tìm thấy nhân vật này.', 'Nhân vật này đã có trong danh sách truy kích.']);
  mod.handle(ws, 50637, idBody(3, 2));
  assert.deepEqual(me.pkPursue, [2, 3]);
  me.troChien = { saved: { 4: '0101' + '01e0' + '0258' } }; // Gần nhất, 08:00-10:00
  sent.length = 0;
  mod.handle(ws, 50637, idBody(2, 3));
  const p = readTk(sent[0].body);
  assert.deepEqual([p.priority, p.windows], [1, [[480, 600]]]);
  assert.deepEqual(p.targets, [{ id: 2, name: 'B', online: 1, level: 20 }]);
  mod.handle(ws, 50637, Buffer.from([9]));
  assert.equal(sent.length, 1, 'a malformed edit is ignored');
});
