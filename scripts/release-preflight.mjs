import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

export const roles = ['customer', 'worker'];
const APPROVED = {
  production: 'https://pakshu.ir/api',
  diagnostic: 'https://paksho-ci.invalid/api',
  isolatedStaging: 'https://staging.pakshu.ir/api',
};

export function validateTarget({role, flavor, channel, api, diagnostic=false, isolatedStaging=false}) {
  if (diagnostic && isolatedStaging) throw new Error('Conflicting preflight modes');
  if (!roles.includes(role)) throw new Error('Invalid app role');
  if (flavor !== role) throw new Error('App flavor must match app role');
  if (!['staging','production'].includes(channel)) throw new Error('Invalid update channel');
  if (typeof api !== 'string' || !api || api !== api.trim()) throw new Error('Explicit API URL required');
  let u;
  try { u = new URL(api); } catch { throw new Error('Invalid API URL'); }
  if (u.username || u.password || u.search || u.hash) throw new Error('Unsafe API URL');
  const normalized = u.href.replace(/\/$/,'');
  if (isolatedStaging) {
    if (channel !== 'staging') throw new Error('Isolated staging requires staging channel');
    if (u.protocol !== 'https:') throw new Error('Isolated staging requires HTTPS');
    if (['localhost','127.0.0.1','::1'].includes(u.hostname)) throw new Error('Unsafe API URL');
    if (normalized !== APPROVED.isolatedStaging) throw new Error('API target not approved for isolated staging');
    return APPROVED.isolatedStaging;
  }
  const expected = diagnostic ? APPROVED.diagnostic : APPROVED.production;
  if (diagnostic && channel !== 'staging') throw new Error('Diagnostic channel must be staging');
  if (!diagnostic && channel !== 'production') throw new Error('Production check requires production channel');
  if (normalized !== expected) throw new Error('API target not approved for this check');
  return expected;
}
export function checkConfig(root) {
  const read = p => fs.readFileSync(path.join(root,p),'utf8');
  const gradle = read('android/app/build.gradle');
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  const props = read('android/gradle.properties');
  // Static checks only: Gradle properties passed at build time can override defaults.
  if (!gradle.includes('bundleCommand = "export:embed"') ||
      !gradle.includes('task.entryFile.set(entry)') ||
      !gradle.includes('task.name.toLowerCase().contains("worker") ? "index.worker.ts" : "index.customer.ts"')) {
    throw new Error('Gradle role-to-bundle routing mismatch');
  }
  if (!gradle.includes('signingConfig signingConfigs.release')) throw new Error('Release signing selection changed');
  const versionCode = gradle.match(/^\s*versionCode\s+(\d+)\s*$/m)?.[1];
  if (!versionCode) throw new Error('Missing static versionCode');
  const readBooleanProperty = (name, fallback) => {
    const values = props.split(/\r?\n/).filter(line => line.trim().startsWith(name + '='));
    if (values.length > 1) throw new Error('Duplicate Gradle property ' + name);
    if (!values.length) return fallback;
    const value = values[0].trim().slice(name.length + 1);
    if (!['true','false'].includes(value)) throw new Error('Invalid Gradle boolean property ' + name);
    return value === 'true';
  };
  if (!gradle.includes("findProperty('android.enableMinifyInReleaseBuilds') ?: false") ||
      !gradle.includes("findProperty('android.enableShrinkResourcesInReleaseBuilds') ?: 'false'") ||
      !gradle.includes('minifyEnabled enableMinifyInReleaseBuilds') ||
      !gradle.includes('shrinkResources enableShrinkResources.toBoolean()')) throw new Error('Release optimization wiring changed; review required');
  const minify = readBooleanProperty('android.enableMinifyInReleaseBuilds', false);
  const shrink = readBooleanProperty('android.enableShrinkResourcesInReleaseBuilds', false);
  if (shrink && !minify) throw new Error('Resource shrinking requires R8 minify');
  const ids = new Set();
  const result = {nativeDefaults:{versionCode:Number(versionCode),hermes:true,r8Minify:minify,shrinkResources:shrink}};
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
  // The actual manifest is merged by Gradle; these are only its source placeholders.
  for (const [name, value] of Object.entries({
    EXPO_UPDATE_URL: '${expoUpdateUrl}',
    EXPO_RUNTIME_VERSION: '${expoRuntimeVersion}',
    UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY: '${expoUpdateRequestHeaders}'
  })) {
    if (!manifest.includes('expo.modules.updates.' + name + '" android:value="' + value + '"')) throw new Error('Manifest OTA placeholder mismatch: ' + name);
  }
  for(const file of ['package-lock.json','server/package-lock.json']) result[file]=createHash('sha256').update(read(file)).digest('hex');
  return result;
}
if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const role=process.env.PAKSHO_APP_VARIANT;
    const channel=process.env.PAKSHO_UPDATE_CHANNEL;
    const diagnostic=process.argv.includes('--diagnostic');
    const isolatedStaging=process.argv.includes('--isolated-staging');
    if (diagnostic && isolatedStaging) throw new Error('Conflicting preflight modes');
    validateTarget({role,flavor:process.env.EXPO_PUBLIC_APP_FLAVOR,channel,api:process.env.EXPO_PUBLIC_API_URL,diagnostic,isolatedStaging});
    console.log(JSON.stringify(checkConfig(process.cwd()),null,2));
  } catch(e) { console.error('Release preflight:', e.message); process.exitCode=1; }
}
