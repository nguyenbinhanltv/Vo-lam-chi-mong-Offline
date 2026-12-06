// Spawning test for the logo layer (src/brand.cjs): the real server answers the publisher's logo URLs of
// both client builds and the root favicons with the project's files, revalidates with an ETag, and
// BRAND=0 serves the mirrored originals again. OFFLINE=1, so nothing is fetched upstream.
// Ports 43660-43662. (Rerun on EADDRINUSE / spawn timeout.)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs"), fsp = require("node:fs/promises"), os = require("node:os"), path = require("node:path");
const { MIRROR, LIVE } = require("../src/build.cjs");

const ROOT = path.join(__dirname, "../..");
const BRAND = path.join(__dirname, "../public/brand");
const CDN = path.join(ROOT, "client/cdn-mct.tepaylink.vn/h5");

async function withServer(port, env, fn) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "mct-brand-"));
  const child = spawn(process.execPath, ["server/index.cjs"], {
    cwd: ROOT,
    env: { ...process.env, OPEN_LOGIN: "1", OFFLINE: "1", MYSQL_URL: "", REDIS_URL: "", PORT: String(port),
      STATE_FILE: path.join(dir, "state.json"), CDN_MISS_LOG: path.join(dir, "miss.log"), SAVE_INTERVAL_MS: "60000", ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  try {
    await once(child.stdout, "data");
    await fn((p, headers) => fetch(`http://127.0.0.1:${port}${p}`, { headers }));
  } finally {
    if (child.exitCode === null) { const exit = once(child, "exit"); child.kill(); await exit; }
    await fsp.rm(dir, { recursive: true, force: true });
  }
}

const bytes = async (res) => Buffer.from(await res.arrayBuffer());
const LOGOS = [["", "logo-1999.webp"], ["-800", "logo-800.webp"], ["-400", "logo-400.webp"]];

for (const [port, build] of [[43660, ""], [43661, LIVE]]) {
  test(`brand overrides the logo and favicons (CLIENT_BUILD=${build || "default"})`, { timeout: 20000 }, async () => {
    await withServer(port, { CLIENT_BUILD: build }, async (get) => {
      for (const b of [MIRROR, LIVE]) {
        for (const [suffix, file] of LOGOS) {
          const res = await get(`/cdn/v/${b}/img/brand/logo-vlcm-origin${suffix}.webp`);
          assert.equal(res.status, 200, `${b}${suffix}`);
          assert.equal(res.headers.get("content-type"), "image/webp");
          assert.equal(res.headers.get("cache-control"), "no-cache");
          assert.deepEqual(await bytes(res), fs.readFileSync(path.join(BRAND, file)), `${b}${suffix} is the project's logo`);
          const again = await get(`/cdn/v/${b}/img/brand/logo-vlcm-origin${suffix}.webp`, { "if-none-match": res.headers.get("etag") });
          assert.equal(again.status, 304);
        }
      }
      for (const [p, file] of [["/favicon.ico", "favicon.ico"], ["/auto/favicon.ico", "favicon.ico"], ["/apple-touch-icon.png", "icon-180.png"], ["/brand/logo.svg", "logo.svg"]]) {
        const res = await get(p);
        assert.equal(res.status, 200, p);
        assert.deepEqual(await bytes(res), fs.readFileSync(path.join(BRAND, file)), p);
      }
      assert.equal((await get("/brand/source-wordmark.png")).status, 404);
      // The portal page links the brand favicon (portal theme), whichever build's page is served.
      const portal = await (await get("/")).text();
      assert.match(portal, /<link rel="icon" href="\/brand\/icon-32\.png" type="image\/png">/);
    });
  });
}

test("BRAND=0 serves the mirrored logo again", { timeout: 20000 }, async () => {
  await withServer(43662, { BRAND: "0" }, async (get) => {
    const p = `v/${MIRROR}/img/brand/logo-vlcm-origin-400.webp`;
    const res = await get("/cdn/" + p);
    assert.equal(res.status, 200);
    assert.deepEqual(await bytes(res), fs.readFileSync(path.join(CDN, p)));
    assert.equal((await get("/brand/icon-32.png")).status, 404);
  });
});
