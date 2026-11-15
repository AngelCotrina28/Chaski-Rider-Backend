const {HttpsError} = require('firebase-functions/v2/https');
const {FieldValue} = require('firebase-admin/firestore');
const identifier = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const millis = value => value?.toMillis?.() || 0;
function summary(doc) {
  const d = doc.data();
  const order=d.order?Object.fromEntries(['orderId','merchantName','pickupAddress','deliveryAddress','pickedUp','problemId','orderStatus','problemCategory']
    .filter(k=>k in d.order).map(k=>[k,d.order[k]])):null;
  const location=d.location?Object.fromEntries(['latitude','longitude','capturedAt'].map(k=>[k,d.location[k]])):null;
  return {id:doc.id, riderId:doc.ref.parent.parent.id, topic:d.topic, category:d.category,
    body:d.body, status:d.status, priority:d.priority || 'NORMAL', createdAt:millis(d.createdAt),
    order, location};
}
async function handleSupportDesk(db, request) {
  if (!request.auth) throw new HttpsError('unauthenticated','Inicia sesión');
  if (request.auth.token.supportOperator !== true) throw new HttpsError('permission-denied','Esta cuenta no está habilitada para soporte');
  const d = request.data || {}, action = d.action;
  const keys = {list:['action'], conversation:['action','riderId','ticketId'],
    send:['action','riderId','ticketId','messageId','body'], close:['action','riderId','ticketId']};
  if (!keys[action] || Object.keys(d).some(k=>!keys[action].includes(k))) throw new HttpsError('invalid-argument','Solicitud inválida');
  if (action === 'list') {
    const rows = await db.collectionGroup('supportTickets').orderBy('createdAt','desc').limit(51).get();
    return {tickets:rows.docs.slice(0,50).map(summary), hasMore:rows.size>50};
  }
  if (!identifier(d.riderId) || !identifier(d.ticketId)) throw new HttpsError('invalid-argument','Caso inválido');
  const ref = db.doc(`riders/${d.riderId}/supportTickets/${d.ticketId}`);
  if (action === 'conversation') {
    const ticket = await ref.get();
    if (!ticket.exists) throw new HttpsError('not-found','El caso no existe');
    const rows = await ref.collection('messages').orderBy('createdAt','desc').limit(101).get();
    return {ticket:summary(ticket), messages:rows.docs.slice(0,100).reverse().map(doc=>{
      const m=doc.data();return {id:doc.id,sender:m.sender,body:m.body,createdAt:millis(m.createdAt)};
    }), hasMore:rows.size>100};
  }
  if (action === 'close') return db.runTransaction(async tx=>{
    const ticket=await tx.get(ref);
    if (!ticket.exists) throw new HttpsError('not-found','El caso no existe');
    if (ticket.get('status') === 'OPEN') tx.update(ref,{status:'CLOSED',closedBy:request.auth.uid,closedAt:FieldValue.serverTimestamp()});
    return {closed:true};
  });
  if (!identifier(d.messageId) || typeof d.body !== 'string' || !d.body.trim() || d.body.trim().length>2000)
    throw new HttpsError('invalid-argument','Escribe entre 1 y 2000 caracteres');
  const message=ref.collection('messages').doc(d.messageId), body=d.body.trim();
  return db.runTransaction(async tx=>{
    const ticket=await tx.get(ref), old=await tx.get(message);
    if (!ticket.exists) throw new HttpsError('not-found','El caso no existe');
    if (old.exists) {
      if (old.get('sender')!=='SUPPORT' || old.get('operatorId')!==request.auth.uid || old.get('body')!==body)
        throw new HttpsError('already-exists','El mensaje ya existe con otro contenido');
    } else {
      if (ticket.get('status')!=='OPEN') throw new HttpsError('failed-precondition','El caso está cerrado');
      tx.create(message,{sender:'SUPPORT',operatorId:request.auth.uid,body,createdAt:FieldValue.serverTimestamp()});
      if (ticket.get('assistantBusyUntil')!==undefined)
        tx.update(ref,{needsHuman:true,assistantBusyUntil:0,assistantBusyRequest:null});
    }
    return {sent:true};
  });
}
module.exports={handleSupportDesk};
