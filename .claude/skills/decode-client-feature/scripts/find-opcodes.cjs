// Lists the opcode enums in the client's chunks: frozen object literals like
//   var p=Object[e(0x143)]({'Open':0x2e4,'Biguan':0x2e8,...})
// and prints each entry as name, decimal id, hex id, chunk file and enum variable.
//
// Usage (from the repository root):
//   node ../.claude/skills/decode-client-feature/scripts/find-opcodes.cjs [filter] [--src <dir>] [--json]
//   filter: case-insensitive substring of the entry name, OR a decimal/hex id (e.g. 744, 0x2e8)
// Default --src is the mirrored build 7c1bebf98598.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const args = process.argv.slice(2);
let src = "client/cdn-mct.tepaylink.vn/h5/v/7c1bebf98598/src";
let json = false;
let filter = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--src") src = args[++i];
  else if (args[i] === "--json") json = true;
  else filter = args[i];
}
if (!fs.existsSync(src)) {
  console.error(`source dir not found: ${src} (run from the repository root or pass --src)`);
  process.exit(1);
}

let idFilter = null;
if (filter && /^(0x[0-9a-f]+|\d+)$/i.test(filter)) idFilter = Number(filter);

// `<var>=Object[...]({ 'Name':0xNN, ... })` — at least two numeric entries to count as an enum.
const enumRe = /([A-Za-z_$][\w$]*)\s*=\s*Object(?:\[[^\]]*\]|\.freeze)\(\{((?:\s*'[^']+'\s*:\s*-?(?:0x[0-9a-f]+|\d+)\s*,?){2,})\}\)/gi;
const entryRe = /'([^']+)'\s*:\s*(-?(?:0x[0-9a-f]+|\d+))/gi;

const rows = [];
for (const file of fs.readdirSync(src).filter((f) => f.endsWith(".js")).sort()) {
  const text = fs.readFileSync(path.join(src, file), "utf8");
  for (const m of text.matchAll(enumRe)) {
    for (const e of m[2].matchAll(entryRe)) {
      const id = Number(e[2]);
      const row = { name: e[1], id, hex: "0x" + id.toString(16), chunk: file, enumVar: m[1] };
      if (idFilter !== null ? id === idFilter : !filter || row.name.toLowerCase().includes(filter.toLowerCase()))
        rows.push(row);
    }
  }
}

if (json) process.stdout.write(JSON.stringify(rows, null, 1) + "\n");
else for (const r of rows) console.log(`${r.name.padEnd(24)} ${String(r.id).padStart(6)} ${r.hex.padEnd(8)} ${r.chunk} (${r.enumVar})`);
console.error(`${rows.length} entries`);
