// Xem lực chiến (docs/FEATURE-BACKLOG.md C7) against resolved-data/power-info/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer } = require('../src/network/codec.cjs');
const createPowerInfo = require('../src/gameplay/power-info.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/power-info/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id).map(r => ({ ...r, body: Buffer.from(r.hex, 'hex') }));
const ask = rows.find(r => r.dir === 'C' && r.id === 1980).body;
const theirs = rows.find(r => r.dir === 'S' && r.id === 1990).body;

function harness(role, opts = {}) {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, body: w.bytes() }); };
  const info = createPowerInfo({ send, findRole: id => (id === role.id ? role : null), total: () => 882,
    parts: () => ({ RouShen: [0, 0, 0, 0, 1500], DanTian: [0, 0, 0, 0, 1500], eShuXing: [3] }), ...opts });
  return { info, sent, ws: { role } };
}

// The live build's reader (main.js `St`), enough to walk a body to its end.
function readLive(b) {
  let o = 0; const u8 = () => b[o++], u16 = () => { o += 2; return b.readUInt16BE(o - 2); };
  const i32 = () => { o += 4; return b.readInt32BE(o - 4); }, f64 = () => { o += 8; return b.readDoubleBE(o - 8); };
  const str = () => { const n = u16(); o += n; return b.toString('utf8', o - n, o); };
  const r = { kind: u8(), id: i32(), head: u8(), name: str(), level: u16(), party: u8(), spouse: str(), total: f64(), rank: u16(),
    pLv: i32(), pSp: i32(), pPt: f64(), skill: i32() };
  r.basics = Array.from({ length: 9 }, i32);
  r.equip = [i32(), i32(), i32(), i32(), i32(), f64(), i32(), i32()];
  r.mount = Array.from({ length: 7 }, i32);
  r.wuxue = Array.from({ length: 10 }, i32);
  r.shenbing = []; for (let n = u8(); n > 0; n--) r.shenbing.push([i32(), i32()]);
  r.body = i32(); r.look = []; for (let n = u8(); n > 0; n--) r.look.push([u8(), i32()]);
  r.sets = []; for (let n = u8(); n > 0; n--) r.sets.push(u8());
  r.slots = []; if (o < b.length) for (let n = u8(); n > 0; n--) r.slots.push(i32());
  r.guild = o < b.length ? str() : '';
  r.left = b.length - o;
  return r;
}

test('on the live build the card has the live layout: the recording and ours both read to the last byte', () => {
  const nameLen = theirs.readUInt16BE(6), name = theirs.toString('utf8', 8, 8 + nameLen);
  const role = { id: ask.readInt32BE(0), head: 139, name, level: 12, party: 3, known: { 1: {} } };
  const rec = readLive(theirs);
  assert.equal(rec.left, 0);
  assert.equal(rec.total, 882);
  const { info, sent, ws } = harness(role, { build: 'c4e0fb041d42' });
  info.handle(ws, 1980, ask);
  const mine = readLive(sent[0].body);
  assert.equal(mine.left, 0);
  assert.deepEqual([mine.kind, mine.id, mine.head, mine.name, mine.level, mine.party, mine.total, mine.pLv, mine.skill],
    [rec.kind, rec.id, rec.head, rec.name, rec.level, rec.party, rec.total, rec.pLv, rec.skill]);
  assert.deepEqual(mine.basics.slice(0, 2), rec.basics.slice(0, 2));
  assert.equal(mine.basics.length, 9);
  assert.equal(mine.wuxue.length, 10);
});

test('the recorded request gets the recorded head of the card', () => {
  // The recorded role: id from the request, head 139, level 12, party 3, its name blanked to x.
  const nameLen = theirs.readUInt16BE(6), name = theirs.toString('utf8', 8, 8 + nameLen);
  const role = { id: ask.readInt32BE(0), head: 139, name, level: 12, party: 3, known: { 1: {} } };
  const { info, sent, ws } = harness(role);
  assert.equal(info.handle(ws, 1980, ask), true);
  assert.equal(sent[0].id, 1990);
  const mine = sent[0].body, head = 8 + nameLen + 2 + 1 + 2 + 8 + 2 + 4 + 4 + 8 + 4;
  // kind, id, head, name, level, party, spouse, total 882, rank 0, level x 10 = 120, spouse 0, then skills 1.
  assert.equal(mine.subarray(0, head - 12).toString('hex'), theirs.subarray(0, head - 12).toString('hex'));
  assert.equal(mine.readInt32BE(head - 4), theirs.readInt32BE(head - 4), 'skill layers');
  // Đan điền / Rèn luyện, 300 each in the recording, follow.
  assert.deepEqual([mine.readInt32BE(head), mine.readInt32BE(head + 4)], [300, 300]);
});

test('the parts always add up to the total the ranking uses', () => {
  const b = createPowerInfo.breakdown({ level: 30, known: { 1: {}, 2: {} } }, 5000, { JingMai: [10, 10], mLv: { atk: 5, def: 0, hp: 100 } });
  const sum = b.pLv + b.pSp + b.pPt + b.skill + ['RouShen', 'DanTian', 'JingMai', 'AnQi', 'GongJian', 'DongXiao', 'CangJingGe',
    'eLv', 'eStar', 'eShuXing', 'eHuShenFu', 'eColor', 'eStone', 'eZhanWen', 'eYuPei', 'mLv', 'mPinJi', 'mWuXing', 'mJieDuan',
    'mSkill', 'mMengHuan', 'mPoint', 'XLSBZ', 'DGJJ', 'YJJ'].reduce((n, k) => n + b[k], 0);
  assert.equal(b.total, 5000);
  assert.equal(sum, 5000);
  assert.deepEqual([b.pLv, b.JingMai, b.mLv, b.skill], [300, 40, 30, 2]);
});

test('unknown roles get no card; the card carries sets and guild', () => {
  const role = { id: 5, name: 'A', level: 1 };
  const { info, sent, ws } = harness(role, { extra: () => ({ sets: [6, 0, 0, 0, 0, 0], guild: 'Bang' }) });
  const req = id => { const b = Buffer.alloc(5); b.writeInt32BE(id); b[4] = 1; return b; };
  info.handle(ws, 1980, req(99));
  assert.equal(sent.length, 0);
  info.handle(ws, 1980, req(5));
  assert.equal(sent[0].body.subarray(-14).toString('hex'), '0606' + '0000000000' + '00' + '000442616e67');
});
