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
import {prepareH1RuntimeMaterial,h1RuntimeSecretRefs,h1SqlSecretRefs,buildH1RuntimeProvisionPlan,renderH1RuntimeProvisionStdin}
 from './sabora-s55-h1-runtime-provision.mjs';
import {assertH1DeltaApproval,buildH1DeltaSql,hostedH1SessionGuard,prepareH1DbaContext,runH1DbaSql} from './sabora-s55-h1-delta.mjs';
import {H1_DELTA_MANIFEST_SHA256,verifyH1DeltaResult} from './sabora-release-sql-delta.mjs';
import {buildInitialRootGrantSql,createInitialRootAuthOperator,createInitialRootGrant,
 readInitialRootGrantResult} from './sabora-s55-root-bootstrap.mjs';
const stop=code=>{throw Error('sabora_h1_private_stop:'+code);};
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const json=value=>JSON.stringify(value,null,2)+'\n';
const get=path=>loadPrivateFile(path,{secret:true,maxBytes:262144});
const validUuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
const originalH1Sha='b986008e85cc551055a88e33ffbc8d8e217d4923';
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
 const stage=readH1PrivateStage(join(output,'h1-runtime-'+sha),sha);
 const refs=stage.inventory.staffIdentity.secrets;
 const prepared=readPreparedRoot(output,sha,stage.secrets[refs.rootAuthEmail]);
 if(stage.inventory.staffIdentity.rootUserId!==prepared.subjectId||
  env.SABORA_S55_APPROVED_ROOT_AUTH_RESULT_SHA256!==prepared.resultSha256||
  env.SABORA_S55_APPROVED_RUNTIME_STAGE_SHA256!==stage.stageSha256)stop('root_grant_identity_mismatch');
 const deltaBytes=Buffer.from(get(join(output,'sql-h1-delta-'+sha+'.json')));
 const deltaHash=sha256(deltaBytes);
 const provisionBytes=get(join(output,'h1-runtime-result-'+sha+'.json')),provision=JSON.parse(provisionBytes);
 if(env.SABORA_S55_APPROVED_DELTA_RESULT_SHA256!==deltaHash||
  env.SABORA_S55_APPROVED_RUNTIME_RESULT_SHA256!==sha256(provisionBytes)||
  provision?.schema!=='sabora-h1-runtime-result/v1'||provision.projectId!==PROJECT_ID||
  provision.releaseSha!==sha||provision.stageSha256!==stage.stageSha256||provision.deltaResultSha256!==deltaHash||
  provision.status!=='catalog-verified'||provision.addedLogins!==9||provision.addedSigningKeys!==6)
  stop('root_grant_provision_mismatch');
 const provider=createInitialRootAuthOperator({secretKey:stage.secrets[refs.authAdmin],
  email:stage.secrets[refs.rootAuthEmail],intentId:prepared.intentId});
 await provider.verify(prepared.subjectId);
 const context=prepareH1DbaContext(root,env,scope);
 verifyH1DeltaResult(deltaBytes,{sha,expected:context.expected,genesis:context.genesis,
  binding:{manifestSha256:H1_DELTA_MANIFEST_SHA256,resultSha256:deltaHash}});
 const grant=createInitialRootGrant(prepared.subjectId);
 const privateDir=join(output,'h1-root-issue-'+sha+'-'+id);
 mkdirSync(privateDir,{mode:0o700});dir(privateDir);
 const record={releaseSha:sha,requestId:id,grantId:grant.grantId,subjectId:grant.subjectId,
  authResultSha256:prepared.resultSha256,provisionSha256:sha256(provisionBytes)};
 writePrivateReceipt(join(privateDir,'intent.json'),json({...record,schema:'sabora-root-grant-intent/v1'}));
 writePrivateReceipt(join(privateDir,'code'),grant.authorizationCode);
 const sql=hostedH1SessionGuard(context.expected.databaseIdentitySha256)+buildInitialRootGrantSql(grant);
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

// One reviewed transition for the original H1 evidence. This verifies a
// separately approved private binding. It does not create one or alter V2 admission.
export function verifyExistingH1ProvisionEvidence(bytes,{sha,approvedDigest,stage,prepared,deltaBytes,context}){
 if(!digest(approvedDigest)||sha256(bytes)!==approvedDigest||!(/^[a-f0-9]{40}$/).test(sha)||sha===originalH1Sha)
  stop('provision_binding_not_authorized');
 let binding;
 try{binding=JSON.parse(bytes.toString('utf8'));}catch{stop('provision_binding_invalid');}
 const expected={schema:'sabora-h1-provision-evidence-binding/v1',repository:REPO,projectId:PROJECT_ID,
  sourceSha:originalH1Sha,targetSha:sha,genesisResultSha256:context.genesis.sqlResultSha256,
  deltaManifestSha256:H1_DELTA_MANIFEST_SHA256,deltaResultSha256:sha256(deltaBytes),
  stageSha256:stage.stageSha256,inventorySha256:stage.receipt.inventorySha256,rootAuthResultSha256:prepared.resultSha256};
 if(stableStringify(binding)!==stableStringify(expected)||stage.receipt.releaseSha!==originalH1Sha||
  prepared.releaseSha!==originalH1Sha||prepared.projectId!==PROJECT_ID||prepared.subjectId!==stage.inventory.staffIdentity.rootUserId)
  stop('provision_binding_invalid');
 return verifyH1DeltaResult(deltaBytes,{sha:originalH1Sha,expected:context.expected,genesis:context.genesis,
  binding:{manifestSha256:expected.deltaManifestSha256,resultSha256:expected.deltaResultSha256}});
}

const provisionPath=(output,kind,sha)=>join(output,'h1-runtime-'+kind+'-'+sha+'.json');
function assertNoH1ProvisionAttempt(output,releaseSha,evidenceSourceSha){
 if(![releaseSha,evidenceSourceSha].every(s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s)))stop('release_sha_required');
 if([releaseSha,evidenceSourceSha].some(sha=>['intent','result'].some(kind=>
  lstatSync(provisionPath(output,kind,sha),{throwIfNoEntry:false}))))
  stop('previous_attempt_reconcile_no_retry');
}
export function executeH1ProvisionOnce({output,record,stdin,execute}){
 const {releaseSha,evidenceSourceSha}=record;
 assertNoH1ProvisionAttempt(output,releaseSha,evidenceSourceSha);
 writePrivateReceipt(provisionPath(output,'intent',releaseSha),json({...record,schema:'sabora-h1-runtime-attempt/v1'}));
 let run;
 try{run=execute(stdin);}catch{/* Treat an interrupted transport as unknown. */}
 const good=!run?.error&&run?.status===0&&run.stdout?.trim()==='sabora_h1_runtime_provision_verified';
 writePrivateReceipt(provisionPath(output,'result',releaseSha),json({...record,schema:'sabora-h1-runtime-result/v1',
  completedAt:new Date().toISOString(),status:good?'catalog-verified':'unknown-stop-reconcile',
  addedLogins:good?9:null,addedSigningKeys:good?6:null,runtimeHmacValidated:false,operationalGo:false}));
 if(!good)stop('result_unknown_reconcile_no_retry');
}

function provision(root,env){
 const sha=checkout(root,env),output=env.SABORA_S46_OUTPUT_DIR;
 assertH1DeltaApproval(env,sha,'explicit-first-test-h1-runtime-provision');
 const bindingDigest=env.SABORA_S55_APPROVED_PROVISION_BINDING_SHA256;
 if(bindingDigest!==undefined&&!digest(bindingDigest))stop('provision_binding_not_authorized');
 const sourceSha=bindingDigest?originalH1Sha:sha;
 assertNoH1ProvisionAttempt(output,sha,sourceSha);
 const stage=readH1PrivateStage(join(output,'h1-runtime-'+sourceSha),sourceSha);
 if(env.SABORA_S55_APPROVED_RUNTIME_STAGE_SHA256!==stage.stageSha256||
  env.SABORA_S55_SECRET_LOG_CUSTODY!=='verified-by-authorized-operator')stop('private_stage_or_log_custody_not_authorized');
 const deltaBytes=Buffer.from(get(join(output,'sql-h1-delta-'+sourceSha+'.json')));
 if(env.SABORA_S55_APPROVED_DELTA_RESULT_SHA256!==sha256(deltaBytes))stop('delta_receipt_not_authorized');
 // Compare the reviewed target bytes to the immutable genesis and all 15
 // delta pins offline. The returned DDL is never sent by provision.
 buildH1DeltaSql(root);
 const bindingBytes=bindingDigest?Buffer.from(get(join(output,'h1-provision-binding-'+sha+'.json'))):null;
 if(bindingBytes&&sha256(bindingBytes)!==bindingDigest)stop('provision_binding_not_authorized');
 const prepared=bindingDigest?readPreparedRoot(output,sourceSha,stage.secrets[stage.inventory.staffIdentity.secrets.rootAuthEmail]):null;
 const context=prepareH1DbaContext(root,env,'explicit-first-test-h1-runtime-provision');
 const delta=bindingDigest?verifyExistingH1ProvisionEvidence(bindingBytes,
  {sha,approvedDigest:bindingDigest,stage,prepared,deltaBytes,context}):
  verifyH1DeltaResult(deltaBytes,{sha,expected:context.expected,genesis:context.genesis,
  binding:{manifestSha256:H1_DELTA_MANIFEST_SHA256,resultSha256:sha256(deltaBytes)}});
 // The existing DBA runner sends this stream only through private stdin.
 const plan=buildH1RuntimeProvisionPlan(stage.inventory,
  Object.fromEntries(h1SqlSecretRefs(stage.inventory).map(ref=>[ref,stage.secrets[ref]])));
 plan.before=hostedH1SessionGuard(context.expected.databaseIdentitySha256)+plan.before;
 const record={repository:REPO,projectId:PROJECT_ID,releaseSha:sha,evidenceSourceSha:sourceSha,
  ...(bindingDigest?{evidenceBindingSha256:bindingDigest,rootAuthResultSha256:prepared.resultSha256}:{}),
  stageSha256:stage.stageSha256,
  inventorySha256:stage.receipt.inventorySha256,deltaResultSha256:delta.resultSha256,
  startedAt:new Date().toISOString()};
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
