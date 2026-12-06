// Trợ Chiến over the real server (docs/FEATURE-BACKLOG.md C1): TrainStart for the recorded Heo Rừng spot
// warps the role there, then the server auto starts once the scene is loaded; Stop turns it off.
const {test}=require('node:test');const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');const {once}=require('node:events');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');const {WebSocket}=require('ws');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
function frame(id,body){const b=Buffer.alloc(6+body.length);b.writeUInt16BE(b.length);b.writeInt32BE(id,2);body.copy(b,6);return b;}
async function until(fn){for(let i=0;i<400;i++){if(fn())return;await delay(10);}throw Error('Timed out waiting for packet');}
const ids=m=>m.map(b=>b.readInt32BE(2));
test('TrainStart warps to the chosen spot and starts the server auto',{timeout:20000},async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mct-trochien-')),port=32300;const sockets=[];
 const child=spawn(process.execPath,['server/index.cjs'],{env:{...process.env,OPEN_LOGIN:'1',TRAINING_DUMMY:'1',MYSQL_URL:'',REDIS_URL:'',PORT:String(port),STATE_FILE:path.join(dir,'state.json'),CDN_MISS_LOG:path.join(dir,'miss.json')},stdio:['ignore','pipe','pipe']});
 await once(child.stdout,'data');
 const api=async(route,body)=>(await fetch(`http://127.0.0.1:${port}/api/${route}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})).json();
 try{
  const {token}=await api('login',{account:'tca'});const {role}=await api('role/create',{token,name:'tca',party:1,head:10});
  const ws=new WebSocket(`ws://127.0.0.1:${port}/ws`);sockets.push(ws);await once(ws,'open');const messages=[];ws.on('message',b=>messages.push(b));
  const hello=Buffer.alloc(8+Buffer.byteLength(token));hello.writeUInt16BE(3);hello.writeUInt16BE(Buffer.byteLength(token),2);hello.write(token,4);hello.writeInt32BE(role.id,4+Buffer.byteLength(token));ws.send(frame(1,hello));
  await until(()=>ids(messages).includes(102));
  const ready=scene=>{const b=Buffer.alloc(4);b.writeInt32BE(scene);ws.send(frame(2,b));};
  const first=messages.find(p=>p.readInt32BE(2)===102);ready(first.readInt32BE(6));
  await until(()=>ids(messages).includes(1911));
  ws.send(frame(50627,Buffer.alloc(0)));ws.send(frame(50663,Buffer.alloc(0)));ws.send(frame(50617,Buffer.alloc(4)));
  await until(()=>[50626,50664,50618].every(id=>ids(messages).includes(id)));
  messages.length=0;
  const start=Buffer.alloc(13);start[0]=1;start.writeInt32BE(20001,1);start.writeInt32BE(1010,5);ws.send(frame(50619,start));
  await until(()=>ids(messages).includes(102));
  const enter=messages.find(p=>p.readInt32BE(2)===102);assert.equal(enter.readInt32BE(6),20001);
  const states=()=>messages.filter(p=>p.readInt32BE(2)===50614).map(p=>p[8]);
  assert.deepEqual(states(),[1,13]);
  ready(20001);
  await until(()=>states().includes(14));
  assert.ok(messages.some(p=>p.readInt32BE(2)===1131&&p[6]===1),'S1131 1');
  messages.length=0;ws.send(frame(50615,Buffer.alloc(0)));
  await until(()=>ids(messages).includes(50614));
  assert.ok(messages.some(p=>p.readInt32BE(2)===1131&&p[6]===0),'S1131 0');
  assert.equal(messages.find(p=>p.readInt32BE(2)===50614)[6],0);
 }finally{for(const ws of sockets)ws.terminate();if(child.exitCode===null){const exit=once(child,'exit');child.kill();await exit;}await fs.rm(dir,{recursive:true,force:true});}
});
