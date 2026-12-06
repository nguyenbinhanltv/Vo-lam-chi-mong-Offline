// Tiêu phí / Tích Tiêu (docs/FEATURE-BACKLOG.md C8b) against resolved-data/tieu-phi/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer } = require('../src/network/codec.cjs');
const createTieuPhi = require('../src/gameplay/tieu-phi.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/tieu-phi/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id).map(r => ({ ...r, body: Buffer.from(r.hex, 'hex') }));
const recorded = id => rows.find(r => r.dir === 'S' && r.id === id).body;
// The C2645 was answered at 02:44:03 local on 2026-12-06 (t = 568467 ms after 19:34:35.535 UTC).
const AT = new Date(2026, 11, 6, 2, 44, 3).getTime() + 2;

function harness(t = { now: AT }, ids = null) {
  const sent = [], bag = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, body: w.bytes() }); };
  const tp = createTieuPhi({ send, save: () => {}, now: () => t.now, has: id => !ids || ids.has(id),
    grant: (r, id, n) => { bag.push([id, n]); return true; } });
  const ws = { ready: true, role: { id: 1, wallet: { gold: 10000, locked: 0 } } };
  return { tp, sent, ws, bag, t };
}
const claimReq = (tab, order) => { const b = Buffer.alloc(12); b.writeInt32BE(tab); b.writeInt32BE(order, 8); return b; };

test('login shows the button and the tabs are the recorded ones', () => {
  const { tp, sent, ws } = harness();
  tp.login(ws);
  assert.deepEqual([sent[0].id, sent[0].body.toString('hex')], [2647, recorded(2647).toString('hex')]);
  assert.equal(tp.handle(ws, 2645, Buffer.alloc(0)), true);
  assert.equal(sent[1].id, 2646);
  const mine = sent[1].body.toString('hex'), theirs = recorded(2646).toString('hex');
  // The seconds-left fields depend on the second of the answer; everything else is the recording's.
  const left = b => b.replace(/(?<=31322f3230323600|31392f32303236)(.{8})/g, '########');
  assert.equal(mine.length, theirs.length);
  assert.equal(left(mine), left(theirs));
});

test('spending TPoint reaches mocs; claims pay once; a past day can still be claimed', () => {
  const { tp, sent, ws, bag, t } = harness(undefined, new Set([1008, 1229, 9104, 1227, 2042]));
  tp.login(ws);
  ws.role.wallet.gold -= 600; tp.tick(ws); // day 2: 600 spent
  assert.equal(sent.at(-1).id, 2647);
  assert.equal(sent.at(-1).body[1], 1, 'dot on');
  tp.handle(ws, 1242, claimReq(18303, 202)); // day 2, need 500
  assert.deepEqual(bag, [[1008, 5], [1229, 8], [9104, 8]]);
  assert.match(sent.find(p => p.id === 112).body.toString(), /chưa có/);
  tp.handle(ws, 1242, claimReq(18303, 202));
  assert.match(sent.filter(p => p.id === 112).at(-1).body.toString(), /rồi/);
  tp.handle(ws, 1242, claimReq(18303, 203)); // need 1000
  assert.match(sent.filter(p => p.id === 112).at(-1).body.toString(), /Cần tiêu 1000/);
  tp.handle(ws, 1242, claimReq(18304, 1)); // whole event needs 10000
  assert.match(sent.filter(p => p.id === 112).at(-1).body.toString(), /Cần tiêu 10000/);
  t.now += 24 * 3600 * 1000; // day 3: day 2's reached moc 201 is still claimable
  bag.length = 0;
  tp.handle(ws, 1242, claimReq(18303, 201));
  assert.deepEqual(bag, [[1008, 2], [1229, 4], [9104, 4]]);
  assert.equal(ws.role.tieuPhi.byDay[2], 600);
  assert.equal(tp.handle(ws, 1242, claimReq(5, 1)), false, 'other ids go to Nhận quà');
});

test('the event repeats every 14 days from the recorded start, on calendar days', () => {
  const c = createTieuPhi.cycleOf(AT);
  assert.deepEqual([c.n, c.day], [0, 2]);
  const later = createTieuPhi.cycleOf(new Date(2026, 11, 19, 11).getTime());
  assert.deepEqual([later.n, later.day], [1, 1]);
});
