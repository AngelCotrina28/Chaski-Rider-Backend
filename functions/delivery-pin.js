const {onCall}=require('firebase-functions/v2/https'),{getFirestore}=require('firebase-admin/firestore');
const {handleDeliveryPin}=require('./delivery-pin-core');
exports.deliveryPin=onCall({region:'us-central1',maxInstances:2,timeoutSeconds:30,invoker:'public'},request=>handleDeliveryPin(getFirestore(),request));
