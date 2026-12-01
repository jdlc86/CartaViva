import test from 'node:test';
import assert from 'node:assert/strict';
import {lstatSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes,createECDH} from 'node:crypto';
import {describeOperationalSqlContract} from '../apps/api/src/operational-activation-manifest.mjs';
import {PILOT_ACTIVATION_REQUIREMENTS} from '../apps/api/src/pilot-activation-gate.mjs';
import {firstTestRuntime} from '../scripts/ops/sabora-s51-first-test-runtime.mjs';
import {prepareH1RuntimeMaterial,h1RuntimeSecretRefs,h1SqlSecretRefs} from '../scripts/ops/sabora-s55-h1-runtime-provision.mjs';
import {writeH1PrivateStage,readH1PrivateStage,executeH1ProvisionOnce,verifyExistingH1ProvisionEvidence,
 verifyH1ReleaseEvidence,verifyH1ProvisionResult,assertNoUncertainH1RootIssue}
 from '../scripts/ops/sabora-s55-h1-runtime-private.mjs';
import {H1_DELTA_MANIFEST_SHA256,H1_DELTA_LEDGER,H1_DELTA_LEDGER_SHA256} from '../scripts/ops/sabora-release-sql-delta.mjs';
import {sha256} from '../scripts/ops/sabora-release-protected-store.mjs';
const random=()=>randomBytes(32).toString('base64url');
const base=()=>({schema:'sabora-runtime-provision-inventory/v1',project:'sabora',genesisFictitiousOnly:true,
 keyId:'ci_old_key',validUntil:new Date(Date.now()+3600000).toISOString(),
 slots:describeOperationalSqlContract({ownership:true,communications:true,waiterCalls:true}).slots.map(({poolPath,capabilityRole},i)=>({
  slot:poolPath,role:capabilityRole,login:'sabora_ci_old_'+i,passwordRef:'sql_password_'+String(i).padStart(2,'0')}))});
const provider=()=>({rootUserId:'12345678-1234-4123-8123-123456789abc',resendFrom:'notifications@sabora-ci.net',
 resendPort:14444,googlePushPort:14445,applePushPort:14446,vapidSubject:'mailto:notifications@sabora-ci.net',
 staffPasskeyPublishableKey:'sb_publishable_'+random()});
const external=()=>({authAdmin:'sb_secret_'+random(),rootAuthEmail:'owner@sabora-ci.net',resendApiKey:'re_'+random()});
test('private H1 material extends actual S51 contract and yields exactly the 32-slot runtime and five egress targets',()=>{
 const old=base(),p=provider(),e=external(),material=prepareH1RuntimeMaterial(old,p,e);
 assert.deepEqual(material.inventory.slots.slice(0,23),old.slots);
 assert.equal(h1RuntimeSecretRefs(material.inventory).length,27);
 assert.equal(h1SqlSecretRefs(material.inventory).length,15);
 const evidence=Object.fromEntries(PILOT_ACTIVATION_REQUIREMENTS.filter(k=>
  !['backupRestoreVerified','rollbackVerified','operationalBootstrapVerified','twoPwasValidated'].includes(k)).map(k=>[k,true]));
 // Synthetic lab evidence only; not emitted by the operator staging path.
 const result=firstTestRuntime(material.inventory,'SABORA_00',evidence,material.staffPasskeyPublishableKey);
 assert.equal(Object.keys(result.activation.database.slots).length,32);
 assert.equal(Object.keys(result.activation.database.notifiers).length,2);
 assert.equal(result.egress.targets.length,5);
 assert.equal(result.activation.activationScope.realUsersAllowed,false);
 const vapid=createECDH('prime256v1');
 vapid.setPrivateKey(Buffer.from(material.secrets[material.inventory.floorPush.privateKeyRef],'base64url'));
 assert.equal(vapid.getPublicKey().toString('base64url'),material.inventory.floorPush.publicKey);
 assert.throws(()=>prepareH1RuntimeMaterial(old,{...p,resendPort:14443},e),/provision_invalid/);
 assert.throws(()=>prepareH1RuntimeMaterial(old,p,{...e,authAdmin:'bad'}),/provision_invalid/);
 assert.throws(()=>prepareH1RuntimeMaterial({...old,validUntil:'2026-01-01T00:00:00.000Z'},p,e),/provision_invalid/);
});

test('one approved transition uses historical stage and Auth with the first delta at the final SHA',()=>{
 const sha='a'.repeat(40),sourceSha='b986008e85cc551055a88e33ffbc8d8e217d4923',projectId='byhvmumqivmunkmomhup';
 const stage={stageSha256:'b'.repeat(64),receipt:{releaseSha:sourceSha,inventorySha256:'c'.repeat(64),
  projectId,repository:'jdlc86/CartaViva'},
  inventory:{staffIdentity:{rootUserId:provider().rootUserId}}};
 const prepared={projectId,releaseSha:sourceSha,subjectId:stage.inventory.staffIdentity.rootUserId,resultSha256:'d'.repeat(64)};
 const expected={databaseIdentitySha256:'e'.repeat(64),databaseTlsIdentitySha256:'f'.repeat(64)};
 const genesis={sqlSourceSha:'1'.repeat(40),migrationTreeSha256:'0'.repeat(64),sqlResultSha256:'1'.repeat(64),
  appliedLedgerSha256:'2'.repeat(64),completedAt:'2026-11-24T00:00:00.000Z'};
 const sourceDelta={schema:'sabora-h1-delta-result/v1',repository:'jdlc86/CartaViva',projectId,releaseSha:sha,
  database:'postgres',postgresMajor:17,sourceSystemIdSha256:expected.databaseIdentitySha256,
  databaseTlsIdentitySha256:expected.databaseTlsIdentitySha256,genesisResultSha256:genesis.sqlResultSha256,
  genesisLedgerSha256:genesis.appliedLedgerSha256,manifestSha256:H1_DELTA_MANIFEST_SHA256,
  appliedLedgerSha256:H1_DELTA_LEDGER_SHA256,ledger:H1_DELTA_LEDGER,completedAt:'2026-11-30T00:00:00.000Z',status:'catalog-ledger-verified'};
 const deltaBytes=Buffer.from(JSON.stringify(sourceDelta)),binding={schema:'sabora-h1-provision-evidence-binding/v2',
  repository:'jdlc86/CartaViva',projectId,sourceSha,targetSha:sha,genesisResultSha256:genesis.sqlResultSha256,
  ...expected,genesisSourceSha:genesis.sqlSourceSha,genesisManifestSha256:genesis.migrationTreeSha256,
  genesisLedgerSha256:genesis.appliedLedgerSha256,
  deltaManifestSha256:H1_DELTA_MANIFEST_SHA256,deltaLedgerSha256:H1_DELTA_LEDGER_SHA256,
  deltaResultSha256:sha256(deltaBytes),stageSha256:stage.stageSha256,
  inventorySha256:stage.receipt.inventorySha256,rootAuthResultSha256:prepared.resultSha256,rootSubjectId:prepared.subjectId};
 const context={expected,genesis};
 const verify=(body=binding,options={})=>{
  const bytes=Buffer.from(JSON.stringify(body));
  return verifyExistingH1ProvisionEvidence(bytes,{sha,stage,prepared,deltaBytes,context,approvedDigest:sha256(bytes),...options});
 };
 assert.equal(verify().resultSha256,sha256(deltaBytes));
 assert.equal(verify().count,15);
 assert.throws(()=>verify(binding,{approvedDigest:'1'.repeat(64)}),/binding_not_authorized/);
 for(const patch of [{sourceSha:'b'.repeat(40)},{targetSha:'b'.repeat(40)},{stageSha256:'1'.repeat(64)},
  {rootAuthResultSha256:'1'.repeat(64)},{deltaResultSha256:'1'.repeat(64)},{extra:true},
  {databaseIdentitySha256:'1'.repeat(64)},{deltaLedgerSha256:'a'.repeat(64)},{rootSubjectId:undefined}])
  assert.throws(()=>verify({...binding,...patch}),/binding_invalid/);
 assert.throws(()=>verify(binding,{deltaBytes:undefined}),/binding_invalid/);
 assert.throws(()=>verify(binding,{stage:undefined}),/binding_invalid/);
 assert.throws(()=>verify(binding,{prepared:{...prepared,subjectId:'another_subject'}}),/binding_invalid/);
 assert.throws(()=>verify(binding,{stage:{...stage,receipt:{...stage.receipt,releaseSha:sha}}}),/binding_invalid/);
 for(const patch of [{releaseSha:sourceSha},{databaseTlsIdentitySha256:'1'.repeat(64)},
  {sourceSystemIdSha256:'1'.repeat(64)},{ledger:H1_DELTA_LEDGER.slice(0,-1)},{status:'unknown-stop-reconcile'}]){
  const changed=Buffer.from(JSON.stringify({...sourceDelta,...patch}));
  assert.throws(()=>verify({...binding,deltaResultSha256:sha256(changed)},{deltaBytes:changed}),/delta_result_scope/);
 }
 const bindingBytes=Buffer.from(JSON.stringify(binding));
 const transition=verifyH1ReleaseEvidence({sha,stage,prepared,deltaBytes,bindingBytes,approvedDigest:sha256(bindingBytes)},context);
 const provision={...transition,schema:'sabora-h1-runtime-result/v1',status:'catalog-verified',addedLogins:9,addedSigningKeys:6};
 const resultHash=sha256(JSON.stringify(provision));
 assert.doesNotThrow(()=>verifyH1ProvisionResult(provision,transition,resultHash,resultHash));
 for(const patch of [{evidenceBindingSha256:undefined},{rootSubjectId:'wrong'},{status:'unknown-stop-reconcile'}])
  assert.throws(()=>verifyH1ProvisionResult({...provision,...patch},transition,resultHash,resultHash),/root_grant_provision_mismatch/);
});

test('provision success receipt excludes client output and prohibits replay across bound SHAs',{skip:process.platform==='win32'},()=>{
 const output=mkdtempSync(join(tmpdir(),'sabora-ci-h1-receipts-'));
 try{
  const record={releaseSha:'b'.repeat(40),evidenceSourceSha:'a'.repeat(40)};
  const executed={status:0,stdout:'sabora_h1_runtime_provision_verified\n',stderr:'private fixture diagnostic'};
  executeH1ProvisionOnce({output,record,stdin:'synthetic program',execute:()=>executed});
  const receipt=readFileSync(join(output,'h1-runtime-result-'+record.releaseSha+'.json'),'utf8');
  assert.ok(!receipt.includes(executed.stderr));
  assert.equal(JSON.parse(receipt).status,'catalog-verified');
  assert.equal(JSON.parse(receipt).addedLogins,9);
  assert.equal(JSON.parse(receipt).addedSigningKeys,6);
  assert.throws(()=>executeH1ProvisionOnce({output,record:{...record,releaseSha:'c'.repeat(40),
   evidenceSourceSha:record.releaseSha},stdin:'synthetic program',execute:()=>assert.fail('automatic replay')}),/previous_attempt/);
 }finally{rmSync(output,{recursive:true,force:true});}
});
test('ROOT rejects an uncertain attempt even under another SHA or request ID',{skip:process.platform==='win32'},()=>{
 const output=mkdtempSync(join(tmpdir(),'sabora-ci-h1-root-'));
 try{
  assert.doesNotThrow(()=>assertNoUncertainH1RootIssue(output));
  const releaseSha='a'.repeat(40),requestId='22345678-1234-4123-8123-123456789abc';
  const path=join(output,'h1-root-issue-'+releaseSha+'-'+requestId);
  mkdirSync(path,{mode:0o700});
  const record={releaseSha,requestId,grantId:'32345678-1234-4123-8123-123456789abc',subjectId:provider().rootUserId};
  writeFileSync(join(path,'intent.json'),JSON.stringify({...record,schema:'sabora-root-grant-intent/v1'}),{mode:0o600});
  assert.throws(()=>assertNoUncertainH1RootIssue(output),/root_grant_unknown_or_rejected/);
  writeFileSync(join(path,'issued.json'),JSON.stringify({...record,schema:'sabora-root-grant-issued/v1'}),{mode:0o600});
  assert.doesNotThrow(()=>assertNoUncertainH1RootIssue(output));
 }finally{rmSync(output,{recursive:true,force:true});}
});
test('private stage is exclusive and checked byte-for-byte, including the new secrets',{skip:process.platform==='win32'},()=>{
 const parent=mkdtempSync(join(tmpdir(),'sabora-private-stage-')),path=join(parent,'h1'),sha='a'.repeat(40);
 try{
  const material=prepareH1RuntimeMaterial(base(),provider(),external());
  const receipt=writeH1PrivateStage(path,material,{sha});
  const loaded=readH1PrivateStage(path,sha);
  assert.deepEqual(loaded.inventory,material.inventory);
  assert.deepEqual(loaded.secrets,material.secrets);
  assert.equal(Object.keys(receipt.secretSha256).length,27);
  if(process.platform!=='win32'){
   assert.equal(lstatSync(path).mode&0o777,0o700);
   assert.equal(lstatSync(join(path,'secrets',Object.keys(material.secrets)[0])).mode&0o777,0o600);
  }
  assert.throws(()=>writeH1PrivateStage(path,material,{sha}));
  assert.throws(()=>readH1PrivateStage(path,'b'.repeat(40)),/stage_receipt_mismatch/);
  writeFileSync(join(path,'secrets',Object.keys(material.secrets)[0]),random());
  assert.throws(()=>readH1PrivateStage(path,sha),/stage_secret_changed/);
 }finally{rmSync(parent,{recursive:true,force:true});}
});
