// The project's logo layer (src/brand.cjs, docs/LOGO-REPLACEMENT.md): pure checks of the route table and
// the asset set, plus static checks that our own pages use it.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { createBrand, ROUTES } = require("../src/brand.cjs");
const { MIRROR, LIVE } = require("../src/build.cjs");

const DIR = path.join(__dirname, "../public/brand");
const PUBLIC = path.join(__dirname, "../public");

// Canvas size of a WebP (VP8X extended header, which every transparent WebP has).
function webpSize(buf) {
  assert.equal(buf.toString("ascii", 0, 4), "RIFF");
  assert.equal(buf.toString("ascii", 8, 12), "WEBP");
  assert.equal(buf.toString("ascii", 12, 16), "VP8X", "transparent WebP uses the extended format");
  return [1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3)];
}
const pngSize = (buf) => [buf.readUInt32BE(16), buf.readUInt32BE(20)];

test("brand answers the logo URLs of both client builds and the root favicons", () => {
  const brand = createBrand({ enabled: true });
  for (const build of [MIRROR, LIVE]) {
    for (const [suffix, size] of [["", [1999, 1541]], ["-800", [800, 617]], ["-400", [400, 308]]]) {
      const asset = brand.serve(`/cdn/v/${build}/img/brand/logo-vlcm-origin${suffix}.webp`);
      assert.ok(asset, `${build} logo${suffix}`);
      assert.equal(asset.type, "image/webp");
      // Same canvas as the publisher's file, so the client's layouts (aspect-ratio 1999/1541) still fit.
      assert.deepEqual(webpSize(asset.data), size, `${build} logo${suffix} size`);
      assert.match(asset.etag, /^"b-[0-9a-f]{20}"$/);
    }
  }
  for (const p of ["/favicon.ico", "/auto/favicon.ico", "/choi/favicon.ico"]) {
    const asset = brand.serve(p);
    assert.equal(asset.type, "image/x-icon", p);
    assert.equal(asset.data.readUInt16LE(2), 1, "ICO header");
    assert.ok(asset.data.readUInt16LE(4) >= 3, "favicon carries 16, 32 and 48 px");
  }
  const touch = brand.serve("/apple-touch-icon.png");
  assert.equal(touch.type, "image/png");
  assert.deepEqual(pngSize(touch.data), [180, 180]);
});

test("every brand file in the route table and the documented set exists", () => {
  for (const file of new Set(ROUTES.values())) assert.ok(fs.existsSync(path.join(DIR, file)), file);
  const brand = createBrand({ enabled: true });
  for (const n of [16, 32, 48, 180, 192, 256, 512]) {
    const asset = brand.serve(`/brand/icon-${n}.png`);
    assert.ok(asset, `icon-${n}`);
    assert.deepEqual(pngSize(asset.data), [n, n]);
  }
  for (const f of ["logo.svg", "emblem.svg"]) {
    const asset = brand.serve(`/brand/${f}`);
    assert.equal(asset.type, "image/svg+xml", f);
    assert.match(asset.data.toString("utf8", 0, 200), /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 \d+ \d+"/);
  }
});

test("brand serves nothing else, and nothing at all when BRAND=0", () => {
  const brand = createBrand({ enabled: true });
  for (const p of [
    "/brand/../src/brand.cjs",
    "/brand/%2e%2e/src/brand.cjs",
    "/brand/%E0%A4%A",
    "/brand/",
    "/brand/missing.png",
    "/brand/source-wordmark.png", // generation masters are kept, not served
    "/cdn/v/29ee050459b0/img/brand/logo-vlcm-origin.webp", // not a build this server speaks
    `/cdn/v/${MIRROR}/img/brand/logo-18plus.svg`, // the age rating mark stays the publisher's
    `/cdn/v/${MIRROR}/img/brand/web-title-gumu.avif`,
    "/index.html",
  ]) assert.equal(brand.serve(p), null, p);
  const off = createBrand({ enabled: false });
  assert.equal(off.serve("/favicon.ico"), null);
  assert.equal(off.serve(`/cdn/v/${MIRROR}/img/brand/logo-vlcm-origin.webp`), null);
  assert.equal(off.serve("/brand/icon-32.png"), null);
});

test("the server's own pages use the brand files", () => {
  const register = fs.readFileSync(path.join(PUBLIC, "dang-ky.html"), "utf8");
  assert.match(register, /<link rel="icon" href="\/brand\/icon-32\.png" type="image\/png">/);
  assert.match(register, /<link rel="apple-touch-icon" href="\/brand\/icon-180\.png">/);
  assert.match(register, /<img src="\/brand\/logo-400\.webp"[^>]* alt="Võ Lâm Chân Mệnh">/);
  const admin = fs.readFileSync(path.join(PUBLIC, "admin.html"), "utf8");
  assert.match(admin, /<link rel="icon" href="\/brand\/icon-32\.png" type="image\/png">/);
  assert.match(admin, /<title>Quản trị — Võ Lâm Chân Mệnh<\/title>/);
  assert.doesNotMatch(admin, /Mộng Chí Tôn/);
  const base = fs.readFileSync(path.join(PUBLIC, "portal-theme/base.css"), "utf8");
  assert.doesNotMatch(base, /\.pt-logo\s*\{\s*display:\s*none/, "the portal shows its logo image");
  // Every /brand/ or /portal-theme/ file the pages reference exists.
  for (const [page, text] of [["dang-ky.html", register], ["admin.html", admin], ["base.css", base]]) {
    for (const [, dir, file] of text.matchAll(/\/(brand|portal-theme)\/([\w.-]+\.(?:png|webp|svg|ico|css))/g))
      assert.ok(fs.existsSync(path.join(PUBLIC, dir, file)), `${page} -> /${dir}/${file}`);
  }
});
