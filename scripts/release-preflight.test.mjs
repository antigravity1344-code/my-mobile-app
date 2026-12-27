import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {validateTarget,checkConfig} from './release-preflight.mjs';
const valid={role:'customer',flavor:'customer',channel:'production',api:'https://pakshu.ir/api'};
const isolatedBase={role:'customer',flavor:'customer',channel:'staging',api:'https://staging.pakshu.ir/api',isolatedStaging:true};
test('approved production target',()=>assert.equal(validateTarget(valid),valid.api));
for(const [name,patch] of Object.entries({empty:{api:''},http:{api:'http://pakshu.ir/api'},local:{api:'http://127.0.0.1:3000/api'},other:{api:'https://example.com/api'},query:{api:valid.api+'?token=secret'},wrongRole:{role:'admin'},wrongFlavor:{flavor:'worker'},missingFlavor:{flavor:undefined},wrongChannel:{channel:'preview'},stagingWithProductionApi:{channel:'staging'},diagnosticProduction:{diagnostic:true,api:'https://paksho-ci.invalid/api'}}))test(name,()=>assert.throws(()=>validateTarget({...valid,...patch})));
test('isolated diagnostic target',()=>assert.equal(validateTarget({role:'worker',flavor:'worker',channel:'staging',api:'https://paksho-ci.invalid/api',diagnostic:true}),'https://paksho-ci.invalid/api'));
test('approved isolated staging target customer',()=>assert.equal(validateTarget(isolatedBase),isolatedBase.api));
test('approved isolated staging target worker',()=>assert.equal(validateTarget({...isolatedBase,role:'worker',flavor:'worker'}),isolatedBase.api));
for(const [name,patch,message] of [
  ['isolated trailing slash path',{api:'https://staging.pakshu.ir/api/'},/isolated staging/],
  ['isolated api dot segment',{api:'https://staging.pakshu.ir/api/.'},/isolated staging/],
  ['isolated explicit default port',{api:'https://staging.pakshu.ir:443/api'},/isolated staging/],
  ['isolated double slash path',{api:'https://staging.pakshu.ir/api//'},/isolated staging/],
  ['isolated with production channel',{channel:'production'},/staging channel/],
  ['isolated with production api',{api:'https://pakshu.ir/api'},/isolated staging/],
  ['isolated with diagnostic api',{api:'https://paksho-ci.invalid/api'},/isolated staging/],
  ['isolated http',{api:'http://staging.pakshu.ir/api'},/isolated staging/],
  ['isolated localhost',{api:'https://localhost/api'},/isolated staging/],
  ['isolated loopback ip',{api:'https://127.0.0.1/api'},/isolated staging/],
  ['isolated wrong host',{api:'https://evil.pakshu.ir/api'},/isolated staging/],
  ['isolated wrong path',{api:'https://staging.pakshu.ir/v1/api'},/isolated staging/],
  ['isolated wrong port',{api:'https://staging.pakshu.ir:8443/api'},/isolated staging/],
  ['isolated with query',{api:'https://staging.pakshu.ir/api?x=1'},/Unsafe API URL/],
  ['isolated with hash',{api:'https://staging.pakshu.ir/api#x'},/Unsafe API URL/],
  ['isolated with credentials',{api:'https://user:pass@staging.pakshu.ir/api'},/Unsafe API URL/],
  ['isolated conflicting diagnostic',{diagnostic:true},/Conflicting preflight modes/],
  ['production url in isolated mode without flag',{...isolatedBase,isolatedStaging:false,channel:'staging',api:'https://staging.pakshu.ir/api'},/Production check requires production channel/],
]) test(name,()=>assert.throws(()=>validateTarget({...isolatedBase,...patch}),message));
test('repository configuration',()=>assert.equal(checkConfig(process.cwd()).worker.package,'com.paksho.worker'));

// Each mutation uses a disposable copy, never the tracked project or native build files.
const fixtureFiles = [
  'android/app/build.gradle','android/app/src/main/AndroidManifest.xml','android/gradle.properties',
  'app.customer.json','app.worker.json','index.customer.ts','index.worker.ts',
  'package-lock.json','server/package-lock.json'
];
function withFixture(run) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'paksho-release-preflight-'));
  try {
    for (const file of fixtureFiles) {
      const target = path.join(root,file);
      fs.mkdirSync(path.dirname(target),{recursive:true});
      fs.copyFileSync(path.join(process.cwd(),file),target);
    }
    run(root);
  } finally { fs.rmSync(root,{recursive:true,force:true}); }
}
function mutate(root,file,change) {
  const target=path.join(root,file);
  const before=fs.readFileSync(target,'utf8');
  const after=change(before);
  assert.notEqual(after,before,'fixture must actually change');
  fs.writeFileSync(target,after);
}
function mutateExpo(root,role,change) {
  mutate(root,'app.'+role+'.json',text=>{
    const cfg=JSON.parse(text);
    change(cfg.expo);
    return JSON.stringify(cfg);
  });
}
const mutations = [
  ['customer runtime mismatch',root=>mutateExpo(root,'customer',x=>{x.runtimeVersion='incorrect-runtime';}),/OTA runtime mismatch/],
  ['worker OTA URL mismatch',root=>mutateExpo(root,'worker',x=>{x.updates.url='https://invalid.example';}),/OTA project mismatch/],
  ['worker duplicate OTA project',root=>mutateExpo(root,'worker',x=>{const c=JSON.parse(fs.readFileSync(path.join(root,'app.customer.json'),'utf8')).expo;x.extra.eas.projectId=c.extra.eas.projectId;x.updates.url=c.updates.url;}),/OTA project mismatch/],
  ['customer package mismatch',root=>mutateExpo(root,'customer',x=>{x.android.package='com.paksho.worker';}),/package mismatch/],
  ['worker entry mismatch',root=>mutate(root,'index.worker.ts',s=>s.replace("./App.worker","./App.customer")),/wrong entry point/],
  ['worker permission missing',root=>mutateExpo(root,'worker',x=>{x.android.permissions=x.android.permissions.filter(p=>p!=='CAMERA');}),/missing configured permission/],
  ['Gradle entry wiring removed',root=>mutate(root,'android/app/build.gradle',s=>s.replace('task.entryFile.set(entry)','// removed')), /role-to-bundle routing mismatch/],
  ['Gradle release signing selection removed',root=>mutate(root,'android/app/build.gradle',s=>s.replace('signingConfig signingConfigs.release','// removed')),/Release signing selection changed/],
  ['manifest OTA disabled',root=>mutate(root,'android/app/src/main/AndroidManifest.xml',s=>s.replace('expo.modules.updates.ENABLED" android:value="true"','expo.modules.updates.ENABLED" android:value="false"')),/OTA disabled/],
  ['manifest runtime placeholder mismatch',root=>mutate(root,'android/app/src/main/AndroidManifest.xml',s=>s.replace('${expoRuntimeVersion}','incorrect-runtime')),/Manifest OTA placeholder mismatch/],
  ['Hermes disabled',root=>mutate(root,'android/gradle.properties',s=>s.replace('hermesEnabled=true','hermesEnabled=false')),/Hermes configuration changed/],
  ['shrink without minify',root=>mutate(root,'android/gradle.properties',s=>s+'\nandroid.enableMinifyInReleaseBuilds=false\nandroid.enableShrinkResourcesInReleaseBuilds=true\n'),/Resource shrinking requires R8 minify/],
  ['lockfile removed',root=>fs.unlinkSync(path.join(root,'server/package-lock.json')),/ENOENT/]
];
for(const [name,change,error] of mutations) test(name,()=>withFixture(root=>{
  checkConfig(root);
  change(root);
  assert.throws(()=>checkConfig(root),error);
}));
