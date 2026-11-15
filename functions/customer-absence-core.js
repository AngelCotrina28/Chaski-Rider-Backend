const {HttpsError} = require('firebase-functions/v2/https');
const {FieldValue} = require('firebase-admin/firestore');
const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
function distance(a, b) {
  const rad = n => n * Math.PI / 180;
  const x = Math.sin(rad(b.latitude-a.latitude)/2)**2 + Math.cos(rad(a.latitude))*Math.cos(rad(b.latitude))*Math.sin(rad(b.longitude-a.longitude)/2)**2;
  return 6371000*2*Math.asin(Math.sqrt(Math.min(1,x)));
}
async function handleCustomerAbsence(db, request, clock = Date.now) {
  if (!request.auth) throw new HttpsError('unauthenticated','Inicia sesión');
  const uid=request.auth.uid, d=request.data || {};
  const keys={arrive:['action','orderId','latitude','longitude'],call:['action','orderId','attempt'],resolve:['action','orderId'],status:['action','orderId']};
  if (!id(d.orderId) || !keys[d.action] || Object.keys(d).some(k=>!keys[d.action].includes(k)))
    throw new HttpsError('invalid-argument','Solicitud inválida');
  if (d.action==='arrive' && (!Number.isFinite(d.latitude) || !Number.isFinite(d.longitude) || Math.abs(d.latitude)>90 || Math.abs(d.longitude)>180))
    throw new HttpsError('invalid-argument','Ubicación inválida');
  if (d.action==='call' && ![1,2].includes(d.attempt)) throw new HttpsError('invalid-argument','Intento inválido');
  const profile=db.doc(`riders/${uid}`), order=profile.collection('deliveryRecords').doc(d.orderId);
  const protocol=order.collection('customerContact').doc('protocol');
  return db.runTransaction(async tx=>{
    const [rider,record,saved]=await Promise.all([tx.get(profile),tx.get(order),tx.get(protocol)]);
    if (!rider.exists || rider.get('status')!=='APPROVED' || rider.get('isEnabled')===false)
      throw new HttpsError('permission-denied','La cuenta no está habilitada');
    if (!record.exists || record.get('riderId')!==uid) throw new HttpsError('not-found','Sincroniza el pedido antes de continuar');
    const value=saved.data() || {}, now=clock();
    const result=()=>({...value,completedAt:record.get('completedAt') || null,mode:'RULE_BASED_ASSISTANT',modelUsed:false});
    if (record.get('status')==='COMPLETED_UNSUCCESSFUL' && record.get('completionReason')==='CUSTOMER_UNREACHABLE') return result();
    if (record.get('status')!=='ON_THE_WAY') throw new HttpsError('failed-precondition','El pedido ya no está en reparto');
    if (d.action==='status') return result();
    if (d.action==='arrive') {
      if (!value.arrivedAt) {
        const target=record.get('destination');
        if (!target || distance(d,target)>100) throw new HttpsError('failed-precondition','Debes estar a menos de 100 metros del destino');
        value.arrivedAt=now; value.policyVersion='CUSTOMER_ABSENT_V1';
        tx.create(protocol,value);
      }
      return result();
    }
    if (!value.arrivedAt) throw new HttpsError('failed-precondition','Registra tu llegada');
    if (d.action==='call') {
      // The device reports observed telephony activity, not a verified answer or destination.
      if (d.attempt===1 && !value.firstCallAt) value.firstCallAt=now;
      if (d.attempt===2 && !value.secondCallAt) {
        if (!value.firstCallAt || now-value.firstCallAt<180000) throw new HttpsError('failed-precondition','Espera tres minutos entre intentos');
        value.secondCallAt=now;
      }
      value.evidenceSource='DEVICE_REPORTED_CALL_START';
      tx.set(protocol,value);
      return result();
    }
    if (!value.firstCallAt || !value.secondCallAt || now-value.firstCallAt<600000)
      throw new HttpsError('failed-precondition','Faltan los dos intentos o los diez minutos de espera');
    if (!record.get('earningsQuote')) throw new HttpsError('failed-precondition','Soporte debe revisar la cotización del pedido');
    const ticketId=`absence_${d.orderId}`;
    const ticket=profile.collection('supportTickets').doc(ticketId);
    const priorTicket=await tx.get(ticket);
    if (priorTicket.exists && (priorTicket.get('status')!=='OPEN' || priorTicket.get('needsHuman')===true ||
      priorTicket.get('order.orderId')!==d.orderId || priorTicket.get('assistantBusyUntil')>now))
      throw new HttpsError('failed-precondition','Espera la respuesta o continúa con el asesor humano en Mis tickets');
    const message='Asistente Chaski: revisé los dos intentos registrados y los diez minutos de espera. El pedido quedó completado con entrega no exitosa por cliente ausente, sin penalización y conservando el pago de la ruta sin propina. Puedes disponer del producto y continuar repartiendo. Este ticket está cerrado. Gracias por tu paciencia.';
    tx.update(order,{status:'COMPLETED_UNSUCCESSFUL',completedAt:now,completionReason:'CUSTOMER_UNREACHABLE',
      revision:(record.get('revision') || 0)+1,updatedAt:FieldValue.serverTimestamp()});
    tx.delete(order.collection('tracking').doc('current'));
    tx.create(order.collection('actions').doc('customer_absence_v1'),{actionId:'customer_absence_v1',orderId:d.orderId,
      riderId:uid,revision:(record.get('revision') || 0)+1,kind:'COMPLETED_UNSUCCESSFUL',status:'COMPLETED_UNSUCCESSFUL',
      actor:'RULE_BASED_ASSISTANT',createdAt:FieldValue.serverTimestamp()});
    const ticketData={topic:'CUSTOMER_UNREACHABLE',category:'ORDER',body:'Cliente ausente después del protocolo de contacto.',
      status:'CLOSED',priority:'NORMAL',createdAt:FieldValue.serverTimestamp(),closedAt:FieldValue.serverTimestamp(),closedBy:'RULE_BASED_ASSISTANT',
      order:{orderId:d.orderId,merchantName:record.get('merchantName') || '',pickupAddress:'',deliveryAddress:'',pickedUp:true,
        orderStatus:'COMPLETED_UNSUCCESSFUL',problemCategory:'CUSTOMER_UNREACHABLE'}};
    if(priorTicket.exists) { delete ticketData.createdAt;tx.set(ticket,ticketData,{merge:true}); }
    else tx.create(ticket,ticketData);
    tx.create(ticket.collection('messages').doc('resolution'),{sender:'SUPPORT',body:message,createdAt:FieldValue.serverTimestamp()});
    tx.update(protocol,{resolvedAt:now,ticketId});
    return {...value,completedAt:now,ticketId,message,mode:'RULE_BASED_ASSISTANT',modelUsed:false};
  });
}
module.exports={handleCustomerAbsence};
