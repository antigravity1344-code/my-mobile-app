'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const express=require('express');
const {registerCustomerTrialPayments}=require('./customerTrialPayments');
const settings={NODE_ENV:'test',PAKSHO_SMS_MODE:'fake',PAKSHO_TRIAL_CUSTOMER_PAYMENT:'1',
 PAKSHO_TRIAL_CUSTOMER_ID:'customer-test',PAKSHO_TRIAL_PAYMENT_ORDER_ID:'order-test',PAKSHO_TRIAL_PAYMENT_OUTCOME:'APPROVED'};
async function fixture(t,env=settings) {
 const app=express();app.use(express.json({limit:'2kb'}));
 const order={id:'order-test',customerId:'customer-test',status:'COMPLETED',paymentStatus:'PENDING',pricing:{currencyUnit:'toman'}};
 const completion={finalAmount:250000};
 const registered=registerCustomerTrialPayments(app,{env,store:{getOrder:()=>order,completionFor:()=>completion},
 requireUser:(req,res)=>{switch(req.headers.authorization){
 case 'Bearer test':return {role:'CUSTOMER',id:'customer-test'};
 case 'Bearer other':return {role:'CUSTOMER',id:'other'};
 case 'Bearer worker':return {role:'WORKER',id:'customer-test'};
 default:res.status(401).json({success:false});return null;}}});
 const listener=app.listen(0,'127.0.0.1');await once(listener,'listening');t.after(()=>listener.close());
 const api=async(path,body,session='test')=>{
 const r=await fetch('http://127.0.0.1:'+listener.address().port+'/api/test-payments/'+path,
 {method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session},body:JSON.stringify(body)});
 return r.headers.get('content-type')?.includes('json') ? {http:r.status,...await r.json()} : {http:r.status};
 };
 return {api,registered,order,completion,start:()=>api('start',{orderId:'order-test'})};
}
test('route is absent unless all trial guards are met',async t=>{
 for(const env of [{...settings,NODE_ENV:'production'},{...settings,PAKSHO_SMS_MODE:'real'},
 {...settings,PAKSHO_TRIAL_CUSTOMER_PAYMENT:'0'},{...settings,KAVENEGAR_API_KEY:'present'},
 {...settings,PAKSHO_TRIAL_CUSTOMER_ID:''},{...settings,PAKSHO_TRIAL_PAYMENT_ORDER_ID:''}]){
 const h=await fixture(t,env);assert.equal(h.registered,false);assert.equal((await h.start()).http,404);
 }
});
test('owned completed order yields one test receipt and leaves actual payment pending',async t=>{
 const h=await fixture(t);assert.equal(h.registered,true);
 assert.equal((await h.api('start',{orderId:'order-test',amount:1})).http,400);
 h.order.pricing.currencyUnit='تومان';
 const started=await h.start();assert.equal(started.amount,250000);assert.equal(started.currency,'toman');assert.equal(started.testOnly,true);
 const results=await Promise.all([h.api('verify',{authority:started.authority}),h.api('verify',{authority:started.authority})]);
 assert.equal(results[0].http,200);assert.equal(results[0].testOnly,true);assert.match(results[0].refId,/^TEST-RECEIPT-/);
 assert.deepEqual(results[0],results[1]);assert.equal(h.order.paymentStatus,'PENDING');
});
test('strict account, role, order and completion checks',async t=>{
 const h=await fixture(t);const body={orderId:'order-test'};
 assert.equal((await h.api('start',body,'other')).http,404);assert.equal((await h.api('start',body,'worker')).http,404);
 assert.equal((await h.api('start',body,'invalid')).http,401);assert.equal((await h.api('start',{orderId:'another'})).http,404);
 h.order.status='ACCEPTED';assert.equal((await h.start()).code,'ORDER_NOT_READY');
 h.order.status='COMPLETED';const start=await h.start();h.completion.finalAmount=300000;
 assert.equal((await h.api('verify',{authority:start.authority})).code,'ORDER_CHANGED');
});
test('cancel and decline cannot produce a receipt, and cannot be overwritten by the client',async t=>{
 for(const result of ['CANCELLED','DECLINED']){
 const h=await fixture(t,{...settings,PAKSHO_TRIAL_PAYMENT_OUTCOME:result});const start=await h.start();
 assert.equal((await h.api('verify',{authority:start.authority,outcome:'APPROVED'})).http,400);
 const check=await h.api('verify',{authority:start.authority});assert.equal(check.code,result);assert.equal(check.refId,undefined);
 assert.equal(h.order.paymentStatus,'PENDING');
 }
});
