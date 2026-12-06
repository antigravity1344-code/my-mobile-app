'use strict';
const {createServer}=require('node:http');
const {randomUUID}=require('node:crypto');
const {once}=require('node:events');
const {test}=require('node:test');
const assert=require('node:assert/strict');

// Isolated in-memory fixture. No merchant, bank network, persistent or deployed app state.
function harness(){
 const orders=new Map([['test-order', {owner:'test-customer', status:'COMPLETED', amount:250000, currency:'toman', payment:'PENDING'}],
 ['unfinished-order',{owner:'test-customer',status:'ACCEPTED',amount:250000,currency:'toman',payment:'PENDING'}]]);
 const flows=new Map(), starts=new Map(), receipts=new Map();
 const users=new Map([['test-session-c','test-customer'],['test-session-other','test-other']]);
 const send=(res,status,data)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data));};
 const reject=(res,status,code)=>send(res,status,{success:false,code});
 const server=createServer(async (req,res)=>{
  try{
   if(req.method!=='POST'||!['/test-payments/start','/test-payments/verify'].includes(req.url))return reject(res,404,'NOT_FOUND');
   const customer=users.get((req.headers.authorization||'').replace(/^Bearer /,''));
   if(!customer)return reject(res,401,'AUTH_REQUIRED');
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>1024)return reject(res,413,'PAYLOAD_TOO_LARGE');}
   const data=JSON.parse(raw);
   if(!data||typeof data!=='object'||Array.isArray(data))return reject(res,400,'INVALID_INPUT');
   if(req.url.endsWith('/start')){
    if(Object.keys(data).length!==1||typeof data.orderId!=='string')return reject(res,400,'INVALID_INPUT');
    const order=orders.get(data.orderId);
    if(!order||order.owner!==customer)return reject(res,404,'ORDER_NOT_FOUND');
    if(order.status!=='COMPLETED')return reject(res,409,'ORDER_NOT_READY');
    let authority=starts.get(data.orderId);
    if(!authority||['CANCELLED','DECLINED'].includes(flows.get(authority).outcome)){
     authority='TEST-'+randomUUID();starts.set(data.orderId,authority);
     flows.set(authority,{orderId:data.orderId,outcome:'PENDING'});
    }
    return send(res,200,{success:true,testOnly:true,authority,amount:order.amount,currency:order.currency});
   }
   if(Object.keys(data).length!==1||typeof data.authority!=='string')return reject(res,400,'INVALID_INPUT');
   const flow=flows.get(data.authority);
   const order=flow&&orders.get(flow.orderId);
   if(!order||order.owner!==customer)return reject(res,404,'PAYMENT_NOT_FOUND');
   if(flow.outcome!=='APPROVED')return reject(res,409,flow.outcome);
   if(!receipts.has(flow.orderId)){
    receipts.set(flow.orderId,{testOnly:true, refId:'TEST-RECEIPT-'+randomUUID(),amount:order.amount,currency:order.currency});
    order.payment='TEST_PAID';
   }
   return send(res,200,{success:true,...receipts.get(flow.orderId)});
  }catch{return reject(res,400,'INVALID_INPUT');}
 });
 return {server,orders,receipts,setFixtureOutcome(authority,outcome){
  assert.ok(['APPROVED','DECLINED','CANCELLED'].includes(outcome));
  const flow=flows.get(authority);assert.equal(flow.outcome,'PENDING');flow.outcome=outcome;
 }};
}
async function fixture(t){
 const h=harness();h.server.listen(0,'127.0.0.1');await once(h.server,'listening');
 t.after(()=>h.server.close());
 async function api(mode,body,session='test-session-c'){
  const r=await fetch('http://127.0.0.1:'+h.server.address().port+'/test-payments/'+mode,
   {method:'POST',headers:{'Content-Type':'application/json',...(session?{Authorization:'Bearer '+session}:{})},body:JSON.stringify(body)});
  return {status:r.status,...await r.json()};
 }
 return {...h,api,start:()=>api('start',{orderId:'test-order'})};
}
test('uses server amount; uncompleted order and client-supplied amount are refused',async t=>{
 const h=await fixture(t);assert.equal((await h.api('start',{orderId:'unfinished-order'})).status,409);
 assert.equal((await h.api('start',{orderId:'test-order',amount:1})).status,400);
 const started=await h.start();assert.equal(started.amount,250000);assert.equal(started.currency,'toman');assert.equal(started.testOnly,true);
});
test('successful verification creates exactly one simulated receipt even concurrently',async t=>{
 const h=await fixture(t);const {authority}=await h.start();
 assert.equal((await h.start()).authority,authority);h.setFixtureOutcome(authority,'APPROVED');
 const a=await Promise.all([h.api('verify',{authority}),h.api('verify',{authority}),h.api('verify',{authority})]);
 assert.ok(a.every(x=>x.status===200&&x.testOnly&&x.refId===a[0].refId));
 assert.equal(h.receipts.size,1);assert.equal(h.orders.get('test-order').payment,'TEST_PAID');
});
test('provider decline leaves order pending and the user may start a fresh test',async t=>{
 const h=await fixture(t);const {authority}=await h.start();h.setFixtureOutcome(authority,'DECLINED');
 assert.equal((await h.api('verify',{authority})).code,'DECLINED');assert.notEqual((await h.start()).authority,authority);
 assert.equal(h.receipts.size,0);assert.equal(h.orders.get('test-order').payment,'PENDING');
});
test('cancel stays unpaid, and browser cannot submit a fake success outcome',async t=>{
 const h=await fixture(t);const {authority}=await h.start();assert.equal((await h.api('verify',{authority})).code,'PENDING');
 assert.equal((await h.api('verify',{authority,outcome:'APPROVED'})).status,400);h.setFixtureOutcome(authority,'CANCELLED');
 assert.equal((await h.api('verify',{authority})).code,'CANCELLED');assert.equal(h.receipts.size,0);
});
test('session and order ownership are enforced before start and verify',async t=>{
 const h=await fixture(t);const {authority}=await h.start();h.setFixtureOutcome(authority,'APPROVED');
 assert.equal((await h.api('start',{orderId:'test-order'},'')).status,401);
 assert.equal((await h.api('start',{orderId:'test-order'},'test-session-other')).status,404);
 assert.equal((await h.api('verify',{authority},'test-session-other')).status,404);
 assert.equal(h.receipts.size,0);
});

test('customer client crosses real loopback HTTP from start to isolated receipt',async t=>{
 const h=await fixture(t);
 const {customerTrialPayment}=await import('../../src/features/orders/services/customerTrialPayment.ts');
 let requests=0;
 const client=customerTrialPayment({enabled:true,send:async(path,init)=>{
  requests++;
  assert.match(path,/^\/test-payments\/(start|verify)$/);
  const r=await fetch('http://127.0.0.1:'+h.server.address().port+path,
   {...init,headers:{'Content-Type':'application/json',Authorization:'Bearer test-session-c'}});
  return r.json();
 }});
 assert.deepEqual(await client.start('unfinished-order'),{ok:false,code:'ORDER_NOT_READY'});
 const start=await client.start('test-order');
 assert.equal(start.ok,true);assert.equal(start.amount,250000);assert.equal(start.currency,'toman');
 assert.deepEqual(await client.verify(start.authority),{ok:false,code:'PENDING'});
 h.setFixtureOutcome(start.authority,'APPROVED');
 const receipt=await client.verify(start.authority);
 assert.equal(receipt.ok,true);assert.match(receipt.refId,/^TEST-RECEIPT-/);assert.equal(receipt.amount,start.amount);
 assert.deepEqual(await client.verify(start.authority),receipt);
 assert.equal(h.receipts.size,1);assert.equal(requests,5);
});
