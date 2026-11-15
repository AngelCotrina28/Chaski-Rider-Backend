const {test,before,after}=require('node:test'),fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const {doc,setDoc,getDoc,updateDoc,serverTimestamp,writeBatch}=require('firebase/firestore');
let env;before(async()=>{if(!process.env.FIRESTORE_EMULATOR_HOST)throw Error('Local emulator only');
 env=await initializeTestEnvironment({projectId:'demo-chaski-rider',firestore:{host:'127.0.0.1',port:8080,rules:fs.readFileSync(process.env.SCOPED_RULES||path.join(__dirname,'../../firestore.rules'),'utf8')}});});
after(async()=>{await env?.cleanup();});
const event=(uid,id)=>({riderId:uid,orderId:id,category:'CUSTOMER_UNREACHABLE',description:'El cliente no responde en el destino',
 occurredAt:Date.now(),orderStatus:'ON_THE_WAY',cancelled:false,createdAt:serverTimestamp()});
test('incident is private immutable and requires an existing order',async()=>{
 const uid=randomUUID(),id=randomUUID(),db=env.authenticatedContext(uid).firestore(),p=`riders/${uid}/deliveryRecords/${id}`;
 await assertFails(setDoc(doc(db,p+'/incidents/orphan'),event(uid,id)));
 await env.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),p),{riderId:uid,status:'ON_THE_WAY'}));
 await assertSucceeds(setDoc(doc(db,p+'/incidents/one'),event(uid,id)));
 await assertSucceeds(getDoc(doc(db,p+'/incidents/one')));
 await assertFails(getDoc(doc(env.authenticatedContext('other').firestore(),p+'/incidents/one')));
 await assertFails(updateDoc(doc(db,p+'/incidents/one'),{description:'Replaced history'}));
 await assertFails(setDoc(doc(db,p+'/incidents/cancel'),{...event(uid,id),cancelled:true}));
});
test('cancellation event may sync atomically with cancelled record after offline work',async()=>{
 const uid=randomUUID(),id=randomUUID(),db=env.authenticatedContext(uid).firestore(),p=`riders/${uid}/deliveryRecords/${id}`;
 const batch=writeBatch(db);
 batch.set(doc(db,p),{riderId:uid,orderId:id,status:'CANCELLED',revision:1,merchantName:'Local',pickup:{latitude:0,longitude:0},destination:{latitude:0,longitude:0},acceptedAt:1000,arrivedAt:null,pickedUpAt:null,deliveredAt:null,cancelledAt:2000,updatedAt:serverTimestamp()});
 batch.set(doc(db,p+'/incidents/cancelled'),{...event(uid,id),category:'LOCAL_CLOSED',orderStatus:'ACCEPTED',cancelled:true});
 await assertSucceeds(batch.commit());
});
