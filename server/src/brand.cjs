// The project's own logo ("Võ Lâm Chân Mệnh", design "Mặc Long"), served in place of the publisher's.
//
// Both client builds load every logo through three fixed files, img/brand/logo-vlcm-origin{,-800,-400}.webp
// (portal .pt-logo, loading screen, web login, multi-tab desk; decoded from chunk-DIDV7LM4 / auto-main in
// 7c1bebf98598 and chunk-F5UKQ2XO / auto-main in c4e0fb041d42). The pages ask for /favicon.ico and
// /apple-touch-icon.png. This layer answers those paths from server/public/brand/ before the static
// handler, so client/ stays untouched and no chunk needs a patch. Files of our own pages are under /brand/*.
//
// BRAND=0 serves the mirrored originals. docs/LOGO-REPLACEMENT.md has the inventory and the asset set.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { MIRROR, LIVE } = require("./build.cjs");

const DIR = path.join(__dirname, "../public/brand");
const PREFIX = "/brand/";
const MIME = {
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

// Request path -> brand file. Every known build id is covered, whichever one CLIENT_BUILD selects.
const ROUTES = new Map([
  ["/favicon.ico", "favicon.ico"],
  ["/auto/favicon.ico", "favicon.ico"],
  ["/choi/favicon.ico", "favicon.ico"],
  ["/apple-touch-icon.png", "icon-180.png"],
]);
for (const build of [MIRROR, LIVE]) {
  const base = `/cdn/v/${build}/img/brand/logo-vlcm-origin`;
  ROUTES.set(`${base}.webp`, "logo-1999.webp");
  ROUTES.set(`${base}-800.webp`, "logo-800.webp");
  ROUTES.set(`${base}-400.webp`, "logo-400.webp");
}

function createBrand({ enabled = process.env.BRAND !== "0", dir = DIR } = {}) {
  const cache = new Map(); // file -> { mtimeMs, data, etag }

  function load(name) {
    const file = path.resolve(dir, name);
    if (!file.startsWith(dir + path.sep)) return null;
    const type = MIME[path.extname(file).toLowerCase()];
    let stat;
    try {
      stat = fs.statSync(file);
    } catch {
      return null;
    }
    if (!type || !stat.isFile()) return null;
    let hit = cache.get(file);
    if (!hit || hit.mtimeMs !== stat.mtimeMs) {
      const data = fs.readFileSync(file);
      hit = { mtimeMs: stat.mtimeMs, data, etag: '"b-' + crypto.createHash("sha1").update(data).digest("hex").slice(0, 20) + '"' };
      cache.set(file, hit);
    }
    return { type, data: hit.data, etag: hit.etag };
  }

  // Returns { type, data, etag } for a path this layer owns, otherwise null.
  function serve(p) {
    if (!enabled) return null;
    const mapped = ROUTES.get(p);
    if (mapped) return load(mapped);
    if (!p.startsWith(PREFIX)) return null;
    let rel;
    try {
      rel = decodeURIComponent(p.slice(PREFIX.length));
    } catch {
      return null;
    }
    // source-*.png are the generation masters: kept in the repo, not served.
    if (!rel || rel.includes("/") || rel.includes("\\") || rel.startsWith("source-")) return null;
    return load(rel);
  }

  return { enabled, serve, prefix: PREFIX, routes: ROUTES };
}

module.exports = { createBrand, ROUTES };
