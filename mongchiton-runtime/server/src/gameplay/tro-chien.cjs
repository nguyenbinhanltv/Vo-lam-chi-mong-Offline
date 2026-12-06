// Trợ Chiến (auto-assist): field training at chosen monster spots, docs/FEATURE-BACKLOG.md C1.
// Layouts from the client (build 7c1bebf98598: enums in chunk-5CCUKVRP, readers in main.js) and the
// original's replies in resolved-data/tro-chien/capture.jsonl:
//   C50627 SettingGet (empty)        -> S50626 Setting
//   C50663 GoiOpen (empty)           -> S50664 Goi: the free / Premium / VIP packages and their features
//   C50617 TrainOpen (i32 list hash) -> S50618 Train; the spot lists ride along only when the hash differs
//   C50619 TrainStart (u8 n x (i32 scene, i32 monster, i16 x, i16 y))
//                                    -> S50614 Status "Chuẩn bị khởi hành", S50618 Train without lists;
//                                       about 1 s later Status "Đang tới bãi ..." (state 13), and once the
//                                       role stands at the spot S1131 1 and Status "Treo máy ở bãi ..." (14)
//   C50615 Stop (empty)              -> S1131 0, Status not running "theo yêu cầu của hiệp sĩ."
//   C50625 Save (u8 key + payload)   -> no reply recorded
//   S50614 Status: u8 running, u8 mode, u8 state, i32 target monster, str text, i16 done, i16 planned
//          (+ u8 0 when sent on its own).
//   S50626 Setting (reader `be` in chunk-5CCUKVRP): i32 flags, u8 n x i32 buffs, i32 display, i32 Bảo Vật,
//          i32 bits (1 ghép đội, 2 mua hoa), u8 Hộ Pháp level, str title, u8 free, str free end, str notice,
//          u8 intro. The recording (live build c4e0fb041d42) has one byte more after the buff count and none
//          before the title; the values are the same.
// The spot catalog (resolved-data/original-monster-spots.json) is the original's S50618 list: the
// recorded lists match it spot for spot. A spot is "suggested" when its level is within 5 of the role's
// (the recorded flags are exactly the spots of level 8-18).
// LOCAL: the role is warped to a monster of the first chosen spot (the original warped us between scenes
// too, but walked within a scene); it trains there with the server auto (auto.cjs) and does not rotate
// to the other chosen spots; everyone gets the free package, 3 hours a day (the recorded free tier),
// counted while training.
// Saved points (C50629 TrainMark: u8 1 = save where the role stands, u8 2 + i32 scene, i16 x, i16 y = delete;
// S50618 lists them as i32 scene, i16 x, i16 y, str map name) are picked with monster 0 and the tile.
// LOCAL: two saved points to start with, two more with each Hộ Pháp "+2 điểm treo tự lưu" unlock; the
// status text for a saved point. Hộ Pháp (ho-phap.cjs) earns tu vi while this trains and counts kills.
// Chiến Báo (session report; reader `Se` in chunk-5CCUKVRP, main.js shows it when isNew or asked for):
//   C50643 ReportGet (empty) -> S50644 Report u8 has (0: nothing more), u8 isNew, u8 mode, str mode name,
//          str start, i32 seconds, f64 exp, i32 copper, i32 sold copper, i32 kills, i32 elite kills,
//          i32 boss kills, i32 player kills, i32 deaths, i16 runs, str stop reason,
//          u8 n x (i32 item, str name, u8 quality, i32 count), i32 assists, i16 best streak, i32 sold items,
//          i32 repairs, i32 repair cost, i32 repairs short of copper
// The client's intro: "Hết mỗi phiên có Chiến Báo tổng kết kinh nghiệm, tiền và chiến lợi phẩm." The report
// is a VIP feature (S50664 "baocao", package 2): the original answered the free role's C50643 only with
// S112 type 0 "Chiến Báo chi tiết từng phiên cần gói VIP. Mở Trợ Chiến > Gói Trợ Chiến để xem." (trailing
// u8 2; resolved-data/tro-chien/report.jsonl) and pushed no report after any of 22 recorded stops.
// LOCAL (like Hộ Pháp, another VIP feature served here): every role gets it. A training session that
// reached its spot ends with S50644 isNew 1; C50643 resends the last one (isNew 0) or u8 0. Counted:
// time trained, exp and copper from kills, kills (elite / boss when the monster says so), a death that
// ended the session, and the items picked up while training (up to 20 kinds); sales and repairs are 0.
// Bảo Vật (Tổng quát "Bảo Vật · Chiến Báo"): S50646 Treasure (reader `ye`): i32 item, str name, u8 quality,
// i32 count, str source, str map name. main.js shows "BẢO VẬT HIỆN THẾ!" with "từ <source> tại <map>" for
// every one it gets, so the server filters: the two checkboxes save C50625 section 0x0d + i32 flags (1 show
// the panel, 2 tell the world channel; recorded 2026-12-06, resolved-data/tro-chien/bao-vat.jsonl: unticking
// and ticking "Hiện bảng khi nhặt được bảo vật" sent 0d 00000000 then 0d 00000001). S50626 carries the
// flags back (Bảo Vật field). The original sent no S50646 in any recording (nothing rare was picked).
// LOCAL: a picked-up rare drop (the same items that float S253 "Nhận được bảo vật!", drops.cjs) gets the
// panel when flag 1 is set or nothing was saved yet (the client starts with the box ticked); flag 2 is
// stored but nothing is told to the world channel.
// Alert (S50692, reader `fe`): u8 type, i32 role, str name, str map name, i32 count. main.js toasts type 1
// "BỊ TẤN CÔNG!" ("<name> đang tấn công hiệp sĩ tại <map>"), 2 "TRỌNG THƯƠNG" ("<name> đã hạ hiệp sĩ (lần thứ
// N). Đã ghi vào Sổ Ân Oán."), 3 "BÁO THÙ THÀNH CÔNG!" ("Đã hạ <name> (lần báo thù thứ N)"). Part of Ân Oán
// (a VIP feature); not recorded (it needs another player to attack the role).
// LOCAL: pvp.cjs raises the events through an-oan.cjs: type 1 on a PK hit (once per 20 s per attacker, only
// with the Ân Oán "Báo ngay" flag while Trợ Chiến runs), 2 when a player kills the role (the Sổ Ân Oán count),
// 3 when a revenge kill completes; duels send none. Map = own scene.
// Thu Lộc ("tự nhận quà miễn phí", a Premium feature; the Nhật Trình tab's claim button):
//   C50647 ThuLocClaim (empty) -> S50648 ThuLoc (reader `me`): u8 manual, i32 flags, u8 n x (str source,
//          i32 item, str name, u8 quality, i32 count), u8 m x (i32 source bit, str name, u8 state, str detail)
// main.js toasts "THU LỘC" "Nhận N phần quà: <name> xN, ..." (or "Đã báo danh hôm nay." when every row has
// item 0) and repaints the Nhật Trình source chips (state 3 greys the chip). flags = Nhật Trình's
// thuLocFlags, saved by the client as C50625 section 0x07 (bits 0x3f sources, 0x100 "tự nhận"; recorded
// 0000013f). Not recorded: the tab is locked on the free package.
// LOCAL: Báo danh (1), Điểm danh tháng (2) and Quà đăng nhập tuần (4) claim through welfare.cjs; Hộp quà
// online (8), Quà chưa nhận (16) and Rương năng động (32) do not exist here ("Chưa mở"). Claiming anything
// fills the Hộ Pháp "Thu Lộc nhận quà 1 lần" task. State 3 = nothing left, 0 = still waiting (full bag).
const MODE = { None: 0, PhoBan: 1, Train: 2, VanTieu: 3, TruyKich: 4, NhatTrinh: 7, NhiemVu: 8, SatTran: 12 }; // chunk-5CCUKVRP enum d
// Sát Trận (C50657 SatTranStart: i32 flags, i16 radius, str leader; the panel's writer `als`). flags (main.js
// enum Nn): bits 0-1 the Thế (0 Hộ Thân "Bị đánh thì đánh trả, xong lại về chỗ cũ", 1 Hộ Giá "Theo chủ soái,
// đánh đúng kẻ chủ soái đánh", 2 Trấn Thủ "Giữ chỗ đang đứng, địch vào là đánh", 3 Lùng Sát "Tự tìm đối thủ
// khắp bản đồ, mỗi giờ hỏi lại"), bits 2-3 the priority (0 Bảo vệ, 1 Báo thù, 2 Kết liễu, 3 Gần nhất),
// 0x20 HO_DONG_DOI (guard the team too). The panel: "Giao chiến thì tắt treo máy, tự bật PK Toàn, xong việc
// trả lại PK cũ." Not recorded (Premium; starting is not free). LOCAL: the server auto (auto.cjs, ws.auto.pvp)
// fights the one player this picks: Hộ Thân players who hit the role (or its team with 0x20) in the last
// 30 s, Trấn Thủ anyone in the radius, Hộ Giá whoever hit the leader or the leader's target, near the leader.
// sat-tran.cjs "ƯU TIÊN" names come first and "BỎ QUA" names are never picked; then the priority. PK mode is
// set to Toàn thể and restored on stop. Lùng Sát needs a Lùng Sát zone, which this server has none of (the
// recorded panel says not in a zone), so it is refused; S50662 SatAsk / C50661 (its hourly ask) stay unused.
const SAT_THE = ['Hộ Thân', 'Hộ Giá', 'Trấn Thủ', 'Lùng Sát'];
const SAT_HURT_MS = 30000, SAT_ZONE = 'kênh 2, Cổ Mộ Mật Thất, Tàng Long Đàm, lúc Đoạt cờ'; // recorded zone text
const hurtBy = new Map(); // victim role id -> Map(attacker id -> time), fed by pvp.cjs hits
// Nhiệm vụ vòng (C50687 NhiemVuStart: i32 flags, bit i = the i-th S50686 task: 1 Nhiệm Vụ Ngày 3002, 2 Nhiệm
// Vụ Tuần 3001; the client's helper sends 3). Not recorded (Premium; starting is not free). LOCAL: the role is
// sent to the task's NPC (Trưởng Lão, Tương Dương) and, every 3 s, takes and hands in the quest through
// tasks.cjs (C302 accept, C1940 / C304 complete, the same checks as a player's), until the loop is 20/20 or
// the quest cannot be taken; a quest with objectives left waits for them. Counts against the free time.
// Vận tiêu (C50623 VanTieuStart: i32 cart, i32 destination scene, i32 reward item; the panel's writer `alq`,
// the same payload as save section 0x03). Not recorded (Premium; the role has no guild). LOCAL: the role is
// sent to Hàn Nã Sơn, takes the cart through van-tieu.cjs (the same checks and deposit as the NPC window),
// is sent beside the end NPC ("Truyền tống địa điểm vận tiêu" is a client feature), and hands the cart in for
// the chosen reward once van-tieu.cjs counts it as arrived; a run already taken by hand is carried on. One
// escort per start; the time counts against the free hours; the Chiến Báo counts the deliveries and the prize.
const VT_GAP_MS = 3000;
const NV_TASKS = [3002, 3001]; // the S50686 rows, in order (tro-chien-panels.cjs NHIEM_VU)
const NV_GAP_MS = 3000;
// Nhật Trình (C50651 NhatTrinhStart: i32 flags, the S50650 steps 1 Thu Lộc, 2 Phó bản, 4 Vận tiêu, 8 Nhiệm vụ
// vòng, 16 Train quái; the client's own helper sends 0x1f). Not recorded (Premium; starting is not free).
// LOCAL: the chosen steps run in that order as one session: Thu Lộc claims what it can (the S50648 panel),
// Phó bản runs every dungeon open today that the role's level allows, Train quái trains at the last chosen
// spots (or the suggested spot nearest the role's level) until the free time ends or the player stops.
// Nhiệm vụ vòng runs the Nhiệm vụ mode below (both tasks); Vận tiêu runs one escort with the saved picks
// (section 0x03, else the first cart, destination and reward the role may take), skipped with a notice when
// the role cannot take one (no guild, no runs left). The status says "Nhật Trình - ..."
// with mode 7; one Chiến Báo (mode 7, runs = steps done) covers the whole session.
// Truy kích (C50635 TruyKichStart: u8 priority, u8 n x (i16 start, i16 end minutes of the day), the panel's
// writer `alr`, the same payload as save section 0x04; the list is role.pkPursue, an-oan.cjs). Not recorded
// (Premium; starting is not a free action). LOCAL: inside the chosen windows (any time when none) the role
// is sent next to the first online target by the priority (0 the list order, 1 nearest, 2 least HP,
// 3 lowest level) when it is in another scene or more than 12 tiles away, at most every 10 s; the fight is
// the player's (or the client auto's). Targets inside a dungeon copy are skipped. A revenge kill (pvp.cjs)
// takes the target off the list; the session ends when the list is empty. Waiting does not use the free time.
// Phó bản (C50613 PhoBanStart: u8 mua hoa, u8 auto-accept team, u8 n x i32 Trợ Chiến dungeon id, u8 mức; the
// ids are the S50612 rows, tro-chien-panels.cjs PHO_BAN). Not recorded (Premium; starting is not a free action).
// LOCAL: the chosen dungeons that exist here (Thiên Quan, Doanh Trại, Mê Cung, Tàng Kinh Các) are entered in
// order, alone, through instances.cjs autoEnter; the server auto clears each floor, the role takes the gate
// when it opens, and after the last floor waits for the copy to close (instances.cjs sends it home) before
// the next one. A dungeon that cannot be entered (level, daily count) is skipped with a notice. Status texts
// are local; the time counts against the free hours like training; the Chiến Báo counts the dungeons done.
const PANELS = require('./tro-chien-panels.cjs');
const PHO_BAN_IDS = new Map(PANELS.PHO_BAN.map(([id, map, name, level, , days]) => [id, { map, name, level, days }]));
const NT_STEP = { ThuLoc: 1, PhoBan: 2, VanTieu: 4, NhiemVu: 8, Train: 16 };
const STATE = { Idle: 0, Ready: 1, Going: 13, Training: 14 };
const TRAIN = { enabled: 1, autoMinutes: 500, maxSelect: 5, switchSeconds: 60 }; // recorded
const FREE_SECONDS = 3 * 3600; // recorded: limitToday 10800, the free pack's 3 hours a day
const TEXT = {
  ready: 'Chuẩn bị khởi hành',
  going: (spot, i, n) => `Đang tới bãi ${spot.monsterName} - ${spot.mapName} (${i}/${n})`,
  training: (spot, i, n) => `Treo máy ở bãi ${spot.monsterName} - ${spot.mapName} (${i}/${n})`,
  stopped: 'theo yêu cầu của hiệp sĩ.',
  died: 'hiệp sĩ đã trọng thương.', // LOCAL: the report's stop reason after a death
  modeName: 'Train quái', // the tab's name (S50664 feature "train")
  phoBanName: 'Phó bản', // the tab's name
  phoBan: (name, i, n) => `Đang vượt phó bản ${name} (${i}/${n})`, // LOCAL
  phoBanDone: 'đã vượt xong các phó bản đã chọn.', // LOCAL
  phoBanNone: 'không vào được phó bản nào đã chọn.', // LOCAL
  autoOff: 'hiệp sĩ đã tắt treo máy.',
  limit: 'đã hết thời gian Trợ Chiến miễn phí hôm nay.', // LOCAL
  noSpot: 'không tìm thấy bãi quái đã chọn.', // LOCAL
  mark: 'điểm treo', // LOCAL: the monster name shown for a saved point
  truyKichName: 'Truy kích', // the tab's name (q() in chunk-5CCUKVRP)
  tkChase: (name, map) => `Đang truy kích ${name} - ${map}`, // LOCAL
  tkOffline: n => `Chờ kẻ thù lên mạng (${n} người trong danh sách)`, // LOCAL
  tkWindow: 'Ngoài khung giờ truy kích, đang chờ', // LOCAL
  tkDone: 'đã báo thù xong danh sách truy kích.', // LOCAL
  tkEmpty: 'danh sách truy kích trống.', // LOCAL
  ntName: 'Nhật Trình', // the tab's name
  ntDone: 'đã đi xong Nhật Trình.', // LOCAL
  ntSkip: name => `Nhật Trình bỏ qua ${name}: chưa đủ điều kiện.`, // LOCAL
  nvName: 'Nhiệm vụ vòng', // q() in chunk-5CCUKVRP
  satName: 'Sát Trận', // the tab's name
  satText: (the, n) => `${the}: ${n ? `đang giao chiến với ${n}` : 'đang canh giữ'}`, // LOCAL
  satZone: `Lùng Sát chỉ ở ${SAT_ZONE}.`, // the panel's own wording
  satLeader: 'chủ soái không trực tuyến.', // LOCAL
  nvGoing: name => `Đang tới chỗ ${name}`, // LOCAL
  nvDoing: (name, i, n) => `Đang làm ${name} (${i}/${n})`, // LOCAL
  nvDone: 'đã làm xong nhiệm vụ vòng.', // LOCAL
  nvNone: 'không còn nhiệm vụ vòng nào nhận được.', // LOCAL
  vtName: 'Vận tiêu', // the tab's name
  vtGoing: 'Đang tới Tiêu Cục gặp Hàn Nã Sơn', // LOCAL
  vtEscort: (name, map) => `Đang áp tiêu tới ${name} - ${map}`, // LOCAL
  vtDone: 'đã giao tiêu xong.', // LOCAL
  vtFail: 'vận tiêu thất bại.', // LOCAL
  vtNone: 'không nhận được tiêu.', // LOCAL
};
const TK_RANGE = 12, TK_WARP_MS = 10000;
const SAVE_MAX_SECTION = 0x0d, SAVE_MAX_BYTES = 256; // bounds what one role may store through C50625
// S50626 as recorded: no flags or buffs, display 0x40, Bảo Vật 0x140, bits 1 (ghép đội), Hộ Pháp
// level 0 "Hộ Vệ Tập Sự", not free, no end date, the trial notice, intro 0.
const SETTING = { flags: 0, display: 0x40, baoVat: 0x140, bits: 1, hoPhapLevel: 0, hoPhapTitle: 'Hộ Vệ Tập Sự',
  isFree: 0, freeEnd: '', freeMessage: 'Trợ Chiến đang trong thời gian miễn phí thử nghiệm. Hết thời hạn sẽ tính phí.', intro: 0 };
// S50664 packages and features, as recorded (prices in Tpoint; nothing here is sold locally).
const PACKS = [[0, 'Miễn phí', 0, 0, 0, 3], [1, 'Premium', 288, 1288, 7, 0], [2, 'VIP', 888, 2888, 7, 0]];
const FEATURES = [
  ['tongquat', 'Tổng quát: tự dùng thuốc, kỹ năng hỗ trợ, tự nhận Bế Quan', 0, 'Tổng quát'],
  ['train', 'Train quái tại bãi', 0, 'Train quái'],
  ['nhiemvu', 'Nhiệm vụ chính tuyến, phụ tuyến', 0, ''],
  ['hanhtrang', 'Hành Trang: tự bán, cất đồ rác', 0, 'Hành Trang'],
  ['hienthi', 'Hiển thị: zoom, giảm lag', 0, 'Hiển thị'],
  ['phoban', 'Phó bản: tự vượt, ghép đội', 1, 'Phó bản'],
  ['vuotainhanh', 'Vượt ải nhanh (chỉ điện thoại): nút Tự chơi', 1, ''],
  ['vantieu', 'Vận tiêu', 1, 'Vận tiêu'],
  ['nhiemvuvong', 'Nhiệm vụ vòng ngày, tuần', 1, ''],
  ['sanlung', 'Săn lùng: Sóc báu, Boss, Mông Cổ', 1, 'Săn lùng'],
  ['nhattrinh', 'Nhật Trình: một nút chạy cả ngày', 1, 'Nhật Trình'],
  ['thuloc', 'Thu Lộc: tự nhận quà miễn phí', 1, ''],
  ['tuvaolai', 'Tự chạy lại phó bản khi rớt mạng, bảo trì xong', 1, ''],
  ['sattran', 'Sát Trận: tự PK, liên trảm', 2, 'Sát Trận'],
  ['truykich', 'Truy kích kẻ thù', 2, 'Truy kích'],
  ['anoan', 'Ân Oán: đánh trả, lánh mặt', 2, 'Ân Oán'],
  ['hophap', 'Hộ Pháp: tu vi, nhiệm vụ ngày, quà', 2, 'Hộ Pháp'],
  ['baocao', 'Chiến Báo chi tiết từng phiên', 2, ''],
  ['huyhieu', 'Khung VIP Trợ Chiến trên bảng', 2, ''],
];
const catalog = require('../../../resolved-data/original-monster-spots.json');
const mapName = new Map(catalog.maps.map(m => [m.sceneID, m.name]));
const suggested = (spot, level) => Math.abs(spot.level - level) <= 5;

// FNV-1a of what the lists depend on, so a client holding the same lists gets none.
function listHash(level) {
  let h = 0x811c9dc5;
  const text = catalog.spots.map(s => `${s.sceneID}:${s.monsterID}:${suggested(s, level) ? 1 : 0}`).join(',');
  for (const c of Buffer.from(text)) { h ^= c; h = Math.imul(h, 0x01000193); }
  return h | 0;
}
function writeStatus(w, s) {
  w.u8(s.running).u8(s.mode).u8(s.state).i32(s.target).str(s.text).i16(s.done || 0).i16(s.planned || 0);
}
// C50619 body -> chosen spots, or null when malformed.
function parseStart(b, max = TRAIN.maxSelect) {
  if (!b.length || b.length !== 1 + b[0] * 12 || b[0] > max) return null;
  const picks = [];
  for (let i = 0, o = 1; i < b[0]; i++, o += 12)
    picks.push({ scene: b.readInt32BE(o), monster: b.readInt32BE(o + 4), x: b.readInt16BE(o + 8), y: b.readInt16BE(o + 10) });
  return picks;
}
const today = require('./ho-phap.cjs').localDay;

module.exports = function troChien({ send, save, auto, warp, spotTile, hoPhap = null, welfare = null, dungeon = null, peer = () => null, quest = null,
  pvp = null, team = () => [], peerByName = () => null, escort = null,
  itemDefs = require('./inventory.cjs').itemDefinitions, sceneName = id => mapName.get(id) || '', now = Date.now }) {
  function state(r) {
    const s = (r.troChien ||= { picks: [], saved: {}, day: '', used: 0 });
    s.marks ||= [];
    return s;
  }
  const unlocks = r => hoPhap?.trainUnlocks(r) || 0;
  const maxSelect = r => TRAIN.maxSelect + unlocks(r);
  const maxMarks = r => 2 + 2 * unlocks(r);
  function usedToday(r, t = now()) {
    const s = state(r);
    if (s.day !== today(t)) { s.day = today(t); s.used = 0; }
    return s.used;
  }
  // A standalone S50614 ends with one more byte than the Status inside S50618 (0 in every recording). The
  // live build (c4e0fb041d42) reads it as `vuotAi` (`left > 0 && u8 === 1`, chunk-F7VBNRFI); the mirror
  // build ignores it. Both builds take the same bytes.
  function status(ws, s) { send(ws, 50614, w => { writeStatus(w, s); w.u8(0); }); }
  function current(ws) {
    const s = currentStep(ws), j = ws.troChien?.journey;
    return j ? { ...s, mode: MODE.NhatTrinh, text: `${TEXT.ntName} - ${s.text}` } : s;
  }
  function currentStep(ws) {
    const run = ws.troChien;
    if (run?.mode === MODE.NhatTrinh) return { running: 1, mode: MODE.NhatTrinh, state: run.state, target: 0, text: run.text };
    if (!run) return { running: 0, mode: MODE.None, state: STATE.Idle, target: 0, text: '' };
    if (run.mode === MODE.SatTran) return { running: 1, mode: MODE.SatTran, state: run.state, target: 0, text: run.text || TEXT.ready };
    if (run.mode === MODE.VanTieu) return { running: 1, mode: MODE.VanTieu, state: run.state, target: 0, text: run.text || TEXT.ready };
    if (run.mode === MODE.NhiemVu) return { running: 1, mode: MODE.NhiemVu, state: run.state, target: 0, text: run.text || TEXT.ready };
    if (run.mode === MODE.TruyKich) return { running: 1, mode: MODE.TruyKich, state: run.state, target: 0, text: run.text || TEXT.ready };
    if (run.mode === MODE.PhoBan) {
      const q = run.queue[Math.min(run.i, run.queue.length - 1)];
      return { running: 1, mode: MODE.PhoBan, state: run.state, target: 0,
        text: run.state === STATE.Ready && !run.started ? TEXT.ready : TEXT.phoBan(q.name, run.i + 1, run.queue.length) };
    }
    const spot = run.spots[0], text = run.state === STATE.Ready ? TEXT.ready
      : (run.state === STATE.Going ? TEXT.going : TEXT.training)(spot, 1, run.spots.length);
    return { running: 1, mode: MODE.Train, state: run.state, target: spot.monster, text };
  }
  function train(ws, clientHash) {
    const r = ws.role, hash = listHash(r.level || 1), lists = clientHash !== hash, picks = state(r).picks;
    send(ws, 50618, w => {
      w.u8(TRAIN.enabled).i32(TRAIN.autoMinutes).u8(maxSelect(r)).i16(TRAIN.switchSeconds);
      w.u8(picks.length);
      for (const p of picks) w.i32(p.scene).i32(p.monster).i16(p.x).i16(p.y);
      w.i32(hash).u8(lists ? 1 : 0);
      if (lists) {
        w.u16(catalog.maps.length);
        for (const m of catalog.maps) w.i32(m.sceneID).str(m.name).i16(m.levelLimit);
        w.u16(catalog.spots.length);
        for (const s of catalog.spots) w.i32(s.sceneID).i32(s.monsterID).str(s.monsterName).i16(s.level).i16(s.count).u8(suggested(s, r.level || 1) ? 1 : 0);
      }
      const marks = state(r).marks;
      w.u8(marks.length);
      for (const m of marks) w.i32(m.scene).i16(m.x).i16(m.y).str(sceneName(m.scene));
      writeStatus(w, current(ws));
    });
  }
  // C50625 section 0x0d (i32 flags), or null when never saved.
  function baoVat(r) {
    const hex = state(r).saved[0x0d];
    return typeof hex === 'string' && hex.length === 8 ? Buffer.from(hex, 'hex').readInt32BE(0) : null;
  }
  function setting(ws) {
    const c = SETTING;
    send(ws, 50626, w => w.i32(c.flags).u8(0).i32(c.display).i32(baoVat(ws.role) ?? c.baoVat).i32(c.bits)
      .u8(c.hoPhapLevel).str(hoPhap ? hoPhap.title(ws.role) : c.hoPhapTitle).u8(c.isFree).str(c.freeEnd).str(c.freeMessage).u8(c.intro));
  }
  function goi(ws) {
    const used = Math.floor(usedToday(ws.role));
    send(ws, 50664, w => {
      w.u8(1).u8(0).i32(0).i32(0).i32(used).i32(FREE_SECONDS);
      w.u8(PACKS.length);
      for (const [ma, ten, gia, giaGach, soNgay, gio] of PACKS) w.u8(ma).str(ten).i32(gia).i32(giaGach).i16(soNgay).i16(gio);
      w.u8(FEATURES.length);
      for (const [ma, ten, goi, the] of FEATURES) w.str(ma).str(ten).u8(goi).str(the);
      w.str('').u8(0);
    });
  }
  function writeReport(w, p, isNew) {
    if (!p) { w.u8(0); return; }
    w.u8(1).u8(isNew ? 1 : 0).u8(p.mode).str(p.modeName).str(p.start).i32(p.seconds).f64(p.exp).i32(p.copper).i32(0)
      .i32(p.kills).i32(p.elite).i32(p.boss).i32(0).i32(p.deaths).i16(p.runs).str(p.reason);
    const items = p.items || [];
    w.u8(items.length);
    for (const it of items) w.i32(it.id).str(it.name).u8(it.quality).i32(it.count);
    w.i32(0).i16(0).i32(0).i32(0).i32(0).i32(0);
  }
  const pad = n => String(n).padStart(2, '0');
  const startText = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
  // Close the session's tally into the saved report and push it (only once it reached its spot).
  function finish(ws, run, reason) {
    const k = run.tally;
    if (!k) return;
    const r = ws.role, dead = (r.combat?.hp ?? 1) === 0;
    const pb = run.mode === MODE.PhoBan, tk = run.mode === MODE.TruyKich, nv = run.mode === MODE.NhiemVu || run.mode === MODE.VanTieu, st = run.mode === MODE.SatTran, j = run.journey;
    if (st) run.done = Math.max(0, (r.satTran?.kills || 0) - run.kills0);
    const p = { mode: j ? MODE.NhatTrinh : run.mode || MODE.Train, modeName: j ? TEXT.ntName : st ? TEXT.satName : run.mode === MODE.VanTieu ? TEXT.vtName : nv ? TEXT.nvName : tk ? TEXT.truyKichName : pb ? TEXT.phoBanName : TEXT.modeName, start: startText(k.at), seconds: Math.max(0, Math.round((now() - k.at) / 1000)),
      exp: k.exp, copper: k.copper, kills: k.kills, elite: k.elite, boss: k.boss, deaths: dead ? 1 : 0, runs: j ? j.done : pb || tk || nv || st ? run.done : run.spots.length, items: k.items,
      reason: dead ? TEXT.died : reason };
    state(r).report = p; save();
    send(ws, 50644, w => writeReport(w, p, true));
  }
  function report(ws) { send(ws, 50644, w => writeReport(w, state(ws.role).report || null, false)); }
  function end(ws, text) {
    if (!ws.troChien) return;
    // Phó bản keeps the auto on between dungeons too.
    const wasTraining = ws.troChien.state === STATE.Training || (ws.troChien.mode === MODE.PhoBan && !!ws.auto);
    const run = ws.troChien;
    ws.troChien = null;
    if (wasTraining && ws.auto) auto.stop(ws);
    else if (wasTraining) send(ws, 1131, w => w.u8(0));
    if (run.mode === MODE.SatTran && pvp) pvp.setMode(ws, run.oldPk);
    if (run.journey && [TEXT.phoBanDone, TEXT.phoBanNone, TEXT.noSpot, TEXT.nvDone, TEXT.nvNone, TEXT.vtDone, TEXT.vtFail, TEXT.vtNone].includes(text)) {
      if (run.done) run.journey.done++;
      nextStep(ws, run.journey);
      return;
    }
    status(ws, { running: 0, mode: 0, state: 0, target: 0, text });
    finish(ws, run, text);
  }
  function spotsOf(r, picks) {
    const spots = [];
    for (const p of picks) {
      const s = catalog.spots.find(c => c.sceneID === p.scene && c.monsterID === p.monster);
      if (s) spots.push({ ...p, monsterName: s.monsterName, mapName: mapName.get(s.sceneID) || '' });
      else if (p.monster === 0 && state(r).marks.some(m => m.scene === p.scene && m.x === p.x && m.y === p.y))
        spots.push({ ...p, monsterName: TEXT.mark, mapName: sceneName(p.scene), tile: { x: p.x, y: p.y } });
    }
    return spots;
  }
  function start(ws, b) {
    const r = ws.role, picks = parseStart(b, maxSelect(r));
    if (!picks || !ws.ready || ws.place) return; // LOCAL: not from a dungeon
    const spots = spotsOf(r, picks);
    if (!spots.length) return;
    if (ws.troChien) end(ws, TEXT.stopped);
    state(r).picks = picks; save();
    if (usedToday(r) >= FREE_SECONDS) { status(ws, { running: 0, mode: 0, state: 0, target: 0, text: TEXT.limit }); return; }
    ws.troChien = { spots, state: STATE.Ready, at: now() };
    status(ws, current(ws));
    train(ws, listHash(r.level || 1));
  }
  function phoBanStart(ws, b) {
    const r = ws.role;
    if (!dungeon || b.length < 4 || b.length !== 4 + 4 * b[2] || !ws.ready || ws.place) return;
    const queue = [];
    for (let i = 0; i < b[2]; i++) { const q = PHO_BAN_IDS.get(b.readInt32BE(3 + 4 * i)); if (q && !queue.includes(q)) queue.push(q); }
    if (!queue.length) return;
    if (ws.troChien) end(ws, TEXT.stopped);
    if (usedToday(r) >= FREE_SECONDS) { status(ws, { running: 0, mode: 0, state: 0, target: 0, text: TEXT.limit }); return; }
    ws.troChien = { mode: MODE.PhoBan, queue, i: 0, done: 0, state: STATE.Ready, at: now() };
    status(ws, current(ws));
  }
  const notice = (ws, text) => send(ws, 112, w => w.u8(1).str(text));
  // pvp.cjs: `attacker` hit `ws` (any player hit, duels too; only recent ones matter).
  function hurt(ws, attackerId) {
    if (!ws?.role || !attackerId) return;
    let m = hurtBy.get(ws.role.id);
    if (!m) hurtBy.set(ws.role.id, m = new Map());
    m.set(attackerId, now());
  }
  const hurtRecently = (id, t) => [...(hurtBy.get(id) || [])].filter(([, at]) => t - at <= SAT_HURT_MS).map(([a]) => a);
  function satTranStart(ws, b) {
    const r = ws.role;
    if (!pvp || b.length < 8 || b.length !== 8 + b.readUInt16BE(6) || !ws.ready || ws.place) return;
    const flags = b.readInt32BE(0), the = flags & 3, radius = Math.max(1, Math.min(25, b.readInt16BE(4)));
    const leader = b.subarray(8).toString().trim();
    const stop = text => status(ws, { running: 0, mode: 0, state: 0, target: 0, text });
    if (ws.troChien) end(ws, TEXT.stopped);
    if (the === 3) { stop(TEXT.satZone); return; }
    const lead = the === 1 ? peerByName(leader) : null;
    if (the === 1 && (!lead || lead === ws)) { stop(TEXT.satLeader); return; }
    if (usedToday(r) >= FREE_SECONDS) { stop(TEXT.limit); return; }
    auto.handle(ws, 1121, Buffer.from([1]));
    if (!ws.auto) { stop(TEXT.autoOff); return; }
    ws.auto.pvp = true;
    const oldPk = r.pkMode || 0;
    pvp.setMode(ws, 3);
    const t = now();
    ws.troChien = { mode: MODE.SatTran, the, priority: (flags >> 2) & 3, team: !!(flags & 0x20), radius, leader: lead?.role.id || 0,
      anchor: { x: r.x, y: r.y }, oldPk, kills0: r.satTran?.kills || 0, state: STATE.Training, at: t, foe: 0,
      text: TEXT.satText(SAT_THE[the], ''), tally: { at: t, exp: 0, copper: 0, kills: 0, elite: 0, boss: 0, items: [] } };
    status(ws, current(ws));
  }
  // The one player the Sát Trận auto should fight now (auto.cjs targets), or none.
  function pvpTarget(ws) {
    const run = ws.troChien, r = ws.role;
    if (run?.mode !== MODE.SatTran || !pvp) return [];
    const t = now(), d = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
    const lead = run.the === 1 ? peer(run.leader) : null;
    const center = lead ? lead.role : run.anchor;
    const names = new Map((r.satTran?.names || []).map(n => [n.id, n.type]));
    let list = pvp.candidates(ws).filter(p => p.hp > 0 && names.get(p.id) !== 0 && d(p, center) <= run.radius);
    const guarded = run.the === 1 ? [run.leader] : [r.id, ...(run.team ? team(r.id) : [])];
    const hitters = new Set(guarded.flatMap(id => hurtRecently(id, t)));
    if (lead?.auto?.target) hitters.add(lead.auto.target);
    if (run.the !== 2) list = list.filter(p => hitters.has(p.id));
    const avenge = new Set([...(r.pkPursue || []), ...Object.keys(r.anOan?.book || {}).map(Number)]);
    const key = [p => hitters.has(p.id) ? 0 : 1, p => avenge.has(p.id) ? 0 : 1, p => p.hp / Math.max(1, p.maxHp), p => d(p, r)][run.priority];
    list.sort((a, b) => (names.get(b.id) === 1) - (names.get(a.id) === 1) || key(a) - key(b) || d(a, r) - d(b, r) || a.id - b.id);
    return list.slice(0, 1);
  }
  function tickSatTran(ws, run, t) {
    const r = ws.role;
    if (!ws.auto) { end(ws, TEXT.autoOff); return; }
    if (run.the === 1) {
      const lead = peer(run.leader);
      if (!lead || lead.role.scene !== r.scene) { end(ws, TEXT.satLeader); return; }
      ws.auto.x = lead.role.x; ws.auto.y = lead.role.y;
    }
    const s = state(r);
    usedToday(r, t); s.used += (t - run.at) / 1000; run.at = t;
    if (s.used >= FREE_SECONDS) { s.used = FREE_SECONDS; save(); end(ws, TEXT.limit); return; }
    const foe = pvpTarget(ws)[0], text = TEXT.satText(SAT_THE[run.the], foe ? foe.player?.role?.name || '' : '');
    if (text !== run.text) { run.text = text; status(ws, current(ws)); }
    // Hộ Thân: back to the old spot once nobody is left to answer.
    if (!foe && run.the === 0 && Math.max(Math.abs(r.x - run.anchor.x), Math.abs(r.y - run.anchor.y)) > 2 && t >= (run.back || 0)) {
      run.back = t + 3000;
      send(ws, 1135, w => w.i16(run.anchor.x).i16(run.anchor.y));
    }
  }
  function nvQueue(ws, flags) {
    if (!quest) return [];
    return NV_TASKS.filter((id, i) => flags & (1 << i)).filter(id => { const p = quest.progress(ws, id); return p && (p.active || p.available); });
  }
  const nvRun = (queue, t, journey = null) => ({ mode: MODE.NhiemVu, queue, state: STATE.Ready, at: t, next: 0, done: 0, text: TEXT.ready,
    journey, tally: journey ? journey.tally : { at: t, exp: 0, copper: 0, kills: 0, elite: 0, boss: 0, items: [] } });
  function nhiemVuStart(ws, b) {
    const r = ws.role;
    if (b.length !== 4 || !ws.ready || ws.place) return;
    const queue = nvQueue(ws, b.readInt32BE(0));
    if (!queue.length) return;
    if (ws.troChien) end(ws, TEXT.stopped);
    if (usedToday(r) >= FREE_SECONDS) { status(ws, { running: 0, mode: 0, state: 0, target: 0, text: TEXT.limit }); return; }
    ws.troChien = nvRun(queue, now());
    status(ws, current(ws));
  }
  function tickNhiemVu(ws, run, t) {
    const r = ws.role, say = (st, text) => { if (run.state !== st || run.text !== text) { run.state = st; run.text = text; status(ws, current(ws)); } };
    if (run.state === STATE.Ready && t - run.at < 1000) return;
    const s = state(r);
    usedToday(r, t); s.used += (t - run.at) / 1000; run.at = t;
    if (s.used >= FREE_SECONDS) { s.used = FREE_SECONDS; save(); end(ws, TEXT.limit); return; }
    let p = run.queue.length ? quest.progress(ws, run.queue[0]) : null;
    while (p && !p.active && !p.available) { run.queue.shift(); p = run.queue.length ? quest.progress(ws, run.queue[0]) : null; }
    if (!p) { end(ws, run.done ? TEXT.nvDone : TEXT.nvNone); return; }
    const npc = p.active ? p.endNpc : p.acceptNpc;
    if (!ws.ready) return;
    if (r.scene !== npc.sceneId || Math.max(Math.abs(r.x - npc.x), Math.abs(r.y - npc.y)) > 2) {
      say(STATE.Going, TEXT.nvGoing(npc.name));
      if (t >= run.next) { run.next = t + NV_GAP_MS; warp(ws, npc.sceneId, npc.x, npc.y); }
      return;
    }
    say(STATE.Training, TEXT.nvDoing(p.name, Math.min(p.done + 1, p.max), p.max));
    if (t < run.next) return;
    run.next = t + NV_GAP_MS;
    const ids = Buffer.alloc(8); ids.writeInt32BE(npc.id, 0); ids.writeInt32BE(p.id, 4);
    if (!p.active) { quest.handle(ws, 302, ids); return; }
    if (!p.ready) return; // objectives left: the player (or the auto) does them
    quest.handle(ws, p.loop ? 1940 : 304, p.loop ? Buffer.concat([ids, Buffer.alloc(7)]) : ids);
    const after = quest.progress(ws, p.id);
    if (after && after.done > p.done) { run.done++; say(STATE.Training, TEXT.nvDoing(p.name, Math.min(after.done + 1, p.max), p.max)); }
  }
  const vtRun = (pick, t, journey = null) => ({ mode: MODE.VanTieu, ...pick, state: STATE.Ready, at: t, next: 0, done: 0, text: TEXT.ready,
    journey, tally: journey ? journey.tally : { at: t, exp: 0, copper: 0, kills: 0, elite: 0, boss: 0, items: [] } });
  // The saved picks (section 0x03) when the role may take them, else the first cart, destination and reward it may.
  function vtPick(ws) {
    const info = escort.info(ws), hex = state(ws.role).saved[3];
    if (!info.canUse || (info.timesLeft <= 0 && !escort.run(ws.role))) return null;
    if (typeof hex === 'string' && hex.length === 24) {
      const b = Buffer.from(hex, 'hex'), c = info.carts.find(x => x.id === b.readInt32BE(0) && x.learn);
      if (c && c.dests.some(d => d.scene === b.readInt32BE(4) && d.level <= ws.role.level) && c.rewards.some(x => x.id === b.readInt32BE(8)))
        return { cart: c.id, dest: b.readInt32BE(4), item: b.readInt32BE(8) };
    }
    const c = info.carts.find(x => x.learn), d = c?.dests.find(x => x.level <= ws.role.level);
    return c && d ? { cart: c.id, dest: d.scene, item: c.rewards[0].id } : null;
  }
  function vanTieuStart(ws, b) {
    const r = ws.role;
    if (b.length !== 12 || !escort || !ws.ready || ws.place) return;
    const info = escort.info(ws), cart = b.readInt32BE(0), dest = b.readInt32BE(4), item = b.readInt32BE(8);
    const c = info.carts.find(x => x.id === cart);
    if (!c || !c.dests.some(d => d.scene === dest) || !c.rewards.some(x => x.id === item)) return;
    if (ws.troChien) end(ws, TEXT.stopped);
    if (usedToday(r) >= FREE_SECONDS) { status(ws, { running: 0, mode: 0, state: 0, target: 0, text: TEXT.limit }); return; }
    ws.troChien = vtRun({ cart, dest, item }, now());
    status(ws, current(ws));
  }
  function tickVanTieu(ws, run, t) {
    const r = ws.role, say = (st, text) => { if (run.state !== st || run.text !== text) { run.state = st; run.text = text; status(ws, current(ws)); } };
    if (run.state === STATE.Ready && t - run.at < 1000) return;
    const s = state(r);
    usedToday(r, t); s.used += (t - run.at) / 1000; run.at = t;
    if (s.used >= FREE_SECONDS) { s.used = FREE_SECONDS; save(); end(ws, TEXT.limit); return; }
    if (!ws.ready) return;
    let cur = escort.run(r);
    if (!cur) {
      if (run.taken) { end(ws, TEXT.vtFail); return; } // cancelled by hand
      const a = escort.acceptNpc;
      if (r.scene !== a.scene || Math.max(Math.abs(r.x - a.x), Math.abs(r.y - a.y)) > 2) {
        say(STATE.Going, TEXT.vtGoing);
        if (t >= run.next) { run.next = t + VT_GAP_MS; warp(ws, a.scene, a.x, a.y); }
        return;
      }
      if (!escort.accept(ws, run.cart, run.dest)) { end(ws, TEXT.vtNone); return; }
      cur = escort.run(r);
    }
    run.taken = true;
    if (cur.status === 13) { end(ws, TEXT.vtFail); return; }
    const npc = escort.npc(cur.dest);
    say(STATE.Going, TEXT.vtEscort(npc.name, sceneName(cur.dest)));
    if (cur.status === 10) {
      const c = escort.deliver(ws, run.item);
      if (!c) { end(ws, TEXT.vtFail); return; }
      run.done++; run.tally.exp += c.exp; run.tally.copper += c.copper;
      end(ws, TEXT.vtDone);
      return;
    }
    if ((r.scene !== cur.dest || Math.max(Math.abs(r.x - npc.x), Math.abs(r.y - npc.y)) > 2) && t >= run.next) {
      run.next = t + VT_GAP_MS; warp(ws, cur.dest, npc.x, npc.y);
    }
  }
  function nhatTrinhStart(ws, b) {
    const r = ws.role;
    if (b.length !== 4 || !ws.ready || ws.place) return;
    const flags = b.readInt32BE(0) & 0x1f;
    if (!flags) return;
    if (ws.troChien) end(ws, TEXT.stopped);
    if (usedToday(r) >= FREE_SECONDS) { status(ws, { running: 0, mode: 0, state: 0, target: 0, text: TEXT.limit }); return; }
    const t = now(), j = { steps: Object.values(NT_STEP).filter(s => flags & s), done: 0,
      tally: { at: t, exp: 0, copper: 0, kills: 0, elite: 0, boss: 0, items: [] } };
    nextStep(ws, j);
  }
  // The next Nhật Trình step: becomes ws.troChien (with .journey), or ends the session when none is left.
  function nextStep(ws, j) {
    const r = ws.role, t = now();
    while (j.steps.length) {
      const step = j.steps.shift();
      if (step === NT_STEP.ThuLoc) { thuLoc(ws); j.done++; continue; }
      if (step === NT_STEP.PhoBan) {
        const queue = [...PHO_BAN_IDS.values()].filter(q => (r.level || 1) >= q.level && PANELS.openToday(q.days, t));
        if (!dungeon || !queue.length) continue;
        ws.troChien = { mode: MODE.PhoBan, queue, i: 0, done: 0, state: STATE.Ready, at: t, journey: j, tally: j.tally };
        status(ws, current(ws));
        return;
      }
      if (step === NT_STEP.Train) {
        let spots = spotsOf(r, state(r).picks || []);
        if (!spots.length) {
          const lv = r.level || 1, s = catalog.spots.filter(c => mapName.has(c.sceneID))
            .sort((a, z) => Math.abs(a.level - lv) - Math.abs(z.level - lv) || a.level - z.level)[0];
          spots = s ? spotsOf(r, [{ scene: s.sceneID, monster: s.monsterID, x: 0, y: 0 }]) : [];
        }
        if (!spots.length) continue;
        ws.troChien = { spots, state: STATE.Ready, at: t, journey: j, tally: j.tally };
        status(ws, current(ws));
        return;
      }
      if (step === NT_STEP.NhiemVu) {
        const queue = nvQueue(ws, 3);
        if (!queue.length) continue;
        ws.troChien = nvRun(queue, t, j);
        status(ws, current(ws));
        return;
      }
      if (step === NT_STEP.VanTieu) {
        const pick = escort && vtPick(ws);
        if (!pick) { notice(ws, TEXT.ntSkip('Vận tiêu')); continue; }
        ws.troChien = vtRun(pick, t, j);
        status(ws, current(ws));
        return;
      }
    }
    ws.troChien = { mode: MODE.NhatTrinh, state: STATE.Ready, at: t, journey: j, tally: j.tally, text: TEXT.ready };
    end(ws, TEXT.ntDone);
  }
  function tickPhoBan(ws, run, t) {
    const r = ws.role;
    if (run.state === STATE.Ready) {
      if (t - run.at < 1000) return;
      while (run.i < run.queue.length) {
        const q = run.queue[run.i], why = dungeon.enter(ws, q.map);
        if (!why) {
          run.state = STATE.Going; run.at = t; run.cleared = false; run.started = true;
          run.tally ||= { at: t, exp: 0, copper: 0, kills: 0, elite: 0, boss: 0, items: [] };
          status(ws, current(ws));
          return;
        }
        notice(ws, `Trợ Chiến bỏ qua ${q.name}: ${why}`);
        run.i++;
      }
      end(ws, run.done ? TEXT.phoBanDone : TEXT.phoBanNone);
      return;
    }
    const p = dungeon.progress(ws);
    if (run.state === STATE.Going) {
      if (!p || p.wait) return;
      auto.handle(ws, 1121, Buffer.from([1]));
      if (!ws.auto) { end(ws, TEXT.autoOff); return; }
      run.state = STATE.Training; run.at = t;
      status(ws, current(ws));
      return;
    }
    if (!ws.auto && p && !p.wait) { end(ws, TEXT.autoOff); return; }
    const s = state(r);
    usedToday(r, t); s.used += (t - run.at) / 1000; run.at = t;
    if (s.used >= FREE_SECONDS) { s.used = FREE_SECONDS; save(); end(ws, TEXT.limit); return; }
    if (!p) { // the copy closed (or the role left it): on to the next one
      if (run.cleared) run.done++;
      run.i++; run.state = STATE.Ready; run.at = t - 1000;
      return;
    }
    if (p.wait) return;
    if (p.done) run.cleared = true;
    else if (p.cleared && !p.last) { run.state = STATE.Going; p.advance(); }
  }
  function truyKichStart(ws, b) {
    const r = ws.role;
    if (b.length < 2 || b.length !== 2 + 4 * b[1] || b[0] > 3 || b[1] > 5 || !ws.ready || ws.place) return;
    const windows = [];
    for (let i = 0; i < b[1]; i++) windows.push([b.readInt16BE(2 + 4 * i), b.readInt16BE(4 + 4 * i)]);
    if (ws.troChien) end(ws, TEXT.stopped);
    if (!(r.pkPursue || []).length) { status(ws, { running: 0, mode: 0, state: 0, target: 0, text: TEXT.tkEmpty }); return; }
    if (usedToday(r) >= FREE_SECONDS) { status(ws, { running: 0, mode: 0, state: 0, target: 0, text: TEXT.limit }); return; }
    ws.troChien = { mode: MODE.TruyKich, priority: b[0], windows, state: STATE.Ready, at: now(), warped: 0, done: 0,
      avenged: r.pkAvenged || 0, text: TEXT.ready, tally: { at: now(), exp: 0, copper: 0, kills: 0, elite: 0, boss: 0, items: [] } };
    status(ws, current(ws));
  }
  const inWindow = (windows, t) => {
    if (!windows.length) return true;
    const d = new Date(t), m = d.getHours() * 60 + d.getMinutes();
    return windows.some(([a, z]) => a <= z ? m >= a && m < z : m >= a || m < z);
  };
  function tkTarget(ws, run) {
    const r = ws.role, dist = p => p.role.scene === r.scene ? Math.hypot(p.role.x - r.x, p.role.y - r.y) : Infinity;
    const on = r.pkPursue.map(id => peer(id)).filter(p => p?.role && !p.place);
    const key = [null, dist, p => (p.role.combat?.hp ?? 1) / Math.max(1, p.role.combat?.maxHp ?? 1), p => p.role.level || 0][run.priority];
    return key ? on.map((p, i) => [key(p), i, p]).sort((x, y) => x[0] - y[0] || x[1] - y[1])[0]?.[2] : on[0];
  }
  function tickTruyKich(ws, run, t) {
    const r = ws.role, say = (st, text) => { if (run.state !== st || run.text !== text) { run.state = st; run.text = text; status(ws, current(ws)); } };
    run.done = Math.max(0, (r.pkAvenged || 0) - run.avenged);
    if (!(r.pkPursue || []).length) { end(ws, TEXT.tkDone); return; }
    if (!inWindow(run.windows, t)) { run.at = t; say(STATE.Ready, TEXT.tkWindow); return; }
    const p = tkTarget(ws, run);
    if (!p) { run.at = t; say(STATE.Ready, TEXT.tkOffline(r.pkPursue.length)); return; }
    const s = state(r);
    usedToday(r, t); s.used += (t - run.at) / 1000; run.at = t;
    if (s.used >= FREE_SECONDS) { s.used = FREE_SECONDS; save(); end(ws, TEXT.limit); return; }
    say(STATE.Going, TEXT.tkChase(p.role.name, sceneName(p.role.scene)));
    const far = p.role.scene !== r.scene || Math.hypot(p.role.x - r.x, p.role.y - r.y) > TK_RANGE;
    if (far && ws.ready && t - run.warped >= TK_WARP_MS) { run.warped = t; warp(ws, p.role.scene, p.role.x, p.role.y); }
  }
  function mark(ws, b) {
    const r = ws.role, marks = state(r).marks;
    if (b.length === 1 && b[0] === 1) {
      if (!ws.ready || ws.place || marks.length >= maxMarks(r) || marks.some(m => m.scene === r.scene && m.x === r.x && m.y === r.y)) return;
      marks.push({ scene: r.scene, x: r.x, y: r.y });
    } else if (b.length === 9 && b[0] === 2) {
      const scene = b.readInt32BE(1), x = b.readInt16BE(5), y = b.readInt16BE(7);
      const i = marks.findIndex(m => m.scene === scene && m.x === x && m.y === y);
      if (i < 0) return;
      marks.splice(i, 1);
    } else return;
    save();
    train(ws, listHash(r.level || 1));
  }
  // A monster the role killed while training counts for the Hộ Pháp kill task.
  // gain: { exp, copper, elite, boss } of the kill, for the Chiến Báo tally.
  function killed(ws, gain = {}) {
    const run = ws.troChien;
    if (run?.state !== STATE.Training) return;
    hoPhap?.killed(ws.role);
    const k = run.tally;
    if (!k) return;
    k.kills++; k.exp += Number(gain.exp) || 0; k.copper += Number(gain.copper) || 0;
    if (gain.boss) k.boss++; else if (gain.elite) k.elite++;
  }
  // A ground item the role picked up (drops.cjs): loot for the report, the Bảo Vật panel when rare.
  const MAX_LOOT = 20;
  function picked(ws, it) {
    if (!ws.role || !it || it.itemId === -1) return;
    const k = ws.troChien?.state === STATE.Training && ws.troChien.tally;
    if (k) {
      const row = k.items.find(x => x.id === it.itemId);
      if (row) row.count += it.count;
      else if (k.items.length < MAX_LOOT) k.items.push({ id: it.itemId, name: it.name || '', quality: it.quality || 0, count: it.count });
    }
    const flags = baoVat(ws.role);
    if (it.rare && (flags === null || flags & 1))
      send(ws, 50646, w => w.i32(it.itemId).str(it.name || '').u8(it.quality || 0).i32(it.count).str(it.source || '').str(sceneName(it.scene)));
  }
  const THU_LOC = [[1, 'Báo danh'], [2, 'Điểm danh tháng'], [4, 'Quà đăng nhập tuần'], [8, 'Hộp quà online'], [16, 'Quà chưa nhận'], [32, 'Rương năng động']];
  const THU_LOC_FLAGS = 0x13f; // recorded section 0x07: all six sources, tự nhận
  const defs = new Map(itemDefs.map(d => [d.id, d]));
  function thuLoc(ws) {
    const r = ws.role, hex = state(r).saved[0x07];
    const flags = typeof hex === 'string' && hex.length === 8 ? Buffer.from(hex, 'hex').readInt32BE(0) : THU_LOC_FLAGS;
    const { got, left } = welfare ? welfare.thuLoc(ws, flags & 7) : { got: [], left: {} };
    if (got.length) { hoPhap?.thuLoc(r); save(); }
    send(ws, 50648, w => {
      w.u8(1).i32(flags).u8(Math.min(got.length, 255));
      for (const [bit, rw] of got.slice(0, 255)) {
        const d = rw && defs.get(rw.id);
        w.str(THU_LOC.find(s => s[0] === bit)[1]).i32(rw?.id || 0).str(d?.name || '').u8(d?.quality || 0).i32(rw?.count || 0);
      }
      w.u8(THU_LOC.length);
      for (const [bit, name] of THU_LOC) {
        const open = bit <= 4 && welfare, on = (flags & bit) !== 0;
        const waiting = open && left[bit];
        w.i32(bit).str(name).u8(waiting ? 0 : 3)
          .str(!open ? 'Chưa mở' : !on ? 'Không chọn' : waiting ? 'Túi đầy, chưa nhận được' : got.some(g => g[0] === bit) ? 'Vừa nhận' : 'Đã nhận hết');
      }
    });
  }
  function alert(ws, type, other, count = 0) {
    if (!ws?.role || !other) return;
    send(ws, 50692, w => w.u8(type).i32(other.id).str(other.name || '').str(sceneName(ws.role.scene)).i32(count));
  }
  function handle(ws, id, b) {
    if (!ws.role) return false;
    switch (id) {
      case 50627: setting(ws); return true;
      case 50663: goi(ws); return true;
      case 50643: report(ws); return true;
      case 50613: phoBanStart(ws, b); return true;
      case 50635: truyKichStart(ws, b); return true;
      case 50651: nhatTrinhStart(ws, b); return true;
      case 50687: nhiemVuStart(ws, b); return true;
      case 50623: vanTieuStart(ws, b); return true;
      case 50657: satTranStart(ws, b); return true;
      case 50647: thuLoc(ws); return true;
      case 50617: train(ws, b.length === 4 ? b.readInt32BE(0) : 0); return true;
      case 50619: start(ws, b); return true;
      case 50615: end(ws, TEXT.stopped); return true;
      case 50629: mark(ws, b); return true;
      case 50625: // Save: the client's sections are 0x00-0x0d (enum d plus 0x0d Bảo Vật); the largest is 0x00 (i32, u8 n x i32 buffs)
        if (b.length >= 2 && b[0] <= SAVE_MAX_SECTION && b.length - 1 <= SAVE_MAX_BYTES) { state(ws.role).saved[b[0]] = b.subarray(1).toString('hex'); save(); }
        return true;
    }
    return false;
  }
  function tick(ws) {
    const run = ws.troChien, r = ws.role;
    if (!run || !r) return;
    const t = now();
    if (run.mode === MODE.PhoBan) { tickPhoBan(ws, run, t); return; }
    if (run.mode === MODE.NhatTrinh) return;
    if (run.mode === MODE.SatTran) { tickSatTran(ws, run, t); return; }
    if (run.mode === MODE.NhiemVu) { if (ws.place) end(ws, TEXT.stopped); else tickNhiemVu(ws, run, t); return; }
    if (run.mode === MODE.VanTieu) { if (ws.place) end(ws, TEXT.stopped); else tickVanTieu(ws, run, t); return; }
    if (run.mode === MODE.TruyKich) { if (ws.place) end(ws, TEXT.stopped); else tickTruyKich(ws, run, t); return; }
    const spot = run.spots[0];
    if (run.state === STATE.Ready && t - run.at >= 1000) {
      const tile = spot.tile || spotTile(spot);
      if (!tile) { end(ws, TEXT.noSpot); return; }
      run.state = STATE.Going; run.at = t;
      status(ws, current(ws));
      if (r.scene !== spot.scene || r.x !== tile.x || r.y !== tile.y) warp(ws, spot.scene, tile.x, tile.y);
      return;
    }
    if (run.state === STATE.Going) {
      if (!ws.ready || r.scene !== spot.scene) return;
      auto.handle(ws, 1121, Buffer.from([1]));
      if (!ws.auto) { end(ws, TEXT.autoOff); return; }
      run.state = STATE.Training; run.at = t;
      run.tally ||= { at: t, exp: 0, copper: 0, kills: 0, elite: 0, boss: 0, items: [] };
      status(ws, current(ws));
      return;
    }
    if (run.state === STATE.Training) {
      if (!ws.auto) { ws.troChien = null; status(ws, { running: 0, mode: 0, state: 0, target: 0, text: TEXT.autoOff }); finish(ws, run, TEXT.autoOff); return; }
      const s = state(r);
      usedToday(r, t);
      s.used += (t - run.at) / 1000; hoPhap?.trained(r, t - run.at); run.at = t;
      if (s.used >= FREE_SECONDS) { s.used = FREE_SECONDS; save(); end(ws, TEXT.limit); }
    }
  }
  return { handle, tick, killed, picked, alert, current, hurt, pvpTarget, stop: ws => end(ws, TEXT.stopped), listHash, state };
};
module.exports.parseStart = parseStart;
module.exports.writeStatus = writeStatus;
module.exports.listHash = listHash;
module.exports.SIZES = { 50615: 0, 50617: 4, 50623: 12, 50627: 0, 50643: 0, 50647: 0, 50663: 0 };
module.exports.FREE_SECONDS = FREE_SECONDS;
