const {HttpsError}=require('firebase-functions/v2/https');
const {randomInt,timingSafeEqual}=require('node:crypto');
const {FieldValue}=require('firebase-admin/firestore');
async function handleDeliveryPin(db,request){
 if(!request.auth)throw new HttpsError('unauthenticated','Inicia sesión');
 const d=request.data||{},uid=request.auth.uid;
 if(!['prepare','verify'].includes(d.action)||typeof d.orderId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(d.orderId)
   ||Object.keys(d).some(k=>!['action','orderId','pin'].includes(k)))throw new HttpsError('invalid-argument','Pedido inválido');
 if(d.action==='verify'&&(typeof d.pin!=='string'||!/^[0-9]{4}$/.test(d.pin)))throw new HttpsError('invalid-argument','PIN de cuatro dígitos requerido');
 const order=db.doc(`riders/${uid}/deliveryRecords/${d.orderId}`),secret=db.doc(`deliveryPins/${uid}_${d.orderId}`);
 const result=await db.runTransaction(async tx=>{
  const record=await tx.get(order),stored=await tx.get(secret);
  if(!record.exists)throw new HttpsError('failed-precondition','Espera la sincronización del pedido');
  if(record.get('paidByCustomer')!==true)return {required:false};
  if(d.action==='prepare'){
   if(!stored.exists)tx.create(secret,{riderId:uid,orderId:d.orderId,simulation:true,pin:String(randomInt(0,10000)).padStart(4,'0'),verified:false,attempts:0,blockedUntil:0,createdAt:FieldValue.serverTimestamp()});
   return {required:true};
  }
  if(record.get('status')!=='ON_THE_WAY'||!stored.exists)throw new HttpsError('failed-precondition','El pedido debe estar recogido y sincronizado');
  const saved=stored.data(),now=Date.now();
  if(saved.blockedUntil>now)return {limited:true};
  if(timingSafeEqual(Buffer.from(saved.pin),Buffer.from(d.pin))){
   tx.update(secret,{verified:true,verifiedAt:FieldValue.serverTimestamp(),attempts:0,blockedUntil:0});return {verified:true};
  }
  const attempts=saved.blockedUntil>0?1:(saved.attempts||0)+1;
  tx.update(secret,{attempts,blockedUntil:attempts>=5?now+10*60*1000:0});return {invalid:true};
 });
 if(result.limited)throw new HttpsError('resource-exhausted','Espera diez minutos o contacta a soporte');
 if(result.invalid)throw new HttpsError('permission-denied','PIN incorrecto');
 return result;
}
module.exports={handleDeliveryPin};
