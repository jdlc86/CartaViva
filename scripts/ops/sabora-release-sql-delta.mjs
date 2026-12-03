// Reviewed H1 delta, not an alternative genesis or a new release authority.
// The controller artifact includes these exact pins; CI checks the SQL bytes.
import {exactKeys,sha256,releaseStop as stop} from './sabora-release-protected-store.mjs';
import {SABORA_RELEASE_SCOPE,stableStringify} from '../ci/sabora-release-governor.mjs';
export const H1_DELTA_ENTRIES=Object.freeze([
 Object.freeze({ordinal:1,name:'h6_grouped_dispatch_without_stripe_pg17.sql',bytes:4192,sha256:'6be69dda2122e219a1845dfb9b8a7cf34c147aa21d2e56d2282d761bc046167f'}),
 Object.freeze({ordinal:2,name:'table_change_response_window_pg17.sql',bytes:5126,sha256:'0e328d79690e41bcd1f32761ff8dd29daf05fcad55d71d6e22842b096a9c8a5c'}),
 Object.freeze({ordinal:3,name:'h6_dispatch_board_snapshot_pg17.sql',bytes:5240,sha256:'399723add2edbd3445c2f535f6b261e0a7ad3857d5ff9300d32e66df74306041'}),
 Object.freeze({ordinal:4,name:'staff_root_bootstrap_pg17.sql',bytes:7232,sha256:'13565118fd69075cc6e53d8ba0b2f5d8a025f06649bed22b2669572a767a4da2'}),
 Object.freeze({ordinal:5,name:'staff_first_admin_bootstrap_pg17.sql',bytes:23641,sha256:'13bf0a092b95aab339b8660814f8cbe345573f45d33a841189a1001ed7d1941d'}),
 Object.freeze({ordinal:6,name:'staff_invitation_outbox_schema_pg17.sql',bytes:12673,sha256:'297ace9062337cf8ef289f52b59b5e71a7b131ccd785775ebf6529871b1f763d'}),
 Object.freeze({ordinal:7,name:'staff_invitation_custody_pg17.sql',bytes:3144,sha256:'b95b2f91025cf672d264bde2b985acdfaecbbb1ff421498143309ae9fcbc522c'}),
 Object.freeze({ordinal:8,name:'staff_invitation_custody_restricted_pg17.sql',bytes:2426,sha256:'8376ed9e7a7d1e8a7eab0666e5994bbc958ff11eb11c7a02953cb0c3dba01a2b'}),
 Object.freeze({ordinal:9,name:'staff_invitation_dispatch_envelope_pg17.sql',bytes:3504,sha256:'a1ce5582b7f82bdb2c53e9e78f6b1ee13ff1d835d57a84534861fb8bf9758221'}),
 Object.freeze({ordinal:10,name:'staff_invitation_directory_outbox_pg17.sql',bytes:29239,sha256:'10be9672300190d5cda74c6ca35d45f37ee8ffc72868f44b3db312b3a4839c3a'}),
 Object.freeze({ordinal:11,name:'staff_invitation_worker_pg17.sql',bytes:3883,sha256:'42858e9f7699ef6d9dec63af02433f0ddc4257841569fc4cb737b6b3c0485414'}),
 Object.freeze({ordinal:12,name:'staff_first_admin_durable_pg17.sql',bytes:8521,sha256:'3736ec3f4ef268bb1eb2c22ac63040cc3f128c247280816410ac84ea0c925b84'}),
 Object.freeze({ordinal:13,name:'staff_root_recovery_pg17.sql',bytes:100804,sha256:'17c5962477eb9ec4d4a9977ca79e46a9168aa4110cfe2820b5bb0966e0b0bb36'}),
 Object.freeze({ordinal:14,name:'floor_web_push_pg17.sql',bytes:8863,sha256:'39f19c6072e912cfaa8dfd162edcbc871f4fe28eb4c268fd108439a3abd4adcb'}),
 Object.freeze({ordinal:15,name:'staff_root_initial_enrollment_pg17.sql',bytes:6511,sha256:'7e84623018eaef5ea7d758b074429b1c54f8e0804162458ebf01974708cd775c'})
]);
export const H1_DELTA_MANIFEST_SHA256=sha256(stableStringify(H1_DELTA_ENTRIES));
export const H1_DELTA_LEDGER=Object.freeze(H1_DELTA_ENTRIES.map(({ordinal,name,sha256})=>
 Object.freeze({ordinal,name,sha256,application_count:1})));
export const H1_DELTA_LEDGER_SHA256=sha256(stableStringify(H1_DELTA_LEDGER));
export function matchesH1DeltaLedger(rows,{allowPrefix=false}={}){
 return Array.isArray(rows)&&rows.length<=H1_DELTA_LEDGER.length&&
  (allowPrefix||rows.length===H1_DELTA_LEDGER.length)&&
  stableStringify(rows)===stableStringify(H1_DELTA_LEDGER.slice(0,rows.length));
}
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)&&!/^0+$/.test(v);
const releaseSha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const when=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString()===v;
const deltaFeatures=['staffIdentity','floorPush','tableChangeWindow','groupedDispatchWithoutStripe'];
const firstTestH1Features=['ownership','communications','waiterCalls','staffDirectory',...deltaFeatures];
export function requiresH1Delta(manifest){
 return deltaFeatures.some(key=>manifest?.features?.[key]===true);
}
export function assertH1DeltaBinding(binding){
 if(!exactKeys(binding,['manifestSha256','resultSha256'])||
  binding.manifestSha256!==H1_DELTA_MANIFEST_SHA256||!hash(binding.resultSha256))
  stop('v2_h1_delta_binding_invalid');
}
export function assertH1DeltaSelection(manifest,binding){
 if(requiresH1Delta(manifest)&&binding===undefined)stop('v2_h1_delta_required');
 if(binding===undefined)return;
 assertH1DeltaBinding(binding);
 if(!firstTestH1Features.every(key=>manifest?.features?.[key]===true)||
  ![undefined,false].includes(manifest.features.staffRevocation))stop('v2_h1_runtime_profile_incomplete');
}

export const H1_RELEASE_CONTINUITY_SCOPE='sabora-first-test-h1-root-controller-v2';
const continuityHashes=['provisionBindingSha256','rootSubjectSha256','databaseIdentitySha256',
 'databaseTlsIdentitySha256','initialCatalogSha256','genesisManifestSha256','genesisLedgerSha256',
 'genesisResultSha256','deltaManifestSha256','deltaLedgerSha256','deltaResultSha256'];

// Select the original receipt only from a separately approved document. Keep
// receipt verification strict for the SHA at which the SQL actually ran.
export function readH1ReleaseContinuity(bytes,approvedDigest,targetSha){
 if(!hash(approvedDigest)||!Buffer.isBuffer(bytes)||sha256(bytes)!==approvedDigest)
  stop('h1_continuity_digest');
 let value;
 try{value=JSON.parse(bytes.toString('utf8'));}catch{stop('h1_continuity_invalid');}
 if(!exactKeys(value,['schema','scope','repository','projectId','sourceSha','targetSha','genesisSourceSha',
  ...continuityHashes])||value.schema!=='sabora-h1-release-continuity/v1'||
  value.scope!==H1_RELEASE_CONTINUITY_SCOPE||value.repository!==SABORA_RELEASE_SCOPE.repository||
  value.projectId!=='byhvmumqivmunkmomhup'||!releaseSha(targetSha)||value.targetSha!==targetSha||
  !releaseSha(value.sourceSha)||value.sourceSha===targetSha||!releaseSha(value.genesisSourceSha)||
  !continuityHashes.every(field=>hash(value[field])))stop('h1_continuity_scope');
 return Object.freeze(value);
}

export function verifyH1ReleaseContinuity(continuity,{expected,genesis,deltaResultSha256}){
 if(continuity.databaseIdentitySha256!==expected.databaseIdentitySha256||
  continuity.databaseTlsIdentitySha256!==expected.databaseTlsIdentitySha256||
  continuity.initialCatalogSha256!==genesis.catalogSha256||continuity.genesisSourceSha!==genesis.sqlSourceSha||
  continuity.genesisManifestSha256!==genesis.migrationTreeSha256||
  continuity.genesisLedgerSha256!==genesis.appliedLedgerSha256||
  continuity.genesisResultSha256!==genesis.sqlResultSha256||
  continuity.deltaManifestSha256!==H1_DELTA_MANIFEST_SHA256||continuity.deltaLedgerSha256!==H1_DELTA_LEDGER_SHA256||
  continuity.deltaResultSha256!==deltaResultSha256)stop('h1_continuity_evidence');
}

export function assertH1ContinuitySubject(subject,expectedDigest){
 if(typeof subject!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(subject)||
   sha256(subject)!==expectedDigest)stop('h1_continuity_subject');
}
// Root-owned evidence, from the already authorized DBA channel. Like the
// genesis verifier, this does not claim a direct connection to the database.
export function verifyH1DeltaResult(bytes,{sha,expected,genesis,binding,now=Date.now()}){
 assertH1DeltaBinding(binding);
 if(!releaseSha(sha)||sha256(bytes)!==binding.resultSha256)stop('v2_h1_delta_result_digest');
 let value;
 try{value=JSON.parse(bytes.toString('utf8'));}catch{stop('v2_h1_delta_result_invalid');}
 if(!exactKeys(value,['schema','repository','projectId','releaseSha','database','postgresMajor',
  'sourceSystemIdSha256','databaseTlsIdentitySha256','genesisResultSha256','genesisLedgerSha256',
  'manifestSha256','appliedLedgerSha256','ledger','completedAt','status'])||
  value.schema!=='sabora-h1-delta-result/v1'||value.repository!==SABORA_RELEASE_SCOPE.repository||
  value.projectId!=='byhvmumqivmunkmomhup'||value.releaseSha!==sha||
  value.database!=='postgres'||value.postgresMajor!==17||value.status!=='catalog-ledger-verified'||
  value.sourceSystemIdSha256!==expected.databaseIdentitySha256||
  value.databaseTlsIdentitySha256!==expected.databaseTlsIdentitySha256||
  value.genesisResultSha256!==genesis.sqlResultSha256||
  value.genesisLedgerSha256!==genesis.appliedLedgerSha256||
  value.manifestSha256!==H1_DELTA_MANIFEST_SHA256||
  value.appliedLedgerSha256!==H1_DELTA_LEDGER_SHA256||
  !matchesH1DeltaLedger(value.ledger)||
  !when(value.completedAt)||Date.parse(value.completedAt)>now||
  Date.parse(value.completedAt)<Date.parse(genesis.completedAt))
  stop('v2_h1_delta_result_scope');
 return Object.freeze({manifestSha256:value.manifestSha256,appliedLedgerSha256:value.appliedLedgerSha256,
  resultSha256:binding.resultSha256,count:H1_DELTA_ENTRIES.length});
}
