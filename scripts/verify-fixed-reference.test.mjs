import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fixedProductReference as code, validateEmbeddedReference, verifyReferenceInputs } from './verify-isolated-reference.mjs';
const hash = p => createHash('sha256').update(readFileSync(p)).digest('hex');
const app = role => ({packageId:'com.paksho.'+role+'.isolatedrelease', apkSha256:'a'.repeat(64), signerSha256:'b'.repeat(64), versionName:'1.1.0-qa.3',versionCode:'3',runtime:'1.1.0-isolated-ota-20261213',channel:'isolated-ota-20261213',api:'http://127.0.0.1:4000/api',bundleSource:'embedded',bundleCommit:code,updateId:null});
const reference = () => ({kind:'paksho-approved-isolated-v2',status:'approved',code,apps:{customer:app('customer'),worker:app('worker')},server:{commit:code,bind:'127.0.0.1:4005',sms:'fake'}});
test('fixed embedded reference accepts both role identities', () => validateEmbeddedReference(reference()));
for(const [name,mutate] of [
  ['old code',r=>{r.code='c'.repeat(40);for(const a of Object.values(r.apps))a.bundleCommit=r.code;}],
  ['mismatched server',r=>{r.server.commit='c'.repeat(40);}],
  ['old embedded bundle',r=>{r.apps.worker.bundleCommit='c'.repeat(40);}],
  ['OTA instead of embedded',r=>{r.apps.customer.bundleSource='ota';r.apps.customer.updateId='01234567-abcd-0123-abcd-0123456789ab';}],
  ['wrong package',r=>{r.apps.customer.packageId='com.paksho.customer';}],
  ['unapproved reference',r=>{r.status='draft';}],
]) test(name+' is blocked before live acceptance',()=>{const r=reference();mutate(r);assert.throws(()=>validateEmbeddedReference(r));});
test('standalone snapshot and resources must match the independent reference',()=>{
  const dir=mkdtempSync(join(tmpdir(),'paksho-fixed-ref-'));
  const r=reference(); const paths={fixtureSha256:join(dir,'fixture.sqlite'),tariffSha256:join(dir,'tariff'),tileManifestSha256:join(dir,'tiles'),addressIndexSha256:join(dir,'addresses')};
  const db=new DatabaseSync(paths.fixtureSha256);db.exec('CREATE TABLE fixture (id INTEGER PRIMARY KEY)');db.close();
  for(const [k,p] of Object.entries(paths)){if(k!=='fixtureSha256')writeFileSync(p,k);r.server[k]=hash(p);}
  verifyReferenceInputs(r,paths);
  writeFileSync(paths.tariffSha256,'wrong');assert.throws(()=>verifyReferenceInputs(r,paths),/tariffSha256/);
  writeFileSync(paths.tariffSha256,'tariffSha256');
  writeFileSync(paths.fixtureSha256+'-wal','unexpected');assert.throws(()=>verifyReferenceInputs(r,paths),/sidecars/);
});
