// Bộ trang bị (docs/FEATURE-BACKLOG.md C3) against the original's S1214 in resolved-data/equip-sets/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { MIRROR } = require('../src/build.cjs'); // pinned: these tests check the mirrored build's bodies
const fs = require('node:fs');
const path = require('node:path');
const { Writer } = require('../src/network/codec.cjs');
const createEquipSets = require('../src/gameplay/equip-sets.cjs');
const up = require('../src/gameplay/equip-upgrade.cjs');

const recorded = Buffer.from(fs.readFileSync(path.join(__dirname, '../../resolved-data/equip-sets/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).find(r => r.id === 1214).hex, 'hex');
const WORN = [101131, 102101, 103131, 104131, 105131, 106131];

function harness(slots, qualityOf, build = MIRROR) {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, body: w.bytes() }); };
  const sets = createEquipSets({ send, qualityOf, build });
  return { sets, sent, ws: { role: { inventory: { slots } } } };
}

test('the recorded role\'s six white level-1 pieces give the recorded counts', () => {
  const { sets, sent, ws } = harness(WORN.map((id, slot) => ({ slot, id, count: 1 })));
  sets.login(ws);
  assert.equal(sent[0].id, 1214);
  // The live build appends per-set parameters the mirrored reader never takes.
  assert.equal(sent[0].body.toString('hex'), recorded.subarray(0, 7).toString('hex'));
});

test('on the live build S1214 matches the recording byte for byte, per-set parameters included', () => {
  const { sets, sent, ws } = harness(WORN.map((id, slot) => ({ slot, id, count: 1 })), undefined, 'c4e0fb041d42');
  sets.login(ws);
  assert.equal(sent[0].body.toString('hex'), recorded.toString('hex'));
  assert.equal(createEquipSets.LIVE_PARAMS.length, 6);
});

test('refresh only sends when a count moves; bag items do not count', () => {
  const slots = WORN.map((id, slot) => ({ slot, id, count: 1 }));
  const { sets, sent, ws } = harness(slots);
  sets.login(ws); sets.refresh(ws);
  assert.equal(sent.length, 1);
  slots.push({ slot: 100, id: 101131, count: 1 });
  sets.refresh(ws);
  assert.equal(sent.length, 1);
  slots[0].innate = up.cfg.innate.maxLevel;
  assert.equal(up.setStars(slots[1], up.cfg.strengthen.maxLevel), null);
  sets.refresh(ws);
  assert.equal(sent.length, 2);
  const c = sets.counts(ws.role);
  assert.equal(c[4], 1);
  assert.equal(c[2], 1);
});

test('a set adds its percentages once 12 pieces count', () => {
  const s = () => ({ hp: 1000, mp: 500, pp: 100, atk: 200, def: 100, crit: 20, dodge: 40 });
  assert.deepEqual(createEquipSets.scale([11, 0, 0, 0, 0, 0], s()), s());
  assert.deepEqual(createEquipSets.scale([12, 12, 0, 0, 0, 0], s()), { hp: 1050, mp: 500, pp: 105, atk: 200, def: 100, crit: 21, dodge: 42 });
  assert.deepEqual(createEquipSets.scale([0, 0, 12, 12, 12, 0], s()), { hp: 1150, mp: 550, pp: 105, atk: 220, def: 110, crit: 21, dodge: 42 });
});

test('purple counts quality 4 and up', () => {
  const { sets, ws } = harness(WORN.map((id, slot) => ({ slot, id, count: 1 })), it => (it.id === 101131 ? 4 : 2));
  assert.deepEqual(sets.counts(ws.role), [6, 1, 0, 0, 0, 0]);
});
