import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {verifySupabaseAccessToken} from './auth.mjs';
import {hashRootCredentialId} from './staff-root-credential-id.mjs';

export const ROOT_INITIAL_ENROLLMENT_ROUTINE=
 'sabora.root_bootstrap_enrollment_candidate(text,uuid,uuid,uuid,uuid,text,uuid,bigint,text)';
const SQL='SELECT '+ROOT_INITIAL_ENROLLMENT_ROUTINE.slice(0,ROOT_INITIAL_ENROLLMENT_ROUTINE.indexOf('('))+
 '($1::text,$2::uuid,$3::uuid,$4::uuid,$5::uuid,$6::text,$7::uuid,$8::bigint,$9::text) AS deadline';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BASE64=/^[A-Za-z0-9_-]+$/;
const HEX=/^[0-9a-f]{64}$/;
const denied=()=>Object.assign(Error('root_initial_enrollment_forbidden'),{code:'42501'});
const unavailable=()=>Error('root_initial_enrollment_unavailable');

// With attestation:none WebAuthn supplies a CBOR map with exactly these
// three entries. Read the authenticator flags from the actual bytes sent
// to Auth, never from an independently supplied browser field.
function verifiedRegistrationData(encoded,hostname,credentialId){
 const bytes=Buffer.from(encoded,'base64url');
 if(bytes.toString('base64url')!==encoded||bytes[0]!==0xa3)return false;
 let offset=1,authenticator;
 const read=length=>{
  const field=bytes.subarray(offset,offset+length);
  offset+=length;
  return field;
 };
 const keys=new Set();
 for(let i=0;i<3;i++){
  const size=bytes[offset++]-0x60;
  if(![3,7,8].includes(size))return false;
  const name=read(size).toString('latin1');
  if(keys.has(name))return false;
  keys.add(name);
  if(name==='fmt'){
   if(bytes[offset++]!==0x64||read(4).toString('latin1')!=='none')return false;
  }else if(name==='attStmt'){
   if(bytes[offset++]!==0xa0)return false;
  }else if(name==='authData'){
   const head=bytes[offset++];
   const length=head===0x58?bytes[offset++]:head===0x59?read(2).readUInt16BE():0;
   if(!Number.isSafeInteger(length)||length<55||offset+length>bytes.length)return false;
   authenticator=read(length);
  }else return false;
 }
 if(!authenticator||offset!==bytes.length||(authenticator[32]&0x45)!==0x45||
  !authenticator.subarray(0,32).equals(createHash('sha256').update(hostname).digest()))return false;
 const end=55+authenticator.readUInt16BE(53);
 return end<authenticator.length&&authenticator.subarray(55,end).toString('base64url')===credentialId;
}

export function createRootInitialEnrollment({pool,expectedLogin,expectedUserId,provider,origin,issuer,
 getTrustedKeys,ticketSecret,now=Date.now}={}){
 const base=new URL(origin);
 if(typeof pool?.query!=='function'||!/^[a-z][a-z0-9_]{0,62}$/.test(expectedLogin??'')||
  !UUID.test(expectedUserId??'')||base.protocol!=='https:'||base.origin!==origin||
  typeof getTrustedKeys!=='function'||!(ticketSecret instanceof Uint8Array)||ticketSecret.byteLength!==32||
  !['exchangeRecoveryProof','user','listPasskeys','registrationOptions','verifyRegistration']
   .every(method=>typeof provider?.[method]==='function'))throw unavailable();
 const subject=expectedUserId.toLowerCase();
 const signTicket=fields=>createHmac('sha256',ticketSecret)
  .update(JSON.stringify(['sabora.root-initial-ticket.v1',origin,...fields])).digest('hex');
 async function assertIdentity(accessToken){
  let verified;
  try{verified=verifySupabaseAccessToken(accessToken,{issuer,keys:await getTrustedKeys(),
   now,requireEnrollmentSession:true});}catch{throw denied();}
  if(verified.userId!==subject)throw denied();
  const user=await provider.user(accessToken);
  const confirmed=Date.parse(user?.email_confirmed_at??'');
  if(user?.id!==subject||user.is_anonymous!==false||!Number.isFinite(confirmed)||confirmed>now())throw denied();
  return verified;
 }
 async function execute(action,{enrollmentId,grantKey,sessionId=null,challengeId=null,
  credentialHash=null,receiptId=null,expiresAt=Number.MAX_SAFE_INTEGER}){
  if(!UUID.test(enrollmentId??'')||!HEX.test(grantKey??''))throw denied();
  const expiry=Math.min(now()+10000,expiresAt);
  if(!Number.isSafeInteger(expiry)||expiry<=now())throw denied();
  const args=[action,enrollmentId.toLowerCase(),subject,sessionId,challengeId,credentialHash,receiptId,expiry];
  const proof=createHmac('sha256',Buffer.from(grantKey,'hex'))
   .update(['sabora.root-initial-enrollment.v1',expectedLogin,...args.map(value=>value??'-')].join('\n')).digest('hex');
  const {rows}=await pool.query(SQL,[...args,proof]);
  const deadline=Number(rows?.[0]?.deadline);
  if(rows?.length!==1||!Number.isSafeInteger(deadline)||deadline<=now())throw denied();
  return deadline;
 }
 async function requireEmptyCredentials(){
  const ids=await provider.listPasskeys(subject);
  if(!Array.isArray(ids)||ids.length!==0)throw denied();
 }
 async function checkSession(session){
  const identity=await assertIdentity(session.accessToken);
  const bound={...session,sessionId:identity.sessionId,expiresAt:Math.min(session.expiresAt,identity.expiresAt*1000)};
  return {...bound,expiresAt:Math.min(bound.expiresAt,await execute('check',bound))};
 }
 return Object.freeze({
  async accept({enrollmentId,authorizationCode,authProof}){
   if(typeof authorizationCode!=='string'||authorizationCode.length!==43||!BASE64.test(authorizationCode)||
    Buffer.from(authorizationCode,'base64url').toString('base64url')!==authorizationCode)throw denied();
   const grantKey=createHash('sha256').update(authorizationCode,'utf8').digest('hex');
   const grant={enrollmentId,grantKey};
   await execute('check',grant);
   const exchanged=await provider.exchangeRecoveryProof(authProof);
   const accessToken=exchanged?.accessToken;
   const identity=await assertIdentity(accessToken);
   await requireEmptyCredentials();
   const expiresAt=Math.min(identity.expiresAt*1000,now()+300000);
   const deadline=await execute('bind',{...grant,sessionId:identity.sessionId,expiresAt});
   return {enrollmentId,grantKey,accessToken,expiresAt:Math.min(expiresAt,deadline)};
  },
  async registrationOptions(session){
   const ctx=await checkSession(session);
   await requireEmptyCredentials();
   const response=await provider.registrationOptions(ctx.accessToken),options=response?.options;
   if(!UUID.test(response?.challenge_id??'')||options?.rp?.id!==base.hostname||
    typeof options.challenge!=='string'||options.challenge.length>512||!BASE64.test(options.challenge)||
    !['required','preferred'].includes(options.authenticatorSelection?.userVerification)||
    !Number.isSafeInteger(response.expires_at))
    throw denied();
   const deadline=Math.min(ctx.expiresAt,response.expires_at*1000);
   if(!Number.isSafeInteger(deadline)||deadline<=now())throw denied();
   const fields=[subject,ctx.enrollmentId,ctx.sessionId,response.challenge_id.toLowerCase(),options.challenge,String(deadline)];
   return {options:{...options,attestation:'none',
    authenticatorSelection:{...options.authenticatorSelection,userVerification:'required'}},
    ticket:Buffer.from(JSON.stringify(fields)).toString('base64url')+'.'+signTicket(fields)};
  },
  async register({ticket,credential,...session}){
   const ctx=await checkSession(session);
   let fields,credentialHash;
   try{
    const [raw,sig,...extra]=ticket.split('.');
    if(extra.length||!BASE64.test(raw)||!HEX.test(sig??''))throw denied();
    fields=JSON.parse(Buffer.from(raw,'base64url').toString('utf8'));
    if(!Array.isArray(fields)||fields.length!==6||fields.some(v=>typeof v!=='string')||
     fields[0]!==subject||fields[1]!==ctx.enrollmentId||fields[2]!==ctx.sessionId||
     !UUID.test(fields[3])||!BASE64.test(fields[4])||!Number.isSafeInteger(Number(fields[5]))||Number(fields[5])<=now()||
     !timingSafeEqual(Buffer.from(sig,'hex'),Buffer.from(signTicket(fields),'hex')))throw denied();
    const data=credential?.response;
    if(credential?.type!=='public-key'||credential.id!==credential.rawId||
     typeof data?.clientDataJSON!=='string'||data.clientDataJSON.length>4096||!BASE64.test(data.clientDataJSON)||
     typeof data.attestationObject!=='string'||data.attestationObject.length>32768||!BASE64.test(data.attestationObject))throw denied();
    credentialHash=hashRootCredentialId(credential.id);
    const client=JSON.parse(Buffer.from(data.clientDataJSON,'base64url').toString('utf8'));
    if(client.type!=='webauthn.create'||client.origin!==origin||client.challenge!==fields[4]||
     (client.crossOrigin!==undefined&&client.crossOrigin!==false)||
     !verifiedRegistrationData(data.attestationObject,base.hostname,credential.id))throw denied();
   }catch{throw denied();}
   await requireEmptyCredentials();
   const attempt={...ctx,challengeId:fields[3],credentialHash,expiresAt:Math.min(ctx.expiresAt,Number(fields[5]))};
   // Commit the exact attempted credential before contacting Auth. A lost
   // response leaves the grant fenced even after a process restart.
   await execute('prepare',attempt);
   const receipt=await provider.verifyRegistration(ctx.accessToken,attempt.challengeId,credential);
   if(!UUID.test(receipt?.id??''))throw unavailable();
   const receiptId=receipt.id.toLowerCase();
   const ids=await provider.listPasskeys(subject);
   if(!Array.isArray(ids)||ids.length!==1||ids[0]!==receiptId)throw unavailable();
   await execute('record',{...attempt,receiptId});
   return {enrollmentId:ctx.enrollmentId,state:'registered'};
  }
 });
}
