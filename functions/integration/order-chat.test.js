const {test,before,after}=require('node:test');
const fs=require('node:fs'),path=require('node:path');
const {initializeTestEnvironment,assertFails,assertSucceeds}=require('@firebase/rules-unit-testing');
const {doc,setDoc,getDoc,getDocs,collection,serverTimestamp,updateDoc,deleteDoc}=require('firebase/firestore');
let env;
before(async()=>{
  if(!process.env.FIRESTORE_EMULATOR_HOST)throw Error('Only local emulator');
  env=await initializeTestEnvironment({projectId:'demo-chaski-rider',firestore:{host:'127.0.0.1',port:8080,
    rules:fs.readFileSync(process.env.DELIVERY_RULES_PATH||path.join(__dirname,'../../firestore.rules'),'utf8')}});
});
after(async()=>{if(env)await env.cleanup()});
const base='riders/alice/deliveryRecords/chat-order';
const client=uid=>env.authenticatedContext(uid).firestore();
const target=(db,channel,id)=>doc(db,`${base}/chats/${channel}/messages/${id}`);
const message=(channel,extra={})=>({orderId:'chat-order',channel,senderId:'alice',senderRole:'RIDER',text:'Estoy en la entrada',createdAt:serverTimestamp(),...extra});
async function stage(status){await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),base),{status}));}
test('rider reads and sends only their own order conversations',async()=>{
  await stage('ACCEPTED');
  await assertSucceeds(setDoc(target(client('alice'),'MERCHANT','first'),message('MERCHANT')));
  await assertSucceeds(getDocs(collection(client('alice'),`${base}/chats/MERCHANT/messages`)));
  await assertFails(getDoc(target(client('bob'),'MERCHANT','first')));
  await assertFails(setDoc(target(client('bob'),'MERCHANT','other'),message('MERCHANT')));
});
test('sender identity and immutable messages prevent impersonation',async()=>{
  const db=client('alice');
  for(const patch of [{senderRole:'MERCHANT'},{senderRole:'CUSTOMER'},{senderId:'bob'},{orderId:'other'},{text:'   '},{text:'x'.repeat(2001)},{createdAt:new Date(0)}])
    await assertFails(setDoc(target(db,'MERCHANT','invalid'),message('MERCHANT',patch)));
  await assertFails(updateDoc(target(db,'MERCHANT','first'),{text:'Edited'}));
  await assertFails(deleteDoc(target(db,'MERCHANT','first')));
  await assertFails(setDoc(target(db,'SUPPORT','invalid'),message('SUPPORT')));
});
test('merchant closes at pickup, customer at delivery and history stays readable',async()=>{
  const db=client('alice');
  await stage('ON_THE_WAY');
  await assertFails(setDoc(target(db,'MERCHANT','late'),message('MERCHANT')));
  await assertSucceeds(setDoc(target(db,'CUSTOMER','valid'),message('CUSTOMER')));
  await stage('DELIVERED');
  await assertFails(setDoc(target(db,'CUSTOMER','late'),message('CUSTOMER')));
  await assertSucceeds(getDoc(target(db,'MERCHANT','first')));
  await assertSucceeds(getDoc(target(db,'CUSTOMER','valid')));
});
test('trusted incoming replies are readable without allowing rider to forge them',async()=>{
  await env.withSecurityRulesDisabled(async ctx=>setDoc(target(ctx.firestore(),'MERCHANT','reply'),
    message('MERCHANT',{senderId:'technical-merchant',senderRole:'MERCHANT',text:'El pedido está listo'})));
  await assertSucceeds(getDoc(target(client('alice'),'MERCHANT','reply')));
  await assertFails(getDoc(target(client('bob'),'MERCHANT','reply')));
});
