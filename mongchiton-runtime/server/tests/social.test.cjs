const {test}=require('node:test'),assert=require('node:assert/strict');
const {Writer}=require('../src/network/codec.cjs');
const create=require('../src/gameplay/social.cjs');
const body=fn=>{const w=new Writer();fn?.(w);return w.bytes();};
test('team invitations require consent, leader controls membership, and logout clears team',()=>{
 const a={ready:true,role:{id:1,name:'A',level:1,scene:1,x:1,y:1}},b={ready:true,role:{id:2,name:'B',level:1,scene:1,x:1,y:1}};
 const packets=[],s=create({send:(p,id,fn)=>packets.push({p,id,b:body(fn)}),clients:new Set([a,b]),roles:()=>[a.role,b.role],save:()=>{},scenes:new Map(),stats:()=>({hp:100})});
 s.handle(a,421,body(w=>w.u8(1).str('B')));assert.equal(packets.find(p=>p.id===437).p,b);
 s.handle(b,422,body(w=>w.u8(1).i32(999)));s.info(b);assert.equal(packets.at(-1).b.readInt32BE(4),-1);
 s.handle(b,422,body(w=>w.u8(1).i32(1)));s.info(b);assert.equal(packets.at(-1).b.readInt32BE(4),1);
 s.handle(b,425,body(w=>w.i32(1)));s.info(a);assert.equal(packets.at(-1).b.readInt32BE(4),1);
 s.handle(a,426,body(w=>w.i32(2)));s.logout(a);s.info(a);assert.equal(packets.at(-1).b.readInt32BE(4),-1);
 assert.throws(()=>s.handle(b,430,Buffer.alloc(1)),/length/);
});
test('friend acceptance persists both sides and paginated lists use client wire format',()=>{
 const a={ready:true,role:{id:1,name:'A',level:1}},b={ready:true,role:{id:2,name:'B',level:2}},packets=[];
 let saves=0;const s=create({send:(p,id,fn)=>packets.push({p,id,b:body(fn)}),clients:new Set([a,b]),roles:()=>[a.role,b.role],save:()=>saves++,scenes:new Map(),stats:()=>({hp:100})});
 s.handle(a,392,body(w=>w.u8(0).str('B')));assert.equal(packets.at(-1).id,405);
 s.handle(b,394,body(w=>w.u32(1).u8(1)));assert.deepEqual(a.role.friends,[2]);assert.deepEqual(b.role.friends,[1]);assert.equal(saves,1);
 s.handle(a,407,body(w=>w.u8(0).u8(1).u32(123).u16(0).u8(30).str('')));const p=packets.at(-1);assert.equal(p.id,414);assert.equal(p.b.readUInt32BE(1),123);assert.equal(p.b.readUInt16BE(8),1);
 s.handle(a,393,body(w=>w.u8(0).u32(2)));assert.deepEqual(a.role.friends,[]);
});
// S411 header of the friends panel (main.js haoHuu, same in both builds): str faces, str mood, i32.
test('friends panel header: S411 at login, faces and mood set by C397 / C398 and saved', () => {
  const a = { ready: true, role: { id: 1, name: 'A', level: 1, scene: 1 } }, packets = [];
  let saves = 0;
  const s = create({ send: (p, id, fn) => packets.push({ p, id, b: body(fn) }), clients: new Set([a]), roles: () => [a.role],
    save: () => saves++, scenes: new Map(), stats: () => ({ hp: 100 }) });
  const read = b => { let o = 0; const str = () => { const n = b.readUInt16BE(o); const t = b.toString('utf8', o + 2, o + 2 + n); o += 2 + n; return t; };
    const faces = str(), mood = str(), n = b.readInt32BE(o); assert.equal(o + 4, b.length); return { faces, mood, n }; };
  const last = () => read(packets.filter(p => p.id === 411).at(-1).b);
  s.login(a);
  assert.deepEqual(last(), { faces: '1000', mood: '', n: 0 }, 'a new role gets the client default faces');
  s.handle(a, 397, body(w => w.str('3210')));
  assert.equal(a.role.faces, '3210');
  assert.equal(last().faces, '3210');
  s.handle(a, 397, body(w => w.str('4000')));
  assert.equal(a.role.faces, '3210', 'a face digit above 3 is refused');
  s.handle(a, 398, body(w => w.str('  vui vẻ\u0007 cả ngày ' + 'x'.repeat(40))));
  assert.equal([...a.role.mood].length, 30, 'mood is capped at the input maxLength');
  assert.ok(a.role.mood.startsWith('vui vẻ cả ngày'));
  assert.equal(last().mood, a.role.mood);
  assert.equal(saves, 2);
  assert.throws(() => s.handle(a, 398, Buffer.from([0, 5, 65])), /length/);
});
