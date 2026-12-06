// Công Thành panel ("Sở hữu", Tương Dương siege; docs/FEATURE-BACKLOG.md E6). main.js siege plugin (enums and
// readers in chunk-7OQ5SQ62, panel in chunk-44USR2QL, build 7c1bebf98598). What the client sends:
//   C 1580 Lord (empty)        on opening "Sở hữu" (guild panel -> Sở hữu)  -> S 1600 Lord
//   C 1582 List (empty)        "Thời gian" (schedule)                         -> S 1602 List
//   C 1583 Date (empty)        "Đăng ký" dialog opens                         -> S 1603 Date
//   C 1584 Register (empty)    "Đăng ký" confirm                              -> S 1604 (empty, success notice)
//   C 1585 TaxInfo (empty)     "Thuế thành"                                   -> S 1605 TaxInfo
//   C 1586 TaxSet  i32 rate in 1/10000                                        -> S 1606 (empty, success notice)
//   C 1587 TaxTake (empty)                                                     -> S 1607 (empty, success notice)
//   C 1588 CannonInfo i32, i32   C 1589 CannonBuy i32, i32, i32   C 1590 CannonFire i32, i32, i16, i16
//   C 1591 TakeSword i32   C 1592 Enter i32 npcId   C 1593 Auto u8 (auto-register toggle)
// S 1600 Lord: i32 guildId, str leader, str guildName, u8 n x (u8 key, i32 roleId, str name), i32 (the client
//   reads no further). Keys 1-5 are the panel's rows: Thành chủ, Phó thành, Nguyên soái, Đại Thần, Hậu cần.
//   The client shows it only when guildId equals the S1615 head's guildId.
// S 1602 List: u8 n x (f64 at, f64, u8 has -> (i32, str defend), u16 n x (i32, str attack)); empty -> the client
//   says there is no siege information.
// S 1603 Date: f64 time, u8 auto, u8 canEdit.
// S 1605 TaxInfo: i32 rate (1/10000), f64 yesterday, f64 left, u8 takePercent, u8 minPercent, u8 maxPercent.
// Recorded (resolved-data/siege/evidence.json, the original, 2026-12-06, names replaced by placeholders):
//   Lord got S1615 (the head again) then S1600 with the five officers, trailing i32 1 and a tail the client
//   does not read (the reward list: "Kinh Nghiệm Đơn x5" / 15 / "Kinh Nghiệm Đơn x10"); List got one row
//   (that Sunday at 00:00 +07, the holder defending, 19 attackers, all ids 0); TaxInfo got S1616 1000 then
//   S1605 rate 1000, yesterday / left tax, 25, 1, 10. Register, TaxSet, TaxTake, Date and the cannon were not
//   sent (they need a guild leader or cost items).
// LOCAL: there is no siege war on this server. The holder is siege-head's (none by default); Lord answers with
//   it and the officers `officers(guildId)` gives (ranks 1-5); List is empty; Date gives the coming Sunday;
//   tax comes in at 0 and only the holder's lord may set the rate (1-10%, kept in memory by siege-head and
//   broadcast as S1616) or take it;
//   Register, the cannon, the sword, Enter and Auto answer with a notice.
const C_LORD = 1580, C_LIST = 1582, C_DATE = 1583, C_REGISTER = 1584, C_TAX_INFO = 1585,
  C_TAX_SET = 1586, C_TAX_TAKE = 1587, C_AUTO = 1593;
const S_LORD = 1600, S_LIST = 1602, S_DATE = 1603, S_TAX_INFO = 1605, S_TAX_SET = 1606, S_TAX_TAKE = 1607,
  S_TAX = 1616, S_NOTICE = 112;
const TAKE_PERCENT = 25, MIN_PERCENT = 1, MAX_PERCENT = 10; // recorded S1605
// The recorded S1600 tail after the trailing i32 (unread by the client), kept as it came.
const LORD_TAIL = Buffer.from('00164b696e68204e676869e1bb876d20c490c6a16e207835000000010000000f00174b696e68204e676869e1bb876d20c490c6a16e2078313000000001', 'hex');
const CLOSED = 'Công thành chưa mở trên máy chủ này.';
const ONLY_LORD = 'Chỉ có thành chủ mới có thể thay đổi thuế suất';
const TZ = 7 * 3600e3; // the game's dates are Vietnam time

// The coming Sunday at 00:00 +07 (today when it is Sunday), as epoch ms.
function nextSunday(now = Date.now()) {
  const local = new Date(now + TZ);
  const day = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  return day + ((7 - local.getUTCDay()) % 7) * 86400e3 - TZ;
}

module.exports = function createSiege({ send, siegeHead, officers = () => [], save = () => {}, now = Date.now }) {
  const tax = { yesterday: 0, left: 0 }; // the rate lives in siege-head (it is pushed at login)
  const rate = () => siegeHead.taxRate();
  const notice = (ws, text) => send(ws, S_NOTICE, w => w.u8(1).str(text));
  const holder = () => siegeHead.current();
  const isLord = r => { const h = holder(); return h.guildId !== 0 && h.lordId === r.id; };

  function lord(ws) {
    const h = holder(), rows = h.guildId ? officers(h.guildId).filter(o => o.key >= 1 && o.key <= 5) : [];
    const leader = rows.find(o => o.key === 1)?.name || '';
    siegeHead.head(ws);
    send(ws, S_LORD, w => {
      w.i32(h.guildId).str(leader).str(h.guildName).u8(rows.length);
      for (const o of rows) w.u8(o.key).i32(o.id).str(o.name);
      w.i32(1).raw(LORD_TAIL);
    });
  }
  function taxSet(ws, value) {
    if (!isLord(ws.role)) return notice(ws, ONLY_LORD);
    const percent = value / 100;
    if (!Number.isInteger(percent) || percent < MIN_PERCENT || percent > MAX_PERCENT) return;
    send(ws, S_TAX_SET, () => {});
    siegeHead.setTax(value);
  }
  function taxTake(ws) {
    if (!isLord(ws.role)) return notice(ws, 'Chỉ có thành chủ mới có thể nhận thuế');
    const n = Math.floor(tax.left * TAKE_PERCENT / 100);
    if (n <= 0) return notice(ws, 'Chưa có thuế để nhận.');
    tax.left -= n;
    ws.role.copper = (ws.role.copper || 0) + n;
    save();
    send(ws, S_TAX_TAKE, () => {});
  }
  function handle(ws, id, b) {
    if (id < C_LORD || id > C_AUTO) return false;
    if (!ws.role) return true;
    switch (id) {
      case C_LORD: lord(ws); break;
      case C_LIST: send(ws, S_LIST, w => w.u8(0)); break;
      case C_DATE: send(ws, S_DATE, w => w.f64(nextSunday(now())).u8(0).u8(0)); break;
      case C_TAX_INFO:
        send(ws, S_TAX, w => w.i32(rate()));
        send(ws, S_TAX_INFO, w => w.i32(rate()).f64(tax.yesterday).f64(tax.left).u8(TAKE_PERCENT).u8(MIN_PERCENT).u8(MAX_PERCENT));
        break;
      case C_TAX_SET: taxSet(ws, b.readInt32BE(0)); break;
      case C_TAX_TAKE: taxTake(ws); break;
      default: notice(ws, CLOSED); // Gift, Register, cannon, sword, Enter, Auto
    }
    return true;
  }
  return { handle, tax: () => ({ ...tax, rate: rate() }), nextSunday };
};
module.exports.SIZES = { [C_LORD]: 0, [C_LIST]: 0, [C_DATE]: 0, [C_REGISTER]: 0, [C_TAX_INFO]: 0, [C_TAX_SET]: 4,
  [C_TAX_TAKE]: 0, 1588: 8, 1589: 12, 1590: 12, 1591: 4, 1592: 4, [C_AUTO]: 1 };
module.exports.nextSunday = nextSunday;
module.exports.CLOSED = CLOSED;
