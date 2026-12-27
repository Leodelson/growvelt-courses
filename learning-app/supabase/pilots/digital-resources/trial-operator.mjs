import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {parseEnv} from 'node:util';
import {parsePaystackVerifiedTransaction} from '../../../app/lib/payments/paystack-core.ts';

const query=sql=>{
 const {rows}=JSON.parse(execFileSync('supabase',['db','query','--linked',sql,'-o','json'],
   {encoding:'utf8',windowsHide:true,timeout:60000,stdio:['ignore','pipe','pipe']}));
 if(rows.length!==1)throw Error('Expected one trial');
 return rows[0];
};
async function run(){
 const key=parseEnv(readFileSync(process.env.RESOURCE_TEST_ENV_FILE||'.env.local','utf8')).RESOURCE_PAYSTACK_TEST_KEY;
 if(!/^sk_test_[a-zA-Z0-9]+$/.test(key||''))throw Error();
 const order=query('select ref,checkout_url is not null as issued,verified_at is not null as paid,reversed_at is not null as reversed from resource_pilot.checkout_trial where expires_at>now()');
 if(!/^[0-9a-f-]{36}$/.test(order.ref))throw Error();
 if(order.reversed||order.paid)return console.log(order.reversed?'Trial reversed':'Verified already');
 const reference='GR-'+order.ref, email='growvelt-resource-test@example.com';
 const init=process.argv[2]==='initialize';
 if(init&&order.issued)return console.log('Existing trial link retained');
 if(!init&&process.argv[2]!=='verify')throw Error();
 const res=await fetch('https://api.paystack.co/transaction/'+(init?'initialize':'verify/'+reference),{
   redirect:'error',signal:AbortSignal.timeout(15000),method:init?'POST':'GET',
   headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
   body:init?JSON.stringify({email,amount:'400000',currency:'NGN',reference,
    callback_url:'https://www.growvelt.com/dashboard/resources/trial',metadata:{product:'growvelt_resource_trial'}}):undefined
 });
 const {data,status}=await res.json();
 if(!res.ok||status!==true||data?.reference!==reference)throw Error();
 const guard=" where ref='"+order.ref+"' and verified_at is null and expires_at>now()";
 if(init){
   const url=data.authorization_url;
   if(typeof url!=='string'||!/^https:\/\/checkout\.paystack\.com\/[a-zA-Z0-9_-]+$/.test(url))throw Error();
   query("update resource_pilot.checkout_trial set checkout_url='"+url+"'"+guard+" and checkout_url is null returning true");
   return console.log('One sandbox checkout ready');
 }
 const result=parsePaystackVerifiedTransaction(data,reference,'test','NGN');
 if(!result.ok||result.transaction.status!=='success'||data.customer?.email!==email||
   data.metadata?.product!=='growvelt_resource_trial')throw Error();
 const {transactionId:id,amountMinor:amount,requestedAmountMinor:price,feesMinor:fee}=result.transaction;
 if(price!==400000||!/^\d+$/.test(id)||!Number.isSafeInteger(amount)||!Number.isSafeInteger(fee))throw Error();
 query('update resource_pilot.checkout_trial set transaction_id='+id+',charged='+amount+',fee='+fee+
   ',verified_at=now(),checkout_url=null'+guard+' and checkout_url is not null returning true');
 console.log('Test payment verified once');
}
run().catch(()=>{console.error('Trial unavailable or payment not verified. No access granted by this check.');process.exitCode=1});
