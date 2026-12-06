import test from 'node:test';
import assert from 'node:assert/strict';
import {customerTrialPayment,taftanTrialPaymentAllowed} from '../../src/features/orders/services/customerTrialPayment.ts';
test('disabled build makes no requests', async()=>{
 let calls=0; const c=customerTrialPayment({enabled:false, send:async()=>{calls++;return {};}});
 assert.deepEqual(await c.start('order-id'),{ok:false,code:'TRIAL_DISABLED'});
 assert.deepEqual(await c.verify('TEST-12345678'),{ok:false,code:'TRIAL_DISABLED'});
 assert.equal(calls,0);
});
test('client sends only order id and test authority and uses server values',async()=>{
 const bodies=[]; const c=customerTrialPayment({enabled:true,send:async(path,init)=>{
 bodies.push([path,JSON.parse(init.body)]);
 return {success:true,testOnly:true,authority:'TEST-12345678',refId:'TEST-RECEIPT-12345678',amount:250000,currency:'toman'};
 }});
 assert.deepEqual(await c.start('order-id'),{ok:true,authority:'TEST-12345678',amount:250000,currency:'toman'});
 assert.deepEqual(await c.verify('TEST-12345678'),{ok:true,refId:'TEST-RECEIPT-12345678',amount:250000,currency:'toman'});
 assert.deepEqual(bodies,[['/test-payments/start',{orderId:'order-id'}],['/test-payments/verify',{authority:'TEST-12345678'}]]);
});
test('unmarked and malformed replies cannot be treated as success',async()=>{
 const unmarked=customerTrialPayment({enabled:true,send:async()=>({success:true,authority:'TEST-12345678',amount:250000,currency:'toman'})});
 assert.deepEqual(await unmarked.start('order-id'),{ok:false,code:'NOT_A_TRIAL_REPLY'});
 const bad=customerTrialPayment({enabled:true,send:async()=>({success:true,testOnly:true,refId:'TEST-RECEIPT-12345678',amount:-1,currency:'toman'})});
 assert.deepEqual(await bad.verify('TEST-12345678'),{ok:false,code:'UNEXPECTED_REPLY'});
});
test('cancel and decline are preserved and non-test authority is rejected before transport',async()=>{
 let calls=0;const c=customerTrialPayment({enabled:true,send:async()=>({success:false,code:++calls===1?'CANCELLED':'DECLINED'})});
 assert.deepEqual(await c.verify('LIVE-12345678'),{ok:false,code:'INVALID_INPUT'});
 assert.deepEqual(await c.verify('TEST-12345678'),{ok:false,code:'CANCELLED'});
 assert.deepEqual(await c.verify('TEST-12345678'),{ok:false,code:'DECLINED'});
 assert.equal(calls,2);
});

test('payment UI can appear only in the authorized Taftan build and designated order',()=>{
 const exact={orderId:'trial-order',configuredOrderId:'trial-order',flag:'1',packageId:'com.paksho.customer.taftan',hasTrialKey:true,isPreview:false};
 assert.equal(taftanTrialPaymentAllowed(exact),true);
 for(const wrong of [{isPreview:true},{flag:undefined},{orderId:'other'},{configuredOrderId:undefined},{hasTrialKey:false},{packageId:'com.paksho.customer'}]){
   assert.equal(taftanTrialPaymentAllowed({...exact,...wrong}),false);
 }
});
