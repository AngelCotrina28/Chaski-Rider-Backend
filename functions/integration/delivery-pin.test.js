const {test,before}=require('node:test'),assert=require('node:assert/strict');
const {initializeApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore');
const {handleDeliveryPin}=require('../delivery-pin-core');
let db;before(async()=>{if(!process.env.FIRESTORE_EMULATOR_HOST)throw Error('Local emulator only');initializeApp({projectId:'demo-chaski-rider'});db=getFirestore();});
const call=(uid,data)=>handleDeliveryPin(db,{auth:{uid},data});
test('prepare is idempotent and never returns the secret to Rider',async()=>{
 await db.doc('riders/pin-test/deliveryRecords/paid').set({paidByCustomer:true,status:'ON_THE_WAY'});
 const response=await call('pin-test',{action:'prepare',orderId:'paid'});assert.deepEqual(response,{required:true});
 const secret=db.doc('deliveryPins/pin-test_paid'),first=(await secret.get()).get('pin');assert.match(first,/^[0-9]{4}$/);
 await call('pin-test',{action:'prepare',orderId:'paid'});assert.equal((await secret.get()).get('pin'),first);
 await assert.rejects(()=>call('stranger',{action:'prepare',orderId:'paid'}));
});
test('wrong code does not verify; correct code does, and attempts are limited',async()=>{
 const ref=db.doc('deliveryPins/pin-test_paid'),code=(await ref.get()).get('pin'),wrong=code==='0000'?'0001':'0000';
 await assert.rejects(()=>call('pin-test',{action:'verify',orderId:'paid',pin:wrong}),{code:'permission-denied'});
 assert.equal((await ref.get()).get('verified'),false);
 await call('pin-test',{action:'verify',orderId:'paid',pin:code});assert.equal((await ref.get()).get('verified'),true);
 await ref.update({verified:false,attempts:4});
 await assert.rejects(()=>call('pin-test',{action:'verify',orderId:'paid',pin:wrong}));
 await assert.rejects(()=>call('pin-test',{action:'verify',orderId:'paid',pin:code}),{code:'resource-exhausted'});
});
test('unpaid orders require no PIN and invalid input or anonymous users fail',async()=>{
 await db.doc('riders/pin-test/deliveryRecords/unpaid').set({paidByCustomer:false,status:'ON_THE_WAY'});
 assert.deepEqual(await call('pin-test',{action:'prepare',orderId:'unpaid'}),{required:false});
 await assert.rejects(()=>handleDeliveryPin(db,{data:{action:'prepare',orderId:'paid'}}),{code:'unauthenticated'});
 await assert.rejects(()=>call('pin-test',{action:'verify',orderId:'paid',pin:'123'}),{code:'invalid-argument'});
});
test('published candidate rules protect secret and require server verification only for paid orders',async()=>{
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
 const {initializeTestEnvironment,assertFails,assertSucceeds}=require('@firebase/rules-unit-testing');
 const {doc,setDoc,getDoc,updateDoc,serverTimestamp}=require('firebase/firestore');
 const env=await initializeTestEnvironment({projectId:'demo-chaski-rider',firestore:{host:'127.0.0.1',port:8080,rules:fs.readFileSync(path.resolve(__dirname,'../../firestore.rules'),'utf8')}});
 try{
  const client=env.authenticatedContext('enforced').firestore();
  const base={riderId:'enforced',status:'ON_THE_WAY',revision:1,merchantName:'Local',pickup:{latitude:0,longitude:0},destination:{latitude:0,longitude:0},acceptedAt:1000,arrivedAt:2000,pickedUpAt:3000,deliveredAt:null,cancelledAt:null,updatedAt:serverTimestamp()};
  const paid=doc(client,'riders/enforced/deliveryRecords/paid');
  await assertSucceeds(setDoc(paid,{...base,orderId:'paid',paidByCustomer:true}));
  await assertFails(getDoc(doc(client,'deliveryPins/enforced_paid')));
  await assertFails(updateDoc(paid,{paidByCustomer:false,revision:2,updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(paid,{status:'DELIVERED',revision:2,deliveredAt:4000,updatedAt:serverTimestamp()}));
  await db.doc('deliveryPins/enforced_paid').set({verified:true});
  await assertSucceeds(updateDoc(paid,{status:'DELIVERED',revision:2,deliveredAt:4000,updatedAt:serverTimestamp()}));
  const unpaid=doc(client,'riders/enforced/deliveryRecords/unpaid');
  await assertSucceeds(setDoc(unpaid,{...base,orderId:'unpaid'}));
  await assertSucceeds(updateDoc(unpaid,{status:'DELIVERED',revision:2,deliveredAt:4000,updatedAt:serverTimestamp()}));
 }finally{await env.cleanup();}
});
