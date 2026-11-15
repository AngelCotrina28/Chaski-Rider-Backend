const {test,before,after}=require('node:test'),fs=require('node:fs');
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const {doc,setDoc}=require('firebase/firestore');
const {ref,uploadBytes,getMetadata}=require('firebase/storage');
let env;
before(async()=>{if(!process.env.FIREBASE_STORAGE_EMULATOR_HOST||!process.env.FIRESTORE_EMULATOR_HOST)throw Error('Local emulators only');
 env=await initializeTestEnvironment({projectId:'demo-chaski-rider',firestore:{host:'127.0.0.1',port:8080},storage:{host:'127.0.0.1',port:9199,rules:fs.readFileSync('storage.rules','utf8')}});
 await env.withSecurityRulesDisabled(async c=>{
  await setDoc(doc(c.firestore(),'riders/alice'),{status:'INCOMPLETE',isEnabled:true});
  await setDoc(doc(c.firestore(),'riders/alice/deliveryRecords/order'),{status:'ON_THE_WAY'});
 });
});
after(async()=>env?.cleanup());
const image=new Uint8Array(20),jpeg={contentType:'image/jpeg'};
test('anonymous and other riders cannot read or overwrite evidence',async()=>{
 const path='riders/alice/orders/order/evidence_100.jpg';
 await assertSucceeds(uploadBytes(ref(env.authenticatedContext('alice').storage(),path),image,jpeg));
 await assertFails(getMetadata(ref(env.unauthenticatedContext().storage(),path)));
 await assertFails(getMetadata(ref(env.authenticatedContext('bob').storage(),path)));
 await assertFails(uploadBytes(ref(env.unauthenticatedContext().storage(),'public.jpg'),image,jpeg));
 await assertFails(uploadBytes(ref(env.authenticatedContext('alice').storage(),path),image,jpeg));
});
test('legitimate documents keep owner and reviewer reads',async()=>{
 const path='riders/alice/documents/dniFront/12345678-1234-1234-1234-123456789abc';
 await assertSucceeds(uploadBytes(ref(env.authenticatedContext('alice').storage(),path),image,jpeg));
 await assertSucceeds(getMetadata(ref(env.authenticatedContext('reviewer',{riderReviewer:true}).storage(),path)));
 await assertFails(getMetadata(ref(env.authenticatedContext('bob').storage(),path)));
});
test('arbitrary folders and non image evidence are denied',async()=>{
 const storage=env.authenticatedContext('alice').storage();
 await assertFails(uploadBytes(ref(storage,'elsewhere/x.jpg'),image,jpeg));
 await assertFails(uploadBytes(ref(storage,'riders/alice/orders/missing/evidence_1.jpg'),image,jpeg));
 await assertFails(uploadBytes(ref(storage,'riders/alice/orders/order/evidence_2.jpg'),image,{contentType:'text/plain'}));
});
