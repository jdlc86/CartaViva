import test from 'node:test';
import assert from 'node:assert/strict';
import {H1_DELTA_MANIFEST_SHA256,H1_DELTA_LEDGER,H1_DELTA_LEDGER_SHA256,assertH1DeltaSelection,
 verifyH1DeltaResult} from '../scripts/ops/sabora-release-sql-delta.mjs';
import {buildH1DeltaSql,verifyAppliedH1DeltaLedger} from '../scripts/ops/sabora-s55-h1-delta.mjs';
import {sha256} from '../scripts/ops/sabora-release-protected-store.mjs';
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
test('H1 delta pins the reviewed SQL, ordered ledger and original genesis',()=>{
 const sql=buildH1DeltaSql(process.cwd());
 assert.equal([...sql.matchAll(/^COMMIT;$/gm)].length,14);
 assert.equal(verifyAppliedH1DeltaLedger('sabora_h1_delta_ledger:'+JSON.stringify(H1_DELTA_LEDGER)+'\nsabora_h1_delta_catalog_ledger_verified\n').appliedLedgerSha256,H1_DELTA_LEDGER_SHA256);
 assert.throws(()=>verifyAppliedH1DeltaLedger('sabora_h1_delta_ledger:[]\nsabora_h1_delta_catalog_ledger_verified\n'),/ledger_mismatch/);
});
test('V2 refuses enabled H1 capabilities without a pinned delta and rejects partial or unrelated receipts',()=>{
 for(const feature of ['staffIdentity','floorPush','tableChangeWindow','groupedDispatchWithoutStripe'])
  assert.throws(()=>assertH1DeltaSelection({features:{[feature]:true}},undefined),/v2_h1_delta_required/);
 assert.doesNotThrow(()=>assertH1DeltaSelection({features:{}},undefined));
 assert.equal(verify(result).count,14);
 for(const patch of [{ledger:H1_DELTA_LEDGER.slice(0,-1)},{releaseSha:'f'.repeat(40)},
  {genesisResultSha256:'f'.repeat(64)},{status:'unknown-stop-reconcile'},{completedAt:'2026-11-23T00:00:00.000Z'}])
  assert.throws(()=>verify({...result,...patch}),/v2_h1_delta_result_scope/);
});
