const test = require("node:test");
const assert = require("node:assert/strict");
const {randomBytes} = require("node:crypto");
const {initializeApp, deleteApp} = require("firebase-admin/app");
const {getFirestore} = require("firebase-admin/firestore");
const {enqueue} = require("../food-outbox");
const {register} = require("../food-collection-incident");

test("dos operadores registran una sola incidencia para una entrega fallida", async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST);
  const app = initializeApp({projectId:"demo-chaski-outbox"}, "incidents");
  try {
    const db = getFirestore(app);
    const orderId = randomBytes(32).toString("hex");
    const {eventId} = await enqueue(db, "finish", {orderId,eventType:"COMPLETED_UNSUCCESSFULLY",collection:null}, 0);
    const input = {orderId,eventId,receivedMinor:1300,expectedMinor:1500,method:"PLIN",evidenceRef:"ticket-prueba"};
    const results = await Promise.all([register(db,input),register(db,input)]);
    assert.deepEqual(results.sort(), ["Incidencia registrada","Incidencia ya registrada"]);
    await assert.rejects(register(db,{...input,receivedMinor:1400}),/otros datos/);
  } finally { await deleteApp(app); }
});
