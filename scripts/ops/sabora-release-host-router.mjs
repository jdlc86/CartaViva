// The installed fixed launcher admits V2 only. The V1 decoder below is used
// by the historical laboratory and has no installed or command-line entry.
import {parseForcedReleaseCommand} from './sabora-release-host-agent.mjs';
import {receiveReleaseBundle} from './sabora-release-receiver.mjs';
import {verifyRollbackEnvelope} from '../ci/sabora-release-rollback-request.mjs';
// Privileged entry V2 only. V1 remains as a testable legacy library while
// the migration is reviewed; the fixed root launcher no longer calls it.
export async function executeInstalledHostRequestV2(source){
 const {verifyControllerInstallationV2}=await import('./sabora-release-installation-v2.mjs');
 const installation=verifyControllerInstallationV2({environment:'production'});
 const {runReleaseController}=await import('./sabora-release-controller.mjs');
 return runReleaseController({source,installation});
}
export async function handleSaboraHostRequest({source,command,publicKey,stageRoot,
 readProtectedHistory,observeExclusiveRuntime,now=Date.now()}){
 const operation=parseForcedReleaseCommand(command).operation;
 if(operation==='deploy'){
  const staged=await receiveReleaseBundle(source,{command,publicKey,stageRoot,now});
  return Object.freeze({operation,stage:staged,actuated:false});
 }
 // A rollback never fetches the expiring CI artifact; it can only target a
 // prior Sabora release already retained and independently observed on host.
 const proof=await verifyRollbackEnvelope(source,{command,publicKey,
  readProtectedHistory,observeExclusiveRuntime,now});
 return Object.freeze({operation,proof,actuated:false});
}
