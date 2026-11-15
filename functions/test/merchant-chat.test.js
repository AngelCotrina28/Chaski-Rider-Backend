const {test}=require('node:test');
const assert=require('node:assert/strict');
const {handleMerchantChat,identifier,summary}=require('../merchant-chat-core');
const operator={uid:'operator',token:{merchantChatOperator:true}};
test('merchant endpoint requires authentication and operator role',async()=>{
  await assert.rejects(()=>handleMerchantChat({}, {data:{action:'list'}}),{code:'unauthenticated'});
  await assert.rejects(()=>handleMerchantChat({}, {auth:{uid:'rider',token:{}},data:{action:'list'}}),{code:'permission-denied'});
});
test('cannot request customer support or arbitrary paths',async()=>{
  for(const data of [{action:'customer'},{action:'conversation',riderId:'a',orderId:'b',channel:'CUSTOMER'},
    {action:'conversation',riderId:'../alice',orderId:'b'}])
    await assert.rejects(()=>handleMerchantChat({}, {auth:operator,data}),{code:'invalid-argument'});
  assert.throws(()=>identifier('a/b'),{code:'invalid-argument'});
});
test('order summary never exposes profiles locations or money',()=>{
  const result=summary({id:'order',ref:{parent:{parent:{id:'rider'}}},data:()=>({merchantName:'Local',status:'ACCEPTED',
    pickup:{latitude:1},destination:{latitude:2},bankInfo:{cci:'private'},updatedAt:{toMillis:()=>1000}})});
  assert.deepEqual(Object.keys(result),['orderId','riderId','merchantName','status','updatedAt','acceptedAt']);
  assert.equal(result.merchantName,'Local');
});
