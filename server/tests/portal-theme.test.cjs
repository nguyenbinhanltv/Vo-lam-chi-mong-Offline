const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { createPortalTheme } = require("../src/portal-theme.cjs");

const { BUILD, MIRROR } = require("../src/build.cjs");
// The portal page of the build the server is set to (CLIENT_BUILD); app.cjs serves the same file.
const INDEX = path.join(__dirname, "../../client", BUILD === MIRROR ? "h5.mongchiton.vn" : "h5.mongchiton.vn.builds/" + BUILD, "index.html");
const quiet = { warn() {} };

test("portal theme injects its stylesheet and icons into the mirrored portal", () => {
  const html = fs.readFileSync(INDEX, "utf8");
  const out = createPortalTheme({ enabled: true, log: quiet }).injectPortal(html);
  assert.match(out, /css\/portal\.css" crossorigin="anonymous"><link rel="stylesheet" href="\/portal-theme\/theme\.css\?v=\w+">/);
  assert.match(out, /<link rel="icon" href="\/portal-theme\/icon-32\.png" type="image\/png">/);
  assert.match(out, /<link rel="apple-touch-icon" href="\/portal-theme\/icon-180\.png">/);
  // Scripts are untouched: same tags in the same order.
  const scripts = (s) => s.match(/<script[^>]*>/g);
  assert.deepEqual(scripts(out), scripts(html));
});

test("portal theme leaves the page alone when disabled or when the page does not match", () => {
  const html = fs.readFileSync(INDEX, "utf8");
  assert.equal(createPortalTheme({ enabled: false, log: quiet }).injectPortal(html), html);
  const warnings = [];
  const theme = createPortalTheme({ enabled: true, log: { warn: (m) => warnings.push(m) } });
  assert.equal(theme.injectPortal("<html></html>"), "<html></html>");
  theme.injectPortal("<html></html>");
  assert.equal(warnings.length, 1);
});

test("portal theme serves its own files only", () => {
  const theme = createPortalTheme({ enabled: true, log: quiet });
  for (const f of ["theme.css", "base.css", "bg.webp", "icon-32.png", "icon-180.png", "icon-256.png"]) {
    const asset = theme.serve(`/portal-theme/${f}`);
    assert.ok(asset, f);
    assert.ok(asset.data.length > 0, f);
  }
  assert.equal(theme.serve("/portal-theme/theme.css").type, "text/css; charset=utf-8");
  assert.equal(theme.serve("/portal-theme/../src/app.cjs"), null);
  assert.equal(theme.serve("/portal-theme/%2e%2e/src/app.cjs"), null);
  assert.equal(theme.serve("/portal-theme/missing.css"), null);
  assert.equal(theme.serve("/portal-theme/%E0%A4%A"), null);
  assert.equal(createPortalTheme({ enabled: false, log: quiet }).serve("/portal-theme/theme.css"), null);
});
