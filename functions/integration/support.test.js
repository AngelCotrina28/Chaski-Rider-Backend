const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { initializeTestEnvironment, assertFails, assertSucceeds } = require("@firebase/rules-unit-testing");
const { doc, collection, setDoc, getDoc, getDocs, updateDoc, deleteDoc, serverTimestamp, runTransaction } = require("firebase/firestore");
let env;
before(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw Error("Only run against the local Firestore emulator");
  env = await initializeTestEnvironment({ projectId: "demo-chaski-rider", firestore: {
    host: "127.0.0.1", port: 8080, rules: fs.readFileSync(process.env.SCOPED_RULES || path.join(__dirname, "../../firestore.rules"), "utf8")
  } });
});
after(async () => { if (env) await env.cleanup(); });
const ticketPath = (uid, id) => `riders/${uid}/supportTickets/${id}`;
const payload = (extra = {}) => ({ topic: "LOCATION", category: "APP", body: "No se actualiza mi ubicacion",
  order: null, status: "OPEN", createdAt: serverTimestamp(), ...extra });
const message = (sender = "RIDER") => ({ sender, body: "Necesito mas informacion", createdAt: serverTimestamp() });

test("a rider creates and reads only their own tickets", async () => {
  const uid = randomUUID(), id = randomUUID();
  const own = env.authenticatedContext(uid).firestore();
  const other = env.authenticatedContext(randomUUID()).firestore();
  const anonymous = env.unauthenticatedContext().firestore();
  await assertSucceeds(setDoc(doc(own, ticketPath(uid, id)), payload()));
  await assertSucceeds(getDoc(doc(own, ticketPath(uid, id))));
  await assertSucceeds(getDocs(collection(own, `riders/${uid}/supportTickets`)));
  await assertFails(getDoc(doc(other, ticketPath(uid, id))));
  await assertFails(getDocs(collection(other, `riders/${uid}/supportTickets`)));
  await assertFails(setDoc(doc(other, ticketPath(uid, randomUUID())), payload()));
  await assertFails(getDoc(doc(anonymous, ticketPath(uid, id))));
});

test("riders cannot forge support messages or change ticket status or history", async () => {
  const uid = randomUUID(), id = randomUUID(), db = env.authenticatedContext(uid).firestore();
  const ref = doc(db, ticketPath(uid, id));
  await assertSucceeds(setDoc(ref, payload()));
  await assertFails(updateDoc(ref, { status: "CLOSED" }));
  await assertFails(updateDoc(ref, { body: "Una descripcion reemplazada" }));
  await assertFails(deleteDoc(ref));
  await assertFails(setDoc(doc(db, `${ticketPath(uid, id)}/messages/forged`), message("SUPPORT")));
  await assertFails(setDoc(doc(db, `${ticketPath(uid, id)}/messages/blank`), { ...message(), body: " \n\t " }));
  const msg = doc(db, `${ticketPath(uid, id)}/messages/own`);
  await assertSucceeds(setDoc(msg, message()));
  await assertFails(updateDoc(msg, { body: "Mensaje modificado" }));
  await assertFails(deleteDoc(msg));
});

test("manual support replies are visible only to the owner and closed tickets reject new replies", async () => {
  const uid = randomUUID(), id = randomUUID(), db = env.authenticatedContext(uid).firestore();
  await setDoc(doc(db, ticketPath(uid, id)), payload());
  await env.withSecurityRulesDisabled(async context => {
    const admin = context.firestore();
    await setDoc(doc(admin, `${ticketPath(uid, id)}/messages/support-1`), message("SUPPORT"));
    await updateDoc(doc(admin, ticketPath(uid, id)), { status: "CLOSED" });
  });
  const reply = await assertSucceeds(getDoc(doc(db, `${ticketPath(uid, id)}/messages/support-1`)));
  assert.equal(reply.data().sender, "SUPPORT");
  await assertFails(getDoc(doc(env.authenticatedContext("intruder").firestore(), `${ticketPath(uid, id)}/messages/support-1`)));
  await assertFails(setDoc(doc(db, `${ticketPath(uid, id)}/messages/new`), message()));
  assert.equal((await getDoc(doc(db, ticketPath(uid, id)))).data().status, "CLOSED");
});

test("invalid topics, forged timestamps and oversized or unexpected fields are rejected", async () => {
  const uid = randomUUID(), db = env.authenticatedContext(uid).firestore();
  for (const extra of [{ status: "CLOSED" }, { topic: "UNKNOWN" }, { category: "ORDER" },
    { body: "short" }, { body: " \n\t ".repeat(10) }, { body: "x".repeat(2001) }, { createdAt: new Date(0) }, { approval: true }]) {
    await assertFails(setDoc(doc(db, ticketPath(uid, randomUUID())), payload(extra)));
  }
  await assertFails(setDoc(doc(db, `riders/${uid}/supportTickets/missing/messages/orphan`), message()));
  await assertSucceeds(setDoc(doc(db, ticketPath(uid, randomUUID())), payload({ body: "Primera linea\nSegunda linea" })));
});

test("order context is validated and does not allow editing the rider profile", async () => {
  const uid = randomUUID(), db = env.authenticatedContext(uid).firestore();
  const order = { orderId: "PV-1-2", merchantName: "Local", pickupAddress: "Recojo", deliveryAddress: "Entrega", pickedUp: true, problemId: "incident-1" };
  await assertSucceeds(setDoc(doc(db, ticketPath(uid, randomUUID())), payload({ topic: "CUSTOMER_UNREACHABLE", category: "ORDER", order })));
  await assertFails(setDoc(doc(db, ticketPath(uid, randomUUID())), payload({ order })));
  await assertFails(setDoc(doc(db, ticketPath(uid, randomUUID())), payload({ topic: "ORDER_OTHER", category: "ORDER", order: { ...order, pickedUp: "true" } })));
  await assertFails(setDoc(doc(db, `riders/${uid}`), { status: "APPROVED" }));
});

test("retrying creation with the same stable id creates only one ticket", async () => {
  const uid = randomUUID(), id = randomUUID(), db = env.authenticatedContext(uid).firestore();
  const ref = doc(db, ticketPath(uid, id));
  const create = () => runTransaction(db, async transaction => {
    const existing = await transaction.get(ref);
    if (!existing.exists()) transaction.set(ref, payload());
    return id;
  });
  assert.equal(await create(), id);
  assert.equal(await create(), id);
  assert.equal((await getDocs(collection(db, `riders/${uid}/supportTickets`))).size, 1);
});

test('context preserves exact stage and original incident category; emergency priority and location are constrained',async()=>{
  const uid=randomUUID(),db=env.authenticatedContext(uid).firestore();
  const order={orderId:'order-1',merchantName:'Local',pickupAddress:'Recojo',deliveryAddress:'Entrega',pickedUp:true,
    problemId:'incident-1',orderStatus:'ON_THE_WAY',problemCategory:'VEHICLE_PROBLEM'};
  await assertSucceeds(setDoc(doc(db,ticketPath(uid,randomUUID())),payload({topic:'ORDER_OTHER',category:'ORDER',order,priority:'NORMAL',location:null})));
  const emergency=payload({topic:'EMERGENCY',category:'SAFETY',order,priority:'URGENT',location:{latitude:-12.04,longitude:-77.03,capturedAt:Date.now()}});
  await assertSucceeds(setDoc(doc(db,ticketPath(uid,randomUUID())),emergency));
  await assertFails(setDoc(doc(db,ticketPath(uid,randomUUID())),{...emergency,priority:'NORMAL'}));
  await assertFails(setDoc(doc(db,ticketPath(uid,randomUUID())),{...emergency,location:{latitude:91,longitude:0,capturedAt:Date.now()}}));
  await assertFails(setDoc(doc(db,ticketPath(uid,randomUUID())),payload({location:emergency.location})));
});
