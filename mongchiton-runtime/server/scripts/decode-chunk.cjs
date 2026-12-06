// Decodes one obfuscated client chunk's string table. See docs/CLIENT-CHUNKS.md.
// Usage: node decode-chunk.cjs <path-to-chunk.js> [count]
const fs = require('node:fs');
const { decodeTable } = require('./lib/chunk-strings.cjs');

const file = process.argv[2];
const count = Number(process.argv[3] || 1200);
const t = fs.readFileSync(file, 'utf8');
const r = decodeTable(t, count);
if (!r) { console.error('no decoder or table found in', file); process.exit(1); }
console.error(`decoder=${r.decName} table=${r.tableName} base=0x${r.base.toString(16)} rotate=${r.rotate} decoded=${Object.keys(r.table).length}`);
process.stdout.write(JSON.stringify(r.table, null, 1));
