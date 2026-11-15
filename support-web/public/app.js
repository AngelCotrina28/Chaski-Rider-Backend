import {initializeApp} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import {getAuth,setPersistence,browserSessionPersistence,onAuthStateChanged,GoogleAuthProvider,signInWithPopup,signInWithCredential,connectAuthEmulator,signOut} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import {getFunctions,httpsCallable,connectFunctionsEmulator} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-functions.js';
const $=id=>document.getElementById(id), text=(id,value)=>{$(id).textContent=value;};
let auth,call,user=null,tickets=[],selected=null,generation=0,busy=false,reading=false,listing=false,messageId=null;
const date=value=>value?new Date(value).toLocaleString('es-PE'):'Confirmando fecha';
const topics={EMERGENCY:'Accidente o situación de riesgo',LOCAL_CLOSED:'Local cerrado',ORDER_NOT_READY:'Pedido no listo',CUSTOMER_UNREACHABLE:'Cliente no responde',ADDRESS_PROBLEM:'Problema con dirección',ORDER_OTHER:'Otro problema del pedido',REGISTRATION:'Registro y documentos',ACCESS:'Acceso',PAYMENT:'Ganancias y pagos',LOCATION:'Ubicación',APP_OTHER:'Uso de la app'};
const stage={ACCEPTED:'Aceptado',AT_MERCHANT:'En el local',ON_THE_WAY:'En camino al cliente',DELIVERED:'Entregado',CANCELLED:'Cancelado'};
const incidents={LOCAL_CLOSED:'Local cerrado',ORDER_UNAVAILABLE:'Pedido no disponible',VEHICLE_PROBLEM:'Problema con el vehículo',CUSTOMER_UNREACHABLE:'Cliente no responde',ADDRESS_PROBLEM:'Problema con la dirección',OTHER:'Otro problema'};
function error(e){text('error',e?.message || 'No se pudo completar la operación. Revisa la conexión y vuelve a intentar.');}
function key(){return user&&selected?`support-draft:${user.uid}/${selected.riderId}/${selected.id}`:null;}
function saveDraft(){const k=key();if(k)sessionStorage.setItem(k,JSON.stringify({body:$('body').value,id:messageId}));}
function reset(){selected=null;tickets=[];messageId=null;busy=false;for(const id of ['send','body','close','refresh'])$(id).disabled=false;text('tickets','');text('messages','');text('title','Selecciona un caso');text('context','');text('location','');text('status','');text('error','');$('body').value='';$('composer').hidden=true;$('close').hidden=true;}
function renderList(){
  const filter=$('filter').value, rows=tickets.filter(t=>filter==='ALL'||(filter==='URGENT'?t.status==='OPEN'&&t.priority==='URGENT':t.status===filter));
  rows.sort((a,b)=>(b.priority==='URGENT')-(a.priority==='URGENT')||b.createdAt-a.createdAt);
  $('tickets').replaceChildren();
  if(!rows.length)text('tickets','No hay casos en este filtro.');
  for(const t of rows){const button=document.createElement('button');button.textContent=`${t.priority==='URGENT'?'URGENTE · ':''}${topics[t.topic]||t.topic}\n${t.status==='OPEN'?'Abierto':'Cerrado'} · ${date(t.createdAt)}\n${t.order?.merchantName||'Consulta general'}`;
    button.setAttribute('aria-pressed',String(selected?.id===t.id&&selected?.riderId===t.riderId));button.disabled=busy;
    button.onclick=()=>select(t);$('tickets').append(button);}
}
async function list(){if(!user||listing)return;listing=true;const g=generation;try{const r=(await call({action:'list'})).data;if(g!==generation)return;tickets=r.tickets;renderList();text('limit',r.hasMore?'Se muestran los 50 casos más recientes.':'Casos recientes');}catch(e){if(g===generation)error(e);}finally{listing=false;}}
function select(t){if(busy)return;saveDraft();selected=t;messageId=null;$('body').value='';$('composer').hidden=true;$('close').hidden=true;text('title','Cargando caso…');text('context','');text('location','');text('status','');try{const d=JSON.parse(sessionStorage.getItem(key())||'null');if(d){$('body').value=d.body;messageId=d.id;}}catch{}renderList();text('messages','Cargando conversación…');read();}
async function read(){
  if(!user||!selected||reading)return;reading=true;const g=generation,k=key(),target=selected;
  try{const r=(await call({action:'conversation',riderId:target.riderId,ticketId:target.id})).data;
    if(g!==generation||k!==key())return;selected=r.ticket;
    text('title',`${r.ticket.priority==='URGENT'?'URGENTE · ':''}${topics[r.ticket.topic]||r.ticket.topic}`);
    const o=r.ticket.order;text('context',o?`${o.merchantName} · ${stage[o.orderStatus]||(o.pickedUp?'Producto recogido':'Antes del recojo')}\nPedido: ${o.orderId}${o.problemCategory?' · Incidencia: '+(incidents[o.problemCategory]||'Otro problema'):''}`:'Sin pedido vinculado');
    const p=r.ticket.location;text('location',p?`Ubicación adjunta: ${p.latitude}, ${p.longitude} · Capturada ${date(p.capturedAt)}`:'Sin ubicación adjunta');
    const box=$('messages'),bottom=box.scrollHeight-box.scrollTop-box.clientHeight<80;box.replaceChildren();
    for(const m of [{sender:'RIDER',body:r.ticket.body,createdAt:r.ticket.createdAt},...r.messages]){const node=document.createElement('div');node.className='message'+(m.sender==='SUPPORT'?' support':'');node.textContent=`${m.sender==='SUPPORT'?'Soporte':'Repartidor'} · ${date(m.createdAt)}\n${m.body}`;box.append(node);}
    if(bottom)box.scrollTop=box.scrollHeight;
    if(messageId&&r.messages.some(m=>m.id===messageId&&m.sender==='SUPPORT'&&m.body!==$('body').value.trim()))messageId=null;
    const open=r.ticket.status==='OPEN';$('composer').hidden=!open;$('close').hidden=!open;
    text('status',`${open?'Caso abierto':'Caso cerrado · Historial disponible'}${r.hasMore?' · Se muestran los 100 mensajes más recientes.':''}`);
  }catch(e){if(g===generation&&k===key())error(e);}finally{reading=false;}
}
function lock(value){busy=value;for(const id of ['send','body','close','refresh'])$(id).disabled=value;renderList();}
$('body').oninput=saveDraft;
$('composer').onsubmit=async event=>{event.preventDefault();if(!selected||busy||!$('body').value.trim())return;
  messageId ||= crypto.randomUUID();saveDraft();const k=key(),g=generation,target=selected,body=$('body').value.trim();lock(true);text('error','');
  try{await call({action:'send',riderId:target.riderId,ticketId:target.id,messageId,body});if(g!==generation||k!==key())return;sessionStorage.removeItem(k);$('body').value='';messageId=null;await read();}
  catch(e){if(g===generation)error(e);}finally{if(g===generation)lock(false);}};
$('close').onclick=async()=>{if(!selected||busy||!confirm('¿Cerrar este caso? El repartidor podrá leer el historial, pero no enviar más mensajes. Esto no cambia su pedido.'))return;
  const g=generation,target=selected;lock(true);try{await call({action:'close',riderId:target.riderId,ticketId:target.id});if(g!==generation)return;await read();await list();}catch(e){if(g===generation)error(e);}finally{if(g===generation)lock(false);}};
$('filter').onchange=renderList;$('refresh').onclick=()=>{list();read();};
$('logout').onclick=async()=>{saveDraft();for(const k of Object.keys(sessionStorage))if(k.startsWith(`support-draft:${user?.uid}/`))sessionStorage.removeItem(k);await signOut(auth);};
try{
  const local=['localhost','127.0.0.1'].includes(location.hostname)&&new URLSearchParams(location.search).get('emulator')==='1';
  const config=local?{apiKey:'local-emulator',projectId:'demo-chaski-rider',authDomain:'localhost'}:await fetch('/__/firebase/init.json').then(r=>{if(!r.ok)throw Error('No se pudo cargar Firebase');return r.json();});
  const app=initializeApp(config);auth=getAuth(app);const functions=getFunctions(app,'us-central1');
  if(local){connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});connectFunctionsEmulator(functions,'127.0.0.1',5001);
    const button=document.createElement('button');button.textContent='Entrar al emulador local';button.onclick=async()=>{try{
      const encode=value=>btoa(JSON.stringify(value)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
      const token=encode({alg:'none',typ:'JWT'})+'.'+encode({sub:'support-local',email:'support@local.test',email_verified:true,
        iss:'https://accounts.google.com',aud:'local-emulator',iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600})+'.';
      await signInWithCredential(auth,GoogleAuthProvider.credential(token));
    }catch(e){error(e);}};$('login').append(button);}
  call=httpsCallable(functions,'supportDesk',{timeout:25000});await setPersistence(auth,browserSessionPersistence);
  $('google').onclick=async()=>{try{const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});await signInWithPopup(auth,provider);}catch(e){error(e);}};
  onAuthStateChanged(auth,async account=>{const g=++generation;user=null;reset();$('workspace').hidden=true;$('login').hidden=false;$('logout').hidden=!account;text('account',account?.email||'');if(!account)return;
    try{const token=await account.getIdTokenResult(true);if(g!==generation)return;if(token.claims.supportOperator!==true){text('error','Esta cuenta no está habilitada para soporte.');return;}user=account;$('login').hidden=true;$('workspace').hidden=false;await list();}catch(e){error(e);}});
  setInterval(()=>{if(!document.hidden)read();},5000);setInterval(()=>{if(!document.hidden)list();},30000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){list();read();}});
}catch(e){error(e);$('google').disabled=true;}
