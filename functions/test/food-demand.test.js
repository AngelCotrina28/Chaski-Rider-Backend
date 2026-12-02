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

test("traverses an empty middle page and counts unique orders across pages", async () => {
  const {collectPickupDemand} = require("../food-demand");
  const orders = Array.from({length: 60}, (_, i) => ({...order, orderId: i.toString(16).padStart(64, "0")}));
  const pages = new Map([
    ["A+/=", {...page(), nextCursor: "B"}],
    ["B", {...page(...orders.slice(49)), nextCursor: null}]
  ]);
  const result = await collectPickupDemand({...page(...orders.slice(0, 50)), nextCursor: "A+/="}, cursor => pages.get(cursor));
  assert.equal(result.pickups[0].pendingOrders, 60);
});

test("rejects an incomplete pass or repeated cursor without returning partial demand", async () => {
  const {collectPickupDemand} = require("../food-demand");
  const first = {...page(order), nextCursor: "A"};
  await assert.rejects(collectPickupDemand(first, () => first));
  await assert.rejects(collectPickupDemand(first, () => page()));
  await assert.rejects(collectPickupDemand(first, () => { throw new Error("offline"); }));
});
