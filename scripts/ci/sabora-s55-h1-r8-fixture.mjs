import {describeHistoricalS51SqlContract} from '../../apps/api/src/m2-runtime-identity-inventory.mjs';
import {PROJECT_ID,REPO} from './sabora-s46-dba-readonly.mjs';
import {H1_EVIDENCE_SOURCE_SHA,verifyH1Cv005Admission} from '../ops/sabora-s55-h1-cv005-admission.mjs';
import {sha256} from '../ops/sabora-release-protected-store.mjs';
import {H1_DELTA_LEDGER_SHA256,H1_DELTA_MANIFEST_SHA256,H1_RELEASE_CONTINUITY_SCOPE} from '../ops/sabora-release-sql-delta.mjs';

export const fixtureSha='a'.repeat(40);
export const fixtureDestinationSha='b'.repeat(40);
export const fixtureDatabase={
 databaseIdentitySha256:'b'.repeat(64),databaseTlsIdentitySha256:'c'.repeat(64)
};
export const fixtureGenesis={
 sqlSourceSha:'d'.repeat(40),sqlResultSha256:'d'.repeat(64),migrationTreeSha256:'e'.repeat(64),
 appliedLedgerSha256:'f'.repeat(64),catalogSha256:'1'.repeat(64),completedAt:'2026-11-24T00:00:00.000Z'
};
export const fixtureBaseInventory={
 schema:'sabora-runtime-provision-inventory/v1',project:'sabora',genesisFictitiousOnly:true,keyId:'ci_base_key',
 slots:describeHistoricalS51SqlContract().map(({poolPath,capabilityRole},index)=>({
  slot:poolPath,role:capabilityRole,login:poolPath==='staff.pool'?'sabora_ci_s51_staff_login':'sabora_ci_s51_slot_'+index,
  passwordRef:'sql_password_'+String(index).padStart(2,'0')
 }))
};
export function fixtureCv005Files(){
 const inventory=JSON.stringify(fixtureBaseInventory);
 const stageInventory=JSON.stringify({...fixtureBaseInventory,slots:[...fixtureBaseInventory.slots,...Array(9).fill(null)]});
 const stageReceipt=JSON.stringify({schema:'sabora-h1-runtime-stage/v1',repository:REPO,projectId:PROJECT_ID,
  releaseSha:H1_EVIDENCE_SOURCE_SHA,inventorySha256:sha256(stageInventory)});
 const approval=JSON.stringify({
  schema:'sabora-h1-cv005-admission/v1',repository:REPO,projectId:PROJECT_ID,sourceSha:H1_EVIDENCE_SOURCE_SHA,targetSha:fixtureSha,
  ...fixtureDatabase,genesisResultSha256:fixtureGenesis.sqlResultSha256,originalInventorySha256:sha256(inventory),
  stageSha256:sha256(stageReceipt),stageInventorySha256:sha256(stageInventory),bootstrapGrantor:{oid:10,name:'postgres'}
 });
 return {approval,approvedDigest:sha256(approval),inventory,stageReceipt,stageInventory,
  sha:fixtureSha,expected:fixtureDatabase,genesis:fixtureGenesis};
}
export const fixtureCv005Admission=()=>verifyH1Cv005Admission(fixtureCv005Files());

export function fixtureH1Continuity({sourceSha,targetSha,provisionBindingSha256,rootSubjectId,expected,genesis,deltaBytes}){
 return {schema:'sabora-h1-release-continuity/v1',scope:H1_RELEASE_CONTINUITY_SCOPE,repository:REPO,projectId:PROJECT_ID,
  sourceSha,targetSha,provisionBindingSha256,rootSubjectSha256:sha256(rootSubjectId),
  databaseIdentitySha256:expected.databaseIdentitySha256,databaseTlsIdentitySha256:expected.databaseTlsIdentitySha256,
  initialCatalogSha256:genesis.catalogSha256,genesisSourceSha:genesis.sqlSourceSha,
  genesisManifestSha256:genesis.migrationTreeSha256,genesisResultSha256:genesis.sqlResultSha256,
  genesisLedgerSha256:genesis.appliedLedgerSha256,deltaManifestSha256:H1_DELTA_MANIFEST_SHA256,
  deltaLedgerSha256:H1_DELTA_LEDGER_SHA256,deltaResultSha256:sha256(deltaBytes)};
}

export function fixtureTransition({stage,prepared,deltaBytes}){
 const context={expected:fixtureDatabase,genesis:fixtureGenesis};
 const bindingBytes=Buffer.from(JSON.stringify({
  schema:'sabora-h1-provision-evidence-binding/v2',repository:REPO,projectId:PROJECT_ID,
  sourceSha:H1_EVIDENCE_SOURCE_SHA,targetSha:fixtureSha,...fixtureDatabase,
  genesisSourceSha:fixtureGenesis.sqlSourceSha,genesisManifestSha256:fixtureGenesis.migrationTreeSha256,
  genesisResultSha256:fixtureGenesis.sqlResultSha256,genesisLedgerSha256:fixtureGenesis.appliedLedgerSha256,
  deltaManifestSha256:H1_DELTA_MANIFEST_SHA256,deltaLedgerSha256:H1_DELTA_LEDGER_SHA256,
  deltaResultSha256:sha256(deltaBytes),stageSha256:stage.stageSha256,
  inventorySha256:stage.receipt.inventorySha256,rootAuthResultSha256:prepared.resultSha256,rootSubjectId:prepared.subjectId
 }));
 return {context,evidence:{sha:fixtureSha,approvedDigest:sha256(bindingBytes),bindingBytes,stage,prepared,deltaBytes}};
}
