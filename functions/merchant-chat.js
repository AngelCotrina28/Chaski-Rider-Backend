"use strict";
const { onCall } = require("firebase-functions/v2/https");
const { getFirestore } = require("firebase-admin/firestore");
const { handleMerchantChat } = require("./merchant-chat-core");
exports.merchantChat = onCall({ region: "us-central1", maxInstances: 2, timeoutSeconds: 30, invoker: "public",
  cors: ["https://chaski-rider-establecimientos.web.app", "https://chaski-rider-establecimientos.firebaseapp.com",
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/] }, request => handleMerchantChat(getFirestore(), request));
