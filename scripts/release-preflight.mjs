import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

export const roles = ['customer', 'worker'];
export function validateTarget({role, channel, api, diagnostic=false}) {
  if (!roles.includes(role)) throw new Error('Invalid app role');
  if (!['staging','production'].includes(channel)) throw new Error('Invalid update channel');
  if (typeof api !== 'string' || !api || api !== api.trim()) throw new Error('Explicit API URL required');
  let u;
  try { u = new URL(api); } catch { throw new Error('Invalid API URL'); }
  if (u.username || u.password || u.search || u.hash) throw new Error('Unsafe API URL');
  const expected = diagnostic ? 'https://paksho-ci.invalid/api' : 'https://pakshu.ir/api';
  if (diagnostic && channel !== 'staging') throw new Error('Diagnostic channel must be staging');
  if (u.href.replace(/\/$/,'') !== expected) throw new Error('API target not approved for this check');
  return expected;
}
export function checkConfig(root) {
  const read = p => fs.readFileSync(path.join(root,p),'utf8');
  const gradle = read('android/app/build.gradle');
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  const props = read('android/gradle.properties');
  const ids = new Set();
  const result = {};
  for (const role of roles) {
    const cfg = JSON.parse(read('app.'+role+'.json')).expo;
    const id = cfg.extra?.eas?.projectId;
    const block = gradle.match(new RegExp('^\\s*'+role+'\\s*\\{([\\s\\S]*?)^\\s*\\}', 'm'))?.[1];
    if (!block || cfg.android?.package !== 'com.paksho.'+role || !block.includes("applicationId 'com.paksho."+role+"'")) throw new Error(role+': package mismatch');
    if (!id || ids.has(id) || cfg.updates?.url !== 'https://u.expo.dev/'+id || !block.includes('expoUpdateUrl: "'+cfg.updates.url+'"')) throw new Error(role+': OTA project mismatch');
    ids.add(id);
    if (!cfg.runtimeVersion || !block.includes('expoRuntimeVersion: "'+cfg.runtimeVersion+'"') || cfg.updates.enabled !== true) throw new Error(role+': OTA runtime mismatch');
    if (!block.includes('expoUpdateRequestHeaders: pakshoUpdateHeaders')) throw new Error(role+': OTA headers missing');
    if (!gradle.includes('versionName "'+cfg.version+'"')) throw new Error(role+': version mismatch');
    for (const p of ['ACCESS_COARSE_LOCATION','ACCESS_FINE_LOCATION',...(role==='worker'?['CAMERA','READ_MEDIA_IMAGES']:[])]) {
      if (!cfg.android.permissions?.includes(p)) throw new Error(role+': missing configured permission '+p);
    }
    if (!read('index.'+role+'.ts').includes("from './App."+role+"'")) throw new Error(role+': wrong entry point');
    result[role]={package:cfg.android.package,version:cfg.version,runtime:cfg.runtimeVersion,updateUrl:cfg.updates.url};
  }
  for(const name of ['ENABLED','EXPO_UPDATE_URL','EXPO_RUNTIME_VERSION','UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY']){
    if (!manifest.includes('expo.modules.updates.'+name+'"')) throw new Error('Missing manifest OTA metadata '+name);
  }
  if (!/expo\.modules\.updates\.ENABLED"\s+android:value="true"/.test(manifest)) throw new Error('OTA disabled in manifest');
  if (!/^hermesEnabled=true\s*$/m.test(props)) throw new Error('Hermes configuration changed; review required');
  for(const file of ['package-lock.json','server/package-lock.json']) result[file]=createHash('sha256').update(read(file)).digest('hex');
  return result;
}
if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const role=process.env.PAKSHO_APP_VARIANT;
    const channel=process.env.PAKSHO_UPDATE_CHANNEL;
    validateTarget({role,channel,api:process.env.EXPO_PUBLIC_API_URL,diagnostic:process.argv.includes('--diagnostic')});
    console.log(JSON.stringify(checkConfig(process.cwd()),null,2));
  } catch(e) { console.error('Release preflight:', e.message); process.exitCode=1; }
}
