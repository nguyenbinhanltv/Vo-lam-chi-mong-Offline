// Pure tests for the traffic capture tools (server/scripts/lib/capture-format.cjs and
// client-opcodes.cjs). The CDP recorder itself needs a real Chrome and is exercised by hand
// (docs/CAPTURE.md).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { Writer } = require('../src/network/codec.cjs');
const F = require('../scripts/lib/capture-format.cjs');
const { enumsOf, usageOf, exportsOf, importsOf, extractFrom } = require('../scripts/client-opcodes.cjs');

const frame = (id, fn) => {
  const body = new Writer();
  fn?.(body);
  const b = body.bytes();
  const h = Buffer.alloc(6);
  h.writeUInt16BE(b.length + 6, 0);
  h.writeInt32BE(id, 2);
  return Buffer.concat([h, b]);
};

test('splitFrames reads one or several frames and flags non-game payloads', () => {
  const two = Buffer.concat([frame(1240, (w) => w.i32(1)), frame(1265, (w) => w.u16(0).u8(0))]);
  const { frames, rest } = F.splitFrames(two);
  assert.deepEqual(frames.map((f) => [f.id, f.body.length]), [[1240, 4], [1265, 3]]);
  assert.equal(rest, 0);
  assert.equal(F.isGamePayload(two), true);
  assert.equal(F.isGamePayload(Buffer.from('{"hello":1}')), false, 'JSON text is not game data');
  assert.equal(F.isGamePayload(two.subarray(0, two.length - 1)), false, 'a cut frame is rejected');
});

test('stringsIn finds u16-prefixed UTF-8 strings without knowing the layout', () => {
  const b = frame(1260, (w) => w.i32(1).str('Quà Thăng Cấp').u16(0)).subarray(6);
  assert.deepEqual(F.stringsIn(b).map((s) => s.text), ['Quà Thăng Cấp']);
});

test('redactBody overwrites tickets, hex tokens and given names, keeping every offset', () => {
  const ticket = 'v1.3927528065368163.JHTOtJieILSJN3Htgi9VGVtx.-RwMeTrHQcmJ1E8RkTzPs9Mn';
  const token = 'a'.repeat(32), key48 = '0a3b3ca6c05746ed4c2260bae7a5724f782bae895dbd03b5';
  const body = frame(9, (w) => w.str(ticket).i32(7).str(token).str(key48).str('Thiếu Hiệp100001').str('Tương Dương')).subarray(6);
  const { body: out, hits } = F.redactBody(body, ['Thiếu Hiệp100001']);
  assert.equal(out.length, body.length);
  assert.equal(hits, 4);
  const texts = F.stringsIn(out, 1).map((s) => s.text);
  assert.ok(!texts.some((t) => t.includes('v1.') || t === token || t === key48 || t.includes('Thiếu')));
  assert.ok(texts.includes('Tương Dương'), 'ordinary text is kept');
  assert.equal(out.readInt32BE(2 + Buffer.byteLength(ticket)), 7, 'numbers after a redacted string stay in place');
});

test('idFilter parses ranges and lists; nameOf prefers the matching direction', () => {
  const keep = F.idFilter('1240-1246,679');
  assert.deepEqual([1239, 1240, 1246, 1247, 679].map(keep), [false, true, true, false, true]);
  const opcodes = { map: new Map([[1, [{ name: 'gift', dir: '?', enum: 'Fc', chunk: 'main.js' }, { name: 'Hello', dir: 'C', enum: 'n', chunk: 'c.js' }]]]) };
  assert.deepEqual(F.nameOf(opcodes, 1, 'C'), { name: 'Hello', enum: 'n', chunk: 'c.js', sure: true });
  assert.equal(F.nameOf(opcodes, 1, 'S').sure, false);
  assert.equal(F.nameOf(opcodes, 2, 'S'), null);
});

test('client-opcodes reads frozen enums and resolves direction through imports', () => {
  const lib = "var qt=Object.freeze({'List':0x4d8,'Info':0x4d9}),$t=Object.freeze({'List':0x4ec}),g=Object.freeze({'Read':0x1});export{qt as b,$t as c};";
  const main = "import{b as X,c as Y}from'./lib.js';sock.send(X.List,w=>w.i32(1));sock['on'](Y.List,r=>r);";
  assert.deepEqual(enumsOf(lib).map((e) => e.enumVar), ['qt', '$t'], 'flag enums below 100 are skipped');
  assert.deepEqual(usageOf(main, 'X'), { send: true, on: false });
  assert.equal(exportsOf(lib).get('b'), 'qt');
  assert.deepEqual(importsOf(main)[1], { from: 'lib.js', alias: 'c', local: 'Y' });
  const rows = extractFrom(new Map([['lib.js', lib], ['main.js', main]]));
  assert.deepEqual(rows.map((r) => [r.id, r.name, r.dir]), [[1240, 'List', 'C'], [1241, 'Info', 'C'], [1260, 'List', 'S']]);
});

test('the shipped opcode table names the packets the server speaks', () => {
  const op = F.loadOpcodes('7c1bebf98598');
  assert.equal(op.found, true);
  for (const [id, dir, name] of [[1240, 'C', 'List'], [1261, 'S', 'Info'], [679, 'S', 'Confirm'], [655, 'C', 'Confirm'], [10061, 'C', 'Walk']]) {
    const n = F.nameOf(op, id, dir);
    assert.equal(n?.name, name, id + '');
    assert.equal(n.sure, true, id + ' direction');
  }
});

test('capture-decode summary, export and diff run on a capture file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vlcm-capture-'));
  try {
    const cap = path.join(dir, 'a.jsonl');
    const rows = [
      { meta: { tool: 'test', build: '7c1bebf98598' } },
      { t: 1, dir: 'C', ws: 'ws://x/ws', b64: frame(1, (w) => w.str('v1.secret.ticket')).toString('base64') },
      { t: 2, dir: 'C', ws: 'ws://x/ws', b64: frame(1240, (w) => w.i32(1)).toString('base64') },
      { t: 3, dir: 'S', ws: 'ws://x/ws', b64: frame(1260, (w) => w.i32(1).str('Người Khác').u16(0)).toString('base64') },
    ];
    fs.writeFileSync(cap, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
    const script = path.join(__dirname, '../scripts/capture-decode.cjs');
    const run = (...a) => execFileSync(process.execPath, [script, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    assert.match(run('summary', cap), /C  1240 .*qt\.List/);
    const out = path.join(dir, 'out.jsonl');
    run('export', cap, '--ids', '1,1240-1265', '--out', out, '--redact', 'Người Khác');
    const lines = fs.readFileSync(out, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(lines[1].dropped, 'login body');
    assert.ok(!fs.readFileSync(out, 'utf8').includes(Buffer.from('Người Khác').toString('hex')));
    assert.match(run('diff', cap, cap), /3 mã khớp hoàn toàn, 0 mã khác/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
