// Account settings and the newbie guide (docs/FEATURE-BACKLOG.md C4). Handlers in main.js, build 7c1bebf98598:
//   C 590 Set        u8 key, i32 value                 (settings window `ach`, send hook)
//   S 595 List       u8 n, n x (u8 key, i32 value)     -> settings.applyServer each
//   S 596 Set        u8 key, i32 value, u8 status      (status 3 on keys 197-201 = "settings:locked")
//   C 592 GuideSave  u8 type, u8 done, u8 id, u8 count (guide record `ix`)
//   S 598 GuideList  u8 n, n x guide record            -> guide.reset() + load(list)
//   S 599 GuideState one guide record                  -> guide.sync(record)
// Recorded (resolved-data/guide-settings/capture.jsonl, the original at login, then a settings toggle and
// guide saves): S595 lists 107 keys, S598 105 guide steps (all type 0), C590 12=1 answered S596 12,1,0;
// C592 got no answer. The original sends S595 and S598 once at login, in that order.
// Sourced: the key list and values are the recorded role's (used as a new role's defaults), the guide
// step ids and their order. LOCAL: a new role starts every guide step not done with count 0; settings are
// never locked (status 0); unknown keys are stored too; S599 is not sent (the original never answered
// C592 in the recording).
const DEFAULT_SETTINGS = [
  [0, 0], [1, 0], [2, 1], [3, 0], [4, 0], [5, 0], [8, 0], [9, 0], [10, 0], [11, 0], [12, 0], [100, 0], [101, 0],
  [102, 200], [103, 2], [104, 0], [110, 0], [111, 0], [112, 14], [113, 1], [114, 0], [116, 0], [117, 0], [118, 1],
  [119, 1], [120, 100], [121, 0], [122, 1], [123, 0], [124, 1], [125, 0], [126, 0], [127, 0], [128, 0],
  ...[130, 131, 132, 133, 134, 135, 136, 137, 138, 139, 140, 141, 142, 143].map(k => [k, 0]), [144, 1],
  ...Array.from({ length: 25 }, (_, i) => [150 + i, 0]), [175, 1], [176, 85],
  ...Array.from({ length: 20 }, (_, i) => [177 + i, 0]), [197, 4], [198, 4], [199, 4], [200, 4], [201, 3],
  [202, 0], [203, 0], [204, 1], [205, 1], [206, 1], [207, 1],
];
const GUIDE_STEPS = [
  ...Array.from({ length: 26 }, (_, i) => i + 1), 101, 102, 170, 139, 227, 241, 143, 233, 141, 211, 181, 251, 208,
  148, 191, ...Array.from({ length: 16 }, (_, i) => 103 + i), 120, 121, 123, 124, 125, 122, 127, 119, 126, 137, 128,
  138, 142, 146, 149, 155, 156, 158, 159, 162, 163, 153, 160, 161, 152, 150, 151, 157, 178, 154, 144, 249, 147, 226,
  145, 254, 172, 140, 195, 171, ...Array.from({ length: 8 }, (_, i) => 129 + i),
];
const C_SET = 590, C_GUIDE = 592, S_LIST = 595, S_SET = 596, S_GUIDE_LIST = 598;

function settingsOf(r) {
  const own = (r.settings && typeof r.settings === 'object') ? r.settings : (r.settings = {});
  const out = new Map(DEFAULT_SETTINGS);
  for (const [k, v] of Object.entries(own)) out.set(Number(k), v | 0);
  return [...out];
}
function guideOf(r) {
  const own = (r.guide && typeof r.guide === 'object') ? r.guide : (r.guide = {});
  const out = GUIDE_STEPS.map(id => ({ type: 0, id, done: 0, count: 0, ...own[`0:${id}`] }));
  for (const [key, g] of Object.entries(own)) if (!GUIDE_STEPS.includes(g.id) || g.type !== 0) out.push({ ...g, key });
  return out.slice(0, 255);
}

module.exports = function createGuideSettings({ send, save }) {
  function login(ws) {
    const s = settingsOf(ws.role), g = guideOf(ws.role);
    send(ws, S_LIST, w => { w.u8(s.length); for (const [k, v] of s) w.u8(k).i32(v); });
    send(ws, S_GUIDE_LIST, w => { w.u8(g.length); for (const x of g) w.u8(x.type).u8(x.done ? 1 : 0).u8(x.id).u8(x.count); });
  }
  function handle(ws, id, b) {
    if (id === C_SET) {
      if (!ws.role) return true;
      const key = b[0], value = b.readInt32BE(1);
      settingsOf(ws.role);
      ws.role.settings[key] = value;
      save();
      send(ws, S_SET, w => w.u8(key).i32(value).u8(0));
      return true;
    }
    if (id === C_GUIDE) {
      if (!ws.role) return true;
      guideOf(ws.role);
      const [type, done, step, count] = b;
      ws.role.guide[`${type}:${step}`] = { type, id: step, done: done === 1 ? 1 : 0, count };
      save();
      return true;
    }
    return false;
  }
  return { login, handle };
};
module.exports.SIZES = { [C_SET]: 5, [C_GUIDE]: 4 };
module.exports.DEFAULT_SETTINGS = DEFAULT_SETTINGS;
module.exports.GUIDE_STEPS = GUIDE_STEPS;
