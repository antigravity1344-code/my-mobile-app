import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fork} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const preload=fileURLToPath(new URL('./reference-db-proof.cjs',import.meta.url));
const sum=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
test('real child opens only the approved SQLite snapshot copy and proves its PID',async()=>{
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'paksho-db-proof-')));
  const dbPath=path.join(root,'approved.sqlite'), wrong=path.join(root,'wrong.sqlite');
  for(const p of [dbPath,wrong]){const db=new DatabaseSync(p);db.exec('CREATE TABLE fixture (id INTEGER PRIMARY KEY)');db.close();}
  const script=path.join(root,'child.cjs');
  fs.writeFileSync(script,"const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync(process.argv[2]);d.close();");
  const challenge=randomBytes(32).toString('hex'),hash=sum(dbPath);
  const run=(actual,digest)=>new Promise((resolve,reject)=>{
    const child=fork(script,[actual],{execArgv:['--require',preload],env:{...process.env,PAKSHO_VERIFIED_DB_PATH:dbPath,PAKSHO_VERIFIED_DB_SHA256:digest,PAKSHO_VERIFIED_DB_CHALLENGE:challenge},silent:true});
    let proof, stderr='';child.stderr.on('data',data=>{stderr+=data;});child.on('message',m=>{proof=m;});child.on('error',reject);child.on('exit',code=>resolve({code,proof,pid:child.pid,stderr}));
  });
  const result=await run(dbPath,hash);
  assert.equal(result.code,0,result.stderr);assert.deepEqual(result.proof,{kind:'paksho-sqlite-open-v1',challenge,pid:result.pid,sha256:hash});
  const badPath=await run(wrong,hash);assert.notEqual(badPath.code,0);assert.equal(badPath.proof,undefined);
  const badHash=await run(dbPath,'f'.repeat(64));assert.notEqual(badHash.code,0);assert.equal(badHash.proof,undefined);
  fs.writeFileSync(dbPath+'-wal','unexpected');
  const sidecar=await run(dbPath,hash);assert.notEqual(sidecar.code,0);assert.equal(sidecar.proof,undefined);
  assert.equal(sum(dbPath),hash);
});
