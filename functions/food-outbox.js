"use strict";

const {randomUUID, createHash} = require("node:crypto");
const {isDeepStrictEqual} = require("node:util");

// Trusted caller supplies the sequence observed in Food when first importing the order.
async function enqueue(db, actionId, body, lastKnownSequence) {
  if (!/^[a-f0-9]{64}$/.test(body.orderId) || typeof actionId !== "string" || !actionId ||
      !Number.isSafeInteger(lastKnownSequence) || lastKnownSequence < 0 ||
      "eventId" in body || "eventSequence" in body) throw new Error("Invalid outbox input");
  const order = db.collection("foodOutbox").doc(body.orderId);
  const key = createHash("sha256").update(actionId).digest("hex");
  const action = order.collection("actions").doc(key);
  const eventId = randomUUID();
  return db.runTransaction(async tx => {
    const previous = await tx.get(action);
    if (previous.exists) {
      const {eventId, eventSequence, ...saved} = previous.get("event");
      if (!isDeepStrictEqual(saved, body)) throw new Error("Action already has different content");
      return previous.get("event");
    }
    const state = await tx.get(order);
    const sequence = (state.exists ? state.get("tail") : lastKnownSequence) + 1;
    const event = {...body, eventId, eventSequence: sequence};
    tx.create(action, {event});
    tx.create(order.collection("sequence").doc(String(sequence)), {action: key});
    tx.set(order, state.exists ? {tail: sequence} : {tail: sequence, acknowledged: lastKnownSequence}, {merge: true});
    return event;
  });
}

// At-least-once delivery: concurrent senders may repeat the identical head event.
async function sendNext(db, orderId, send) {
  const order = db.collection("foodOutbox").doc(orderId);
  const state = await order.get();
  if (!state.exists || state.get("acknowledged") >= state.get("tail")) return false;
  const sequence = state.get("acknowledged") + 1;
  const entry = await order.collection("sequence").doc(String(sequence)).get();
  const action = order.collection("actions").doc(entry.get("action"));
  const event = (await action.get()).get("event");
  const ack = await send(event);
  if (ack?.orderId !== orderId || ack.eventId !== event.eventId ||
      ack.applied !== true || ack.lastEventSequence !== sequence) throw new Error("Food acknowledgement mismatch");
  await db.runTransaction(async tx => {
    const latest = await tx.get(order);
    if (latest.get("acknowledged") >= sequence) return;
    tx.update(order, {acknowledged: sequence});
    tx.update(action, {ack});
  });
  return true;
}

module.exports = {enqueue, sendNext};
