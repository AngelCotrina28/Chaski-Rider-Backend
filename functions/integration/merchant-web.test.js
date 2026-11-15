const {test,before}=require('node:test');
const assert=require('node:assert/strict');
const {initializeApp}=require('firebase-admin/app');
const {getFirestore,Timestamp}=require('firebase-admin/firestore');
const {randomUUID}=require('node:crypto');
const {handleMerchantChat}=require('../merchant-chat-core');
let db,orderId,riderId;
const auth={uid:'operator',token:{merchantChatOperator:true}};
before(async()=>{
  if(!process.env.FIRESTORE_EMULATOR_HOST)throw Error('Only local emulator');
  initializeApp({projectId:'demo-chaski-rider'});db=getFirestore();orderId=randomUUID();riderId=randomUUID();
  await db.doc(`riders/${riderId}/deliveryRecords/${orderId}`).set({merchantName:'Local seguro',status:'ACCEPTED',updatedAt:Timestamp.now(),
    pickup:{latitude:1},bankInfo:{cci:'private'},acceptedAt:1000});
});
const invoke=data=>handleMerchantChat(db,{auth,data});
test('operator lists sanitized orders and receives only merchant channel',async()=>{
  const result=await invoke({action:'list'});
  const row=result.orders.find(o=>o.orderId===orderId);
  assert.equal(row.merchantName,'Local seguro');assert.equal(row.pickup,undefined);assert.equal(row.bankInfo,undefined);
  await db.doc(`riders/${riderId}/deliveryRecords/${orderId}/chats/CUSTOMER/messages/private`).set({text:'Do not expose',createdAt:Timestamp.now()});
  const conversation=await invoke({action:'conversation',riderId,orderId});
  assert.equal(conversation.messages.length,0);
});
test('merchant replies are real persistent messages and retry is idempotent',async()=>{
  const data={action:'send',riderId,orderId,messageId:randomUUID(),text:'El pedido está listo'};
  await invoke(data);await invoke(data);
  const result=await invoke({action:'conversation',riderId,orderId});
  assert.equal(result.messages.length,1);assert.equal(result.messages[0].senderRole,'MERCHANT');
  await assert.rejects(()=>invoke({...data,text:'Other content'}),{code:'already-exists'});
});
test('server refuses sending after pickup but keeps history readable',async()=>{
  await db.doc(`riders/${riderId}/deliveryRecords/${orderId}`).update({status:'ON_THE_WAY'});
  await assert.rejects(()=>invoke({action:'send',riderId,orderId,messageId:randomUUID(),text:'Too late'}),{code:'failed-precondition'});
  const result=await invoke({action:'conversation',riderId,orderId});
  assert.equal(result.messages.length,1);assert.equal(result.order.status,'ON_THE_WAY');
});
