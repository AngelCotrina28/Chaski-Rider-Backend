const {onCall}=require('firebase-functions/v2/https');
const {getFirestore}=require('firebase-admin/firestore');
const {generateGemini}=require('./gemini-provider');
const {handleSupportAssistant}=require('./support-assistant-core');
exports.riderAssistant=onCall({region:'us-central1',maxInstances:2,timeoutSeconds:60,invoker:'public'},
  request=>handleSupportAssistant(getFirestore(),request,generateGemini));
