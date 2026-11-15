const {onCall}=require('firebase-functions/v2/https');
const {getFirestore}=require('firebase-admin/firestore');
const {handleSupportDesk}=require('./support-desk-core');
exports.supportDesk=onCall({region:'us-central1',maxInstances:2,timeoutSeconds:30,invoker:'public',
  cors:['https://chaski-rider-soporte.web.app','https://chaski-rider-soporte.firebaseapp.com',/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/]},
  request=>handleSupportDesk(getFirestore(),request));
