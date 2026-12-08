'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {buildAddressIndex,reverseBookingAddress}=require('./bookingAddress');
const raw={version:1,bounds:[51.3,35.6,51.5,35.8],names:['Road A','Road B','Area A'],roads:[[0,51.38,35.69,51.40,35.69],[1,51.39,35.692,51.40,35.692]],places:[[2,51.39,35.6905]]};
test('nearest named street by segment, not vertex; approximate nearby area',()=>{
 const index=buildAddressIndex(raw);
 assert.deepEqual(index.lookup({latitude:35.69,longitude:51.39}),{street:'Road A',nearbyArea:'Area A',distanceMeters:0,approximate:true});
 assert.equal(index.lookup({latitude:35.692,longitude:51.395}).street,'Road B');
});
test('unknown, distant or invalid point gives no fabricated address',()=>{
 const i=buildAddressIndex(raw);
 for(const p of [null,{latitude:0,longitude:0},{latitude:35.7,longitude:51.39},{latitude:40,longitude:51.39},{latitude:'35.69',longitude:51.39}])assert.equal(i.lookup(p),null);
 assert.equal(reverseBookingAddress({latitude:35.69,longitude:51.39},{}),null);
 assert.throws(()=>buildAddressIndex({...raw,version:2}));
});
