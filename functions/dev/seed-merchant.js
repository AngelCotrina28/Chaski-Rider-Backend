const {initializeApp}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getFirestore,Timestamp}=require('firebase-admin/firestore');
async function main(){
  if(!process.env.FIRESTORE_EMULATOR_HOST||!process.env.FIREBASE_AUTH_EMULATOR_HOST)throw Error('Local emulators required');
  initializeApp({projectId:'demo-chaski-rider'});
  const auth=getAuth(),db=getFirestore();
  for(const [uid,email,role] of [['merchant-local','chaskirider@gmail.com',true],['unauthorized-local','rider@local.test',false]]){
    try{await auth.createUser({uid,email,emailVerified:true});}catch(e){if(e.code!=='auth/uid-already-exists')throw e;}
    await auth.setCustomUserClaims(uid,{merchantChatOperator:role});
  }
  for(const [id,name,status] of [['local-order-1','La Cocina de Pueblo Libre','AT_MERCHANT'],['local-order-2','Panadería San Miguel','ON_THE_WAY']]){
    const ref=db.doc('riders/rider-local/deliveryRecords/'+id);
    await ref.set({orderId:id,riderId:'rider-local',merchantName:name,status,acceptedAt:Date.now()-120000,updatedAt:Timestamp.now(),
      pickup:{latitude:-12,longitude:-77},destination:{latitude:-12.01,longitude:-77.01}});
    await ref.collection('chats').doc('MERCHANT').collection('messages').doc('rider-message').set({orderId:id,channel:'MERCHANT',
      senderId:'rider-local',senderRole:'RIDER',text:'Buenas tardes, estoy en la entrada del local.',createdAt:Timestamp.now()});
  }
  console.log('Local merchant fixtures ready');
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
