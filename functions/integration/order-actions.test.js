const {test,before,after}=require('node:test'),fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const {doc,setDoc,getDoc,updateDoc,deleteDoc,serverTimestamp,writeBatch}=require('firebase/firestore');
let env;
before(async()=>{if(!process.env.FIRESTORE_EMULATOR_HOST)throw Error('Local emulator only');
 env=await initializeTestEnvironment({projectId:'demo-chaski-rider',firestore:{host:'127.0.0.1',port:8080,rules:fs.readFileSync(process.env.SCOPED_RULES||path.join(__dirname,'../../firestore.rules'),'utf8')}});});
after(async()=>env?.cleanup());
const action=(uid,id,revision=1)=>({actionId:`${id}_${revision}`,orderId:id,riderId:uid,revision,kind:'ACCEPTED',status:'ACCEPTED',waitStartedAt:null,createdAt:serverTimestamp()});
test('actions require own order and deterministic id and preserve immutable history',async()=>{
 const uid=randomUUID(),id=randomUUID(),db=env.authenticatedContext(uid).firestore(),p=`riders/${uid}/deliveryRecords/${id}`;
 await assertFails(setDoc(doc(db,p+`/actions/${id}_1`),action(uid,id)));
 await env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),p),{revision:1,riderId:uid}));
 await assertSucceeds(setDoc(doc(db,p+`/actions/${id}_1`),action(uid,id)));
 await assertFails(setDoc(doc(db,p+'/actions/duplicate'),{...action(uid,id),actionId:'duplicate'}));
 await assertFails(updateDoc(doc(db,p+`/actions/${id}_1`),{kind:'DELIVERED'}));
 await assertFails(deleteDoc(doc(db,p+`/actions/${id}_1`)));
 await assertFails(getDoc(doc(env.authenticatedContext('other').firestore(),p+`/actions/${id}_1`)));
 await assertFails(setDoc(doc(db,p+`/actions/${id}_2`),action(uid,id,2)));
});
test('record and action can upload in one transaction without granting profile writes',async()=>{
 const uid=randomUUID(),id=randomUUID(),db=env.authenticatedContext(uid).firestore(),p=`riders/${uid}/deliveryRecords/${id}`;
 const batch=writeBatch(db);
 batch.set(doc(db,p),{orderId:id,riderId:uid,status:'ACCEPTED',revision:1,merchantName:'Local',pickup:{latitude:0,longitude:0},destination:{latitude:0,longitude:0},acceptedAt:1000,arrivedAt:null,pickedUpAt:null,deliveredAt:null,cancelledAt:null,updatedAt:serverTimestamp()});
 batch.set(doc(db,p+`/actions/${id}_1`),action(uid,id));await assertSucceeds(batch.commit());
 await assertFails(setDoc(doc(db,`riders/${uid}`),{status:'APPROVED'}));
});
