# Moving the mirror to build c4e0fb041d42

The live game runs build `c4e0fb041d42`; the server and mirror speak `7c1bebf98598`. The user decided on
2026-12-06 to move the mirror to the live build once the open A-E rows of docs/FEATURE-BACKLOG.md were
done, then to work through section D. This file tracks the move.

## 1. Asset mirror (done, round 81)

`node server/scripts/fetch-assets.cjs --build=c4e0fb041d42 --only=code,data,bgm` (repeat until it downloads
0 files) fills `client/cdn-mct.tepaylink.vn/h5/v/c4e0fb041d42/`: 1950 files, 64 MB (src, css, img, data,
audio, rese). The build has no `vendor/` and no `auto-main.js`. The rese/, res/ and art/ trees are not
tied to a build, so the two builds share them. No CDN 404s (`resolved-data/cdn-absent-c4e0fb041d42.json`).
Round 86 saved the live boot pages (portal `index.html`, `choi/`, `auto/`, both `vlcm.client.json`) into
`client/h5.mongchiton.vn.builds/c4e0fb041d42/`. Compared with the mirror's pages: the portal is the same
apart from the build id; `choi/` adds `css/nut-day.css` and preloads the new chunk list; `auto/` still
boots `src/auto-main.js`. fetch-assets now reads a build's three boot pages, so it fetched the 20 files the
import graph had missed (auto-main.js with its chunks, nut-day.css). 0 CDN misses.
Round 87 played the build in the browser and found more gaps. The code builds some `img/` and `vendor/` paths
at run time (the portal's brand images, vendor/three), so the build does have a `vendor/`. fetch-assets now
also tries every `img/` and `vendor/` file of the mirror under the new build: 124 more files, no 404s. The
panels the test opened logged 58 more misses in the new UI trees (`res/ui/honhoan`, `tianfu`, `xunzhangduihuan`,
...). `fetch-assets --build=c4e0fb041d42 --from-misses` with `CDN_MISS_LOG` pointing at that run's log
fetched them.

## 2. Packet ids (round 80)

`server/scripts/client-opcodes.cjs`. 921 ids in the old build and 1140 in the new. 222 ids are new and
3 were dropped (C780 / C784 / C788, bare ids in main.js). Every other id is unchanged; the remaining
differences are chunk file renames.

## 3. Body layouts (round 82)

`node server/scripts/layout-diff.cjs` compares the primitive sequence (u8, i16, i32, str, ...) of each
client write and read site in both builds. It follows, three levels deep, the helpers that the reader or writer is passed to: plain functions, local or imported, and methods (`store.readOpen(r)`; round 83). The result is in
`resolved-data/layout-diff-7c1bebf98598-c4e0fb041d42.json`, and the run takes about 2 minutes.

| Result | Sites | Meaning |
|---|---|---|
| same | 497 | Same primitive sequence: the server module needs no change. |
| empty | 19 | An empty body in both builds (a bare signal). |
| changed | 9 | The body differs: listed below. |
| onlyOld | 3 | Gone in the new build. |
| onlyNew | 132 | New in the new build (section D). |
| opaque | 0 | Round 82 had 54 opaque sites. Round 83 resolved them all: 19 are empty, 34 are the same, and 1 changed (S1780). |

The scan flattens loops and branches and misses some `str` reads. A "changed" row therefore needs a
look, and a "same" row is strong evidence of no change but not proof.

### Changed bodies and the modules they touch

| Id | Client name (chunk) | Old | New | Server module |
|---|---|---|---|---|
| C260 | Use (QG56HPWB) | i32 i16 i32 | adds a second form i32 i16 i32 u8 i32 | inventory.cjs, gameplay.cjs (accept both lengths) |
| S320 | Menu (2VQ6R7QO) | i32 i32 i32 u8 ... | two more i32 after the first three | tasks.cjs, instances.cjs, inventory.cjs, jump.cjs |
| S750 | Config (R36NKMCD) | ... | a u16 + str replaces one u8 in the middle | lianti.cjs, dantian.cjs, jingjie.cjs, meridian.cjs |
| S1214 | Sets (EPVNXJQC) | u8 n, n x u8 | u8 u8 u8 u8 i32 (the per-set parameters the recording showed) | equip-sets.cjs |
| S1510 | Player (66XOTRMY) | ... f64 | appends u32 u8 u8 u8 i32 | look.cjs |
| S1600 | Lord (7OQ5SQ62) | i32 str str u8 u8 i32 str i32 | appends str i32 i32 str i32 | siege.cjs |
| S1990 | PowerInfo (FWJWP3DG) | ... | ten more i32 values in the breakdown | power-info.cjs |
| S1780 | Equip (D2HUG73V, the ranking equipment view) | ... u8 u8 u8 i16 ... | an i32 before the i16 | ranking.cjs |
| S50614 | Status (5CCUKVRP) | u8 u8 u8 i32 str i16 i16 | one more u8 before the target | tro-chien.cjs |
| C762 / C763 / C765 | DuguView / Learn / Aura (TT4VHDC7) | u8 | gone | dugu.cjs (dormant on the new build) |

Several of these extra fields were already present in the original's recordings (for example S1214),
because those recordings come from the live build. The current modules trim those fields for the old
client.

### Checked against the chunks (rounds 84-85)

`server/src/build.cjs` is the build switch: `CLIENT_BUILD` (default `7c1bebf98598`, or `c4e0fb041d42`;
anything else is refused), `isLive(build)`. Modules take an optional `build` so tests can pick one.

The item record reader (`T` in chunk-D2EO43CX, old `I` in chunk-LTSCT4IL) is unchanged, flag bits included.
Rounds 84-85 compared each old and new reader token by token (short names normalised). S1990 is the only
body with fields inserted in the middle. The others either add optional trailing fields, which the new
reader takes only when bytes are left (so the mirror build ignores them), or are unchanged.

| Id | Finding | Server |
|---|---|---|
| S1214 | Counts are unchanged. The live build appends the per-set parameters (`P` in chunk-JJMMCCKY: u8 n sets, each u8 m x i32/100). The recording has six sets: [12,5,5] x3, [12,5,5,5], [12,10,5], [12,120,5,5,5,5,2]. | equip-sets.cjs writes them on the live build only; the test matches the recording byte for byte. |
| S50614 | The Status record is unchanged. The scan's "extra u8" is the trailing byte that the live reader takes as `vuotAi` (`u8 === 1`). | tro-chien.cjs already sends that byte (0); no change. |
| S1780 | The view is unchanged. After the sets, the live reader takes the couple record (str, str, f64) and then `vong` (i32), each only if bytes are left. | ranking.cjs sends neither, which gives the same view (vong 0); no change. |
| S320 | False positive: both builds use the same reader (`pe` in chunk-2VQ6R7QO). The scan's two extra i32s come from a helper with the same name in another chunk. | no change |
| S750 | Meridian and Jingjie are unchanged. Dantian appends an optional `tune` table (u16 n x (str key, i32)) and then `bs` i32s. Lianti appends `u8 1`, five `tune` i32s (tangToiThieu 8, anThuong 9185, anHa 9186, anCan 1000, anDiem 1000) and two item rows (Vô Tự Thiên Thư Thượng/Hạ). These feed a hidden part of the tab that also needs new S757 state. | lianti.cjs sends the recorded 101 bytes on the live build (`cfg.live`, test byte-exact). No recording for Dantian: nothing is sent, and the client falls back to an empty table. |
| S1510 | The view is unchanged. Optional tail: u32 pagesHi, four i32 (hp, maxHp, atk, def), three u8 for Luyện Thể (on, level, pct), then i32 vong. | look.cjs: no change (the defaults apply) |
| S1600 | Optional tail `bc`: str name, i32 n, then i32 phut, then str name10, i32 n10. Defaults: 15 minutes, "Kinh Nghiệm Đơn x10" x1. | siege.cjs: no change |
| S1990 | Fields inserted mid-body: two i32 after nact_CangJingGe (XiuWei, WuXingZhiRen) and seven after nact_YiJinJing (XiSuiJing, ShenZhaoJingNum, TaiXuan, ZiXia, JiuYinZhenJing, JiuYang, LiuMaiShenJianNum). The recording reads to its last byte with this layout. | power-info.cjs writes them on the live build (0: no local system feeds them yet). |
| C260 | A second form, i32 item, i16 slot, i32 1, u8 1, i32 token. It replies to the new S255 UseAsk confirm box. | inventory.cjs takes the 15-byte form on the live build and ignores it, because the server sends no S255. |

All nine changed rows are now handled.

Round 87: the scan only knew `X.Name` enum members. The weapon chunk keeps its ids in bare constants
(`ge=0x31b`, exported and imported under other names) and names them in a debug table
(`[ge]:"S.WeaponFeatures"`). main.js registers their readers through a helper, `at9(id, reader, cb)`. The
scan now resolves bare ids through imports, takes only ids that a name table names, and follows the helper's
reader. That adds the weapon packets (C780/784/788, S752-S757, S781-S795): 514 same, 13 changed.

| Id | Finding | Server |
|---|---|---|
| S795 | WeaponFeatures: u8 anqi, bow, xiao, plus a fourth u8 `nguhanh`. The reader has no length check: the 3-byte body was dropped and the weapon tabs vanished (seen in the browser). | weapon.cjs sends 0 for nguhanh on the live build (Ngũ Hành, C3120/S3121, has no backend yet). |
| S754 | Đan điền state: an optional trailing u8 `f`. | no change |
| S755 | Cảnh giới state: optional i32 feeZhenqi, i32 feeCopper (when 8 bytes are left). | no change (the fees read 0) |
| S757 | Luyện thể state: an optional `zing` block (u8 flags, 4 x i32 pts), the hidden part's state. The recording sends 17 zero bytes. | Not sent yet: with tune and no zing the hidden part stays closed (section D). |

## 4. Serving the live build (round 86)

`CLIENT_BUILD=c4e0fb041d42` now switches everything that is tied to a build. Most of the build-id
strings in server/src are provenance comments. The places that act on the id are:

| Where | What changes |
|---|---|
| app.cjs | Boot pages come from `client/h5.mongchiton.vn.builds/<build>/` when a file exists there, otherwise from the mirror's pages. `vlcm.client.json` reports the build. Unversioned `rese/` falls back to `v/<build>/`, then to the mirror. The portal theme also applies to the live portal page. |
| client-patches.cjs | One list per build (`PATCHES_BY_BUILD`). The live list carries the same texts at the new sites (chunk-M24PM2CQ, chunk-RPVXSAR3, main.js, eventbar.css), plus a second Đan điền guide step that is new in main.js. The settings entry `'info':b(0x179f)` occurs twice with the same context, so it is left unpatched. |
| mobtalk.cjs | Reads and re-encodes the tables of the served build (the live mobs.json adds `hpK`; same key and file names). |
| portal-theme.cjs | Its anchor string uses the served build. |

A server run with `CLIENT_BUILD=c4e0fb041d42 OFFLINE=1` serves the live portal (themed), `choi/` and
`auto/`, auto-main.js and nut-day.css. Every live patch applies, with no warnings. The 8 tests that name
`7c1bebf98598` test the default build and stay as they are.

## 5. Browser run (round 87)

The test used the `live-build-preview` launch config: CLIENT_BUILD=c4e0fb041d42, OFFLINE=1, its own state and
port. Results:
- The portal served the live page with the theme. Login worked with a local test account.
- The browser pane blocks the popup that "Vào S1" opens, so the game URL (`/choi/#t=<ticket>`) was opened
  directly.
- Character creation worked, and the role entered Chung Nam Sơn.
- The character window, the Binh khí tab (showing the patched text) and Rèn luyện all opened. No packet
  errors after the S795 fix.
- The client posts its errors to `/debug/client-error`. app.cjs now answers 204, as it does for client-perf.

Round 88 continued the run: the bag, item use (the server replies "Sinh lực đầy"), an NPC menu, accepting
a quest and its auto-path all work. One request still failed: `GET /api/info` (405). The client
(chunk-5N5RS2CZ) reads `now` from it to sync its clock and checks `gm`/`gmTools`. A `dataVersion` that
differs from the stored one makes it reload the page, so app.cjs sends none. The reply is
`{now, gm:false, gmAll:false, gmTools:false, xserver:""}`; `auth.test.cjs` checks it.

Round 89 played the rest: the Trân Phẩm shop panel, the Trợ Chiến panel and its Phó bản tab, and a full
dungeon run (Truyền Tống NPC in Tương Dương, S670 list, enter Xích Doanh, S675 state, S678 port, C10051
on the exit port, S679 confirm, C655, back in Tương Dương). Every dungeon packet has the same layout in
both builds. The client sends C10051 only when the player clicks the port while standing next to it, or
walks into it with the keyboard; clicking the ground onto it sends nothing. The portal code
(`usePortal`/`checkPortalPull`) is the same in both builds, so this is not a change.

The full test suite now also passes with CLIENT_BUILD=c4e0fb041d42 (the same 4 known failures as the
mirror). Six tests had assumed the mirror: equip-sets, lianti and weapon now pin `MIRROR` for their
mirror-body checks; portal-theme and mobtalk follow the served build.

A full `fetch-assets --build=c4e0fb041d42 --dry-run` listed 15752 files (390 MB) on the CDN that the mirror
lacks: 15223 icons, 376 avatars and 153 art files. Round 89 fetched 15747 of them (389.6 MB); the rest were 404.

Round 90 kept 7c1bebf98598 as the default. The c4e0fb041d42 client files (`v/c4e0fb041d42/`,
`client/h5.mongchiton.vn.builds/`) are not in git, so a default that pointed at them would break a fresh checkout and
production. `.env.example` documents `CLIENT_BUILD=c4e0fb041d42`. Making it the default needs those files committed first.

## 6. Next steps

1. Decide whether to commit the c4e0fb041d42 client files; only then make it the default (`build.cjs`), CLAUDE.md and README.
2. Section D, one feature per round (rounds 90-115 did S406/S411, S1196/C1197, S1216, C2648/S2650, S2745, S2809, the Tỷ Võ tournament, the Thần Khí forge, Tinh Linh (S3150-3176), Ảo hoá chiêu thức (S3251) the macro-key signing C10680/S10681 (kept off) the S617 buff tips and the S616 cooldown row (feature 990335 opened) and Ủy thác phó bản C664/S688 (closed); the Công pháp tab family stays closed (no balance tables recorded) and S1513 sends the looked-at player's potential, and PK mục tiêu C806/S819 is saved per role, and Tử trận S839 is sent on death, and the Chiến hồn point shop S2808/C2821 opens; the running-tournament pushes stay unsent and 12 Con Giáp C3040-3043 answers closed for want of its table, and Công bố tỷ lệ C3190/S3191 publishes the drop and Chiến hồn odds the server rolls; ScenePx is unused, and Tiệm Đổi Bảo / Hồi Thu Đồ Dư (13740-13742, 14880-14882) answer closed for want of their materials; the arena matchmaking ticks C911/S938 are served and C900 takes its new second byte (it used to close the socket); S74276 / S74277 empty tabs, the S814 revive timer; S899, S1305 and the wedding feast C1163 / C1164 decoded and waiting on a capture of the original, which needs paid actions; the backlog is exhausted as of round 115) (the new ids include S255 UseAsk and the Luyện Thể hidden state).
