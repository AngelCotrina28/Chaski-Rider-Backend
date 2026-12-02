const test=require("node:test");
const assert=require("node:assert/strict");
const {initializeApp,deleteApp}=require("firebase-admin/app");
const {getFirestore}=require("firebase-admin/firestore");
const {arriveAtMerchant}=require("../rider-dispatch");
test("llegada dentro de 100 m y recuperación de respuesta perdida",async()=>{
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST);
  const app=initializeApp({projectId:"demo-chaski-arrival"});
  try {
    const db=getFirestore(app), uid="rider", orderId="pilot", offerId="offer";
    const merchant={latitude:-12,longitude:-77};
    const order=db.collection("foodDispatchReservations").doc(orderId);
    await order.set({owner:uid,offerId,ack:{lastEventSequence:4},event:{assignment:{id:"assignment",version:2}}});
    await db.collection("foodDispatchRiders").doc(uid).set({orderId,offerId,active:true,snapshot:{merchant}});
    await assert.rejects(arriveAtMerchant(db,uid,{latitude:-12.2,longitude:-77}),{status:422});
    let first;
    await assert.rejects(arriveAtMerchant(db,uid,merchant,async(path,event)=>{first=event;throw Error("timeout")}),/timeout/);
    assert.equal((await order.get()).get("arrivedAt"),undefined);
    await arriveAtMerchant(db,uid,merchant,async(path,event)=>{
      assert.deepEqual(event,first);
      assert.equal(event.eventType,"ARRIVED_AT_MERCHANT");
      assert.equal(event.eventSequence,5);
      assert.equal(event.rider,null);
      return {applied:true,orderId,eventId:event.eventId,lastEventSequence:5};
    });
    assert.ok((await order.get()).get("arrivedAt"));
    await arriveAtMerchant(db,uid,merchant,async()=>assert.fail("duplicado"));
  }finally{await deleteApp(app);}
});
