import test from 'node:test';
import assert from 'node:assert/strict';
import {H1_DELTA_MANIFEST_SHA256,H1_DELTA_LEDGER,H1_DELTA_LEDGER_SHA256,assertH1DeltaSelection,
 verifyH1DeltaResult} from '../scripts/ops/sabora-release-sql-delta.mjs';
import {buildH1DeltaSql,verifyAppliedH1DeltaLedger,makeH1DeltaResult,assertH1DeltaApproval,
 hostedH1SessionGuard,reconcileH1DeltaLedger} from '../scripts/ops/sabora-s55-h1-delta.mjs';
import {buildMigrationManifest} from '../scripts/ci/migration-manifest.mjs';
import {sha256} from '../scripts/ops/sabora-release-protected-store.mjs';
import {verifyH1Cv005Admission} from '../scripts/ops/sabora-s55-h1-cv005-admission.mjs';
import {fixtureCv005Admission,fixtureCv005Files} from '../scripts/ci/sabora-s55-h1-r8-fixture.mjs';
const release='a'.repeat(40),expected={databaseIdentitySha256:'b'.repeat(64),databaseTlsIdentitySha256:'c'.repeat(64)};
const genesis={sqlResultSha256:'d'.repeat(64),appliedLedgerSha256:'e'.repeat(64),completedAt:'2026-11-24T00:00:00.000Z'};
const result={schema:'sabora-h1-delta-result/v1',repository:'jdlc86/CartaViva',projectId:'byhvmumqivmunkmomhup',
 releaseSha:release,database:'postgres',postgresMajor:17,sourceSystemIdSha256:expected.databaseIdentitySha256,
 databaseTlsIdentitySha256:expected.databaseTlsIdentitySha256,genesisResultSha256:genesis.sqlResultSha256,
 genesisLedgerSha256:genesis.appliedLedgerSha256,manifestSha256:H1_DELTA_MANIFEST_SHA256,
 appliedLedgerSha256:H1_DELTA_LEDGER_SHA256,ledger:H1_DELTA_LEDGER,completedAt:'2026-11-28T00:00:00.000Z',
 status:'catalog-ledger-verified'};
const verify=(value)=>{const bytes=Buffer.from(JSON.stringify(value));return verifyH1DeltaResult(bytes,{
 sha:release,expected,genesis,now:Date.parse('2026-11-29T00:00:00Z'),binding:{manifestSha256:H1_DELTA_MANIFEST_SHA256,resultSha256:sha256(bytes)}});};
test('offline delta reconciliation handles absent, uncertain, partial and exact ledgers without authorizing execution',()=>{
 const root=process.cwd();
 const observedGenesis=buildMigrationManifest(root).map(({version,name,sha256})=>({version,name,sha256,application_count:1}));
 for(const [observedDelta,attemptRecorded,state] of [
  [null,false,'no-delta-observed'],[null,true,'uncertain-stop'],[[],true,'partial-stop'],
  [H1_DELTA_LEDGER.slice(0,1),true,'partial-stop'],[H1_DELTA_LEDGER,true,'complete-verify-existing-receipt'],
  [H1_DELTA_LEDGER.slice(1),true,'inconsistent']
 ]){
  const observation=reconcileH1DeltaLedger(root,{observedGenesis,observedDelta,attemptRecorded});
  assert.equal(observation.state,state);
  assert.equal(observation.executionAuthorized,false);
 }
 assert.equal(reconcileH1DeltaLedger(root,{observedGenesis:observedGenesis.slice(1),observedDelta:null}).state,'inconsistent');
});
test('H1 delta pins the reviewed SQL, ordered ledger and original genesis',()=>{
 assert.throws(()=>buildH1DeltaSql(process.cwd()),/cv005_admission_evidence_required/);
 const sql=buildH1DeltaSql(process.cwd(),{admission:fixtureCv005Admission()});
 assert.equal([...sql.matchAll(/^COMMIT;$/gm)].length,15);
 assert.equal([...sql.matchAll(/DO \$s55_cv005\$/g)].length,31);
 assert.equal(verifyAppliedH1DeltaLedger('sabora_h1_delta_ledger:'+JSON.stringify(H1_DELTA_LEDGER)+'\nsabora_h1_delta_catalog_ledger_verified\n').appliedLedgerSha256,H1_DELTA_LEDGER_SHA256);
 assert.throws(()=>verifyAppliedH1DeltaLedger('sabora_h1_delta_ledger:[]\nsabora_h1_delta_catalog_ledger_verified\n'),/ledger_mismatch/);
});
test('CV005 admission pins the historical inventory, stage and bootstrap identity to the final release',()=>{
 const files=fixtureCv005Files();
 const admission=verifyH1Cv005Admission(files);
 assert.equal(admission.logins.length,23);
 assert.equal(admission.capabilities.length,22);
 assert.ok(!admission.capabilities.some(s=>s.login==='sabora_ci_s51_staff_login'||s.role.endsWith('_owner')));
 assert.deepEqual(admission.capabilities.find(s=>s.login==='sabora_ci_s51_slot_1'),
  {login:'sabora_ci_s51_slot_1',role:'sabora_customer_registration_runtime'});
 assert.throws(()=>buildH1DeltaSql(process.cwd(),{admission:{...admission,capabilities:admission.capabilities.slice(1)}}),/cv005_admission_evidence_required/);
 for(const patch of [
  {approvedDigest:undefined},{inventory:'{}'},{stageReceipt:'{}'},{stageInventory:'{}'},
  {sha:'b'.repeat(40)},{expected:{...files.expected,databaseIdentitySha256:'1'.repeat(64)}}
 ])assert.throws(()=>verifyH1Cv005Admission({...files,...patch}),/cv005_admission_evidence_required/);
 // Even a newly hashed inventory may not map a slot to another capability.
 for(const role of ['sabora_catalog_reader','sabora_h6_fn_owner','sabora_staff_reader']){
  const base=JSON.parse(files.inventory),extended=JSON.parse(files.stageInventory),receipt=JSON.parse(files.stageReceipt);
  base.slots[1].role=role;extended.slots[1].role=role;
  const inventory=JSON.stringify(base),stageInventory=JSON.stringify(extended);
  receipt.inventorySha256=sha256(stageInventory);
  const stageReceipt=JSON.stringify(receipt);
  const approval=JSON.stringify({...JSON.parse(files.approval),originalInventorySha256:sha256(inventory),
   stageSha256:sha256(stageReceipt),stageInventorySha256:sha256(stageInventory)});
  assert.throws(()=>verifyH1Cv005Admission({...files,inventory,stageInventory,stageReceipt,approval,approvedDigest:sha256(approval)}),/cv005_admission_evidence_required/);
 }
 const record=JSON.parse(files.approval);
 for(const bootstrapGrantor of [{oid:40000,name:'postgres'},{oid:10},{oid:10,name:'*'}]){
  const approval=JSON.stringify({...record,bootstrapGrantor});
  assert.throws(()=>verifyH1Cv005Admission({...files,approval,approvedDigest:sha256(approval)}),/cv005_admission_evidence_required/);
 }
});
test('V2 refuses enabled H1 capabilities without a pinned delta and rejects partial or unrelated receipts',()=>{
 for(const feature of ['staffIdentity','floorPush','tableChangeWindow','groupedDispatchWithoutStripe'])
  assert.throws(()=>assertH1DeltaSelection({features:{[feature]:true}},undefined),/v2_h1_delta_required/);
 assert.doesNotThrow(()=>assertH1DeltaSelection({features:{}},undefined));
 const binding={manifestSha256:H1_DELTA_MANIFEST_SHA256,resultSha256:'f'.repeat(64)};
 const features={ownership:true,communications:true,waiterCalls:true,staffDirectory:true,
  staffIdentity:true,floorPush:true,tableChangeWindow:true,groupedDispatchWithoutStripe:true};
 assert.doesNotThrow(()=>assertH1DeltaSelection({features},binding));
 for(const key of Object.keys(features))
  assert.throws(()=>assertH1DeltaSelection({features:{...features,[key]:false}},binding),/v2_h1_runtime_profile_incomplete/);
 assert.throws(()=>assertH1DeltaSelection({features:{...features,staffRevocation:true}},binding),/v2_h1_runtime_profile_incomplete/);
 assert.equal(verify(result).count,15);
 for(const patch of [{ledger:H1_DELTA_LEDGER.slice(0,-1)},{releaseSha:'f'.repeat(40)},
  {genesisResultSha256:'f'.repeat(64)},{status:'unknown-stop-reconcile'},{completedAt:'2026-11-23T00:00:00.000Z'}])
  assert.throws(()=>verify({...result,...patch}),/v2_h1_delta_result_scope/);
});

test('operator receipt requires actual complete ledger output and explicit SHA-bound SQL approval',()=>{
 const stdout='sabora_h1_delta_ledger:'+JSON.stringify(H1_DELTA_LEDGER)+'\nsabora_h1_delta_catalog_ledger_verified\n';
 const now=Date.parse('2026-11-28T00:00:00Z');
 const bytes=makeH1DeltaResult(stdout,{sha:release,expected,genesis,now});
 assert.equal(JSON.parse(bytes).releaseSha,release);
 assert.equal(JSON.parse(bytes).appliedLedgerSha256,H1_DELTA_LEDGER_SHA256);
 assert.throws(()=>makeH1DeltaResult('incomplete',{sha:release,expected,genesis,now}),/ledger_missing/);
 const env={SABORA_S55_SQL_APPROVAL:'explicit-first-test-h1-delta',SABORA_S55_APPROVED_RELEASE_SHA:release,
  SABORA_S55_APPROVED_DELTA_MANIFEST_SHA256:H1_DELTA_MANIFEST_SHA256,
  SABORA_S55_APPROVED_GENESIS_RESULT_SHA256:'846cd09d8c2acf069d90113e83344d391b892249f3ab35cdb8c0e41085eff075',
  SABORA_S46_DDL_EXCLUSION:'verified-by-authorized-operator',SABORA_S46_STATEMENT_TIMEOUT_MS:'30000',
  SABORA_S46_LOCK_TIMEOUT_MS:'5000',SABORA_S46_TOTAL_TIMEOUT_MS:'120000'};
 assert.deepEqual(assertH1DeltaApproval(env,release),{statement:30000,lock:5000,total:120000});
 assert.throws(()=>assertH1DeltaApproval(env,'f'.repeat(40)),/separate_delta_sql_approval_required/);
 assert.throws(()=>hostedH1SessionGuard('not-a-digest'),/database_identity_required/);
 assert.match(hostedH1SessionGuard(expected.databaseIdentitySha256),/pg_stat_ssl/);
});
