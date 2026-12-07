"use strict";

const {randomUUID} = require("node:crypto");
const {onRequest} = require("firebase-functions/v2/https");
const {getAuth} = require("firebase-admin/auth");
const {getFirestore} = require("firebase-admin/firestore");

const bridge = "https://foodbridge-j3yljkcq6a-uc.a.run.app";
const fail = status => Object.assign(new Error("Dispatch unavailable"), {status});
const point = p => ({latitude:p.latitude, longitude:p.longitude});
const valid = p => Number.isFinite(p?.latitude) && Math.abs(p.latitude)<=90 && Number.isFinite(p.longitude) && Math.abs(p.longitude)<=180;
function meters(a,b) {
  const rad = Math.PI/180;
  const h = Math.sin((a.latitude-b.latitude)*rad/2)**2 + Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin((a.longitude-b.longitude)*rad/2)**2;
  return Math.round(12742000*Math.asin(Math.sqrt(Math.min(1,h))));
}
function eligible(r) {
  return r?.status === "APPROVED" && r.isAvailable === true && r.isEnabled !== false && !!r.profilePhotoPath;
}
async function food(path, body, method = body ? "POST" : "GET") {
  const token = await fetch("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?audience="+encodeURIComponent(bridge),{headers:{"Metadata-Flavor":"Google"},signal:AbortSignal.timeout(4000)});
  if (!token.ok) throw fail(503);
  const res = await fetch(bridge+"/integration/v1/"+path,{method,headers:{Authorization:"Bearer "+await token.text(),"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)});
  if (!res.ok) {
    const payload = await res.json().catch(() => null);
    const err = fail(res.status);
    const upstream = payload?.error;
    if (typeof upstream?.code === "string" && /^[A-Z_]{2,64}$/.test(upstream.code))
      err.foodError = {code:upstream.code, retryable:upstream.retryable === true};
    throw err;
  }
  return res.json();
}
async function availableOrders() {
  const seen = new Set(), orders = [];
  let cursor = "";
  do {
    const page = await food("orders?limit=50"+(cursor?"&cursor="+encodeURIComponent(cursor):""));
    if (page.contractVersion!==1 || !Array.isArray(page.orders)) throw fail(502);
    orders.push(...page.orders.filter(o => /^[a-f0-9]{64}$/.test(o.orderId) && o.status==="READY_FOR_PICKUP" && !o.dispatch?.assignment && valid(o.merchant) && valid(o.customer)));
    cursor=page.nextCursor;
    if (cursor && seen.has(cursor)) throw fail(502);
    seen.add(cursor);
  } while(cursor);
  return [...new Map(orders.map(order => [order.orderId, order])).values()];
}
async function reserve(db, o) {
  const order = db.collection("foodDispatchReservations").doc(o.orderId);
  await db.runTransaction(async tx => {
    const now=Date.now(), saved=(await tx.get(order)).data();
    if (!saved) { tx.create(order,{firstSeen:now}); return; }
    if (now-saved.firstSeen<5000 || saved.event || saved.until>now) return;
    const positions=await tx.get(db.collection("foodDispatchRiders").where("seen",">",now-60000));
    const candidates=positions.docs.filter(d => {
      const p=d.data();
      return valid(p) && !p.active && !(p.until>now) && !(saved.skipped?.[d.id]>now) &&
        !(saved.owner===d.id && saved.until && now-saved.until<120000);
    }).sort((a,b)=>meters(a.data(),o.merchant)-meters(b.data(),o.merchant)||a.id.localeCompare(b.id));
    for (const candidate of candidates) {
      if (!eligible((await tx.get(db.collection("riders").doc(candidate.id))).data())) continue;
      const approachMeters=meters(candidate.data(),o.merchant), deliveryMeters=meters(o.merchant,o.customer);
      const approachCents=Math.round(approachMeters/10), deliveryCents=Math.round(deliveryMeters/10), tipCents=o.amounts.tipMinor;
      const quote={approachMeters,deliveryMeters,approachCents,deliveryCents,tipCents,baseCents:0,guaranteeCents:0,additionalCents:0,totalCents:approachCents+deliveryCents+tipCents,durationSeconds:Math.round((approachMeters+deliveryMeters)/4),path:[],stops:[{id:o.orderId,orderId:o.orderId,zone:o.customer.address,point:point(o.customer)}]};
      const until=now+45000, offerId=randomUUID();
      const snapshot={merchant:{...point(o.merchant),name:o.merchant.name,zone:o.merchant.address},offer:{id:offerId,expiresAt:until,quote,reasonMeters:approachMeters}};
      tx.set(candidate.ref,{orderId:o.orderId,offerId,until,snapshot,deliveredAt:null},{merge:true});
      tx.set(order,{owner:candidate.id,offerId,until,sequence:o.dispatch?.lastEventSequence??0,version:o.dispatch?.lastAssignmentVersion??0},{merge:true});
      return;
    }
  });
}
async function decision(db,uid,action,offerId) {
  const ref=db.collection("foodDispatchRiders").doc(uid);
  return db.runTransaction(async tx=>{
    const p=(await tx.get(ref)).data();
    if (!p?.orderId || p.offerId!==offerId) throw fail(409);
    const order=db.collection("foodDispatchReservations").doc(p.orderId), s=(await tx.get(order)).data();
    if (s?.owner!==uid || s.offerId!==offerId) throw fail(409);
    if (s.event && action==="accept") return;
    if (s.event || s.until<=Date.now()) throw fail(409);
    if (action==="reject") {
      tx.set(order,{until:0,skipped:{[uid]:Date.now()+120000}},{merge:true});
      tx.update(ref,{until:0,snapshot:null}); return;
    }
    const r=(await tx.get(db.collection("riders").doc(uid))).data();
    if (!eligible(r)) throw fail(403);
    const event={schemaVersion:1,eventId:randomUUID(),eventSequence:s.sequence+1,eventType:"ASSIGNMENT_ACCEPTED",orderId:p.orderId,assignment:{id:randomUUID(),version:s.version+1},occurredAt:new Date().toISOString(),status:"ACCEPTED",reason:null,deliveryOutcome:null,rider:{id:uid,displayName:[r.name,r.lastName].filter(Boolean).join(" "),vehicleType:r.vehicleType,vehiclePlate:r.vehiclePlate||null,phone:r.phone||null}};
    tx.update(order,{event});
    tx.update(ref,{active:true});
  });
}
async function arriveAtMerchant(db, uid, location, send = food) {
  const rider = db.collection("foodDispatchRiders").doc(uid);
  const {order, event, confirmed} = await db.runTransaction(async tx => {
    const current = (await tx.get(rider)).data();
    if (!current?.active || !current.orderId) throw fail(409);
    const order = db.collection("foodDispatchReservations").doc(current.orderId);
    const reservation = (await tx.get(order)).data();
    if (reservation?.owner !== uid || !reservation.ack || reservation.offerId !== current.offerId) throw fail(409);
    // Food rejected the first pilot payload because its required rider field was absent.
    if (reservation.arrivalEvent && !reservation.arrivedAt && !("rider" in reservation.arrivalEvent)) {
      const event = {...reservation.arrivalEvent, eventId: randomUUID(), rider: null};
      tx.update(order, {arrivalEvent: event});
      return {order, event, confirmed: false};
    }
    if (reservation.arrivalEvent) return {order, event: reservation.arrivalEvent, confirmed: !!reservation.arrivedAt};
    if (!valid(location) || meters(location, current.snapshot.merchant) > 100) throw fail(422);
    const event = {
      schemaVersion: 1, orderId: current.orderId, assignment: reservation.event.assignment,
      eventId: randomUUID(), eventSequence: reservation.ack.lastEventSequence + 1,
      occurredAt: new Date().toISOString(), eventType: "ARRIVED_AT_MERCHANT",
      status: "AT_MERCHANT", reason: null, rider: null, deliveryOutcome: null
    };
    tx.update(order, {arrivalEvent: event});
    return {order, event, confirmed: false};
  });
  if (confirmed) return;
  const ack = await send("rider-events", event);
  if (ack.applied !== true || ack.orderId !== event.orderId || ack.eventId !== event.eventId ||
      ack.lastEventSequence !== event.eventSequence) throw fail(502);
  await db.runTransaction(async tx => {
    const saved = (await tx.get(order)).data();
    if (saved?.arrivalEvent?.eventId !== event.eventId) throw fail(409);
    if (!saved.arrivedAt) tx.update(order, {arrivalAck: ack, arrivedAt: Date.parse(event.occurredAt)});
  });
}
function pickupInfo(detail, uid, orderId, assignment) {
  const o = detail.order;
  const current = o?.dispatch?.assignment;
  if (detail.contractVersion !== 1 || o?.orderId !== orderId || o.dispatch?.rider?.id !== uid ||
      current?.id !== assignment.id || current.version !== assignment.version) throw fail(409);
  const verification = o.pickupVerification;
  const pickupVerified = o.status === "READY_FOR_PICKUP" && !o.pickupLock &&
    verification?.assignmentId === assignment.id && verification.assignmentVersion === assignment.version;
  return {pickupVerified, pickupLocked: !!o.pickupLock,
    pickupCode: o.status === "READY_FOR_PICKUP" && !o.pickupLock && !pickupVerified &&
      typeof o.pickupCode === "string" && /^\d{4}$/.test(o.pickupCode) ? o.pickupCode : null};
}

async function pickup(db, uid, location, send = food) {
  const rider = db.collection("foodDispatchRiders").doc(uid);
  const p = (await rider.get()).data();
  if (!p?.active || !p.orderId) throw fail(409);
  const ref = db.collection("foodDispatchReservations").doc(p.orderId);
  const s = (await ref.get()).data();
  if (s?.owner !== uid || s.offerId !== p.offerId || !s.arrivalAck) throw fail(409);
  if (s.pickedUpAt) return;
  let event = s.pickupEvent;
  if (!event) {
    if (!valid(location) || meters(location, p.snapshot.merchant) > 100) throw fail(412);
    const detail = await send("orders/"+p.orderId);
    const info = pickupInfo(detail, uid, p.orderId, s.event.assignment);
    if (!info.pickupVerified) throw fail(409);
    event = await db.runTransaction(async tx => {
      const saved = (await tx.get(ref)).data();
      if (saved?.owner !== uid || saved.offerId !== p.offerId) throw fail(409);
      if (saved.pickupEvent) return saved.pickupEvent;
      const next = {schemaVersion: 1, orderId: p.orderId, assignment: s.event.assignment,
        eventId: randomUUID(), eventSequence: s.arrivalAck.lastEventSequence + 1,
        occurredAt: new Date().toISOString(), eventType: "PICKED_UP", status: "ON_THE_WAY",
        reason: null, rider: null, deliveryOutcome: null};
      tx.update(ref, {pickupEvent: next, recipientName:detail.order?.customer?.displayName ?? null});
      return next;
    });
  }
  const ack = await send("rider-events", event);
  if (ack.applied !== true || ack.orderId !== p.orderId || ack.eventId !== event.eventId ||
      ack.lastEventSequence !== event.eventSequence) throw fail(502);
  await db.runTransaction(async tx => {
    const saved = (await tx.get(ref)).data();
    if (saved?.pickupEvent?.eventId !== event.eventId) throw fail(409);
    if (!saved.pickedUpAt) tx.update(ref, {pickupAck: ack, pickedUpAt: Date.parse(event.occurredAt)});
  });
}
async function reportNotReady(db, uid, location) {
  await db.runTransaction(async tx => {
    const p = (await tx.get(db.collection("foodDispatchRiders").doc(uid))).data();
    if (!p?.active || !p.orderId) throw fail(409);
    const ref = db.collection("foodDispatchReservations").doc(p.orderId);
    const s = (await tx.get(ref)).data();
    if (s?.owner !== uid || s.offerId !== p.offerId || !s.arrivalAck || s.pickupEvent) throw fail(409);
    if (s.waitStartedAt) return;
    if (!valid(location) || meters(location, p.snapshot.merchant) > 100) throw fail(412);
    tx.update(ref, {waitStartedAt: Date.now()});
  });
}
async function activeAssignment(db, uid, orderId, tx) {
  if (typeof orderId !== "string" || !/^[a-f0-9]{64}$/.test(orderId)) throw fail(400);
  const driver = db.collection("foodDispatchRiders").doc(uid);
  const ref = db.collection("foodDispatchReservations").doc(orderId);
  const read = ref => tx ? tx.get(ref) : ref.get();
  const [driverDoc, reservation] = await Promise.all([read(driver), read(ref)]);
  const p = driverDoc.data(), s = reservation.data();
  if (!p?.active || p.orderId !== orderId || s?.owner !== uid || s.offerId !== p.offerId ||
      !s.event?.assignment || s.deliveredAt) throw fail(409);
  return {p, s, ref};
}

async function arriveCustomer(db, uid, body, send = food) {
  const orderId = body.offerId;
  const pending = await db.runTransaction(async tx => {
    const {p, s, ref} = await activeAssignment(db, uid, orderId, tx);
    if (!s.pickupAck) throw fail(409);
    if (s.customerArrivalAck) return null;
    if (s.customerArrivalEvent) return {ref, event:s.customerArrivalEvent};
    if (!valid(body) || meters(body, p.snapshot.offer.quote.stops[0].point) > 100) throw fail(412);
    const event = {schemaVersion:1, orderId, assignment:s.event.assignment,
      occurredAt:new Date().toISOString(), reason:null, rider:null, eventId:randomUUID(),
      eventType:"ARRIVED_AT_CUSTOMER", status:"AT_CUSTOMER",
      eventSequence:s.pickupAck.lastEventSequence+1, deliveryOutcome:null};
    tx.update(ref, {customerArrivalEvent:event});
    return {ref, event};
  });
  if (!pending) return;
  const {ref, event} = pending;
  const ack = await send("rider-events", event);
  if (!ack.applied || ack.orderId !== orderId || ack.eventId !== event.eventId ||
      ack.lastEventSequence !== event.eventSequence) throw fail(502);
  await ref.update({customerArrivalAck:ack});
}

async function track(db, uid, body, send = food) {
  if (!valid(body) || !Number.isSafeInteger(body.recordedAt) || body.recordedAt <= 0 ||
      body.recordedAt > Date.now()+60000 || !Number.isFinite(body.accuracyMeters) ||
      body.accuracyMeters < 0 || body.accuracyMeters > 500) throw fail(422);
  const sample = await db.runTransaction(async tx => {
    const {s, ref} = await activeAssignment(db, uid, body.offerId, tx);
    if (!s.pickupAck || s.deliveryEvent) throw fail(409);
    const previous = s.trackingSample;
    const recordedAt = new Date(body.recordedAt).toISOString();
    if (previous && recordedAt < previous.recordedAt) return null;
    if (previous && recordedAt === previous.recordedAt) return previous;
    const assignment = s.event.assignment;
    const sample = {assignmentId:assignment.id, assignmentVersion:assignment.version, riderId:uid,
      sequence:(previous?.sequence ?? 0)+1, recordedAt, ...point(body), accuracyMeters:body.accuracyMeters};
    tx.update(ref, {trackingSample:sample});
    return sample;
  });
  if (!sample) return {received:false};
  const ack = await send("orders/"+body.offerId+"/tracking", sample, "PUT");
  if (ack.orderId !== body.offerId || ack.assignmentVersion !== sample.assignmentVersion ||
      typeof ack.received !== "boolean") throw fail(502);
  return ack;
}

async function deliver(db,uid,body,send=food) {
  const rider=db.collection("foodDispatchRiders").doc(uid);
  const orderId=body.offerId;
  if(typeof orderId!=="string" || !/^[a-f0-9]{64}$/.test(orderId)) throw fail(400);
  const ref=db.collection("foodDispatchReservations").doc(orderId);
  const c=body.collection;
  if (!c || !["CASH","YAPE","PLIN"].includes(c.method) || c.currency!=="PEN" ||
      !Number.isInteger(c.amountMinor) || c.amountMinor<1 || c.amountMinor>10000000) throw fail(400);
  const same = saved => saved.method===c.method && saved.amountMinor===c.amountMinor;
  const saved=(await ref.get()).data();
  if(saved?.owner!==uid || !saved.pickupAck) throw fail(409);
  if(saved.deliveryEvent && !same(saved.deliveryEvent.collection)) throw fail(409);
  if(saved.deliveredAt) return;
  if(!saved.deliveryEvent) {
    const detail=(await send("orders/"+orderId)).order;
    if(detail?.orderId!==orderId || detail.dispatch?.assignment?.id!==saved.event.assignment.id ||
       detail.dispatch.assignment.version!==saved.event.assignment.version || detail.status!=="IN_DELIVERY" ||
       detail.payment?.method!=="CASH_ON_DELIVERY" || detail.payment.status!=="PENDING") throw fail(409);
  }
  const events=await db.runTransaction(async tx=>{
    const p=(await tx.get(rider)).data(), s=(await tx.get(ref)).data();
    if(s?.owner!==uid || !s.pickupAck) throw fail(409);
    if(s.deliveryEvent) {
      if(!same(s.deliveryEvent.collection)) throw fail(409);
      return [s.customerArrivalEvent,s.deliveryEvent];
    }
    if(!p?.active || p.orderId!==orderId || s.offerId!==p.offerId) throw fail(409);
    if(!valid(body) || meters(body,p.snapshot.offer.quote.stops[0].point)>100) throw fail(412);
    const common={schemaVersion:1,orderId,assignment:s.event.assignment,
      occurredAt:new Date().toISOString(),reason:null,rider:null};
    const arrival=s.customerArrivalEvent;
    if (!s.customerArrivalAck || !arrival) throw fail(409);
    const delivery={...common,eventId:randomUUID(),eventType:"COMPLETED_SUCCESSFULLY",status:"COMPLETED",
      eventSequence:arrival.eventSequence+1,deliveryOutcome:"SUCCESS",collection:{method:c.method,amountMinor:c.amountMinor,currency:"PEN"}};
    tx.update(ref,{customerArrivalEvent:arrival,deliveryEvent:delivery});
    return [arrival,delivery];
  });
  for(const event of events) {
    const isFinal=event.eventType==="COMPLETED_SUCCESSFULLY";
    const key=isFinal?"deliveryAck":"customerArrivalAck";
    if((await ref.get()).get(key)) continue;
    const ack=await send("rider-events",event);
    if(ack.applied!==true || ack.orderId!==orderId || ack.eventId!==event.eventId || ack.lastEventSequence!==event.eventSequence) throw fail(502);
    await db.runTransaction(async tx=>{
      const s=(await tx.get(ref)).data(), p=(await tx.get(rider)).data();
      if(s[key]) return;
      if (isFinal) {
        if (p?.orderId !== orderId || p.offerId !== s.offerId) throw fail(409);
        const quote = p.snapshot.offer.quote;
        tx.set(db.doc(`riders/${uid}/deliveryRecords/${orderId}`), {
          source:"CHASKI_FOOD", riderId:uid, orderId, status:"DELIVERED",
          merchantName:p.snapshot.merchant.name, acceptedAt:Date.parse(s.event.occurredAt),
          pickedUpAt:s.pickedUpAt, deliveredAt:Date.parse(event.occurredAt),
          baseFareCents:quote.totalCents-quote.tipCents, tipCents:quote.tipCents, totalCents:quote.totalCents
        }, {merge:true});
      }
      tx.update(ref,isFinal?{deliveryAck:ack,deliveredAt:Date.parse(event.occurredAt)}:{customerArrivalAck:ack});
      if(isFinal && p?.orderId===orderId && p.offerId===s.offerId) tx.update(rider,{active:false,until:0,deliveredAt:Date.parse(event.occurredAt)});
    });
  }
}
async function snapshot(db,uid) {
  const ref=db.collection("foodDispatchRiders").doc(uid), p=(await ref.get()).data();
  const empty={serverTime:Date.now(),pickedUp:false,merchant:{latitude:0,longitude:0}};
  if (!p?.snapshot) return empty;
  if (!p.active && p.deliveredAt) return {...empty,merchant:p.snapshot.merchant,batch:p.snapshot.offer.quote,pickedUp:true,isDelivered:true,deliveredAt:p.deliveredAt};
  if (!p.active) return p.until>Date.now()?{...empty,...p.snapshot}:empty;
  const order=db.collection("foodDispatchReservations").doc(p.orderId), s=(await order.get()).data();
  if (!s.ack) {
    let ack;
    try { ack=await food("rider-events",s.event); }
    catch(error) {
      if ([409,422].includes(error.status)) {
        const detail=await food("orders/"+p.orderId);
        if(detail.order?.dispatch?.assignment?.id!==s.event.assignment.id) {
          await db.runTransaction(async tx=>{
            const current=(await tx.get(order)).data();
            if(current?.event?.eventId!==s.event.eventId || current.ack) return;
            tx.set(order,{firstSeen:Date.now(),skipped:{[uid]:Date.now()+120000}});
            tx.update(ref,{active:false,snapshot:null,until:0});
          });
        }
      }
      throw error;
    }
    if (ack.applied!==true || ack.eventId!==s.event.eventId || ack.orderId!==p.orderId || ack.lastEventSequence!==s.event.eventSequence) throw fail(502);
    await order.update({ack});
  }
  if (s.owner !== uid || s.offerId !== p.offerId) throw fail(409);
  const info = s.arrivedAt && !s.pickedUpAt
    ? pickupInfo(await food("orders/"+p.orderId), uid, p.orderId, s.event.assignment) : {};
  let expectedCollectionMinor=null;
  let recipientName = s.recipientName ?? null;
  if(s.pickedUpAt) {
    let payment = s.payment;
    if (!payment || s.recipientName === undefined) {
      const detail = (await food("orders/"+p.orderId)).order;
      if (detail?.orderId !== p.orderId || detail.dispatch?.assignment?.id !== s.event.assignment.id ||
          detail.dispatch?.assignment?.version !== s.event.assignment.version) throw fail(409);
      payment = detail.payment;
      recipientName = detail.customer?.displayName ?? null;
      await order.update({recipientName, payment:payment ?? null});
    }
    if(payment?.method==="CASH_ON_DELIVERY" && payment.status==="PENDING") {
      expectedCollectionMinor=payment.amountToCollectMinor;
    }
  }
  return {...empty, recipientName:s.pickedUpAt ? recipientName : null, customerArrived:!!s.customerArrivalAck, expectedCollectionMinor, ...info, merchant:p.snapshot.merchant,batch:p.snapshot.offer.quote,
    arrivedAt:s.arrivedAt??null, waitStartedAt:s.waitStartedAt??null, isNotReadyReported:!!s.waitStartedAt, pickedUp:!!s.pickedUpAt, pickedUpAt:s.pickedUpAt??null};
}
async function recordConnection(db, profileRef, profile, now = Date.now()) {
  if (!profile.isAvailable || now - (profile.verifiedConnectionLastSeenAt ?? 0) < 60000) return;
  await db.runTransaction(async tx => {
    const rider = (await tx.get(profileRef)).data();
    if (!rider?.isAvailable || rider.status !== "APPROVED" || rider.isEnabled === false) return;
    const lastSeenAt = rider.verifiedConnectionLastSeenAt ?? 0;
    if (now - lastSeenAt < 60000) return;
    let startedAt = rider.verifiedConnectionStartedAt;
    if (!startedAt || now - lastSeenAt > 120000) {
      if (startedAt && lastSeenAt > startedAt) {
        tx.set(profileRef.collection("connectionSessions").doc(String(startedAt)),
          {startedAt, endedAt: lastSeenAt, verified: true});
      }
      startedAt = now;
    }
    tx.update(profileRef, {verifiedConnectionStartedAt: startedAt, verifiedConnectionLastSeenAt: now});
  });
}
exports.riderDispatch=onRequest({region:"us-central1",maxInstances:5,invoker:"public"},async(req,res)=>{
  res.set("Cache-Control","no-store");
  try {
    if(req.method!=="POST") throw fail(405);
    const bearer=req.get("Authorization")?.match(/^Bearer (.+)$/);
    if (!bearer) throw fail(401);
    const user=await getAuth().verifyIdToken(bearer[1]).catch(()=>{throw fail(401)});
    const db=getFirestore(),uid=user.uid,body=req.body??{};
    const profileRef=db.collection("riders").doc(uid);
    const profile=(await profileRef.get()).data();
    if(profile?.status!=="APPROVED" || profile.isEnabled===false) throw fail(403);
    if (["state", "offer", "tracking"].includes(body.action)) {
      await recordConnection(db, profileRef, profile).catch(error => {
        console.warn("Could not record rider connection", error.code);
      });
    }
    if(body.action==="reset") {
      const ref=db.collection("foodDispatchRiders").doc(uid);
      await db.runTransaction(async tx=>{const p=(await tx.get(ref)).data(); if(p?.active || !p?.deliveredAt) throw fail(409); tx.update(ref,{snapshot:null,deliveredAt:null,until:0});});
    } else if(body.action==="offer") {
      if(!eligible(profile)) throw fail(403);
      if(!valid(body)) throw fail(400);
      await db.collection("foodDispatchRiders").doc(uid).set({...point(body),seen:Date.now()},{merge:true});
      for(const order of await availableOrders()) await reserve(db,order);
    } else if(["accept","reject"].includes(body.action)) await decision(db,uid,body.action,body.offerId);
    else if(body.action==="arrive_merchant") await arriveAtMerchant(db,uid,body);
    else if(body.action==="report_not_ready") await reportNotReady(db,uid,body);
    else if (body.action === "chat_read" || body.action === "chat_send") {
      const {s} = await activeAssignment(db, uid, body.offerId);
      const identity = {assignmentId:s.event.assignment.id, assignmentVersion:s.event.assignment.version, riderId:uid};
      const path = "orders/"+body.offerId+"/chat";
      if (body.action === "chat_read") {
        const after = body.afterSequence ?? 0;
        if (!Number.isSafeInteger(after) || after < 0) throw fail(400);
        return res.json(await food(path+"?"+new URLSearchParams({...identity, afterSequence:after, limit:50})));
      }
      if (typeof body.text !== "string" || !body.text.trim() || body.text.length > 500 ||
          typeof body.clientMessageId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.clientMessageId)) throw fail(422);
      return res.json(await food(path+"/messages", {...identity, schemaVersion:1, text:body.text, clientMessageId:body.clientMessageId}));
    }
    else if(body.action==="tracking") return res.json(await track(db,uid,body));
    else if(body.action==="arrive_customer") await arriveCustomer(db,uid,body);
    else if(body.action==="deliver") await deliver(db,uid,body);
    else if(body.action==="pickup") await pickup(db,uid,body);
    else if(body.action!=="state") throw fail(501);
    res.json(await snapshot(db,uid));
  } catch(error){
    if (error.foodError) return res.status(error.status).json({error:error.foodError});
    res.sendStatus(error.status||503);
  }
});
exports.reserve=reserve;
exports.decision=decision;

exports.arriveAtMerchant=arriveAtMerchant;

exports.pickup=pickup;
exports.pickupInfo=pickupInfo;

exports.deliver=deliver;
exports.reportNotReady=reportNotReady;

exports.arriveCustomer=arriveCustomer;
exports.track=track;
exports.recordConnection=recordConnection;
