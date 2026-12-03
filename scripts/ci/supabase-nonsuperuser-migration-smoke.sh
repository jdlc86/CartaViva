#!/usr/bin/env bash
set -euo pipefail
# CV-005: full Sabora migration chain executed by a PG17 CREATEROLE role
# with the observed managed-DBA BYPASSRLS attribute but WITHOUT SUPERUSER,
# in a network-disabled, disposable Actions job.
# This is not a live Supabase test and does not emulate its supautils hooks.
if [[ "$(printenv GITHUB_ACTIONS || true)" != true ||
      -z "$(printenv GITHUB_RUN_ID || true)" ||
      -z "$(printenv RUNNER_TEMP || true)" || "$#" -ne 0 ]]; then
  echo 'sabora_nonsuperuser_harness_required' >&2; exit 1
fi
for tool in node docker sha256sum; do command -v "$tool" >/dev/null; done
node scripts/ci/migration-audit.mjs >/dev/null
container="sabora-pg-role-ci-$GITHUB_RUN_ID-$$"
operator="cv005_ci_migration_operator"
database="sabora_ci_migration_compat"
cleanup(){ docker rm -f -v "$container" >/dev/null 2>&1 || true; }
trap cleanup EXIT
docker run -d --name "$container" --network none \
  --label io.sabora.ci.pg17-migration=disposable \
  -e POSTGRES_PASSWORD=sabora_ci_disposable_only \
  -e 'POSTGRES_INITDB_ARGS=--auth-host=scram-sha-256 --auth-local=trust' postgres:17-alpine \
  -c shared_preload_libraries=pg_stat_statements -c logging_collector=on >/dev/null
[[ "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$container")" == none ]] || {
  echo 'sabora_nonsuperuser_network_isolation_failed' >&2; exit 1;
}
ready=false
for attempt in $(seq 1 60); do
  # The official Postgres image first starts a *temporary* init server and
  # shuts it down. Avoid treating that transient socket as readiness.
  if docker logs "$container" 2>&1 | grep -q 'PostgreSQL init process complete' &&
     docker exec "$container" psql -X -U postgres -d postgres -Atqc 'select 1' >/dev/null 2>&1; then
    ready=true; break
  fi
  sleep 1
done
[[ "$ready" == true ]] || { echo 'sabora_nonsuperuser_db_not_ready' >&2; exit 1; }

# Only fixture bootstrapping uses the container superuser: the application
# migration chain is run as the non-superuser role against its own database.
docker exec -i "$container" psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres <<'SQL' >/dev/null
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE ROLE cv005_ci_migration_operator LOGIN CREATEROLE INHERIT
  NOSUPERUSER BYPASSRLS NOREPLICATION;
CREATE ROLE cv005_ci_restricted_probe LOGIN NOINHERIT NOSUPERUSER
  NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
SQL
docker exec "$container" psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres \
  -c "CREATE DATABASE $database OWNER $operator" >/dev/null
docker exec -i "$container" psql -X -v ON_ERROR_STOP=1 -U postgres -d "$database" <<'SQL' >/dev/null
CREATE SCHEMA extensions AUTHORIZATION cv005_ci_migration_operator;
CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
SQL
# Diagnose the fixture with public, boolean role attributes only. This must be
# the effective session role, not a SELECT about a separately created account.
# The evidence never includes passwords, URLs or operational identity names.
role_check="$(docker exec "$container" psql -X -v ON_ERROR_STOP=1 \
  -U "$operator" -d "$database" -Atqc \
  "SELECT CASE WHEN current_user = '$operator' THEN 'expected' ELSE 'unexpected' END,
          rolsuper, rolbypassrls, rolcreaterole, rolcanlogin
   FROM pg_roles WHERE rolname = current_user")"
if [[ "$role_check" != 'expected|f|t|t|t' ]]; then
  echo "sabora_nonsuperuser_role_preflight_failed:${role_check:-empty}" >&2
  exit 1
fi
echo 'sabora_nonsuperuser_role_preflight_ok'
node scripts/ci/sabora-migration-transaction-pg17-lab.mjs "$container"

# The read-only first-install gate must accept the exact Option A fixture, reject
# a runtime identity, and notice even a ledger-only partial installation.
admission="$(docker exec -i "$container" psql -X -Atq -v ON_ERROR_STOP=1 \
  -U "$operator" -d "$database" < scripts/ci/sabora-pg17-owner-admission.sql)"
[[ "$admission" == 'PREFLIGHT_ONLY:option_a_managed_dba_candidate' ]] || {
  echo "sabora_option_a_admission_failed:${admission:-empty}" >&2; exit 1;
}
restricted_admission="$(docker exec -i "$container" psql -X -Atq -v ON_ERROR_STOP=1 \
  -U cv005_ci_restricted_probe -d "$database" < scripts/ci/sabora-pg17-owner-admission.sql)"
[[ "$restricted_admission" == 'NO_GO:option_a_dba_attributes_required' ]] || {
  echo "sabora_runtime_admission_not_denied:${restricted_admission:-empty}" >&2; exit 1;
}
docker exec -i "$container" psql -X -q -v ON_ERROR_STOP=1 -U "$operator" -d "$database" <<'SQL'
CREATE SCHEMA sabora_migration_meta;
CREATE TABLE sabora_migration_meta.applied_migrations(version text PRIMARY KEY);
SQL
partial_admission="$(docker exec -i "$container" psql -X -Atq -v ON_ERROR_STOP=1 \
  -U "$operator" -d "$database" < scripts/ci/sabora-pg17-owner-admission.sql)"
[[ "$partial_admission" == 'NO_GO:first_install_state_not_clean' ]] || {
  echo "sabora_partial_install_admission_not_denied:${partial_admission:-empty}" >&2; exit 1;
}
docker exec "$container" psql -X -q -v ON_ERROR_STOP=1 -U "$operator" -d "$database" \
  -c 'DROP SCHEMA sabora_migration_meta CASCADE'
echo 'sabora_option_a_owner_admission_verified'

# Verify actual PostgreSQL 17 bootstrap membership semantics in the
# disposable database. The admin's bootstrap grant cannot be removed by
# CREATEROLE; only a separate short-lived own grant may be revoked.
docker exec "$container" psql -X -v ON_ERROR_STOP=1 -U "$operator" -d "$database" -c \
  'CREATE ROLE sabora_ci_membership_probe NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS' >/dev/null
baseline="$(docker exec "$container" psql -X -v ON_ERROR_STOP=1 \
  -U "$operator" -d "$database" -Atqc \
  "SELECT count(*) FROM pg_auth_members m
   JOIN pg_roles r ON r.oid=m.roleid
   JOIN pg_roles giver ON giver.oid=m.grantor
   WHERE r.rolname='sabora_ci_membership_probe'
     AND m.member=(SELECT oid FROM pg_roles WHERE rolname=current_user)
     AND giver.rolsuper AND m.admin_option
     AND NOT m.set_option AND NOT m.inherit_option")"
[[ "$baseline" == 1 ]] || {
  echo 'sabora_nonsuperuser_role_semantics_unexpected' >&2; exit 1;
}
docker exec "$container" psql -X -v ON_ERROR_STOP=1 -U "$operator" -d "$database" -c \
  "REVOKE sabora_ci_membership_probe FROM $operator" >/dev/null 2>&1 || true
remaining="$(docker exec "$container" psql -X -v ON_ERROR_STOP=1 \
  -U "$operator" -d "$database" -Atqc \
  "SELECT count(*) FROM pg_auth_members m
   JOIN pg_roles r ON r.oid=m.roleid
   WHERE r.rolname='sabora_ci_membership_probe'
     AND m.member=(SELECT oid FROM pg_roles WHERE rolname=current_user)")"
[[ "$remaining" == 1 ]] || {
  echo 'sabora_nonsuperuser_bootstrap_grant_changed' >&2; exit 1;
}
docker exec "$container" psql -X -v ON_ERROR_STOP=1 -U "$operator" -d "$database" -c \
  'DROP ROLE sabora_ci_membership_probe' >/dev/null
echo 'sabora_nonsuperuser_bootstrap_membership_confirmed'

# Exercise the shared ledger definition with provider-style default grants.
# Keep the probe in one rolled-back transaction on the same disposable DB.
{
 printf '%s\n' 'BEGIN;' 'ALTER DEFAULT PRIVILEGES GRANT ALL ON TABLES TO service_role;' \
   'ALTER DEFAULT PRIVILEGES GRANT ALL ON SCHEMAS TO service_role;' \
   'ALTER DEFAULT PRIVILEGES GRANT ALL ON FUNCTIONS TO service_role;'
 node --input-type=module -e 'import {LEDGER_SQL} from "./scripts/ci/sabora-s46-atomic-migration.mjs"; process.stdout.write(LEDGER_SQL);'
 printf '%s\n' "SELECT has_schema_privilege('service_role','sabora_migration_meta','USAGE'), has_table_privilege('service_role','sabora_migration_meta.applied_migrations','SELECT,INSERT,UPDATE,DELETE,TRUNCATE'), has_function_privilege('service_role','sabora_migration_meta.reject_ledger_mutation()','EXECUTE');" 'ROLLBACK;'
} | docker exec -i "$container" psql -X -Atq -v ON_ERROR_STOP=1 -U "$operator" -d "$database" \
 | grep -Fxq 'f|f|f'
echo 'sabora_s51_ledger_provider_default_acl_denied'

log="$RUNNER_TEMP/sabora-nonsuperuser-$GITHUB_RUN_ID-$.log"
count=0
expected_count="$(find supabase/migrations -maxdepth 1 -type f -name '*.sql' -printf '%f\n' | wc -l | tr -d '[:space:]')"
[[ "$expected_count" =~ ^[1-9][0-9]*$ ]] || {
  echo 'sabora_nonsuperuser_invalid_expected_chain' >&2; exit 1;
}
# Same single-session SQL generator as the candidate VPS executor, but the
# lab connects only to its own network-disabled Docker container.
docker exec "$container" psql -X -U postgres -d "$database" -v ON_ERROR_STOP=1 -c \
 "GRANT EXECUTE ON FUNCTION pg_catalog.pg_control_system() TO $operator" >/dev/null
snapshot="$RUNNER_TEMP/s51-snapshot-$GITHUB_RUN_ID-$$.json"
sqlfile="$RUNNER_TEMP/s51-genesis-$GITHUB_RUN_ID-$$.sql"
docker exec -i "$container" psql -X -Atq -v ON_ERROR_STOP=1 -U "$operator" -d "$database" \
 < scripts/ci/sabora-s46-dba-readonly.sql > "$snapshot"
node --input-type=module -e '
 import {readFileSync} from "node:fs";
 import {buildGenesisSql} from "./scripts/ops/sabora-s46-genesis.mjs";
 process.stdout.write(buildGenesisSql(process.cwd(),JSON.parse(readFileSync(process.argv[1],"utf8"))));
 ' "$snapshot" > "$sqlfile"
# Wait for the real cooperative lock in another session, then prove the
# contender stops before creating any ledger. Keep both in the same fixture.
docker exec "$container" psql -X -Atq -v ON_ERROR_STOP=1 -U "$operator" -d "$database" \
 -c 'SELECT pg_advisory_lock(513046,1); SELECT pg_sleep(6);' >/dev/null &
lock_pid=$!
held=false
for _ in $(seq 1 30); do
 if [[ "$(docker exec "$container" psql -X -Atq -v ON_ERROR_STOP=1 -U "$operator" -d "$database" \
  -c "SELECT EXISTS (SELECT 1 FROM pg_locks WHERE locktype='advisory' AND classid=513046 AND objid=1 AND objsubid=2 AND granted)")" == t ]]; then
  held=true
  break
 fi
 sleep 0.1
done
[[ "$held" == true ]]
if docker exec -i "$container" psql -X -Atq -v ON_ERROR_STOP=1 -U "$operator" -d "$database" < "$sqlfile" > "$log" 2>&1; then
 echo 'sabora_s51_concurrent_operation_not_denied' >&2
 exit 1
fi
grep -F 'sabora_genesis_concurrent' "$log" >/dev/null
test "$(docker exec "$container" psql -X -Atq -v ON_ERROR_STOP=1 -U "$operator" -d "$database" \
 -c "SELECT to_regnamespace('sabora_migration_meta') IS NULL")" = t
wait "$lock_pid"
echo 'sabora_s51_concurrent_genesis_denied_before_ledger'
if ! docker exec -i "$container" psql -X -Atq -v ON_ERROR_STOP=1 \
 -U "$operator" -d "$database" < "$sqlfile" > "$log" 2>&1; then
 echo 'sabora_nonsuperuser_migration_blocked:single-session' >&2
 grep -E 'ERROR:|FATAL:|permission denied' "$log" | tail -n 4 >&2 || true
 exit 1
fi
grep -Fx 'sabora_s51_genesis_catalog_ledger_verified' "$log" >/dev/null
node --input-type=module -e '
 import {readFileSync} from "node:fs";
 import {buildMigrationManifest} from "./scripts/ci/migration-manifest.mjs";
 import {verifyAppliedGenesisLedger} from "./scripts/ops/sabora-s46-genesis.mjs";
 process.stdout.write("sabora_s51_applied_ledger_sha256:"+verifyAppliedGenesisLedger(
   readFileSync(process.argv[1],"utf8"),buildMigrationManifest(process.cwd()))+"\n");
 ' "$log"
count="$(docker exec "$container" psql -X -U "$operator" -d "$database" -Atqc \
 'SELECT count(*) FROM sabora_migration_meta.applied_migrations')"
# Replay of the same genesis is denied by the live catalog guard, not by a
# malformed script or an invented offline result.
if docker exec -i "$container" psql -X -Atq -v ON_ERROR_STOP=1 \
 -U "$operator" -d "$database" < "$sqlfile" > "$log" 2>&1; then
 echo 'sabora_s51_genesis_replay_not_denied' >&2; exit 1
fi
grep -F 'sabora_genesis_catalog_drift' "$log" >/dev/null
rm -f "$snapshot" "$sqlfile"
echo 'sabora_s51_genesis_single_session_and_replay_verified'
[[ "$count" -eq "$expected_count" ]] || { echo "sabora_nonsuperuser_incomplete_chain:$count/$expected_count" >&2; exit 1; }

# Exact provider-generated DBA membership is the ONLY tolerated membership
# on a Sabora role in this *candidate* contract. All migration-scoped SET/
# INHERIT grants must already have been removed by their originating SQL.
unsafe_memberships="$(docker exec "$container" psql -X -v ON_ERROR_STOP=1 \
  -U "$operator" -d "$database" -Atqc \
  "SELECT count(*) FROM pg_auth_members m
    JOIN pg_roles granted ON granted.oid=m.roleid
    JOIN pg_roles member ON member.oid=m.member
    JOIN pg_roles grantor ON grantor.oid=m.grantor
   WHERE (left(granted.rolname,7)='sabora_'
      OR left(member.rolname,7)='sabora_')
     AND NOT (left(granted.rolname,7)='sabora_'
      AND member.rolname=current_user::text
      AND grantor.rolsuper AND m.admin_option
      AND NOT m.set_option AND NOT m.inherit_option)")"
[[ "$unsafe_memberships" == 0 ]] || {
  echo 'sabora_nonsuperuser_runtime_role_membership_leak' >&2; exit 1;
}
unsafe_role_attrs="$(docker exec "$container" psql -X -v ON_ERROR_STOP=1 \
  -U "$operator" -d "$database" -Atqc \
  "SELECT count(*) FROM pg_roles WHERE left(rolname,7)='sabora_' AND rolname <> current_user
  AND (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb)")"
[[ "$unsafe_role_attrs" == 0 ]] || {
  echo 'sabora_nonsuperuser_sql_role_escalation' >&2; exit 1;
}
echo 'sabora_nonsuperuser_runtime_role_boundary_verified'

# No skipped RLS tables, no unexpected browser schema access or elevation.
test "$(docker exec "$container" psql -X -U "$operator" -d "$database" -Atqc \
  "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='sabora' AND c.relkind='r'
     AND c.relrowsecurity AND c.relforcerowsecurity")" -eq 73 || {
  echo 'sabora_nonsuperuser_force_rls_mismatch' >&2; exit 1;
}
# Negative scope assertion, one boolean per condition; never print credentials.
# A successful migration chain is not security-approved if browser roles gain access or the DBA privileges drift from the expected fixture state.
scope_matrix="$(docker exec "$container" psql -X -v ON_ERROR_STOP=1 \
  -U "$operator" -d "$database" -Atqc \
  "SELECT has_schema_privilege('anon','sabora','USAGE'),
          has_schema_privilege('authenticated','sabora','USAGE'),
          rolsuper,rolbypassrls
   FROM pg_roles WHERE rolname=current_user")"
if [[ "$scope_matrix" != 'f|f|f|t' ]]; then
  echo "sabora_nonsuperuser_privilege_boundary_failed:${scope_matrix:-empty}" >&2
  exit 1
fi
echo 'sabora_nonsuperuser_privilege_boundary_verified'
# Prove the runtime boundary with a distinct real LOGIN, not with the DBA.
runtime_attributes="$(docker exec "$container" psql -X -v ON_ERROR_STOP=1 \
  -U cv005_ci_restricted_probe -d "$database" -Atqc \
  "SELECT rolsuper,rolbypassrls,rolcreaterole,rolcanlogin
   FROM pg_catalog.pg_roles WHERE rolname=current_user")"
[[ "$runtime_attributes" == 'f|f|f|t' ]] || {
  echo 'sabora_provider_runtime_attributes_unsafe' >&2; exit 1
}
if docker exec "$container" psql -X -v ON_ERROR_STOP=1 \
  -U cv005_ci_restricted_probe -d "$database" -c \
  'SET ROLE sabora_h6_fn_owner' >/dev/null 2>&1; then
  echo 'sabora_provider_runtime_owner_escalation' >&2; exit 1
fi
if docker exec "$container" psql -X -v ON_ERROR_STOP=1 \
  -U cv005_ci_restricted_probe -d "$database" -c \
  'SELECT * FROM sabora.orders LIMIT 1' >/dev/null 2>&1; then
  echo 'sabora_provider_runtime_direct_table_read' >&2; exit 1
fi
echo 'sabora_provider_restricted_runtime_denied'
rm -f "$log"
# All versions and checksums must agree with the exact source tree.
ledger_actual="$(docker exec "$container" psql -X -U "$operator" -d "$database" -Atqc \
 "SELECT name || ':' || sha256 FROM sabora_migration_meta.applied_migrations ORDER BY version")"
ledger_expected="$(node scripts/ci/migration-manifest.mjs | node -e \
 'let s="";process.stdin.on("data",x=>s+=x);process.stdin.on("end",()=>console.log(JSON.parse(s).migrations.map(x=>x.name+":"+x.sha256).join("\n")))')"
[[ "$ledger_actual" == "$ledger_expected" ]] || { echo 'sabora_s51_ledger_mismatch' >&2; exit 1; }
# Exercise a COMMIT-time deferred constraint failure after the shared builder
# inserts its ledger record. Neither DDL nor ledger row may survive.
probe="$RUNNER_TEMP/s51-commit-probe-$GITHUB_RUN_ID-$.sql"
node --input-type=module -e '
 import {renderAtomicMigration} from "./scripts/ci/sabora-s46-atomic-migration.mjs";
 import {createHash} from "node:crypto";
 const b=Buffer.from("BEGIN;\nCREATE TABLE sabora_migration_meta.s51_parent(id int PRIMARY KEY);\nCREATE TABLE sabora_migration_meta.s51_child(id int REFERENCES sabora_migration_meta.s51_parent(id) DEFERRABLE INITIALLY DEFERRED);\nINSERT INTO sabora_migration_meta.s51_child VALUES (1);\nCOMMIT;\n");
 process.stdout.write(renderAtomicMigration({name:"00000000000000_s51_atomic_probe.sql",version:"00000000000000",bytes:b.length,sha256:createHash("sha256").update(b).digest("hex")},b));
 ' > "$probe"
if docker exec -i "$container" psql -X -v ON_ERROR_STOP=1 -U "$operator" -d "$database" < "$probe" > "$log" 2>&1; then
 echo 'sabora_s51_commit_failure_not_rejected' >&2; exit 1
fi
grep -F 'violates foreign key constraint' "$log" >/dev/null
rm -f "$probe" "$log"
[[ "$(docker exec "$container" psql -X -U "$operator" -d "$database" -Atqc \
 "SELECT to_regclass('sabora_migration_meta.s51_child') IS NULL AND to_regclass('sabora_migration_meta.s51_parent') IS NULL AND NOT EXISTS (SELECT 1 FROM sabora_migration_meta.applied_migrations WHERE version='00000000000000')")" == t ]] || exit 1
if docker exec "$container" psql -X -v ON_ERROR_STOP=1 -U "$operator" -d "$database" -c \
 'TRUNCATE sabora_migration_meta.applied_migrations' >/dev/null 2>&1; then
 echo 'sabora_s51_ledger_truncate_not_rejected' >&2; exit 1
fi
# The relocated pre-COMMIT CV005 check must reject a genuine, unsafe
# membership change and roll back the ledger entry in the very same transaction.
probe="$RUNNER_TEMP/s51-membership-probe-$GITHUB_RUN_ID-$.sql"
node --input-type=module -e '
 import {renderAtomicMigration} from "./scripts/ci/sabora-s46-atomic-migration.mjs";
 import {createHash} from "node:crypto";
 const b=Buffer.from("BEGIN;\nGRANT sabora_h6_fn_owner TO cv005_ci_restricted_probe WITH SET TRUE, INHERIT TRUE;\nCOMMIT;\n");
 process.stdout.write(renderAtomicMigration({name:"00000000000001_s51_membership_probe.sql",version:"00000000000001",bytes:b.length,sha256:createHash("sha256").update(b).digest("hex")},b));
 ' > "$probe"
if docker exec -i "$container" psql -X -v ON_ERROR_STOP=1 -U "$operator" -d "$database" < "$probe" > "$log" 2>&1; then
 echo 'sabora_s51_membership_failure_not_rejected' >&2; exit 1
fi
grep -F 'sabora_s51_unsafe_membership' "$log" >/dev/null
[[ "$(docker exec "$container" psql -X -U "$operator" -d "$database" -Atqc \
 "SELECT NOT EXISTS (SELECT 1 FROM pg_auth_members WHERE roleid=(SELECT oid FROM pg_roles WHERE rolname='sabora_h6_fn_owner') AND member=(SELECT oid FROM pg_roles WHERE rolname='cv005_ci_restricted_probe')) AND NOT EXISTS (SELECT 1 FROM sabora_migration_meta.applied_migrations WHERE version='00000000000001')")" == t ]] || exit 1
rm -f "$probe" "$log"
echo 'sabora_s51_membership_failure_rolled_back'
# Residual CREATE for a NOLOGIN owner is forbidden even when its memberships
# are clean. The same shared guard must abort it with its ledger row.
probe="$RUNNER_TEMP/s51-create-probe-$GITHUB_RUN_ID-$.sql"
node --input-type=module -e '
 import {renderAtomicMigration} from "./scripts/ci/sabora-s46-atomic-migration.mjs";
 import {createHash} from "node:crypto";
 const b=Buffer.from("BEGIN;\nGRANT CREATE ON SCHEMA sabora TO sabora_h6_fn_owner;\nCOMMIT;\n");
 process.stdout.write(renderAtomicMigration({name:"00000000000002_s51_create_probe.sql",version:"00000000000002",bytes:b.length,sha256:createHash("sha256").update(b).digest("hex")},b));
 ' > "$probe"
if docker exec -i "$container" psql -X -v ON_ERROR_STOP=1 -U "$operator" -d "$database" < "$probe" > "$log" 2>&1; then
 echo 'sabora_s51_residual_create_not_rejected' >&2; exit 1
fi
grep -F 'sabora_s51_residual_schema_create' "$log" >/dev/null
[[ "$(docker exec "$container" psql -X -U "$operator" -d "$database" -Atqc \
 "SELECT NOT has_schema_privilege('sabora_h6_fn_owner','sabora','CREATE') AND NOT EXISTS (SELECT 1 FROM sabora_migration_meta.applied_migrations WHERE version='00000000000002')")" == t ]] || exit 1
rm -f "$probe" "$log"
echo 'sabora_s51_residual_create_rolled_back'
# Exercise the actual active staff preflight on the SAME PG17 database
# just installed by the non-superuser DBA, not a separate superuser fixture.
docker exec -i "$container" psql -X -q -v ON_ERROR_STOP=1 -U "$operator" -d "$database" <<'SQL'
CREATE ROLE sabora_ci_s51_staff_login LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
GRANT USAGE ON SCHEMA sabora TO sabora_ci_s51_staff_login;
GRANT SELECT(user_id,role,state) ON sabora.staff_members TO sabora_ci_s51_staff_login;
CREATE POLICY ci_s51_staff_reader ON sabora.staff_members FOR SELECT TO sabora_ci_s51_staff_login USING (true);
INSERT INTO sabora.staff_members(user_id,role,state) VALUES ('a51a0000-0000-4000-8000-000000000001','kitchen','active');
SQL
SABORA_CI_S51_CONTAINER="$container" SABORA_CI_S51_DB="$database" node --input-type=module - <<'JS'
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {preflightOrderTransitionStaffIdentity} from './apps/api/src/order-operations-identity-preflight.mjs';
const {SABORA_CI_S51_CONTAINER:c,SABORA_CI_S51_DB:d}=process.env;
const login='sabora_ci_s51_staff_login';
const sql=(user,q)=>execFileSync('docker',['exec',c,'psql','-X','-q','-A','-t','-v','ON_ERROR_STOP=1','-U',user,'-d',d,'-c',q],{encoding:'utf8'}).trim();
const pool={async connect(){return {async query(q){
 return {rows:[JSON.parse(sql(login,'SELECT row_to_json(result) FROM ('+q+') result'))]};
},release(){}}}};
const run=()=>preflightOrderTransitionStaffIdentity({pool,role:login});
assert.deepEqual(await run(),{role:login});
// Extra inbound grant, role inheritance and ability to assume an owner must
// never be legitimized by the CV005 automatic membership exception.
for(const [grant,revoke] of [
 ['GRANT '+login+' TO cv005_ci_restricted_probe WITH SET TRUE, INHERIT FALSE',
  'REVOKE '+login+' FROM cv005_ci_restricted_probe'],
 ['GRANT sabora_order_operations_fn_owner TO cv005_ci_restricted_probe WITH SET TRUE, INHERIT FALSE',
  'REVOKE sabora_order_operations_fn_owner FROM cv005_ci_restricted_probe'],
 ['GRANT sabora_catalog_reader TO '+login+' WITH SET TRUE, INHERIT FALSE',
  'REVOKE sabora_catalog_reader FROM '+login]
]){
 sql('postgres',grant);
 try{await assert.rejects(run(),/order_operations_sql_identity_rejected/);}
 finally{sql('postgres',revoke);}
 assert.deepEqual(await run(),{role:login});
}
assert.equal(sql(login,"SELECT count(*) FROM sabora.staff_members WHERE user_id='a51a0000-0000-4000-8000-000000000001' AND role='kitchen' AND state='active'"),'1');
console.log('sabora_s51_real_nonsuperuser_staff_runtime_preflight_verified');
JS
echo 'sabora_s51_nonsuperuser_atomic_ledger_verified'
# S55 applies the candidate delta only to this disposable copy after the
# exact genesis ledger and the restricted runtime fixtures were verified.
# Execute the same pinned offline SQL in one session; every original COMMIT
# records its own delta row. The original 103-row ledger remains untouched.
delta_sql="$RUNNER_TEMP/sabora-h1-delta-$GITHUB_RUN_ID-$.sql"
delta_log="$RUNNER_TEMP/sabora-h1-delta-$GITHUB_RUN_ID-$.log"
delta_result="$RUNNER_TEMP/sabora-h1-delta-result-$GITHUB_RUN_ID-$.json"
# The historical stage fixture names all 23 LOGINs independently of pg_roles.
node --input-type=module -e '
 import {fixtureCv005Admission} from "./scripts/ci/sabora-s55-h1-r8-fixture.mjs";
 const admission=fixtureCv005Admission();
 for(const name of admission.logins.filter(n=>n!=="sabora_ci_s51_staff_login"))
  console.log("CREATE ROLE "+name+" LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;");
 for(const {role,login} of admission.capabilities)
  console.log("GRANT "+role+" TO "+login+" WITH ADMIN FALSE, SET TRUE, INHERIT FALSE GRANTED BY CURRENT_USER;");
' > "$delta_sql"
docker exec -i "$container" psql -X -Atq -v ON_ERROR_STOP=1 -U "$operator" -d "$database" < "$delta_sql"
node --input-type=module -e '
 import {buildH1DeltaSql} from "./scripts/ops/sabora-s55-h1-delta.mjs";
 import {fixtureCv005Admission} from "./scripts/ci/sabora-s55-h1-r8-fixture.mjs";
 process.stdout.write(buildH1DeltaSql(process.cwd(),{admission:fixtureCv005Admission()}));
' > "$delta_sql"
fixture_roles(){
 docker exec "$container" psql -X -Atq -v ON_ERROR_STOP=1 -U postgres -d "$database" -c "$1" >/dev/null
}
initial_cv005_negative(){
 local setup="$1" cleanup_sql="$2" marker="$3"
 fixture_roles "$setup"
 if docker exec -i "$container" psql -X -Atq -v ON_ERROR_STOP=1 -U "$operator" -d "$database" \
  < "$delta_sql" > "$delta_log" 2>&1; then
  echo 'sabora_h1_delta_cv005_initial_negative_not_denied' >&2; exit 1
 fi
 grep -Fq "$marker" "$delta_log"
 fixture_roles "$cleanup_sql"
 [[ "$(docker exec "$container" psql -X -Atq -v ON_ERROR_STOP=1 -U "$operator" -d "$database" -c \
  "SELECT to_regclass('sabora_migration_meta.applied_h1_delta') IS NULL
   AND (SELECT count(*) FROM sabora_migration_meta.applied_migrations)=103")" == t ]]
}
initial_cv005_negative 'ALTER ROLE sabora_ci_s51_slot_1 NOLOGIN' 'ALTER ROLE sabora_ci_s51_slot_1 LOGIN' \
 sabora_h1_delta_login_inventory_mismatch
initial_cv005_negative 'CREATE ROLE sabora_ci_unlisted LOGIN NOINHERIT' 'DROP ROLE sabora_ci_unlisted' \
 sabora_h1_delta_login_inventory_mismatch
initial_cv005_negative 'ALTER ROLE sabora_ci_s51_slot_1 RENAME TO sabora_ci_unlisted' \
 'ALTER ROLE sabora_ci_unlisted RENAME TO sabora_ci_s51_slot_1' sabora_h1_delta_login_inventory_mismatch
initial_cv005_negative 'ALTER ROLE sabora_h6_fn_owner LOGIN' 'ALTER ROLE sabora_h6_fn_owner NOLOGIN' \
 sabora_h1_delta_unsafe_role_attributes
initial_cv005_negative \
 "CREATE ROLE cv005_ci_alt_grantor SUPERUSER;
  GRANT sabora_h6_fn_owner TO cv005_ci_alt_grantor WITH ADMIN TRUE, SET FALSE, INHERIT FALSE;
  SET ROLE cv005_ci_alt_grantor;
  GRANT sabora_h6_fn_owner TO $operator WITH ADMIN TRUE, SET FALSE, INHERIT FALSE GRANTED BY cv005_ci_alt_grantor" \
 "SET ROLE cv005_ci_alt_grantor; REVOKE sabora_h6_fn_owner FROM $operator GRANTED BY cv005_ci_alt_grantor;
  RESET ROLE; REVOKE sabora_h6_fn_owner FROM cv005_ci_alt_grantor;
  DROP ROLE cv005_ci_alt_grantor" sabora_h1_delta_unsafe_membership
initial_cv005_negative \
 "SET ROLE $operator; REVOKE sabora_customer_registration_runtime FROM sabora_ci_s51_slot_1 GRANTED BY CURRENT_USER" \
 "SET ROLE $operator; GRANT sabora_customer_registration_runtime TO sabora_ci_s51_slot_1 WITH ADMIN FALSE, SET TRUE, INHERIT FALSE GRANTED BY CURRENT_USER" \
 sabora_h1_delta_capability_membership_missing
initial_cv005_negative \
 "SET ROLE $operator; GRANT sabora_catalog_reader TO sabora_ci_s51_slot_1 WITH ADMIN FALSE, SET TRUE, INHERIT FALSE GRANTED BY CURRENT_USER" \
 "SET ROLE $operator; REVOKE sabora_catalog_reader FROM sabora_ci_s51_slot_1 GRANTED BY CURRENT_USER" sabora_h1_delta_unsafe_membership
initial_cv005_negative \
 "SET ROLE $operator; GRANT sabora_catalog_reader TO sabora_ci_s51_staff_login WITH ADMIN FALSE, SET TRUE, INHERIT FALSE GRANTED BY CURRENT_USER" \
 "SET ROLE $operator; REVOKE sabora_catalog_reader FROM sabora_ci_s51_staff_login GRANTED BY CURRENT_USER" sabora_h1_delta_unsafe_membership
for flags in 'ADMIN TRUE, SET TRUE, INHERIT FALSE' 'ADMIN FALSE, SET FALSE, INHERIT FALSE' 'ADMIN FALSE, SET TRUE, INHERIT TRUE'; do
 initial_cv005_negative \
  "SET ROLE $operator; GRANT sabora_customer_registration_runtime TO sabora_ci_s51_slot_1 WITH $flags GRANTED BY CURRENT_USER" \
  "SET ROLE $operator; GRANT sabora_customer_registration_runtime TO sabora_ci_s51_slot_1 WITH ADMIN FALSE, SET TRUE, INHERIT FALSE GRANTED BY CURRENT_USER" \
  sabora_h1_delta_unsafe_membership
done
echo 'sabora_h1_delta_cv005_exact_inventory_and_grantor_verified'
echo 'sabora_h1_delta_historical_capability_negatives_verified'
# Security regression in the same disposable DBA fixture: introduce a residual
# privilege or change an existing synthetic LOGIN inside the first transaction.
# The shared guard must stop BEFORE COMMIT, including the corresponding ledger.
# No source migration file is modified by these negative cases.
for scenario in residual_create login_change login_replaced membership_removed; do
 node --input-type=module -e '
  import {buildH1DeltaSql,H1_DELTA_CV005_SQL} from "./scripts/ops/sabora-s55-h1-delta.mjs";
  import {fixtureCv005Admission} from "./scripts/ci/sabora-s55-h1-r8-fixture.mjs";
  const fixtures={
   residual_create:"GRANT CREATE ON SCHEMA sabora TO sabora_h6_fn_owner;",
   login_change:"ALTER ROLE sabora_ci_s51_staff_login NOLOGIN;",
   login_replaced:"DROP ROLE sabora_ci_s51_slot_1; CREATE ROLE sabora_ci_s51_slot_1 LOGIN NOINHERIT;",
   membership_removed:"REVOKE sabora_customer_registration_runtime FROM sabora_ci_s51_slot_1 GRANTED BY CURRENT_USER;"
  };
  const mutation=fixtures[process.argv[1]];
  const sql=buildH1DeltaSql(process.cwd(),{admission:fixtureCv005Admission()});
  const commit=sql.indexOf("\nCOMMIT;");
  const guard=sql.lastIndexOf(H1_DELTA_CV005_SQL,commit);
  if(!mutation||commit===-1||guard<=sql.indexOf(H1_DELTA_CV005_SQL))throw Error("delta_fixture_boundary_missing");
  process.stdout.write(sql.slice(0,guard)+mutation+"\n"+sql.slice(guard));
 ' "$scenario" > "$delta_sql"
 if docker exec -i "$container" psql -X -Atq -v ON_ERROR_STOP=1 -U "$operator" -d "$database" \
  < "$delta_sql" > "$delta_log" 2>&1; then
  echo 'sabora_h1_delta_cv005_negative_not_denied' >&2; exit 1
 fi
 case "$scenario" in
  residual_create) grep -Fq 'sabora_h1_delta_residual_schema_create' "$delta_log";;
  login_change|login_replaced) grep -Fq 'sabora_h1_delta_login_set_changed' "$delta_log";;
  membership_removed) grep -Fq 'sabora_h1_delta_capability_membership_missing' "$delta_log";;
 esac
 [[ "$(docker exec "$container" psql -X -Atq -v ON_ERROR_STOP=1 -U "$operator" -d "$database" -c \
  "SELECT to_regclass('sabora_migration_meta.applied_h1_delta') IS NULL
   AND (SELECT count(*) FROM sabora_migration_meta.applied_migrations)=103
   AND NOT has_schema_privilege('sabora_h6_fn_owner','sabora','CREATE')
   AND (SELECT rolcanlogin FROM pg_roles WHERE rolname='sabora_ci_s51_staff_login')
   AND pg_has_role('sabora_ci_s51_slot_1','sabora_customer_registration_runtime','SET')")" == t ]]
done
echo 'sabora_h1_delta_cv005_precommit_rollback_verified'
node --input-type=module -e '
 import {buildH1DeltaSql} from "./scripts/ops/sabora-s55-h1-delta.mjs";
 import {fixtureCv005Admission} from "./scripts/ci/sabora-s55-h1-r8-fixture.mjs";
 process.stdout.write(buildH1DeltaSql(process.cwd(),{admission:fixtureCv005Admission()}));
' > "$delta_sql"
# Observe a real partial delta in a second database of this same no-network
# fixture. Stop the stream after COMMIT 1 and verify that replay cannot run.
partial_db="${database}_partial"
fixture_roles "CREATE DATABASE $partial_db TEMPLATE $database"
s58_observation="$(mktemp -d "$RUNNER_TEMP/sabora-h1-observed-XXXXXX")"
# Exercise the exact delta's cooperative exclusion before any ledger DDL.
docker exec "$container" psql -X -Atq -v ON_ERROR_STOP=1 -U "$operator" -d "$partial_db" \
 -c 'SELECT pg_advisory_lock(513046,1); SELECT pg_sleep(6);' > /dev/null &
s58_lock_holder=$!
s58_lock_ready=false
for _ in $(seq 1 20); do
 if [[ "$(docker exec "$container" psql -X -Atq -v ON_ERROR_STOP=1 -U "$operator" -d "$partial_db" -c \
  "SELECT EXISTS (SELECT 1 FROM pg_locks WHERE locktype='advisory' AND classid=513046 AND objid=1 AND objsubid=2
   AND database=(SELECT oid FROM pg_database WHERE datname=current_database()) AND granted)")" == t ]]; then
  s58_lock_ready=true; break
 fi
 sleep 0.1
done
[[ "$s58_lock_ready" == true ]]
if docker exec -i "$container" psql -X -Atq -v ON_ERROR_STOP=1 -U "$operator" -d "$partial_db" \
 < "$delta_sql" > "$delta_log" 2>&1; then
 echo 'sabora_h1_delta_concurrency_not_denied' >&2; exit 1
fi
grep -Fq 'sabora_h1_delta_concurrent' "$delta_log"
wait "$s58_lock_holder"
[[ "$(docker exec "$container" psql -X -Atq -v ON_ERROR_STOP=1 -U "$operator" -d "$partial_db" -c \
 "SELECT to_regclass('sabora_migration_meta.applied_h1_delta') IS NULL")" == t ]]
echo 'sabora_h1_delta_cooperative_concurrency_denied_before_ledger'
node --input-type=module -e '
 import {readFileSync} from "node:fs";
 const sql=readFileSync(process.argv[1],"utf8");
 const end=sql.indexOf("\nCOMMIT;");
 if(end<0)throw Error("fixture_commit_absent");
 process.stdout.write(sql.slice(0,end+8)+"\n");
' "$delta_sql" > "$s58_observation/first.sql"
docker exec -i "$container" psql -X -Atq -v ON_ERROR_STOP=1 -U "$operator" -d "$partial_db" < "$s58_observation/first.sql"
if docker exec -i "$container" psql -X -Atq -v ON_ERROR_STOP=1 -U "$operator" -d "$partial_db" \
 < "$delta_sql" > "$delta_log" 2>&1; then
 echo 'sabora_h1_partial_replay_not_denied' >&2; exit 1
fi
grep -Fq 'sabora_h1_delta_already_started' "$delta_log"
observe_genesis(){
 docker exec "$container" psql -X -Atq -v ON_ERROR_STOP=1 -U "$operator" -d "$1" -c \
  "SELECT jsonb_agg(jsonb_build_object('version',version,'name',name,'sha256',sha256,'application_count',application_count)
   ORDER BY version) FROM sabora_migration_meta.applied_migrations"
}
observe_genesis "$partial_db" > "$s58_observation/genesis.json"
docker exec "$container" psql -X -Atq -v ON_ERROR_STOP=1 -U "$operator" -d "$partial_db" -c \
 "SELECT jsonb_agg(jsonb_build_object('ordinal',ordinal,'name',name,'sha256',sha256,'application_count',application_count)
  ORDER BY ordinal) FROM sabora_migration_meta.applied_h1_delta" > "$s58_observation/delta.json"
node scripts/ops/sabora-s55-h1-delta.mjs reconcile "$s58_observation/genesis.json" "$s58_observation/delta.json" "$s58_observation" |
 grep -Fxq '{"state":"partial-stop","genesisCount":103,"deltaCount":1,"attemptRecorded":false,"executionAuthorized":false}'
echo 'sabora_h1_partial_ledger_offline_reconciliation_verified'
docker exec -i "$container" psql -X -Atq -v ON_ERROR_STOP=1 -U "$operator" -d "$database" \
 < "$delta_sql" > "$delta_log"
observe_genesis "$database" > "$s58_observation/genesis.json"
sed -n 's/^sabora_h1_delta_ledger://p' "$delta_log" > "$s58_observation/delta.json"
observation_intent="$s58_observation/sql-h1-delta-intent-$(printf '%040d' 1).json"
printf '{}\n' > "$observation_intent"
node scripts/ops/sabora-s55-h1-delta.mjs reconcile "$s58_observation/genesis.json" "$s58_observation/delta.json" "$s58_observation" |
 grep -Fxq '{"state":"complete-verify-existing-receipt","genesisCount":103,"deltaCount":15,"attemptRecorded":true,"executionAuthorized":false}'
[[ "$(find "$s58_observation" -type f | wc -l)" -eq 4 ]]
echo 'sabora_h1_complete_ledger_does_not_reconstruct_receipt'
rm -f "$s58_observation/first.sql" "$s58_observation/genesis.json" "$s58_observation/delta.json" "$observation_intent"
rmdir "$s58_observation"
node --input-type=module -e '
 import {readFileSync,writeFileSync} from "node:fs";
 import {makeH1DeltaResult} from "./scripts/ops/sabora-s55-h1-delta.mjs";
 import {fixtureDatabase,fixtureGenesis,fixtureSha} from "./scripts/ci/sabora-s55-h1-r8-fixture.mjs";
 const receipt=makeH1DeltaResult(readFileSync(process.argv[1],"utf8"),{
  sha:fixtureSha,expected:fixtureDatabase,genesis:fixtureGenesis
 });
 writeFileSync(process.argv[2],receipt,{flag:"wx",mode:0o600});
 process.stdout.write("sabora_h1_delta_ledger_sha256:"+JSON.parse(receipt).appliedLedgerSha256+"\n");
' "$delta_log" "$delta_result"
grep -Fxq 'sabora_s55_dispatch_delta_nonsuperuser_verified' "$delta_log"
echo 'sabora_s55_dispatch_delta_nonsuperuser_verified'
grep -Fxq 'sabora_s55_table_change_window_delta_nonsuperuser_verified' "$delta_log"
echo 'sabora_s55_table_change_window_delta_nonsuperuser_verified'
grep -Fxq 'sabora_s55_dispatch_board_snapshot_nonsuperuser_verified' "$delta_log"
echo 'sabora_s55_dispatch_board_snapshot_nonsuperuser_verified'
grep -Fxq 'sabora_s55_identity_delta_nonsuperuser_verified' "$delta_log"
echo 'sabora_s55_identity_delta_nonsuperuser_verified'
grep -Fxq 'sabora_s55_floor_push_nonsuperuser_verified' "$delta_log"
echo 'sabora_s55_floor_push_nonsuperuser_verified'
grep -Fxq 'sabora_s55_initial_root_nonsuperuser_verified' "$delta_log"
echo 'sabora_s55_initial_root_nonsuperuser_verified'
if docker exec -i "$container" psql -X -Atq -v ON_ERROR_STOP=1 -U "$operator" -d "$database" \
 < "$delta_sql" > "$delta_log" 2>&1; then
 echo 'sabora_h1_delta_replay_not_denied' >&2; exit 1
fi
grep -F 'sabora_h1_delta_already_started' "$delta_log" >/dev/null
rm -f "$delta_sql" "$delta_log"
[[ "$(docker exec "$container" psql -X -Atq -U "$operator" -d "$database" -c \
 'SELECT (SELECT count(*) FROM sabora_migration_meta.applied_migrations)=103 AND (SELECT count(*) FROM sabora_migration_meta.applied_h1_delta)=15')" == t ]]
[[ "$(docker exec "$container" psql -X -Atq -U "$operator" -d "$database" -c \
 "SELECT count(*)=22 FROM pg_auth_members m JOIN pg_roles g ON g.oid=m.roleid JOIN pg_roles member ON member.oid=m.member JOIN pg_roles grantor ON grantor.oid=m.grantor WHERE left(member.rolname,7)='sabora_' AND member.rolcanlogin AND NOT g.rolcanlogin AND grantor.rolname=current_user AND NOT m.admin_option AND m.set_option AND NOT m.inherit_option")" == t ]]
echo 'sabora_h1_delta_historical_22_capabilities_preserved'
echo 'sabora_h1_delta_replay_denied_genesis_preserved'
# Same non-superuser DBA, same genesis and delta, not the superuser fixture.
# The renderer only sees disposable in-memory credentials; never print SQL.
SABORA_CI_H1_CONTAINER="$container" SABORA_CI_H1_DB="$database" SABORA_CI_H1_DBA="$operator" \
SABORA_CI_H1_DELTA_RESULT="$delta_result" node --input-type=module - <<'JS'
import assert from 'node:assert/strict';
import {createHmac,randomBytes,randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {preflightStaffRestrictedIdentity} from './apps/api/src/staff-durable-admin-identity-preflight.mjs';
import {preflightStaffDirectoryIdentity} from './apps/api/src/staff-directory-identity-preflight.mjs';
import {H1_RUNTIME_ROLES,prepareH1RuntimeMaterial,h1SqlSecretRefs,buildH1RuntimeProvisionPlan,
 renderH1RuntimeProvisionStdin,H1_R6_FIRST_TEST_ACCEPTANCE} from './scripts/ops/sabora-s55-h1-runtime-provision.mjs';
import {executeH1ProvisionOnce,readH1PrivateStage,writeH1PrivateStage,readH1ReleaseEvidence,verifyH1ReleaseEvidence,verifyH1ProvisionResult}
 from './scripts/ops/sabora-s55-h1-runtime-private.mjs';
import {createInitialRootGrant,buildInitialRootGrantSql,readInitialRootGrantResult} from './scripts/ops/sabora-s55-root-bootstrap.mjs';
import {buildH1ContinuityCatalogGuard} from './scripts/ops/sabora-s55-h1-delta.mjs';
import {H1_EVIDENCE_SOURCE_SHA,readH1Cv005Admission} from './scripts/ops/sabora-s55-h1-cv005-admission.mjs';
import {sha256} from './scripts/ops/sabora-release-protected-store.mjs';
import {PROJECT_ID,writePrivateReceipt} from './scripts/ci/sabora-s46-dba-readonly.mjs';
import {fixtureBaseInventory,fixtureCv005Files,fixtureTransition,fixtureH1Continuity,fixtureSha,fixtureDestinationSha}
 from './scripts/ci/sabora-s55-h1-r8-fixture.mjs';
const {SABORA_CI_H1_CONTAINER:c,SABORA_CI_H1_DB:d,SABORA_CI_H1_DBA:dba}=process.env;
const base={...fixtureBaseInventory,validUntil:new Date(Date.now()+3600000).toISOString()};
const material=prepareH1RuntimeMaterial(base,{
 rootUserId:'12345678-1234-4123-8123-123456789abc',resendFrom:'notifications@sabora-ci.net',
 resendPort:14444,googlePushPort:14445,applePushPort:14446,vapidSubject:'mailto:notifications@sabora-ci.net',
 staffPasskeyPublishableKey:'sb_publishable_'+randomBytes(32).toString('base64url')
},{authAdmin:'sb_secret_'+randomBytes(32).toString('base64url'),rootAuthEmail:'owner@sabora-ci.net',
 resendApiKey:'re_'+randomBytes(32).toString('base64url')});
const {inventory}=material;
assert.equal(inventory.slots.length,32);
assert.deepEqual(inventory.slots.slice(0,23),base.slots);
assert.equal(Object.keys(material.secrets).length,27);
const secrets=Object.fromEntries(h1SqlSecretRefs(inventory).map(ref=>[ref,material.secrets[ref]]));
const run=(role,input,database=d)=>spawnSync('docker',['exec','-i',c,'psql','-X','-Atq','-v','ON_ERROR_STOP=1','-U',role,'-d',database,'--file=-'],
 {input,encoding:'utf8',stdio:['pipe','pipe','pipe'],maxBuffer:24*1024*1024});
const sql=(role,input,database=d)=>{
 const result=run(role,input,database);
 if(result.status!==0)throw Error('fixture_sql_failed');
 return result.stdout.trim();
};
const plan=buildH1RuntimeProvisionPlan(inventory,secrets);
assert.equal(plan.bindings.length,15);
assert.equal(new Set(plan.bindings.slice(0,9).map(x=>x.value.split('$')[1])).size,9,'SCRAM salts must differ');
const canaries=new Set(Object.values(secrets));
const rememberBindings=({bindings})=>{
 for(const {value} of bindings)canaries.add(value);
 for(const {value} of bindings.slice(0,9)){
  for(const component of value.split('$')[2].split(':'))canaries.add(component);
 }
};
rememberBindings(plan);
const verifyNoValue=(output,sink='client or statistics')=>{
 for(const secret of canaries)assert.ok(!output.includes(secret),'sensitive material reached '+sink);
};
verifyNoValue([plan.before,plan.after,...plan.bindings.map(x=>x.sql)].join('\n'));
const input=renderH1RuntimeProvisionStdin(plan);
assert.equal(input.split('\n').filter(line=>line.startsWith('\\bind ')).length,15);
assert.ok(Object.values(secrets).every(secret=>!input.includes(secret)));

const ledger=(database=d)=>sql(dba,`SELECT
 (SELECT pg_catalog.md5(jsonb_agg(to_jsonb(x) ORDER BY version)::text) FROM sabora_migration_meta.applied_migrations x) ||
 (SELECT pg_catalog.md5(jsonb_agg(to_jsonb(x) ORDER BY ordinal)::text) FROM sabora_migration_meta.applied_h1_delta x)`,database);
const initialLedger=ledger();
const loginNames=H1_RUNTIME_ROLES.map(s=>"'"+s.login+"'").join(',');
const vacant=(database=d)=>assert.equal(sql(dba,`SELECT
  (SELECT count(*) FROM pg_catalog.pg_roles WHERE rolname IN (${loginNames}))=0
  AND (SELECT count(*) FROM sabora.staff_lifecycle_signing_keys WHERE key_id LIKE 'h1_%')=0
  AND (SELECT count(*) FROM sabora.root_recovery_keys_candidate WHERE key_id LIKE 'h1_%')=0`,database),'t');
const reject=(result,marker,database=d)=>{
 assert.notEqual(result.status,0);
 verifyNoValue(result.stdout+result.stderr);
 assert.ok(result.stderr.includes(marker),'expected controlled server failure');
 vacant(database);
 assert.equal(ledger(database),initialLedger);
};
// Default role settings are unsafe. Verify the guard before synthetic Bind
// values are sent, then configure the supported profile on this fixture only.
reject(run(dba,input),'sabora_h1_provision_log_policy_denied');
sql('postgres',`CREATE EXTENSION pg_stat_statements WITH SCHEMA public;
 ALTER ROLE ${dba} SET log_statement='all';
 ALTER ROLE ${dba} SET log_error_verbosity='terse';
 ALTER ROLE ${dba} SET log_parameter_max_length=0;
 ALTER ROLE ${dba} SET log_parameter_max_length_on_error=0;
 ALTER ROLE ${dba} SET pg_stat_statements.track='top';`);
sql('postgres',`ALTER ROLE ${dba} SET pg_stat_statements.track='all';`);
reject(run(dba,input),'sabora_h1_provision_log_policy_denied');
sql('postgres',`ALTER ROLE ${dba} SET pg_stat_statements.track='top';`);

// Inject fixture-only failures into the uncommitted transaction. Verify that
// nested DDL failures are sanitized and that a row diagnostic containing an
// actual synthetic HMAC never reaches either the client or server logs.
const missingRole={...plan,before:plan.before+
 'ALTER ROLE sabora_floor_push_login RENAME TO sabora_ci_reserved_missing;\n'};
reject(run(dba,renderH1RuntimeProvisionStdin(missingRole)),'sabora_h1_password_write_failed');
const brokenSigner={...plan,before:plan.before+`
CREATE FUNCTION sabora.sabora_ci_fail_hmac() RETURNS trigger LANGUAGE plpgsql AS $fail$
BEGIN
 RAISE EXCEPTION 'fixture_hmac_error' USING DETAIL=pg_catalog.encode(NEW.hmac_key,'hex');
END; $fail$;
CREATE TRIGGER sabora_ci_fail_hmac BEFORE INSERT ON sabora.root_recovery_keys_candidate
 FOR EACH ROW EXECUTE FUNCTION sabora.sabora_ci_fail_hmac();\n`};
reject(run(dba,renderH1RuntimeProvisionStdin(brokenSigner)),'sabora_h1_signer_write_failed');

// Read the raw files, including quoted DETAIL, CONTEXT and query fields.
// Neither the log collector's contents nor captured client streams reach CI.
const logFiles=extension=>{
 const capture=spawnSync('docker',['exec',c,'sh','-c',
  'find "$PGDATA/log" -type f -name "$1" -exec cat {} +','r6-fixture','*.'+extension],
 {encoding:'utf8',maxBuffer:24*1024*1024});
 assert.equal(capture.status,0,'fixture log collection failed');
 return capture.stdout;
};
async function checkR6CsvProfile(){
 const database='sabora_ci_r6_logging';
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const setDestination=async destination=>{
  sql('postgres',`ALTER SYSTEM SET log_destination='${destination}';`);
  assert.equal(sql('postgres','SELECT pg_catalog.pg_reload_conf();'),'t');
  for(let attempt=0;attempt<30;attempt++){
   if(sql(dba,'SHOW log_destination',database)===destination)return;
   await wait(100);
  }
  assert.fail('fixture collector did not change destination');
 };
 // Clone only the synthetic schema/data; role writes in the CSV probe roll back.
 sql('postgres',`CREATE DATABASE ${database} OWNER ${dba} TEMPLATE ${d};`);
 try{
  sql('postgres',`ALTER ROLE ${dba} IN DATABASE ${database} SET session_preload_libraries='auto_explain';
   ALTER ROLE ${dba} IN DATABASE ${database} SET log_error_verbosity='default';
   ALTER ROLE ${dba} IN DATABASE ${database} SET log_parameter_max_length=-1;
   ALTER ROLE ${dba} IN DATABASE ${database} SET auto_explain.log_min_duration='10s';`);
  await setDestination('csvlog');
  const profile=()=>sql(dba,`SELECT concat_ws('|',current_setting('log_destination'),
    current_setting('log_error_verbosity'),current_setting('log_parameter_max_length'),
    current_setting('auto_explain.log_min_duration'),current_setting('log_parameter_max_length_on_error'),
    current_setting('log_statement'),current_setting('pg_stat_statements.track'),current_setting('logging_collector'));`,database);
  assert.equal(profile(),'csvlog|default|-1|10s|0|all|top|on');
  // psql stops on the logging guard before processing the synthetic Binds.
  reject(run(dba,input,database),'sabora_h1_provision_log_policy_denied',database);
  const observedCsv=logFiles('csv');
  verifyNoValue(observedCsv,'observed CSV');
  assert.ok(!/CREATE ROLE sabora_floor_push_login|sabora_h1_password_written:sabora_floor_push_login/.test(observedCsv),
   'observed profile must stop before role writes and Bind');
  // The actual S68 builder must also reject the unsafe broad all-statements
  // logging profile, even with owner acceptance. Do not patch its SQL guard.
  assert.throws(()=>buildH1RuntimeProvisionPlan(inventory,secrets,undefined,{logCustody:'unapproved'}),/provision_invalid/);
  const candidate=buildH1RuntimeProvisionPlan(inventory,secrets,undefined,{logCustody:H1_R6_FIRST_TEST_ACCEPTANCE});
  rememberBindings(candidate);
  reject(run(dba,renderH1RuntimeProvisionStdin(candidate),database),'sabora_h1_provision_log_policy_denied',database);
  sql('postgres',`ALTER ROLE ${dba} IN DATABASE ${database} SET log_statement='ddl';
   ALTER ROLE ${dba} IN DATABASE ${database} SET auto_explain.log_nested_statements=off;
   ALTER ROLE ${dba} IN DATABASE ${database} SET auto_explain.log_analyze=off;`);
  assert.equal(profile(),'csvlog|default|-1|10s|0|ddl|top|on');
  reject(run(dba,input,database),'sabora_h1_provision_log_policy_denied',database);
  const csvPlan=source=>{
   assert.ok(source.before.startsWith(plan.before));
   return {...candidate,before:candidate.before+source.before.slice(plan.before.length)};
  };
  // Sampled or timed statements must still be rejected before Bind.
  sql('postgres',`ALTER ROLE ${dba} IN DATABASE ${database} SET log_min_duration_statement=0;`);
  reject(run(dba,renderH1RuntimeProvisionStdin(candidate),database),'sabora_h1_provision_log_policy_denied',database);
  sql('postgres',`ALTER ROLE ${dba} IN DATABASE ${database} SET log_min_duration_statement=-1;`);
  reject(run(dba,renderH1RuntimeProvisionStdin(csvPlan(missingRole)),database),'sabora_h1_password_write_failed',database);
  reject(run(dba,renderH1RuntimeProvisionStdin(csvPlan(brokenSigner)),database),'sabora_h1_signer_write_failed',database);
  const delayedSigner={...brokenSigner,before:brokenSigner.before
   .replace("RAISE EXCEPTION 'fixture_hmac_error' USING DETAIL=pg_catalog.encode(NEW.hmac_key,'hex');",
    "RAISE LOG 'sabora_ci_r6_timeout_probe'; PERFORM pg_catalog.pg_sleep(2); RETURN NEW;")+"\nSET LOCAL statement_timeout='500ms';"};
  reject(run(dba,renderH1RuntimeProvisionStdin(csvPlan(delayedSigner)),database),'sabora_h1_signer_write_failed',database);
  const {sql:call,value}=candidate.bindings[0];
  reject(run(dba,candidate.before+'\n'+call+"\n\\bind '"+value+"' 'fixture-extra' \\g\n",database),
   'bind message supplies 2 parameters',database);
  // Complete the audited writes and catalog checks; discard them with rollback
  // so this diagnostic database cannot consume the real fixture's first H1.
  const rolledBack={...candidate,after:candidate.after.replace('COMMIT;','ROLLBACK;')};
  const output=mkdtempSync(join(tmpdir(),'sabora-ci-r6-'));
  try{
   const record={releaseSha:fixtureDestinationSha,evidenceSourceSha:H1_EVIDENCE_SOURCE_SHA,logCustody:H1_R6_FIRST_TEST_ACCEPTANCE};
   const stdin=renderH1RuntimeProvisionStdin(rolledBack);
   assert.throws(()=>executeH1ProvisionOnce({output,record,stdin,execute:script=>{
    const result=run(dba,script,database);
    verifyNoValue(result.stdout+result.stderr);
    assert.ok(result.status===0&&result.stdout.trim()==='sabora_h1_runtime_provision_verified',
     'CSV fixture did not complete writes and catalog checks');
    return {status:null,stdout:''};
   }}),/result_unknown_reconcile_no_retry/);
   assert.throws(()=>executeH1ProvisionOnce({output,record,stdin,execute:()=>assert.fail('automatic replay')}),/previous_attempt/);
  }finally{rmSync(output,{recursive:true,force:true});}
  vacant(database);
  assert.equal(ledger(database),initialLedger);
  verifyNoValue(sql('postgres','SELECT query FROM public.pg_stat_statements',database));
 }finally{
  await setDestination('stderr');
  sql('postgres',`DROP DATABASE ${database};`);
 }
 const csv=logFiles('csv');
 verifyNoValue(csv,'candidate CSV');
 for(const marker of ['sabora_ci_r6_logging','CREATE ROLE sabora_floor_push_login','sabora_h1_password_written:sabora_floor_push_login',
  'sabora_h1_signer_written:h1_','sabora_h1_provision_log_policy_denied','sabora_h1_password_write_failed',
  'sabora_h1_signer_write_failed','sabora_ci_r6_timeout_probe','bind message supplies 2 parameters'])
  assert.ok(csv.includes(marker),'CSV fixture is missing an expected audit or failure marker: '+marker);
 assert.ok(!/,fixture_hmac_error,|,"fixture_hmac_error",/.test(csv),'nested diagnostic escaped sanitization');
 console.log('sabora_s68_hosted_profile_synthetic_bind_context_audit_rollback_verified');
}
await checkR6CsvProfile();

const execute=input=>{
 const result=run(dba,input);
 verifyNoValue(result.stdout+result.stderr);
 assert.ok(result.status===0&&result.stdout.trim()==='sabora_h1_runtime_provision_verified',
  'provisioning must commit and emit exactly one success marker');
 return result;
};
if(process.platform!=='win32'){
 const output=mkdtempSync(join(tmpdir(),'sabora-ci-h1-receipts-'));
 try{
  const stagePath=join(output,'h1-runtime-'+H1_EVIDENCE_SOURCE_SHA);
  writeH1PrivateStage(stagePath,material,{sha:H1_EVIDENCE_SOURCE_SHA});
  const stage=readH1PrivateStage(stagePath,H1_EVIDENCE_SOURCE_SHA);
  const intent={schema:'sabora-root-auth-intent/v1',releaseSha:H1_EVIDENCE_SOURCE_SHA,
   intentId:randomUUID(),emailSha256:sha256(material.secrets[inventory.staffIdentity.secrets.rootAuthEmail])};
  const authBytes=JSON.stringify({...intent,schema:'sabora-root-auth-result/v1',projectId:PROJECT_ID,
   subjectId:inventory.staffIdentity.rootUserId,emailConfirmedAt:new Date().toISOString()});
  const prepared={...JSON.parse(authBytes),resultSha256:sha256(authBytes)};
  writePrivateReceipt(join(output,'root-auth-intent-'+H1_EVIDENCE_SOURCE_SHA+'.json'),JSON.stringify(intent));
  writePrivateReceipt(join(output,'root-auth-result-'+H1_EVIDENCE_SOURCE_SHA+'.json'),authBytes);
  const deltaBytes=readFileSync(process.env.SABORA_CI_H1_DELTA_RESULT);
  const {context,evidence}=fixtureTransition({stage,prepared,deltaBytes});
  const approvals={SABORA_S55_APPROVED_PROVISION_BINDING_SHA256:evidence.approvedDigest,
   SABORA_S55_APPROVED_RUNTIME_STAGE_SHA256:stage.stageSha256,
   SABORA_S55_APPROVED_ROOT_AUTH_RESULT_SHA256:prepared.resultSha256,
   SABORA_S55_APPROVED_DELTA_RESULT_SHA256:sha256(deltaBytes)};
  writePrivateReceipt(join(output,'h1-provision-binding-'+fixtureSha+'.json'),evidence.bindingBytes);
  assert.throws(()=>readH1ReleaseEvidence(output,fixtureSha,approvals),{code:'ENOENT'});
  writePrivateReceipt(join(output,'sql-h1-delta-'+fixtureSha+'.json'),deltaBytes);
  assert.equal(verifyH1ReleaseEvidence(readH1ReleaseEvidence(output,fixtureSha,approvals),context).releaseSha,fixtureSha);
  assert.throws(()=>readH1ReleaseEvidence(output,fixtureDestinationSha,approvals),/previous_attempt/);
  const continuity=fixtureH1Continuity({...context,sourceSha:fixtureSha,targetSha:fixtureDestinationSha,
   provisionBindingSha256:evidence.approvedDigest,rootSubjectId:prepared.subjectId,deltaBytes});
  const continuityPath=join(output,'h1-release-continuity-'+fixtureDestinationSha+'.json');
  const continuityBytes=Buffer.from(JSON.stringify(continuity));
  const continuation={...approvals,SABORA_S55_APPROVED_RELEASE_CONTINUITY_SHA256:sha256(continuityBytes)};
  const readTransition=(env=continuation)=>verifyH1ReleaseEvidence(readH1ReleaseEvidence(output,fixtureDestinationSha,env),context);
  assert.throws(()=>readTransition(),/ENOENT/);
  writePrivateReceipt(continuityPath,continuityBytes);
  assert.throws(()=>readTransition({...continuation,SABORA_S55_APPROVED_RELEASE_CONTINUITY_SHA256:'2'.repeat(64)}),
   /h1_continuity_digest/);
  assert.throws(()=>readTransition({...continuation,SABORA_S55_APPROVED_PROVISION_BINDING_SHA256:'2'.repeat(64)}),
   /provision_binding_not_authorized/);
  const uncertainDelta=join(output,'sql-h1-delta-unknown-'+fixtureSha+'.json');
  writePrivateReceipt(uncertainDelta,'{}');
  assert.throws(()=>readTransition(),/previous_attempt/);
  rmSync(uncertainDelta);
  const transition=readTransition();
  assert.equal(transition.deltaSourceSha,fixtureSha);
  assert.equal(transition.releaseSha,fixtureDestinationSha);
  const cv005=fixtureCv005Files({stageInventory:readFileSync(join(stagePath,'inventory.json'),'utf8'),
   stageReceipt:readFileSync(join(stagePath,'stage.json'),'utf8')});
  writePrivateReceipt(join(output,'runtime-provision-inventory.json'),cv005.inventory);
  writePrivateReceipt(join(output,'h1-cv005-admission-'+fixtureSha+'.json'),cv005.approval);
  const admission=readH1Cv005Admission({output,sha:transition.deltaSourceSha,...context},cv005.approvedDigest);
  const continuityGuard=buildH1ContinuityCatalogGuard(process.cwd(),{admission});
  const rootGuard=buildH1ContinuityCatalogGuard(process.cwd(),{admission,provisioned:true});
  const drift=run(dba,'BEGIN; ALTER TABLE sabora.restaurant_settings NO FORCE ROW LEVEL SECURITY;\n'+continuityGuard+'ROLLBACK;');
  assert.notEqual(drift.status,0);
  assert.match(drift.stderr,/sabora_h1_continuity_catalog/);
  assert.equal(ledger(),initialLedger);
  const historical=admission.capabilities[0];
  const missingMembership=`REVOKE ${historical.role} FROM ${historical.login} GRANTED BY CURRENT_USER;\n`;
  const driftPlan=buildH1RuntimeProvisionPlan(inventory,secrets,undefined,{continuityGuard:missingMembership+continuityGuard});
  rememberBindings(driftPlan);
  reject(run(dba,renderH1RuntimeProvisionStdin(driftPlan)),'sabora_h1_delta_capability_membership_missing');
  const continuityPlan=buildH1RuntimeProvisionPlan(inventory,secrets,undefined,{continuityGuard});
  rememberBindings(continuityPlan);
  const continuityInput=renderH1RuntimeProvisionStdin(continuityPlan);
  const record={...transition,startedAt:new Date().toISOString()};
  const uncertain=mkdtempSync(join(output,'lost-'));
  let actual;
  assert.throws(()=>executeH1ProvisionOnce({output:uncertain,record,stdin:continuityInput,execute:script=>{
   actual=execute(script); // Exactly one PG17 provision. This consumer loses the acknowledgement.
   return {status:null,stdout:''};
  }}),/result_unknown_reconcile_no_retry/);
  const receipt=JSON.parse(readFileSync(join(uncertain,'h1-runtime-result-'+fixtureDestinationSha+'.json'),'utf8'));
  assert.equal(receipt.status,'unknown-stop-reconcile');
  assert.equal(receipt.addedLogins,null);
  assert.throws(()=>verifyH1ProvisionResult(receipt,transition,'b'.repeat(64),'b'.repeat(64)),/root_grant_provision_mismatch/);
  assert.throws(()=>executeH1ProvisionOnce({output:uncertain,record:{...record,releaseSha:'c'.repeat(40),
   evidenceSourceSha:record.releaseSha},stdin:input,execute:()=>assert.fail('automatic replay')}),/previous_attempt/);
  // Alternate observation of the same PostgreSQL result, with acknowledgement.
  executeH1ProvisionOnce({output,record,stdin:continuityInput,execute:()=>actual});
  const provisionBytes=readFileSync(join(output,'h1-runtime-result-'+fixtureDestinationSha+'.json'));
  const rootTransition=readTransition();
  verifyH1ProvisionResult(JSON.parse(provisionBytes),rootTransition,sha256(provisionBytes),sha256(provisionBytes));
  assert.throws(()=>verifyH1ProvisionResult(JSON.parse(provisionBytes),{...rootTransition,deltaSourceSha:fixtureDestinationSha},
   sha256(provisionBytes),sha256(provisionBytes)),/root_grant_provision_mismatch/);
  // Remove only the staff row inserted for the earlier synthetic preflight.
  sql(dba,"DELETE FROM sabora.staff_members WHERE user_id='a51a0000-0000-4000-8000-000000000001';");
  const grant=createInitialRootGrant(rootTransition.rootSubjectId);
  const privateGrant=`GRANT SELECT ON sabora.root_bootstrap_grants TO ${historical.login};\n`;
  const directAccess=run(dba,buildInitialRootGrantSql(grant,{continuityGuard:privateGrant+rootGuard}));
  assert.notEqual(directAccess.status,0);
  assert.match(directAccess.stderr,/sabora_h1_delta_private_table_boundary/);
  assert.equal(sql(dba,'SELECT count(*) FROM sabora.root_bootstrap_grants'),'0');
  assert.equal(sql(dba,"SELECT count(*) FROM pg_catalog.pg_roles WHERE left(rolname,7)='sabora_' AND rolcanlogin"),'32');
  assert.equal(readInitialRootGrantResult(sql(dba,buildInitialRootGrantSql(grant,{continuityGuard:rootGuard}))).phase,'enroll');
  assert.equal(sql(dba,"SELECT expected_user_id::text FROM sabora.root_bootstrap_grants"),rootTransition.rootSubjectId);
  const duplicate=run(dba,buildInitialRootGrantSql(createInitialRootGrant(rootTransition.rootSubjectId),{continuityGuard:rootGuard}));
  assert.notEqual(duplicate.status,0);
  assert.match(duplicate.stderr,/root_initial_issuance_conflict/);
  assert.deepEqual(readFileSync(join(output,'sql-h1-delta-'+fixtureSha+'.json')),deltaBytes);
  assert.deepEqual(readFileSync(join(output,'h1-provision-binding-'+fixtureSha+'.json')),evidence.bindingBytes);
  console.log('sabora_h1_s66_original_delta_binding_continuity_provision_root_verified');
 }finally{rmSync(output,{recursive:true,force:true});}
}else execute(input);
assert.equal(ledger(),initialLedger);
const replay=run(dba,input);
assert.notEqual(replay.status,0); // existing roles cause rollback rather than overwrite
verifyNoValue(replay.stdout+replay.stderr);

for(const spec of H1_RUNTIME_ROLES){
 const {passwordRef}=inventory.slots.find(s=>s.login===spec.login);
 const authenticate=password=>spawnSync('docker',['exec','-i',c,'sh','-c',
  'IFS= read -r PGPASSWORD; export PGPASSWORD; exec psql -X -Atqw -h 127.0.0.1 -U "$1" -d "$2" -c "SELECT current_user=session_user"',
  'ci',spec.login,d],{input:password+'\n',encoding:'utf8'});
 const correct=authenticate(secrets[passwordRef]);
 assert.ok(correct.status===0&&correct.stdout.trim()==='t','SCRAM must accept the original staged password');
 const rejected=authenticate(randomBytes(32).toString('base64url'));
 assert.ok(rejected.status!==0&&rejected.stderr.includes('password authentication failed'),'fixture must enforce SCRAM');
}
const signers={directory:inventory.staffDirectorySigning,...inventory.staffIdentity.signers};
for(const [name,{keyId,secretRef}] of Object.entries(signers)){
 const table=name.startsWith('recovery')?'root_recovery_keys_candidate':'staff_lifecycle_signing_keys';
 const expected=createHmac('sha256',Buffer.from(secrets[secretRef],name==='directory'?'utf8':'base64url'))
  .update('sabora-ci-provision-proof').digest('hex');
 assert.ok(sql(dba,`SELECT pg_catalog.encode(extensions.hmac('sabora-ci-provision-proof'::bytea,hmac_key,'sha256'),'hex')
  FROM sabora.${table} WHERE key_id='${keyId}'`)===expected,'bound signer material must produce the expected HMAC');
}
// Docker can return PostgreSQL's log on either stream.
const serverLog=spawnSync('docker',['logs',c],{encoding:'utf8',maxBuffer:24*1024*1024});
assert.equal(serverLog.status,0);
const audit=serverLog.stdout+serverLog.stderr+logFiles('log');
verifyNoValue(audit,'process and stderr logs');
assert.match(audit,/statement: CREATE ROLE sabora_floor_push_login/);
assert.match(audit,/sabora_h1_password_written:sabora_floor_push_login/);
assert.match(audit,/sabora_h1_signer_written:h1_/);
assert.match(audit,/sabora_h1_signer_write_failed/);
assert.doesNotMatch(audit,/ERROR:\s+fixture_hmac_error/,'raw nested error reached the log');
// The collector is inspected by the fixture administrator. The restricted
// installer has neither telemetry access nor visibility into other sessions.
verifyNoValue(sql('postgres','SELECT query FROM public.pg_stat_statements'));
console.log('sabora_h1_private_transport_scram_bind_audit_and_rollback_verified');
const literal=v=>Array.isArray(v)?'ARRAY['+v.map(literal).join(',')+']':typeof v==='boolean'?String(v):"'"+v.replaceAll("'","''")+"'";
const pool=role=>({connect:async()=>({async query(q,args=[]){
 const bound=q.replace(/\$(\d+)/g,(_,n)=>literal(args[Number(n)-1]));
 return {rows:[JSON.parse(sql(role,'SELECT row_to_json(result) FROM ('+bound+') result;'))]};
},release(){}})});
for(const spec of H1_RUNTIME_ROLES){
 const role=spec.login;
 const run=()=>spec.slot==='staff.directory.pool'?preflightStaffDirectoryIdentity({pool:pool(role),role}):
  preflightStaffRestrictedIdentity({pool:pool(role),role,routines:spec.routines,tables:[],requiredTriggers:[]});
 assert.deepEqual(await run(),{role});
 if(spec.slot==='staff.directory.pool'||spec.slot==='floorPush.pool'){
  for(const [grant,revoke] of [
   ['GRANT '+role+' TO cv005_ci_restricted_probe WITH SET TRUE, INHERIT FALSE','REVOKE '+role+' FROM cv005_ci_restricted_probe'],
   ['GRANT sabora_catalog_reader TO '+role+' WITH SET TRUE, INHERIT FALSE','REVOKE sabora_catalog_reader FROM '+role]
  ]){
   sql('postgres',grant+';');
   try{await assert.rejects(run());}finally{sql('postgres',revoke+';');}
   assert.deepEqual(await run(),{role});
  }
 }
}
assert.equal(sql(dba,"SELECT count(*) FROM sabora.staff_lifecycle_signing_keys WHERE key_id LIKE 'h1_%';"),'4');
assert.equal(sql(dba,"SELECT count(*) FROM sabora.root_recovery_keys_candidate WHERE key_id LIKE 'h1_%';"),'2');
console.log('sabora_h1_nine_runtime_logins_and_six_signers_nonsuperuser_verified');
JS
rm -f "$delta_result"
echo "sabora_nonsuperuser_pg17_migration_chain_ok:$count"
