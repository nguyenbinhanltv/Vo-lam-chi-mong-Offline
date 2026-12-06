# Logo replacement plan: "Võ Lâm Chân Mệnh"

Status: implemented (C1-C5, C7, tests T1-T5). C6 (manifest icons) is not done, by choice. §1 describes
the state before the change, and §6 records what changed.

Chosen design: **"Mặc Long" (Ink Dragon)**, picked from three concepts (A Kiếm Ấn, B Mặc Long, C Tứ Phái).
"VÕ LÂM" is written in black dry-brush strokes over a jade-green glow, with a jade dragon coiled through the
letters. "CHÂN MỆNH" sits below in polished gold capitals on an ornamented gold bar. The square emblem
used for favicons and app icons shows the same dragon wrapped around a brush-stroke "V" on a dark round
plate with a thin gold ring. Both masters were generated with Codex (image generation) on a transparent
background. Every other size was rendered from them.

This plan swaps the publisher's logo ("VLCM Origin" wordmark, the four-colour sword favicon) for the project's
new "Võ Lâm Chân Mệnh" logo everywhere a player or operator sees it. It covers both client builds:
`7c1bebf98598` (the default mirror) and `c4e0fb041d42` (`CLIENT_BUILD=c4e0fb041d42`, `src/build.cjs`).

Hard rules, same as the rest of the server:

- `client/` is never edited. Every image swap happens at serve time, either through an override route that
  answers before the static handler, or through a portal-theme/`client-patches.cjs` text change.
- The whole layer can be turned off. `BRAND=0` serves the original logo files and favicons as mirrored.
- No production host, account or domain goes into any new file.

## 1. Inventory: where the current logo appears

The client loads every logo through three files and two root favicons. The obfuscated chunks keep the file
names in their string tables. They were found with `node server/scripts/decode-chunk.cjs <chunk>`.

| # | Surface | What loads it | 7c1bebf98598 site | c4e0fb041d42 site |
|---|---|---|---|---|
| L1 | Wordmark, large (`.pt-logo` on the portal, loading screen, web login) | `img/brand/logo-vlcm-origin.webp` (1999×1541) | `chunk-DIDV7LM4.js` d(290) | `chunk-F5UKQ2XO.js` d(512) |
| L2 | Wordmark, 800 w (`srcset`) | `img/brand/logo-vlcm-origin-800.webp` (800×617) | `chunk-DIDV7LM4.js` d(302) | `chunk-F5UKQ2XO.js` d(494) |
| L3 | Wordmark, 400 w (portal `srcset`, multi-tab desk `ab-logo`) | `img/brand/logo-vlcm-origin-400.webp` (400×308) | `chunk-DIDV7LM4.js` d(187), `auto-main.js` d(944) | `chunk-F5UKQ2XO.js` d(517), `auto-main.js` d(1007) |
| L4 | In-game loading logo (`lg-loading-logo`) and web-login logo (`mk-wl-logo`, `mk-wl-logo-anh`) | the L1-L3 files through the brand chunk | `chunk-UKOFG5EB.js`, `m-web-login-ZYQKXINX.js` | `chunk-KQRUKCU5.js`, web-login chunk of that build |
| F1 | Portal favicon + touch icon | `<link rel="icon" href="favicon.ico">`, `apple-touch-icon.png` in the portal `index.html` | already rewritten by `src/portal-theme.cjs` to `/portal-theme/icon-32.png`, `icon-180.png` | same (`PORTAL_INDEX` includes `h5.mongchiton.vn.builds/c4e0fb041d42/index.html`) |
| F2 | Game page `/choi/` favicon + touch icon + PWA icon | `/favicon.ico`, `/apple-touch-icon.png`, `choi/manifest.webmanifest` icons | `client/h5.mongchiton.vn/{favicon.ico,apple-touch-icon.png}` | builds dir has no own copy, so it falls back to the mirror files |
| F3 | Multi-tab desk `/auto/` favicon + PWA icon | `auto/index.html` `favicon.ico` (relative, so `/auto/favicon.ico`), `auto.webmanifest` → `/apple-touch-icon.png` | as F2 | as F2 |
| P1 | Portal brand block (icon + wordmark text) | `server/public/portal-theme/base.css` `.pt-brand::before` with `--t-icon` (`theme.css`: `icon-256.png`). `.pt-logo` is hidden. | theme | theme |
| P2 | Register page `/dang-ky/` | `server/public/dang-ky.html` `<link rel=icon>` + touch icon → `/portal-theme/icon-32.png`, `icon-180.png` | n/a (server page) | n/a |
| P3 | Admin page `/admin/` | `server/public/admin.html` has no favicon, and its title says "Mộng Chí Tôn" | n/a | n/a |
| X1 | Age badge | `img/brand/logo-18plus.svg` | unchanged: it is a rating mark, not the game logo | unchanged |
| X2 | Legacy Laya skin logo | `art/program526/skin/loginui.tse/ui.login.logo.png` (140×141, old Chinese title) | Check in the browser whether any screen still draws it (§4 B7). Override it only if one does. | same |
| X3 | Sect title/hero art | `img/brand/web-title-*.avif`, `web-hero-*.avif` (portal and register backgrounds) | unchanged: character art, not the logo | unchanged |

`client-patches.cjs` has no logo patch today. None is needed, because the chunks load the files by fixed
names and an override route can answer those names directly. That avoids per-build decoder-call patches.

## 2. New asset set (`server/public/brand/`)

The files were produced from the chosen concept. The artwork is painted raster art from image generation.
The two `.svg` files are therefore scalable wrappers: each holds an embedded WebP inside a sized `viewBox`,
so they drop in anywhere an SVG is accepted. They are not hand-drawn vector paths. Redrawing as true vector
is optional follow-up work.

| File | Size | Replaces |
|---|---|---|
| `source-wordmark.png`, `source-emblem.png` | 1430×1100 and 1254×1254, transparent | Codex masters (re-export from these) |
| `logo.svg` | viewBox 1999×1541 | wordmark wrapper |
| `logo-1999.webp`, `logo-1999.png` | 1999×1541, transparent | L1 |
| `logo-800.webp`, `logo-800.png` | 800×617 | L2 |
| `logo-400.webp`, `logo-400.png` | 400×308 | L3 |
| `emblem.svg` | viewBox 512×512 | square icon wrapper |
| `icon-16.png`, `icon-32.png`, `icon-48.png` | square | favicon sizes |
| `icon-180.png` | 180×180, opaque background | apple-touch icon |
| `icon-192.png`, `icon-512.png` | square | PWA manifest icons |
| `icon-256.png` | 256×256 | portal brand block (P1) |
| `favicon.ico` | 16+32+48 | F2, F3, `/favicon.ico` |

`logo-1999.*` is upscaled from the 1430 px master, while the 800 and 400 sizes are downscaled. The 1999 px
file is only fetched on large, high-DPI screens. Regenerate it at native size if it looks soft there (B1).
`logo-1999.png` (3.3 MB) is for reference only: the server routes serve the WebP files. Drop the PNG from
the commit if repo size matters. The apple-touch icon is opaque (`#0d0b10` plate), and all other icons
are transparent outside the round plate.

The wordmark keeps the original aspect ratio, 1999:1541. The portal CSS sets
`.pt-logo { aspect-ratio: 1999 / 1541 }`, and the loading screens size the image the same way. The new
logo therefore drops into every existing layout without any CSS change.

## 3. Changes, file by file

### C1. New module `server/src/brand.cjs`

`createBrand({ enabled = process.env.BRAND !== "0", dir })` returns `{ enabled, serve(p) }`. `serve`
maps a small fixed table and returns `{ type, data, etag }` or `null`:

- `/cdn/v/<build>/img/brand/logo-vlcm-origin.webp` → `logo-1999.webp`, and the same for `-800` and `-400`.
  `<build>` must be in `build.cjs` `KNOWN` (`MIRROR`, `LIVE`), so both builds are covered whichever one
  `CLIENT_BUILD` selects.
- `/favicon.ico`, `/auto/favicon.ico`, `/choi/favicon.ico` → `favicon.ico`.
- `/apple-touch-icon.png` → `icon-180.png`.
- `/brand/<file>` → any file in the asset table, for pages that link the new files directly.

Responses carry `Cache-Control: no-cache` and an ETag of the bytes, the same as patched files in app.cjs.
Browsers that cached the original `/cdn` logo then revalidate and pick up the new one.

### C2. `server/src/app.cjs`

Call `brand.serve(p)` right after the `portalTheme.prefix` block, before `rel`/`base` are resolved. That
way the brand files win over the mirror, the `WEB_BUILD` override and the upstream CDN fetch. Answer 304
when `If-None-Match` matches. Nothing else in the static handler changes.

### C3. `server/src/portal-theme.cjs` and `server/public/portal-theme/`

- Point `injectPortal` at `/brand/icon-32.png` and `/brand/icon-180.png`, and delete the old
  `icon-{32,180,256}.png` from `server/public/portal-theme/`, so there is one copy of each icon.
- `base.css` "Brand" block: show the new wordmark instead of icon + text. Un-hide `.pt-brand .pt-logo`
  (the portal's own `<img>` now gets the new logo through C1) and hide `.pt-brand::before` and `.pt-title`
  visually, keeping `.pt-title` for screen readers. The hard-coded `--t-domain` default in `base.css`
  should go at the same time (see the note at the end).
- `theme.css`: drop `--t-icon*` and `--t-brand-ink/muted/shadow`, which are no longer used, and drop the brand plate (`--t-brand-plate: none`), because the wordmark carries its own glow.

### C4. `server/public/dang-ky.html`

Point the icon links at `/brand/icon-32.png` and `/brand/icon-180.png`. Add the wordmark
`<img src="/brand/logo-400.webp" alt="Võ Lâm Chân Mệnh" width="400" height="308">` at the top of the card,
where the page title is now. The page's CSP is `img-src 'self' data:`, so `/brand/` is allowed.

### C5. `server/public/admin.html`

Add `<link rel="icon" href="/brand/icon-32.png" type="image/png">`. Change the title to
"Quản trị — Võ Lâm Chân Mệnh". Optionally add the 32 px emblem to the header (static `<img>`, no
innerHTML).

### C6. Manifests (F2, F3)

The manifest bodies stay as mirrored. They reference `/apple-touch-icon.png`, which C1 now answers. To
offer the 192/512 PWA icons, add two exact-string patches in `client-patches.cjs`, one per manifest, per
build. Do this only if installability matters. The manifests are served as text from the web root, not
the CDN, so this needs a small extension: `apply()` today runs for CDN files only. The default plan skips
this.

### C7. Docs

- `README.md` (Vietnamese): add a short "Logo" note: where the brand files live, `BRAND=0`.
- `CLAUDE.md`: one bullet under "Newer subsystems" for `src/brand.cjs`.
- `docs/ASSET-AUDIT.md`: has no `logo-vlcm-origin*` rows (they were never misses), so nothing to change.
- `.env.example`: add `BRAND=` with a comment.

## 4. Tests and browser checks

### Automated (`node:test`)

| Test | Covers |
|---|---|
| T1 `server/tests/brand.test.cjs` (pure): every table entry resolves to an existing file with the right MIME type, and the wordmark files have the exact sizes 1999×1541, 800×617 and 400×308 (read the WebP `VP8X` header). | C1, §2 |
| T2 same file: `serve()` returns `null` for an unknown build id, path traversal (`/brand/../app.cjs`), `/cdn/v/<build>/img/brand/logo-18plus.svg`, and everything when `enabled:false`. | C1, X1 |
| T3 `server/tests/brand.spawn.test.cjs` (new unused port): spawn with `OFFLINE=1`, and with `CLIENT_BUILD` unset and then `=c4e0fb041d42`. GET the three logo URLs for **both** build ids, `/favicon.ico`, `/auto/favicon.ico`, `/apple-touch-icon.png`, `/brand/logo.svg`, and assert the bytes equal the brand files plus a 304 on a matching `If-None-Match`. With `BRAND=0`, assert the mirrored bytes come back. | C1, C2, both builds |
| T4 `portal-theme.test.cjs`: update the icon assertions to the new hrefs, and assert the `.pt-logo` rule no longer contains `display: none`. Run it twice, with `CLIENT_BUILD` unset and with `=c4e0fb041d42` (the test already reads the selected build's portal page). | C3 |
| T5 small static checks: `dang-ky.html` and `admin.html` reference `/brand/icon-32.png`, and `admin.html` has no "Mộng Chí Tôn" title. | C4, C5 |
| T6 the full `npm test` under both `CLIENT_BUILD` values. | regressions |

### Browser (built-in browser, `npm start` with `OPEN_LOGIN=1`, once per build)

| Check | Expect |
|---|---|
| B1 `/` portal, desktop and mobile (375×812) | new wordmark in the brand block, sharp, not cropped, no layout shift; tab favicon is the new emblem; Network shows the `logo-vlcm-origin*.webp` requests served by the override (200/304, `no-cache`) |
| B2 server list (after login) | brand block still lays out with the wider card |
| B3 `/choi/` game load | the loading screen (`lg-loading-logo`) shows the new wordmark; favicon is new |
| B4 web-login screen inside `/choi/` (if reachable) | `mk-wl-logo` shows the new wordmark |
| B5 `/auto/` multi-tab desk | `ab-logo` shows the new 400 w wordmark; favicon is new |
| B6 `/dang-ky/`, `/admin/` | wordmark/favicon present; console clean (no CSP errors) |
| B7 search the console and Network for any `ui.login.logo.png` request | if one is seen, add it to the C1 table (X2); otherwise leave it |
| B8 `BRAND=0` | the original logo and favicons are back |
| B9 dark and light tabs | favicon readable on both (emblem has its own background plate) |

Save screenshots for the PR. Don't commit them.

## 5. Order of work

1. C1 + T1/T2. 2. C2 + T3. 3. C3 + T4. 4. C4/C5 + T5. 5. C7. 6. T6, then B1-B9 for each build.
Do C6 only if asked.

Note: `base.css` carries a hard-coded deployment domain as the `--t-domain` default. That is outside the
logo work, but C3 touches the same rule, so remove it there and set the value per deployment instead.

## 6. What was done

- `server/src/brand.cjs` (new) and a hook in `server/src/app.cjs`, placed after the portal-theme block:
  `no-cache`, ETag, 304 and HEAD.
- `server/src/portal-theme.cjs`: the favicon and touch-icon links now point at `/brand/`.
- `server/public/portal-theme/base.css`: the brand block shows the portal's own `.pt-logo` image (260 px,
  150 px on narrow screens). The title is visually hidden and the hard-coded domain default is gone.
- `server/public/portal-theme/theme.css`: unused icon variables removed, brand plate off. The old
  `icon-{32,180,256}.png` files were deleted.
- `server/public/dang-ky.html`: `/brand/` icons, the wordmark in place of icon + name + domain, and
  `/brand/icon-256.png` for the success seal.
- `server/public/admin.html`: favicon, title "Quản trị — Võ Lâm Chân Mệnh", emblem on the login box and
  in the header.
- Docs: `README.md`, `CLAUDE.md`, `.env.example` (`BRAND=0`).
- Tests: `server/tests/brand.test.cjs` (T1, T2, T5), `server/tests/brand.spawn.test.cjs` (T3, ports
  43660-43662, both builds plus `BRAND=0`), and `server/tests/portal-theme.test.cjs` updated (T4).
- The portal's per-layout logo widths (`.pt-tight .pt-logo { width: 130px }` and others) were sized for the
  old logo. `base.css` overrides them with `.pt-layout .pt-brand .pt-logo` at `clamp(150px, 19vw, 300px)`,
  or `min(170px, 42vw)` on narrow screens.

Browser check, 2026-12-06, both builds, `OFFLINE=1`:

- B1 portal at 1024×768 and 1440×900: wordmark shown at about 195 px and 275 px, new favicon.
- B4: the mobile web-login screen (375×812) shows the new wordmark.
- B5: `/auto/` (`ab-logo`).
- B6: `/dang-ky/` and `/admin/`.
- Network: every `logo-vlcm-origin*.webp` was answered by the override (200, then 304), and the console
  showed no errors.

Not checked: B3 (the in-game loading screen behind a full game login). `/choi/` without a session goes
back to the portal, but it did request `logo-vlcm-origin.webp` through the override. B7 found no
`ui.login.logo.png` request on these pages.
