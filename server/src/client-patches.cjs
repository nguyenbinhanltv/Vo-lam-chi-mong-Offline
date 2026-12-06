// Serve-time patches for the mirrored client. The files under client/ are never edited: the static
// handler in app.cjs passes each text response through apply() after the domain rewrite.
//
// Every patch is an exact-string replacement keyed by the file's path under the CDN root, and its
// `find` must occur exactly once in that file. If any patch of a file does not (another client
// build, a re-mirrored chunk), the whole file is served unpatched and a warning is logged once,
// rather than serving a half-patched chunk. CLIENT_PATCHES=0 turns the layer off.
//
// The obfuscated chunks keep their strings in an encoded table, so the patches replace the
// decoder call at the use site (`d(0x424)`) with a string literal. Recover a call's text with
// `node server/scripts/decode-chunk.cjs <chunk.js>` (docs/CLIENT-CHUNKS.md).
//
// The current set rewrites the copy of the quest gates this server removed, and hides the two
// event-bar buttons that lead to the publisher's launcher and top-up. The quest gates
// themselves are server-driven and are opened in gameplay/unlocks.cjs and gameplay/weapon.cjs.
// See docs/FEATURE-UNLOCKS.md.
// Each client build has its own list (the chunk names and decoder calls differ); CLIENT_BUILD picks one
// (src/build.cjs). The live build's sites were found by decoding its string tables for the same texts.
const crypto = require('crypto');
const clientBuild = require('./build.cjs');

const BUILD = 'v/' + clientBuild.MIRROR + '/src/';
const MIRROR_PATCHES = Object.freeze([
  {
    id: 'anqi-tip',
    file: BUILD + 'chunk-X7RXBXQZ.js',
    // "Hoàn thành nhiệm vụ phụ tuyến cấp 14 có thể nhận được Ám khí"
    find: "'anqiTip':d(0x424)",
    replace: "'anqiTip':\"Nhân vật đạt cấp 14 sẽ nhận được Ám khí\"",
  },
  {
    id: 'bow-tip',
    file: BUILD + 'chunk-X7RXBXQZ.js',
    // "Hoàn thành nhiệm vụ phụ tuyến cấp 60 có thể nhận được Cung tên"
    find: "'bowTip':d(0x3b8)",
    replace: "'bowTip':\"Nhân vật đạt cấp 60 sẽ nhận được Cung tên\"",
  },
  {
    id: 'anqi-view-none',
    file: BUILD + 'chunk-X7RXBXQZ.js',
    // "Đối phương chưa hoàn thành nhiệm vụ phụ tuyến cấp 14, không thể xem"
    find: "'viewNone':d(0x490)",
    replace: "'viewNone':\"Đối phương chưa có Ám khí, không thể xem\"",
  },
  {
    id: 'dantian-tip',
    file: BUILD + 'chunk-3LTENEVM.js',
    // "Hoàn thành nhiệm vụ phụ tuyến cấp 65 có thể tu luyện cấp kế tiếp" (Đan điền tab tooltip)
    find: ',e=c(0x1f4),',
    replace: ',e="Nhân vật đạt cấp 65 có thể tu luyện Đan Điền",',
  },
  {
    id: 'dantian-guide',
    file: BUILD + 'main.js',
    // "Đan điền: mở sau nhiệm vụ của Trưởng Lão ở Tương Dương;\nnâng cấp tầng để tăng thuộc tính."
    find: "'text':()=>b(0x2c83)",
    replace: "'text':()=>\"Đan điền: mở khi đạt cấp 65;\\nnâng cấp tầng để tăng thuộc tính.\"",
  },
  {
    id: 'eventbar-hide-launcher-nap',
    file: 'v/7c1bebf98598/css/eventbar.css',
    // The event-bar buttons "Tải Launcher" (downloads the publisher's PC launcher) and "Nạp" (the
    // publisher's TPoint top-up) both lead off-site to services this server does not run. main.js
    // builds them as `.ev-tai-launcher` / `.ev-nap` and toggles them itself, so they are hidden in
    // CSS with !important, which also beats any inline display main.js sets.
    find: '.ev-tro-chien,.ev-cam-nang,.ev-tai-launcher,.ev-nap{',
    replace: '.ev-tai-launcher,.ev-nap{display:none!important}.ev-tro-chien,.ev-cam-nang,.ev-tai-launcher,.ev-nap{',
  },
]);

// Build c4e0fb041d42: the same texts, at their new sites. Its main.js also gained a second Đan điền guide
// step ('text':()=>b(0xa1b), the same words on one line), patched the same way. The settings entry
// 'info':b(0x179f) ("Đan điền mở sau nhiệm vụ của Trưởng Lão ở Tương Dương, ...") occurs twice with the same
// context, so it cannot be an exact-once patch and is left as is.
const LIVE = 'v/' + clientBuild.LIVE + '/src/';
const LIVE_PATCHES = Object.freeze([
  { id: 'anqi-tip', file: LIVE + 'chunk-M24PM2CQ.js', find: "'anqiTip':f(0x362)", replace: MIRROR_PATCHES[0].replace },
  { id: 'bow-tip', file: LIVE + 'chunk-M24PM2CQ.js', find: "'bowTip':f(0x1e5)", replace: MIRROR_PATCHES[1].replace },
  { id: 'anqi-view-none', file: LIVE + 'chunk-M24PM2CQ.js', find: "'viewNone':f(0x136)", replace: MIRROR_PATCHES[2].replace },
  {
    id: 'dantian-tip',
    file: LIVE + 'chunk-RPVXSAR3.js',
    find: ',l=i(0x1f0),',
    replace: ',l="Nhân vật đạt cấp 65 có thể tu luyện Đan Điền",',
  },
  { id: 'dantian-guide', file: LIVE + 'main.js', find: "'text':()=>b(0x2db2)", replace: MIRROR_PATCHES[4].replace },
  {
    id: 'dantian-guide-2',
    file: LIVE + 'main.js',
    // "Đan điền: mở sau nhiệm vụ của Trưởng Lão ở Tương Dương; nâng cấp tầng để tăng thuộc tính."
    find: "'text':()=>b(0xa1b)",
    replace: "'text':()=>\"Đan điền: mở khi đạt cấp 65; nâng cấp tầng để tăng thuộc tính.\"",
  },
  {
    id: 'eventbar-hide-launcher-nap',
    file: 'v/' + clientBuild.LIVE + '/css/eventbar.css',
    find: MIRROR_PATCHES[5].find,
    replace: MIRROR_PATCHES[5].replace,
  },
]);
const PATCHES_BY_BUILD = Object.freeze({ [clientBuild.MIRROR]: MIRROR_PATCHES, [clientBuild.LIVE]: LIVE_PATCHES });
const PATCHES = PATCHES_BY_BUILD[clientBuild.BUILD];

function count(text, find) {
  let n = 0;
  for (let i = text.indexOf(find); i >= 0; i = text.indexOf(find, i + find.length)) n++;
  return n;
}

function createPatcher({ enabled = process.env.CLIENT_PATCHES !== '0', patches = PATCHES, warn = console.warn } = {}) {
  const byFile = new Map();
  for (const p of patches) {
    if (!p.find || p.find === p.replace) throw Error('client patch ' + p.id + ': empty or no-op');
    if (!byFile.has(p.file)) byFile.set(p.file, []);
    byFile.get(p.file).push(p);
  }
  const warned = new Set();
  // file -> {key, text, etag}: the last result, so a 1.9 MB main.js is patched once per content.
  const cache = new Map();

  // Returns { text, applied: [ids], etag } where etag is set only when the file was patched.
  function apply(file, text) {
    const list = enabled ? byFile.get(file) : undefined;
    if (!list) return { text, applied: [], etag: null };
    const key = crypto.createHash('sha1').update(text).digest('hex');
    const hit = cache.get(file);
    if (hit && hit.key === key) return hit.result;
    const bad = list.filter((p) => count(text, p.find) !== 1);
    let result;
    if (bad.length) {
      if (!warned.has(file + key)) {
        warned.add(file + key);
        warn(
          `[client-patches] ${file}: ${bad.map((p) => `${p.id} (khớp ${count(text, p.find)} lần, cần đúng 1)`).join(', ')}` +
            ' — phục vụ file gốc không vá. Bản client khác build ' + clientBuild.BUILD + '? Cập nhật server/src/client-patches.cjs.',
        );
      }
      result = { text, applied: [], etag: null };
    } else {
      let out = text;
      for (const p of list) out = out.replace(p.find, () => p.replace);
      const etag = '"vlcm-' + crypto.createHash('sha1').update(out).digest('hex').slice(0, 20) + '"';
      result = { text: out, applied: list.map((p) => p.id), etag };
    }
    cache.set(file, { key, result });
    return result;
  }
  return { apply, enabled, files: [...byFile.keys()] };
}

module.exports = { createPatcher, PATCHES, PATCHES_BY_BUILD, count };
