import test from 'node:test';
import assert from 'node:assert/strict';
import {validateTarget,checkConfig} from './release-preflight.mjs';
const valid={role:'customer',channel:'production',api:'https://pakshu.ir/api'};
test('approved production target',()=>assert.equal(validateTarget(valid),valid.api));
for(const [name,patch] of Object.entries({empty:{api:''},http:{api:'http://pakshu.ir/api'},local:{api:'http://127.0.0.1:3000/api'},other:{api:'https://example.com/api'},query:{api:valid.api+'?token=secret'},wrongRole:{role:'admin'},wrongChannel:{channel:'preview'},diagnosticProduction:{diagnostic:true,api:'https://paksho-ci.invalid/api'}}))test(name,()=>assert.throws(()=>validateTarget({...valid,...patch})));
test('isolated diagnostic target',()=>assert.equal(validateTarget({role:'worker',channel:'staging',api:'https://paksho-ci.invalid/api',diagnostic:true}),'https://paksho-ci.invalid/api'));
test('repository configuration',()=>assert.equal(checkConfig(process.cwd()).worker.package,'com.paksho.worker'));
