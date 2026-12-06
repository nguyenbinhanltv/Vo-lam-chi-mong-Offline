// Thích Khách (docs/FEATURE-BACKLOG.md E9) against resolved-data/thich-khach/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer, validate } = require('../src/network/codec.cjs');
const createThichKhach = require('../src/gameplay/thich-khach.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/thich-khach/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id);

function harness(role = {}) {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push([id, w.bytes().toString('hex')]); };
  const ws = { role: { id: 1, ...role } };
  return { tk: createThichKhach({ send }), sent, ws };
}

test('login sends the recorded idle state and empty marks, in order', () => {
  const { tk, sent, ws } = harness();
  tk.login(ws);
  assert.deepEqual(sent, rows.filter(r => r.t === 40360).map(r => [r.id, r.hex]));
});

test('the intro and the bank replay byte for byte', () => {
  const { tk, sent, ws } = harness();
  for (const ask of rows.filter(r => r.dir === 'C')) {
    const body = Buffer.from(ask.hex, 'hex');
    validate(ask.id, body);
    sent.length = 0;
    assert.equal(tk.handle(ws, ask.id, body), true);
    const theirs = rows.filter(r => r.dir === 'S' && r.t > ask.t && r.t < ask.t + 100).map(r => [r.id, r.hex]);
    assert.deepEqual(sent, theirs, `C${ask.id}`);
  }
});

test('the bank shows the role\'s silver; exchange checks it; the order itself answers with a notice', () => {
  const { tk, sent, ws } = harness({ thichKhach: { silver: 12 } });
  tk.handle(ws, 1948, Buffer.alloc(0));
  assert.equal(sent[0][1].slice(0, 8), '0000000c');
  const swap = (row, n) => { const b = Buffer.alloc(6); b.writeInt32BE(row); b.writeInt16BE(n, 4); return b; };
  const text = () => Buffer.from(sent.at(-1)[1], 'hex').toString();
  tk.handle(ws, 1949, swap(1, 2)); // 20 silver needed
  assert.match(text(), /Không đủ Bạc lẻ/);
  tk.handle(ws, 1949, swap(3, 2)); // 10 needed: enough, but nothing is exchanged here
  assert.match(text(), /chưa mở/);
  assert.equal(ws.role.thichKhach.silver, 12);
  for (const [id, body] of [[1944, '01'], [1945, '00'], [1945, '02'], [1946, ''], [1947, '00000001'], [1950, '0000069101']]) {
    validate(id, Buffer.from(body, 'hex'));
    sent.length = 0;
    tk.handle(ws, id, Buffer.from(body, 'hex'));
    assert.deepEqual([sent.length, sent[0][0]], [1, 112], `C${id} ${body}`);
  }
  assert.equal(tk.handle(ws, 1962, Buffer.alloc(0)), false);
  assert.throws(() => validate(1949, Buffer.alloc(4)));
});
