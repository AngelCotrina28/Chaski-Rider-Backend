const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {initializeTestEnvironment,assertFails,assertSucceeds}=require('@firebase/rules-unit-testing');
const {doc,setDoc,getDoc,serverTimestamp,deleteDoc}=require('firebase/firestore');
let env;
before(async()=>{
  if(!process.env.FIRESTORE_EMULATOR_HOST) throw Error('Only local emulator');
  env=await initializeTestEnvironment({projectId:'demo-chaski-rider',firestore:{host:'127.0.0.1',port:8080,
    rules:fs.readFileSync(process.env.DELIVERY_RULES_PATH || path.join(__dirname,'../../firestore.rules'),'utf8')}});
});
after(async()=>{if(env)await env.cleanup()});
const payload=(extra={})=>({orderId:'order-1',riderId:'alice',status:'ACCEPTED',revision:1,merchantName:'Local',
  pickup:{latitude:-12,longitude:-77},destination:{latitude:-12.01,longitude:-77.01},
  acceptedAt:1000,arrivedAt:null,pickedUpAt:null,deliveredAt:null,cancelledAt:null,updatedAt:serverTimestamp(),...extra});
const ref=(uid='alice',owner='alice',id='order-1')=>doc(env.authenticatedContext(uid).firestore(),`riders/${owner}/deliveryRecords/${id}`);
test('records belong only to their rider and cannot contain tracking fields',async()=>{
  await assertSucceeds(setDoc(ref(),payload()));
  await assertSucceeds(getDoc(ref()));
  await assertFails(getDoc(ref('bob')));
  await assertFails(setDoc(ref('bob'),payload()));
  await assertFails(setDoc(ref(),payload({riderId:'bob',revision:2})));
  await assertFails(setDoc(ref(),payload({revision:2,latitude:-12})));
  await assertFails(deleteDoc(ref()));
});
test('revision and delivery stages never go backwards',async()=>{
  await assertSucceeds(setDoc(ref(),payload({revision:2,status:'AT_MERCHANT',arrivedAt:2000})));
  await assertFails(setDoc(ref(),payload()));
  await assertFails(setDoc(ref(),payload({revision:3})));
  await assertSucceeds(setDoc(ref(),payload({revision:3,status:'ON_THE_WAY',arrivedAt:2000,pickedUpAt:3000})));
  await assertFails(setDoc(ref(),payload({revision:4,status:'CANCELLED',arrivedAt:2000,cancelledAt:4000})));
  await assertSucceeds(setDoc(ref(),payload({revision:4,status:'DELIVERED',arrivedAt:2000,pickedUpAt:3000,deliveredAt:4000})));
});
test('offline final state can create its record without inventing intermediate acknowledgements',async()=>{
  const data=payload({orderId:'offline',revision:4,status:'DELIVERED',arrivedAt:2000,pickedUpAt:3000,deliveredAt:4000});
  await assertSucceeds(setDoc(ref('alice','alice','offline'),data));
  const snap=await getDoc(ref('alice','alice','offline'));
  assert.equal(snap.data().status,'DELIVERED');
  await assertFails(setDoc(ref('alice','alice','invalid'),payload({orderId:'invalid',status:'DELIVERED'})));
  await assertFails(setDoc(ref('alice','alice','bad-point'),payload({orderId:'bad-point',pickup:{latitude:91,longitude:0}})));
});
