const MODEL='gemini-3.8-flash';
let cachedToken;
async function accessToken() {
  if (cachedToken && cachedToken.expires>Date.now()+60000) return cachedToken.value;
  const response=await fetch('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
    {headers:{'Metadata-Flavor':'Google'},signal:AbortSignal.timeout(5000)});
  if (!response.ok) throw Error(`IDENTITY_${response.status}`);
  const token=await response.json();
  cachedToken={value:token.access_token,expires:Date.now()+token.expires_in*1000};
  return cachedToken.value;
}
async function generateGemini(body) {
  const project=process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || require('firebase-admin/app').getApp().options.projectId;
  if (project!=='chaski-rider') throw Error('PROJECT_NOT_CONFIGURED');
  const response=await fetch(`https://aiplatform.googleapis.com/v1/projects/${project}/locations/global/publishers/google/models/${MODEL}:generateContent`,{
    method:'POST',headers:{Authorization:`Bearer ${await accessToken()}`,'Content-Type':'application/json'},
    body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
  if (!response.ok) throw Error(`VERTEX_${response.status}`);
  return response.json();
}
module.exports={generateGemini,MODEL};
