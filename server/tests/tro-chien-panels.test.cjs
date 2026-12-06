// The other Trợ Chiến tabs (docs/FEATURE-BACKLOG.md C1c) against the original's replies in
// resolved-data/tro-chien/panels.jsonl (a level-18 role on the free package, Sunday 2026-12-06, training).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer } = require('../src/network/codec.cjs');
const panels = require('../src/gameplay/tro-chien-panels.cjs');
const { writeStatus } = require('../src/gameplay/tro-chien.cjs');

const recorded = new Map(fs.readFileSync(path.join(__dirname, '../../resolved-data/tro-chien/panels.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.dir === 'S').map(r => [r.id, Buffer.from(r.hex, 'hex')]));
const training = { running: 1, mode: 2, state: 14, target: 1010, text: 'Treo máy ở bãi Heo Rừng - Chung Nam Sơn 2 (1/5)' };

function open(id, { guild = false } = {}) {
  const sent = [];
  const send = (ws, sid, fn) => { const w = new Writer(); fn(w); sent.push({ id: sid, body: w.bytes() }); };
  const p = panels({ send, writeStatus, currentStatus: () => training, inGuild: () => guild, now: () => new Date(2026, 11, 6, 4).getTime() });
  assert.equal(p.handle({ role: { id: 1, level: 18 } }, id), true);
  return sent[0];
}

test('the views that hold no progress match the original byte for byte', () => {
  for (const [ask, reply] of [[50611, 50612], [50621, 50622], [50685, 50686]]) { // S50634: truy-kich.test.cjs, S50690: an-oan.test.cjs
    const mine = open(ask);
    assert.equal(mine.id, reply);
    assert.equal(mine.body.toString('hex'), recorded.get(reply).toString('hex'), `S${reply}`);
  }
});

test('Săn lùng matches but for the alive counts, which are local', () => {
  const theirs = Buffer.from(recorded.get(50640));
  // "13:00" alive 1 and "14:00" alive 1 in the recording.
  for (const at of [theirs.indexOf(Buffer.from('13:00')) + 5, theirs.indexOf(Buffer.from('14:00')) + 5]) theirs.writeInt16BE(0, at);
  assert.equal(open(50639).body.toString('hex'), theirs.toString('hex'));
});

test('Nhật Trình and Sát Trận keep the recorded layout and lists, with local progress', () => {
  const nt = open(50649).body, theirs = recorded.get(50650);
  assert.equal(nt.length, theirs.length - Buffer.byteLength('Đã báo danh hôm nayĐã điểm danh 1 ngàyĐăng nhập 0 ngày trong tuầnCòn 0 phút 40 giâyKhông có quà tồnNăng động 5 điểm, đã nhận 0/4'));
  for (const name of ['Báo danh ngày', 'Kho Báu Vô Tận', 'Rương năng động', 'Công Thành Chiến']) assert.ok(nt.includes(Buffer.from(name)), name);
  assert.equal(nt.subarray(-training.text.length - 20).includes(Buffer.from('Treo máy')), true);
  // S50656 Sát Trận: sat-tran.test.cjs
});

test('Vận tiêu lists van-tieu.cjs carts and the saved picks for a guild member; Hành Trang is hanh-trang.cjs', () => {
  assert.equal(panels.SIZES[50693], undefined);
  const vanTieu = require('../src/gameplay/van-tieu.cjs')({ send: () => {}, save: () => {}, inGuild: () => true, member: () => ({ gong: 7 }),
    scenes: new Map([[20005, { name: 'Tuyệt Tình Cốc' }]]), item: id => ({ name: `L${id}` }) });
  const sent = [];
  const send = (ws, sid, fn) => { const w = new Writer(); fn(w); sent.push(w.bytes()); };
  const pick = Buffer.alloc(12); pick.writeInt32BE(2, 0); pick.writeInt32BE(20013, 4); pick.writeInt32BE(2033, 8);
  const p = panels({ send, writeStatus, currentStatus: () => training, escort: vanTieu.escort, saved: () => pick.toString('hex') });
  p.handle({ role: { id: 1, level: 45 } }, 50621);
  const b = sent[0];
  assert.deepEqual([b[0], b[1], b.readUInt16BE(2)], [1, 1, 0], 'can use, no hint');
  assert.equal(b.readInt16BE(4), 2);
  assert.equal(b.readInt32BE(6), 50000, "the picked cart's deposit");
  assert.deepEqual([b.readInt32BE(14), b.readInt32BE(18), b.readInt32BE(22), b.readInt32BE(26)], [7, 2, 20013, 2033]);
  assert.equal(b[30], 3, 'three carts');
  assert.ok(b.includes(Buffer.from('Tuyệt Tình Cốc')) && b.includes(Buffer.from('L2034')));
});

test('openToday reads the day lists', () => {
  const sunday = new Date(2026, 11, 6).getTime(), monday = new Date(2026, 11, 7).getTime();
  assert.equal(panels.openToday('Mỗi ngày', sunday), true);
  assert.equal(panels.openToday('T2, T4, T6', sunday), false);
  assert.equal(panels.openToday('T2, T4, T6', monday), true);
});
