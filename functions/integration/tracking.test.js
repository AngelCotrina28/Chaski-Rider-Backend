const {test,before,after}=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const {initializeTestEnvironment,assertFails,assertSucceeds}=require('@firebase/rules-unit-testing');
const {doc,setDoc,getDoc,serverTimestamp,writeBatch}=require('firebase/firestore');
let env;
before(async()=>{
  if(!process.env.FIRESTORE_EMULATOR_HOST)throw Error('Only local emulator');
  env=await initializeTestEnvironment({projectId:'demo-chaski-rider',firestore:{host:'127.0.0.1',port:8080,
    rules:fs.readFileSync(process.env.DELIVERY_RULES_PATH || path.join(__dirname,'../../firestore.rules'),'utf8')}});
});
after(async()=>{if(env)await env.cleanup()});
const db=uid=>env.authenticatedContext(uid).firestore();
const order=(client,id)=>doc(client,`riders/alice/deliveryRecords/${id}`);
const current=(client,id)=>doc(client,`riders/alice/deliveryRecords/${id}/tracking/current`);
const position=(id,extra={})=>({orderId:id,riderId:'alice',latitude:-12,longitude:-77,accuracyMeters:10,
  recordedAt:Date.now(),updatedAt:serverTimestamp(),...extra});
const record=(id,status='ON_THE_WAY')=>({orderId:id,riderId:'alice',status,revision:1,merchantName:'Local',
  pickup:{latitude:-12,longitude:-77},destination:{latitude:-12.01,longitude:-77.01},acceptedAt:Date.now()-300,
  arrivedAt:status==='ACCEPTED'?null:Date.now()-200,pickedUpAt:status==='ACCEPTED'?null:Date.now()-100,deliveredAt:null,cancelledAt:null,updatedAt:serverTimestamp()});
test('tracking cannot be published before pickup or for another rider',async()=>{
  const own=db('alice'), other=db('bob');
  await assertSucceeds(setDoc(order(own,'before'),record('before','ACCEPTED')));
  await assertFails(setDoc(current(own,'before'),position('before')));
  await assertSucceeds(setDoc(order(own,'active'),record('active')));
  await assertFails(setDoc(current(other,'active'),position('active')));
  await assertSucceeds(setDoc(current(own,'active'),position('active')));
  await assertFails(getDoc(current(other,'active')));
});
test('stale inaccurate invalid or out-of-order locations are rejected',async()=>{
  const own=db('alice');
  await assertSucceeds(setDoc(order(own,'fresh'),record('fresh')));
  for(const patch of [{recordedAt:Date.now()-60000},{accuracyMeters:101},{latitude:91},{riderId:'bob'},{unexpected:true}])
    await assertFails(setDoc(current(own,'fresh'),position('fresh',patch)));
  const sample=position('fresh');
  await assertSucceeds(setDoc(current(own,'fresh'),sample));
  await assertFails(setDoc(current(own,'fresh'),{...sample,recordedAt:sample.recordedAt-1}));
});
test('finalization deletes live position atomically and rejects later updates',async()=>{
  const own=db('alice'), base=record('finish');
  await assertSucceeds(setDoc(order(own,'finish'),base));
  await assertSucceeds(setDoc(current(own,'finish'),position('finish')));
  const batch=writeBatch(own);
  batch.set(order(own,'finish'),{...base,status:'DELIVERED',revision:2,deliveredAt:Date.now(),updatedAt:serverTimestamp()});
  batch.delete(current(own,'finish'));
  await assertSucceeds(batch.commit());
  await assertFails(setDoc(current(own,'finish'),position('finish')));
});
