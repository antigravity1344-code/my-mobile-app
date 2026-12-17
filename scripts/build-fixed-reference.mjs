// Trusted tooling checkout; product must be a separate detached, pristine checkout.
// No enrolled owner signing key = no authorized build.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash, createPublicKey, verify } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fixedProductReference } from './verify-isolated-reference.mjs';

export const OWNER_BUILD_PUBLIC_KEY = null; // Enroll only by separately approved governance commit.
const remote = 'https://github.com/antigravity1344-code/my-mobile-app';
const roles = ['customer','worker'];
export const fixedBuildPlan = role => {
  if (!roles.includes(role)) throw Error('Invalid isolated build role');
  return {
    code:fixedProductReference, role, packageId:'com.paksho.'+role+'.isolatedrelease',
    runtime:'1.1.0-isolated-ota-20261213', channel:'isolated-ota-20261213',
    api:'http://127.0.0.1:4000/api', task:':app:assemble'+(role==='customer'?'Customer':'Worker')+'Release',
    bundleSource:'embedded', versionCode:3, versionName:'1.1.0-qa.3'
  };
};
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const eq = (a,b) => JSON.stringify(a)===JSON.stringify(b);
export function verifyBuildPermit(bytes, signature, key, role, now=Date.now()) {
  if (!key) throw Error('Owner build approval key not enrolled; Release is blocked.');
  const publicKey=createPublicKey(key);
  if(publicKey.asymmetricKeyType!=='ed25519' || !verify(null,bytes,publicKey,signature))
    throw Error('Unauthorized build permit signature');
  const permit=JSON.parse(bytes.toString('utf8'));
  if (permit.kind!=='paksho-fixed-build-v1' || permit.status!=='approved-build' ||
      !eq(permit.plan,fixedBuildPlan(role)) || !/^[a-f0-9]{64}$/.test(permit.nonce??'') ||
      !Number.isSafeInteger(permit.expiresAt) || permit.expiresAt<=now || permit.expiresAt-now>86400000)
    throw Error('Build permit does not approve the exact fixed plan or is expired');
  return permit;
}
export function verifyBuildAttestation(approved,key=OWNER_BUILD_PUBLIC_KEY) {
  if(!key) throw Error('Owner build approval key not enrolled; fixed Release acceptance blocked.');
  const payload=approved?.buildAttestation?.payload;
  const signature=approved?.buildAttestation?.signature;
  if(typeof payload!=='string'||typeof signature!=='string') throw Error('Signed build attestation required');
  const bytes=Buffer.from(payload,'base64');
  const publicKey=createPublicKey(key);
  if(publicKey.asymmetricKeyType!=='ed25519'||!verify(null,bytes,publicKey,Buffer.from(signature,'base64')))
    throw Error('Build attestation signature invalid');
  const evidence=JSON.parse(bytes.toString('utf8'));
  if(evidence.kind!=='paksho-fixed-build-attestation-v1'||evidence.code!==fixedProductReference)
    throw Error('Build attestation source mismatch');
  for(const role of roles) {
    const target=approved.apps?.[role], item=evidence.apps?.[role];
    if(!item||!target||!eq(item.plan,fixedBuildPlan(role))||item.apkSha256!==target.apkSha256||
        item.signerSha256!==target.signerSha256||!/^[a-f0-9]{64}$/.test(item.buildPermitSha256??''))
      throw Error(role+' build attestation does not match approved binary');
  }
}
function git(root,args) {
  const env={...process.env};
  for(const key of Object.keys(env)) if(/^GIT_/i.test(key)) delete env[key];
  return execFileSync('git',['-C',root,...args],{env,encoding:'utf8',stdio:['ignore','pipe','pipe'],maxBuffer:16*1024*1024});
}
export function verifyBuildCheckout(root, {expected=fixedProductReference, fresh=true}={}) {
  root=fs.realpathSync(root);
  if (/^c:[\\/]pkota(?:[\\/]|$)/i.test(root) || /^c:[\\/]pkota-server/i.test(root))
    throw Error('Preserved local checkout is forbidden');
  if (fs.realpathSync(git(root,['rev-parse','--show-toplevel']).trim())!==root) throw Error('Not checkout root');
  if (!new RegExp('^'+remote.replaceAll('.','\\.')+'(?:\\.git)?$','i').test(git(root,['remote','get-url','origin']).trim()))
    throw Error('Unexpected product remote');
  if (git(root,['rev-parse','HEAD']).trim()!==expected) throw Error('Wrong source commit; Release blocked');
  if (git(root,['rev-parse','--abbrev-ref','HEAD']).trim()!=='HEAD') throw Error('Source must be detached at approved SHA');
  if (git(root,['status','--porcelain=v1','--untracked-files=all']).trim()) throw Error('Dirty source checkout');
  for(const line of git(root,['ls-files','-v','-z']).split('\0').filter(Boolean))
    if(!line.startsWith('H ')) throw Error('Index flags or special files are not allowed');
  for(const entry of git(root,['ls-files','--stage','-z']).split('\0').filter(Boolean)){
    const match=/^(100644|100755) ([0-9a-f]{40}) 0\t(.+)$/s.exec(entry);
    if(!match) throw Error('Unexpected tracked file mode or index stage');
    const p=path.join(root,match[3]);
    if(!fs.lstatSync(p).isFile() || fs.lstatSync(p).isSymbolicLink() || fs.realpathSync(p)!==p) throw Error('Nonregular or redirected tracked file');
    const bytes=fs.readFileSync(p);
    const blob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
    if(blob!==match[2]) throw Error('Tracked file bytes mismatch; checkout with core.autocrlf=false');
  }
  if(fresh){
    const ignored=git(root,['ls-files','--others','--ignored','--exclude-standard','--directory','-z']).split('\0').filter(Boolean);
    if(ignored.some(p=>p!=='android/keystore.properties')) throw Error('Fresh checkout required; unexpected ignored build inputs');
  }
  return root;
}
export function runAuthorizedBuild({root,role,permitBytes,signature,key=OWNER_BUILD_PUBLIC_KEY},run=runBuild) {
  const plan=fixedBuildPlan(role);
  const approved=verifyBuildPermit(permitBytes,signature,key,role);
  root=verifyBuildCheckout(root);
  // Claim the permit before any build command. The directory is local to this checkout;
  // external owner custody is required for globally single-use approval.
  const claim=path.join(os.tmpdir(),'paksho-build-'+approved.nonce+'.claim');
  fs.writeFileSync(claim,sha256(permitBytes),{flag:'wx',mode:0o600});
  return run(root,plan,approved);
}
function runBuild(root,plan) {
  if(process.platform!=='win32') throw Error('This approved path is for the Windows QA build host');
  if(!fs.existsSync(path.join(root,'android','keystore.properties'))) throw Error('Owner-provisioned Release signing configuration absent');
  const env={};
  for(const name of ['SystemRoot','windir','ComSpec','PATH','PATHEXT','TEMP','TMP','USERPROFILE','APPDATA','LOCALAPPDATA','JAVA_HOME','ANDROID_HOME','ANDROID_SDK_ROOT'])
    if(process.env[name]) env[name]=process.env[name];
  Object.assign(env,{PAKSHO_APP_VARIANT:plan.role,EXPO_PUBLIC_APP_FLAVOR:plan.role,EXPO_PUBLIC_PAKSHO_ISOLATED_TEST:'1',
    EXPO_PUBLIC_API_URL:plan.api,PAKSHO_UPDATE_CHANNEL:plan.channel,EXPO_NO_DOTENV:'1',EXPO_NO_TELEMETRY:'1',
    EXPO_PUBLIC_PAKSHO_UI_PREVIEW:'0',NODE_ENV:'production',
    GRADLE_USER_HOME:fs.mkdtempSync(path.join(os.tmpdir(),'paksho-gradle-'))});
  const run=(command,cwd)=>{
    const result=spawnSync(env.ComSpec??'cmd.exe',['/d','/s','/c',command],{cwd,env,stdio:'inherit'});
    if(result.error||result.status!==0) throw Error('Build step failed');
  };
  run('npm ci --include=dev',root);
  verifyBuildCheckout(root,{fresh:false});
  run('gradlew.bat '+plan.task+' --no-daemon --no-build-cache --rerun-tasks -PpakshoUpdateChannel='+plan.channel,path.join(root,'android'));
  const out=path.join(root,'android','app','build','outputs','apk',plan.role,'release','app-'+plan.role+'-release.apk');
  if(!fs.statSync(out).isFile()) throw Error('Expected Release output missing');
  console.log(JSON.stringify({kind:'paksho-unaccepted-build-output-v1',status:'unaccepted',...plan,apkSha256:sha256(fs.readFileSync(out))}));
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const [mode,root,role,permit,signature,...extra]=process.argv.slice(2);
    if(extra.length||!root||!role||!['check','build'].includes(mode)) throw Error('Use check <checkout> <role> or build <checkout> <role> <signed-permit.json> <signature-file>');
    if(mode==='check'){
      if(permit||signature) throw Error('Unexpected arguments');
      verifyBuildCheckout(root);console.log(JSON.stringify(fixedBuildPlan(role)));
      console.log('Source check only; no build approval or APK acceptance.');
    }else{
      if(!permit||!signature) throw Error('Signed owner permit required');
      runAuthorizedBuild({root,role,permitBytes:fs.readFileSync(permit),signature:fs.readFileSync(signature)});
    }
  }catch(e){console.error('Release blocked: '+e.message);process.exitCode=1;}
}
