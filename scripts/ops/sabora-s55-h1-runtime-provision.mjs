// Pure offline preparation. No connection, secret generation, output or authority.
// Only the existing authorized Sabora DBA may execute the resulting private SQL.
import {describeM2RuntimeSqlSlots} from '../../apps/api/src/m2-runtime-identity-inventory.mjs';
import {CV005_BOOTSTRAP_GRANT} from '../../apps/api/src/order-operations-identity-preflight.mjs';
import {STAFF_DIRECTORY_READ_ROUTINE} from '../../apps/api/src/staff-directory-identity-preflight.mjs';
import {H1_DELTA_LEDGER} from './sabora-release-sql-delta.mjs';
const fail=()=>{throw Error('sabora_h1_runtime_provision_invalid');};
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===keys.slice().sort().join('|');
const ROLE=/^[a-z][a-z0-9_]{2,62}$/;
const REF=/^[a-z][a-z0-9_-]{2,63}$/;
const KEY=/^[A-Za-z0-9_-]{8,64}$/;
const keyMaterial=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{43}$/.test(v)&&
 Buffer.from(v,'base64url').length===32&&Buffer.from(v,'base64url').toString('base64url')===v;
const owner=(short)=>'sabora_'+short+'_fn_owner';
const routine=(signature,short)=>Object.freeze(['sabora.'+signature,owner(short)]);
const lifecycle=routine('transition_staff_lifecycle_with_directory_outbox_candidate(text,text,uuid,text,uuid,uuid,text,text,text,text,text,text,bigint,bigint,text,text,text,text)','staff_invitation_enqueue');
const custody=routine('store_staff_invitation_custody_restricted_candidate(uuid,uuid,integer,text,text,text,text,text)','staff_custody');
const rootMail=routine('root_recovery_mail_candidate(text,uuid,uuid,text,text,bigint,bigint,text)','root_recovery');
const staffMail=routine('staff_recovery_delivery_candidate(text,text,uuid,text,bigint,bigint,text)','root_recovery');
const entry=(slot,login,routines,role=login)=>Object.freeze({slot,login,role,routines:Object.freeze(routines)});
export const H1_RUNTIME_ROLES=Object.freeze([
 entry('floorPush.pool','sabora_floor_push_login',[
  routine('manage_floor_push_candidate(uuid,text,text,text,text)','floor_push'),
  routine('claim_floor_push_candidate()','floor_push'),
  routine('read_floor_push_candidate(text,uuid,uuid,uuid)','floor_push'),
  routine('finish_floor_push_candidate(text,uuid,uuid)','floor_push'),
  routine('expire_floor_push_device_candidate(uuid,text,text,text)','floor_push')]),
 entry('staff.directory.pool','sabora_staff_directory_login',[
  Object.freeze([STAFF_DIRECTORY_READ_ROUTINE,owner('staff_directory')])],'sabora_staff_directory_reader'),
 entry('staff.rootRecovery.control.pool','sabora_root_recovery_login',[
  rootMail,staffMail,
  routine('staff_recovery_registration_candidate(text,text,uuid,uuid,uuid,text,text,bigint,bigint,text)','root_recovery'),
  routine('classify_staff_invitation_candidate(text,uuid,text,text,uuid,bigint,bigint,text)','root_recovery'),
  routine('authorize_staff_recovery_intent_candidate(text,uuid,text,uuid,uuid,integer,bigint,bigint,text)','root_recovery'),
  routine('root_recovery_access_candidate(text,uuid,text,bigint,bigint,text)','root_recovery'),
  routine('root_recovery_transition_candidate(text,text,uuid,uuid,text,text,text,integer,bigint,bigint,text)','root_recovery')]),
 entry('staff.rootRecovery.worker.pool','sabora_root_recovery_mail_login',[rootMail,staffMail]),
 entry('staff.identityLifecycle.bootstrap.pool','sabora_staff_root_bootstrap_login',[
  routine('consume_root_bootstrap_candidate(uuid,uuid,uuid,text,bigint,bigint,text,text)','root_bootstrap')]),
 entry('staff.identityLifecycle.firstAdmin.pool','sabora_staff_first_admin_login',[
  lifecycle,custody,
  routine('resolve_staff_first_admin_subject_candidate(text,uuid,uuid,text,text,bigint,bigint,text)','staff_lifecycle'),
  routine('read_staff_first_admin_state_candidate(text,uuid,bigint,bigint,text)','staff_lifecycle')]),
 entry('staff.identityLifecycle.admin.pool','sabora_staff_identity_admin_login',[
  lifecycle,custody,routine('resolve_staff_admin_subject_candidate(text,uuid,uuid,text,text,bigint,bigint,text)','staff_lifecycle')]),
 entry('staff.identityLifecycle.enrollment.pool','sabora_staff_enrollment_login',[
  routine('accept_staff_invitation_verified_candidate(text,uuid,uuid,text,text,bigint,bigint,text,text,uuid,text)','staff_enrollment'),
  routine('check_staff_registration_candidate(text,uuid,uuid,uuid,text,bigint,text)','staff_enrollment'),
  routine('register_staff_passkey_verified_candidate(text,uuid,uuid,text,text,bigint,bigint,text,text,uuid,uuid,uuid,text)','staff_enrollment')]),
 entry('staff.identityLifecycle.invitationDispatch.pool','sabora_staff_invitation_dispatch_login',[
  routine('reserve_staff_invitation_dispatch_candidate()','staff_invitation_dispatch'),
  routine('finish_staff_invitation_dispatch_candidate(uuid,uuid,text,uuid)','staff_invitation_dispatch'),
  routine('read_staff_invitation_directory_dispatch_candidate(uuid,uuid)','staff_custody_reader')])
]);
const baseFeatures={ownership:true,communications:true,waiterCalls:true};
const basePaths=describeM2RuntimeSqlSlots(baseFeatures).map(s=>s.poolPath);
const fullPaths=describeM2RuntimeSqlSlots({...baseFeatures,staffDirectory:true,floorPush:true,
 rootRecovery:true,staffIdentityLifecycle:true}).map(s=>s.poolPath);
const passwordRef=i=>'sql_password_'+String(i).padStart(2,'0');
const newSlots=H1_RUNTIME_ROLES.map(({slot,role,login},i)=>({slot,role,login,passwordRef:passwordRef(basePaths.length+i)}));
function validSlots(slots,paths){
 return Array.isArray(slots)&&slots.length===paths.length&&
  slots.every(s=>exact(s,['slot','role','login','passwordRef'])&&paths.includes(s.slot)&&ROLE.test(s.role)&&
    ROLE.test(s.login)&&/^sabora_/.test(s.login)&&REF.test(s.passwordRef))&&
  ['slot','login','passwordRef'].every(k=>new Set(slots.map(s=>s[k])).size===slots.length)&&
  paths.every(p=>slots.some(s=>s.slot===p))&&
  slots.every(s=>Array.from({length:paths.length},(_,i)=>passwordRef(i)).includes(s.passwordRef));
}
export function extendH1ProvisionInventory(base,additions,now=Date.now()){
 if(base?.schema!=='sabora-runtime-provision-inventory/v1'||base.project!=='sabora'||
  base.genesisFictitiousOnly!==true||!KEY.test(base.keyId??'')||
  !(Date.parse(base.validUntil)>now)||!validSlots(base.slots,basePaths)||
  !exact(additions,['staffDirectorySigning','staffIdentity','floorPush'])||
  !additions.staffDirectorySigning||!additions.staffIdentity||!additions.floorPush||
  ['staffIdentity','staffDirectorySigning','floorPush'].some(k=>Object.hasOwn(base,k)))fail();
 const slots=[...base.slots.map(s=>({...s})),...newSlots.map(s=>({...s}))];
 if(!validSlots(slots,fullPaths))fail();
 // The existing firstTestRuntime validator checks the complete resulting
 // manifest and egress when actual admission evidence is available.
 return {...base,...additions,slots,tableChangeWindow:true,groupedDispatchWithoutStripe:true};
}
function selectSigners(inventory){
 const signers=inventory.staffIdentity?.signers;
 const fields=['firstAdmin','admin','enrollment','recoveryControl','recoveryWorker'];
 if(!exact(signers,fields))fail();
 const values=[['directory',inventory.staffDirectorySigning],...fields.map(name=>[name,signers[name]])];
 if(values.some(([,s])=>!exact(s,['keyId','secretRef'])||!KEY.test(s.keyId??'')||!REF.test(s.secretRef??''))||
  new Set(values.map(([,s])=>s.keyId)).size!==values.length||
  values.some(([,s])=>s.keyId===inventory.keyId))fail();
 return values;
}
const sqlText=v=>"'"+v.replaceAll("'","''")+"'";
const jsonSql=v=>"pg_catalog.convert_from(pg_catalog.decode("+sqlText(Buffer.from(JSON.stringify(v)).toString('base64'))+",'base64'),'UTF8')::jsonb";
// Caller supplies the private values by exact reference. Never write or log
// the rendered SQL in a public channel. All 9 LOGINs and 6 HMAC rows are one
// transaction, with no pre-existing LOGIN overwrite and no runtime ownership.
export function buildH1RuntimeProvisionSql(inventory,secrets,now=Date.now()){
 if(inventory?.project!=='sabora'||inventory.genesisFictitiousOnly!==true||!validSlots(inventory.slots,fullPaths)||
  !newSlots.every(s=>{const x=inventory.slots.find(r=>r.slot===s.slot);return x.login===s.login&&x.role===s.role&&x.passwordRef===s.passwordRef;})||
  typeof inventory.validUntil!=='string'||!Number.isFinite(Date.parse(inventory.validUntil))||
  new Date(Date.parse(inventory.validUntil)).toISOString()!==inventory.validUntil||Date.parse(inventory.validUntil)<=now)fail();
 const signers=selectSigners(inventory);
 const refs=[...newSlots.map(s=>s.passwordRef),...signers.map(([,s])=>s.secretRef)];
 if(new Set(refs).size!==refs.length||!exact(secrets,refs)||refs.some(r=>!keyMaterial(secrets[r]))||
  new Set(Object.values(secrets)).size!==refs.length)fail();
 const owners=[...new Set(H1_RUNTIME_ROLES.flatMap(s=>s.routines.map(r=>r[1])))];
 const create=newSlots.map(s=>'CREATE ROLE '+s.login+' LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '+sqlText(secrets[s.passwordRef])+';').join('\n');
 const grants=H1_RUNTIME_ROLES.flatMap(s=>s.routines.map(([signature])=>'GRANT EXECUTE ON FUNCTION '+signature+' TO '+s.login+';')).join('\n');
 const keys=signers.map(([name,s])=>{
  const bytes=Buffer.from(secrets[s.secretRef],name==='directory'?'utf8':'base64url');
  const keySql="pg_catalog.decode("+sqlText(bytes.toString('hex'))+",'hex')";
  const expiry=sqlText(inventory.validUntil)+'::timestamptz';
  if(name==='recoveryControl'||name==='recoveryWorker')
   return 'INSERT INTO sabora.root_recovery_keys_candidate(key_id,hmac_key,expires_at,purpose) VALUES ('+
    [sqlText(s.keyId),keySql,expiry,sqlText(name==='recoveryWorker'?'mail_worker':'control')].join(',')+');';
  return 'INSERT INTO sabora.staff_lifecycle_signing_keys(key_id,hmac_key,not_before,expires_at) VALUES ('+
   [sqlText(s.keyId),keySql,'clock_timestamp()',expiry].join(',')+');';
 }).join('\n');
 const checks=H1_RUNTIME_ROLES.map(s=>`DO $s55_role$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname='${s.login}'
  AND r.rolcanlogin AND NOT (r.rolsuper OR r.rolinherit OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication)
  AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_auth_members membership
   WHERE (membership.roleid=r.oid OR membership.member=r.oid)
    AND NOT (membership.roleid=r.oid AND (${CV005_BOOTSTRAP_GRANT})))
  AND has_schema_privilege(r.oid,'sabora','USAGE') AND NOT has_schema_privilege(r.oid,'sabora','CREATE')
  AND NOT has_database_privilege(r.oid,current_database(),'CREATE')
  AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='sabora' AND c.relkind IN ('r','p','v','m','f') AND
    (has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
     OR has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
  AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='sabora' AND c.relkind='S' AND has_sequence_privilege(r.oid,c.oid,'USAGE,SELECT,UPDATE'))
  AND (SELECT count(*) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='sabora' AND has_function_privilege(r.oid,p.oid,'EXECUTE'))=${s.routines.length}
  ${s.routines.map(([sig,role])=>`AND EXISTS(SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_roles o ON o.oid=p.proowner
    WHERE p.oid='${sig}'::regprocedure AND p.prosecdef AND o.rolname='${role}'
     AND p.proconfig=ARRAY['search_path=pg_catalog, pg_temp']::text[]
     AND NOT (o.rolcanlogin OR o.rolinherit OR o.rolsuper OR o.rolbypassrls OR o.rolcreaterole OR o.rolcreatedb OR o.rolreplication)
     AND NOT has_schema_privilege(o.oid,'sabora','CREATE')
     AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_auth_members membership
       WHERE (membership.roleid=o.oid OR membership.member=o.oid)
        AND NOT (membership.roleid=o.oid AND (${CV005_BOOTSTRAP_GRANT})))
     AND has_function_privilege(r.oid,p.oid,'EXECUTE')
     AND NOT has_function_privilege(r.oid,p.oid,'EXECUTE WITH GRANT OPTION'))`).join('\n  ')})
 THEN RAISE EXCEPTION 'sabora_h1_runtime_role_rejected'; END IF;
END; $s55_role$;`).join('\n');
 return `BEGIN;
DO $s55_provision$ BEGIN
 IF NOT pg_catalog.pg_try_advisory_xact_lock(513046,1)
 OR current_user<>session_user OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_roles r
  JOIN pg_catalog.pg_class c ON c.relowner=r.oid WHERE r.rolname=session_user
  AND r.rolcanlogin AND r.rolcreaterole AND r.rolbypassrls AND NOT r.rolsuper
  AND c.oid='sabora_migration_meta.applied_migrations'::regclass)
 OR (SELECT count(*) FROM sabora_migration_meta.applied_migrations)<>103
 OR (SELECT jsonb_agg(jsonb_build_object('ordinal',ordinal,'name',name,'sha256',sha256,
   'application_count',application_count) ORDER BY ordinal) FROM sabora_migration_meta.applied_h1_delta)
  IS DISTINCT FROM ${jsonSql(H1_DELTA_LEDGER)}
 THEN RAISE EXCEPTION 'sabora_h1_runtime_provision_preflight'; END IF;
END; $s55_provision$;
${create}
GRANT USAGE ON SCHEMA sabora TO ${newSlots.map(s=>s.login).join(',')};
${owners.map(o=>'GRANT '+o+' TO CURRENT_USER WITH SET TRUE, INHERIT TRUE;').join('\n')}
${grants}
${owners.map(o=>'REVOKE '+o+' FROM CURRENT_USER GRANTED BY CURRENT_USER;').join('\n')}
${keys}
${checks}
COMMIT;
SELECT 'sabora_h1_runtime_provision_verified';
`;
}
