const {HttpsError}=require('firebase-functions/v2/https');
const {FieldValue}=require('firebase-admin/firestore');
const {runAssistant}=require('./assistant-engine');
const identifier=v=>typeof v==='string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);
function contextFor(order,protocol,now) {
  const elapsed=protocol.firstCallAt ? Math.max(0,now-protocol.firstCallAt) : 0;
  return {orderStatus:order.status,arrivedAtCustomer:!!protocol.arrivedAt,callAttempts:protocol.secondCallAt?2:protocol.firstCallAt?1:0,
    waitedSeconds:Math.floor(elapsed/1000),paymentQuoteAvailable:!!order.earningsQuote,
    canResolve:order.status==='ON_THE_WAY' && !!order.earningsQuote && !!protocol.secondCallAt && elapsed>=600000,
    completedUnsuccessfully:order.status==='COMPLETED_UNSUCCESSFUL'};
}
async function handleSupportAssistant(db,request,generate,clock=Date.now) {
  if(!request.auth) throw new HttpsError('unauthenticated','Inicia sesión');
  const uid=request.auth.uid,d=request.data || {};
  if(!['send','human'].includes(d.action) || !identifier(d.orderId) || !identifier(d.messageId) ||
    Object.keys(d).some(k=>!['action','orderId','messageId','body'].includes(k)) ||
    typeof d.body!=='string' || !d.body.trim() || d.body.trim().length>1000)
    throw new HttpsError('invalid-argument','Escribe entre 1 y 1000 caracteres');
  const now=clock(),body=d.body.trim(),rider=db.doc(`riders/${uid}`),order=rider.collection('deliveryRecords').doc(d.orderId);
  const emergency=/\b(accidente|herid[oa]s?|asalto|robo|peligro|emergencia)\b/.test(body.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase());
  const ticketId=`absence_${d.orderId}`,ticket=rider.collection('supportTickets').doc(ticketId);
  const message=ticket.collection('messages').doc(`${d.messageId}_rider`),reply=ticket.collection('messages').doc(`${d.messageId}_support`);
  const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
  const quota=db.doc(`assistantUsage/${day}`);
  const reserved=await db.runTransaction(async tx=>{
    const [profile,record,protocol,existing,previous,savedReply,usage]=await Promise.all([
      tx.get(rider),tx.get(order),tx.get(order.collection('customerContact').doc('protocol')),tx.get(ticket),tx.get(message),tx.get(reply),tx.get(quota)]);
    if(!profile.exists || profile.get('status')!=='APPROVED' || profile.get('isEnabled')===false)
      throw new HttpsError('permission-denied','Tu cuenta no está habilitada');
    let orderData=record.data();
    if(!orderData && /^[a-f0-9]{64}$/.test(d.orderId)) {
      const [driver,reservation]=await Promise.all([
        tx.get(db.collection('foodDispatchRiders').doc(uid)),
        tx.get(db.collection('foodDispatchReservations').doc(d.orderId))]);
      const p=driver.data(), s=reservation.data();
      if(p?.active && p.orderId===d.orderId && s?.owner===uid && s.ack && s.offerId===p.offerId) {
        orderData={riderId:uid, merchantName:p.snapshot?.merchant?.name || '',
          status:s.pickedUpAt?'ON_THE_WAY':s.arrivedAt?'AT_MERCHANT':'ACCEPTED', pickedUpAt:s.pickedUpAt};
      }
    }
    if(orderData?.riderId!==uid) throw new HttpsError('not-found','Sincroniza el pedido antes de abrir el asistente');
    if(previous.exists && (previous.get('body')!==body || previous.get('assistantAction')!==d.action)) throw new HttpsError('already-exists','El mensaje ya fue usado');
    const context=contextFor(orderData,protocol.data() || {},now);
    if(savedReply.exists) return {cached:{answer:savedReply.get('body'),mode:savedReply.get('mode'),needsHuman:existing.get('needsHuman')===true,canResolve:context.canResolve && existing.get('needsHuman')!==true,ticketId}};
    if(existing.exists && existing.get('status')==='CLOSED') throw new HttpsError('failed-precondition','Este caso está cerrado. Revisa la resolución en Mis tickets.');
    if(d.action==='send' && existing.get('assistantBusyUntil')>now) throw new HttpsError('resource-exhausted','Espera la respuesta anterior');
    const human=emergency || d.action==='human' || existing.get('needsHuman')===true;
    const limited=!human && (usage.get('count') || 0)>=50;
    if(!existing.exists) tx.create(ticket,{topic:'ORDER_OTHER',category:'ORDER',body:'Conversación de soporte: '+body,
      status:'OPEN',priority:'NORMAL',createdAt:FieldValue.serverTimestamp(),
      order:{orderId:d.orderId,merchantName:orderData.merchantName || '',pickupAddress:'',deliveryAddress:'',pickedUp:!!orderData.pickedUpAt,orderStatus:orderData.status}});
    if(!previous.exists) tx.create(message,{sender:'RIDER',body,assistantAction:d.action,createdAt:FieldValue.serverTimestamp()});
    tx.set(ticket,{assistantBusyRequest:d.messageId,assistantBusyUntil:now+90000,...(human?{needsHuman:true}:{})},{merge:true});
    if(emergency) tx.set(ticket,{topic:'EMERGENCY',category:'SAFETY',priority:'URGENT'},{merge:true});
    if(!human && !limited) tx.set(quota,{count:(usage.get('count') || 0)+1,updatedAt:FieldValue.serverTimestamp()});
    return {context,human,limited};
  });
  if(reserved.cached) return reserved.cached;
  let output,mode='GEMINI';
  if(emergency) { mode='SAFETY_HANDOFF';output={answer:'Primero ponte a salvo. Si hay peligro inmediato, contacta a los servicios de emergencia de tu localidad. Dejé el caso como urgente para soporte humano. Este chat no es un servicio de emergencias ni garantiza atención inmediata. No he enviado tu ubicación ni cambiado el pedido.',needsHuman:true}; }
  else if(reserved.human) { mode='HUMAN_HANDOFF';output={answer:'Tu caso está abierto para un asesor humano. Puedes continuar en Mis tickets; el pedido permanece en su estado actual.',needsHuman:true}; }
  else if(reserved.limited) { mode='DAILY_LIMIT';output={answer:'Hoy el asistente de IA alcanzó su límite. Puedes consultar los requisitos del pedido y solicitar un asesor humano. La comprobación automática de cliente ausente sigue disponible cuando cumple el protocolo.',needsHuman:false}; }
  else {
    try {
      const rows=await ticket.collection('messages').orderBy('createdAt','desc').limit(12).get();
      const history=rows.docs.reverse().map(doc=>({sender:doc.get('sender'),body:doc.get('body')}));
      output=await runAssistant(generate,history,reserved.context);
    } catch(error) {
      console.warn('Assistant provider unavailable',{code:typeof error.message==='string'?error.message.slice(0,60):'UNKNOWN'});
      mode='PROVIDER_UNAVAILABLE';output={answer:'No pude consultar Gemini en este momento. Tu pedido no cambió. Puedes volver a consultar o solicitar un asesor humano.',needsHuman:false};
    }
  }
  await db.runTransaction(async tx=>{
    const current=await tx.get(ticket),old=await tx.get(reply);
    if(old.exists) return;
    if(current.get('assistantBusyRequest')!==d.messageId || current.get('status')!=='OPEN')
      throw new HttpsError('failed-precondition','El caso cambió. Revisa Mis tickets antes de continuar.');
    tx.create(reply,{sender:'SUPPORT',body:output.answer,mode,
      modelCalls:output.modelCalls ?? null,tokenCount:output.tokenCount ?? null,createdAt:FieldValue.serverTimestamp()});
    tx.update(ticket,{assistantBusyUntil:0,assistantBusyRequest:null,...(output.needsHuman?{needsHuman:true}:{})});
  });
  return {answer:output.answer,mode,needsHuman:output.needsHuman,canResolve:reserved.context.canResolve && !output.needsHuman,ticketId};
}
module.exports={handleSupportAssistant,contextFor};
