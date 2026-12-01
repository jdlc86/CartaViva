// No command-line flags, environment switches, lab imports or enable boolean.
import {verifyControllerInstallationV2} from './sabora-release-installation-v2.mjs';
import {runReleaseController,safeReleaseError} from './sabora-release-controller.mjs';
try{
 if(process.argv.length!==2)throw Error('sabora_controller_stop:arguments_denied');
 process.umask(0o077);
 const installation=verifyControllerInstallationV2();
 process.stdout.write(JSON.stringify(await runReleaseController({source:process.stdin,installation}))+'\n');
}catch(error){process.stderr.write(safeReleaseError(error)+'\n');process.exitCode=1;}
