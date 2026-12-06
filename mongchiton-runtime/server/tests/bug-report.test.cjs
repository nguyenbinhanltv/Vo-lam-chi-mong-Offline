// Bug report form (docs/FEATURE-BACKLOG.md B3): C591 u8 kind, str title, str content -> S597 (empty).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Writer } = require('../src/network/codec.cjs');

function body(kind, title, content) { const w = new Writer(); w.u8(kind).str(title).str(content); return w.bytes(); }
function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mct-bug-')), file = path.join(dir, 'bugs.jsonl');
  const packets = [], clock = { t: 1e9 };
  const bug = require('../src/gameplay/bug-report.cjs')({ send: (ws, id, fn) => { const w = new Writer(); fn(w); packets.push({ id, b: w.bytes() }); }, file, now: () => clock.t });
  const ws = { role: { id: 7, name: 'Tester', account: 'acc', level: 30, scene: 20001, x: 90, y: 94 } };
  const send = (b) => { packets.length = 0; return bug.handle(ws, 591, b); };
  return { bug, packets, send, clock, file, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('a report inside the form limits is stored with the role and answered by an empty S597', () => {
  const s = setup();
  try {
    assert.equal(s.send(body(0, 'Kẹt ở cổng', 'Đi vào cổng Tương Dương thì đứng im.')), true);
    assert.deepEqual(s.packets.map((p) => [p.id, p.b.length]), [[597, 0]]);
    const [row] = s.bug.list();
    assert.equal(row.kind, 'Gửi BUG');
    assert.equal(row.title, 'Kẹt ở cổng');
    assert.deepEqual([row.role, row.name, row.scene, row.x, row.y], [7, 'Tester', 20001, 90, 94]);
  } finally { s.done(); }
});

test('reports outside the client limits, of an unknown kind, or too soon get no answer', () => {
  const s = setup();
  try {
    s.send(body(1, 'ngắn', 'Nội dung đủ dài.'));
    s.send(body(1, 'Tiêu đề hợp lệ', 'x'.repeat(121)));
    s.send(body(4, 'Tiêu đề hợp lệ', 'Nội dung đủ dài.'));
    s.send(Buffer.from([0, 0, 9]));
    assert.equal(s.packets.length, 0);
    assert.equal(s.bug.list().length, 0);
    s.send(body(3, 'Tiêu đề hợp lệ', 'Nội dung đủ dài.'));
    s.send(body(3, 'Tiêu đề hợp lệ', 'Lần thứ hai ngay sau đó.'));
    assert.equal(s.packets.length, 0, 'the second one within a minute is dropped');
    s.clock.t += 60000;
    s.send(body(2, 'Khiếu nại thử', 'Sau một phút thì được.'));
    assert.deepEqual(s.bug.list().map((r) => r.kind), ['Khiếu nại', 'Khác'], 'newest first');
  } finally { s.done(); }
});

test('title and content limits count characters, not bytes (40 Vietnamese letters fit)', () => {
  const { parse } = require('../src/gameplay/bug-report.cjs');
  assert.ok(parse(body(0, 'ệ'.repeat(40), 'ệ'.repeat(120))));
  assert.equal(parse(body(0, 'ệ'.repeat(41), 'ệ'.repeat(10))), null);
});
