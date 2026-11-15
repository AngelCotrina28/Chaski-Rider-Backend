const {test} = require("node:test");
const assert = require("node:assert/strict");
const {pickupDemand} = require("../food-demand");
const order = {orderId: "a".repeat(64), status: "READY_FOR_PICKUP",
  merchant: {id: "store", latitude: -12.08, longitude: -77.06}, customer: {phone: "private"}, pickupCode: "0427"};
const page = (...orders) => ({contractVersion: 1, orders});

test("counts pending orders per pickup, without duplicates or private fields", () => {
  const result = pickupDemand(page(order, order, {...order, orderId: "b".repeat(64)}, {...order, status: "ACCEPTED"}));
  assert.deepEqual(result, {pickups: [{merchantId: "store", latitude: -12.08, longitude: -77.06, pendingOrders: 2}]});
});
test("empty available list clears previous demand", () => assert.deepEqual(pickupDemand(page()), {pickups: []}));
test("upstream contract errors are not empty demand", () => {
  assert.throws(() => pickupDemand({orders: []}));
  assert.throws(() => pickupDemand(page({...order, merchant: {id: "store"}})));
});
