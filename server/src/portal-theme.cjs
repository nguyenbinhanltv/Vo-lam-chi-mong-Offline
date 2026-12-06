// Serve-time theme for the pages outside the game: the original portal (login + server select,
// client/h5.mongchiton.vn/index.html) and our register page (server/public/dang-ky.html).
//
// The portal's DOM is built by the mirrored portal-main.js and is never edited. This layer only
// adds a stylesheet after the portal's own portal.css (so it wins on equal specificity) and points
// the favicon at the project's icon (server/public/brand/, src/brand.cjs). Behaviour is untouched: same elements, same handlers, same
// /lapi and /api calls. Files are served from server/public/portal-theme/ at /portal-theme/*.
//
// PORTAL_THEME=0 serves the portal exactly as mirrored (and /portal-theme/* is a 404).
const fs = require("fs");
const path = require("path");

const DIR = path.join(__dirname, "../public/portal-theme");
const PREFIX = "/portal-theme/";
const MIME = {
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

// Exact strings in the portal index.html of the build being served (src/build.cjs; the live build's
// portal page differs from the mirror's only in the build id). Each must occur once, otherwise the page
// is served unthemed and a warning is logged once.
const PORTAL_CSS = 'href="https://cdn-mct.tepaylink.vn/h5/v/' + require('./build.cjs').BUILD + '/css/portal.css" crossorigin="anonymous">';
const ICON = '<link rel="icon" href="favicon.ico" sizes="any">';
const TOUCH_ICON = '<link rel="apple-touch-icon" href="apple-touch-icon.png">';

function count(text, find) {
  let n = 0;
  for (let i = text.indexOf(find); i >= 0; i = text.indexOf(find, i + find.length)) n++;
  return n;
}

function createPortalTheme({ enabled = process.env.PORTAL_THEME !== "0", dir = DIR, log = console } = {}) {
  let warned = false;
  const version = () => {
    // Cache-buster for theme.css: its mtime, so an edited theme is picked up on reload.
    try {
      return Math.floor(fs.statSync(path.join(dir, "theme.css")).mtimeMs).toString(36);
    } catch {
      return "0";
    }
  };

  // Rewrites the portal index.html (raw mirrored text, before the CDN domain rewrite).
  function injectPortal(text) {
    if (!enabled) return text;
    if ([PORTAL_CSS, ICON, TOUCH_ICON].some((s) => count(text, s) !== 1)) {
      if (!warned) log.warn("[portal-theme] portal index.html did not match; serving it unthemed");
      warned = true;
      return text;
    }
    const v = version();
    return text
      .replace(PORTAL_CSS, `${PORTAL_CSS}<link rel="stylesheet" href="${PREFIX}theme.css?v=${v}">`)
      .replace(ICON, `<link rel="icon" href="/brand/icon-32.png" type="image/png">`)
      .replace(TOUCH_ICON, `<link rel="apple-touch-icon" href="/brand/icon-180.png">`);
  }

  // Static files under /portal-theme/. Returns null when the path is not ours or the file is absent.
  function serve(p) {
    if (!enabled || !p.startsWith(PREFIX)) return null;
    let rel;
    try {
      rel = decodeURIComponent(p.slice(PREFIX.length));
    } catch {
      return null;
    }
    const file = path.resolve(dir, rel);
    if (!file.startsWith(dir + path.sep)) return null;
    const type = MIME[path.extname(file).toLowerCase()];
    if (!type || !fs.existsSync(file) || !fs.statSync(file).isFile()) return null;
    return { type, data: fs.readFileSync(file) };
  }

  return { enabled, injectPortal, serve, version, prefix: PREFIX };
}

module.exports = { createPortalTheme };
