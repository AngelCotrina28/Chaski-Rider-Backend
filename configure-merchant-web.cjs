const cli=require('./functions/node_modules/firebase-tools/lib/auth');
const dependency=require('node:module').createRequire(require('node:path').resolve('functions/package.json'));
const {initializeApp}=dependency('firebase-admin/app');
const {getAuth}=dependency('firebase-admin/auth');
async function main(){
  const account=cli.getGlobalDefaultAccount();
  if(!account)throw Error('Firebase CLI session unavailable');
  const tokens=await cli.getAccessToken(account.tokens.refresh_token,['https://www.googleapis.com/auth/cloud-platform']);
  const headers={Authorization:'Bearer '+tokens.access_token,'Content-Type':'application/json'};
  async function request(url,method='GET',body){
    const r=await fetch(url,{method,headers,...(body?{body:JSON.stringify(body)}:{})});
    if(!r.ok)throw Error('Configuration HTTP '+r.status+': '+(await r.text()).slice(0,400));
    return r.json();
  }
  const app=initializeApp({projectId:'chaski-rider',credential:{getAccessToken:async()=>({access_token:tokens.access_token,expires_in:3000})}});
  const auth=getAuth(app),email='chaskirider@gmail.com';
  let user;
  try{user=await auth.getUserByEmail(email);}catch(e){if(e.code!=='auth/user-not-found')throw e;user=await auth.createUser({email,displayName:'Operador Chaski'});}
  await auth.setCustomUserClaims(user.uid,{...(user.customClaims||{}),merchantChatOperator:true});
  const configUrl='https://identitytoolkit.googleapis.com/admin/v2/projects/chaski-rider/config';
  const config=await request(configUrl);
  const domains=[...new Set([...(config.authorizedDomains||[]),'chaski-rider-establecimientos.web.app','chaski-rider-establecimientos.firebaseapp.com'])];
  if(domains.length!==(config.authorizedDomains||[]).length)await request(configUrl+'?updateMask=authorizedDomains','PATCH',{authorizedDomains:domains});
  const fieldUrl='https://firestore.googleapis.com/v1/projects/chaski-rider/databases/(default)/collectionGroups/deliveryRecords/fields/updatedAt';
  const field=await request(fieldUrl);
  const indexes=(field.indexConfig?.indexes||[]).map(i=>({queryScope:i.queryScope,fields:i.fields.map(f=>({...f}))}));
  let operation=null;
  if(!indexes.some(i=>i.queryScope==='COLLECTION_GROUP'&&i.fields.some(f=>f.fieldPath==='updatedAt'&&f.order==='DESCENDING'))){
    indexes.push({queryScope:'COLLECTION_GROUP',fields:[{fieldPath:'updatedAt',order:'DESCENDING'}]});
    operation=await request(fieldUrl+'?updateMask=indexConfig','PATCH',{name:field.name,indexConfig:{indexes}});
  }
  console.log(JSON.stringify({operatorEmail:email,operatorEnabled:true,authorizedDomainsReady:true,indexOperation:operation?.name||'already-configured'}));
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
