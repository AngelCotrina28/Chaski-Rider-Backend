const test = require("node:test");
const assert = require("node:assert/strict");
const {incidentDetails} = require("../food-collection-incident");
const input = {eventId:"e",orderId:"o",receivedMinor:1200,expectedMinor:1000,method:"YAPE",evidenceRef:"ticket-1"};
const event = {eventId:"e",orderId:"o",eventType:"COMPLETED_UNSUCCESSFULLY",collection:null};
test("entrega fallida conserva el dinero recibido sin alterar el evento", () => {
  assert.equal(incidentDetails(input,event).type,"FAILED_WITH_MONEY");
  assert.equal(event.collection,null);
  assert.throws(() => incidentDetails(input,{...event,collection:{}}));
});
test("exceso requiere concordancia con la discrepancia de Food", () => {
  const success = {...event,eventType:"COMPLETED_SUCCESSFULLY"};
  const ack = {collectionStatus:"DISCREPANCY",collectionReview:{declaredMinor:1200,expectedMinor:1000,method:"YAPE"}};
  assert.equal(incidentDetails(input,success,ack).type,"OVERPAYMENT");
  assert.throws(() => incidentDetails({...input,receivedMinor:1400},success,ack));
  assert.throws(() => incidentDetails(input,success));
});
