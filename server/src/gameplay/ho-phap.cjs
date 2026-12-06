// Hộ Pháp Trợ Chiến: the assist's companion level, cultivation (tu vi) and daily tasks,
// docs/FEATURE-BACKLOG.md C1b. Client (build 7c1bebf98598): panel `SK` in main.js, reader `Ne` in chunk-5CCUKVRP.
//   C50697 HoPhapOpen (empty) -> S50698 HoPhap
//   C50699 HoPhapClaim (u8 0-2 a daily task, 3 the completion reward) -> S50698 HoPhap
//   S50698: u8 enabled, u8 level, str title, i32 exp, i32 levelExp, i32 nextExp (0 at the top level),
//           i32 minuteExp, i32 minuteMax, u8 n x (u8 level, str text, u8 open),
//           u8 n x (u8 type, str title, i32 progress, i32 target, i32 exp, i32 copper, u8 claimed),
//           u8 allClaimed, i32 allExp, i32 gift item, str gift name, i32 gift count.
// Recorded (resolved-data/tro-chien/capture.jsonl): level 1 "Hộ Vệ Tập Sự", 0 / 100 exp, 0 / 240 minute exp,
// the nine unlock lines, three tasks (train 60 minutes, Thu Lộc once, 300 kills; 40 tu vi and 2000 đồng each),
// 60 tu vi for all three, no gift. The panel says "Mỗi phút Trợ Chiến chạy được 1 tu vi. Nhiệm vụ ngày đổi
// lúc 0 giờ." and shows "Cấp N / 10".
// LOCAL: the exp curve past level 1 (levelExp 50*L*(L-1), so level 1 needs 100 like the recording), titles
// between level 1 and 10, what the unlocks do (one more chosen spot and two more saved points at levels 3,
// 6 and 9; Truy kích is not implemented), and claim rules. Trợ Chiến Thu Lộc (tro-chien.cjs)
// fills the Thu Lộc task when it claims anything.
const UNLOCKS = [
  [2, '+2 đối thủ Truy kích'], [3, '+1 bãi Train quái, +2 điểm treo tự lưu'], [4, '+1 khung giờ Truy kích'],
  [5, '+2 đối thủ Truy kích'], [6, '+1 bãi Train quái, +2 điểm treo tự lưu'], [7, '+1 khung giờ Truy kích'],
  [8, '+2 đối thủ Truy kích'], [9, '+1 bãi Train quái, +2 điểm treo tự lưu'], [10, 'Danh xưng Thần Long Hộ Pháp'],
];
const TASKS = [
  { type: 2, title: 'Trợ Chiến train quái 60 phút', target: 60, exp: 40, copper: 2000 },
  { type: 6, title: 'Thu Lộc nhận quà 1 lần', target: 1, exp: 40, copper: 2000 },
  { type: 5, title: 'Trợ Chiến hạ 300 quái', target: 300, exp: 40, copper: 2000 },
];
const TASK = { Train: 0, ThuLoc: 1, Kills: 2 };
const ALL_EXP = 60, MINUTE_MAX = 240, MAX_LEVEL = 10;
const levelExp = level => 50 * level * (level - 1);
const nextExp = level => (level >= MAX_LEVEL ? 0 : levelExp(level + 1));
const title = level => (level >= MAX_LEVEL ? 'Thần Long Hộ Pháp' : 'Hộ Vệ Tập Sự');
function levelOf(exp) { let level = 1; while (level < MAX_LEVEL && exp >= levelExp(level + 1)) level++; return level; }
// Unlocks of the "+1 bãi Train quái, +2 điểm treo tự lưu" kind reached at this level.
const trainUnlocks = level => UNLOCKS.filter(([at, text]) => at <= level && text.startsWith('+1 bãi')).length;
const localDay = t => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

module.exports = function hoPhap({ send, save, changed = () => {}, now = Date.now }) {
  function state(r) {
    const s = (r.hoPhap ||= { exp: 0, day: '', minuteExp: 0, ms: 0, progress: [0, 0, 0], claimed: [0, 0, 0], allClaimed: 0 });
    const day = localDay(now());
    if (s.day !== day) Object.assign(s, { day, minuteExp: 0, ms: 0, progress: [0, 0, 0], claimed: [0, 0, 0], allClaimed: 0 });
    return s;
  }
  const level = r => levelOf(state(r).exp);
  function info(ws) {
    const s = state(ws.role), lv = levelOf(s.exp);
    send(ws, 50698, w => {
      w.u8(1).u8(lv).str(title(lv)).i32(s.exp).i32(levelExp(lv)).i32(nextExp(lv)).i32(s.minuteExp).i32(MINUTE_MAX);
      w.u8(UNLOCKS.length);
      for (const [at, text] of UNLOCKS) w.u8(at).str(text).u8(lv >= at ? 1 : 0);
      w.u8(TASKS.length);
      TASKS.forEach((t, i) => w.u8(t.type).str(t.title).i32(s.progress[i]).i32(t.target).i32(t.exp).i32(t.copper).u8(s.claimed[i]));
      w.u8(s.allClaimed).i32(ALL_EXP).i32(0).str('').i32(0);
    });
  }
  function claim(ws, i) {
    const r = ws.role, s = state(r);
    if (i < TASKS.length) {
      const t = TASKS[i];
      if (s.claimed[i] || s.progress[i] < t.target) return;
      s.claimed[i] = 1; s.exp += t.exp; r.copper = (r.copper || 0) + t.copper;
      changed(ws);
    } else if (i === TASKS.length) {
      if (s.allClaimed || !s.claimed.every(Boolean)) return;
      s.allClaimed = 1; s.exp += ALL_EXP;
    } else return;
    save();
  }
  function handle(ws, id, b) {
    if (!ws.role) return false;
    if (id === 50697) { info(ws); return true; }
    if (id === 50699) { if (b.length === 1) claim(ws, b[0]); info(ws); return true; }
    return false;
  }
  // Called by tro-chien.cjs while the role trains: 1 tu vi a minute (up to 240 a day) and the train task.
  function trained(r, ms) {
    const s = state(r);
    s.ms += ms;
    while (s.ms >= 60000) {
      s.ms -= 60000;
      s.progress[TASK.Train]++;
      if (s.minuteExp < MINUTE_MAX) { s.minuteExp++; s.exp++; }
    }
  }
  function killed(r) { state(r).progress[TASK.Kills]++; }
  // Thu Lộc claimed something today (tro-chien.cjs): the "Thu Lộc nhận quà 1 lần" task.
  function thuLoc(r) { const s = state(r); s.progress[TASK.ThuLoc] = Math.max(s.progress[TASK.ThuLoc], 1); }
  return { handle, info, trained, killed, thuLoc, level, title: r => title(level(r)), trainUnlocks: r => trainUnlocks(level(r)), state };
};
module.exports.SIZES = { 50697: 0, 50699: 1 };
module.exports.levelOf = levelOf;
module.exports.TASKS = TASKS;
module.exports.localDay = localDay;
