import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,lstatSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes,createECDH} from 'node:crypto';
import {describeOperationalSqlContract} from '../apps/api/src/operational-activation-manifest.mjs';
import {PILOT_ACTIVATION_REQUIREMENTS} from '../apps/api/src/pilot-activation-gate.mjs';
import {firstTestRuntime} from '../scripts/ops/sabora-s51-first-test-runtime.mjs';
import {prepareH1RuntimeMaterial,h1RuntimeSecretRefs,h1SqlSecretRefs} from '../scripts/ops/sabora-s55-h1-runtime-provision.mjs';
import {writeH1PrivateStage,readH1PrivateStage} from '../scripts/ops/sabora-s55-h1-runtime-private.mjs';
const random=()=>randomBytes(32).toString('base64url');
const base=()=>({schema:'sabora-runtime-provision-inventory/v1',project:'sabora',genesisFictitiousOnly:true,
 keyId:'ci_old_key',validUntil:new Date(Date.now()+3600000).toISOString(),
 slots:describeOperationalSqlContract({ownership:true,communications:true,waiterCalls:true}).slots.map(({poolPath,capabilityRole},i)=>({
  slot:poolPath,role:capabilityRole,login:'sabora_ci_old_'+i,passwordRef:'sql_password_'+String(i).padStart(2,'0')}))});
const provider=()=>({rootUserId:'12345678-1234-4123-8123-123456789abc',resendFrom:'notifications@sabora-ci.net',
 resendPort:14444,googlePushPort:14445,applePushPort:14446,vapidSubject:'mailto:notifications@sabora-ci.net',
 staffPasskeyPublishableKey:'sb_publishable_'+random()});
const external=()=>({authAdmin:'sb_secret_'+random(),rootAuthEmail:'owner@sabora-ci.net',resendApiKey:'re_'+random()});
test('private H1 material extends actual S51 contract and yields exactly the 32-slot runtime and five egress targets',()=>{
 const old=base(),p=provider(),e=external(),material=prepareH1RuntimeMaterial(old,p,e);
 assert.deepEqual(material.inventory.slots.slice(0,23),old.slots);
 assert.equal(h1RuntimeSecretRefs(material.inventory).length,27);
 assert.equal(h1SqlSecretRefs(material.inventory).length,15);
 const evidence=Object.fromEntries(PILOT_ACTIVATION_REQUIREMENTS.filter(k=>
  !['backupRestoreVerified','rollbackVerified','operationalBootstrapVerified','twoPwasValidated'].includes(k)).map(k=>[k,true]));
 // Synthetic lab evidence only; not emitted by the operator staging path.
 const result=firstTestRuntime(material.inventory,'SABORA_00',evidence,material.staffPasskeyPublishableKey);
 assert.equal(Object.keys(result.activation.database.slots).length,32);
 assert.equal(Object.keys(result.activation.database.notifiers).length,2);
 assert.equal(result.egress.targets.length,5);
 assert.equal(result.activation.activationScope.realUsersAllowed,false);
 const vapid=createECDH('prime256v1');
 vapid.setPrivateKey(Buffer.from(material.secrets[material.inventory.floorPush.privateKeyRef],'base64url'));
 assert.equal(vapid.getPublicKey().toString('base64url'),material.inventory.floorPush.publicKey);
 assert.throws(()=>prepareH1RuntimeMaterial(old,{...p,resendPort:14443},e),/provision_invalid/);
 assert.throws(()=>prepareH1RuntimeMaterial(old,p,{...e,authAdmin:'bad'}),/provision_invalid/);
 assert.throws(()=>prepareH1RuntimeMaterial({...old,validUntil:'2026-01-01T00:00:00.000Z'},p,e),/provision_invalid/);
});
test('private stage is exclusive and checked byte-for-byte, including the new secrets',{skip:process.platform==='win32'},()=>{
 const parent=mkdtempSync(join(tmpdir(),'sabora-private-stage-')),path=join(parent,'h1'),sha='a'.repeat(40);
 try{
  const material=prepareH1RuntimeMaterial(base(),provider(),external());
  const receipt=writeH1PrivateStage(path,material,{sha});
  const loaded=readH1PrivateStage(path,sha);
  assert.deepEqual(loaded.inventory,material.inventory);
  assert.deepEqual(loaded.secrets,material.secrets);
  assert.equal(Object.keys(receipt.secretSha256).length,27);
  if(process.platform!=='win32'){
   assert.equal(lstatSync(path).mode&0o777,0o700);
   assert.equal(lstatSync(join(path,'secrets',Object.keys(material.secrets)[0])).mode&0o777,0o600);
  }
  assert.throws(()=>writeH1PrivateStage(path,material,{sha}));
  assert.throws(()=>readH1PrivateStage(path,'b'.repeat(40)),/stage_receipt_mismatch/);
  writeFileSync(join(path,'secrets',Object.keys(material.secrets)[0]),random());
  assert.throws(()=>readH1PrivateStage(path,sha),/stage_secret_changed/);
 }finally{rmSync(parent,{recursive:true,force:true});}
});
