# Asset and data gaps: what is missing or LOCAL, and how to replace it

This is a plan, not a change log. It lists every client resource and every server-side data item that
is missing from the project, or that is filled with a LOCAL (invented or non-original) stand-in,
and gives the best way to replace each with original or verified data. It was compiled on 2026-12-06
from `CLAUDE.md`, `docs/FEATURE-BACKLOG.md`, `docs/ASSET-AUDIT.md`, `docs/ITEM-ASSETS.md`,
`docs/PUBLISHER-DATA.md`, `docs/VOLAMCM-SOURCE.md`, the provenance markers in `server/data/*.json`,
the `LOCAL` comments in `server/src`, and an offline `fetch-assets.cjs --verify` run.

The data-fidelity rule still applies to every replacement: monster names, cfgIds, models, levels,
HP and spawns come only from observed data; whatever stays invented keeps its LOCAL marker.

## Legend

**Status**
- **missing**: nothing is served; the panel is closed or the client draws nothing.
- **LOCAL**: a stand-in invented here (rates, rewards, lists, schedules).
- **borrowed**: real data, but taken from somewhere else (another floor, another source).
- **unverified**: data from a third-party reference (volamcm) or a single sample, not checked against the original.

**Ways to get the real thing**
- **CAP**: record the original with `server/scripts/capture-ws.cjs` and export cleaned evidence
  (`docs/CAPTURE.md`). Free in-game actions only: no TPoint, no real money, no other people's data.
- **DEC**: decode the mirrored client (`decode-chunk.cjs`, the `decode-client-feature` skill).
- **PUB**: the publisher tables in `resolved-data/publisher/` (`goods.json` has 4,492 items, plus `tasks`,
  `shop-items`, `quest-drops` and `achievements`).
- **VLC**: the volamcm reference packs (`resolved-data/volamcm/`; the licensed pack
  `resolved-data/volamcm-licensed/` is git-ignored). Its quest, NPC, goods, monster-point, shop and instance tables are
  **sealed**: they open only with a grant from a logged-in session. The operator can supply them, and
  `--tables=<dir>` imports them.
- **CDN**: `fetch-assets.cjs` for build 7c1bebf98598 (download; the user runs it).
- **MEAS**: no table exists, but free captures can measure it statistically (rates, timers, rewards per kill).
- **NONE**: cannot be had without paying, without a table, or without other players. Keep the LOCAL stand-in.

**Priority**: P0 = affects every player or is free and quick; P1 = a visible system with a clear path;
P2 = niche, paid-only or blocked. **Effort**: S ≤ ½ day, M ≈ 1–2 days, L = several days or needs outside help.

---

## Roadmap (prioritised)

| # | Step | Covers | Source | Effort | Prio |
|---|---|---|---|---|---|
| 1 | **Done 2026-12-06.** Dry-run, then fetch runs repeated until one downloaded nothing: 414 files (110 MB) added to the mirror; `--verify` reports 0 missing. The 2 runtime-logged mount avatars turned out to be CDN 404s | client art | CDN | S | P0 |
| 2 | Re-enable features that were closed only for want of catalog items. **Done for antiques** (2026-12-06): 20041–20240 drop from the monster and scene `shouji.json` names (`shouji.collectDrops`, LOCAL rate `collectKillsPerGood`). The rest were checked and stay closed for a reason other than the item: the Sóc Báu wheel lacks prize tables and a nut source, Tinh Linh / Thần Khí / 12 Con Giáp are c4e0-only and lack their tables (S3117, S3041), gold nuts S1305 are unbuilt, and the card board already accepts 9150 | items/economy | PUB (already in repo) | M | P0 |
| 3 | Field-monster census: walk every field scene with capture on and export S13/S103 monster rows. Only 11 of 144 scenes have captured entities; 1,290 volamcm models are unverified | combat/monsters | CAP | L | P0 |
| 4 | Measure the LOCAL economy constants from the long auto-training recordings: EXP and coin per kill, respawn time, drop frequency per band | combat, items | MEAS | M | P0 |
| 5 | Ask the volamcm operator for the sealed tables (task, NPC, goods, monster-point, instance, shop); import them with `--tables=` | quests, dungeons, shops | VLC | S (ours) + external | P1 |
| 6 | Free table captures for closed panels: the Công pháp family, Thần Khí S3117, Hoàng Đạo/Bàn Quay/Vương Gia S74277, Gói Ví S2650, point shop S2808, Tiệm Đổi Bảo S13742/S14882, Ủy thác S688, buff tips S617/S616, Potential S1513 | all panels | CAP | M each | P1 |
| 7 | Level a character to 20/25 on the original and record the Nhiệm vụ mode, Hộ Pháp past level 1, loop quests, forge Info at higher levels | quests, forge | CAP | M | P1 |
| 8 | Record the timed world events (world boss, Sóc báu, Mông Cổ, Tứ linh thú) by being present at their times; this unblocks Săn lùng | events | CAP | L | P1 |
| 9 | Everything paid, guild-only, marriage-only or cross-server: keep LOCAL, document it, revisit only if a table appears | — | NONE | — | P2 |

---

## 1. Combat and monsters

| Item | Used in | Status | Player impact | Best way to get the real thing | Effort | Prio |
|---|---|---|---|---|---|---|
| Field monster placement and stats in the ~130 scenes not captured (only 11 scenes have observed S13 rows) | `monsters.cjs`, `resolved-data/original-monster-spots.json`, `world-coverage.json` | unverified (volamcm `monster-points`) or missing | Approximate maps outside the starter zones | CAP: walk each scene (free), export S13/S103 rows with `capture-decode.cjs`; regenerate `world-coverage.json` | L | P0 |
| The 62 scenes with no monsters, by kind (see the split below the table) | `world-coverage.json`, `instances.json` | 14 need none; 37 dungeon floors borrowed or empty; 11 event/PvP arenas missing | Only the dungeon and event rows matter | Dungeon floors: CAP a run of each dungeon (section 4). Event arenas: CAP at event time (section 4). Towns: nothing to do | L | P1 |
| 1,290 monster models/HP known only from volamcm (37 cross-checked with 0 conflicts) | `quest-spawns.cjs` `DEFAULT_VERIFY`, field spawns `modelSource:'play.volamcm.com'`, instances, guild-flag, van-tieu | unverified | Low risk (overlap shows no conflicts) | CAP during step 3 confirms each id seen; mark verified ids in `original-monsters.json`. Remaining ids stay unverified | M | P1 |
| Monster levels for volamcm-only quest targets (159 quests, 104 ids) | `quest-spawns.cjs` | LOCAL (taken from the quest level) | A quest mob may be over- or under-levelled | CAP when the quest target is reachable in the field; VLC monster table if supplied | M | P2 |
| Quest-target spawn position for 69 elite/instance quests | `quest-spawns.cjs` | LOCAL (beside the player) | Works, but not where the original puts it | VLC sealed `monster-point-table.json`; CAP for the dungeon versions | M | P2 |
| EXP and coin per kill | `monsters.cjs` reward formulas | LOCAL | Levelling pace differs from the original | MEAS: diff S-exp/coin pushes against kills in the existing auto-training recordings | S | P0 |
| Respawn time (5 s) | `monsters.cjs` | LOCAL | Farming density | MEAS: time between S104 leave and S103 enter of the same spot in recordings | S | P0 |
| Monster reach, AI cadence (2-tile reach) | `monster-ai.cjs` | LOCAL | Combat feel | MEAS from recordings (attack distance vs S214 timing) | M | P2 |
| Buff tip table S617 (category, cure per buff) | `combat/buff-tips.cjs` | LOCAL | Tooltip text | CAP: get a buff on the original (free skills) and record S617 | S | P1 |
| Buff cooldown row S616 | `combat/buff-cd.cjs` | LOCAL | HUD row | CAP alongside S617 | S | P2 |
| Death report S839 (which hits, window) | `combat/death-report.cjs` | LOCAL | Death window | CAP: die to a field monster (free) | S | P1 |
| Revive timer S814 | `death.cjs` | LOCAL | Revive countdown | CAP needs a second dead character in view; else NONE | M | P2 |
| Equipment-set counting rules (12 pieces, +5/+10%) | `equip-sets.cjs` | LOCAL | Stat totals | DEC: the c4e0 build's per-set params (already recorded at login) may carry thresholds; check `resolved-data/equip-sets/` | S | P1 |
| Combat-power split (equipment/mount/võ học) | `power-info.cjs`, `combat-power.cjs` WEIGHTS | LOCAL | Number on the power card | CAP S1990 for several gear states of a free character | M | P2 |
| Fighting-mount Go cadence (2 s / 3 s) | `mount-combat.cjs` | LOCAL | Cosmetic | MEAS from `resolved-data/mount-fight/` | S | P2 |
| Mount stats past level 1, higher breeds, growth | `mount-stat-samples.json`, `mounts.cjs` | unverified | Mount power | CAP: S-mount panels of mounts the free character owns; higher breeds need paid mounts (NONE) | M | P2 |
| Wild mounts (3 Hắc Mã in 20030) | `wild-mounts.json` | LOCAL | Where to catch a mount | CAP / VLC monster points if the original places catchable mounts | S | P2 |
| Skill overrides 57002–57006 | `skill-timing.json` `overrides` | unverified (no source) | Cast timing of 5 skills | DEC `skilltip.json`; CAP a cast of each | S | P2 |
| Luyện thể feeding (bar step, blessing, 30 % food drop) | `lianti.cjs` | LOCAL | Body-training pace | CAP S757/S758 while feeding (food is an in-game drop; free) | S | P1 |
| PvP rules (protect level, safe hubs, revenge/assassination rewards, duel) | `pk-rules.json`, `pvp.cjs` | LOCAL | PK balance | CAP the PK panel texts; DEC the client strings; rewards need PK on the original (other players: NONE) | M | P2 |

The 62 scenes with no monsters (`world-coverage.json`):

- **Towns and interiors, none expected (14):** 20002 Tương Dương, 20016 Bạch Hổ Đường, 20017 Binh Khí Phòng, 20018 Cổ Mộ Thất, 20019 Tuyệt Tình Cốc-Điện, 20020 Lục Gia Trang-Phòng, 20021/20024 Phòng Khách, 20022 Hiên Nhà, 20023 Sảnh Chính, 20025 Tửu Quán, 20027 Phòng Sổ Sách, 20028 Tương Dương Phủ, 20230 Vạn Bảo Các.
- **Dungeon floors (37):** Mê Cung 1–14 and 16 (20033, 20177–20189, 20191; borrowed at run time), Doanh Trại 1, 2, 3, 5, 9, 12, 15, 17, 18, 19 (20058, 20059, 20061, 20062, 20064, 20115, 20067, 20068, 20142, 20069; partly borrowed), Thiên Quan and Thiên Quan 14–20 (20034, 20051–20057), Cổ Mộ Mật Thất 4–5 (20220, 20221), 20170 Chung Nam 2 BOSS Phó Bản, 20037 Tàng Long Đàm.
- **Event and PvP arenas (11):** 20175 Phu Tử Trận, 20176 Lưỡng Nghi Trận, 20215 Vân Đài Trận, 20222 Thập Tự Trận, 20195 Vạn thú tập kích, 20196 Luận Kiếm Đài, 20197 Chiến trường liên server, 20227/20245 Viên Nguyệt, 20246/20248 Hoa Sơn.

## 2. Quests

| Item | Used in | Status | Player impact | Best way | Effort | Prio |
|---|---|---|---|---|---|---|
| 34 authored quests (`source:'local'`) below the 507 publisher quests | `server/data/tasks.json`, `tasks.cjs` | LOCAL | Extra story/dailies not in the original | PUB already supersedes them; keep them, or drop those that duplicate a publisher quest. VLC `task-table.json` if supplied | S | P2 |
| Quest dialog text for publisher quests | `tasks.cjs` | partly missing (the publisher table carries what it carries) | Flat NPC talk | VLC sealed `task-dialog-table.json`; CAP free quest dialogs (S-task text) | M | P1 |
| 2 kind-3 quest item drops with no source | `task-drops-local.json` | LOCAL | Quest still completes | PUB `quest-drops.json` is already merged; CAP the 2 quests on the original | S | P2 |
| Quest-drop entries whose monster never spawns (157 of 190) | `drops.cjs` `questDrops` | missing in effect | Those quest items only come through `quest-spawns` | Solved by step 3 (field census) and VLC monster points | M | P1 |
| Nhiệm vụ mode of Trợ Chiến (C50687) | `tro-chien.cjs` | missing (needs level 20/25) | Auto-quest button does nothing | CAP with a level-25 free character | M | P1 |
| Nhật Trình chain | `tro-chien.cjs` | LOCAL | Auto-routine order | Premium package (NONE) | — | P2 |
| Loop quests (20 a day, difficulty 1–10, Easier/Richer, S1961/C1943) | `tasks.cjs`, `resolved-data/loop-task` | LOCAL / missing | Daily loop quests | CAP free loop rounds; Richer/quick finish cost money (NONE) | M | P1 |
| Hộ Pháp curve past level 1, titles, unlock effects | `ho-phap.cjs` | LOCAL | Long-term progression | CAP over several days of free training (the panel shows the next level) | M | P1 |
| Newbie guide pushes S599/S593/S594/S600/S601 | `guide-settings.cjs` | missing | Guide pop-ups | CAP with a brand-new character (free) | S | P1 |
| Achievements fallback | `server/data/achievements.json` | LOCAL fallback (PUB 157 rows win) | None while PUB is present | Nothing to do; keep PUB | — | P2 |

## 3. Items and economy

| Item | Used in | Status | Player impact | Best way | Effort | Prio |
|---|---|---|---|---|---|---|
| Items that closed features were waiting for, now defined in PUB: antiques 20041–20240 (200/200), pine nuts 3100/3200/3300, gold nuts 3011–3015, 9150 Đá Huyền Hoàng, 18 Tinh Linh items (734354…), Hiên Viên pieces (101621, 1161xx, 3096xx, 42364…), Bàn Quay (9953, 9955, 41431, 722245), Hổ Phách 9524/9525, Túi Như Ý 7011/7012 | `shouji.cjs`, `twitchgift.cjs`, S1305, `tinh-linh.cjs`, `than-khi.cjs`, `con-giap.cjs`, `card-board.cjs` | antiques: done (drop in the field). Others: item exists, but the feature still lacks a table | Antique sets can now be collected; the other panels are still idle | Antiques: done via `shouji.collectDrops`. Sóc Báu: CAP the prize wheel and where nuts come from. Tinh Linh / Thần Khí / Con Giáp: CAP their tables (c4e0 build only) | M | P0 |
| Items still absent everywhere: 9709, 1311–1314 (flash shop), 13 Tiêu phí items 9921xx, 9526–9535 (the other 10 Con Giáp), Hoàng Đạo 722229…, Bàn Quay 308353…, Vương Gia 723563…, the "Thẻ Đổi Tên Bang" card, the "Hòm Ảo Hoá" box, 9256 | `flash-shop.cjs`, `tieu-phi.cjs`, `con-giap.cjs`, yuanpan S74277, guild rename, `aohoa-chieu.cjs` | missing | Rows skipped, features closed | CAP: S240 item definitions arrive when these items are shown in a free panel (shop list, event list). Peek (C1661) on any player's linked item. The client's own tables (DEC) may name some | M | P1 |
| `localDefs`: starter gear 900101–900103, mount gear 900021–900024, 900001/900002 drugs, 900013, 900020, 900025, 900031, 1209 Bang Chủ Lệnh, reused 2011/2012 | `inventory.cjs:5-33` | LOCAL (protected from PUB) | Starter kit and local economy | PUB has the real starter and drug items: map each local id to the nearest real one (e.g. real HP/MP drugs, real starter gear), keep 1209 local until a guild-token source exists | M | P1 |
| VIP gear set (18 items, stats invented, borrowed icons) | `vip-gear.json` | LOCAL | Gift power | NONE (paid on the original). Keep, mark clearly | — | P2 |
| Meridian items forced to `drugType 0` | `meridian.json`, inventory | LOCAL override of real ids | Cannot be drunk | PUB `goods.json` has their real use type; CAP a use | S | P2 |
| Drop tables (bands, weights, chances, boss pools) | `drop-tables.json`, `drop-rules.json`, `drops.cjs`, `cong-bo.cjs` | LOCAL | Loot economy | No original table (server-side, not shipped; VLC ships none either). MEAS: count S-drop/pick events per kill in long recordings to calibrate rates per band. Keep marked LOCAL | M | P0 |
| Drop pick protection, despawn, range | `drop-rules.json` | LOCAL | Feel | MEAS: ground-item lifetime from S103/S104 of drops in recordings | S | P1 |
| Shops: merchant contents | `shop-items.json` (PUB), PUBLISHER-DATA "Shops" | PUB, but mapping to the 5 NPC kinds is LOCAL | Wrong NPC sells an item | CAP each NPC shop list (free to open); VLC `shengwang-shop-table.json` | M | P1 |
| Forge rates/costs above level 0 (strengthen, reroll, innate, synth, gem merge/advance, ascend, orange, amulet wash, Hổ Dực) | `equip-upgrade.json`, `equip-upgrade.cjs`, `synth.cjs`, `amulet-rules.json` | LOCAL (only level-0 Info recorded) | Forge economy | CAP S720 Info at each level: Info is free to open, it is the action that costs. Needs gear at those levels (in-game copper only, no TPoint) | M | P1 |
| Depot expand cost, repair prices | `depot.cjs`, `repair.cjs` | LOCAL | Small | CAP the confirm dialog text (free to open) | S | P2 |
| Hành Trang auto-sell price and junk list | `hanh-trang.cjs` | LOCAL | Small | VIP only (NONE) | — | P2 |
| Flash shop (Trân Phẩm) buy reply and stock reset | `flash-shop.cjs` | LOCAL | Small | Buying costs TPoint (NONE). The list is recorded | — | P2 |
| Tiêu phí 14-day cycle | `tieu-phi.cjs` | LOCAL cycle, recorded rows | Event timing | CAP S2646 at the next cycle start (free) | S | P2 |
| Nạp tích lũy paid amount | `nap-tich-luy.cjs` | LOCAL (always 0) | Cannot claim | NONE (real money) | — | P2 |
| Gói Đặc Quyền Ví pack list S2650 | `wallet-packs.cjs` | missing | Tab closed | CAP: opening the tab is free | S | P1 |
| Chiến hồn soul stats, point shop S2808 | `chien-hon.cjs` | LOCAL / one stub row | Soul panel idle | CAP S2808 (free to open); soul summoning costs TPoint (NONE) | S | P2 |
| Tiệm Đổi Bảo / Hồi Thu exchange tables S13742/S14882 | `tiem-doi-bao.cjs` | missing | Panel closed | CAP opening (free); materials (Bách Bảo Lệnh family 738315…) exist in PUB | S | P1 |
| Card board prize pool, Càn Khôn costs | `card-board.cjs` | LOCAL | Paid feature | NONE (paid) | — | P2 |
| Material merge recipes, gem holes, exp box, card (S2211/2213/2214) | `material-merge.cjs` | missing (always refuses) | Bag menu items do nothing | CAP with a mergeable fragment from free drops | M | P1 |
| Sóc Báu wheel prize tables | `twitchgift.cjs` | LOCAL (empty pools) | Wheel idle | CAP: pine nuts drop in the field; use one (in-game item, free) | M | P1 |
| Antique reward split | `shouji.cjs` | LOCAL | Small | CAP a hand-in at Trần Mặc (Tương Dương) | S | P2 |
| Amulet, Hồn Hoàn, Thiên Phù, Vạn Bảo, Yuanpan, Lục Long rules | `amulet-rules.json`, `hon-hoan.json`, `thien-phu.json`, `van-bao.json`, `yuanpan.json`, `luc-long.json` | LOCAL (placeholders in the new-build id range) | Newer-build systems | Mostly paid or newer-build only. DEC the c4e0 tables for ids; keep LOCAL | M | P2 |
| Party change (Đổi phái) token and costs | `party-change.json` | LOCAL | Rare | PUB for the token id; CAP the panel text | S | P2 |
| Gift codes, welfare check-in, online/login rewards, gift events | `giftcodes.json`, `welfare.json`, `gift-events.json` | LOCAL | Daily rewards | CAP the welfare/check-in panels on a free character (the list is free to read; claiming is free) | M | P1 |
| Thẻ Sắc Danh duration, recolour rule | `tenmau.cjs` | LOCAL | Small | CAP if a card is obtained free; else NONE | — | P2 |
| Item lock done codes | `bag-lock.cjs` | LOCAL | Small | Needs a real password on the account; skip (NONE by policy) | — | P2 |

## 4. Dungeons, events and PvP

| Item | Used in | Status | Player impact | Best way | Effort | Prio |
|---|---|---|---|---|---|---|
| Doanh Trại (113): 7 of 20 floors borrow an earlier floor | `instances.json` `floorMonsters`, `borrowRamp` | borrowed | Repeated monsters | CAP inside the dungeon (entry is free if the level allows). VLC `instance-table.json` + monster points | M | P1 |
| Mê Cung (114): 15 of 16 floors borrow 20190 | `instances.json` | borrowed | Same monsters every floor | As above | M | P1 |
| Tàng Kinh Các (115): all 10 floors borrowed (Chiến Trường mix, then earlier floor) | `instances.json` | borrowed | Invented progression | As above; the floors are Cảnh giới scenes 20231–20240 that VLC knows | M | P1 |
| Thiên Quan (2, 13 floors) and dungeons 101–112: no `floorMonsters` | `instances.json`, `instances.cjs` | missing / scene-only | Empty or generic floors | CAP each dungeon run (free daily entries) | L | P1 |
| Dungeon limits, rewards, timers (levelMin, daily, lifeMinutes, countdown, rewards, open times) | `instances.json` `_local` | LOCAL | Dungeon economy | CAP the Phó bản list (C50611 already recorded) + the entry dialog; rewards via MEAS of a run | M | P1 |
| Ủy thác phó bản S688 | `uy-thac.cjs` | missing (closed) | Delegate runs unavailable | CAP opening the panel (free) | S | P1 |
| Timed world events: world boss (8:30/12:30/17:30/23:30), Sóc báu Tương Dương (13:00/19:00) and per-map (every 3 h), Mông Cổ (T3/T5/CN 20:10–22:00), Tứ linh thú, and their monsters | Săn lùng C50641 (unbuilt), `activity` | missing (blocked by the fidelity rule) | No world events at all | CAP: be present at those times and record S13/S103 of the event monsters and the announcement packets. Schedules are already known from the client text | L | P1 |
| Double-EXP windows | `double-exp.json` | LOCAL | Event timing | CAP the event-bar/announcement packets over a day; DEC the activity table | S | P1 |
| Hoa Sơn: sword corners, final rules, balance, honour by rank, cannon numbers | `huashan.json` | community-sourced / LOCAL | PvP event balance | CAP an event session (participation is free if level allows); rank rewards need winning | L | P2 |
| Siege war (Công thành): holder, registration, cannons/swords, war-time pushes S1608–1618/1620 | `siege.cjs`, `siege-head.cjs` | LOCAL / missing | No siege | Needs a guild and a war (NONE for a single player); CAP spectator-side pushes if in Tương Dương at war time | L | P2 |
| Vận tiêu (personal + guild) carts, prices, routes, rewards, upgrades; guild flags | `van-tieu.cjs`, `guild-flag.cjs` | LOCAL | Escort economy | Personal escort may be free: CAP one run. Guild parts need a guild (NONE unless one is joined) | M | P1 |
| Guild flag-up costs, charm, rename card | `guild.cjs` | LOCAL / blocked | Guild progression | Needs a guild; PUB lacks the rename card | — | P2 |
| Thích Khách orders, Trận pháp sources, Xem trận rows, Đua top seasons, Đả tọa pairs, team HUD cadence | `thich-khach.cjs`, `formation.cjs`, `watch.cjs`, `duatop.cjs`, `dazuo.cjs`, `social.cjs` | LOCAL / missing | Social/PvP side systems | CAP where free and solo (Thích Khách panel, Đua top board); the rest need other players (NONE) | M | P2 |
| Trợ Chiến modes beyond free training (Phó bản auto, Truy kích, Sát Trận, Vận tiêu, Ân Oán, Thu Lộc, Chiến Báo) | `tro-chien.cjs`, `an-oan.cjs`, `sat-tran.cjs` | LOCAL | Premium/VIP automation | NONE (Premium/VIP package) | — | P2 |
| Arena matching, Tỷ Võ Liên Mạng | `arena.cjs`, `tyvo.cjs`, `solo-rules.json` | LOCAL / closed | Cross-server PvP | NONE (cross-server by design) | — | P2 |
| Feast and wedding (dine rewards, S899 spouse effect, C1163/C1164) | `feast-rules.json`, `wedding.cjs` | LOCAL / missing | Social | NONE (paid banquet/marriage) | — | P2 |

## 5. Client art and audio

`fetch-assets.cjs --verify` after the 2026-12-06 fetch:

| Category | Listed | Present | Missing locally | Known CDN 404 |
|---|---:|---:|---:|---:|
| code | 1,476 | 1,476 | 0 | 0 |
| data | 237 | 235 | 0 | 2 |
| map | 13,760 | 13,760 | 0 | 0 |
| avatar | 8,938 | 3,179 | 0 | 5,759 |
| bgm | 35 | 35 | 0 | 0 |
| sfx | 1 | 1 | 0 | 0 |
| ico | 120,431 | 29,357 | 0 | 91,074 |
| ui | 467 | 156 | 0 | 311 |
| art | 16,376 | 15,244 | 0 | 1,132 |

How it got there: the probe ranges had grown since the last audit (58,279 paths), leaving 81,054
unprobed candidates. A `--dry-run` found 332 real files (29.1 MB: 40 avatars, 292 icons). Each hit
near a range edge grows that range, so the fetch was repeated 10 times until a run downloaded
nothing: 414 files, 110 MB in all (106 encrypted avatar/effect files under `rese/`, 160 small and
148 big icons). Every other candidate is now a recorded 404 in `resolved-data/cdn-absent.json`.

| Item | Used in | Status | Player impact | Best way | Effort | Prio |
|---|---|---|---|---|---|---|
| Mount avatars `clothes/mid777842568.tse`, `mid777843114.tse`, requested at runtime | mounts | CDN 404 (checked 2026-12-06) | Mount drawn invisible, same as the original | NONE. Find which mount asks for them (runtime log) and whether its model id is wrong in our data | S | P2 |
| Avatar/icon ids outside every probed range | all panels | unknown | Possible blank art | Runtime capture (`CDN_MISS_LOG`) while play-testing, then `--from-misses` | S | P2 |
| 102 catalog items with no small icon: 94 have no icon id in any source (73 are the 320001… Hoàng Đạo/star pieces, 15 bows 1141xx and darts 1181xx whose `weapon.json` rows carry only an avatar), 8 have an icon id the CDN lacks (21055, 721070, 732243/732244, 735126–735144) | `item-asset-coverage.json` (regenerated 2026-12-06 with the publisher layer: 4,527 items, 4,425 with icon, 4,405 with big icon, 0 without a name) | missing | Blank icon in the bag for those items | CAP: S240 of the item when shown in a panel gives its icon id. Bows/darts: DEC the weapon panel (it may draw them from the avatar). Then re-run `item-assets.cjs` | S | P2 |
| 4 Tinh Linh spirit models (734354 → 12577, 734503 → 13640, 734504 → 13693, 734590 → 12611) not in the mirror | `item-asset-coverage.json` `modelMissing` | missing | None on the mirror (Tinh Linh is c4e0-only) | CDN: fetch the four `clothes/mid<model>` when the mirror moves to c4e0 | S | P2 |
| 6 catalog big icons the CDN does not have (732243, 732244, 735126, 735132, 735138, 735144); the CDN 404 list also holds 2145, 2166, 2176, 2855, 3138, 3312, 3929, 4000, 4003, 5746, 6145 | ico_big | missing at source | Big icon blank (same on the original) | NONE. Optional serve-time fallback to the small icon, marked local | S | P2 |
| `eid1`, `res/data/uiRes/1..8.jpg`, `res/ui/9..12.jpg`, 2 `@data` vmaps, `paodan` frames, cart frames beyond length | client requests | absent on the CDN | Nothing drawn (same as the original) | NONE; nothing to do | — | P2 |
| 3 encrypted runtime files `rese/1/70/…`, `1/f1/…`, `1/fb/…` | runtime | CDN 404 | Unknown logical name | NONE | — | P2 |
| Newer-build art not drawable by the mirror: flying effects 992001–992026 (`khoi-khi-*.webp`), look kinds 26/57/60–63, weapon-look slot 99, Tinh Linh page, 33 skilltip rows, 31 target heads | `ITEM-ASSETS.md` §6, `flying-effects.json` | dormant | None on the mirror | Only relevant if the mirror moves to c4e0fb041d42; its tree is complete (`cdn-absent-c4e0fb041d42.json`) | — | P2 |
| Weapon look on S116 (no catalog item has a weapon look) | A6, `weapon.cjs` | missing | Weapon choice not shown | PUB `goods.json` look fields; CAP S116 of a character showing a look weapon | S | P2 |
| Monster sounds: one model unresolved (1000) | `resolved-data/audio.json` `unresolved` | missing | One monster silent | DEC the client sound table for model 1000 | S | P2 |
| Scene music, UI sounds, skill sounds | client | complete (bgm 35/35, sfx 1/1) | — | — | — | — |
| Map tiles and terrain for all 144 scenes | `client/…/rese`, `resolved-data/map` | complete | — | — | — | — |
| Brand logo | `src/brand.cjs`, `server/public/brand/` | LOCAL by design (project logo) | — | Keep | — | — |

## 6. Other

| Item | Used in | Status | Player impact | Best way | Effort | Prio |
|---|---|---|---|---|---|---|
| Công pháp family (14 tabs: ck, jy, ttk, ca, pl, th, tuha, lm, bq, ct, tq, bm, stp, nh), tables S735, S779, S1083, S1188, S1566, S1974, S57264/S57265 | panels 53901–53909, 57381–57386, 73501–73506; `kungfu.json` covers only dck/dugu/gl18 | missing | Largest closed system | CAP: opening each tab is free and makes the server send its table. Then follow `add-gameplay-module` | L | P1 |
| Thần Khí forge config S3117 | `than-khi.cjs` | missing | Closed | CAP opening the tab; pieces exist in PUB | M | P1 |
| Hoàng Đạo / Bàn Quay / Vương Gia (features 2161/2162/2248, S74277 Cfg) | yuanpan channel | missing | Closed | CAP S74277 by opening (free) | M | P2 |
| 12 Con Giáp S3041 table (feature 2060) | `con-giap.cjs` | missing | Closed | CAP; only 9524/9525 exist in PUB | M | P2 |
| Potential S1216/S1513 caps and item rows | `potential.cjs` | LOCAL | Stat cap | CAP the panel (free) | S | P1 |
| Hộ Pháp / settings defaults, S411 friend counts, S1196 event page list, macro keys S10681 | `guide-settings.cjs`, `social.cjs`, `event-page.cjs`, `macro-key.cjs` | LOCAL / not sent | Minor UI | CAP at login with a fresh character | S | P2 |
| Channel balancing (everyone on channel 1) | `channels.cjs` | LOCAL | None for a small server | Keep | — | P2 |
| Discord URL, maintenance notice timing | `discord.cjs`, `maintenance.cjs` | LOCAL by design | — | Keep (operator settings) | — | — |
| Biguan EXP/zhenqi per hour; dantian/jingjie sampled fields | `biguan-rules.json`, `dantian.json`, `jingjie.json` | LOCAL fields | Offline progression pace | MEAS: Bế quan claim on the original after a known time (free) | S | P1 |
| Voice chat caps/TTLs | `voice-rules.json` | LOCAL fields | None | Keep | — | — |

---

## Commands (offline-safe unless noted)

```bash
node server/scripts/fetch-assets.cjs --verify            # no network; lists what is missing
node server/scripts/fetch-assets.cjs --dry-run           # HEADs the missing candidates; writes nothing (contacts the CDN)
node server/scripts/fetch-assets.cjs --from-misses       # downloads the runtime-logged misses (the user runs it)
node server/scripts/item-assets.cjs                      # refreshes resolved-data/item-asset-coverage.json
node server/scripts/capture-ws.cjs ...                   # records the original (docs/CAPTURE.md)
```

After every capture round: export cleaned evidence to `resolved-data/<feature>/`, replace the LOCAL
value, move its marker from `LOCAL` to the recording's provenance, and update `FEATURE-BACKLOG.md`.
