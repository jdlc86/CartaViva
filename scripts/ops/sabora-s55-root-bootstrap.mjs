import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {normalizeStaffInviteeEmail} from '../../apps/api/src/staff-lifecycle-capability.mjs';
import {PROJECT_ID} from '../ci/sabora-s46-dba-readonly.mjs';

const AUTH='https://'+PROJECT_ID+'.supabase.co/auth/v1';
const MANAGEMENT='https://gestion-sabora.allaiso.com:8443';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const stop=()=>{throw Error('sabora_root_bootstrap_operator_stop');};
const sha256=value=>createHash('sha256').update(value,'utf8').digest('hex');
const sealId='sabora_initial_root_intent';
const uuid=value=>{if(!UUID.test(value??''))stop();return value;};

export function createInitialRootAuthOperator({secretKey,email,intentId,fetchImpl=fetch,clock=Date.now}={}){
 if(!/^sb_secret_[A-Za-z0-9_-]{20,150}$/.test(secretKey??'')||
  normalizeStaffInviteeEmail(email)!==email||!UUID.test(intentId??'')||typeof fetchImpl!=='function')stop();
 async function call(path,method='GET',data){
  const response=await fetchImpl(AUTH+path,{method,redirect:'error',signal:AbortSignal.timeout(10000),
   headers:{apikey:secretKey,Accept:'application/json',...(data?{'Content-Type':'application/json'}:{})},
   ...(data?{body:JSON.stringify(data)}:{})});
  if(response?.status!==200)stop();
  return response.json();
 }
 function identity(user,expectedId){
  const subjectId=uuid(user?.id);
  const confirmed=Date.parse(user.email_confirmed_at??'');
  if((expectedId&&subjectId!==expectedId)||user.email!==email||user.is_anonymous!==false||
   !Number.isFinite(confirmed)||confirmed>clock()||user.app_metadata?.[sealId]!==intentId)stop();
  return {subjectId,emailConfirmedAt:new Date(confirmed).toISOString()};
 }
 const users=async()=>{
  const result=await call('/admin/users?page=1&per_page=2');
  if(!Array.isArray(result?.users)||result.users.length>2)stop();
  return result.users;
 };
 async function verify(subjectId){
  const entries=await users();
  if(entries.length!==1)stop();
  const listed=identity(entries[0],subjectId);
  const confirmed=identity(await call('/admin/users/'+listed.subjectId),listed.subjectId);
  if(listed.emailConfirmedAt!==confirmed.emailConfirmedAt)stop();
  return confirmed;
 }
 return Object.freeze({
  async prepare(){
   if((await users()).length!==0)stop();
   // The custodian has independently verified the approved mailbox. No
   // password or staff role is passed to Auth.
   const created=identity(await call('/admin/users','POST',{email,email_confirm:true,app_metadata:{[sealId]:intentId}}));
   return verify(created.subjectId);
  },
  // Read-only recovery of a lost create result. No guessing by email, and
  // never a second create: the independently recorded intent must match.
  verify,
  async registrationProof(subjectId){
   await verify(uuid(subjectId));
   const result=await call('/admin/generate_link','POST',{type:'recovery',email,redirect_to:MANAGEMENT});
   identity(result,subjectId);
   if(result.verification_type!=='recovery'||![MANAGEMENT,MANAGEMENT+'/'].includes(result.redirect_to)||
    !/^[A-Za-z0-9_-]{32,512}$/.test(result.hashed_token??''))stop();
   return result.hashed_token;
  }
 });
}

export function createInitialRootGrant(subjectId){
 const authorizationCode=randomBytes(32).toString('base64url');
 return {grantId:randomUUID(),subjectId:uuid(subjectId),authorizationCode,verifier:sha256(authorizationCode)};
}

export function buildInitialRootGrantSql({grantId,subjectId,verifier}={},{continuityGuard=''}={}){
 uuid(grantId);uuid(subjectId);
 if(!/^[a-f0-9]{64}$/.test(verifier??''))stop();
 return `BEGIN;
${continuityGuard}
DO $issue$
DECLARE v_now timestamptz; previous record;
BEGIN
 IF current_user<>session_user OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_roles
  WHERE rolname=session_user::text AND rolcanlogin AND rolcreaterole AND rolbypassrls AND NOT rolsuper)
 THEN RAISE EXCEPTION 'root_initial_issuance_dba_required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM sabora.admin_write_ownership WHERE singleton AND owner_user_id IS NULL FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM sabora.staff_members) OR EXISTS(SELECT 1 FROM sabora.root_bootstrap_receipt)
 THEN RAISE EXCEPTION 'root_initial_issuance_closed' USING ERRCODE='42501'; END IF;
 v_now:=clock_timestamp();
 IF EXISTS(SELECT 1 FROM sabora.root_bootstrap_grants g WHERE g.verifier IS NOT NULL AND (
  g.expires_at>v_now OR g.expected_user_id<>'${subjectId}'::uuid OR
  (g.registration_challenge IS NOT NULL AND g.registration_receipt IS NULL)))
 THEN RAISE EXCEPTION 'root_initial_issuance_conflict' USING ERRCODE='42501'; END IF;
 -- Renew only a spent-by-time grant. Retain a positively attributed
 -- credential for the same subject and never replay a remote registration.
 SELECT registration_session,registration_challenge,registration_credential,registration_receipt
 INTO previous FROM sabora.root_bootstrap_grants WHERE expected_user_id='${subjectId}'::uuid
 AND registration_receipt IS NOT NULL ORDER BY issued_at DESC,id LIMIT 1;
 UPDATE sabora.root_bootstrap_grants SET verifier=NULL
 WHERE expected_user_id='${subjectId}'::uuid AND verifier IS NOT NULL AND expires_at<=v_now;
 INSERT INTO sabora.root_bootstrap_grants(id,expected_user_id,verifier,issued_at,expires_at,
  registration_session,registration_challenge,registration_credential,registration_receipt)
 VALUES('${grantId}'::uuid,'${subjectId}'::uuid,pg_catalog.decode('${verifier}','hex'),v_now,v_now+interval '15 minutes',
  previous.registration_session,previous.registration_challenge,previous.registration_credential,previous.registration_receipt);
END; $issue$;
COMMIT;
SELECT 'sabora_root_initial_grant:'||floor(extract(epoch FROM issued_at)*1000)::bigint::text||':'||
 floor(extract(epoch FROM expires_at)*1000)::bigint::text||':'||
 CASE WHEN registration_receipt IS NULL THEN 'enroll' ELSE 'activate' END
 FROM sabora.root_bootstrap_grants WHERE id='${grantId}'::uuid;
`;
}

export function readInitialRootGrantResult(stdout,now=Date.now()){
 const match=/^sabora_root_initial_grant:([0-9]{13}):([0-9]{13}):(enroll|activate)$/.exec(stdout.trim());
 const issuedAtMs=Number(match?.[1]),expiresAtMs=Number(match?.[2]);
 if(!match||issuedAtMs>now+5000||expiresAtMs<=now||expiresAtMs-issuedAtMs!==900000)stop();
 return {issuedAtMs,expiresAtMs,phase:match[3]};
}
