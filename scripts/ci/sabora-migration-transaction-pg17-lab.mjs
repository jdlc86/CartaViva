// S60 disposable lab, invoked only inside the existing PG17 harness. All
// destinations and SQL are fixtures. The reusable module never opens a DB.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {migrationBaselineSha256,migrationInventorySha256,migrationSessionLockGuard,
 planMigrationBatch} from './sabora-migration-transaction.mjs';
import {CV005_CHECK_SQL,renderAtomicMigration} from './sabora-s46-atomic-migration.mjs';

const container=process.argv[2];
const database='sabora_s60_ci_migration';
const operator='cv005_ci_restricted_probe';
assert.ok(process.env.GITHUB_ACTIONS==='true'&&process.argv.length===3&&
 /^sabora-pg-role-ci-[a-zA-Z0-9-]+$/.test(container??''),'S60 disposable PG17 harness required');
const inspect=spawnSync('docker',['inspect','--format','{{.Config.Image}}|{{.HostConfig.NetworkMode}}|{{index .Config.Labels "io.sabora.ci.pg17-migration"}}',container],
 {encoding:'utf8',timeout:5000});
assert.ok(inspect.status===0&&inspect.stdout.trim()==='postgres:17-alpine|none|disposable','S60 disposable PG17 fixture required');

const psqlArgs=(user,db)=>['exec','-i',container,'psql','-X','-Atq','-v','ON_ERROR_STOP=1',
 '-h','/var/run/postgresql','-U',user,'-d',db];
function psql(sql,{user=operator,db=database}={}){
 return spawnSync('docker',psqlArgs(user,db),{input:sql,encoding:'utf8',timeout:15000});
}
function checked(sql,options){
 const result=psql(sql,options);
 assert.equal(result.status,0,result.stderr);
 return result.stdout.trim();
}
function denied(sql,reason,options){
 const result=psql(sql,options);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,reason);
}

checked('CREATE DATABASE '+database+' OWNER '+operator+';', {user:'postgres',db:'postgres'});
assert.equal(checked("SELECT rolcanlogin AND NOT rolsuper AND NOT rolcreaterole AND NOT rolbypassrls FROM pg_roles WHERE rolname=current_user;"),'t');
const bodies=[
 `CREATE SCHEMA s60_fixture;
CREATE TABLE s60_fixture.record(id integer PRIMARY KEY);
ALTER TABLE s60_fixture.record ENABLE ROW LEVEL SECURITY;
ALTER TABLE s60_fixture.record FORCE ROW LEVEL SECURITY;
CREATE POLICY fixture_owner ON s60_fixture.record TO cv005_ci_restricted_probe USING (true) WITH CHECK (true);
CREATE TABLE s60_fixture.link(record integer REFERENCES s60_fixture.record DEFERRABLE INITIALLY DEFERRED);
INSERT INTO s60_fixture.record VALUES (1);`,
 'ALTER TABLE s60_fixture.record ADD COLUMN note text;',
 'INSERT INTO s60_fixture.link VALUES (1);',
 'CREATE TABLE s60_fixture.must_rollback(id integer); INSERT INTO s60_fixture.link VALUES (999);'
];
const bytes=bodies.map(body=>Buffer.from('BEGIN;\n'+body+'\nCOMMIT;\n'));
const entries=bytes.map((sql,index)=>{
 const version=String(20261201000001+index);
 return {version,name:version+'_s60_fixture.sql',sha256:createHash('sha256').update(sql).digest('hex'),bytes:sql.length};
});
const sourceSha='a'.repeat(40);
const target=entries.map(({version,name,sha256})=>({version,name,sha256,application_count:1}));
const ledgerSelect=`SELECT COALESCE(jsonb_agg(jsonb_build_object('version',version,'name',name,
 'sha256',sha256,'application_count',application_count) ORDER BY version),'[]'::jsonb)
 FROM sabora_migration_meta.applied_migrations`;
function observed(){
 return checked("SELECT to_regclass('sabora_migration_meta.applied_migrations') IS NULL;")==='t'?
  null:JSON.parse(checked(ledgerSelect+';'));
}
function approval(baselineCount,inventory){
 return {sourceSha,manifestSha256:migrationInventorySha256(inventory),
  baselineCount,baselineSha256:migrationBaselineSha256(inventory,baselineCount)};
}
function plan(baselineCount,inventory,observedLedger=observed(),hasUnresolvedAttempt=false){
 return planMigrationBatch({sourceSha,inventory,observedLedger,hasUnresolvedAttempt,
  approval:approval(baselineCount,inventory)});
}
function fixtureBatch(baselineCount,inventory){
 const candidate=plan(baselineCount,inventory);
 assert.equal(candidate.state,'plan-ready');
 assert.equal(candidate.executionAuthorized,false);
 const guard=baselineCount===0?
  "IF to_regnamespace('sabora_migration_meta') IS NOT NULL OR to_regnamespace('s60_fixture') IS NOT NULL THEN RAISE EXCEPTION 'sabora_s60_baseline_diverged'; END IF;":
  "IF ("+ledgerSelect+") IS DISTINCT FROM '"+JSON.stringify(target.slice(0,baselineCount))+
   "'::jsonb THEN RAISE EXCEPTION 'sabora_s60_baseline_diverged'; END IF;";
 const lock='DO $s60$ BEGIN '+migrationSessionLockGuard('sabora_s60_concurrent')+' '+guard+' END; $s60$;\n';
 return lock+candidate.pendingVersions.map((version,offset)=>{
  const index=baselineCount+offset;
  assert.equal(version,entries[index].version);
  return renderAtomicMigration(entries[index],bytes[index],{first:index===0})+CV005_CHECK_SQL;
 }).join('\n');
}

assert.throws(()=>planMigrationBatch({sourceSha:'b'.repeat(40),inventory:entries,observedLedger:null,
 hasUnresolvedAttempt:false,approval:approval(0,entries)}),/plan_subject_mismatch/);
assert.throws(()=>planMigrationBatch({sourceSha,inventory:entries,observedLedger:null,
 hasUnresolvedAttempt:false,approval:{...approval(0,entries),manifestSha256:'c'.repeat(64)}}),/plan_subject_mismatch/);
assert.throws(()=>planMigrationBatch({sourceSha,inventory:entries,observedLedger:null,
 hasUnresolvedAttempt:false,approval:{...approval(0,entries),baselineSha256:'c'.repeat(64)}}),/plan_subject_mismatch/);
assert.equal(plan(0,entries,[]).state,'divergent-stop');
assert.equal(plan(0,entries,null,true).state,'uncertain-stop');
assert.throws(()=>renderAtomicMigration(entries[0],Buffer.concat([bytes[0],Buffer.from('\n')])),/atomic_migration_invalid/);

const first=fixtureBatch(0,entries.slice(0,1));
const busy=spawn('docker',psqlArgs(operator,database),{stdio:['pipe','ignore','pipe']});
const ended=once(busy,'close');
busy.stdin.on('error',()=>{});
busy.stderr.resume();
busy.stdin.end('DO $hold$ BEGIN '+migrationSessionLockGuard('sabora_s60_concurrent')+
 ' PERFORM pg_sleep(6); END; $hold$;\n');
try{
 let lockObserved=false;
 for(let attempt=0;attempt<30&&!lockObserved;attempt++){
  lockObserved=checked(`SELECT EXISTS (SELECT 1 FROM pg_locks WHERE locktype='advisory'
   AND classid=513046 AND objid=1 AND objsubid=2
   AND database=(SELECT oid FROM pg_database WHERE datname=current_database()) AND granted);`)==='t';
  if(!lockObserved)await delay(100);
 }
 assert.equal(lockObserved,true);
 denied(first,/sabora_s60_concurrent/);
 assert.equal(observed(),null);
}finally{
 const [status]=await ended;
 assert.equal(status,0);
}
checked(first);
assert.deepEqual(observed(),target.slice(0,1));
assert.equal(plan(1,entries.slice(0,1)).state,'no-changes');
denied(first,/sabora_s60_baseline_diverged/);
denied('SELECT version FROM sabora_migration_meta.applied_migrations;',/permission denied/,
 {user:'cv005_ci_migration_operator'});
assert.equal(checked("SELECT NOT has_schema_privilege('anon','sabora_migration_meta','USAGE');"),'t');
denied('TRUNCATE sabora_migration_meta.applied_migrations;',/sabora_migration_ledger_append_only/);
assert.equal(checked("SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='s60_fixture.record'::regclass;"),'t');
console.log('sabora_s60_pg17_initial_concurrency_and_ledger_verified');

const followup=fixtureBatch(1,entries.slice(0,2));
checked(followup); // Discard confirmation. Ask the same plan to reconcile.
assert.equal(plan(1,entries.slice(0,2),observed(),true).state,'complete-receipt-required');
assert.equal(plan(2,entries.slice(0,2),observed(),true).state,'uncertain-stop');
assert.deepEqual(plan(1,entries.slice(0,2)).pendingVersions,[]);
denied(followup,/sabora_s60_baseline_diverged/);
assert.equal(plan(2,entries,[target[0],{...target[1],sha256:'f'.repeat(64)}]).state,'divergent-stop');
assert.equal(plan(2,entries,[target[1],target[0]]).state,'divergent-stop');
assert.equal(plan(2,entries,[target[0]]).state,'divergent-stop');
console.log('sabora_s60_pg17_history_divergence_and_missing_confirmation_verified');

// Independently established baseline for this different fixture request.
const fail=fixtureBatch(2,entries);
denied(fail,/violates foreign key constraint/);
assert.equal(checked("SELECT to_regclass('s60_fixture.must_rollback') IS NULL;"),'t');
assert.equal(checked('SELECT count(*) FROM s60_fixture.link;'),'1');
assert.deepEqual(observed(),target.slice(0,3));
assert.equal(plan(2,entries,observed(),true).state,'partial-stop');
assert.deepEqual(plan(2,entries).pendingVersions,[]);
denied(fail,/sabora_s60_baseline_diverged/);
console.log('sabora_s60_pg17_precommit_rollback_and_partial_stop_verified');
