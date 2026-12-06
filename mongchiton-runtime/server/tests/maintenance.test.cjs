// Maintenance mode (docs/FEATURE-BACKLOG.md B2): other addresses are refused with a 503 that says
// "bảo trì" (the portal's outage check, chunk-NP2TEURA `J`) and allowed ones get S1912 MaintIP 1.
const {test}=require('node:test');const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');const {once}=require('node:events');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');const {WebSocket}=require('ws');
const {createMaintenance}=require('../src/maintenance.cjs');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
function frame(id,body){const b=Buffer.alloc(6+body.length);b.writeUInt16BE(b.length);b.writeInt32BE(id,2);body.copy(b,6);return b;}
async function until(fn){for(let i=0;i<300;i++){if(fn())return;await delay(10);}throw Error('Timed out waiting for packet');}

test('the allow-list matches exact addresses, ignoring the IPv4-mapped prefix', () => {
  assert.equal(createMaintenance({}).allowed('8.8.8.8'), true, 'off: everyone');
  const m = createMaintenance({ MAINTENANCE: '1', MAINTENANCE_IPS: ' 10.0.0.5, ::1 ' });
  assert.equal(m.on, true);
  assert.deepEqual(['10.0.0.5', '::ffff:10.0.0.5', '::1', '10.0.0.50', ''].map(m.allowed), [true, true, true, false, false]);
  assert.match(m.message, /bảo trì/);
});

async function server(port, ips, run) {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mct-maint-'));
  const child=spawn(process.execPath,['server/index.cjs'],{env:{...process.env,OPEN_LOGIN:'1',MAINTENANCE:'1',MAINTENANCE_IPS:ips,MYSQL_URL:'',REDIS_URL:'',PORT:String(port),STATE_FILE:path.join(dir,'state.json'),CDN_MISS_LOG:path.join(dir,'miss.json')},stdio:['ignore','pipe','pipe']});
  await once(child.stdout,'data');
  const api=async(route,body)=>{const r=await fetch(`http://127.0.0.1:${port}/api/${route}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});return {status:r.status,body:await r.json()};};
  try{await run(api);}finally{if(child.exitCode===null){const exit=once(child,'exit');child.kill();await exit;}await fs.rm(dir,{recursive:true,force:true});}
}

test('an address off the list cannot log in or open the game socket', {timeout:20000}, async () => {
  await server(32298, '10.9.9.9', async (api) => {
    const r = await api('login', { account: 'maint' });
    assert.equal(r.status, 503);
    assert.match(r.body.error, /bảo trì/);
    const ws = new WebSocket('ws://127.0.0.1:32298/ws');
    const [code] = await once(ws, 'close');
    assert.equal(code, 1013);
  });
});

test('an allowed address plays as usual and sees the maintenance tag (S1912 1)', {timeout:20000}, async () => {
  await server(32299, '127.0.0.1,::1', async (api) => {
    const {body:{token}}=await api('login',{account:'maint'});const {body:{role}}=await api('role/create',{token,name:'maint',party:1,head:10});
    const ws=new WebSocket('ws://127.0.0.1:32299/ws');await once(ws,'open');const messages=[];ws.on('message',b=>messages.push(b));
    try{
      const hello=Buffer.alloc(8+Buffer.byteLength(token));hello.writeUInt16BE(3);hello.writeUInt16BE(Buffer.byteLength(token),2);hello.write(token,4);hello.writeInt32BE(role.id,4+Buffer.byteLength(token));ws.send(frame(1,hello));
      await until(()=>messages.some(b=>b.readInt32BE(2)===102));const ready=Buffer.alloc(4);ready.writeInt32BE(20001);ws.send(frame(2,ready));
      await until(()=>messages.some(b=>b.readInt32BE(2)===1912));
      const p=messages.find(b=>b.readInt32BE(2)===1912);
      assert.deepEqual([...p.subarray(6)],[1]);
      const at=id=>messages.findIndex(b=>b.readInt32BE(2)===id);
      assert.ok(at(1911)<at(1912),'after the channel info');
    }finally{ws.terminate();}
  });
});
