const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {initializeTestEnvironment, assertFails, assertSucceeds} = require('@firebase/rules-unit-testing');
const {doc, setDoc, getDoc, updateDoc, serverTimestamp} = require('firebase/firestore');
let env;
before(async () => {
 if (!process.env.FIRESTORE_EMULATOR_HOST) throw Error('Local emulator only');
 env = await initializeTestEnvironment({projectId:'demo-chaski-rider', firestore:{host:'127.0.0.1',port:8080,rules:fs.readFileSync(path.join(__dirname,'../../firestore.rules'),'utf8')}});
});
after(async () => { if (env) await env.cleanup(); });
const quote = {approachMeters:1234,deliveryMeters:2345,chaskiCents:358,tipCents:250,totalCents:608,pricingVersion:'PEN_1_KM_V1',distanceSource:'SIMULATED_GEODESIC'};
const order = id => ({orderId:id,riderId:'earner',status:'ACCEPTED',revision:1,merchantName:'Local',pickup:{latitude:0,longitude:0},destination:{latitude:0,longitude:0},acceptedAt:1000,arrivedAt:null,pickedUpAt:null,deliveredAt:null,cancelledAt:null,updatedAt:serverTimestamp(),earningsQuote:quote});
test('owner can sync immutable accepted quote and close a cancelled order without payment', async () => {
 const db = env.authenticatedContext('earner').firestore(), ref=doc(db,'riders/earner/deliveryRecords/one');
 await assertSucceeds(setDoc(ref, order('one')));
 await assertFails(updateDoc(ref, {earningsQuote:{...quote,tipCents:500,totalCents:858},revision:2,updatedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(ref, {status:'CANCELLED',cancelledAt:2000,revision:2,updatedAt:serverTimestamp()}));
 await assertFails(getDoc(doc(env.authenticatedContext('stranger').firestore(),ref.path)));
});
test('reject inconsistent total and wrong one-sol-per-kilometre rate', async () => {
 const db=env.authenticatedContext('earner').firestore();
 await assertFails(setDoc(doc(db,'riders/earner/deliveryRecords/bad-total'),{...order('bad-total'),earningsQuote:{...quote,totalCents:999}}));
 await assertFails(setDoc(doc(db,'riders/earner/deliveryRecords/bad-rate'),{...order('bad-rate'),earningsQuote:{...quote,chaskiCents:600,totalCents:850}}));
 const legacy=order('old'); delete legacy.earningsQuote;
 await assertSucceeds(setDoc(doc(db,'riders/earner/deliveryRecords/old'),legacy));
 await assertSucceeds(updateDoc(doc(db,'riders/earner/deliveryRecords/old'),{status:'CANCELLED',cancelledAt:2000,revision:2,updatedAt:serverTimestamp()}));
});
test('only owner reads settlement; app cannot create paid or pending confirmations', async () => {
 const db=env.authenticatedContext('earner').firestore(), ref=doc(db,'riders/earner/settlements/2026-10-26');
 const paid={periodStart:'2026-10-26',amountCents:608,status:'PAID',paidAt:new Date(),orderIds:['one']};
 await assertFails(setDoc(ref,paid));
 await assertFails(setDoc(ref,{...paid,status:'PENDING'}));
 await env.withSecurityRulesDisabled(async c => { await setDoc(doc(c.firestore(),ref.path),paid); });
 assert.equal((await assertSucceeds(getDoc(ref))).data().amountCents,608);
 await assertFails(getDoc(doc(env.authenticatedContext('stranger').firestore(),ref.path)));
 await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(),ref.path)));
 await assertFails(updateDoc(ref,{amountCents:1}));
});
