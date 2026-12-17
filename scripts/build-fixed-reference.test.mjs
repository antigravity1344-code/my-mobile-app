import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { generateKeyPairSync, sign, createHash } from 'node:crypto';
import { fixedBuildPlan, verifyBuildPermit, verifyBuildCheckout, verifyBuildAttestation, runAuthorizedBuild } from './build-fixed-reference.mjs';
const {privateKey,publicKey}=generateKeyPairSync('ed25519');
const key=publicKey.export({type:'spki',format:'pem'});
const now=Date.now();
const permit=role=>({kind:'paksho-fixed-build-v1',status:'approved-build',plan:fixedBuildPlan(role),nonce:'a'.repeat(64),expiresAt:now+60000});
const signed=obj=>{const bytes=Buffer.from(JSON.stringify(obj));return {bytes,signature:sign(null,bytes,privateKey)}};
test('real entry blocks build when owner signing key is not enrolled',()=>{
  const {bytes,signature}=signed(permit('customer'));
  let entered=false;
  assert.throws(()=>runAuthorizedBuild({root:'.',role:'customer',permitBytes:bytes,signature},()=>entered=true),/not enrolled/);
  assert.equal(entered,false);
});
test('unsigned, modified, expired or wrong-role permit cannot enter build',()=>{
  const p=permit('customer'),{bytes,signature}=signed(p);
  assert.deepEqual(verifyBuildPermit(bytes,signature,key,'customer',now),p);
  for(const [b,s,r,n] of [[bytes,Buffer.alloc(64),'customer',now],[Buffer.from(JSON.stringify({...p,status:'draft'})),signature,'customer',now],[bytes,signature,'worker',now],[bytes,signature,'customer',now+61000]])
    assert.throws(()=>verifyBuildPermit(b,s,key,r,n));
});
test('explicitly signed but wrong source SHA cannot invoke real build boundary',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'paksho-wrong-source-'));
  const git=(...args)=>execFileSync('git',['-C',root,...args],{stdio:['ignore','pipe','pipe'],encoding:'utf8'}).trim();
  git('init');git('remote','add','origin','https://github.com/antigravity1344-code/my-mobile-app');
  fs.writeFileSync(path.join(root,'fixture.txt'),'fixture');git('add','fixture.txt');git('-c','user.name=fixture','-c','user.email=fixture@example.invalid','commit','-m','fixture');
  const head=git('rev-parse','HEAD');git('checkout','--detach',head);
  assert.equal(verifyBuildCheckout(root,{expected:head}),fs.realpathSync(root));
  const {bytes,signature}=signed(permit('customer'));
  let entered=false;
  assert.throws(()=>runAuthorizedBuild({root,role:'customer',permitBytes:bytes,signature,key},()=>entered=true),/Wrong source commit/);
  assert.equal(entered,false);
  fs.writeFileSync(path.join(root,'fixture.txt'),'changed');
  assert.throws(()=>verifyBuildCheckout(root,{expected:head}),/Dirty source/);
});
test('owner signed attestation binds exactly both APKs; missing or changed output is blocked',()=>{
  const apps=Object.fromEntries(['customer','worker'].map(role=>[role,{apkSha256:'b'.repeat(64),signerSha256:'c'.repeat(64)}]));
  const approved={apps};
  const evidence={kind:'paksho-fixed-build-attestation-v1',code:fixedBuildPlan('customer').code,apps:Object.fromEntries(['customer','worker'].map(role=>[role,{...apps[role],plan:fixedBuildPlan(role),buildPermitSha256:'d'.repeat(64)}]))};
  const {bytes,signature}=signed(evidence);
  assert.throws(()=>verifyBuildAttestation(approved,key),/required/);
  approved.buildAttestation={payload:bytes.toString('base64'),signature:signature.toString('base64')};
  verifyBuildAttestation(approved,key);
  approved.apps.worker.apkSha256='e'.repeat(64);
  assert.throws(()=>verifyBuildAttestation(approved,key),/does not match/);
});
test('fixed source cannot use legacy acceptance CLI',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'paksho-legacy-bypass-'));
  const file=path.join(root,'reference.json');
  const bytes=Buffer.from(JSON.stringify({code:fixedBuildPlan('customer').code}));
  fs.writeFileSync(file,bytes);
  const result=spawnSync(process.execPath,[fileURLToPath(new URL('./verify-isolated-reference.mjs',import.meta.url)), 'start',file,createHash('sha256').update(bytes).digest('hex'),'serial','c','w','session'],{encoding:'utf8'});
  assert.equal(result.status,1);
  assert.match(result.stderr,/legacy path blocked/);
});
