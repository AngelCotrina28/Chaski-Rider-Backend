const {initializeApp}=require('firebase-admin/app'),{getAuth}=require('firebase-admin/auth'),{getFirestore,Timestamp}=require('firebase-admin/firestore');
async function main(){
 if(!process.env.FIRESTORE_EMULATOR_HOST||!process.env.FIREBASE_AUTH_EMULATOR_HOST)throw Error('Local emulators only');
 initializeApp({projectId:'demo-chaski-rider'});const auth=getAuth();
 try{await auth.createUser({uid:'support-local',email:'support@local.test',emailVerified:true});}catch(e){if(e.code!=='auth/uid-already-exists')throw e;}
 await auth.setCustomUserClaims('support-local',{supportOperator:true});const db=getFirestore();
 await db.doc('riders/rider-local/supportTickets/local-case').set({topic:'CUSTOMER_UNREACHABLE',category:'ORDER',body:'El cliente no responde y estoy esperando en el destino.',
 status:'OPEN',priority:'NORMAL',createdAt:Timestamp.now(),order:{orderId:'local-order',merchantName:'La Cocina de Pueblo Libre',orderStatus:'ON_THE_WAY',problemCategory:'CUSTOMER_UNREACHABLE'},location:null});
 await db.doc('riders/rider-local/supportTickets/local-urgent').set({topic:'EMERGENCY',category:'SAFETY',body:'Necesito apoyo con mi pedido después de un accidente. Ya estoy en un lugar seguro.',
 status:'OPEN',priority:'URGENT',createdAt:Timestamp.now(),order:null,location:{latitude:-12.04,longitude:-77.03,capturedAt:Date.now()}});
 console.log('Local support fixtures ready');
}main().catch(e=>{console.error(e.message);process.exitCode=1;});
