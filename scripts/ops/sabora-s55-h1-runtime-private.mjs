// H1 private staging/provisioning. Never run with real credentials in Actions.
// Existing Sabora custodian + exact reviewed main, no new authority.
import {mkdirSync,lstatSync,realpathSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {assertCustodian,loadPrivateFile,writePrivateReceipt,runReviewedGit,REPO,PROJECT_ID}
 from '../ci/sabora-s46-dba-readonly.mjs';
import {sha256} from './sabora-release-protected-store.mjs';
import {stableStringify} from '../ci/sabora-release-governor.mjs';
import {prepareH1RuntimeMaterial,h1RuntimeSecretRefs,h1SqlSecretRefs,buildH1RuntimeProvisionPlan,renderH1RuntimeProvisionStdin,H1_R6_FIRST_TEST_ACCEPTANCE,H1_R6_VERIFIED_CUSTODY}
 from './sabora-s55-h1-runtime-provision.mjs';
import {assertH1DeltaApproval,assertNoH1DeltaAttempt,buildH1ContinuityCatalogGuard,verifyH1DeltaSqlFiles,
 hostedH1SessionGuard,prepareH1DbaContext,runH1DbaSql} from './sabora-s55-h1-delta.mjs';
import {H1_EVIDENCE_SOURCE_SHA,readH1Cv005Admission} from './sabora-s55-h1-cv005-admission.mjs';
import {assertH1ContinuitySubject,H1_DELTA_LEDGER_SHA256,H1_DELTA_MANIFEST_SHA256,readH1ReleaseContinuity,
 verifyH1DeltaResult,verifyH1ReleaseContinuity} from './sabora-release-sql-delta.mjs';
import {buildInitialRootGrantSql,createInitialRootAuthOperator,createInitialRootGrant,
 readInitialRootGrantResult} from './sabora-s55-root-bootstrap.mjs';
const stop=code=>{throw Error('sabora_h1_private_stop:'+code);};
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const json=value=>JSON.stringify(value,null,2)+'\n';
const get=path=>loadPrivateFile(path,{secret:true,maxBytes:262144});
const validUuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
function dir(path){
 const st=lstatSync(path);
 if(!st.isDirectory()||st.isSymbolicLink()||realpathSync(path)!==path||
  st.uid!==process.getuid()||(st.mode&0o7777)!==0o700)stop('private_directory_required');
}
function checkout(root,env){
 assertCustodian({env,root});
 if(process.platform!=='linux'||process.getuid()===0||process.geteuid()===0||
  env.SABORA_S46_EXECUTOR_SCOPE!=='isolated-sabora-vps'||
  !root.startsWith('/srv/sabora/')||realpathSync(root)!==root||
  !env.SABORA_S46_OUTPUT_DIR.startsWith('/var/lib/sabora-release/'))stop('isolated_sabora_custodian_required');
 const sha=env.SABORA_S46_RELEASE_SHA;
 const git=args=>runReviewedGit(root,args).toString('utf8').trim();
 if(!/^[a-f0-9]{40}$/.test(sha??'')||git(['rev-parse','HEAD'])!==sha||git(['rev-parse','origin/main'])!==sha||
  git(['--no-optional-locks','status','--porcelain','--untracked-files=all']))stop('exact_clean_main_required');
 return sha;
}
// Testable file custody helpers. No network or environment approval here;
// CLI gates all actual operator entry points.
export function writeH1PrivateStage(path,material,{sha}){
 if(!/^[a-f0-9]{40}$/.test(sha??''))stop('release_sha_required');
 const {inventory,secrets,staffPasskeyPublishableKey}=material;
 const refs=h1RuntimeSecretRefs(inventory);
 if(Object.keys(secrets).sort().join('|')!==refs.join('|'))stop('secret_inventory_mismatch');
 const inventoryBytes=json(inventory);
 mkdirSync(path,{mode:0o700});dir(path);
 const secretDir=join(path,'secrets');mkdirSync(secretDir,{mode:0o700});dir(secretDir);
 for(const ref of refs)writePrivateReceipt(join(secretDir,ref),secrets[ref]);
 writePrivateReceipt(join(path,'inventory.json'),inventoryBytes);
 writePrivateReceipt(join(path,'publishable-key'),staffPasskeyPublishableKey);
 const receipt={schema:'sabora-h1-runtime-stage/v1',repository:REPO,projectId:PROJECT_ID,releaseSha:sha,
  inventorySha256:sha256(inventoryBytes),publishableKeySha256:sha256(staffPasskeyPublishableKey),
  secretSha256:Object.fromEntries(refs.map(ref=>[ref,sha256(secrets[ref])]))};
 // Last file is the completeness marker; a partial stage is never overwritten.
 writePrivateReceipt(join(path,'stage.json'),json(receipt));
 return receipt;
}
export function readH1PrivateStage(path,sha){
 dir(path);dir(join(path,'secrets'));
 const bytes=get(join(path,'stage.json')),receipt=JSON.parse(bytes);
 const inventoryBytes=get(join(path,'inventory.json')),inventory=JSON.parse(inventoryBytes);
 const staffPasskeyPublishableKey=get(join(path,'publishable-key'));
 const refs=h1RuntimeSecretRefs(inventory);
 if(receipt?.schema!=='sabora-h1-runtime-stage/v1'||receipt.repository!==REPO||receipt.projectId!==PROJECT_ID||
  receipt.releaseSha!==sha||receipt.inventorySha256!==sha256(inventoryBytes)||
  receipt.publishableKeySha256!==sha256(staffPasskeyPublishableKey)||
  Object.keys(receipt.secretSha256??{}).sort().join('|')!==refs.join('|')||
  readdirSync(join(path,'secrets')).sort().join('|')!==refs.join('|'))stop('stage_receipt_mismatch');
 const secrets=Object.fromEntries(refs.map(ref=>{
  const value=get(join(path,'secrets',ref));
  if(!digest(receipt.secretSha256[ref])||sha256(value)!==receipt.secretSha256[ref])stop('stage_secret_changed');
  return [ref,value];
 }));
 return {inventory,secrets,staffPasskeyPublishableKey,receipt,stageSha256:sha256(bytes)};
}
function prepare(root,env){
 const sha=checkout(root,env),output=env.SABORA_S46_OUTPUT_DIR;
 if(env.SABORA_S55_RUNTIME_PREPARATION!=='explicit-private-h1-preparation')stop('private_preparation_not_authorized');
 const base=JSON.parse(get(join(output,'runtime-provision-inventory.json')));
 const provider=JSON.parse(get(join(output,'h1-provider-metadata.json')));
 const input=join(output,'h1-provider-input');dir(input);
 const external=Object.fromEntries(['authAdmin','rootAuthEmail','resendApiKey'].map(name=>[name,get(join(input,name))]));
 const prepared=readPreparedRoot(output,sha,external.rootAuthEmail);
 if(Object.hasOwn(provider,'rootUserId')&&provider.rootUserId!==prepared.subjectId)stop('root_identity_mismatch');
 const material=prepareH1RuntimeMaterial(base,{...provider,rootUserId:prepared.subjectId},external);
 writeH1PrivateStage(join(output,'h1-runtime-'+sha),material,{sha});
 process.stdout.write('sabora_h1_private_stage_prepared:not_installed:not_sql_authorized\n');
}

const authAttempt=(output,sha)=>join(output,'root-auth-intent-'+sha+'.json');
const authResult=(output,sha)=>join(output,'root-auth-result-'+sha+'.json');
function readAuthIntent(output,sha,email){
 const intent=JSON.parse(get(authAttempt(output,sha)));
 if(intent?.schema!=='sabora-root-auth-intent/v1'||intent.releaseSha!==sha||
  intent.emailSha256!==sha256(email)||!validUuid(intent.intentId))stop('root_auth_intent_mismatch');
 return intent;
}
function readPreparedRoot(output,sha,email){
 const intent=readAuthIntent(output,sha,email);
 const bytes=get(authResult(output,sha)),result=JSON.parse(bytes);
 if(result?.schema!=='sabora-root-auth-result/v1'||result.projectId!==PROJECT_ID||result.releaseSha!==sha||
  result.intentId!==intent.intentId||result.emailSha256!==intent.emailSha256||
  !validUuid(result.subjectId)||!Number.isFinite(Date.parse(result.emailConfirmedAt))||
  Date.parse(result.emailConfirmedAt)>Date.now())stop('root_auth_result_mismatch');
 return {...result,resultSha256:sha256(bytes)};
}
async function prepareRootAuth(root,env,{reconcile=false}={}){
 const sha=checkout(root,env),output=env.SABORA_S46_OUTPUT_DIR;
 const scope=reconcile?'explicit-first-test-root-auth-reconcile':'explicit-first-test-root-auth';
 if(env.SABORA_S55_ROOT_AUTH_APPROVAL!==scope||
  env.SABORA_S55_APPROVED_RELEASE_SHA!==sha||
  env.SABORA_S55_ROOT_MAILBOX!=='verified-by-authorized-operator')stop('root_auth_not_authorized');
 if(lstatSync(authResult(output,sha),{throwIfNoEntry:false}))stop('root_auth_already_confirmed');
 const input=join(output,'h1-provider-input');dir(input);
 const email=get(join(input,'rootAuthEmail')),secretKey=get(join(input,'authAdmin'));
 const intent=reconcile?readAuthIntent(output,sha,email):
  {schema:'sabora-root-auth-intent/v1',releaseSha:sha,intentId:randomUUID(),emailSha256:sha256(email)};
 const provider=createInitialRootAuthOperator({secretKey,email,intentId:intent.intentId});
 if(!reconcile)writePrivateReceipt(authAttempt(output,sha),json(intent));
 const identity=reconcile?await provider.verify():await provider.prepare();
 writePrivateReceipt(authResult(output,sha),json({...intent,...identity,projectId:PROJECT_ID,schema:'sabora-root-auth-result/v1'}));
 process.stdout.write('sabora_root_auth_identity_verified:not_staff\n');
}
async function issueRootGrant(root,env){
 const sha=checkout(root,env),output=env.SABORA_S46_OUTPUT_DIR;
 const scope='explicit-first-test-root-grant';
 assertH1DeltaApproval(env,sha,scope);
 const id=env.SABORA_S55_ROOT_ISSUE_REQUEST;
 if(!validUuid(id)||env.SABORA_S55_ROOT_PWA!=='verified-by-authorized-operator')stop('root_grant_not_authorized');
 assertNoUncertainH1RootIssue(output);
 const evidence=readH1ReleaseEvidence(output,sha,env);
 const provisionBytes=get(join(output,'h1-runtime-result-'+sha+'.json')),provision=JSON.parse(provisionBytes);
 const context=prepareH1DbaContext(root,env,scope);
 const transition=verifyH1ReleaseEvidence(evidence,context);
 verifyH1ProvisionResult(provision,transition,sha256(provisionBytes),env.SABORA_S55_APPROVED_RUNTIME_RESULT_SHA256);
 const {stage,prepared}=evidence;
 const continuityGuard=continuityCatalogGuard(root,env,evidence,context,{provisioned:true});
 const refs=stage.inventory.staffIdentity.secrets;
 const provider=createInitialRootAuthOperator({secretKey:stage.secrets[refs.authAdmin],
  email:stage.secrets[refs.rootAuthEmail],intentId:prepared.intentId});
 await provider.verify(prepared.subjectId);
 const grant=createInitialRootGrant(prepared.subjectId);
 const privateDir=join(output,'h1-root-issue-'+sha+'-'+id);
 mkdirSync(privateDir,{mode:0o700});dir(privateDir);
 const record={...transition,
  requestId:id,grantId:grant.grantId,subjectId:grant.subjectId,
  authResultSha256:prepared.resultSha256,provisionSha256:sha256(provisionBytes)};
 writePrivateReceipt(join(privateDir,'intent.json'),json({...record,schema:'sabora-root-grant-intent/v1'}));
 writePrivateReceipt(join(privateDir,'code'),grant.authorizationCode);
 const sql=hostedH1SessionGuard(context.expected.databaseIdentitySha256)+buildInitialRootGrantSql(grant,{continuityGuard});
 const run=runH1DbaSql(context,sql);
 if(run.error||run.status!==0)stop('root_grant_unknown_or_rejected');
 const issued=readInitialRootGrantResult(run.stdout);
 writePrivateReceipt(join(privateDir,'issued.json'),json({...record,...issued,schema:'sabora-root-grant-issued/v1'}));
 if(issued.phase==='enroll'){
  const proof=await provider.registrationProof(grant.subjectId);
  if(issued.expiresAtMs<=Date.now())stop('root_grant_expired');
  writePrivateReceipt(join(privateDir,'auth-proof'),proof);
 }
 writePrivateReceipt(join(privateDir,'ready.json'),json({...record,...issued,schema:'sabora-root-grant-ready/v1'}));
 process.stdout.write('sabora_root_grant_ready:private_delivery_only\n');
}

// Validate the historical section 12 binding under the SHA it originally named.
export function verifyExistingH1ProvisionEvidence(bytes,{sha,approvedDigest,stage,prepared,deltaBytes,context}){
 if(!Buffer.isBuffer(bytes)||!digest(approvedDigest)||sha256(bytes)!==approvedDigest||
  !/^[a-f0-9]{40}$/.test(sha??'')||sha===H1_EVIDENCE_SOURCE_SHA)
  stop('provision_binding_not_authorized');
 if(!Buffer.isBuffer(deltaBytes)||!stage||!prepared)stop('provision_binding_invalid');
 let binding;
 try{binding=JSON.parse(bytes.toString('utf8'));}catch{stop('provision_binding_invalid');}
 const {expected,genesis}=context;
 const receipt=stage.receipt;
 const expectedBinding={schema:'sabora-h1-provision-evidence-binding/v2',repository:REPO,projectId:PROJECT_ID,
  sourceSha:H1_EVIDENCE_SOURCE_SHA,targetSha:sha,
  databaseIdentitySha256:expected.databaseIdentitySha256,databaseTlsIdentitySha256:expected.databaseTlsIdentitySha256,
  genesisSourceSha:genesis.sqlSourceSha,genesisManifestSha256:genesis.migrationTreeSha256,
  genesisResultSha256:genesis.sqlResultSha256,genesisLedgerSha256:genesis.appliedLedgerSha256,
  deltaManifestSha256:H1_DELTA_MANIFEST_SHA256,deltaLedgerSha256:H1_DELTA_LEDGER_SHA256,
  deltaResultSha256:sha256(deltaBytes),stageSha256:stage.stageSha256,inventorySha256:receipt?.inventorySha256,
  rootAuthResultSha256:prepared.resultSha256,rootSubjectId:prepared.subjectId};
 if(stableStringify(binding)!==stableStringify(expectedBinding)||receipt?.releaseSha!==H1_EVIDENCE_SOURCE_SHA||
  receipt.projectId!==PROJECT_ID||receipt.repository!==REPO||
  prepared.releaseSha!==H1_EVIDENCE_SOURCE_SHA||prepared.projectId!==PROJECT_ID||
  !validUuid(prepared.subjectId)||prepared.subjectId!==stage.inventory?.staffIdentity?.rootUserId)
  stop('provision_binding_invalid');
 return verifyH1DeltaResult(deltaBytes,{sha,expected,genesis,
  binding:{manifestSha256:expectedBinding.deltaManifestSha256,resultSha256:expectedBinding.deltaResultSha256}});
}

export function readH1ReleaseEvidence(output,sha,env){
 if(!/^[a-f0-9]{40}$/.test(sha??''))stop('release_sha_required');
 const continuitySha256=env.SABORA_S55_APPROVED_RELEASE_CONTINUITY_SHA256;
 let continuity;
 if(continuitySha256!==undefined){
  if(!digest(continuitySha256))stop('release_evidence_not_authorized');
  continuity=readH1ReleaseContinuity(Buffer.from(get(join(output,'h1-release-continuity-'+sha+'.json'))),continuitySha256,sha);
 }
 const deltaSourceSha=continuity?.sourceSha??sha;
 assertNoH1DeltaAttempt(output,{finalSha:deltaSourceSha});
 const approvedDigest=env.SABORA_S55_APPROVED_PROVISION_BINDING_SHA256;
 if(!digest(approvedDigest)||sha===H1_EVIDENCE_SOURCE_SHA||
  (continuity&&continuity.provisionBindingSha256!==approvedDigest))stop('provision_binding_not_authorized');
 const bindingBytes=Buffer.from(get(join(output,'h1-provision-binding-'+deltaSourceSha+'.json')));
 if(sha256(bindingBytes)!==approvedDigest)stop('provision_binding_not_authorized');
 const stage=readH1PrivateStage(join(output,'h1-runtime-'+H1_EVIDENCE_SOURCE_SHA),H1_EVIDENCE_SOURCE_SHA);
 const prepared=readPreparedRoot(output,H1_EVIDENCE_SOURCE_SHA,stage.secrets[stage.inventory.staffIdentity.secrets.rootAuthEmail]);
 const deltaBytes=Buffer.from(get(join(output,'sql-h1-delta-'+deltaSourceSha+'.json')));
 if(env.SABORA_S55_APPROVED_RUNTIME_STAGE_SHA256!==stage.stageSha256||
  env.SABORA_S55_APPROVED_ROOT_AUTH_RESULT_SHA256!==prepared.resultSha256||
  env.SABORA_S55_APPROVED_DELTA_RESULT_SHA256!==sha256(deltaBytes))stop('release_evidence_not_authorized');
 return {sha,approvedDigest,bindingBytes,stage,prepared,deltaBytes,continuity,continuitySha256};
}

export function verifyH1ReleaseEvidence(evidence,context){
 const {sha,approvedDigest,bindingBytes,stage,prepared,deltaBytes,continuity,continuitySha256}=evidence;
 const deltaSourceSha=continuity?.sourceSha??sha;
 const delta=verifyExistingH1ProvisionEvidence(bindingBytes,{sha:deltaSourceSha,approvedDigest,stage,prepared,deltaBytes,context});
 if(continuity){
  if(continuity.provisionBindingSha256!==approvedDigest||continuity.targetSha!==sha)stop('provision_binding_invalid');
  verifyH1ReleaseContinuity(continuity,{...context,deltaResultSha256:delta.resultSha256});
  assertH1ContinuitySubject(prepared.subjectId,continuity.rootSubjectSha256);
 }
 return {repository:REPO,projectId:PROJECT_ID,releaseSha:sha,evidenceSourceSha:H1_EVIDENCE_SOURCE_SHA,
  evidenceBindingSha256:approvedDigest,rootAuthResultSha256:prepared.resultSha256,rootSubjectId:prepared.subjectId,
  stageSha256:stage.stageSha256,inventorySha256:stage.receipt.inventorySha256,deltaResultSha256:delta.resultSha256,
  ...(continuity?{continuitySha256,deltaSourceSha}:{})};
}

export function verifyH1ProvisionResult(provision,transition,actualDigest,approvedDigest){
 if(!digest(approvedDigest)||actualDigest!==approvedDigest||provision?.schema!=='sabora-h1-runtime-result/v1'||
  provision.status!=='catalog-verified'||provision.addedLogins!==9||provision.addedSigningKeys!==6||
  Object.entries(transition).some(([field,value])=>provision[field]!==value))stop('root_grant_provision_mismatch');
}

export function assertNoUncertainH1RootIssue(output){
 const paths=readdirSync(output).filter(name=>/^h1-root-issue-[a-f0-9]{40}-[a-f0-9-]{36}$/.test(name));
 for(const name of paths){
  const path=join(output,name);
  dir(path);
  const intentPath=join(path,'intent.json'),issuedPath=join(path,'issued.json');
  if(!lstatSync(intentPath,{throwIfNoEntry:false})||!lstatSync(issuedPath,{throwIfNoEntry:false}))
   stop('root_grant_unknown_or_rejected');
  const intent=JSON.parse(get(intentPath)),issued=JSON.parse(get(issuedPath));
  if(intent?.schema!=='sabora-root-grant-intent/v1'||issued?.schema!=='sabora-root-grant-issued/v1'||
   !validUuid(intent.grantId)||!validUuid(intent.subjectId)||!validUuid(intent.requestId)||
   name!=='h1-root-issue-'+intent.releaseSha+'-'+intent.requestId||
   Object.keys(intent).some(field=>field!=='schema'&&intent[field]!==issued[field]))
   stop('root_grant_unknown_or_rejected');
 }
}

const provisionPath=(output,kind,sha)=>join(output,'h1-runtime-'+kind+'-'+sha+'.json');
function assertNoH1ProvisionAttempt(output,releaseSha,evidenceSourceSha){
 if(![releaseSha,evidenceSourceSha].every(s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s)))stop('release_sha_required');
 if(readdirSync(output).some(name=>/^h1-runtime-(intent|result)-[a-f0-9]{40}\.json$/.test(name)))
  stop('previous_attempt_reconcile_no_retry');
}
export function executeH1ProvisionOnce({output,record,stdin,execute}){
 const {releaseSha,evidenceSourceSha}=record;
 assertNoH1ProvisionAttempt(output,releaseSha,evidenceSourceSha);
 // All destinations share one exclusive intent for the original H1 stage.
 writePrivateReceipt(provisionPath(output,'intent',evidenceSourceSha),json({...record,schema:'sabora-h1-runtime-attempt/v1'}));
 let run;
 try{run=execute(stdin);}catch{/* Treat an interrupted transport as unknown. */}
 const good=!run?.error&&run?.status===0&&run.stdout?.trim()==='sabora_h1_runtime_provision_verified';
 writePrivateReceipt(provisionPath(output,'result',releaseSha),json({...record,schema:'sabora-h1-runtime-result/v1',
  completedAt:new Date().toISOString(),status:good?'catalog-verified':'unknown-stop-reconcile',
  addedLogins:good?9:null,addedSigningKeys:good?6:null,runtimeHmacValidated:false,operationalGo:false}));
 if(!good)stop('result_unknown_reconcile_no_retry');
}

function continuityCatalogGuard(root,env,{continuity},context,{provisioned=false}={}){
 if(!continuity)return '';
 const admission=readH1Cv005Admission({...context,sha:continuity.sourceSha},env.SABORA_S55_APPROVED_CV005_ADMISSION_SHA256);
 return buildH1ContinuityCatalogGuard(root,{admission,provisioned});
}

function provision(root,env){
 const sha=checkout(root,env),output=env.SABORA_S46_OUTPUT_DIR;
 assertH1DeltaApproval(env,sha,'explicit-first-test-h1-runtime-provision');
 assertNoH1ProvisionAttempt(output,sha,H1_EVIDENCE_SOURCE_SHA);
 const logCustody=env.SABORA_S55_SECRET_LOG_CUSTODY;
 if(![H1_R6_VERIFIED_CUSTODY,H1_R6_FIRST_TEST_ACCEPTANCE].includes(logCustody))
  stop('private_stage_or_log_custody_not_authorized');
 const evidence=readH1ReleaseEvidence(output,sha,env);
 if(logCustody===H1_R6_FIRST_TEST_ACCEPTANCE&&!evidence.continuity)
  stop('first_test_r6_acceptance_requires_continuity');
 const {stage}=evidence;
 if(!evidence.continuity)verifyH1DeltaSqlFiles(root);
 const context=prepareH1DbaContext(root,env,'explicit-first-test-h1-runtime-provision');
 const transition=verifyH1ReleaseEvidence(evidence,context);
 const continuityGuard=continuityCatalogGuard(root,env,evidence,context);
 // The existing DBA runner sends this stream only through private stdin.
 const plan=buildH1RuntimeProvisionPlan(stage.inventory,
  Object.fromEntries(h1SqlSecretRefs(stage.inventory).map(ref=>[ref,stage.secrets[ref]])),undefined,{continuityGuard,logCustody});
 plan.before=hostedH1SessionGuard(context.expected.databaseIdentitySha256)+plan.before;
 const record={...transition,logCustody,startedAt:new Date().toISOString()};
 executeH1ProvisionOnce({output,record,stdin:renderH1RuntimeProvisionStdin(plan),execute:stdin=>runH1DbaSql(context,stdin)});
 process.stdout.write('sabora_h1_runtime_provision_verified:not_installed\n');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const root=resolve(fileURLToPath(new URL('../..',import.meta.url)));
  if(process.argv.length!==3)stop('invalid_operation');
  if(process.argv[2]==='prepare-root-auth')await prepareRootAuth(root,process.env);
  else if(process.argv[2]==='reconcile-root-auth')await prepareRootAuth(root,process.env,{reconcile:true});
  else if(process.argv[2]==='issue-root-grant')await issueRootGrant(root,process.env);
  else if(process.argv[2]==='prepare')prepare(root,process.env);
  else if(process.argv[2]==='provision')provision(root,process.env);
  else stop('invalid_operation');
 }catch(e){process.stderr.write((String(e.message).startsWith('sabora_h1_private_stop:')?e.message:
  'sabora_h1_private_stop:preparation_or_execution_failed')+'\n');process.exitCode=1;}
}
