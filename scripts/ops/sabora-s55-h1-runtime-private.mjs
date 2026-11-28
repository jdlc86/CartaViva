// H1 private staging/provisioning. Never run with real credentials in Actions.
// Existing Sabora custodian + exact reviewed main, no new authority.
import {mkdirSync,lstatSync,realpathSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {assertCustodian,loadPrivateFile,writePrivateReceipt,runReviewedGit,REPO,PROJECT_ID}
 from '../ci/sabora-s46-dba-readonly.mjs';
import {sha256} from './sabora-release-protected-store.mjs';
import {stableStringify} from '../ci/sabora-release-governor.mjs';
import {prepareH1RuntimeMaterial,h1RuntimeSecretRefs,h1SqlSecretRefs,buildH1RuntimeProvisionSql}
 from './sabora-s55-h1-runtime-provision.mjs';
import {prepareH1DbaContext,runH1DbaSql,hostedH1SessionGuard,assertH1DeltaApproval} from './sabora-s55-h1-delta.mjs';
import {H1_DELTA_MANIFEST_SHA256,verifyH1DeltaResult} from './sabora-release-sql-delta.mjs';
const stop=code=>{throw Error('sabora_h1_private_stop:'+code);};
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const json=value=>JSON.stringify(value,null,2)+'\n';
const get=path=>loadPrivateFile(path,{secret:true,maxBytes:262144});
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
 const material=prepareH1RuntimeMaterial(base,provider,external);
 writeH1PrivateStage(join(output,'h1-runtime-'+sha),material,{sha});
 process.stdout.write('sabora_h1_private_stage_prepared:not_installed:not_sql_authorized\n');
}
function provision(root,env){
 const sha=checkout(root,env),output=env.SABORA_S46_OUTPUT_DIR;
 assertH1DeltaApproval(env,sha,'explicit-first-test-h1-runtime-provision');
 const stage=readH1PrivateStage(join(output,'h1-runtime-'+sha),sha);
 if(env.SABORA_S55_APPROVED_RUNTIME_STAGE_SHA256!==stage.stageSha256||
  env.SABORA_S55_SECRET_LOG_CUSTODY!=='verified-by-authorized-operator')stop('private_stage_or_log_custody_not_authorized');
 const intent=join(output,'h1-runtime-intent-'+sha+'.json'),result=join(output,'h1-runtime-result-'+sha+'.json');
 if([intent,result].some(p=>lstatSync(p,{throwIfNoEntry:false})))stop('previous_attempt_reconcile_no_retry');
 const deltaBytes=Buffer.from(get(join(output,'sql-h1-delta-'+sha+'.json')));
 if(env.SABORA_S55_APPROVED_DELTA_RESULT_SHA256!==sha256(deltaBytes))stop('delta_receipt_not_authorized');
 const context=prepareH1DbaContext(root,env,'explicit-first-test-h1-runtime-provision');
 const delta=verifyH1DeltaResult(deltaBytes,{sha,expected:context.expected,genesis:context.genesis,
  binding:{manifestSha256:H1_DELTA_MANIFEST_SHA256,resultSha256:sha256(deltaBytes)}});
 // Only SQL-required secret values reach the DBA, not provider/cookie/custody/VAPID.
 const sql=hostedH1SessionGuard(context.expected.databaseIdentitySha256)+buildH1RuntimeProvisionSql(stage.inventory,
  Object.fromEntries(h1SqlSecretRefs(stage.inventory).map(ref=>[ref,stage.secrets[ref]])));
 const record={repository:REPO,projectId:PROJECT_ID,releaseSha:sha,stageSha256:stage.stageSha256,
  inventorySha256:stage.receipt.inventorySha256,deltaResultSha256:delta.resultSha256,
  startedAt:new Date().toISOString()};
 writePrivateReceipt(intent,json({...record,schema:'sabora-h1-runtime-attempt/v1'}));
 const run=runH1DbaSql(context,sql);
 const good=!run.error&&run.status===0&&run.stdout.trim()==='sabora_h1_runtime_provision_verified';
 writePrivateReceipt(result,json({...record,schema:'sabora-h1-runtime-result/v1',
  completedAt:new Date().toISOString(),status:good?'catalog-verified':'unknown-stop-reconcile',
  addedLogins:good?9:null,addedSigningKeys:good?6:null,runtimeHmacValidated:false,operationalGo:false}));
 if(!good)stop('result_unknown_reconcile_no_retry');
 process.stdout.write('sabora_h1_runtime_provision_verified:not_installed\n');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const root=resolve(fileURLToPath(new URL('../..',import.meta.url)));
  if(process.argv.length!==3)stop('invalid_operation');
  if(process.argv[2]==='prepare')prepare(root,process.env);
  else if(process.argv[2]==='provision')provision(root,process.env);
  else stop('invalid_operation');
 }catch(e){process.stderr.write((String(e.message).startsWith('sabora_h1_private_stop:')?e.message:
  'sabora_h1_private_stop:preparation_or_execution_failed')+'\n');process.exitCode=1;}
}
