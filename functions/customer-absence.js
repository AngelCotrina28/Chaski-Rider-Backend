const {onCall}=require('firebase-functions/v2/https');
const {getFirestore}=require('firebase-admin/firestore');
const {handleCustomerAbsence}=require('./customer-absence-core');
exports.customerAbsence=onCall({region:'us-central1',maxInstances:2,timeoutSeconds:30,invoker:'public'},
  request=>handleCustomerAbsence(getFirestore(),request));
