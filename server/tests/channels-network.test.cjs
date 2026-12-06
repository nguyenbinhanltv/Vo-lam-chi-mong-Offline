// Channel switch over the real server (docs/FEATURE-BACKLOG.md B1): after C1901 the role re-enters the
// same scene on its own copy, so players on the other channel leave its view and the monsters there
// are a separate set.
const {test}=require('node:test');const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');const {once}=require('node:events');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');const {WebSocket}=require('ws');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
function frame(id,body){const b=Buffer.alloc(6+body.length);b.writeUInt16BE(b.length);b.writeInt32BE(id,2);body.copy(b,6);return b;}
async function until(fn){for(let i=0;i<300;i++){if(fn())return;await delay(10);}throw Error('Timed out waiting for packet');}
const ids=m=>m.map(b=>b.readInt32BE(2));
test('switching channel hides the players of the old channel and gives the role its own monsters',{timeout:20000},async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mct-channel-')),port=32297;let child;const sockets=[];
 child=spawn(process.execPath,['server/index.cjs'],{env:{...process.env,OPEN_LOGIN:'1',TRAINING_DUMMY:'1',MYSQL_URL:'',REDIS_URL:'',PORT:String(port),STATE_FILE:path.join(dir,'state.json'),CDN_MISS_LOG:path.join(dir,'miss.json')},stdio:['ignore','pipe','pipe']});
 await once(child.stdout,'data');
 const api=async(route,body)=>(await fetch(`http://127.0.0.1:${port}/api/${route}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})).json();
 try{
  const peers=[];
  for(const account of ['cha','chb']){
   const {token}=await api('login',{account});const {role}=await api('role/create',{token,name:account,party:1,head:10});
   const ws=new WebSocket(`ws://127.0.0.1:${port}/ws`);sockets.push(ws);await once(ws,'open');const messages=[];ws.on('message',b=>messages.push(b));
   const hello=Buffer.alloc(8+Buffer.byteLength(token));hello.writeUInt16BE(3);hello.writeUInt16BE(Buffer.byteLength(token),2);hello.write(token,4);hello.writeInt32BE(role.id,4+Buffer.byteLength(token));ws.send(frame(1,hello));
   await until(()=>ids(messages).includes(102));const ready=Buffer.alloc(4);ready.writeInt32BE(20001);ws.send(frame(2,ready));
   await until(()=>ids(messages).includes(103));peers.push({ws,messages,role});
  }
  const [a,b]=peers;
  await until(()=>a.messages.some(p=>p.readInt32BE(2)===103&&p.readUInt32BE(8)===b.role.id));
  await until(()=>ids(a.messages).includes(1911));
  a.messages.length=0;b.messages.length=0;
  a.ws.send(frame(1901,Buffer.from([2])));
  await until(()=>ids(a.messages).includes(1911));
  assert.deepEqual(ids(a.messages).filter(id=>[102,1911].includes(id)),[102,1911]);
  await until(()=>b.messages.some(p=>p.readInt32BE(2)===104&&p.readUInt32BE(8)===a.role.id));
  const ready=Buffer.alloc(4);ready.writeInt32BE(20001);a.ws.send(frame(2,ready));
  await until(()=>a.messages.some(p=>p.readInt32BE(2)===103&&p.readUInt32BE(8)===500001));
  await delay(300);
  assert.equal(a.messages.some(p=>p.readInt32BE(2)===103&&p.readUInt32BE(8)===b.role.id),false,'b stayed on channel 1');
  // Hit the channel-2 dummy: b, on channel 1, sees nothing of it.
  b.messages.length=0;
  a.ws.send(frame(10061,Buffer.from([0,85,0,92,3,0x33,0x30,0])));await delay(400);
  const cast=Buffer.alloc(8);cast.writeInt32BE(51011);cast.writeUInt32BE(500001,4);a.ws.send(frame(200,cast));
  await until(()=>ids(a.messages).includes(110));await delay(100);
  assert.equal(ids(b.messages).includes(110),false);
 }finally{for(const ws of sockets)ws.terminate();if(child.exitCode===null){const exit=once(child,'exit');child.kill();await exit;}await fs.rm(dir,{recursive:true,force:true});}
});
