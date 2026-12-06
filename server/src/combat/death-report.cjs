// "Tử trận" death report, build c4e0fb041d42 only (reader `k` in chunk-XH76WUGV, window `yQ` "tutr-win" in main.js,
// handler 0x347). The mirrored build 7c1bebf98598 has none of it.
//   S 839 Report u8 flags (1 show names, 2 show the hint line, 4 close on revive by default), u8 canh, u8 window s,
//     str place, u32 unix time, i32 max HP,
//     u8 n people x (u8 kind 1 player / else monster, u32 id, str name, u8 party, u16 level, u8 flags 1 masked 2 self),
//     u8 killer index (0xff unknown), u8 kill how,
//     u8 n hits x (u32 ms before death, u8 who, u8 how 0 normal 1 effect 2 reflect 3 secondary 4 pet, i32 skill,
//                  str skill name, i32 icon, i32 damage, u8 flags 1 crit 2 armour break, i32 HP after),
//     u8 n sources x (u8 who, u32 damage), u8 rest n, u32 rest damage, u8 source count, u32 total, u32 overkill,
//     u8 n effects x (i32 id, i32 icon, str name, u8 who, str skill name, u32 ms left, u8 flags 1 control),
//     [u8 hits + effects, then u16 skill level per hit and per effect]
// The client draws the killer line, the last hits with HP left, the damage per source and the effects on the role,
// plus a hint line it writes itself from those. Never recorded on the original. LOCAL: the hits are what this server
// lands on a player (monster hits, PK hits, poison ticks; others count as unknown), kept for the last WINDOW_S
// seconds; the report goes out when the player dies, names shown, and the log is cleared.
const { isLive } = require('../build.cjs');

const S_REPORT = 839;
const WINDOW_S = 10, MAX_HITS = 20, MAX_PEOPLE = 16, UNKNOWN = 0xff;
const FLAG_NAMES = 1, FLAG_HINT = 2, FLAG_AUTO_CLOSE = 4;
const PLAYER = 1, MONSTER = 2;
const HOW = { NORMAL: 0, EFFECT: 1 };
const CONTROL = new Set([1, 4, 5]); // effect statuses that stop the role (stun, freeze, blind)

module.exports = function createDeathReport({ send, build, now = Date.now, place = () => '', maxHp = () => 1,
  skill = () => null, effects = () => [], tipOf = () => null }) {
  const live = isLive(build);
  const logs = new WeakMap();
  const log = ws => { let l = logs.get(ws); if (!l) logs.set(ws, l = []); return l; };
  const trim = (l, t) => { while (l.length && (t - l[0].at > WINDOW_S * 1000 || l.length > MAX_HITS)) l.shift(); };

  // by: { kind, id, name, party, level, known } (known = the attacker's skill levels, players only)
  function took(ws, by, { skill: id = 0, dmg = 0, hp = 0, how = HOW.NORMAL, crit = false } = {}) {
    if (!live || !ws?.role || dmg <= 0) return;
    const t = now(), l = log(ws);
    l.push({ at: t, by, skill: id | 0, dmg: dmg | 0, hp: Math.max(0, hp | 0), how, crit });
    trim(l, t);
  }

  function report(ws, killer) {
    if (!live || !ws?.role) return;
    const t = now(), r = ws.role, l = log(ws);
    trim(l, t);
    const people = [], index = new Map();
    const who = by => {
      if (!by) return UNKNOWN;
      const key = (by.kind === PLAYER ? 'p' : 'm') + by.id;
      if (index.has(key)) return index.get(key);
      if (people.length >= MAX_PEOPLE) return UNKNOWN;
      index.set(key, people.length);
      people.push(by);
      return people.length - 1;
    };
    const hits = l.map(h => {
      const def = h.skill ? skill(h.skill) : null;
      return { ...h, who: who(h.by), name: def?.name || '', icon: def?.icon || 0, cap: h.by?.known?.[h.skill]?.level | 0 };
    });
    const sums = new Map();
    for (const h of hits) sums.set(h.who, (sums.get(h.who) || 0) + h.dmg);
    const last = hits.at(-1);
    let fin = UNKNOWN;
    if (killer?.id) for (const [key, i] of index) if (key.slice(1) === String(killer.id)) { fin = i; break; }
    if (fin === UNKNOWN && last && last.how !== HOW.EFFECT) fin = last.who;
    const before = hits.length > 1 ? hits.at(-2).hp : maxHp(r);
    const over = last ? Math.max(0, last.dmg - before) : 0;
    const total = hits.reduce((a, h) => a + h.dmg, 0);
    const buffs = effects(r).filter(e => e.until > t && tipOf(e.id)).map(e => {
      const src = e.sourceId ? people.findIndex(p => p.kind === PLAYER && p.id === e.sourceId) : -1;
      return { id: e.id, icon: e.icon | 0, name: e.name || '', who: src < 0 ? UNKNOWN : src, skill: e.name || '',
        left: Math.max(0, Math.round(e.until - t)), ctrl: CONTROL.has(e.status) };
    });
    l.length = 0;
    send(ws, S_REPORT, w => {
      w.u8(FLAG_NAMES | FLAG_HINT | FLAG_AUTO_CLOSE).u8(0).u8(WINDOW_S).str(place(r)).u32(Math.floor(t / 1000)).i32(Math.max(1, maxHp(r)));
      w.u8(people.length);
      for (const p of people) w.u8(p.kind === PLAYER ? PLAYER : MONSTER).u32(p.id >>> 0).str(p.name || '').u8(p.party | 0).u16(p.level | 0).u8(0);
      w.u8(fin).u8(0);
      w.u8(hits.length);
      for (const h of hits) w.u32(Math.max(0, t - h.at)).u8(h.who).u8(h.how).i32(h.skill).str(h.name).i32(h.icon).i32(h.dmg).u8(h.crit ? 1 : 0).i32(h.hp);
      w.u8(sums.size);
      for (const [i, d] of sums) w.u8(i).u32(d);
      w.u8(0).u32(0).u8(sums.size).u32(total).u32(over);
      w.u8(buffs.length);
      for (const e of buffs) w.i32(e.id).i32(e.icon).str(e.name).u8(e.who).str(e.skill).u32(e.left).u8(e.ctrl ? 1 : 0);
      w.u8(hits.length + buffs.length);
      for (const h of hits) w.u16(h.cap);
      for (let i = 0; i < buffs.length; i++) w.u16(0);
    });
  }
  return { took, report, clear: ws => logs.delete(ws) };
};
Object.assign(module.exports, { PLAYER, MONSTER, HOW, WINDOW_S, MAX_HITS });
