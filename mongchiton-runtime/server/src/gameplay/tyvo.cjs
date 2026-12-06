// "Tỷ Võ Liên Mạng" (cross-server tournament), build c4e0fb041d42 (enums and readers in chunk-FCLJ5COX, plugin "tyvo"
// in main.js, mobile pages in m-tyvo). The mirrored build 7c1bebf98598 only has C2960-2963 / S2980-2981.
//   C 2960 Signup [u8 1]   C 2961 Rules   C 2962 Enter   C 2963 Leave   C 2964 List   C 2965 Bracket
//   C 2966 Entries u16 page, u8 per, str name   C 2967 Prizes   C 2968 Cheer i32 id, u16 server
//   S 2980 Rules str text
//   S 2981 Hud u8 (1 in the arena, 2 shows the "Tỷ Võ Liên Mạng" head button, else out of the arena)
//   S 2982 List u8 onList, u8 n x (i32 id, u16 server, str group, str name, str map, str time, u16 level, f64 power),
//               [u8 signed, u8 n x (u16 server, str name)]
//   S 2983 Bracket u8 round, 5 x str time, u8 n x (i32 id, u16 server, str name), 5 x (u8 n x u8 slot+1), [server names]
//   S 2984 Entries i32 ky, u32 total, u32 hits, u16 page, u16 pages, u8 signed, u8 n x (u32 no, i32 id, u16 server,
//               str name, u8 party, u16 level, f64 power, str room, u8 mine), [server names]
//   S 2987 Prizes u8 n x (u8 stage, str name, u8 n x (i32 id, i32 count, u8 bind))
//   S 2985 JoinGift, S2986 Round, S2988-2991 score / result / cheer, S2992 Remind, S2993 Next, S2994 CheerFx belong to
//   a running tournament and are never sent here.
// The tournament pairs players of many servers, so this single server cannot hold one. Never recorded on the
// original. LOCAL: S2981 is never sent, so the head button stays hidden; if the window is reached anyway (an NPC
// function 42 / 43), every view answers empty, Rules explains it, and Signup / Enter / Cheer get a notice.
const { isLive } = require('../build.cjs');

const C = { SIGNUP: 2960, RULES: 2961, ENTER: 2962, LEAVE: 2963, LIST: 2964, BRACKET: 2965, ENTRIES: 2966, PRIZES: 2967, CHEER: 2968 };
const S = { RULES: 2980, HUD: 2981, LIST: 2982, BRACKET: 2983, ENTRIES: 2984, PRIZES: 2987, NOTICE: 112 };
const CLOSED = 'Tỷ Võ Liên Mạng chưa mở trên máy chủ này.';
const RULES = 'Tỷ Võ Liên Mạng là giải đấu ghép người chơi của nhiều máy chủ. Máy chủ này chạy riêng một mình nên giải chưa mở: '
  + 'không có đăng ký, nhánh đấu hay phần thưởng.';
const ROUNDS = 5;

module.exports = function createTyvo({ send, build }) {
  const live = isLive(build);
  const notice = ws => send(ws, S.NOTICE, w => w.u8(1).str(CLOSED));
  function handle(ws, id, b) {
    if (!live || id < C.SIGNUP || id > C.CHEER) return false;
    if (!ws.role) return true;
    switch (id) {
      case C.RULES: send(ws, S.RULES, w => w.str(RULES)); break;
      case C.LIST: send(ws, S.LIST, w => w.u8(0).u8(0).u8(0).u8(0)); break;
      case C.BRACKET: send(ws, S.BRACKET, w => {
        w.u8(0);
        for (let i = 0; i < ROUNDS; i++) w.str('');
        w.u8(0);
        for (let i = 0; i < ROUNDS; i++) w.u8(0);
        w.u8(0);
      }); break;
      case C.ENTRIES: {
        if (b.length < 5) throw Error('tyvo entries length');
        const page = b.readUInt16BE(0);
        send(ws, S.ENTRIES, w => w.i32(0).u32(0).u32(0).u16(page).u16(0).u8(0).u8(0).u8(0));
        break;
      }
      case C.PRIZES: send(ws, S.PRIZES, w => w.u8(0)); break;
      case C.LEAVE: send(ws, S.HUD, w => w.u8(0)); break;
      default: notice(ws); // Signup, Enter, Cheer
    }
    return true;
  }
  return { handle, CLOSED };
};
