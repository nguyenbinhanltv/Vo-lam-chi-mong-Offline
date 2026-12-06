// Compares the packet body layouts of two client builds, so a build move knows which server modules must
// change. For every packet id it collects the primitive sequence (u8, i16, i32, str, ...) of each place the
// client writes it (`send(X.Name, w => ...)`) or reads it (`on(X.Name, r => ...)`), following reader functions
// three levels deep (`r => { let v = Fn(r); ... }`, local, imported or methods), then diffs the two builds.
// Ids may also be bare constants named by a debug table, and readers may be registered through a helper
// (`at9(id, reader, cb)`); see the bare-id pass in scan().
//
// Usage: node server/scripts/layout-diff.cjs [oldBuild] [newBuild] [--out file] [--ids 1,2,3]
//   defaults: 7c1bebf98598 c4e0fb041d42, out resolved-data/layout-diff-<old>-<new>.json ("-" = stdout)
// The result lists, per id: same / changed / onlyOld / onlyNew / opaque (no primitives found on one side,
// e.g. a body built through a helper the scan does not follow). Loops and conditionals are flattened, so
// "changed" means "look at it", and "same" is strong evidence but not proof.
const fs = require('node:fs');
const path = require('node:path');
const { decodeTable, inline } = require('./lib/chunk-strings.cjs');
const { enumsOf, exportsOf, importsOf } = require('./client-opcodes.cjs');

const ROOT = path.join(__dirname, '../..');
const PRIM = /(?:\.|\[['"])(u8|i8|u16|i16|u32|i32|f32|f64|str|bool|bytes)(?:['"]\])?\(/g;

function load(build) {
  const dir = path.join(ROOT, 'client/cdn-mct.tepaylink.vn/h5/v', build, 'src');
  const chunks = new Map();
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort()) {
    const raw = fs.readFileSync(path.join(dir, file), 'utf8');
    const dec = decodeTable(raw, file === 'main.js' ? 20000 : 12000);
    chunks.set(file, dec ? inline(raw, dec.table) : raw);
  }
  return chunks;
}

// From text[i] (just after an opening bracket), the index of the matching closer. Skips quoted strings.
function close(text, i, open = '(', shut = ')') {
  let depth = 1;
  for (; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'" || c === '`') { const q = c; for (i++; i < text.length && text[i] !== q; i++) if (text[i] === '\\') i++; continue; }
    if (c === open) depth++;
    else if (c === shut && --depth === 0) return i;
  }
  return text.length;
}
const prims = (s) => [...s.matchAll(PRIM)].map((m) => m[1]);

// Body of a function named fn in text (function fn(...){...} or fn=(...)=>{...} / fn=x=>{...}).
function fnBody(text, fn) {
  const esc = fn.replace(/\$/g, '\\$');
  const re = new RegExp('(?:function\\s+' + esc + '\\s*\\(|(?<![\\w$.])' + esc + '\\s*=\\s*(?:\\([^)]*\\)|[\\w$]+)\\s*=>\\s*)', 'g');
  const m = re.exec(text);
  if (!m) return null;
  const pos = m.index + m[0].length;
  const sig = m[0].endsWith('(') ? text.slice(pos, close(text, pos)) : m[0].replace(/^[^=]*=/, '').replace('=>', '');
  const params = sig.split(',').map((p) => p.split('=')[0].replace(/[()\s]/g, '')).filter(Boolean);
  const at = text.indexOf('{', m.index + m[0].length);
  if (at < 0) return null;
  return { params, body: text.slice(at + 1, close(text, at + 1, '{', '}')) };
}

function scan(chunks) {
  const exported = new Map([...chunks].map(([f, t]) => [f, exportsOf(t)]));
  // file -> Map(local var -> {file, enumVar}) for enum vars visible in that file.
  const visible = new Map();
  const enumsByFile = new Map([...chunks].map(([f, t]) => [f, enumsOf(t)]));
  for (const [file, text] of chunks) {
    const v = new Map();
    for (const e of enumsByFile.get(file)) v.set(e.enumVar, { file, enumVar: e.enumVar, entries: e.entries });
    for (const imp of importsOf(text)) {
      const local = exported.get(imp.from)?.get(imp.alias);
      const e = local && (enumsByFile.get(imp.from) || []).find((x) => x.enumVar === local);
      if (e) v.set(imp.local, { file: imp.from, enumVar: local, entries: e.entries });
    }
    visible.set(file, v);
  }
  // Definitions a callback may delegate to: plain functions (local or imported) and methods
  // (class `}.name(a){` or object `{name(a){` / `,'name'(a){`), indexed once by name.
  const methods = new Map();
  const KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'function', 'return', 'with']);
  for (const [file, text] of chunks) {
    for (const m of text.matchAll(/[.,{}]\s*['"]?([\w$]+)['"]?\(([\w$,\s=]*)\)\{/g)) {
      if (KEYWORDS.has(m[1])) continue;
      const at = m.index + m[0].length;
      if (!methods.has(m[1])) methods.set(m[1], []);
      methods.get(m[1]).push({ file, params: m[2].split(',').map((p) => p.split('=')[0].trim()).filter(Boolean), at });
    }
  }
  function resolveFn(file, name) {
    const text = chunks.get(file);
    const local = fnBody(text, name);
    if (local) return { file, ...local };
    for (const imp of importsOf(text)) {
      if (imp.local !== name) continue;
      const target = exported.get(imp.from)?.get(imp.alias);
      const b = target && chunks.has(imp.from) && fnBody(chunks.get(imp.from), target);
      if (b) return { file: imp.from, ...b };
    }
    return null;
  }
  function resolveMethod(file, name) {
    const defs = methods.get(name);
    if (!defs) return null;
    const d = defs.find((x) => x.file === file) || (defs.length === 1 ? defs[0] : null);
    if (!d) return null;
    const text = chunks.get(d.file);
    return { file: d.file, params: d.params, body: text.slice(d.at, close(text, d.at, '{', '}')) };
  }
  // Primitives of a body plus, three levels deep, of every helper it hands the reader / writer to.
  function expand(file, body, params, depth) {
    let seq = prims(body);
    if (depth >= 3) return seq;
    for (const p of params) {
      const re = new RegExp('([\\w$]+(?:\\.[\\w$]+)?)\\(\\s*' + p.replace(/\$/g, '\\$') + '\\s*[,)]', 'g');
      for (const c of body.matchAll(re)) {
        const name = c[1];
        if (/^(Math|String|Number|JSON|Object|Array)\b/.test(name)) continue;
        const def = name.includes('.') ? resolveMethod(file, name.split('.').pop()) : resolveFn(file, name);
        if (def) seq = seq.concat(expand(def.file, def.body, def.params.length ? def.params : [p], depth + 1));
      }
    }
    return seq;
  }
  // Numeric constants per file (local, plus those imported from another chunk's export), and every id a
  // debug name table names (`[ge]:"S.WeaponFeatures"` / `0x31b:"S.WeaponFeatures"`), for the bare-id pass.
  const localConsts = new Map();
  for (const [file, text] of chunks) {
    const consts = new Map();
    for (const c of text.matchAll(/(?<![\w$.'"])([\w$]+)=(0x[0-9a-fA-F]+|\d+)(?=[,;])/g)) if (!consts.has(c[1])) consts.set(c[1], Number(c[2]));
    localConsts.set(file, consts);
  }
  const visibleConsts = new Map();
  const named = new Map();
  for (const [file, text] of chunks) {
    const consts = new Map(localConsts.get(file));
    for (const imp of importsOf(text)) {
      const src = exported.get(imp.from)?.get(imp.alias);
      const v = src !== undefined && localConsts.get(imp.from)?.get(src);
      if (v !== undefined && v !== false) consts.set(imp.local, v);
    }
    visibleConsts.set(file, consts);
    for (const n of text.matchAll(/(?:(0x[0-9a-fA-F]+)|\[([\w$]+)\]):\s*["']([CS])\.([\w$]+)["']/g)) {
      const id = n[1] ? Number(n[1]) : consts.get(n[2]);
      if (id !== undefined) named.set(id, n[3]);
    }
  }
  const sites = new Map(); // "dir:id" -> [signature]
  const put = (k, sig) => { if (!sites.has(k)) sites.set(k, []); if (!sites.get(k).includes(sig)) sites.get(k).push(sig); };
  for (const [file, text] of chunks) {
    const vis = visible.get(file);
    const re = /(send|\.on|\[['"]on['"]\]|\.once)\(\s*([\w$]+)\.([\w$]+)\s*,/g;
    for (const m of text.matchAll(re)) {
      const ev = vis.get(m[2]);
      const entry = ev?.entries.find((e) => e.name === m[3]);
      if (!entry) continue;
      const dir = m[1] === 'send' ? 'C' : 'S';
      const start = m.index + m[0].length, end = close(text, start);
      const cb = text.slice(start, end);
      const param = /^\s*\(?\s*([\w$]+)\s*\)?\s*=>/.exec(cb)?.[1];
      put(dir + ':' + entry.id, expand(file, cb, param ? [param] : [], 0).join(' '));
    }
    // Bare ids (round 87): some chunks (the weapon one) keep packet ids in plain constants (`ge=0x31b`) and
    // name them in a debug table (`[ge]:"S.WeaponFeatures"` or `0x31b:"S.WeaponFeatures"`), then call
    // `send(ge, ...)` / `on(ge, ...)`. Only ids that such a table names are taken, so event names and other
    // numbers passed to `on` stay out.
    const consts = visibleConsts.get(file);
    for (const m of text.matchAll(/(send|\.on|\[['"]on['"]\]|\.once)\(\s*(0x[0-9a-fA-F]+|[\w$]+)\s*,/g)) {
      const id = /^0x|^\d/.test(m[2]) ? Number(m[2]) : consts.get(m[2]);
      if (id === undefined || !named.has(id)) continue;
      const dir = m[1] === 'send' ? 'C' : 'S';
      const start = m.index + m[0].length, end = close(text, start);
      const cb = text.slice(start, end);
      const param = /^\s*\(?\s*([\w$]+)\s*\)?\s*=>/.exec(cb)?.[1];
      put(dir + ':' + id, expand(file, cb, param ? [param] : [], 0).join(' '));
    }
    // A store helper that registers a reader: `at9(id, readerFn, cb)` (the weapon store in main.js wraps
    // `socket.on(id, r => cb(readerFn(r)))`). The id is a bare constant or an enum member.
    for (const m of text.matchAll(/(?<![\w$.])([\w$]+)\(\s*(?:([\w$]+)\.([\w$]+)|(0x[0-9a-fA-F]+|[\w$]+))\s*,\s*([\w$]+)\s*,/g)) {
      if (m[1] === 'send' || KEYWORDS.has(m[1])) continue;
      let id;
      if (m[2]) id = vis.get(m[2])?.entries.find((e) => e.name === m[3])?.id;
      else { id = /^0x|^\d/.test(m[4]) ? Number(m[4]) : consts.get(m[4]); if (named.get(id) !== 'S') id = undefined; }
      if (id === undefined) continue;
      const reader = resolveFn(file, m[5]);
      if (!reader || !reader.params.length) continue;
      put('S:' + id, expand(reader.file, reader.body, reader.params.slice(0, 1), 1).join(' '));
    }
  }
  return sites;
}

function diff(a, b, only) {
  const keys = [...new Set([...a.keys(), ...b.keys()])].filter((k) => !only || only.has(+k.split(':')[1]))
    .sort((x, y) => +x.split(':')[1] - +y.split(':')[1] || x.localeCompare(y));
  const rows = [];
  for (const k of keys) {
    const [dir, id] = k.split(':');
    const o = a.get(k), n = b.get(k);
    let status;
    if (!o) status = 'onlyNew';
    else if (!n) status = 'onlyOld';
    else if (o.every((s) => !s) && n.every((s) => !s)) status = 'empty';
    else if (o.every((s) => !s) || n.every((s) => !s)) status = 'opaque';
    else status = JSON.stringify([...o].sort()) === JSON.stringify([...n].sort()) ? 'same' : 'changed';
    rows.push({ id: +id, dir, status, old: o || null, new: n || null });
  }
  return rows;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const val = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined; };
  const pos = args.filter((x, i) => !x.startsWith('--') && !['--out', '--ids'].includes(args[i - 1]));
  const [oldB = '7c1bebf98598', newB = 'c4e0fb041d42'] = pos;
  const only = val('--ids') ? new Set(val('--ids').split(',').map(Number)) : null;
  const rows = diff(scan(load(oldB)), scan(load(newB)), only);
  const out = val('--out') ?? path.join(ROOT, 'resolved-data', `layout-diff-${oldB}-${newB}.json`);
  const json = JSON.stringify({ old: oldB, new: newB, source: 'server/scripts/layout-diff.cjs', rows }).replace(/\},\{/g, '},\n{');
  if (out === '-') process.stdout.write(json + '\n'); else fs.writeFileSync(out, json + '\n');
  const by = rows.reduce((m, r) => ((m[r.status] = (m[r.status] || 0) + 1), m), {});
  console.error(`${rows.length} packet sites compared`, by);
}
module.exports = { load, scan, diff };
