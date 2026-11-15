"use strict";

// The Food list contains available orders. Only aggregate its returned page.
function pickupDemand(page) {
  if (page?.contractVersion !== 1 || !Array.isArray(page.orders)) {
    throw new Error("Invalid Food orders page");
  }
  const seen = new Set();
  const pickups = new Map();
  for (const order of page.orders) {
    if (order?.status !== "READY_FOR_PICKUP") continue;
    const {orderId, merchant} = order;
    if (typeof orderId !== "string" || !/^[a-f0-9]{64}$/.test(orderId) ||
        typeof merchant?.id !== "string" || !merchant.id.trim() ||
        !Number.isFinite(merchant.latitude) || Math.abs(merchant.latitude) > 90 ||
        !Number.isFinite(merchant.longitude) || Math.abs(merchant.longitude) > 180) {
      throw new Error("Invalid Food pickup");
    }
    if (seen.has(orderId)) continue;
    seen.add(orderId);
    const pickup = pickups.get(merchant.id) ?? {
      merchantId: merchant.id, latitude: merchant.latitude, longitude: merchant.longitude, pendingOrders: 0
    };
    pickup.pendingOrders++;
    pickups.set(merchant.id, pickup);
  }
  return {pickups: Array.from(pickups.values())};
}

module.exports = {pickupDemand};
