import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFixtureServer, fixtureTile } from './serve-map-preview.mjs';
test('valid deterministic synthetic PNG',()=>{
  const a=fixtureTile(16,1,2);
  assert.deepEqual(a,fixtureTile(16,1,2));
  assert.equal(a.readUInt32BE(16),256);
  assert.equal(a.readUInt32BE(20),256);
  assert.notDeepEqual(a,fixtureTile(16,1,3));
});
test('read-only loopback routes and deliberate missing detail',async()=>{
  const server=createFixtureServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    assert.equal(server.address().address,'127.0.0.1');
    const base='http://127.0.0.1:'+server.address().port;
    const valid=await fetch(base+'/api/booking-map/tiles/16/1/2.png');
    assert.equal(valid.status,200);
    assert.equal(valid.headers.get('content-type'),'image/png');
    assert.deepEqual(Buffer.from(await valid.arrayBuffer()),fixtureTile(16,1,2));
    for(const path of ['/api/booking-map/tiles/17/1/2.png','/api/booking-map/tiles/16/65536/2.png','/api/orders','/api/booking-map/tiles/16/1/2.png?extra=1']){
      assert.equal((await fetch(base+path)).status,404);
    }
    assert.equal((await fetch(base+'/api/booking-map/tiles/16/1/2.png',{method:'POST'})).status,405);
  }finally{await new Promise(resolve=>server.close(resolve));}
});


// Real imagery must be served from the explicit local pilot directory only.
test('real tile mode serves files, not synthetic fallback', async()=>{
  const {mkdtemp, mkdir, writeFile, rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const root=await mkdtemp(join(tmpdir(),'paksho-map-pilot-test-'));
  const server=createFixtureServer({tileRoot:root});
  try {
    await mkdir(join(root,'17','1'),{recursive:true});
    const sample=fixtureTile(17,1,2);
    await writeFile(join(root,'17','1','2.png'),sample);
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const base='http://127.0.0.1:'+server.address().port;
    assert.equal(await (await fetch(base+'/health')).text(),'tehran-local-map-pilot');
    const result=await fetch(base+'/api/booking-map/real-tiles/17/1/2.png');
    assert.equal(result.status,200);
    assert.deepEqual(Buffer.from(await result.arrayBuffer()),sample);
    for(const path of ['/api/booking-map/real-tiles/17/1/3.png','/api/booking-map/real-tiles/18/1/2.png','/api/booking-map/tiles/17/1/2.png','/api/booking-map/real-tiles/17/1/2.png?extra=1','/api/orders']){
      assert.equal((await fetch(base+path)).status,404);
    }
    assert.equal((await fetch(base+'/api/booking-map/real-tiles/17/1/2.png',{method:'POST'})).status,405);
  } finally {
    if(server.listening) await new Promise(resolve=>server.close(resolve));
    await rm(root,{recursive:true,force:true});
  }
});
