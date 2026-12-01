// Sabora-only V2 transport. V1 framing remains available to the disposable lab.
// This is an artifact transfer protocol, never an authorization to invoke Docker.
import {createReadStream,lstatSync,readFileSync,writeFileSync} from 'node:fs';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join,resolve} from 'node:path';
import {renderRollbackEnvelope} from './sabora-release-rollback-request.mjs';
import {verifyGitHubReleaseAuthorizationV2} from './sabora-release-authorization-v2.mjs';

export const RELEASE_WIRE_NAMES=Object.freeze(['api','web','compose_operational','compose_web']);
const MAX_BYTES=Object.freeze([768*1024*1024,768*1024*1024,262144,262144]);
function stop(code){throw Error('sabora_wire_stop:'+code);}
async function writePart(out,b){
 if(out.destroyed)stop('destination_closed');
 if(!out.write(b))await once(out,'drain');
}
export async function sendReleaseBundle(out,{approvalB64,signatureB64,manifestBytes,paths}){
 const v2=signatureB64===undefined;
 if(!Buffer.isBuffer(manifestBytes)||manifestBytes.length<10||manifestBytes.length>32768||
   !Array.isArray(paths)||paths.length!==4||
   !(v2?[approvalB64]:[approvalB64,signatureB64]).every(v=>typeof v==='string'&&/^[A-Za-z0-9+/]+={0,2}$/.test(v)))
  stop('invalid_sender_input');
 const sizes=paths.map((path,i)=>{
  const st=lstatSync(path);
  if(!st.isFile()||st.nlink!==1||st.size<1||st.size>MAX_BYTES[i])
   stop('invalid_source_file');
  return st.size;
 });
 const header=JSON.stringify(v2?{protocol:'sabora-release-wire/v2',approvalB64,
  manifestB64:manifestBytes.toString('base64')}:{protocol:'sabora-release-wire/v1',approvalB64,signatureB64,
  manifestB64:manifestBytes.toString('base64')})+'\n';
 if(Buffer.byteLength(header)>49152)stop('header_too_large');
 await writePart(out,Buffer.from(header));
 for(let i=0;i<paths.length;i++){
  const length=Buffer.alloc(8);
  length.writeBigUInt64BE(BigInt(sizes[i]));
  await writePart(out,length);
  let actual=0;
  for await(const buf of createReadStream(paths[i],{highWaterMark:65536})){
   actual+=buf.length;
   if(actual>sizes[i])stop('changed_source_during_transfer');
   await writePart(out,buf);
  }
  if(actual!==sizes[i])stop('truncated_source_during_transfer');
 }
 out.end();
}
export async function sendReleaseRequestV2(out,{operation,approvalB64,manifestBytes,paths}){
 if(typeof approvalB64!=='string'||approvalB64.length>8192||
  !/^[A-Za-z0-9+/]+={0,2}$/.test(approvalB64))stop('invalid_v2_request');
 const raw=Buffer.from(approvalB64,'base64').toString('utf8');
 if(operation==='deploy'&&!Buffer.isBuffer(manifestBytes))stop('expected_package_directory');
 if(operation==='rollback'&&(manifestBytes!==undefined||paths!==undefined))stop('rollback_no_package');
 const manifestSha256=manifestBytes&&createHash('sha256').update(manifestBytes).digest('hex');
 let approval;
 try{approval=JSON.parse(raw);}catch{stop('invalid_v2_request');}
 verifyGitHubReleaseAuthorizationV2(raw,{operation,sha:approval?.releaseSha,manifestSha256});
 if(operation==='rollback'){
  out.end(renderRollbackEnvelope({approvalB64}));
  return;
 }
 await sendReleaseBundle(out,{approvalB64,manifestBytes,paths});
}

// This validates a normal response from the authenticated SSH host. The host
// journal remains authoritative if transport or receipt publication fails.
export function verifyReleaseDelivery(bytes,{releaseSha,operation,authorizationId,environment='production'}){
 if(!Buffer.isBuffer(bytes)||bytes.length>4096)stop('invalid_controller_result_reconcile');
 let value;
 try{value=JSON.parse(bytes.toString('utf8'));}catch{stop('invalid_controller_result_reconcile');}
 const expected={schema:'sabora-controller-result/v1',releaseSha,operation,authorizationId,state:'healthy',
  durablyRecorded:true,environment,operationalAcceptance:false};
 if(!value||Object.keys(value).length!==Object.keys(expected).length||
  Object.entries(expected).some(([field,expectedValue])=>!Object.hasOwn(value,field)||value[field]!==expectedValue)||
  !/^[a-f0-9]{40}$/.test(releaseSha??'')||!['deploy','rollback'].includes(operation)||
  !/^(?:GH[1-9][0-9]{5,19}-A[1-9][0-9]{0,4}|IS[0-9]{12})$/.test(authorizationId??''))
  stop('invalid_controller_result_reconcile');
 return expected;
}

const self=process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1]);
if(self){
 try{
  const [mode,operation,path,...extra]=process.argv.slice(2);
  if(extra.length||!['deploy','rollback'].includes(operation))stop('invalid_transport_arguments');
  if(mode==='verify-result'&&path){
   if(lstatSync(path).size>4096)stop('invalid_controller_result_reconcile');
   const receipt=verifyReleaseDelivery(readFileSync(path),{operation,releaseSha:process.env.RELEASE_SHA,
    authorizationId:process.env.AUTHORIZATION_ID});
   writeFileSync(path,JSON.stringify(receipt)+'\n');
   process.stdout.write('sabora_release_receipt_verified\n');
  }else if(mode==='send'&&Boolean(path)===(operation==='deploy')){
   await sendReleaseRequestV2(process.stdout,{operation,approvalB64:process.env.SABORA_RELEASE_AUTHORIZATION_B64,
    ...(path?{manifestBytes:readFileSync(join(path,'manifest.json')),
     paths:['api.tar','web.tar','operational.yml','web.yml'].map(name=>join(path,name))}:{})});
  }else stop('invalid_transport_arguments');
 }catch(err){
  process.stderr.write(String(err?.message||err).replace(/[^a-zA-Z0-9:_-]/g,'_')+'\n');
  process.exitCode=1;
 }
}
