"use strict";
const { HttpsError } = require("firebase-functions/v2/https");
const { FieldValue } = require("firebase-admin/firestore");

function identifier(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_.:-]{1,128}$/.test(value))
    throw new HttpsError("invalid-argument", "Referencia de pedido no válida");
  return value;
}
function timestamp(value) { return value?.toMillis?.() ?? null; }
function summary(doc) {
  const d = doc.data();
  return { orderId: doc.id, riderId: doc.ref.parent.parent.id, merchantName: d.merchantName || "Establecimiento",
    status: d.status, updatedAt: timestamp(d.updatedAt), acceptedAt: d.acceptedAt ?? null };
}
async function handleMerchantChat(db, request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Inicia sesión con Google");
  if (request.auth.token.merchantChatOperator !== true)
    throw new HttpsError("permission-denied", "Esta cuenta no está habilitada para atender establecimientos");
  const input = request.data || {};
  if (!input || typeof input !== "object" || Array.isArray(input) || !["list", "conversation", "send"].includes(input.action))
    throw new HttpsError("invalid-argument", "Operación no válida");
  const allowed = input.action === "list" ? ["action"] : input.action === "conversation" ? ["action", "riderId", "orderId"]
    : ["action", "riderId", "orderId", "messageId", "text"];
  if (Object.keys(input).some(key => !allowed.includes(key))) throw new HttpsError("invalid-argument", "Campos no permitidos");
  if (input.action === "list") {
    const result = await db.collectionGroup("deliveryRecords").orderBy("updatedAt", "desc").limit(31).get();
    return { orders: result.docs.slice(0, 30).map(summary), hasMore: result.size > 30 };
  }
  const riderId = identifier(input.riderId), orderId = identifier(input.orderId);
  const ref = db.collection("riders").doc(riderId).collection("deliveryRecords").doc(orderId);
  const messages = ref.collection("chats").doc("MERCHANT").collection("messages");
  if (input.action === "conversation") {
    const order = await ref.get();
    if (!order.exists) throw new HttpsError("not-found", "El pedido ya no está disponible");
    const result = await messages.orderBy("createdAt", "desc").limit(100).get();
    return { order: summary(order), messages: result.docs.reverse().map(doc => {
      const m = doc.data();
      return { id: doc.id, senderRole: m.senderRole, text: m.text, createdAt: timestamp(m.createdAt) };
    }), hasMore: result.size === 100 };
  }
  const id = identifier(input.messageId);
  if (typeof input.text !== "string" || input.text.trim().length < 1 || input.text.trim().length > 2000)
    throw new HttpsError("invalid-argument", "Escribe entre 1 y 2000 caracteres");
  const text = input.text.trim();
  await db.runTransaction(async tx => {
    const order = await tx.get(ref);
    const message = messages.doc(id);
    const old = await tx.get(message);
    if (!order.exists) throw new HttpsError("not-found", "Pedido no encontrado");
    if (old.exists) {
      if (old.get("senderId") !== request.auth.uid || old.get("senderRole") !== "MERCHANT" || old.get("text") !== text)
        throw new HttpsError("already-exists", "Ese mensaje ya existe con otro contenido");
      return;
    }
    if (!["ACCEPTED", "AT_MERCHANT"].includes(order.get("status")))
      throw new HttpsError("failed-precondition", "El recojo terminó. La conversación está en lectura");
    tx.create(message, { orderId: ref.id, channel: "MERCHANT", senderId: request.auth.uid,
      senderRole: "MERCHANT", text, createdAt: FieldValue.serverTimestamp() });
  });
  return { ok: true };
}
module.exports = { handleMerchantChat, identifier, summary };
