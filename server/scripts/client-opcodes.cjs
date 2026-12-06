// Extracts every packet-id enum from the mirrored client into one table, so captured traffic can be
// named (capture-decode.cjs) and server coverage can be checked.
//
// Usage: node server/scripts/client-opcodes.cjs [build] [--out file]
//   build  defaults to 7c1bebf98598 (the mirrored build the server speaks).
//   --out  defaults to resolved-data/client-opcodes-<build>.json; "-" prints to stdout.
//
// Method: each chunk's string table is decoded and inlined (lib/chunk-strings.cjs); the client
// declares its packet ids as `X = Object.freeze({'List': 0x4d8, ...})`. Flag enums (every value
// below 100) are skipped. An enum's direction comes from how it is used, in its own chunk and in
// every chunk that imports it: `send(X.Name` is client -> server (C), `on(X.Name` / `['on'](X.Name`
// is server -> client (S). Enums used both ways are "CS"; enums never used that way (sound ids,
// constants, or ids sent through a wrapper function) are "?".
const fs = require('node:fs');
const path = require('node:path');
const { decodeTable, inline } = require('./lib/chunk-strings.cjs');

const ROOT = path.join(__dirname, '../..');

function enumsOf(text) {
  const out = [];
  const re = /(?<![\w$.])([A-Za-z_$][\w$]*)\s*=\s*Object\.freeze\(\{([^{}]*)\}\)/g;
  for (const m of text.matchAll(re)) {
    const parts = m[2].split(',').filter((s) => s.trim());
    const entries = [];
    for (const p of parts) {
      const e = /^\s*['"]?([A-Za-z_$][\w$]*)['"]?\s*:\s*(0x[0-9a-fA-F]+|\d+)\s*$/.exec(p);
      if (!e) { entries.length = 0; break; }
      entries.push({ name: e[1], id: Number(e[2]) });
    }
    if (entries.length && entries.some((e) => e.id >= 100)) out.push({ enumVar: m[1], entries });
  }
  return out;
}

// How a chunk uses a variable holding an enum: as packet ids it sends, or ids it listens to.
function usageOf(text, v) {
  const esc = v.replace(/\$/g, '\\$');
  return {
    send: new RegExp('send\\(\\s*' + esc + '\\.[A-Za-z_$]').test(text),
    on: new RegExp('(?:\\.on|\\[[\'"]on[\'"]\\]|\\.once)\\(\\s*' + esc + '\\.[A-Za-z_$]').test(text),
  };
}
const dirOf = (u) => (u.send && u.on ? 'CS' : u.send ? 'C' : u.on ? 'S' : '?');

// `export{qt as b,...}` -> Map(alias -> local).
function exportsOf(text) {
  const map = new Map();
  for (const m of text.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(',')) {
      const e = /^\s*([\w$]+)(?:\s+as\s+([\w$]+))?\s*$/.exec(part);
      if (e) map.set(e[2] || e[1], e[1]);
    }
  }
  return map;
}
// `import{b as X,...}from'./chunk-Y.js'` -> [{from, alias, local}].
function importsOf(text) {
  const out = [];
  for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]\.\/([^'"]+)['"]/g)) {
    for (const part of m[1].split(',')) {
      const e = /^\s*([\w$]+)(?:\s+as\s+([\w$]+))?\s*$/.exec(part);
      if (e) out.push({ from: m[2], alias: e[1], local: e[2] || e[1] });
    }
  }
  return out;
}

// chunks: Map(file -> inlined text). Returns the sorted opcode rows.
function extractFrom(chunks) {
  // "<chunk>|<local var>" -> [{text, local}] of every importing chunk.
  const users = new Map();
  const exported = new Map([...chunks].map(([file, text]) => [file, exportsOf(text)]));
  for (const [, text] of chunks) {
    for (const imp of importsOf(text)) {
      const local = exported.get(imp.from)?.get(imp.alias);
      if (!local) continue;
      const k = imp.from + '|' + local;
      if (!users.has(k)) users.set(k, []);
      users.get(k).push({ text, local: imp.local });
    }
  }
  const rows = [];
  for (const [file, text] of chunks) {
    for (const { enumVar, entries } of enumsOf(text)) {
      const u = usageOf(text, enumVar);
      for (const p of users.get(file + '|' + enumVar) || []) {
        const r = usageOf(p.text, p.local);
        u.send ||= r.send;
        u.on ||= r.on;
      }
      for (const e of entries) rows.push({ id: e.id, name: e.name, dir: dirOf(u), enum: enumVar, chunk: file });
    }
  }
  // Ids the client sends or listens to as bare numbers (`['on'](0x4a6, ...)`), outside any enum.
  const seen = new Set(rows.map((r) => r.dir + r.id));
  for (const [file, text] of chunks) {
    for (const [dir, re] of [['C', /send\(\s*(0x[0-9a-f]+|\d+)\s*,/gi], ['S', /(?:\.on|\[['"]on['"]\]|\.once)\(\s*(0x[0-9a-f]+|\d+)\s*,/gi]]) {
      for (const m of text.matchAll(re)) {
        const id = Number(m[1]);
        if (id < 100 || seen.has(dir + id) || seen.has('CS' + id)) continue;
        seen.add(dir + id);
        rows.push({ id, name: null, dir, enum: null, chunk: file });
      }
    }
  }
  return rows.sort((a, b) => a.id - b.id || a.chunk.localeCompare(b.chunk));
}

function extract(srcDir) {
  const chunks = new Map();
  for (const file of fs.readdirSync(srcDir).filter((f) => f.endsWith('.js')).sort()) {
    const raw = fs.readFileSync(path.join(srcDir, file), 'utf8');
    const dec = decodeTable(raw, file === 'main.js' ? 20000 : 12000);
    chunks.set(file, dec ? inline(raw, dec.table) : raw);
  }
  return extractFrom(chunks);
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const oi = args.indexOf('--out');
  const build = args.find((a, i) => !a.startsWith('--') && (oi < 0 || i !== oi + 1)) || '7c1bebf98598';
  const out = oi >= 0 ? args[oi + 1] : path.join(ROOT, 'resolved-data', `client-opcodes-${build}.json`);
  const rows = extract(path.join(ROOT, 'client/cdn-mct.tepaylink.vn/h5/v', build, 'src'));
  const json = JSON.stringify({ build, source: 'Extracted from the mirrored client by server/scripts/client-opcodes.cjs.', opcodes: rows })
    .replace(/\},\{/g, '},\n{');
  if (out === '-') process.stdout.write(json + '\n');
  else fs.writeFileSync(out, json + '\n');
  const by = rows.reduce((m, r) => ((m[r.dir] = (m[r.dir] || 0) + 1), m), {});
  console.error(`${rows.length} ids from ${new Set(rows.map((r) => r.chunk)).size} chunks`, by);
}

module.exports = { enumsOf, usageOf, exportsOf, importsOf, extractFrom, extract };
