"use strict";

const {isDeepStrictEqual} = require("node:util");

function incidentDetails(input, event, ack) {
  if (event?.eventId !== input.eventId || event?.orderId !== input.orderId) throw Error("El evento no corresponde al pedido");
  if (!Number.isSafeInteger(input.receivedMinor) || input.receivedMinor <= 0 ||
      !Number.isSafeInteger(input.expectedMinor) || input.expectedMinor < 0 ||
      !["CASH", "YAPE", "PLIN"].includes(input.method) ||
      typeof input.evidenceRef !== "string" || !input.evidenceRef.trim()) throw Error("Revisa los importes, el método y la referencia de evidencia");
  const failed = event.eventType === "COMPLETED_UNSUCCESSFULLY" && event.collection === null;
  const review = ack?.collectionReview;
  if (!failed && !(event.eventType === "COMPLETED_SUCCESSFULLY" && ack?.collectionStatus === "DISCREPANCY" &&
      review?.declaredMinor === input.receivedMinor && review.expectedMinor === input.expectedMinor &&
      review.method === input.method && input.receivedMinor > input.expectedMinor)) throw Error("Falta una entrega fallida o una discrepancia por exceso confirmada por Food");
  return {orderId: input.orderId, eventId: input.eventId, type: failed ? "FAILED_WITH_MONEY" : "OVERPAYMENT",
    expectedMinor: input.expectedMinor, receivedMinor: input.receivedMinor, method: input.method,
    currency: "PEN", evidenceRef: input.evidenceRef.trim()};
}

async function register(db, input) {
  if (!/^[a-f0-9]{64}$/.test(input.orderId) || !/^[a-zA-Z0-9_-]{1,128}$/.test(input.eventId)) throw Error("Identificadores inválidos");
  const actions = db.collection("foodOutbox").doc(input.orderId).collection("actions");
  const incident = db.collection("foodCollectionIncidents").doc(input.orderId).collection("events").doc(input.eventId);
  return db.runTransaction(async tx => {
    const match = await tx.get(actions.where("event.eventId", "==", input.eventId).limit(1));
    if (match.empty) throw Error("No existe el evento en la cola de Rider");
    const action = match.docs[0].data();
    const details = incidentDetails(input, action.event, action.ack);
    const previous = await tx.get(incident);
    if (previous.exists) {
      if (!isDeepStrictEqual(previous.get("details"), details)) throw Error("La incidencia ya existe con otros datos");
      return "Incidencia ya registrada";
    }
    tx.create(incident, {details, status: "PENDING_RECONCILIATION", createdAt: new Date()});
    return "Incidencia registrada";
  });
}

if (require.main === module) {
  (async () => {
    const {readFileSync} = require("node:fs");
    const {initializeApp} = require("firebase-admin/app");
    const {getFirestore} = require("firebase-admin/firestore");
    const [projectId, filename] = process.argv.slice(2);
    if (!projectId || !filename) throw Error("Uso: node food-collection-incident.js PROYECTO incidencia.json");
    const input = JSON.parse(readFileSync(filename, "utf8"));
    console.log(await register(getFirestore(initializeApp({projectId})), input));
  })().catch(error => { console.error(error.message); process.exitCode = 1; });
}
module.exports = {incidentDetails, register};
