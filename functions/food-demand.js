"use strict";

function addPage(page, seen, pickups) {
  if (page?.contractVersion !== 1 || !Array.isArray(page.orders)) {
    throw new Error("Invalid Food orders page");
  }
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
}

function pickupDemand(page) {
  const pickups = new Map();
  addPage(page, new Set(), pickups);
  return {pickups: Array.from(pickups.values())};
}

async function collectPickupDemand(first, fetchPage) {
  const seen = new Set();
  const pickups = new Map();
  const cursors = new Set();
  let page = first;
  for (;;) {
    addPage(page, seen, pickups);
    const cursor = page.nextCursor;
    if (cursor === null || (cursor === undefined && cursors.size === 0)) break;
    if (typeof cursor !== "string" || !cursor.length || cursors.has(cursor)) {
      throw new Error("Invalid Food continuation");
    }
    cursors.add(cursor);
    page = await fetchPage(cursor);
  }
  return {pickups: Array.from(pickups.values())};
}

module.exports = {pickupDemand, collectPickupDemand};
