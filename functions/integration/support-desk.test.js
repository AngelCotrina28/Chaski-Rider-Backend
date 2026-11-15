const {test,before}=require('node:test'),assert=require('node:assert/strict');
const {initializeApp}=require('firebase-admin/app'),{getFirestore,Timestamp}=require('firebase-admin/firestore');
const {randomUUID}=require('node:crypto');
const {handleSupportDesk}=require('../support-desk-core');
let db,riderId,ticketId;const auth={uid:'support-operator',token:{supportOperator:true}};
before(async()=>{if(!process.env.FIRESTORE_EMULATOR_HOST)throw Error('Local emulator only');
 initializeApp({projectId:'demo-chaski-rider'});db=getFirestore();riderId=randomUUID();ticketId=randomUUID();
 await db.doc(`riders/${riderId}/supportTickets/${ticketId}`).set({topic:'CUSTOMER_UNREACHABLE',category:'ORDER',
 body:'El cliente no responde',status:'OPEN',createdAt:Timestamp.now(),order:{orderId:'order',orderStatus:'ON_THE_WAY',problemCategory:'CUSTOMER_UNREACHABLE'}});});
const invoke=data=>handleSupportDesk(db,{auth,data});
test('support access is separate from merchant and rider roles',async()=>{
 await assert.rejects(()=>handleSupportDesk(db,{data:{action:'list'}}),{code:'unauthenticated'});
 await assert.rejects(()=>handleSupportDesk(db,{auth:{uid:'merchant',token:{merchantChatOperator:true}},data:{action:'list'}}),{code:'permission-denied'});
 await assert.rejects(()=>invoke({action:'conversation',riderId:'../rider',ticketId}),{code:'invalid-argument'});
 await assert.rejects(()=>invoke({action:'list',channel:'CUSTOMER'}),{code:'invalid-argument'});
});
test('support reads context and replies persist once',async()=>{
 const rows=await invoke({action:'list'});assert.ok(rows.tickets.some(t=>t.id===ticketId));
 const data={action:'send',riderId,ticketId,messageId:randomUUID(),body:'Mantén el pedido activo mientras revisamos el caso'};
 await invoke(data);await invoke(data);
 const r=await invoke({action:'conversation',riderId,ticketId});assert.equal(r.messages.length,1);assert.equal(r.messages[0].sender,'SUPPORT');
 assert.equal(r.ticket.order.orderStatus,'ON_THE_WAY');
 await assert.rejects(()=>invoke({...data,body:'Otro texto'}),{code:'already-exists'});
});
test('closing preserves history blocks new replies and never changes the order',async()=>{
 await invoke({action:'close',riderId,ticketId});await invoke({action:'close',riderId,ticketId});
 await assert.rejects(()=>invoke({action:'send',riderId,ticketId,messageId:randomUUID(),body:'Demasiado tarde'}),{code:'failed-precondition'});
 const r=await invoke({action:'conversation',riderId,ticketId});assert.equal(r.ticket.status,'CLOSED');assert.equal(r.messages.length,1);
 assert.equal((await db.doc(`riders/${riderId}/deliveryRecords/order`).get()).exists,false);
});
