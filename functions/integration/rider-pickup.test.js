const test = require("node:test");
const assert = require("node:assert/strict");
const {initializeApp, deleteApp} = require("firebase-admin/app");
const {getFirestore} = require("firebase-admin/firestore");
const {pickup,pickupInfo} = require("../rider-dispatch");

test("PIN privado por asignación, bloqueo y recuperación del recojo", async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST);
  const app = initializeApp({projectId:"demo-chaski-pickup"});
  try {
    const db = getFirestore(app), uid="rider", orderId="test", assignment={id:"a",version:2};
    const merchant={latitude:-12,longitude:-77};
    const o={orderId,status:"READY_FOR_PICKUP",dispatch:{assignment,rider:{id:uid}},pickupCode:"0123"};
    const detail={contractVersion:1,order:o};
    assert.equal(pickupInfo(detail,uid,orderId,assignment).pickupCode,"0123");
    assert.throws(()=>pickupInfo(detail,"other",orderId,assignment));
    o.pickupLock={reason:"MAX_ATTEMPTS"};
    assert.equal(pickupInfo(detail,uid,orderId,assignment).pickupCode,null);
    o.pickupLock=null;
    const ref=db.collection("foodDispatchReservations").doc(orderId);
    await ref.set({owner:uid,offerId:"f",event:{assignment},arrivalAck:{lastEventSequence:2}});
    await db.collection("foodDispatchRiders").doc(uid).set({active:true,orderId,offerId:"f",snapshot:{merchant}});
    o.pickupVerification={assignmentId:"a",assignmentVersion:1};
    await assert.rejects(pickup(db,uid,merchant,async()=>detail),{status:409});
    o.pickupVerification.assignmentVersion=2;
    await assert.rejects(pickup(db,uid,{...merchant,latitude:-13}),{status:412});
    let first;
    await assert.rejects(pickup(db,uid,merchant,async(path,event)=>{
      if(!event)return detail;
      first=event;
      throw Error("timeout");
    }),/timeout/);
    await pickup(db,uid,merchant,async(path,event)=>{
      assert.deepEqual(event,first);
      assert.equal(event.eventSequence,3);
      assert.equal(event.eventType,"PICKED_UP");
      assert.equal(event.rider,null);
      return {orderId,eventId:event.eventId,lastEventSequence:3,applied:true};
    });
    assert.ok((await ref.get()).get("pickedUpAt"));
    await pickup(db,uid,merchant,()=>assert.fail("duplicado"));
  } finally {await deleteApp(app);}
});
