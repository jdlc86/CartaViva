// Offline preparation. Only the authorized Sabora DBA may use the private stream.
import {describeM2RuntimeSqlSlots} from '../../apps/api/src/m2-runtime-identity-inventory.mjs';
import {CV005_BOOTSTRAP_GRANT} from '../../apps/api/src/order-operations-identity-preflight.mjs';
import {STAFF_DIRECTORY_READ_ROUTINE} from '../../apps/api/src/staff-directory-identity-preflight.mjs';
import {H1_DELTA_LEDGER} from './sabora-release-sql-delta.mjs';
import {buildMigrationManifest} from '../ci/migration-manifest.mjs';
import {stableStringify} from '../ci/sabora-release-governor.mjs';
import {sha256} from './sabora-release-protected-store.mjs';
import {fileURLToPath} from 'node:url';
import {createECDH,createHash,createHmac,pbkdf2Sync,randomBytes} from 'node:crypto';
import {normalizeStaffInviteeEmail} from '../../apps/api/src/staff-lifecycle-capability.mjs';
import {isUnsafeProductionSecret} from '../../apps/api/src/production-secret-policy.mjs';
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
  routine('consume_root_bootstrap_candidate(uuid,uuid,uuid,text,bigint,bigint,text,text)','root_bootstrap'),
  routine('root_bootstrap_enrollment_candidate(text,uuid,uuid,uuid,uuid,text,uuid,bigint,text)','root_bootstrap')]),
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
export function h1SqlSecretRefs(inventory){
 const refs=[...newSlots.map(s=>s.passwordRef),...selectSigners(inventory).map(([,s])=>s.secretRef)];
 if(new Set(refs).size!==refs.length)fail();
 return refs;
}
const sqlText=v=>"'"+v.replaceAll("'","''")+"'";
const jsonSql=v=>"pg_catalog.convert_from(pg_catalog.decode("+sqlText(Buffer.from(JSON.stringify(v)).toString('base64'))+",'base64'),'UTF8')::jsonb";

export function createH1ScramVerifier(password){
 if(!keyMaterial(password))fail();
 // Existing base64url passwords are unchanged by SASLprep.
 const salt=randomBytes(16),iterations=4096;
 const salted=pbkdf2Sync(password,salt,iterations,32,'sha256');
 const client=createHmac('sha256',salted).update('Client Key').digest();
 const stored=createHash('sha256').update(client).digest('base64');
 const server=createHmac('sha256',salted).update('Server Key').digest('base64');
 salted.fill(0);client.fill(0);
 return 'SCRAM-SHA-256$'+iterations+':'+salt.toString('base64')+'$'+stored+':'+server;
}

// Inspect the effective session without reducing audit or server logging.
// PostgreSQL 17 CSV/JSON can emit CONTEXT even at TERSE. The audited nested
// ALTER ROLE must never reach such a sink or a nested statement collector.
const logGuard=`DO $s55_logging$ BEGIN
 IF pg_catalog.current_setting('log_statement') NOT IN ('ddl','mod','all')
 OR pg_catalog.current_setting('log_min_messages') NOT IN ('warning','error')
 OR pg_catalog.current_setting('log_destination') <> 'stderr'
 OR pg_catalog.current_setting('log_error_verbosity') <> 'terse'
 OR pg_catalog.current_setting('log_parameter_max_length') <> '0'
 OR pg_catalog.current_setting('log_parameter_max_length_on_error') <> '0'
 OR pg_catalog.current_setting('debug_print_parse') <> 'off'
 OR pg_catalog.current_setting('debug_print_rewritten') <> 'off'
 OR pg_catalog.current_setting('debug_print_plan') <> 'off'
 OR coalesce(nullif(pg_catalog.current_setting('pgaudit.log',true),''),'none') <> 'none'
 OR coalesce(pg_catalog.current_setting('pgaudit.role',true),'') <> ''
 OR coalesce(nullif(pg_catalog.current_setting('pg_stat_statements.track',true),''),'none') NOT IN ('none','top')
 OR coalesce(nullif(pg_catalog.current_setting('auto_explain.log_min_duration',true),''),'-1') <> '-1'
 THEN RAISE EXCEPTION 'sabora_h1_provision_log_policy_denied'; END IF;
END; $s55_logging$;`;

// S68 accepts residual provider-side custody uncertainty only for the
// approved fictitious first test. Keep strict admission the default.
export const H1_R6_FIRST_TEST_ACCEPTANCE='owner-accepted-first-test-r6-s68';
export const H1_R6_VERIFIED_CUSTODY='verified-by-authorized-operator';
const firstTestHostedLogGuard=`DO $s68_logging$ BEGIN
 IF pg_catalog.current_setting('log_statement') <> 'ddl'
 OR pg_catalog.current_setting('log_min_messages') NOT IN ('warning','error')
 OR pg_catalog.current_setting('log_min_error_statement') <> 'error'
 OR pg_catalog.current_setting('log_destination') <> 'csvlog'
 OR pg_catalog.current_setting('log_error_verbosity') <> 'default'
 OR pg_catalog.current_setting('log_parameter_max_length') NOT IN ('-1','0')
 OR pg_catalog.current_setting('log_parameter_max_length_on_error') <> '0'
 OR pg_catalog.current_setting('log_min_duration_statement') <> '-1'
 OR pg_catalog.current_setting('log_min_duration_sample') <> '-1'
 OR pg_catalog.current_setting('log_transaction_sample_rate') <> '0'
 OR pg_catalog.current_setting('log_duration') <> 'off'
 OR pg_catalog.current_setting('debug_print_parse') <> 'off'
 OR pg_catalog.current_setting('debug_print_rewritten') <> 'off'
 OR pg_catalog.current_setting('debug_print_plan') <> 'off'
 OR coalesce(nullif(pg_catalog.current_setting('pgaudit.log',true),''),'none') <> 'none'
 OR coalesce(pg_catalog.current_setting('pgaudit.role',true),'') <> ''
 OR coalesce(nullif(pg_catalog.current_setting('pg_stat_statements.track',true),''),'none') NOT IN ('none','top')
 OR coalesce(nullif(pg_catalog.current_setting('auto_explain.log_min_duration',true),''),'-1') NOT IN ('-1','10s')
 OR coalesce(nullif(pg_catalog.current_setting('auto_explain.log_nested_statements',true),''),'off') <> 'off'
 OR coalesce(nullif(pg_catalog.current_setting('auto_explain.log_analyze',true),''),'off') <> 'off'
 THEN RAISE EXCEPTION 'sabora_h1_provision_log_policy_denied'; END IF;
END; $s68_logging$;`;

export function selectH1ProvisionLogGuard(custody=H1_R6_VERIFIED_CUSTODY){
 if(custody===H1_R6_VERIFIED_CUSTODY)return logGuard;
 if(custody===H1_R6_FIRST_TEST_ACCEPTANCE)return firstTestHostedLogGuard;
 fail();
}


const temporaryWriters=`CREATE PROCEDURE pg_temp.sabora_h1_set_password(target name, verifier text)
 LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $s55_password$
BEGIN
 IF target IS NULL OR target NOT IN (${H1_RUNTIME_ROLES.map(({login})=>sqlText(login)).join(',')})
 OR verifier IS NULL OR verifier !~ '^SCRAM-SHA-256[$]4096:[A-Za-z0-9+/]{22}==[$][A-Za-z0-9+/]{43}=:[A-Za-z0-9+/]{43}=$'
 THEN RAISE EXCEPTION 'sabora_h1_password_input_denied'; END IF;
 BEGIN
  EXECUTE pg_catalog.format('ALTER ROLE %I PASSWORD %L',target,verifier);
 EXCEPTION WHEN OTHERS OR query_canceled OR assert_failure THEN
  RAISE EXCEPTION 'sabora_h1_password_write_failed';
 END;
 RAISE LOG 'sabora_h1_password_written:%',target;
END;
$s55_password$;
CREATE PROCEDURE pg_temp.sabora_h1_store_signer(signer text,key_hex text,expires timestamptz,purpose text)
 LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $s55_signer$
BEGIN
 IF signer IS NULL OR signer !~ '^[A-Za-z0-9_-]{8,64}$' OR key_hex IS NULL OR
  key_hex !~ '^([0-9a-f]{64}|[0-9a-f]{86})$' OR expires IS NULL OR expires<=clock_timestamp()
 THEN RAISE EXCEPTION 'sabora_h1_signer_input_denied'; END IF;
 BEGIN
  IF purpose IS NULL THEN
   INSERT INTO sabora.staff_lifecycle_signing_keys(key_id,hmac_key,not_before,expires_at)
    VALUES(signer,pg_catalog.decode(key_hex,'hex'),clock_timestamp(),expires);
  ELSE
   INSERT INTO sabora.root_recovery_keys_candidate(key_id,hmac_key,expires_at,purpose)
    VALUES(signer,pg_catalog.decode(key_hex,'hex'),expires,purpose);
  END IF;
 EXCEPTION WHEN OTHERS OR query_canceled OR assert_failure THEN
  RAISE EXCEPTION 'sabora_h1_signer_write_failed';
 END;
 RAISE LOG 'sabora_h1_signer_written:%',signer;
END;
$s55_signer$;
REVOKE ALL ON PROCEDURE pg_temp.sabora_h1_set_password(name,text),
 pg_temp.sabora_h1_store_signer(text,text,timestamptz,text) FROM PUBLIC,anon,authenticated,service_role;`;

// psql 17 consumes the meta-command locally and sends its argument via Bind.
// The only allowed characters cannot terminate the psql token or execute a command.
export function renderH1RuntimeProvisionStdin({before,bindings,after}){
 const calls=bindings.map(({sql,value})=>{
  if(typeof value!=='string'||!/^[A-Za-z0-9+/$=:-]+$/.test(value))fail();
  return sql+"\n\\bind '"+value+"' \\g";
 });
 return [String.raw`\set VERBOSITY terse
\set SHOW_CONTEXT never`,before,...calls,after].join('\n');
}

export const H1_RUNTIME_CATALOG_SQL=H1_RUNTIME_ROLES.map(s=>`DO $s55_role$ BEGIN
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

// Exact stage credentials in memory only. Static SQL and private Bind values
// are separate. All 9 LOGINs and 6 HMAC rows commit together.
export function buildH1RuntimeProvisionPlan(inventory,secrets,now=Date.now(),{continuityGuard='',logCustody=H1_R6_VERIFIED_CUSTODY}={}){
 if(inventory?.project!=='sabora'||inventory.genesisFictitiousOnly!==true||!validSlots(inventory.slots,fullPaths)||
  !newSlots.every(s=>{const x=inventory.slots.find(r=>r.slot===s.slot);return x.login===s.login&&x.role===s.role&&x.passwordRef===s.passwordRef;})||
  typeof inventory.validUntil!=='string'||!Number.isFinite(Date.parse(inventory.validUntil))||
  new Date(Date.parse(inventory.validUntil)).toISOString()!==inventory.validUntil||Date.parse(inventory.validUntil)<=now)fail();
 const signers=selectSigners(inventory);
 const refs=h1SqlSecretRefs(inventory);
 const manifest=buildMigrationManifest(fileURLToPath(new URL('../..',import.meta.url)));
 if(manifest.length!==103||sha256(stableStringify(manifest))!=='341d7b12a15bcf369f9f36353f11b27d64a58d4cfce2ccf5204969c84f6d3528')fail();
 const genesisRows=manifest.map(({version,name,sha256})=>({version,name,sha256,application_count:1}));
 if(new Set(refs).size!==refs.length||!exact(secrets,refs)||refs.some(r=>!keyMaterial(secrets[r]))||
  new Set(Object.values(secrets)).size!==refs.length)fail();
 const owners=[...new Set(H1_RUNTIME_ROLES.flatMap(s=>s.routines.map(r=>r[1])))];
 const create=newSlots.map(s=>'CREATE ROLE '+s.login+' LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;').join('\n');
 const passwords=newSlots.map(s=>({sql:'CALL pg_temp.sabora_h1_set_password('+sqlText(s.login)+', $1::text)',
  value:createH1ScramVerifier(secrets[s.passwordRef])}));
 const grants=H1_RUNTIME_ROLES.flatMap(s=>s.routines.map(([signature])=>'GRANT EXECUTE ON FUNCTION '+signature+' TO '+s.login+';')).join('\n');
 const keys=signers.map(([name,s])=>{
  const bytes=Buffer.from(secrets[s.secretRef],name==='directory'?'utf8':'base64url');
  const expiry=sqlText(inventory.validUntil)+'::timestamptz';
  const purpose={recoveryWorker:"'mail_worker'",recoveryControl:"'control'"}[name]??'NULL';
  const bind={sql:'CALL pg_temp.sabora_h1_store_signer('+[sqlText(s.keyId),'$1::text',expiry,purpose].join(',')+')',
   value:bytes.toString('hex')};
  bytes.fill(0);
  return bind;
 });
 const before=`BEGIN;
DO $s55_provision$ BEGIN
 IF NOT pg_catalog.pg_try_advisory_xact_lock(513046,1)
 OR current_user<>session_user OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_roles r
  JOIN pg_catalog.pg_class c ON c.relowner=r.oid WHERE r.rolname=session_user
  AND r.rolcanlogin AND r.rolcreaterole AND r.rolbypassrls AND NOT r.rolsuper
  AND c.oid='sabora_migration_meta.applied_migrations'::regclass)
 OR (SELECT jsonb_agg(jsonb_build_object('version',version,'name',name,'sha256',sha256,
  'application_count',application_count) ORDER BY version) FROM sabora_migration_meta.applied_migrations)
  IS DISTINCT FROM ${jsonSql(genesisRows)}
 OR (SELECT jsonb_agg(jsonb_build_object('ordinal',ordinal,'name',name,'sha256',sha256,
   'application_count',application_count) ORDER BY ordinal) FROM sabora_migration_meta.applied_h1_delta)
  IS DISTINCT FROM ${jsonSql(H1_DELTA_LEDGER)}
 THEN RAISE EXCEPTION 'sabora_h1_runtime_provision_preflight'; END IF;
END; $s55_provision$;
${selectH1ProvisionLogGuard(logCustody)}
${continuityGuard}
${create}
GRANT USAGE ON SCHEMA sabora TO ${newSlots.map(s=>s.login).join(',')};
${owners.map(o=>'GRANT '+o+' TO CURRENT_USER WITH SET TRUE, INHERIT TRUE;').join('\n')}
${grants}
${owners.map(o=>'REVOKE '+o+' FROM CURRENT_USER GRANTED BY CURRENT_USER;').join('\n')}
${temporaryWriters}
`;
 const after=`DROP PROCEDURE pg_temp.sabora_h1_set_password(name,text);
DROP PROCEDURE pg_temp.sabora_h1_store_signer(text,text,timestamptz,text);
${H1_RUNTIME_CATALOG_SQL}
COMMIT;
SELECT 'sabora_h1_runtime_provision_verified';
`;
 return {before,bindings:[...passwords,...keys],after};
}

const localNames=['emailHash','factor','enrollmentCookie','rootRecoveryCookie','rootRecoveryTicket','staffRecoveryCookie','staffRecoveryTicket'];
const externalNames=['authAdmin','rootAuthEmail','resendApiKey'];
const signerNames=['firstAdmin','admin','enrollment','recoveryControl','recoveryWorker'];
const identityRef=name=>'h1_'+name.replace(/[A-Z]/g,c=>'_'+c.toLowerCase());
const randomSecret=()=>{
 let value;do{value=randomBytes(32).toString('base64url');}while(isUnsafeProductionSecret(value));
 return value;
};
const newId=name=>'h1_'+name.toLowerCase()+'_'+randomBytes(12).toString('hex');
const email=v=>{try{return normalizeStaffInviteeEmail(v)===v&&!isUnsafeProductionSecret(v);}catch{return false;}};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const publicKey=v=>typeof v==='string'&&/^sb_publishable_[A-Za-z0-9_-]{20,150}$/.test(v);
// Only new material is generated. Existing passwords, CA and HMAC files are
// not copied, overwritten or read. Provider values MUST come from the custodian.
export function prepareH1RuntimeMaterial(base,provider,external,now=Date.now()){
 if(!exact(provider,['rootUserId','resendFrom','resendPort','googlePushPort','applePushPort','vapidSubject','staffPasskeyPublishableKey'])||
  !UUID.test(provider.rootUserId??'')||!email(provider.resendFrom)||
  typeof provider.vapidSubject!=='string'||!provider.vapidSubject.startsWith('mailto:')||
  !email(provider.vapidSubject.slice(7))||!publicKey(provider.staffPasskeyPublishableKey)||
  ![provider.resendPort,provider.googlePushPort,provider.applePushPort].every(p=>Number.isInteger(p)&&p>=1024&&p<=65535)||
  new Set([15432,14443,provider.resendPort,provider.googlePushPort,provider.applePushPort]).size!==5||
  !exact(external,externalNames)||!/^sb_secret_[A-Za-z0-9_-]{20,150}$/.test(external.authAdmin??'')||
  !/^re_[A-Za-z0-9_-]{10,150}$/.test(external.resendApiKey??'')||!email(external.rootAuthEmail)||
  Object.values(external).some(isUnsafeProductionSecret))fail();
 const secrets={};
 const add=name=>{const ref=identityRef(name);if(Object.hasOwn(secrets,ref))fail();secrets[ref]=randomSecret();return ref;};
 const signer=name=>({keyId:newId(name),secretRef:add(name+'Signing')});
 const directory=signer('directory');
 const signers=Object.fromEntries(signerNames.map(name=>[name,signer(name)]));
 const refs=Object.fromEntries(localNames.map(name=>[name,add(name)]));
 for(const name of externalNames){const ref=identityRef(name);refs[name]=ref;secrets[ref]=external[name];}
 const custodyId=newId('custody');
 const custody={activeKeyId:custodyId,keys:[{id:custodyId,state:'active',secretRef:add('custody')}]};
 const ecdh=createECDH('prime256v1');
 let privateKey,publicVapid;
 do{
  publicVapid=ecdh.generateKeys().toString('base64url');
  const raw=ecdh.getPrivateKey(),padded=Buffer.alloc(32);raw.copy(padded,32-raw.length);
  privateKey=padded.toString('base64url');raw.fill(0);padded.fill(0);
 }while(isUnsafeProductionSecret(privateKey));
 const vapidRef='h1_vapid_private';secrets[vapidRef]=privateKey;
 const inventory=extendH1ProvisionInventory(base,{
  staffDirectorySigning:directory,
  staffIdentity:{rootUserId:provider.rootUserId,resend:{from:provider.resendFrom,connectPort:provider.resendPort},
   signers,secrets:refs,custody},
  floorPush:{ports:{'fcm.googleapis.com':provider.googlePushPort,'web.push.apple.com':provider.applePushPort},
   publicKey:publicVapid,privateKeyRef:vapidRef,subject:provider.vapidSubject}
 },now);
 for(const slot of newSlots)secrets[slot.passwordRef]=randomSecret();
 if(Object.keys(secrets).length!==27||new Set(Object.values(secrets)).size!==27)fail();
 return {inventory,secrets,staffPasskeyPublishableKey:provider.staffPasskeyPublishableKey};
}
export function h1RuntimeSecretRefs(inventory){
 const identity=inventory?.staffIdentity;
 const refs=[...h1SqlSecretRefs(inventory),...Object.values(identity?.secrets??{}),
  ...(identity?.custody?.keys??[]).map(k=>k.secretRef),inventory?.floorPush?.privateKeyRef];
 if(refs.length!==27||refs.some(r=>!REF.test(r??''))||new Set(refs).size!==27||
  refs.some(r=>['capability_hmac','customer_hmac','qr_hmac','trusted_ca',...Array.from({length:23},(_,i)=>passwordRef(i))].includes(r)))fail();
 return refs.sort();
}
