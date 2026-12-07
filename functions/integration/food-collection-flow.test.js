const test=require("node:test"), assert=require("node:assert/strict");
const {initializeApp,deleteApp}=require("firebase-admin/app");
const {getFirestore}=require("firebase-admin/firestore");
const {reportNotReady,arriveCustomer,deliver,track}=require("../rider-dispatch");
test("espera única y cobro único tras pérdida del acuse",async()=>{
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST);
  const app=initializeApp({projectId:"demo-chaski-cod"}), db=getFirestore(app);
  try {
    const orderId="a".repeat(64), uid="rider",offerId="f",point={latitude:-12,longitude:-77},assignment={id:"one",version:1};
    const driver=db.collection("foodDispatchRiders").doc(uid), order=db.collection("foodDispatchReservations").doc(orderId);
    await driver.set({active:true,orderId,offerId,snapshot:{merchant:{...point,name:"Local"},offer:{quote:{totalCents:1753,tipCents:0,stops:[{point}]}}}});
    await order.set({owner:uid,offerId,arrivalAck:{lastEventSequence:2},event:{assignment,occurredAt:new Date().toISOString()}});
    await reportNotReady(db,uid,point);
    const start=(await order.get()).get("waitStartedAt");
    await reportNotReady(db,uid,point);
    assert.equal((await order.get()).get("waitStartedAt"),start);
    await order.update({pickedUpAt:Date.now(),pickupEvent:{},pickupAck:{lastEventSequence:3}});
    await assert.rejects(reportNotReady(db,uid,point),{status:409});
    const body={...point,offerId:orderId,collection:{method:"YAPE",amountMinor:5082,currency:"PEN"}};
    const samples=[];
    const trackingSink=async(path,sample,method)=>{
      assert.equal(method,"PUT"); samples.push(sample);
      return {received:true,orderId,assignmentVersion:1,acceptedSequence:sample.sequence};
    };
    const location={...point,offerId:orderId,recordedAt:Date.now()-5000,accuracyMeters:10};
    await assert.rejects(track(db,"another",location,trackingSink),{status:409});
    await track(db,uid,location,trackingSink);
    await track(db,uid,location,trackingSink);
    await track(db,uid,{...location,latitude:-12.001,recordedAt:location.recordedAt+1000},trackingSink);
    await track(db,uid,location,trackingSink);
    assert.deepEqual(samples.map(s=>s.sequence),[1,1,2]);
    assert.deepEqual(samples[0],samples[1]);
    const calls=[];
    const send=async(path,e)=>{
      if(!e)return {order:{orderId,dispatch:{assignment},status:"IN_DELIVERY",payment:{method:"CASH_ON_DELIVERY",status:"PENDING"}}};
      calls.push(e);
      if(calls.length===2)throw Error("timeout");
      return {applied:true,eventId:e.eventId,orderId,lastEventSequence:e.eventSequence};
    };
    await assert.rejects(deliver(db,uid,{...body,latitude:-13},send),{status:412});
    await assert.rejects(deliver(db,uid,body,send),{status:409});
    await arriveCustomer(db,uid,body,send);
    await arriveCustomer(db,uid,body,send);
    assert.equal(calls.length,1);
    await assert.rejects(deliver(db,uid,body,send),/timeout/);
    await deliver(db,uid,body,send);await deliver(db,uid,body,send);
    assert.equal(calls.length,3);assert.deepEqual(calls[1],calls[2]);
    assert.deepEqual(calls[1].collection,body.collection);
    assert.equal(calls[0].eventType,"ARRIVED_AT_CUSTOMER");assert.equal(calls[1].eventType,"COMPLETED_SUCCESSFULLY");
    assert.equal((await driver.get()).get("active"),false);
    await assert.rejects(track(db,uid,location,trackingSink),{status:409});
    const history=await db.doc(`riders/${uid}/deliveryRecords/${orderId}`).get();
    assert.equal(history.get("totalCents"),1753);
    assert.equal(history.get("merchantName"),"Local");
  } finally {await deleteApp(app);}
});

