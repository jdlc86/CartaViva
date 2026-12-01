// Shared SQL construction, not a database connection. Only the reviewed chain
// is selectable via the CLI. Production admission remains a separate boundary.
import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildMigrationManifest} from './migration-manifest.mjs';
import {validateMigrationAudit} from './migration-audit.mjs';
import {reviewedMigrationFrame,renderMigrationTransaction} from './sabora-migration-transaction.mjs';
const stop=()=>{throw Error('sabora_atomic_migration_invalid');};
export const LEDGER_SQL=String.raw`CREATE SCHEMA sabora_migration_meta;
REVOKE ALL ON SCHEMA sabora_migration_meta FROM PUBLIC, anon, authenticated;
CREATE TABLE sabora_migration_meta.applied_migrations(
 version text PRIMARY KEY CHECK(version ~ '^[0-9]{14}$'),
 name text NOT NULL UNIQUE,
 sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'),
 application_count integer NOT NULL DEFAULT 1 CHECK(application_count=1),
 applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON sabora_migration_meta.applied_migrations FROM PUBLIC, anon, authenticated;
CREATE FUNCTION sabora_migration_meta.reject_ledger_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $guard$
BEGIN RAISE EXCEPTION 'sabora_migration_ledger_append_only'; END;
$guard$;
REVOKE ALL ON FUNCTION sabora_migration_meta.reject_ledger_mutation() FROM PUBLIC, anon, authenticated;
-- Default ACLs can grant rights directly to provider roles. Revoke every
-- non-owner grant on these three new objects without changing global ACLs.
DO $s51_ledger_acl$ DECLARE grant_entry record;
BEGIN
 FOR grant_entry IN
  SELECT DISTINCT obj.target,r.rolname
  FROM (
   SELECT 'SCHEMA sabora_migration_meta' AS target,nspowner AS owner,nspacl AS acl
   FROM pg_catalog.pg_namespace WHERE nspname='sabora_migration_meta'
   UNION ALL SELECT 'TABLE sabora_migration_meta.applied_migrations',relowner,relacl
   FROM pg_catalog.pg_class WHERE oid='sabora_migration_meta.applied_migrations'::regclass
   UNION ALL SELECT 'FUNCTION sabora_migration_meta.reject_ledger_mutation()',proowner,proacl
   FROM pg_catalog.pg_proc WHERE oid='sabora_migration_meta.reject_ledger_mutation()'::regprocedure
  ) AS obj CROSS JOIN LATERAL pg_catalog.aclexplode(obj.acl) AS acl
  JOIN pg_catalog.pg_roles r ON r.oid=acl.grantee
  WHERE acl.grantee<>obj.owner
 LOOP
  EXECUTE pg_catalog.format('REVOKE ALL ON %s FROM %I CASCADE',grant_entry.target,grant_entry.rolname);
 END LOOP;
END; $s51_ledger_acl$;
CREATE TRIGGER sabora_migration_ledger_immutable
 BEFORE UPDATE OR DELETE OR TRUNCATE ON sabora_migration_meta.applied_migrations
 FOR EACH STATEMENT EXECUTE FUNCTION sabora_migration_meta.reject_ledger_mutation();
`;
export const CV005_CHECK_SQL=`DO $s51_cv005$
BEGIN
 IF EXISTS (
  SELECT 1 FROM pg_catalog.pg_auth_members m
   JOIN pg_catalog.pg_roles g ON g.oid=m.roleid
   JOIN pg_catalog.pg_roles member ON member.oid=m.member
   JOIN pg_catalog.pg_roles grantor ON grantor.oid=m.grantor
  WHERE (left(g.rolname,7)='sabora_' OR left(member.rolname,7)='sabora_')
   AND NOT (left(g.rolname,7)='sabora_' AND member.rolname=session_user::text
    AND grantor.rolsuper AND m.admin_option AND NOT m.set_option AND NOT m.inherit_option)
 ) THEN RAISE EXCEPTION 'sabora_s51_unsafe_membership'; END IF;
 IF current_user<>session_user THEN RAISE EXCEPTION 'sabora_s51_role_changed'; END IF;
 IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE left(rolname,7)='sabora_' AND
  (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication OR
   (right(rolname,9)='_fn_owner' AND rolinherit))) THEN RAISE EXCEPTION 'sabora_s51_unsafe_role_attributes'; END IF;
 IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles r JOIN pg_catalog.pg_namespace n ON n.nspname='sabora'
  WHERE left(r.rolname,7)='sabora_' AND pg_catalog.has_schema_privilege(r.oid,n.oid,'CREATE'))
 THEN RAISE EXCEPTION 'sabora_s51_residual_schema_create'; END IF;
END;
$s51_cv005$;
`;
export function renderAtomicMigration(entry,bytes,{first=false,firstGuard=''}={}){
 if(!entry||typeof entry.name!=='string'||!/^\d{14}_[A-Za-z0-9_-]+\.sql$/.test(entry.name)||
  entry.version!==entry.name.slice(0,14))stop();
 const frame=reviewedMigrationFrame(entry,bytes,{reject:stop});
 if(/^SET\s+CONSTRAINTS\b/im.test(frame.sql))stop();
 // Both schema genesis (if first) and ledger insertion are in the migration's
 // own transaction. A deferred constraint failure at COMMIT rolls back both.
 const insert="INSERT INTO sabora_migration_meta.applied_migrations(version,name,sha256) VALUES ('"+
  entry.version+"','"+entry.name+"','"+entry.sha256+"');\n";
 return renderMigrationTransaction(frame,{beginGuard:first?firstGuard+LEDGER_SQL:'',
  commitGuard:CV005_CHECK_SQL+insert});
}
export function buildReviewedMigrationSql(root,only,{firstGuard='',manifest=buildMigrationManifest(root),
 readSql=path=>readFileSync(join(root,path))}={}){
 validateMigrationAudit(manifest);
 if(only!==undefined&&!manifest.some(e=>e.name===only))stop();
 return manifest.map((entry,index)=>({entry,index})).filter(x=>only===undefined||x.entry.name===only)
  .map(({entry,index})=>renderAtomicMigration(entry,readSql('supabase/migrations/'+entry.name),{first:index===0,firstGuard})+
   // CV005 requires inspecting committed state after EVERY version. Keep the
   // pre-COMMIT guard as well, so a violation inside a migration rolls back.
   CV005_CHECK_SQL).join('\n');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  if(process.argv.length!==3)stop();
  const root=resolve(fileURLToPath(new URL('../..',import.meta.url)));
  process.stdout.write(buildReviewedMigrationSql(root,process.argv[2]));
 }catch{process.stderr.write('sabora_atomic_migration_invalid\n');process.exitCode=1;}
}
