// Reads captures written by capture-ws.cjs. See docs/CAPTURE.md.
//
//   node server/scripts/capture-decode.cjs summary <capture.jsonl> [--build b]
//       every packet id seen, with its client name, direction, count, and whether server/src uses it
//   node server/scripts/capture-decode.cjs show <capture.jsonl> [--ids 1240-1265,679] [--dir C|S]
//       [--hex] [--limit n]
//       the packets in order, with the strings found in each body
//   node server/scripts/capture-decode.cjs export <capture.jsonl> --ids <spec> --out <file.jsonl>
//       [--redact "name1,name2"]
//       a cleaned subset for resolved-data/: tickets, tokens and the given names are overwritten,
//       login bodies are dropped. Review the file before committing it.
//   node server/scripts/capture-decode.cjs diff <original.jsonl> <local.jsonl> [--ids spec]
//       compares the same actions recorded against the original server and against this one
const fs = require('node:fs');
const path = require('node:path');
const F = require('./lib/capture-format.cjs');

const ROOT = path.join(__dirname, '../..');
const LOGIN_IDS = new Set([1]); // C 1 Hello carries the ticket; its body is never exported.

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

// Integer literals used anywhere in server/src: a cheap "does the server know this id" check.
function serverIds() {
  const nums = new Set();
  (function walk(d) {
    for (const f of fs.readdirSync(d)) {
      const p = path.join(d, f);
      if (fs.statSync(p).isDirectory()) { walk(p); continue; }
      if (!p.endsWith('.cjs')) continue;
      for (const m of fs.readFileSync(p, 'utf8').matchAll(/\b(0x[0-9a-f]+|\d{1,5})\b/gi)) nums.add(Number(m[1]));
    }
  })(path.join(ROOT, 'server/src'));
  return nums;
}

function load(file) {
  const cap = F.readCapture(file);
  const build = arg('--build', cap.meta.build || '7c1bebf98598');
  const opcodes = F.loadOpcodes(build, ROOT);
  if (!opcodes.found) console.error(`Chưa có bảng opcode cho build ${build}: chạy client-opcodes.cjs ${build} (cần bản mirror của build đó).`);
  if (cap.meta.build && cap.meta.build !== '7c1bebf98598') console.error(`Lưu ý: bản ghi từ build ${cap.meta.build}, server này nói giao thức của build 7c1bebf98598.`);
  return { cap, opcodes, packets: F.packetsOf(cap) };
}

const label = (opcodes, p) => {
  const n = F.nameOf(opcodes, p.id, p.dir);
  return n ? `${n.enum ? n.enum + '.' + n.name : '(số trực tiếp)'}${n.sure ? '' : '?'} (${n.chunk})` : '(không có trong client)';
};

function summary(file) {
  const { opcodes, packets } = load(file);
  const known = serverIds();
  const rows = new Map();
  for (const p of packets) {
    const k = p.dir + p.id;
    const r = rows.get(k) || { dir: p.dir, id: p.id, n: 0, bytes: 0, name: label(opcodes, p) };
    r.n++; r.bytes += p.body.length;
    rows.set(k, r);
  }
  const list = [...rows.values()].sort((a, b) => a.id - b.id || a.dir.localeCompare(b.dir));
  for (const r of list) {
    console.log(`${r.dir} ${String(r.id).padStart(5)}  x${String(r.n).padEnd(5)} ${String(r.bytes).padStart(8)}B  ${known.has(r.id) ? 'server ✓' : 'server ✗'}  ${r.name}`);
  }
  const missing = list.filter((r) => !known.has(r.id));
  console.log(`\n${list.length} mã gói, ${packets.length} gói; server chưa dùng ${missing.length} mã: ${missing.map((r) => r.dir + r.id).join(' ') || '-'}`);
}

function show(file) {
  const { opcodes, packets } = load(file);
  const keep = F.idFilter(arg('--ids'));
  const dir = arg('--dir');
  const limit = Number(arg('--limit', Infinity));
  let n = 0;
  for (const p of packets) {
    if (!keep(p.id) || (dir && p.dir !== dir)) continue;
    if (n++ >= limit) break;
    const strs = F.stringsIn(p.body).map((s) => JSON.stringify(s.text)).slice(0, 8).join(' ');
    console.log(`${String(p.t).padStart(8)}ms ${p.dir} ${String(p.id).padStart(5)} ${label(opcodes, p)} [${p.body.length}B] ${strs}`);
    if (process.argv.includes('--hex')) console.log('           ' + F.hex(p.body, 256));
  }
}

function exportFile(file) {
  const spec = arg('--ids');
  const outFile = arg('--out');
  if (!spec || !outFile) { console.error('export cần --ids và --out'); process.exit(2); }
  const { cap, opcodes, packets } = load(file);
  const keep = F.idFilter(spec);
  const literals = String(arg('--redact', '')).split(',').map((s) => s.trim()).filter(Boolean);
  const out = [JSON.stringify({ meta: {
    source: 'Captured from the original game with server/scripts/capture-ws.cjs, cleaned by capture-decode.cjs export.',
    build: cap.meta.build || null, started: cap.meta.started || null, ids: spec, redactedLiterals: literals.length,
  } })];
  let hits = 0, kept = 0;
  for (const p of packets) {
    if (!keep(p.id)) continue;
    const n = F.nameOf(opcodes, p.id, p.dir);
    const row = { t: p.t, dir: p.dir, id: p.id, name: n ? `${n.enum}.${n.name}` : null };
    if (LOGIN_IDS.has(p.id) && p.dir === 'C') row.dropped = 'login body';
    else {
      const r = F.redactBody(p.body, literals);
      hits += r.hits;
      row.hex = r.body.toString('hex');
    }
    out.push(JSON.stringify(row));
    kept++;
  }
  fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
  fs.writeFileSync(outFile, out.join('\n') + '\n');
  console.error(`Đã xuất ${kept} gói vào ${outFile}; đã che ${hits} chuỗi. Hãy đọc lại file trước khi commit.`);
}

// For each packet id, compares the bodies seen in two captures in order of appearance.
function diff(a, b) {
  const A = load(a), B = load(b);
  const keep = F.idFilter(arg('--ids'));
  const group = (packets) => {
    const m = new Map();
    for (const p of packets) if (keep(p.id)) { const k = p.dir + p.id; if (!m.has(k)) m.set(k, []); m.get(k).push(p.body); }
    return m;
  };
  const ga = group(A.packets), gb = group(B.packets);
  const keys = [...new Set([...ga.keys(), ...gb.keys()])].sort((x, y) => Number(x.slice(1)) - Number(y.slice(1)));
  let same = 0, differ = 0;
  for (const k of keys) {
    const xa = ga.get(k) || [], xb = gb.get(k) || [];
    const p = { dir: k[0], id: Number(k.slice(1)) };
    const name = label(A.opcodes, p);
    if (!xa.length || !xb.length) { console.log(`${k.padEnd(7)} ${name}: chỉ có ở ${xa.length ? 'bản gốc' : 'server local'} (x${xa.length || xb.length})`); differ++; continue; }
    const n = Math.min(xa.length, xb.length);
    const bad = [];
    for (let i = 0; i < n; i++) {
      if (xa[i].equals(xb[i])) continue;
      let at = 0;
      while (at < xa[i].length && at < xb[i].length && xa[i][at] === xb[i][at]) at++;
      bad.push(`#${i + 1}: ${xa[i].length}B/${xb[i].length}B lệch từ byte ${at}`);
    }
    const count = xa.length === xb.length ? '' : ` số lượng ${xa.length}/${xb.length}`;
    if (!bad.length && !count) { same++; continue; }
    differ++;
    console.log(`${k.padEnd(7)} ${name}:${count} ${bad.slice(0, 3).join('; ')}${bad.length > 3 ? ` (+${bad.length - 3})` : ''}`);
  }
  console.log(`\n${same} mã khớp hoàn toàn, ${differ} mã khác.`);
}

const [cmd, file, file2] = process.argv.slice(2);
if (!cmd || !file) {
  console.error('Dùng: capture-decode.cjs <summary|show|export|diff> <capture.jsonl> [...]');
  process.exit(2);
}
const run = { summary, show, export: exportFile, diff }[cmd];
if (!run) { console.error('Lệnh không hợp lệ: ' + cmd); process.exit(2); }
run(file, file2);
