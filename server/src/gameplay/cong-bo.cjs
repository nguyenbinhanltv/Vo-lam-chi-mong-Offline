// "Công bố tỷ lệ" (the published odds), build c4e0fb041d42 only (main.js plugin "congbo", enums Dit / Hit; parser
// and table renderer in chunk-22O5D5QP; mobile page m-cong-bo). The "Tỷ lệ" button sits in the skill window (and in
// chunk-ZJ2GL3RQ's window); it works only while feature 9142 (0x23b6) is on in S1190. The mirrored build has none.
//   C 3190 Open (empty; sent each time the window opens, which shows the last content right away)
//   S 3191 Content str JSON {the: [{ten, ghi?, nhom: [{ten, bang: [{tieu?, luoi?, cot: [str], dong: [{o: [str],
//          icon?}], ghi?}]}]}]}; `the` are the tabs, `nhom` the sub-tabs (shown when more than one), each `bang` a
//          table; a row's first cell gets the item icon (res/data/ico_jpg/icon_<icon>.jpg) with a tip built from
//          the row; `luoi` draws a grid with the first column as a header.
// Never recorded on the original. LOCAL: the content is this server's own odds, read from the tables the server
// actually rolls: the drop pools (data/drop-rules.json generic pools, data/drop-tables.json band and boss pools,
// rolled by drops.cjs) and the Chiến hồn rates (the recorded S2809 table in chien-hon.cjs). Nothing is invented.
const { isLive } = require('../build.cjs');

const C_OPEN = 3190, S_CONTENT = 3191, FEATURE = 9142;
const CATEGORY = { drug: 'Thuốc', material: 'Nguyên liệu', other: 'Vật phẩm khác', equip: 'Trang bị', task: 'Nhiệm vụ' };

const pct = p => {
  const v = p * 100;
  const s = v >= 1 ? v.toFixed(2) : v >= 0.01 ? v.toFixed(3) : v.toFixed(4);
  return s.replace(/\.?0+$/, '').replace('.', ',') + '%';
};
const range = ([lo, hi] = [1, 1]) => (lo === hi ? String(lo) : `${lo}-${hi}`);
const levels = e => (e.minLevel || e.maxLevel ? `${e.minLevel || 1}-${e.maxLevel ?? '∞'}` : 'Mọi cấp');

// One table per pool: each roll hits with the pool's chance, then picks an item by weight. The per-item odds below
// count every item of the pool; level and boss-only gates drop items for a given monster and raise the others.
function poolTable(pool, defs, boss = true) {
  const total = pool.items.reduce((n, e) => n + (e.weight || 1), 0);
  const plain = pool.items.reduce((n, e) => n + (e.bossOnly ? 0 : e.weight || 1), 0); // a normal monster skips boss-only items
  const cot = ['Vật phẩm', 'Quái thường', 'Thủ lĩnh', 'Số lượng', 'Cấp quái'];
  const rows = pool.items.map(e => {
    const share = (e.weight || 1) / total;
    const normal = e.bossOnly || !plain ? 0 : pool.chance * (e.weight || 1) / plain;
    const row = { o: [e.name || defs.get(e.id)?.name || String(e.id), normal ? pct(normal) : '-', boss && pool.bossChance ? pct(pool.bossChance * share) : '-', range(e.count), levels(e)] };
    const icon = defs.get(e.id)?.icon;
    if (icon) row.icon = icon;
    return row;
  });
  const rolls = pool.bossRolls > 1 ? `; thủ lĩnh quay ${pool.bossRolls} lần` : '';
  return { tieu: `${CATEGORY[pool.category] || pool.category}: quái thường ${pct(pool.chance)}, thủ lĩnh ${pct(pool.bossChance || 0)} mỗi lần quay${rolls}`, cot, dong: rows };
}

function buildContent({ rules = require('../../data/drop-rules.json'), tables = require('../../data/drop-tables.json'),
  defs = new Map(require('./inventory.cjs').itemDefinitions.map(d => [d.id, d])), chienHon = require('./chien-hon.cjs') } = {}) {
  const money = t => `Bạc: ${pct(t.money.chance)} mỗi lần giết, (${t.money.base} + ${t.money.perLevel} × cấp quái) × ${t.money.multiplier}, dao động 50-150%`;
  const drops = {
    ten: 'Rơi đồ',
    ghi: `Tỷ lệ của máy chủ này. Mỗi lần giết rơi tối đa ${rules.normal.maxPerKill} món (thủ lĩnh ${rules.boss.maxPerKill}). ${money(rules.normal)}; thủ lĩnh ×${rules.boss.money.multiplier}. Vật phẩm bị giới hạn cấp không rơi ở quái ngoài cấp đó, khi ấy tỷ lệ các món còn lại tăng tương ứng.`,
    nhom: [
      { ten: 'Mọi quái', bang: rules.pools.map(p => poolTable(p, defs)) },
      ...tables.bands.filter(b => b.pools?.length).map(b => ({ ten: `${b.name} (cấp ${b.minLevel}-${b.maxLevel})`, bang: b.pools.map(p => poolTable(p, defs)) })),
      { ten: 'Thủ lĩnh thêm', bang: tables.boss.bonus.map(p => poolTable(p, defs)) },
    ],
  };
  const q = chienHon.QUALITIES.map(([, name]) => name);
  const souls = {
    ten: 'Chiến Hồn',
    ghi: 'Bảng công bố của nhà phát hành (S2809). Máy chủ này chưa mở Chiêu Hồn nên chưa quay theo bảng.',
    nhom: [{ ten: 'Chiến Hồn', bang: [
      { tieu: 'Tìm Chiến Hồn ở từng NPC', luoi: true, cot: ['NPC', ...q], dong: chienHon.RATES.map(([, name, p]) => ({ o: [name, ...p.map(v => `${v}%`)] })) },
      { tieu: `Chiêu Hồn (${chienHon.CHIEU_HON_TPOINT} TPoint)`, cot: ['Phẩm chất', 'Cấp', 'Tỷ lệ'],
        dong: chienHon.CHIEU_HON.map(([qi, lv, p]) => ({ o: [chienHon.QUALITIES.find(x => x[0] === qi)?.[1] || String(qi), String(lv), pct(p / 10000)] })) },
    ] }],
  };
  return { the: [drops, souls] };
}

module.exports = function createCongBo({ send, build, content }) {
  const live = isLive(build);
  let json = null;
  function handle(ws, id) {
    if (!live || id !== C_OPEN) return false;
    if (!ws.role) return true;
    json ||= JSON.stringify(content || buildContent());
    send(ws, S_CONTENT, w => w.str(json));
    return true;
  }
  return { handle };
};
Object.assign(module.exports, { SIZES: { [C_OPEN]: 0 }, buildContent, pct, FEATURE });
