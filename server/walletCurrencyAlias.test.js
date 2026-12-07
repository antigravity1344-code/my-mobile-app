'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {createWorkerWallet}=require('./workerWallet');
function setup(){
 const db=new DatabaseSync(':memory:');
 const wallet=createWorkerWallet({database:db,transaction:fn=>fn(),commissionPolicy:{effective:()=>({version:1,ratePercent:25})}});
 return {db,wallet};
}
const toman='\u062a\u0648\u0645\u0627\u0646';
const rial='\u0631\u06cc\u0627\u0644';
function row(db,key,type,amount,unit){
 db.prepare('INSERT INTO worker_wallet_entries VALUES (?,?,?,?,?,?,?,?)').run(key,'worker',key,type,amount,unit,type==='COMMISSION'?'order':null,'2026-12-07T00:00:00.000Z');
}
test('legacy aliases offset exactly, no conversion of rials and no historic edits',()=>{
 const {db,wallet}=setup();
 row(db,'debt','COMMISSION',-150000,'toman');
 row(db,'manual-credit','TOPUP',600000,toman);
 row(db,'rail','TOPUP',80000,'rial');
 const view=wallet.read('worker');
 assert.deepEqual(view.balances,[{currencyUnit:rial,balance:80000},{currencyUnit:toman,balance:450000}]);
 assert.equal(view.canAcceptNewOrders,true);
 assert.equal(db.prepare("SELECT currencyUnit FROM worker_wallet_entries WHERE id='debt'").get().currencyUnit,'toman');
});
test('a positive rial balance cannot settle a toman debt',()=>{
 const {db,wallet}=setup();
 row(db,'debt','COMMISSION',-150000,'toman');
 row(db,'rial-credit','TOPUP',600000,rial);
 assert.equal(wallet.read('worker').canAcceptNewOrders,false);
});
test('legacy credit retry with a currency alias remains idempotent',()=>{
 const {db,wallet}=setup();
 row(db,'topup:fixture:once','TOPUP',150000,'toman');
 assert.equal(wallet.creditVerifiedTopup({workerId:'worker',sourceKey:'topup:fixture:once',amount:150000,currencyUnit:toman}).code,'duplicate');
 assert.equal(wallet.creditVerifiedTopup({workerId:'worker',sourceKey:'topup:fixture:once',amount:150000,currencyUnit:rial}).code,'conflict');
 assert.equal(wallet.creditVerifiedTopup({workerId:'worker',sourceKey:'topup:fixture:new',amount:1,currencyUnit:'TOMAN'}).code,'ok');
 assert.deepEqual(wallet.read('worker').balances,[{currencyUnit:toman,balance:150001}]);
});
