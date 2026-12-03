// Root-owned, content-addressed installation V2. No external signatures.
// Only an authorized Sabora-only provisioner may first write these files.
// Root is explicitly the trust boundary; SSH release identity must be unprivileged.
import {readdirSync,lstatSync,realpathSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {CONTROLLER_PATHS as P,CONTROLLER_TOOLS} from './sabora-release-installation.mjs';
import {protectedBytes,trustedDirectory,sha256,exactKeys,releaseStop as stop} from './sabora-release-protected-store.mjs';
import {SABORA_RELEASE_SCOPE,stableStringify} from '../ci/sabora-release-governor.mjs';
import {genesisSourceSha} from './sabora-release-sql-genesis.mjs';
import {assertH1DeltaBinding} from './sabora-release-sql-delta.mjs';

const HASH=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)&&!/^0+$/.test(v);
const read=path=>protectedBytes(path,{maxBytes:4*1024*1024});
function checkManifest(path,expectedSha){const bytes=read(path);
 if(sha256(bytes)!==expectedSha)stop('v2_install_hash_mismatch');return bytes;}
function verifyInstalledArtifact(sourceSha,artifactSha256){
 const artifact=JSON.parse(checkManifest(join(P.code,'artifact.json'),artifactSha256));
 if(!exactKeys(artifact,['schema','repository','sourceSha','files'])||
   artifact.schema!=='sabora-controller-artifact/v1'||
   artifact.repository!==SABORA_RELEASE_SCOPE.repository||
   !/^[a-f0-9]{40}$/.test(sourceSha)||artifact.sourceSha!==sourceSha||
   !artifact.files||typeof artifact.files!=='object'||
   Array.isArray(artifact.files)||!Object.keys(artifact.files).length||
   Object.keys(artifact.files).length>90)stop('v2_artifact_invalid');
 const installed=[];
 const visit=dir=>{for(const name of readdirSync(dir)){
  const path=join(dir,name),st=lstatSync(path);
  if(st.isSymbolicLink())stop('v2_artifact_link');
  if(st.isDirectory()){trustedDirectory(path);visit(path);}
  else installed.push(path.slice(P.code.length+1));
 }};visit(P.code);
 if(installed.sort().join('|')!==['artifact.json',...Object.keys(artifact.files)].sort().join('|'))
  stop('v2_artifact_files');
 for(const [relative,digest] of Object.entries(artifact.files)){
  if(!/^(scripts\/(ops|ci)\/sabora-release-[a-z0-9-]+\.mjs|deploy\/sabora-release-[a-z-]+\.(c|conf|json))$/.test(relative)||
   !HASH(digest)||sha256(read(join(P.code,relative)))!==digest)
   stop('v2_artifact_changed');
 }
}
function installedExecutableHashes(){
 trustedDirectory(join(P.root,'docker-config'),{privateDirectory:true});
 trustedDirectory(join(P.root,'docker-config/cli-plugins'),{privateDirectory:true});
 const largeFile={maxBytes:150*1024*1024};
 const launcherHashes=Object.fromEntries(['root-entry','ssh-entry'].map(name=>[
  name,sha256(read(join(P.root,'bin',name)))]));
 const toolHashes=Object.fromEntries(Object.entries(CONTROLLER_TOOLS).map(([name,path])=>{
  trustedDirectory(dirname(path));
  const resolved=realpathSync(path);
  return [name,sha256(protectedBytes(resolved,largeFile))];
 }));
 return {nodeSha256:sha256(protectedBytes(join(P.root,'bin/node'),largeFile)),launcherHashes,toolHashes};
}

// Use the original artifact.json bytes and SHA obtained from verified CI,
// independently of the already staged, root-owned installation.
export function deriveControllerInstallationManifestV2({
 sourceSha,approvedArtifactBytes,environment='production',approvedAt=new Date().toISOString()
}={}){
 if(process.platform!=='linux'||process.geteuid?.()!==0)
  stop('v2_manifest_requires_root_linux');
 if(!Buffer.isBuffer(approvedArtifactBytes)||approvedArtifactBytes.length>4*1024*1024||
   !['production','disposable-lab'].includes(environment)||
   !Number.isFinite(Date.parse(approvedAt))||
   new Date(Date.parse(approvedAt)).toISOString()!==approvedAt||
   Date.parse(approvedAt)>Date.now())stop('v2_manifest_invalid_scope');
 trustedDirectory(P.code);
 const artifactSha256=sha256(approvedArtifactBytes);
 verifyInstalledArtifact(sourceSha,artifactSha256);
 const configBytes=read(P.config),config=JSON.parse(configBytes);
 if(config.schema!=='sabora-controller-config/v2'||config.environment!==environment)
  stop('v2_manifest_configuration');
 return Object.freeze({
  schema:'sabora-controller-installation/v2',
  repository:SABORA_RELEASE_SCOPE.repository,sourceSha,environment,artifactSha256,
  configurationSha256:sha256(configBytes),...installedExecutableHashes(),approvedAt
 });
}

export function verifyControllerInstallationV2({environment='production'}={}){
 if(process.platform!=='linux'||process.geteuid?.()!==0||process.argv.length!==2)
  stop('v2_root_entry_required');
 for(const path of [P.root,P.code,P.evidence,P.ledger,P.staging,P.bundles,P.state])
  trustedDirectory(path,{privateDirectory:![P.code,P.root].includes(path)});
 // The installed root-owned manifest is NOT a signature. It is a pinned
 // inventory for subsequent drift detection, written by authorized bootstrap.
 const installation=JSON.parse(protectedBytes(P.installation,{privateFile:true}));
 const fields=['schema','repository','sourceSha','environment','artifactSha256',
  'configurationSha256','nodeSha256','launcherHashes','toolHashes','approvedAt'];
 if(!exactKeys(installation,fields)||installation.schema!=='sabora-controller-installation/v2'||
   installation.repository!==SABORA_RELEASE_SCOPE.repository||
   installation.environment!==environment||!/^[a-f0-9]{40}$/.test(installation.sourceSha)||
   !HASH(installation.artifactSha256)||!HASH(installation.configurationSha256)||
   !HASH(installation.nodeSha256)||!Number.isFinite(Date.parse(installation.approvedAt))||
   Date.parse(installation.approvedAt)>Date.now())stop('v2_installation_manifest_invalid');
 if(realpathSync(process.execPath)!==join(P.root,'bin/node'))
  stop('v2_interpreter_changed');
 const executable=installedExecutableHashes();
 if(executable.nodeSha256!==installation.nodeSha256)stop('v2_interpreter_changed');
 if(stableStringify(executable.launcherHashes)!==stableStringify(installation.launcherHashes))stop('v2_launcher_changed');
 if(stableStringify(executable.toolHashes)!==stableStringify(installation.toolHashes))stop('v2_tool_changed');
 verifyInstalledArtifact(installation.sourceSha,installation.artifactSha256);
 const config=JSON.parse(checkManifest(P.config,installation.configurationSha256));
 const required=['schema','environment','expected','compose','networkPolicy',
  'reservationSha256','runtimeEnvSha256','mountHashes','tls','alert','quotaBytes','sqlGenesisSha256'];
 if(Object.hasOwn(config,'sqlGenesisBinding'))required.push('sqlGenesisBinding');
 if(Object.hasOwn(config,'sqlDelta')){required.push('sqlDelta');assertH1DeltaBinding(config.sqlDelta);}
 if(Object.hasOwn(config,'h1Continuity')){
  required.push('h1Continuity');
  if(!exactKeys(config.h1Continuity,['sha256','provisionBindingSha256'])||
   !Object.values(config.h1Continuity).every(HASH)||!config.sqlDelta||!config.sqlGenesisBinding||
   config.sqlGenesisBinding.releaseSha!==installation.sourceSha)
   stop('h1_continuity_installation');
 }
 if(!exactKeys(config,required)||config.schema!=='sabora-controller-config/v2'||
  config.environment!==environment||
  !exactKeys(config.compose,['operational','web'])||
  !Object.values(config.compose).every(HASH)||
  !HASH(config.reservationSha256)||!HASH(config.runtimeEnvSha256)||!HASH(config.sqlGenesisSha256)||
  !Number.isSafeInteger(config.quotaBytes)||config.quotaBytes<1611000000||
  config.quotaBytes>100*1024**3)stop('v2_config_invalid');
 const expected=['databaseIdentitySha256','migrationTreeSha256','appliedLedgerSha256','initialCatalogSha256',
  'databaseTlsIdentitySha256','networkPolicySha256','allocationReservationSha256'];
 if(!exactKeys(config.expected,expected)||!Object.values(config.expected).every(HASH)||
  config.expected.networkPolicySha256!==sha256(stableStringify(config.networkPolicy))||
  config.expected.allocationReservationSha256!==config.reservationSha256)
  stop('v2_expected_invalid');
 if(Object.hasOwn(config,'sqlGenesisBinding'))genesisSourceSha({
  releaseSha:config.sqlGenesisBinding?.releaseSha,expected:config.expected,
  resultSha256:config.sqlGenesisSha256,binding:config.sqlGenesisBinding});
 if(sha256(read(P.runtimeEnv))!==config.runtimeEnvSha256)stop('v2_runtime_env_changed');
 const reservation=JSON.parse(checkManifest(join(P.state,'allocation.json'),config.reservationSha256));
 if(reservation.schema!=='sabora-allocation-reservation/v1'||reservation.project!=='sabora'||
  reservation.host!==SABORA_RELEASE_SCOPE.host)stop('v2_reservation_invalid');
 // The source SHA and config digest are checked on every invocation. The
 // installation's origin is the separately authorized bootstrap operation.
 return Object.freeze({config,reservation,environment,sourceSha:installation.sourceSha,
  installationSchema:'sabora-controller-installation/v2'});
}
