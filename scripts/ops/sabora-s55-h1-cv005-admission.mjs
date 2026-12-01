import {join} from 'node:path';
import {describeOperationalSqlContract} from '../../apps/api/src/operational-activation-manifest.mjs';
import {loadPrivateFile,PROJECT_ID,REPO} from '../ci/sabora-s46-dba-readonly.mjs';
import {stableStringify} from '../ci/sabora-release-governor.mjs';
import {exactKeys,sha256} from './sabora-release-protected-store.mjs';

export const H1_EVIDENCE_SOURCE_SHA='b986008e85cc551055a88e33ffbc8d8e217d4923';
const fail=()=>{throw Error('sabora_h1_delta_stop:cv005_admission_evidence_required');};
const name=/^sabora_[a-z0-9_]{1,56}$/;
const databaseRole=/^[a-z][a-z0-9_]{0,62}$/;
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)&&!/^0+$/.test(v);
const digestOf=v=>typeof v==='string'?sha256(v):null;
const parse=text=>{try{return JSON.parse(text);}catch{fail();}};
const slots=describeOperationalSqlContract({ownership:true,communications:true,waiterCalls:true}).slots;

export function historicalH1Logins(inventory){
 const entries=inventory?.slots;
 if(inventory?.schema!=='sabora-runtime-provision-inventory/v1'||inventory?.project!=='sabora'||
  inventory.genesisFictitiousOnly!==true||!Array.isArray(entries)||entries.length!==23||
  slots.length!==entries.length||
  entries.some(s=>!exactKeys(s,['slot','role','login','passwordRef'])||
   !slots.some(slot=>slot.poolPath===s.slot&&slot.capabilityRole===s.role)||!name.test(s.login??'')||!databaseRole.test(s.role??'')||
   !/^sql_password_(0[0-9]|1[0-9]|2[0-2])$/.test(s.passwordRef??''))||
  ['slot','login','passwordRef'].some(field=>new Set(entries.map(s=>s[field])).size!==23))fail();
 return entries.map(s=>s.login).sort();
}

export function verifyH1Cv005Admission({approval,approvedDigest,inventory,stageReceipt,stageInventory,sha,expected,genesis}){
 if(!hash(approvedDigest)||digestOf(approval)!==approvedDigest||
  !/^[a-f0-9]{40}$/.test(sha??'')||sha===H1_EVIDENCE_SOURCE_SHA)fail();
 const record=parse(approval),receipt=parse(stageReceipt),base=parse(inventory),extended=parse(stageInventory);
 const logins=historicalH1Logins(base);
 if(extended?.schema!==base.schema||extended.project!==base.project||
  extended.genesisFictitiousOnly!==true||!Array.isArray(extended.slots)||extended.slots.length!==32||
  stableStringify(extended.slots.slice(0,23))!==stableStringify(base.slots)||
  receipt?.schema!=='sabora-h1-runtime-stage/v1'||receipt.repository!==REPO||
  receipt.projectId!==PROJECT_ID||receipt.releaseSha!==H1_EVIDENCE_SOURCE_SHA||
  receipt.inventorySha256!==digestOf(stageInventory))fail();
 const grantor=record?.bootstrapGrantor;
 // PG17 records the implicit grant under BOOTSTRAP_SUPERUSERID (10).
 // The approved catalog evidence must also identify that OID by name.
 if(!exactKeys(grantor,['oid','name'])||grantor.oid!==10||!databaseRole.test(grantor.name??'')||
  stableStringify(record)!==stableStringify({
   schema:'sabora-h1-cv005-admission/v1',repository:REPO,projectId:PROJECT_ID,
   sourceSha:H1_EVIDENCE_SOURCE_SHA,targetSha:sha,
   databaseIdentitySha256:expected.databaseIdentitySha256,databaseTlsIdentitySha256:expected.databaseTlsIdentitySha256,
   genesisResultSha256:genesis.sqlResultSha256,originalInventorySha256:digestOf(inventory),
   stageSha256:digestOf(stageReceipt),stageInventorySha256:digestOf(stageInventory),bootstrapGrantor:grantor
  }))fail();
 // The historical staff reader has direct column privileges, not membership.
 const capabilities=base.slots.filter(s=>s.slot!=='staff.pool').map(({login,role})=>({login,role}))
  .sort((a,b)=>a.login<b.login?-1:a.login>b.login?1:0);
 if(capabilities.length!==22||new Set(capabilities.map(s=>s.role)).size!==22)fail();
 return {logins,grantor,capabilities};
}

export function readH1Cv005Admission({output,sha,expected,genesis},approvedDigest){
 const read=path=>loadPrivateFile(path,{secret:true,maxBytes:262144});
 const stage=join(output,'h1-runtime-'+H1_EVIDENCE_SOURCE_SHA);
 return verifyH1Cv005Admission({
  approval:read(join(output,'h1-cv005-admission-'+sha+'.json')),approvedDigest,sha,expected,genesis,
  inventory:read(join(output,'runtime-provision-inventory.json')),
  stageReceipt:read(join(stage,'stage.json')),stageInventory:read(join(stage,'inventory.json'))
 });
}
