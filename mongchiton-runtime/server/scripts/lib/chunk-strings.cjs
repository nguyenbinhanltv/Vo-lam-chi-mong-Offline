// Decoding of an obfuscated client chunk's string table, shared by decode-chunk.cjs and
// client-opcodes.cjs. See docs/CLIENT-CHUNKS.md.
const vm = require('node:vm');

function grab(t, start) {
  if (start < 0) throw Error('function not found');
  let depth = 0;
  for (let j = t.indexOf('{', start); j < t.length; j++) {
    if (t[j] === '{') depth++;
    else if (t[j] === '}' && --depth === 0) return t.slice(start, j + 1);
  }
  throw Error('unbalanced');
}

// Returns { decName, tableName, base, rotate, table } or null when the chunk has no string table.
// `table` maps the decoder's numeric argument to its string.
function decodeTable(t, count = 1200) {
  // The decoder is `function <name>(c, d) { c = c - 0x<base>; ... }`; the table is its sibling.
  const decoder = /function\s+([A-Za-z_$][\w$]*)\s*\(\s*(\w+)\s*,\s*(\w+)\s*\)\s*\{\s*\2\s*=\s*\2\s*-\s*(0x[0-9a-f]+)\s*;/.exec(t);
  if (!decoder) return null;
  const [, decName, , , baseHex] = decoder;
  const base = parseInt(baseHex, 16);
  // The table function is the one the decoder calls to get its array (const or var, per chunk).
  const tableName = (/(?:const|var|let)\s+\w+\s*=\s*([A-Za-z_$][\w$]*)\(\)/.exec(grab(t, t.indexOf('function ' + decName + '('))) || [])[1];
  if (!tableName) return null;
  const pieces = [grab(t, t.indexOf('function ' + tableName + '(')), grab(t, t.indexOf('function ' + decName + '('))];
  // Optional rotation IIFE: `(function(x, y){ ... }(<table>, 0x<checksum>))`.
  const rotate = new RegExp('\\(function\\([^)]*\\)\\{[\\s\\S]*?\\}\\(' + tableName + ',\\s*0x[0-9a-f]+\\)\\)').exec(t);
  const ctx = vm.createContext({});
  vm.runInContext(pieces.join('\n'), ctx);
  if (rotate) { try { vm.runInContext(rotate[0], ctx); } catch { /* table already in order */ } }
  const table = {};
  for (let i = base; i < base + count; i++) {
    try { const s = ctx[decName](i); if (typeof s === 'string') table[i] = s; } catch { /* past the end */ }
  }
  return { decName, tableName, base, rotate: !!rotate, table };
}

// Replaces decoder calls `x(0x1f4)` with their string literals and `["key"]` with `.key`, so that
// enums and property accesses read as plain source. Unknown indexes are left as they are.
function inline(t, table) {
  return t
    .replace(/\b[A-Za-z_$][\w$]?\(0x([0-9a-f]+)\)/g, (m, h) => {
      const v = table[parseInt(h, 16)];
      return v === undefined ? m : JSON.stringify(v);
    })
    .replace(/\[("[A-Za-z_$][\w$]*")\]/g, (m, k) => '.' + JSON.parse(k));
}

module.exports = { decodeTable, inline, grab };
