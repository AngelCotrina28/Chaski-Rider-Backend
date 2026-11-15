const {test,before}=require('node:test'),assert=require('node:assert/strict');
const {initializeApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore');
const {handleSupportAssistant}=require('../support-assistant-core');
const {handleCustomerAbsence}=require('../customer-absence-core');
let db,index=0;
before(()=>{if(!process.env.FIRESTORE_EMULATOR_HOST)throw Error('Emulator only');initializeApp({projectId:'demo-chaski-rider'});db=getFirestore();});
const text=answer=>({candidates:[{finishReason:'STOP',content:{role:'model',parts:[{text:answer}]}}]});
async function fixture(){
 const n=++index,uid=`assistant-${n}`,now=Date.UTC(2026,10,6+n,12),rider=db.doc(`riders/${uid}`),order=rider.collection('deliveryRecords').doc('one');
 await rider.set({status:'APPROVED',isEnabled:true});
 await order.set({orderId:'one',riderId:uid,status:'ON_THE_WAY',revision:3,merchantName:'Local',pickedUpAt:now-900000,
  earningsQuote:{totalCents:400},destination:{latitude:-12,longitude:-77}});
 await order.collection('customerContact').doc('protocol').set({arrivedAt:now-800000,firstCallAt:now-700000,secondCallAt:now-400000});
 return {uid,now,rider,order,call:(data,generate=async()=>text('Puedo orientarte con el pedido.'))=>handleSupportAssistant(db,
  {auth:{uid},data:{action:'send',orderId:'one',messageId:'m1',body:'¿Qué falta para resolver?',...data}},generate,()=>now)};
}
test('messages persist, retry is idempotent, and absence resolution closes the same conversation',async()=>{
 const f=await fixture();let calls=0;
 const generate=async()=>{calls++;return text('Los requisitos están cumplidos. Confirma si el cliente sigue ausente.');};
 const first=await f.call({},generate),again=await f.call({},generate);
 assert.equal(first.mode,'GEMINI');assert.equal(first.canResolve,true);assert.deepEqual(first,again);assert.equal(calls,1);
 const ticket=f.rider.collection('supportTickets').doc(first.ticketId);
 assert.equal((await ticket.collection('messages').get()).size,2);
 await handleCustomerAbsence(db,{auth:{uid:f.uid},data:{action:'resolve',orderId:'one'}},()=>f.now);
 assert.equal((await ticket.get()).get('status'),'CLOSED');assert.equal((await ticket.collection('messages').get()).size,3);
 assert.equal((await f.rider.collection('supportTickets').get()).size,1);
});
test('human handoff is durable, bypasses model, and blocks automatic resolution',async()=>{
 const f=await fixture();
 const out=await f.call({action:'human'},()=>{throw Error('must not call Gemini');});
 assert.equal(out.mode,'HUMAN_HANDOFF');assert.equal(out.canResolve,false);
 const next=await f.call({messageId:'m2',body:'Sigo esperando'},()=>{throw Error('must not call Gemini');});
 assert.equal(next.needsHuman,true);
 await assert.rejects(()=>handleCustomerAbsence(db,{auth:{uid:f.uid},data:{action:'resolve',orderId:'one'}},()=>f.now),{code:'failed-precondition'});
 assert.equal((await f.order.get()).get('status'),'ON_THE_WAY');
});
test('daily limit prevents model consumption but preserves deterministic support',async()=>{
 const f=await fixture();const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(f.now));
 await db.doc(`assistantUsage/${day}`).set({count:50});
 const out=await f.call({},()=>{throw Error('Quota exceeded');});
 assert.equal(out.mode,'DAILY_LIMIT');assert.equal(out.canResolve,true);assert.equal((await db.doc(`assistantUsage/${day}`).get()).get('count'),50);
});
test('provider failure creates an honest fallback and never changes the order',async()=>{
 const f=await fixture();const out=await f.call({},async()=>{throw Error('VERTEX_503');});
 assert.equal(out.mode,'PROVIDER_UNAVAILABLE');assert.equal((await f.order.get()).get('status'),'ON_THE_WAY');
});
test('auth, identity and immutable message content are checked',async()=>{
 const f=await fixture();await f.call({});
 await assert.rejects(()=>f.call({body:'Otro mensaje con mismo ID'}),{code:'already-exists'});
 await assert.rejects(()=>f.call({riderId:'other'}),{code:'invalid-argument'});
 await assert.rejects(()=>handleSupportAssistant(db,{data:{}},()=>{}),{code:'unauthenticated'});
 await assert.rejects(()=>f.call({orderId:'someone-else'}),{code:'not-found'});
});
test('missing quote never enables financial resolution',async()=>{
 const f=await fixture();await f.order.update({earningsQuote:null});
 assert.equal((await f.call({})).canResolve,false);
});
test('human handoff supersedes an in-flight model reply',async()=>{
 const f=await fixture();let release,start;
 const gate=new Promise(resolve=>{release=resolve;}),started=new Promise(resolve=>{start=resolve;});
 const pending=f.call({},async()=>{start();await gate;return text('Respuesta tardía');});
 await started;
 const human=await f.call({action:'human',messageId:'m2',body:'Quiero un asesor'});
 assert.equal(human.needsHuman,true);
 release();await assert.rejects(()=>pending,{code:'failed-precondition'});
 const messages=await f.rider.collection('supportTickets').doc(human.ticketId).collection('messages').get();
 assert.equal(messages.docs.some(m=>m.get('body')==='Respuesta tardía'),false);
});
test('emergency guidance never waits for Gemini and does not attach location',async()=>{
 const f=await fixture();const out=await f.call({body:'Tuve un accidente y estoy herido'},()=>{throw Error('Must not call model');});
 assert.equal(out.mode,'SAFETY_HANDOFF');assert.equal(out.needsHuman,true);
 const ticket=await f.rider.collection('supportTickets').doc(out.ticketId).get();
 assert.equal(ticket.get('priority'),'URGENT');assert.equal(ticket.get('location'),undefined);
 assert.equal((await f.order.get()).get('status'),'ON_THE_WAY');
});
