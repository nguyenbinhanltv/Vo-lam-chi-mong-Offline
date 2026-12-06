const defs=new Map(require('../../data/mount-skills.json').map(d=>[d.id,d]));
// S2091 MountFightGo (main.js S.MountFightGo 0x82b): u32 owner, u32 target, i16 x, i16 y, u16 speed.
// The client walks the owner's fighting mount to (x, y) and marks it engaged on the target; target 0 sends it
// back to following (its x, y and speed are then ignored). Recorded (resolved-data/mount-fight/capture.jsonl,
// a nearby player training on the original): a Go to the monster the owner just hit, with that monster's
// tile and speed 170, in the same tick as the owner's cast (every 0.7-4.4 s, a new monster nearly every
// time), and Go 0 with the owner's tile and speed 0 when the fight stops. The mount does not hit on its own.
// LOCAL: a Go is sent when the owner's target changes or 2 s after the last one; Go 0 when the target is
// dead or gone and 3 s have passed without a new one.
const GO_SPEED=170,GO_REPEAT_MS=2000,RELEASE_MS=3000;
module.exports=function({send,world,targets,canAct,heal,hurt,stats,now=Date.now}){
 function goPacket(ws,target,x,y,speed){if(!ws.entity)return;for(const peer of world.observers(ws.entity))send(peer,2091,w=>w.u32(ws.role.id).u32(target).i16(x).i16(y).u16(speed));}
 return {go(ws,m,t){if(!m||!t)return;const g=ws.mountGo;if(g&&g.target===t.id&&now()-g.at<GO_REPEAT_MS)return;ws.mountGo={target:t.id,at:now()};goPacket(ws,t.id,t.x,t.y,GO_SPEED);},
  release(ws,force=false){const g=ws.mountGo;if(!g)return;if(!force){const t=[...targets(ws)].find(t=>t.id===g.target);if(t&&t.hp>0||now()-g.at<RELEASE_MS)return;}ws.mountGo=null;goPacket(ws,0,ws.role.x,ws.role.y,0);},
  cast(ws,m,id){const d=defs.get(id),r=ws.role;if(!d||d.useway!==1||!m.skills.includes(id)||!canAct(ws)||now()<(m.cooldowns[id]||0)||now()<(m.castUntil||0))return;
  const all=[...targets(ws)].filter(t=>t.hp>0&&t.entity.scene===r.scene),distance=t=>Math.max(Math.abs(t.x-r.x),Math.abs(t.y-r.y));
  const target=all.find(t=>t.id===ws.mountTarget)||all.sort((a,b)=>distance(a)-distance(b))[0];
  if(d.shortType!==1&&(!target||distance(target)>(id===55002?4:12)))return;
  const cd=d.cd||10000;m.cooldowns[id]=now()+cd;m.castUntil=now()+1000;
  send(ws,2093,w=>w.i32(id).u32(cd).u32(cd));
  const victimId=d.shortType===1?r.id:target.id;
  for(const peer of world.observers(ws.entity)){send(peer,2092,w=>w.u32(r.id).i32(id).u32(victimId).u16(200).i16(r.x).i16(r.y));send(peer,2094,w=>w.u32(r.id).i32(id));}
  if(d.shortType===1){heal(ws,id,Math.max(1,m.grade*10));return;}
  const victims=id===55004?all.filter(t=>distance(t)<=6):[target];
  for(const t of victims)hurt(ws,t,id,Math.max(1,Math.floor(stats(ws.role).atk*.5+m.grade*10)));
 }};
};
