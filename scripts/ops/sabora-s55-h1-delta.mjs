// Offline builder: produces SQL only. No connection, credentials or approval.
// Use solely through the authorized DBA channel after exact-main/CI review.
import {readFileSync,mkdtempSync,writeFileSync,rmSync,lstatSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildMigrationManifest} from '../ci/migration-manifest.mjs';
import {sha256} from './sabora-release-protected-store.mjs';
import {stableStringify} from '../ci/sabora-release-governor.mjs';
import {H1_DELTA_ENTRIES,H1_DELTA_LEDGER,H1_DELTA_LEDGER_SHA256,H1_DELTA_MANIFEST_SHA256,verifyH1DeltaResult} from './sabora-release-sql-delta.mjs';
import {verifyGenesisSqlResult} from './sabora-release-sql-genesis.mjs';
import {assertSaboraExecutor,validateTransport,loadPrivateFile,writePrivateReceipt,runReviewedGit,PROJECT_ID,REPO} from '../ci/sabora-s46-dba-readonly.mjs';
const stop=reason=>{throw Error('sabora_h1_delta_stop:'+reason);};
const jsonSql=value=>"pg_catalog.convert_from(pg_catalog.decode('"+Buffer.from(JSON.stringify(value),'utf8').toString('base64')+"','base64'),'UTF8')::jsonb";
const table='sabora_migration_meta.applied_h1_delta';
const genesisTable='sabora_migration_meta.applied_migrations';
const guard=rows=>`DO $s55_delta$ DECLARE actual jsonb; BEGIN
 IF current_user<>session_user OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE
  rolname=session_user::text AND rolcanlogin AND rolcreaterole AND rolbypassrls AND NOT rolsuper)
  OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_class WHERE oid='${genesisTable}'::regclass
   AND relowner=(SELECT oid FROM pg_catalog.pg_roles WHERE rolname=session_user::text))
  THEN RAISE EXCEPTION 'sabora_h1_delta_dba_denied'; END IF;
 SELECT jsonb_agg(jsonb_build_object('version',version,'name',name,'sha256',sha256,'application_count',application_count) ORDER BY version)
 INTO actual FROM ${genesisTable};
 IF actual IS DISTINCT FROM ${jsonSql(rows)} THEN RAISE EXCEPTION 'sabora_h1_delta_genesis_mismatch'; END IF;
END; $s55_delta$;
`;
const createLedger=`CREATE TABLE ${table} (
 ordinal integer PRIMARY KEY CHECK(ordinal BETWEEN 1 AND ${H1_DELTA_ENTRIES.length}),
 name text NOT NULL UNIQUE,sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'),
 application_count integer NOT NULL DEFAULT 1 CHECK(application_count=1),
 applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON ${table} FROM PUBLIC,anon,authenticated,service_role;
DO $s55_delta_acl$ DECLARE entry record; BEGIN
 FOR entry IN SELECT DISTINCT r.rolname FROM pg_catalog.pg_class c
 CROSS JOIN LATERAL pg_catalog.aclexplode(c.relacl) a
 JOIN pg_catalog.pg_roles r ON r.oid=a.grantee
 WHERE c.oid='${table}'::regclass AND a.grantee<>c.relowner
 LOOP EXECUTE pg_catalog.format('REVOKE ALL ON ${table} FROM %I CASCADE',entry.rolname); END LOOP;
END; $s55_delta_acl$;
CREATE TRIGGER sabora_h1_delta_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON ${table}
 FOR EACH STATEMENT EXECUTE FUNCTION sabora_migration_meta.reject_ledger_mutation();
`;

// Like the S51 genesis guard, check the entire Sabora role graph on both
// sides of every COMMIT. H1 is an upgrade: the pre-existing runtime LOGINs
// must remain exactly the same identities, not become a new role authority.
// The snapshot is session-local and contains catalog identities only.
const H1_DELTA_LOGIN_SNAPSHOT_SQL=`CREATE TEMP TABLE sabora_h1_existing_logins ON COMMIT PRESERVE ROWS AS
 SELECT oid,rolname FROM pg_catalog.pg_roles WHERE left(rolname,7)='sabora_' AND rolcanlogin;
`;
export const H1_DELTA_CV005_SQL=`DO $s55_cv005$ BEGIN
 IF current_user<>session_user THEN RAISE EXCEPTION 'sabora_h1_delta_role_changed'; END IF;
 IF (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(oid,rolname) ORDER BY oid)
     FROM pg_catalog.pg_roles WHERE left(rolname,7)='sabora_' AND rolcanlogin)
    IS DISTINCT FROM
    (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(oid,rolname) ORDER BY oid)
     FROM pg_temp.sabora_h1_existing_logins)
 THEN RAISE EXCEPTION 'sabora_h1_delta_login_set_changed'; END IF;
 IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE left(rolname,7)='sabora_' AND
  (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication OR
   ((rolcanlogin OR right(rolname,9)='_fn_owner') AND rolinherit)))
 THEN RAISE EXCEPTION 'sabora_h1_delta_unsafe_role_attributes'; END IF;
 IF EXISTS (
  SELECT 1 FROM pg_catalog.pg_auth_members m
   JOIN pg_catalog.pg_roles g ON g.oid=m.roleid
   JOIN pg_catalog.pg_roles member ON member.oid=m.member
   JOIN pg_catalog.pg_roles grantor ON grantor.oid=m.grantor
  WHERE (left(g.rolname,7)='sabora_' OR left(member.rolname,7)='sabora_')
   AND NOT (left(g.rolname,7)='sabora_' AND member.rolname=session_user::text
    AND grantor.rolsuper AND m.admin_option AND NOT m.set_option AND NOT m.inherit_option)
 ) THEN RAISE EXCEPTION 'sabora_h1_delta_unsafe_membership'; END IF;
 IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles r JOIN pg_catalog.pg_namespace n ON n.nspname='sabora'
  WHERE left(r.rolname,7)='sabora_' AND pg_catalog.has_schema_privilege(r.oid,n.oid,'CREATE'))
 THEN RAISE EXCEPTION 'sabora_h1_delta_residual_schema_create'; END IF;
END; $s55_cv005$;
`;

// Same catalog checks as the original disposable DBA harness; they run before
// the success marker in BOTH the lab and the approved operator session.
export const H1_DELTA_CATALOG_SQL=`DO $s55_catalog_1$ BEGIN
 IF (SELECT NOT pg_has_role(current_user,'sabora_h6_fn_owner','SET')
 AND NOT has_schema_privilege('sabora_h6_fn_owner','sabora','CREATE')
 AND count(*)=2 AND bool_and(p.prosecdef
  AND pg_get_userbyid(p.proowner)='sabora_h6_fn_owner'
  AND has_function_privilege('sabora_h6_provider_runtime',p.oid,'EXECUTE')
  AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
  AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
  AND NOT has_function_privilege('service_role',p.oid,'EXECUTE')
  AND NOT has_function_privilege('sabora_h6_customer_runtime',p.oid,'EXECUTE')
  AND NOT has_function_privilege('sabora_h6_operations_runtime',p.oid,'EXECUTE'))
 FROM pg_proc p WHERE p.oid IN (
  'sabora.list_h6_rounds_without_stripe_candidate(integer)'::regprocedure,
  'sabora.request_h6_dispatch_without_stripe_candidate(uuid)'::regprocedure
 )) IS DISTINCT FROM TRUE THEN
  RAISE EXCEPTION 'sabora_h1_delta_catalog_check_1'; END IF;
END; $s55_catalog_1$;
SELECT 'sabora_s55_dispatch_delta_nonsuperuser_verified';

DO $s55_catalog_2$ BEGIN
 IF (SELECT NOT pg_has_role(current_user,'sabora_m3_management_fn_owner','SET')
 AND NOT has_schema_privilege('sabora_m3_management_fn_owner','sabora','CREATE')
 AND p.prosecdef AND pg_get_userbyid(p.proowner)='sabora_m3_management_fn_owner'
 AND has_function_privilege('sabora_m3_tables_runtime',p.oid,'EXECUTE')
 AND NOT has_function_privilege('sabora_m3_catalog_runtime',p.oid,'EXECUTE')
 AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
 AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
 AND NOT has_function_privilege('service_role',p.oid,'EXECUTE')
 AND NOT has_table_privilege('sabora_m3_tables_runtime','sabora.restaurant_settings','UPDATE')
 AND NOT has_column_privilege('sabora_m3_tables_runtime','sabora.restaurant_settings','table_change_response_seconds','UPDATE')
 FROM pg_proc p WHERE p.oid='sabora.table_change_window_m3_candidate(jsonb,integer,integer)'::regprocedure) IS DISTINCT FROM TRUE THEN
  RAISE EXCEPTION 'sabora_h1_delta_catalog_check_2'; END IF;
END; $s55_catalog_2$;
SELECT 'sabora_s55_table_change_window_delta_nonsuperuser_verified';

DO $s55_catalog_3$ BEGIN
 IF (SELECT NOT pg_has_role(current_user,'sabora_order_operations_fn_owner','SET')
 AND NOT pg_has_role(current_user,'sabora_h6_fn_owner','SET')
 AND NOT has_schema_privilege('sabora_order_operations_fn_owner','sabora','CREATE')
 AND NOT has_schema_privilege('sabora_h6_fn_owner','sabora','CREATE')
 AND p.prosecdef AND pg_get_userbyid(p.proowner)='sabora_order_operations_fn_owner'
 AND p.proconfig=ARRAY['search_path=pg_catalog, pg_temp']
 AND has_function_privilege('sabora_b3_h4_transition_runtime',p.oid,'EXECUTE')
 AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
 AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
 AND NOT has_function_privilege('service_role',p.oid,'EXECUTE')
 AND NOT has_function_privilege('sabora_h6_operations_runtime',p.oid,'EXECUTE')
 AND NOT has_column_privilege('sabora_b3_h4_transition_runtime','sabora.kitchen_dispatches','id','SELECT')
 FROM pg_proc p WHERE p.oid=
  'sabora.read_order_operations_dispatch_board_h6_candidate(text,text,uuid,text,text,bigint,uuid,integer,integer,bigint,bigint,text)'::regprocedure) IS DISTINCT FROM TRUE THEN
  RAISE EXCEPTION 'sabora_h1_delta_catalog_check_3'; END IF;
END; $s55_catalog_3$;
SELECT 'sabora_s55_dispatch_board_snapshot_nonsuperuser_verified';

DO $s55_catalog_4$ BEGIN
 IF (WITH owners AS (SELECT oid,rolname,rolcanlogin,rolsuper,rolbypassrls FROM pg_catalog.pg_roles
  WHERE rolname IN ('sabora_root_bootstrap_fn_owner','sabora_root_recovery_fn_owner',
   'sabora_staff_lifecycle_fn_owner','sabora_staff_invitation_enqueue_fn_owner',
   'sabora_staff_custody_fn_owner','sabora_staff_custody_reader_fn_owner','sabora_staff_enrollment_fn_owner',
   'sabora_staff_identity_fn_owner','sabora_staff_directory_fn_owner','sabora_staff_invitation_dispatch_fn_owner'))
 SELECT count(*)=10 AND bool_and(NOT (rolcanlogin OR rolsuper OR rolbypassrls)
  AND NOT pg_has_role(current_user,oid,'SET') AND NOT has_schema_privilege(oid,'sabora','CREATE'))
 AND has_function_privilege('sabora_root_bootstrap_fn_owner','extensions.hmac(bytea,bytea,text)','EXECUTE')
 AND has_function_privilege('sabora_root_recovery_fn_owner','extensions.hmac(bytea,bytea,text)','EXECUTE')
 AND has_function_privilege('sabora_staff_enrollment_fn_owner','extensions.hmac(bytea,bytea,text)','EXECUTE')
 AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_proc p JOIN owners o ON p.proowner=o.oid
  WHERE p.pronamespace='sabora'::regnamespace AND p.prosecdef AND
   (has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE')
    OR has_function_privilege('service_role',p.oid,'EXECUTE')))
 FROM owners) IS DISTINCT FROM TRUE THEN
  RAISE EXCEPTION 'sabora_h1_delta_catalog_check_4'; END IF;
END; $s55_catalog_4$;
SELECT 'sabora_s55_identity_delta_nonsuperuser_verified';

DO $s55_catalog_5$ BEGIN
 IF (SELECT count(*)=6 AND bool_and(p.prosecdef AND NOT pg_has_role(current_user,r.oid,'SET')
  AND NOT has_schema_privilege(r.oid,'sabora','CREATE')
  AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
  AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
  AND NOT has_function_privilege('service_role',p.oid,'EXECUTE'))
 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_roles r ON r.oid=p.proowner
 WHERE r.rolname='sabora_floor_push_fn_owner' AND p.pronamespace='sabora'::regnamespace) IS DISTINCT FROM TRUE THEN
  RAISE EXCEPTION 'sabora_h1_delta_catalog_check_5'; END IF;
END; $s55_catalog_5$;
SELECT 'sabora_s55_floor_push_nonsuperuser_verified';

DO $s55_catalog_6$ BEGIN
 IF (SELECT count(*)=2 AND bool_and(p.prosecdef
  AND p.proconfig=ARRAY['search_path=pg_catalog, pg_temp']
  AND pg_get_userbyid(p.proowner)='sabora_root_bootstrap_fn_owner'
  AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
  AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
  AND NOT has_function_privilege('service_role',p.oid,'EXECUTE'))
 FROM pg_catalog.pg_proc p WHERE p.oid IN (
  'sabora.root_bootstrap_enrollment_candidate(text,uuid,uuid,uuid,uuid,text,uuid,bigint,text)'::regprocedure,
  'sabora.require_root_initial_registration_candidate()'::regprocedure)) IS DISTINCT FROM TRUE
 OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_trigger
  WHERE tgrelid='sabora.root_bootstrap_receipt'::regclass
  AND tgname='root_bootstrap_receipt_requires_passkey' AND tgenabled='O'
  AND tgfoid='sabora.require_root_initial_registration_candidate()'::regprocedure) THEN
  RAISE EXCEPTION 'sabora_h1_delta_catalog_check_6'; END IF;
END; $s55_catalog_6$;
SELECT 'sabora_s55_initial_root_nonsuperuser_verified';
`;
const ledgerSelect=`SELECT COALESCE(jsonb_agg(jsonb_build_object('ordinal',ordinal,'name',name,
 'sha256',sha256,'application_count',application_count) ORDER BY ordinal),'[]'::jsonb) FROM ${table}`;
const checkPrefix=count=>`DO $s55_prefix$ BEGIN
 IF (${ledgerSelect}) IS DISTINCT FROM ${jsonSql(H1_DELTA_LEDGER.slice(0,count))}
  THEN RAISE EXCEPTION 'sabora_h1_delta_prefix_mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM pg_catalog.pg_class c CROSS JOIN LATERAL pg_catalog.aclexplode(c.relacl) a
  WHERE c.oid='${table}'::regclass AND a.grantee<>c.relowner)
  THEN RAISE EXCEPTION 'sabora_h1_delta_ledger_acl'; END IF;
END; $s55_prefix$;
`;
export function buildH1DeltaSql(root,{manifest=buildMigrationManifest(root),readSql=name=>readFileSync(join(root,'docs/security/sql-candidates',name))}={}){
 if(manifest.length!==103||sha256(stableStringify(manifest))!=='341d7b12a15bcf369f9f36353f11b27d64a58d4cfce2ccf5204969c84f6d3528')stop('genesis_manifest_mismatch');
 const genesisRows=manifest.map(({version,name,sha256})=>({version,name,sha256,application_count:1}));
 const pieces=H1_DELTA_ENTRIES.map((entry,index)=>{
  const bytes=readSql(entry.name);
  if(!Buffer.isBuffer(bytes)||bytes.length!==entry.bytes||sha256(bytes)!==entry.sha256)stop('reviewed_bytes_changed');
  const sql=bytes.toString('utf8');
  const begin=[...sql.matchAll(/^BEGIN;[ \t]*\r?$/gm)],end=[...sql.matchAll(/^COMMIT;[ \t]*\r?$/gm)];
  const bare=x=>x.replace(/--[^\n]*(?:\n|$)/g,'').trim();
  if(!Buffer.from(sql).equals(bytes)||/^\s*\\/m.test(sql)||begin.length!==1||end.length!==1||
   begin[0].index>=end[0].index||bare(sql.slice(0,begin[0].index))||
   bare(sql.slice(end[0].index+end[0][0].length)))stop('reviewed_transaction_shape');
  const cut=begin[0].index+begin[0][0].length;
  const insert=`INSERT INTO ${table}(ordinal,name,sha256) VALUES (${entry.ordinal},'${entry.name}','${entry.sha256}');\n`;
  return sql.slice(0,cut)+'\n'+(index===0?createLedger:'')+checkPrefix(index)+
   sql.slice(cut,end[0].index)+'\n'+H1_DELTA_CV005_SQL+insert+checkPrefix(index+1)+sql.slice(end[0].index)+'\n'+H1_DELTA_CV005_SQL;
 });
 // Keep every original transaction and record its exact bytes within it.
 // No automatic retry: a partial ledger requires explicit reconciliation.
 return `DO $s55_lock$ BEGIN
 IF NOT pg_catalog.pg_try_advisory_lock(513046,1) THEN RAISE EXCEPTION 'sabora_h1_delta_concurrent'; END IF;
 IF pg_catalog.to_regclass('${table}') IS NOT NULL THEN RAISE EXCEPTION 'sabora_h1_delta_already_started'; END IF;
END; $s55_lock$;\n`+guard(genesisRows)+H1_DELTA_LOGIN_SNAPSHOT_SQL+H1_DELTA_CV005_SQL+pieces.join('\n')+guard(genesisRows)+
 checkPrefix(H1_DELTA_ENTRIES.length)+H1_DELTA_CATALOG_SQL+`SELECT 'sabora_h1_delta_ledger:' || (${ledgerSelect})::text;
SELECT 'sabora_h1_delta_catalog_ledger_verified';\n`;
}
export function verifyAppliedH1DeltaLedger(stdout){
 const lines=stdout.trim().split('\n'),prefix='sabora_h1_delta_ledger:',rows=lines.filter(x=>x.startsWith(prefix));
 if(rows.length!==1||lines.at(-2)!==rows[0]||lines.at(-1)!=='sabora_h1_delta_catalog_ledger_verified')stop('ledger_missing');
 let ledger;try{ledger=JSON.parse(rows[0].slice(prefix.length));}catch{stop('ledger_invalid');}
 if(stableStringify(ledger)!==stableStringify(H1_DELTA_LEDGER)||
  sha256(stableStringify(ledger))!==H1_DELTA_LEDGER_SHA256)stop('ledger_mismatch');
 return {ledger,appliedLedgerSha256:H1_DELTA_LEDGER_SHA256};
}
// The original genesis receipt is pinned to the recorded installation.
// Its bytes remain untouched; operator must stage a private copy.
const GENESIS_SHA='fa1759a001d76c0cdf8af26a71c5e301d2230653';
const GENESIS_RESULT_SHA256='846cd09d8c2acf069d90113e83344d391b892249f3ab35cdb8c0e41085eff075';
const GENESIS_MANIFEST_SHA256='341d7b12a15bcf369f9f36353f11b27d64a58d4cfce2ccf5204969c84f6d3528';
const GENESIS_LEDGER_SHA256='af02a33a5595a7f95c809631e793450be67cd743a573d9c3271f0b20d13a35e5';
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)&&!/^0+$/.test(v);
export function assertH1DeltaApproval(env,sha,scope='explicit-first-test-h1-delta'){
 if(!['explicit-first-test-h1-delta','explicit-first-test-h1-runtime-provision','explicit-first-test-root-grant'].includes(scope))stop('invalid_sql_scope');
 if(!/^[a-f0-9]{40}$/.test(sha||'')||
  env.SABORA_S55_SQL_APPROVAL!==scope||
  env.SABORA_S55_APPROVED_RELEASE_SHA!==sha||
  env.SABORA_S55_APPROVED_DELTA_MANIFEST_SHA256!==H1_DELTA_MANIFEST_SHA256||
  env.SABORA_S55_APPROVED_GENESIS_RESULT_SHA256!==GENESIS_RESULT_SHA256||
  env.SABORA_S46_DDL_EXCLUSION!=='verified-by-authorized-operator')
  stop('separate_delta_sql_approval_required');
 const number=(key,max)=>{const v=env[key];if(!/^[1-9][0-9]{0,8}$/.test(v||'')||Number(v)>max)stop('approved_timeout_required');return Number(v);};
 const statement=number('SABORA_S46_STATEMENT_TIMEOUT_MS',300000),lock=number('SABORA_S46_LOCK_TIMEOUT_MS',60000),
  total=number('SABORA_S46_TOTAL_TIMEOUT_MS',1800000);
 if(lock>statement||statement>total)stop('invalid_timeout_order');
 return {statement,lock,total};
}
export function hostedH1SessionGuard(expectedSystemIdSha256){
 if(!hash(expectedSystemIdSha256))stop('database_identity_required');
 return `DO $s55_live$ BEGIN
 IF current_database()<>'postgres' OR session_user<>'postgres' OR current_user<>session_user
  OR current_setting('server_version_num')::integer/10000<>17
  OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_stat_ssl WHERE pid=pg_catalog.pg_backend_pid()
   AND ssl AND version IN ('TLSv1.2','TLSv1.3'))
  OR (SELECT pg_catalog.encode(extensions.digest(system_identifier::text,'sha256'),'hex')
      FROM pg_catalog.pg_control_system()) IS DISTINCT FROM '${expectedSystemIdSha256}'
  THEN RAISE EXCEPTION 'sabora_h1_delta_live_identity_denied'; END IF;
END; $s55_live$;
`;
}
export function makeH1DeltaResult(stdout,{sha,expected,genesis,now=Date.now()}){
 const {ledger,appliedLedgerSha256}=verifyAppliedH1DeltaLedger(stdout);
 const result={schema:'sabora-h1-delta-result/v1',repository:REPO,projectId:PROJECT_ID,
  releaseSha:sha,database:'postgres',postgresMajor:17,
  sourceSystemIdSha256:expected.databaseIdentitySha256,databaseTlsIdentitySha256:expected.databaseTlsIdentitySha256,
  genesisResultSha256:genesis.sqlResultSha256,genesisLedgerSha256:genesis.appliedLedgerSha256,
  manifestSha256:H1_DELTA_MANIFEST_SHA256,appliedLedgerSha256,ledger,
  completedAt:new Date(now).toISOString(),status:'catalog-ledger-verified'};
 const bytes=Buffer.from(JSON.stringify(result,null,2)+'\n');
 verifyH1DeltaResult(bytes,{sha,expected,genesis,now,binding:{manifestSha256:H1_DELTA_MANIFEST_SHA256,
  resultSha256:sha256(bytes)}});
 return bytes;
}
export function prepareH1DbaContext(root,env,scope){
 assertSaboraExecutor({env,root});
 const sha=env.SABORA_S46_RELEASE_SHA,limits=assertH1DeltaApproval(env,sha,scope);
 const git=args=>runReviewedGit(root,args).toString('utf8').trim();
 if(git(['rev-parse','HEAD'])!==sha||git(['rev-parse','origin/main'])!==sha||
  git(['--no-optional-locks','status','--porcelain','--untracked-files=all']))
  stop('exact_clean_main_required');
 if(git(['rev-parse',sha+':supabase/migrations'])!=='634d7e863554ba4d5704275164abbd30213d16b7')
  stop('genesis_tree_changed');
 const output=env.SABORA_S46_OUTPUT_DIR;
 const original=Buffer.from(loadPrivateFile(join(output,'sql-genesis-'+GENESIS_SHA+'.json'),{secret:true,maxBytes:128*1024}));
 if(sha256(original)!==GENESIS_RESULT_SHA256)stop('original_genesis_receipt_changed');
 const originalValue=JSON.parse(original.toString('utf8'));
 const caPem=loadPrivateFile(env.SABORA_S46_DB_CA_FILE,{secret:false});
 const password=loadPrivateFile(env.SABORA_S46_DB_PASSWORD_FILE,{secret:true,consume:true}).replace(/\r?\n$/,'');
 const t=validateTransport({host:env.SABORA_S46_DB_HOST,user:env.SABORA_S46_DB_USER,
  port:env.SABORA_S46_DB_PORT,expectedSystemIdSha256:env.SABORA_S46_EXPECTED_SYSTEM_ID_SHA256,
  caPemB64:Buffer.from(caPem).toString('base64'),password});
 const expected={databaseIdentitySha256:env.SABORA_S46_EXPECTED_SYSTEM_ID_SHA256,
  databaseTlsIdentitySha256:sha256(stableStringify({host:t.host,port:t.port,sslMode:'verify-full',caSha256:sha256(caPem)})),
  migrationTreeSha256:GENESIS_MANIFEST_SHA256,appliedLedgerSha256:GENESIS_LEDGER_SHA256,
  initialCatalogSha256:originalValue.catalogSha256};
 const genesis=verifyGenesisSqlResult(original,{releaseSha:GENESIS_SHA,expected,resultSha256:GENESIS_RESULT_SHA256});
 return {sha,limits,output,t,password,expected,genesis};
}
export function runH1DbaSql({output,t,password,limits},sql){
 const dir=mkdtempSync(join(output,'.sabora-h1-dba-')),ca=join(dir,'approved-root-ca.pem');
 try{
  writeFileSync(ca,t.caPem,{mode:0o600,flag:'wx'});
  return spawnSync('/usr/bin/psql',['-X','-w','-q','-t','-A','-v','ON_ERROR_STOP=1','--file=-'],{
   input:sql,env:{PATH:'/usr/bin:/bin',HOME:dir,LANG:'C',PGHOST:t.host,PGPORT:String(t.port),
    PGUSER:t.user,PGDATABASE:'postgres',PGPASSWORD:password,PGSSLMODE:'verify-full',PGSSLROOTCERT:ca,
    PGGSSENCMODE:'disable',PGCONNECT_TIMEOUT:'10',PGOPTIONS:'-c statement_timeout='+limits.statement+' -c lock_timeout='+limits.lock},
   encoding:'utf8',maxBuffer:4*1024*1024,timeout:limits.total});
 }finally{rmSync(dir,{recursive:true,force:true});}
}
function applyH1Delta(root,env){
 const sha=env.SABORA_S46_RELEASE_SHA;
 assertH1DeltaApproval(env,sha);
 const output=env.SABORA_S46_OUTPUT_DIR;
 const intentPath=join(output,'sql-h1-delta-intent-'+sha+'.json');
 const resultPath=join(output,'sql-h1-delta-'+sha+'.json');
 if([intentPath,resultPath].some(path=>lstatSync(path,{throwIfNoEntry:false})))stop('previous_attempt_reconcile_no_retry');
 const context=prepareH1DbaContext(root,env,'explicit-first-test-h1-delta');
 const {expected,genesis}=context;
 const sql=hostedH1SessionGuard(expected.databaseIdentitySha256)+buildH1DeltaSql(root,{readSql:name=>{
  const path='docs/security/sql-candidates/'+name,bytes=runReviewedGit(root,['show',sha+':'+path]);
  if(!bytes.equals(readFileSync(join(root,path))))stop('reviewed_sql_bytes_changed');return bytes;
 }});
 // Exclusive durable intent before connecting; no replay after an unknown result.
 writePrivateReceipt(intentPath,JSON.stringify({schema:'sabora-h1-delta-attempt/v1',repository:REPO,
  projectId:PROJECT_ID,releaseSha:sha,manifestSha256:H1_DELTA_MANIFEST_SHA256,
  genesisResultSha256:genesis.sqlResultSha256,startedAt:new Date().toISOString()})+'\n');
 const run=runH1DbaSql(context,sql);
 let bytes;
 if(!run.error&&run.status===0){
  try{bytes=makeH1DeltaResult(run.stdout,{sha,expected,genesis});}catch{/* uncertain, no receipt */}
 }
 if(!bytes){
  writePrivateReceipt(join(output,'sql-h1-delta-unknown-'+sha+'.json'),JSON.stringify({schema:'sabora-h1-delta-unknown/v1',
   releaseSha:sha,observedAt:new Date().toISOString(),status:'unknown-stop-reconcile'})+'\n');
  stop('result_unknown_reconcile_no_retry');
 }
 writePrivateReceipt(resultPath,bytes);
 process.stdout.write('sabora_h1_delta_catalog_ledger_verified\n');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const root=resolve(fileURLToPath(new URL('../..',import.meta.url)));
  if(process.argv.length===2)process.stdout.write(buildH1DeltaSql(root));
  else if(process.argv.length===3&&process.argv[2]==='apply')applyH1Delta(root,process.env);
  else stop('arguments_denied');
 }catch(e){process.stderr.write((String(e.message).startsWith('sabora_h1_delta_stop:')?e.message:
  'sabora_h1_delta_stop:preflight_or_execution_failed')+'\n');process.exitCode=1;}
}
