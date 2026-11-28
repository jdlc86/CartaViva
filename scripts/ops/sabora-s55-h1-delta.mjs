// Offline builder: produces SQL only. No connection, credentials or approval.
// Use solely through the authorized DBA channel after exact-main/CI review.
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildMigrationManifest} from '../ci/migration-manifest.mjs';
import {sha256} from './sabora-release-protected-store.mjs';
import {stableStringify} from '../ci/sabora-release-governor.mjs';
import {H1_DELTA_ENTRIES,H1_DELTA_LEDGER,H1_DELTA_LEDGER_SHA256} from './sabora-release-sql-delta.mjs';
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
 ordinal integer PRIMARY KEY CHECK(ordinal BETWEEN 1 AND 14),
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
   sql.slice(cut,end[0].index)+'\n'+insert+checkPrefix(index+1)+sql.slice(end[0].index)+'\n';
 });
 // Keep every original transaction and record its exact bytes within it.
 // No automatic retry: a partial ledger requires explicit reconciliation.
 return `DO $s55_lock$ BEGIN
 IF NOT pg_catalog.pg_try_advisory_lock(513046,1) THEN RAISE EXCEPTION 'sabora_h1_delta_concurrent'; END IF;
 IF pg_catalog.to_regclass('${table}') IS NOT NULL THEN RAISE EXCEPTION 'sabora_h1_delta_already_started'; END IF;
END; $s55_lock$;\n`+guard(genesisRows)+pieces.join('\n')+guard(genesisRows)+
 checkPrefix(H1_DELTA_ENTRIES.length)+`SELECT 'sabora_h1_delta_ledger:' || (${ledgerSelect})::text;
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
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(process.argv.length!==2)stop('arguments_denied');
 process.stdout.write(buildH1DeltaSql(resolve(fileURLToPath(new URL('../..',import.meta.url)))));
}
