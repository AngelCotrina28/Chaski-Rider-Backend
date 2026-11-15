const {test,before}=require('node:test'),assert=require('node:assert/strict');
const {initializeApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore');
const {handleCustomerAbsence}=require('../customer-absence-core');
let db,now=1000000;
before(()=>{if(!process.env.FIRESTORE_EMULATOR_HOST)throw Error('Emulator only');initializeApp({projectId:'demo-chaski-rider'});db=getFirestore();});
const request=(action,extra={})=>handleCustomerAbsence(db,{auth:{uid:'absence-test'},data:{action,orderId:'paid',...extra}},()=>now);
test('protocol uses server time, requires both attempts, completes unsuccessfully with full quote and one closed ticket',async()=>{
 const rider=db.doc('riders/absence-test'),order=rider.collection('deliveryRecords').doc('paid');
 const quote={approachMeters:1000,deliveryMeters:2000,chaskiCents:300,tipCents:100,totalCents:400,pricingVersion:'PEN_1_KM_V1',distanceSource:'SIMULATED_GEODESIC'};
 await rider.set({status:'APPROVED',isEnabled:true});
 await order.set({riderId:'absence-test',orderId:'paid',status:'ON_THE_WAY',revision:3,merchantName:'Local de prueba',
   destination:{latitude:-12,longitude:-77},paidByCustomer:true,earningsQuote:quote,deliveredAt:null});
 await order.collection('tracking').doc('current').set({latitude:-12,longitude:-77});
 await assert.rejects(()=>request('arrive',{latitude:0,longitude:0}),{code:'failed-precondition'});
 await assert.rejects(()=>request('call',{attempt:1}),{code:'failed-precondition'});
 await request('arrive',{latitude:-12,longitude:-77});
 const first=await request('call',{attempt:1});assert.equal(first.firstCallAt,now);
 now+=179999;
 await assert.rejects(()=>request('call',{attempt:2}),{code:'failed-precondition'});
 const repeated=await request('call',{attempt:1});assert.equal(repeated.firstCallAt,first.firstCallAt);
 now++;
 await request('call',{attempt:2});
 await assert.rejects(()=>request('resolve'),{code:'failed-precondition'});
 now=first.firstCallAt+599999;
 await assert.rejects(()=>request('resolve'),{code:'failed-precondition'});
 now++;
 const [a,b]=await Promise.all([request('resolve'),request('resolve')]);
 assert.equal(a.completedAt,b.completedAt);
 const complete=(await order.get()).data();
 assert.equal(complete.status,'COMPLETED_UNSUCCESSFUL');assert.equal(complete.deliveredAt,null);
 assert.equal(complete.completionReason,'CUSTOMER_UNREACHABLE');assert.equal(complete.revision,4);
 assert.deepEqual(complete.earningsQuote,quote);
 assert.equal((await order.collection('tracking').doc('current').get()).exists,false);
 const tickets=await rider.collection('supportTickets').get();assert.equal(tickets.size,1);assert.equal(tickets.docs[0].get('status'),'CLOSED');
 assert.equal((await tickets.docs[0].ref.collection('messages').get()).size,1);
 assert.equal(a.modelUsed,false);
});
test('rejects anonymous, cross-owner and invented evidence fields',async()=>{
 await assert.rejects(()=>handleCustomerAbsence(db,{data:{action:'resolve',orderId:'paid'}}),{code:'unauthenticated'});
 await assert.rejects(()=>request('resolve',{waitMinutes:10}),{code:'invalid-argument'});
 await db.doc('riders/other').set({status:'APPROVED'});
 await assert.rejects(()=>handleCustomerAbsence(db,{auth:{uid:'other'},data:{action:'resolve',orderId:'paid'}}),{code:'not-found'});
});
test('client cannot forge protocol or unsuccessful completion',async()=>{
 const fs=require('node:fs'),path=require('node:path');
 const {initializeTestEnvironment,assertFails,assertSucceeds}=require('@firebase/rules-unit-testing');
 const {doc,setDoc,getDoc,updateDoc}=require('firebase/firestore');
 const env=await initializeTestEnvironment({projectId:'demo-chaski-rider',firestore:{host:'127.0.0.1',port:8080,rules:fs.readFileSync(path.resolve(__dirname,'../../firestore.rules'),'utf8')}});
 try {
   const own=env.authenticatedContext('absence-test').firestore(),other=env.authenticatedContext('other').firestore();
   const protocol='riders/absence-test/deliveryRecords/paid/customerContact/protocol';
   await assertSucceeds(getDoc(doc(own,protocol)));
   await assertFails(getDoc(doc(other,protocol)));
   await assertFails(setDoc(doc(own,protocol),{firstCallAt:1,secondCallAt:2}));
   await assertFails(updateDoc(doc(own,'riders/absence-test/deliveryRecords/paid'),{status:'DELIVERED'}));
 } finally { await env.cleanup(); }
});
