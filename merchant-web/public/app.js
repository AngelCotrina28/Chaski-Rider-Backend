import {initializeApp} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,signInWithCredential,signOut,onAuthStateChanged,setPersistence,browserSessionPersistence,connectAuthEmulator} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import {getFunctions,httpsCallable,connectFunctionsEmulator} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-functions.js';

const $=id=>document.getElementById(id);
const stages={ACCEPTED:'Aceptado',AT_MERCHANT:'En establecimiento',ON_THE_WAY:'En camino al cliente',DELIVERED:'Entregado',CANCELLED:'Cancelado'};
let user=null,authorized=false,orders=[],selected=null,messages=[],sending=false,conversationBusy=false,listBusy=false,epoch=0;
const memoryDrafts=new Map();
function status(message=''){$('status').textContent=message;$('status').hidden=!message;}
function time(value){return value?new Intl.DateTimeFormat('es-PE',{dateStyle:'short',timeStyle:'short'}).format(new Date(value)):'Hora pendiente';}
function errorText(error){return ({'auth/popup-closed-by-user':'Se cerró el acceso de Google. Puedes intentarlo nuevamente.',
  'auth/popup-blocked':'Permite la ventana de Google para iniciar sesión.',
  'functions/permission-denied':'Esta cuenta no tiene permiso para atender establecimientos.',
  'functions/failed-precondition':'El recojo terminó. Este chat está en lectura.',
  'functions/unavailable':'No hay conexión con el servicio. Conservamos tu borrador.',
  'functions/deadline-exceeded':'No se confirmó la operación. Revisa la conversación antes de reintentar.',
  'functions/not-found':'El pedido ya no está disponible.'})[error.code]||'No se pudo completar la operación. Comprueba la conexión y vuelve a intentar.';}
function key(order=selected){return user&&order?`${user.uid}/${order.riderId}/${order.orderId}`:null;}
function draft(){const id=key();if(!memoryDrafts.has(id)){
  let stored;try{stored=JSON.parse(sessionStorage.getItem('merchant-draft:'+id));}catch{}
  memoryDrafts.set(id,stored&&typeof stored.id==='string'&&typeof stored.body==='string'?stored:{id:crypto.randomUUID(),body:''});
}return memoryDrafts.get(id);}
function saveDraft(){try{sessionStorage.setItem('merchant-draft:'+key(),JSON.stringify(draft()));}catch{}}
function writable(){return selected&&['ACCEPTED','AT_MERCHANT'].includes(selected.status);}
function updateComposer(){const open=writable();$('composer').hidden=!open;$('readonly').hidden=!!open;$('text').disabled=sending;$('send').disabled=sending||!$('text').value.trim();$('send').textContent=sending?'Enviando…':'Enviar mensaje';$('characters').textContent=`${$('text').value.length} / 2000`;}
function badge(stage){const span=document.createElement('span');span.className='badge'+(['ACCEPTED','AT_MERCHANT'].includes(stage)?' open':'');span.textContent=stages[stage]||'Estado no disponible';return span;}
function renderOrders(){
  const text=$('search').value.trim().toLocaleLowerCase();const visible=orders.filter(o=>o.merchantName.toLocaleLowerCase().includes(text));
  $('count').textContent=String(orders.length);$('orders').replaceChildren();
  if(!visible.length){const p=document.createElement('p');p.className='hint';p.textContent=text?'No hay coincidencias.':'Todavía no hay pedidos registrados. Usa Actualizar pedidos para consultar de nuevo.';$('orders').append(p);}
  for(const order of visible){const button=document.createElement('button');button.className='order'+(key(order)===key()?' selected':'');button.disabled=sending;
    const title=document.createElement('strong');title.textContent=order.merchantName;const date=document.createElement('small');date.textContent=time(order.acceptedAt||order.updatedAt);
    button.append(title,badge(order.status),date);button.addEventListener('click',()=>select(order));$('orders').append(button);}
}
function renderConversation(){
  $('empty').hidden=!!selected;$('conversation').hidden=!selected;if(!selected)return;
  $('merchant').textContent=selected.merchantName;$('order-reference').textContent=`Pedido · ${time(selected.acceptedAt||selected.updatedAt)}`;
  $('stage').textContent=stages[selected.status]||selected.status;$('stage').className=badge(selected.status).className;
  const box=$('messages'),nearBottom=box.scrollHeight-box.scrollTop-box.clientHeight<100;
  const signature=messages.map(m=>m.id).join('|');
  if(box.dataset.signature!==signature||box.dataset.order!==key()){
    const changed=box.dataset.order!==key();box.replaceChildren();
    if(!messages.length){const p=document.createElement('p');p.className='message-empty';p.textContent='Aún no hay mensajes. Puedes iniciar la coordinación con el repartidor.';box.append(p);}
    for(const message of messages){const item=document.createElement('div');item.className='bubble'+(message.senderRole==='MERCHANT'?' own':'');
      const label=document.createElement('div');label.className='bubble-label';label.textContent=`${message.senderRole==='MERCHANT'?'Establecimiento':'Repartidor'} · ${time(message.createdAt)}`;
      const body=document.createElement('div');body.className='bubble-body';body.textContent=message.text;item.append(label,body);box.append(item);}
    box.dataset.signature=signature;box.dataset.order=key();if(changed||nearBottom)box.scrollTop=box.scrollHeight;
  }
  updateComposer();
}
let call;
async function refreshOrders(){if(!authorized||listBusy)return;const generation=epoch;listBusy=true;$('refresh').disabled=true;
  try{const data=(await call({action:'list'})).data;if(generation!==epoch)return;orders=data.orders;$('list-note').textContent=data.hasMore?'Se muestran los 30 pedidos más recientes.':'';renderOrders();status();}
  catch(error){if(generation===epoch)status(errorText(error));}finally{listBusy=false;$('refresh').disabled=false;}}
async function readConversation(){if(!authorized||!selected||conversationBusy)return;const generation=epoch,target=key(),order=selected;conversationBusy=true;
  try{const data=(await call({action:'conversation',riderId:order.riderId,orderId:order.orderId})).data;if(generation!==epoch||target!==key())return;
    selected=data.order;messages=data.messages;$('history-note').hidden=!data.hasMore;orders=orders.map(o=>key(o)===target?selected:o);renderOrders();renderConversation();}
  catch(error){if(generation===epoch&&target===key())status(errorText(error));}finally{conversationBusy=false;}}
async function select(order){if(sending)return;selected=order;messages=[];$('messages').dataset.order='';$('text').value=draft().body;renderOrders();renderConversation();await readConversation();}
$('search').addEventListener('input',renderOrders);$('refresh').addEventListener('click',refreshOrders);
$('text').addEventListener('input',()=>{const value=draft();if(messages.some(m=>m.id===value.id&&m.text!==$('text').value.trim()))value.id=crypto.randomUUID();value.body=$('text').value;saveDraft();updateComposer();});
$('composer').addEventListener('submit',async event=>{event.preventDefault();if(sending||!writable()||!$('text').value.trim())return;
  const target=key(),value=draft(),order=selected,generation=epoch;value.body=$('text').value;sending=true;updateComposer();renderOrders();status();
  try{await call({action:'send',riderId:order.riderId,orderId:order.orderId,messageId:value.id,text:value.body});
    if(generation!==epoch||target!==key())return;memoryDrafts.delete(target);try{sessionStorage.removeItem('merchant-draft:'+target);}catch{}$('text').value='';await readConversation();}
  catch(error){if(generation===epoch)status(errorText(error));}
  finally{sending=false;updateComposer();renderOrders();}
});
async function boot(){
  $('google').disabled=true;
  const local=['localhost','127.0.0.1'].includes(location.hostname)&&new URLSearchParams(location.search).get('emulator')==='1';
  const config=local?{apiKey:'local-emulator',projectId:'demo-chaski-rider',authDomain:'localhost'}:await fetch('/__/firebase/init.json').then(r=>{if(!r.ok)throw Error('Config unavailable');return r.json();});
  const app=initializeApp(config),auth=getAuth(app),functions=getFunctions(app,'us-central1');
  if(local){connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});connectFunctionsEmulator(functions,'127.0.0.1',5001);}
  if(local){
    const button=document.createElement('button');button.className='secondary';button.textContent='Entrar al emulador local';
    button.addEventListener('click',async()=>{try{
      const encode=value=>btoa(JSON.stringify(value)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
      const token=encode({alg:'none',typ:'JWT'})+'.'+encode({sub:'merchant-local',email:'chaskirider@gmail.com',email_verified:true,
        iss:'https://accounts.google.com',aud:'local-emulator',iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600})+'.';
      await signInWithCredential(auth,GoogleAuthProvider.credential(token));
    }catch(error){status(errorText(error));}});
    $('login').append(button);
  }
  await setPersistence(auth,browserSessionPersistence);call=httpsCallable(functions,'merchantChat',{timeout:25000});
  $('google').addEventListener('click',async()=>{try{status();const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});await signInWithPopup(auth,provider);}catch(error){status(errorText(error));}});
  async function logout(){const prefix='merchant-draft:'+user?.uid+'/';for(const k of Object.keys(sessionStorage)){if(k.startsWith(prefix))sessionStorage.removeItem(k);}await signOut(auth);}
  $('logout').addEventListener('click',logout);$('switch').addEventListener('click',logout);
  onAuthStateChanged(auth,async account=>{const generation=++epoch;user=account;authorized=false;orders=[];selected=null;messages=[];memoryDrafts.clear();renderConversation();
    $('messages').replaceChildren();$('orders').replaceChildren();$('text').value='';
    $('identity').textContent=account?.email||'';$('logout').hidden=!account;$('workspace').hidden=true;$('denied').hidden=true;$('login').hidden=!!account;$('google').disabled=false;status();
    if(!account)return;
    try{const token=await account.getIdTokenResult(true);if(generation!==epoch)return;authorized=token.claims.merchantChatOperator===true;
      $('denied').hidden=authorized;$('workspace').hidden=!authorized;if(authorized)await refreshOrders();}
    catch(error){status(errorText(error));}
  });
  setInterval(()=>{if(!document.hidden)readConversation();},5000);
  setInterval(()=>{if(!document.hidden)refreshOrders();},30000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){refreshOrders();readConversation();}});
}
boot().catch(()=>status('No se pudo preparar el acceso. Recarga la página y comprueba tu conexión.'));
