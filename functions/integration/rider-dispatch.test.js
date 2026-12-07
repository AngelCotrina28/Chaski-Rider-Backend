const {test}=require("node:test");
const assert=require("node:assert/strict");
const {initializeApp,deleteApp}=require("firebase-admin/app");
const {getFirestore}=require("firebase-admin/firestore");
const {reserve,decision}=require("../rider-dispatch");
test("oferta exclusiva al más cercano disponible, rechazo y aceptación idempotente",async()=>{
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST);
  const app=initializeApp({projectId:"demo-chaski-dispatch"});
  const db=getFirestore(app);
  try {
    const orderId="a".repeat(64);
    const o={orderId,merchant:{latitude:-12,longitude:-77,name:"Local",address:"A"},customer:{latitude:-12.04,longitude:-77.01,address:"B"},amounts:{tipMinor:0}};
    const drivers=db.collection("foodDispatchRiders");
    for(const [id,lat,available] of [["far",-12.06,true],["near",-12.01,true],["offline",-12,false]]) {
      await db.collection("riders").doc(id).set({name:id,status:"APPROVED",vehicleType:"MOTORCYCLE",profilePhotoPath:"photo",isAvailable:available});
      await drivers.doc(id).set({latitude:lat,longitude:-77,seen:Date.now()});
    }
    const lock=db.collection("foodDispatchReservations").doc(orderId);
    await lock.set({firstSeen:0});
    await Promise.all([reserve(db,o),reserve(db,o)]);
    let s=(await lock.get()).data();
    assert.equal(s.owner,"near");
    await assert.rejects(decision(db,"far","accept",s.offerId));
    await decision(db,"near","reject",s.offerId);
    await reserve(db,o);
    s=(await lock.get()).data();
    assert.equal(s.owner,"far");
    await decision(db,"far","accept",s.offerId);
    const original=(await lock.get()).get("event");
    await decision(db,"far","accept",s.offerId);
    assert.deepEqual((await lock.get()).get("event"),original);
  } finally {await deleteApp(app);}
});

test("una pausa de varios dias no se suma al tiempo conectado", async () => {
  const app = initializeApp({projectId:"demo-chaski-cod"}, "connection-test");
  try {
    const db = getFirestore(app);
    const ref = db.doc("riders/connection-test");
    const {recordConnection} = require("../rider-dispatch");
    const start = 1000000;
    await ref.set({isAvailable:true, status:"APPROVED", connectionStartedAt:1});
    for (const time of [start, start+60000, start+4*86400000]) {
      await recordConnection(db, ref, (await ref.get()).data(), time);
    }
    const entries = await ref.collection("connectionSessions").get();
    assert.deepEqual(entries.docs.map(doc => doc.data()),
      [{startedAt:start, endedAt:start+60000, verified:true}]);
    assert.equal((await ref.get()).get("verifiedConnectionStartedAt"), start+4*86400000);
  } finally {
    await deleteApp(app);
  }
});
