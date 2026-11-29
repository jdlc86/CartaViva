import {X509Certificate} from 'node:crypto';
import {isIP} from 'node:net';
import {describeM2RuntimeSqlSlots} from './m2-runtime-identity-inventory.mjs';
import {isUnsafeProductionSecret} from './production-secret-policy.mjs';
import {createSupabaseJwksProvider} from './jwks.mjs';
import {createOrderOperationCapabilityIssuer} from './order-operation-capability.mjs';
import {createOrderOperationReadCapabilityIssuer} from './order-operation-read-capability.mjs';
import {createH6StaffCapabilityIssuer} from './h6-staff-capability.mjs';
import {createM3ManagementCapabilityIssuer} from './m3-management-capability.mjs';
import {createOwnershipCapabilityIssuer} from './ownership-governance-candidate.mjs';
import {createWaiterCallStaffIssuer} from './waiter-call-candidate.mjs';
import {createFloorPushSender,FLOOR_PUSH_HOSTS} from './floor-web-push.mjs';
import {hashCustomerSessionToken} from './customer-session.mjs';
import {createGatewayJwksFetch,createGatewayPasskeyProvider,isStaffAuthPublishableKey,
 createGatewayInvitationProvider,createGatewayRecoveryProvider,createGatewayStaffResendFetch,STAFF_RESEND_HOST}
 from './gateway-jwks-fetch.mjs';
import {createStaffPasskeySession} from './staff-passkey-session.mjs';
import {createStaffDirectoryCapabilityIssuer} from './staff-directory-capability.mjs';
import {createStaffLifecycleDirectoryCapabilityIssuer,createStaffInviteeEmailHasher,normalizeStaffInviteeEmail}
 from './staff-lifecycle-capability.mjs';
import {createStaffInvitationKeyringCandidate} from './staff-invitation-keyring-candidate.mjs';
import {FIRST_ADMIN_BOOTSTRAP_LOGIN} from './staff-lifecycle-coordinator.mjs';
import {STAFF_ENROLLMENT_LOGIN} from './staff-verified-enrollment-candidate.mjs';
import {ROOT_RECOVERY_LOGIN} from './staff-root-recovery-candidate.mjs';
import {ROOT_MAIL_LOGIN} from './staff-root-recovery-mail-candidate.mjs';
import {validateSaboraEgressPolicy} from './sabora-egress-gateway.mjs';
import {PILOT_ACTIVATION_REQUIREMENTS,assertFirstTestActivation} from './pilot-activation-gate.mjs';

const LOGIN=/^[a-z][a-z0-9_]{2,62}$/;
const REF=/^[a-z][a-z0-9_-]{2,63}$/;
const KEY_ID=/^[A-Za-z0-9_-]{8,64}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const RESTAURANT=/^[A-Z0-9_-]{3,32}$/;
const HOST=/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const INTERNAL_HOST=/^[a-z][a-z0-9-]{0,62}$/;
const DATABASE=/^[a-z][a-z0-9_]{0,62}$/;
const RESERVED_LOGIN=/(?:^|_)(?:postgres|service_role|supabase_admin|supabase_auth_admin)(?:_|$)/;
const invalid=()=>Error('operational_activation_manifest_invalid');
const secretFailure=()=>Error('operational_activation_secret_unavailable');
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
 (Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
const exactKeys=(value,required,optional=[])=>plain(value)&&required.every(key=>Object.hasOwn(value,key))&&
 Reflect.ownKeys(value).every(key=>typeof key==='string'&&(required.includes(key)||optional.includes(key)));
const IDENTITY_SIGNERS=['firstAdmin','admin','enrollment','recoveryControl','recoveryWorker'];
const IDENTITY_REFS=['authAdmin','rootAuthEmail','resendApiKey','emailHash','factor','enrollmentCookie',
 'rootRecoveryCookie','rootRecoveryTicket','staffRecoveryCookie','staffRecoveryTicket'];
const IDENTITY_LOGINS=Object.freeze({
 'staff.identityLifecycle.bootstrap.pool':'sabora_staff_root_bootstrap_login',
 'staff.identityLifecycle.firstAdmin.pool':FIRST_ADMIN_BOOTSTRAP_LOGIN,
 'staff.identityLifecycle.admin.pool':'sabora_staff_identity_admin_login',
 'staff.identityLifecycle.enrollment.pool':STAFF_ENROLLMENT_LOGIN,
 'staff.identityLifecycle.invitationDispatch.pool':'sabora_staff_invitation_dispatch_login',
 'staff.rootRecovery.control.pool':ROOT_RECOVERY_LOGIN,
 'staff.rootRecovery.worker.pool':ROOT_MAIL_LOGIN
});

const META=Object.freeze({
 'customer.catalogReaderPool':['sabora_catalog_reader','catalog_read'],
 'customer.registrationPool':['sabora_customer_registration_runtime','customer_registration'],
 'customer.sessionPool':['sabora_customer_session_runtime','customer_session'],
 'customer.flowPool':['sabora_customer_flow_runtime','customer_flow'],
 'tableChange.customerPool':['sabora_f12_customer_runtime','table_change_customer'],
 'tableChange.operationsPool':['sabora_f12_operations_runtime','table_change_staff'],
 'tableChange.confirmationPool':['sabora_b3_confirmation_runtime','order_confirmation'],
 'tableChange.h6ReadPool':['sabora_b3_h6_reader_runtime','customer_economic_read'],
 'tableChange.pendingPool':['sabora_f12_pending_reader_runtime','pending_table_change_read'],
 'staff.pool':['sabora_staff_reader','staff_membership_read'],
 'staff.directory.pool':['sabora_staff_directory_reader','staff_directory_read'],
 'staff.revocation.pool':['sabora_staff_lifecycle_writer','staff_lifecycle_revocation'],
 'h4.operationsPool':['sabora_b3_h4_transition_runtime','kitchen_waiter_operations'],
 'h6.customerPool':['sabora_h6_customer_runtime','h6_customer_economic'],
 'h6.providerPool':['sabora_h6_provider_runtime','payment_provider_ledger'],
 'h6.operationsPool':['sabora_h6_operations_runtime','h6_staff_operations'],
 'h6.closePool':['sabora_h6_account_close_runtime','account_close'],
 'h6.eventPool':['sabora_m2_customer_event_runtime','customer_event_read'],
 'management.tablesPool':['sabora_m3_tables_runtime','management_tables'],
 'management.catalogPool':['sabora_m3_catalog_runtime','management_catalog_finance'],
 'management.ownership.pool':['sabora_ownership_runtime','admin_ownership_governance'],
 'management.communications.adminPool':['sabora_m5_comms_admin_runtime','communications_admin'],
 'management.communications.publicPool':['sabora_m5_comms_public_runtime','communications_public'],
 'waiterCalls.customerPool':['sabora_waiter_call_customer_runtime','waiter_call_customer'],
 'waiterCalls.staffPool':['sabora_waiter_call_staff_runtime','waiter_call_staff'],
 'floorPush.pool':['sabora_floor_push_login','floor_push'],
 ...Object.fromEntries(Object.entries(IDENTITY_LOGINS).map(([path,login])=>[path,[login,login.slice(7,-6)]]))
});
const NOTIFIERS=Object.freeze([
 Object.freeze({poolPath:'tableChange.notificationPool',credentialSlot:'tableChange.operationsPool',usage:'table_change_listen'}),
 Object.freeze({poolPath:'h6.notifierPool',credentialSlot:'h6.operationsPool',usage:'h6_outbox_listen'})
]);

export function describeOperationalSqlContract(features={}){
 const normalized={management:true,ownership:features.ownership===true,
  communications:features.communications===true,waiterCalls:features.waiterCalls===true,
  staffDirectory:features.staffDirectory===true,staffRevocation:features.staffRevocation===true,
  floorPush:features.floorPush===true,rootRecovery:features.staffIdentity===true,
  staffIdentityLifecycle:features.staffIdentity===true};
 const slots=describeM2RuntimeSqlSlots(normalized).map(item=>{
  const meta=META[item.poolPath];
  if(!meta)throw invalid();
  return Object.freeze({poolPath:item.poolPath,loginPath:item.loginPath,
   capabilityRole:meta[0],usage:meta[1],owner:'dba_sabora',custodian:'security_and_dba_sabora',
   tls:'verify_ca_and_hostname',rotation:'new_credential_then_bounded_pool_drain_and_preflight',
   revocation:'revoke_old_login_credential_after_verified_cutover'});
 });
 return Object.freeze({slots:Object.freeze(slots),notifiers:NOTIFIERS,
  capabilityCount:slots.length,notifierCount:NOTIFIERS.length});
}

function assertHttpsOrigin(value,{auth=false}={}){
 let url;
 try{url=new URL(value);}catch{throw invalid();}
 // Only the two approved Sabora PWA origins may use the dedicated 8443
 // port. Auth issuer remains HTTPS on its standard port.
 const dedicatedPort=!auth&&url.port==='8443'&&
  ['sabora.allaiso.com','gestion-sabora.allaiso.com'].includes(url.hostname);
 if(url.protocol!=='https:'||url.username||url.password||(url.port&&!dedicatedPort)||url.search||url.hash||
    (auth?url.pathname!=='/auth/v1':url.pathname!=='/')||!HOST.test(url.hostname)||
    /(?:^|\.)(?:example|invalid|localhost|local)$/.test(url.hostname)||isIP(url.hostname))throw invalid();
 return url;
}

function staffIdentityReferences(identity){
 if(!exactKeys(identity,['rootUserId','resend','signers','secrets','custody'])||!UUID.test(identity.rootUserId??'')||
    !exactKeys(identity.resend,['from','connectPort'])||
    !Number.isSafeInteger(identity.resend.connectPort)||identity.resend.connectPort<1024||identity.resend.connectPort>65535||
    !exactKeys(identity.signers,IDENTITY_SIGNERS)||!exactKeys(identity.secrets,IDENTITY_REFS)||
    !exactKeys(identity.custody,['activeKeyId','keys'])||!KEY_ID.test(identity.custody.activeKeyId??'')||
    !Array.isArray(identity.custody.keys)||identity.custody.keys.length<1||identity.custody.keys.length>32)throw invalid();
 try{if(normalizeStaffInviteeEmail(identity.resend.from)!==identity.resend.from)throw invalid();}catch{throw invalid();}
 const signers=Object.values(identity.signers),keys=identity.custody.keys;
 if(!signers.every(entry=>exactKeys(entry,['keyId','secretRef'])&&KEY_ID.test(entry.keyId??''))||
    !keys.every(entry=>exactKeys(entry,['id','state','secretRef'])&&KEY_ID.test(entry.id??'')&&
     ['active','decrypt_only','disabled'].includes(entry.state))||
    keys.filter(key=>key.state==='active').length!==1||
    !keys.some(key=>key.state==='active'&&key.id===identity.custody.activeKeyId))throw invalid();
 return {refs:[...Object.values(identity.secrets),...signers.map(entry=>entry.secretRef),...keys.map(entry=>entry.secretRef)],
  ids:[...signers.map(entry=>entry.keyId),...keys.map(entry=>entry.id)]};
}

function assertSlot(slot,gatewayHost,production){
 if(!exactKeys(slot,['login','serverName','port','database','mode','passwordRef','caRef'],
  ['connectHost','connectPort']))throw invalid();
 if(!LOGIN.test(slot.login)||RESERVED_LOGIN.test(slot.login)||!HOST.test(slot.serverName)||
    isIP(slot.serverName)||/(?:^|\.)(?:example|invalid|localhost|local)$/.test(slot.serverName)||
    slot.port!==5432||!DATABASE.test(slot.database)||
    !['direct','session_pooler'].includes(slot.mode)||!REF.test(slot.passwordRef)||!REF.test(slot.caRef))throw invalid();
 if(slot.mode==='session_pooler'&&!/\.pooler\.supabase\.com$/.test(slot.serverName))throw invalid();
 if(slot.mode==='direct'&&/\.pooler\.supabase\.com$/.test(slot.serverName))throw invalid();
 const connectHost=slot.connectHost??slot.serverName;
 const connectPort=slot.connectPort??slot.port;
 if((connectHost!==slot.serverName&&!INTERNAL_HOST.test(connectHost))||
    !Number.isSafeInteger(connectPort)||connectPort<1||connectPort>65535)throw invalid();
 if(production&&(connectHost!==gatewayHost||connectPort===slot.port))throw invalid();
 return Object.freeze({...slot,connectHost,connectPort});
}

export function validateOperationalActivationManifest(manifest){
 if(!exactKeys(manifest,['schemaVersion','stage','restaurantCode','listener','origins','auth',
  'features','network','database','signing','activationEvidence'],['activationScope','floorPush','staffIdentity']))throw invalid();
 if(manifest.schemaVersion!==1||!['lab','production'].includes(manifest.stage)||
    !RESTAURANT.test(manifest.restaurantCode)||
    !exactKeys(manifest.listener,['host','port','exposure'])||
    !['127.0.0.1','0.0.0.0'].includes(manifest.listener.host)||
    !Number.isSafeInteger(manifest.listener.port)||manifest.listener.port<1024||manifest.listener.port>65535||
    !['loopback','container_private'].includes(manifest.listener.exposure)||
    (manifest.listener.host==='0.0.0.0'&&manifest.listener.exposure!=='container_private')||
    (manifest.listener.host==='127.0.0.1'&&manifest.listener.exposure!=='loopback'))throw invalid();
 if(!exactKeys(manifest.features,['ownership','communications','waiterCalls'],
   ['staffDirectory','staffRevocation','groupedDispatchWithoutStripe','tableChangeWindow','floorPush','staffIdentity'])||
    Object.values(manifest.features).some(value=>typeof value!=='boolean'))throw invalid();
 if(!exactKeys(manifest.activationEvidence,PILOT_ACTIVATION_REQUIREMENTS)||
    Object.values(manifest.activationEvidence).some(value=>typeof value!=='boolean'))throw invalid();
 if(Object.hasOwn(manifest,'activationScope')){
  if(manifest.stage!=='production')throw invalid();
  try{assertFirstTestActivation(manifest.activationEvidence,manifest.activationScope);}
  catch{throw invalid();}
 }
 if(!exactKeys(manifest.origins,['client','management']))throw invalid();
 const clientOrigin=assertHttpsOrigin(manifest.origins.client);
 const managementOrigin=assertHttpsOrigin(manifest.origins.management);
 if(clientOrigin.origin===managementOrigin.origin||
    ((clientOrigin.port||managementOrigin.port||
      [clientOrigin.hostname,managementOrigin.hostname].some(host=>
       ['sabora.allaiso.com','gestion-sabora.allaiso.com'].includes(host)))&&
     (clientOrigin.origin!=='https://sabora.allaiso.com:8443'||
      managementOrigin.origin!=='https://gestion-sabora.allaiso.com:8443')))throw invalid();
 if(!exactKeys(manifest.auth,['issuer','connectHost','connectPort'],['staffPasskeyPublishableKey'])||
    (Object.hasOwn(manifest.auth,'staffPasskeyPublishableKey')&&
     !isStaffAuthPublishableKey(manifest.auth.staffPasskeyPublishableKey))||!exactKeys(manifest.network,
  ['allowedTlsHosts','egressGatewayHost'])||!Array.isArray(manifest.network.allowedTlsHosts)||
  manifest.network.allowedTlsHosts.length===0||new Set(manifest.network.allowedTlsHosts).size!==
  manifest.network.allowedTlsHosts.length)throw invalid();
 const issuer=assertHttpsOrigin(manifest.auth.issuer,{auth:true});
 const production=manifest.stage==='production';
 if(production&&(manifest.listener.host!=='0.0.0.0'||manifest.listener.port!==4100||
    manifest.listener.exposure!=='container_private'))throw invalid();
 const gatewayHost=manifest.network.egressGatewayHost;
 if((production&&(!INTERNAL_HOST.test(gatewayHost??'')||gatewayHost.includes('.')))||
    (!production&&gatewayHost!==null&&gatewayHost!==undefined&&!INTERNAL_HOST.test(gatewayHost)))throw invalid();
 const floorPush=manifest.floorPush;
 if(manifest.features.floorPush===true){
  if(!production||!manifest.auth.staffPasskeyPublishableKey||!manifest.features.waiterCalls||
     !exactKeys(floorPush,['ports','publicKey','privateKeyRef','subject'])||
     !exactKeys(floorPush.ports,FLOOR_PUSH_HOSTS)||
     FLOOR_PUSH_HOSTS.some(host=>!Number.isSafeInteger(floorPush.ports[host])||
      floorPush.ports[host]<1024||floorPush.ports[host]>65535)||
     new Set(Object.values(floorPush.ports)).size!==FLOOR_PUSH_HOSTS.length||
     typeof floorPush.publicKey!=='string'||!/^[A-Za-z0-9_-]{87}$/.test(floorPush.publicKey)||
     !REF.test(floorPush.privateKeyRef??'')||!/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/.test(floorPush.subject??''))throw invalid();
 }else if(Object.hasOwn(manifest,'floorPush'))throw invalid();
 const staffIdentity=manifest.staffIdentity;
 let identityReferences;
 if(manifest.features.staffIdentity===true){
  if(!production||!manifest.auth.staffPasskeyPublishableKey||!manifest.features.staffDirectory||
     !manifest.features.ownership||manifest.features.staffRevocation)throw invalid();
  identityReferences=staffIdentityReferences(staffIdentity);
 }else if(Object.hasOwn(manifest,'staffIdentity'))throw invalid();
 if(typeof manifest.auth.connectHost!=='string'||
    !(HOST.test(manifest.auth.connectHost)||INTERNAL_HOST.test(manifest.auth.connectHost))||
    !Number.isSafeInteger(manifest.auth.connectPort)||manifest.auth.connectPort<1||
    manifest.auth.connectPort>65535||
    (production&&(manifest.auth.connectHost!==gatewayHost||manifest.auth.connectPort===443))||
    (!production&&(manifest.auth.connectHost!==issuer.hostname||manifest.auth.connectPort!==443)))throw invalid();
 const contract=describeOperationalSqlContract(manifest.features);
 if(!exactKeys(manifest.database,['slots','notifiers'])||!plain(manifest.database.slots)||
    !plain(manifest.database.notifiers))throw invalid();
 const required=contract.slots.map(item=>item.poolPath);
 if(Reflect.ownKeys(manifest.database.slots).length!==required.length||
    required.some(path=>!Object.hasOwn(manifest.database.slots,path)))throw invalid();
 const slots={};
 for(const path of required)slots[path]=assertSlot(manifest.database.slots[path],gatewayHost,production);
 if(staffIdentity&&Object.entries(IDENTITY_LOGINS).some(([path,login])=>slots[path].login!==login))throw invalid();
 // Reject a mismatched pooler tenant before reading credentials or opening sockets.
 for(const slot of Object.values(slots))sqlConnectionUser(slot,manifest);
 const logins=Object.values(slots).map(item=>item.login);
 const passwordRefs=Object.values(slots).map(item=>item.passwordRef);
 if(new Set(logins).size!==logins.length||new Set(passwordRefs).size!==passwordRefs.length)throw invalid();
 const notifierKeys=NOTIFIERS.map(item=>item.poolPath);
 if(Reflect.ownKeys(manifest.database.notifiers).length!==notifierKeys.length||
    notifierKeys.some(path=>manifest.database.notifiers[path]?.credentialSlot!==
      NOTIFIERS.find(item=>item.poolPath===path).credentialSlot||
      manifest.database.notifiers[path]?.dedicatedPool!==true))throw invalid();
 const signingRefs=['capabilitySecretRef','customerSecretRef','qrSecretRef'];
 const keyFields=['keyId'];
 if(manifest.features.staffDirectory){
  if(!manifest.auth.staffPasskeyPublishableKey)throw invalid();
  signingRefs.push('staffDirectorySecretRef');
  keyFields.push('staffDirectoryKeyId');
 }
 if(manifest.features.staffRevocation){
  signingRefs.push('staffRevocationSecretRef');
  keyFields.push('staffRevocationKeyId');
 }
 const signingValues=signingRefs.map(key=>manifest.signing?.[key]);
 const keyIds=keyFields.map(key=>manifest.signing?.[key]);
 if(!exactKeys(manifest.signing,[...keyFields,...signingRefs])||
    !keyIds.every(value=>typeof value==='string'&&KEY_ID.test(value))||
    new Set(keyIds).size!==keyIds.length||
    !signingValues.every(value=>REF.test(value))||
    new Set([...signingValues,...passwordRefs]).size!==signingValues.length+passwordRefs.length)
  throw invalid();
 if(floorPush&&[...signingValues,...passwordRefs,...Object.values(slots).map(slot=>slot.caRef)]
   .includes(floorPush.privateKeyRef))throw invalid();
 if(identityReferences){
  const blocked=new Set([...signingValues,...passwordRefs,...Object.values(slots).map(slot=>slot.caRef),floorPush?.privateKeyRef]);
  const {refs,ids}=identityReferences;
  if(refs.some(ref=>!REF.test(ref??'')||blocked.has(ref))||refs.length!==new Set(refs).size||
     new Set([...keyIds,...ids]).size!==keyIds.length+ids.length)throw invalid();
 }
 const requiredHosts=[...new Set([issuer.hostname,...Object.values(slots).map(item=>item.serverName),
  ...(floorPush?FLOOR_PUSH_HOSTS:[]),...(staffIdentity?[STAFF_RESEND_HOST]:[])])].sort();
 const allowed=[...manifest.network.allowedTlsHosts].sort();
 if(requiredHosts.length!==allowed.length||requiredHosts.some((host,index)=>host!==allowed[index])||
    allowed.some(host=>!HOST.test(host)||isIP(host)))throw invalid();
 return Object.freeze({manifest:Object.freeze({...manifest,
   database:Object.freeze({slots:Object.freeze(slots),notifiers:manifest.database.notifiers})}),
  contract,summary:Object.freeze({schemaVersion:1,stage:manifest.stage,
   capabilityCount:contract.capabilityCount,notifierCount:contract.notifierCount,
   slots:Object.freeze(required),tlsHostCount:allowed.length})});
}

// The API and the gateway consume separately mounted configuration files.
// Both must describe precisely the SAME outbound connections before any
// credentials are loaded or network listeners are opened. Every app identity
// may reuse one gateway port for a shared PostgreSQL server, but no additional
// destination or mismatched protocol is allowed.
export function validateOperationalEgressBinding(manifest,policy){
 const validated=validateOperationalActivationManifest(manifest);
 if(validated.summary.stage!=='production')throw invalid();
 let gateway;
 try{gateway=validateSaboraEgressPolicy(policy);}catch{throw invalid();}
 const expected=new Map();
 const include=(listenPort,host,port,protocol)=>{
  const item={listenPort,host,port,protocol};
  const previous=expected.get(listenPort);
  if(previous&&(previous.host!==host||previous.port!==port||
     previous.protocol!==protocol))throw invalid();
  expected.set(listenPort,item);
 };
 for(const item of validated.contract.slots){
  const slot=validated.manifest.database.slots[item.poolPath];
  include(slot.connectPort,slot.serverName,slot.port,'postgres_tls');
 }
 const issuer=new URL(validated.manifest.auth.issuer);
 include(validated.manifest.auth.connectPort,issuer.hostname,443,'tls');
 if(validated.manifest.floorPush)for(const host of FLOOR_PUSH_HOSTS)
  include(validated.manifest.floorPush.ports[host],host,443,'tls');
 if(validated.manifest.staffIdentity)
  include(validated.manifest.staffIdentity.resend.connectPort,STAFF_RESEND_HOST,443,'tls');
 if(gateway.targets.length!==expected.size)throw invalid();
 for(const target of gateway.targets){
  const item=expected.get(target.listenPort);
  if(!item||target.host!==item.host||target.port!==item.port||
     target.protocol!==item.protocol)throw invalid();
 }
 return Object.freeze({targetCount:expected.size,
  capabilityCount:validated.summary.capabilityCount,
  notifierCount:validated.summary.notifierCount});
}

// Supavisor's shared session pooler requires <role>.<project-ref> on the wire.
// Keep the unsuffixed PostgreSQL role in the manifest and HMAC capability claims.
const SUPABASE_PROJECT_REF='byhvmumqivmunkmomhup';
function sqlConnectionUser(slot,manifest){
 if(slot.mode==='direct')return slot.login;
 if(slot.mode!=='session_pooler')throw invalid();
 const issuerHost=new URL(manifest.auth.issuer).hostname;
 const suffix='.supabase.co';
 const projectRef=issuerHost.endsWith(suffix)?issuerHost.slice(0,-suffix.length):'';
 if(!/^[a-z][a-z0-9]{2,62}$/.test(projectRef)||
    (manifest.stage==='production'&&projectRef!==SUPABASE_PROJECT_REF))throw invalid();
 return slot.login+'.'+projectRef;
}

function setPath(target,path,value){
 const parts=path.split('.');let current=target;
 for(const key of parts.slice(0,-1))current=current[key]??={};
 current[parts.at(-1)]=value;
}

function disabledPayments(){
 const denied=async()=>{throw Error('operational_payment_provider_not_enabled');};
 return Object.freeze({authorize:denied,capture:denied,release:denied,refund:denied,retrieve:denied});
}

async function materializeStaffIdentity({config,staff,readSecret,staffSigningValues,passkey}){
 const identity=config.staffIdentity,origin=config.origins.management;
 const readDistinct=async ref=>{
  const value=await readSecret(ref);
  if(isUnsafeProductionSecret(value)||staffSigningValues.has(value))throw secretFailure();
  staffSigningValues.add(value);
  return value;
 };
 const readKey=async ref=>{
  const value=await readDistinct(ref);
  const key=Buffer.from(value,'base64url');
  if(key.length!==32||key.toString('base64url')!==value)throw secretFailure();
  return key;
 };
 const signing=Object.fromEntries(await Promise.all(IDENTITY_SIGNERS.map(async name=>{
  const {keyId,secretRef}=identity.signers[name];
  return [name,{keyId,secret:await readKey(secretRef)}];
 })));
 const secret=name=>readKey(identity.secrets[name]);
 const [authAdmin,rootAuthEmail,resendApiKey,emailHashSecret,factorSecret,enrollmentCookie,
  rootRecoveryCookie,rootRecoveryTicket,staffRecoveryCookie,staffRecoveryTicket]=await Promise.all([
  readDistinct(identity.secrets.authAdmin),readDistinct(identity.secrets.rootAuthEmail),readDistinct(identity.secrets.resendApiKey),
  secret('emailHash'),secret('factor'),secret('enrollmentCookie'),secret('rootRecoveryCookie'),secret('rootRecoveryTicket'),
  secret('staffRecoveryCookie'),secret('staffRecoveryTicket')
 ]);
 if(normalizeStaffInviteeEmail(rootAuthEmail)!==rootAuthEmail||!/^re_[A-Za-z0-9_-]{10,150}$/.test(resendApiKey))throw secretFailure();
 const {activeKeyId,keys}=identity.custody;
 const custody=await Promise.all(keys.map(async ({id,state,secretRef})=>({id,state,key:await readKey(secretRef)})));
 const authConfig={...config.auth,managementOrigin:origin,secretKey:authAdmin,publishableKey:config.auth.staffPasskeyPublishableKey};
 const invitation=createGatewayInvitationProvider(authConfig);
 const providerFor=({subjectId,email})=>createGatewayRecoveryProvider({...authConfig,subjectId,email});
 const resend={managementOrigin:origin,from:identity.resend.from,apiKey:resendApiKey,
  fetchImpl:createGatewayStaffResendFetch({connectHost:config.network.egressGatewayHost,connectPort:identity.resend.connectPort})};
 const keyring=createStaffInvitationKeyringCandidate({activeKeyId,keys:custody});
 for(const entry of custody)entry.key.fill(0);
 const lifecycle=staff.identityLifecycle,recovery=staff.rootRecovery;
 Object.assign(lifecycle.bootstrap,{expectedUserId:identity.rootUserId,
  provider:providerFor({subjectId:identity.rootUserId,email:rootAuthEmail})});
 for(const name of ['firstAdmin','admin','enrollment'])Object.assign(lifecycle[name],signing[name]);
 Object.assign(lifecycle.enrollment,{cookieSecret:enrollmentCookie,provider:invitation.provider,
  exchangeInvitation:invitation.exchangeInvitation});
 Object.assign(lifecycle.invitationDispatch,{resend,createInvitationProof:invitation.createInvitationProof});
 Object.assign(lifecycle,{keyring,emailHashSecret});
 for(const [name,source] of [['control','recoveryControl'],['worker','recoveryWorker']]){
  const {keyId,secret:signingSecret}=signing[source];
  Object.assign(recovery[name],{keyId,signingSecret});
 }
 Object.assign(recovery,{factorSecret,keyring,resend,passkey,
  hashInviteeEmail:createStaffInviteeEmailHasher({secret:emailHashSecret}),
  async getRootUserId(){
   const {rows}=await staff.pool.query("SELECT user_id FROM sabora.staff_members WHERE user_id=$1 AND role='root' AND state='active'",
    [identity.rootUserId]);
   return rows[0]?.user_id??null;
  },
  staffRecovery:{providerFor,httpSecret:staffRecoveryCookie,ticketSecret:staffRecoveryTicket},
  publicRecovery:{providerForRoot:({subjectId})=>providerFor({subjectId,email:rootAuthEmail}),
   httpSecret:rootRecoveryCookie,ticketSecret:rootRecoveryTicket}
 });
 return keyring;
}

export async function materializeOperationalM3Options({manifest,Pool,resolveSecret,
 fetchImpl,observability=null,observeFailure=()=>{}}={}){
 if(typeof Pool!=='function'||typeof resolveSecret!=='function'||
    (fetchImpl!==undefined&&typeof fetchImpl!=='function')||
    typeof observeFailure!=='function')throw invalid();
 const validated=validateOperationalActivationManifest(manifest);
 const config=validated.manifest;
 const values=new Map();
 const readSecret=async ref=>{
  if(values.has(ref))return values.get(ref);
  let value;
  try{value=await resolveSecret(ref);}catch{throw secretFailure();}
  if(typeof value!=='string'||value.length<16||value.length>16384||value.includes('\0'))throw secretFailure();
  values.set(ref,value);return value;
 };
 const pools=[];
 const poolBySlot=new Map();
 const options={};
 let identityKeyring;
 const close=(()=>{let promise=null;return ()=>{
  if(!promise){identityKeyring?.close();promise=Promise.allSettled([...pools].reverse().map(pool=>pool.end())).then(results=>{
   if(results.some(result=>result.status==='rejected'))throw Error('operational_pool_close_failed');
  });}
  return promise;
 };})();
 try{
  for(const item of validated.contract.slots){
   const slot=config.database.slots[item.poolPath];
   const [password,ca]=await Promise.all([readSecret(slot.passwordRef),readSecret(slot.caRef)]);
   if(password!==password.trim()||/[\r\n]/.test(password)||
      (config.stage==='production'&&isUnsafeProductionSecret(password)))throw secretFailure();
   try{new X509Certificate(ca);}catch{throw secretFailure();}
   const pool=new Pool({host:slot.connectHost,port:slot.connectPort,database:slot.database,
    user:sqlConnectionUser(slot,config),password,ssl:{ca,rejectUnauthorized:true,servername:slot.serverName},
    max:item.poolPath.endsWith('operationsPool')?5:3,min:0,
    idleTimeoutMillis:10_000,connectionTimeoutMillis:5_000,
    statement_timeout:15_000,query_timeout:20_000,allowExitOnIdle:false,
    application_name:'sabora_'+item.usage});
   if(!pool||typeof pool.connect!=='function'||typeof pool.end!=='function')throw invalid();
   pools.push(pool);poolBySlot.set(item.poolPath,pool);
   setPath(options,item.poolPath,pool);setPath(options,item.loginPath,slot.login);
  }
  for(const notifier of NOTIFIERS){
   const source=config.database.slots[notifier.credentialSlot];
   const [password,ca]=await Promise.all([readSecret(source.passwordRef),readSecret(source.caRef)]);
   const pool=new Pool({host:source.connectHost,port:source.connectPort,database:source.database,
    user:sqlConnectionUser(source,config),password,ssl:{ca,rejectUnauthorized:true,servername:source.serverName},
    max:1,min:0,idleTimeoutMillis:10_000,connectionTimeoutMillis:5_000,
    statement_timeout:15_000,query_timeout:20_000,allowExitOnIdle:false,
    application_name:'sabora_'+notifier.usage});
   if(!pool||pool===poolBySlot.get(notifier.credentialSlot)||
      typeof pool.connect!=='function'||typeof pool.end!=='function')throw invalid();
   pools.push(pool);setPath(options,notifier.poolPath,pool);
  }
  const [capabilityValue,customerSecret,qrSecret]=await Promise.all([
   readSecret(config.signing.capabilitySecretRef),readSecret(config.signing.customerSecretRef),
   readSecret(config.signing.qrSecretRef)]);
  const capabilitySecret=Buffer.from(capabilityValue,'utf8');
  if([capabilityValue,customerSecret,qrSecret].some(value=>value!==value.trim()||/[\r\n]/.test(value))||
     (config.stage==='production'&&[capabilityValue,customerSecret,qrSecret]
      .some(value=>isUnsafeProductionSecret(value)))||
     capabilitySecret.byteLength<32||capabilitySecret.byteLength>64||
     Buffer.byteLength(customerSecret)<32||Buffer.byteLength(qrSecret)<32)throw secretFailure();
  const login=path=>config.database.slots[path].login;
  options.customer.allowedOrigin=config.origins.client;
  options.customer.secretKey=customerSecret;
  options.tableChange.hashSession=hashCustomerSessionToken;
  options.staff.issuer=config.auth.issuer;
  const trustedFetch=fetchImpl??createGatewayJwksFetch({issuer:config.auth.issuer,
   connectHost:config.auth.connectHost,connectPort:config.auth.connectPort});
  options.staff.getTrustedKeys=createSupabaseJwksProvider({issuer:config.auth.issuer,
   fetchImpl:trustedFetch});
  let passkey;
  if(config.auth.staffPasskeyPublishableKey){
   passkey={
    origin:config.origins.management,issuer:config.auth.issuer,
    getTrustedKeys:options.staff.getTrustedKeys,secret:capabilitySecret,
    provider:createGatewayPasskeyProvider({issuer:config.auth.issuer,
     connectHost:config.auth.connectHost,connectPort:config.auth.connectPort,
     publishableKey:config.auth.staffPasskeyPublishableKey})
   };
   if(!config.staffIdentity)options.staff.passkey=createStaffPasskeySession(passkey);
  }
  options.staff.requirePasskey=config.stage==='production';
  const staffSigningValues=new Set([capabilityValue,customerSecret,qrSecret]);
  for(const [feature,name,issuer] of [
   ['staffDirectory','directory',createStaffDirectoryCapabilityIssuer],
   ['staffRevocation','revocation',createStaffLifecycleDirectoryCapabilityIssuer]
  ]){
   if(!config.features[feature])continue;
   const value=await readSecret(config.signing[feature+'SecretRef']);
   if(value!==value.trim()||/[\r\n]/.test(value)||
      staffSigningValues.has(value)||
      (config.stage==='production'&&isUnsafeProductionSecret(value)))throw secretFailure();
   staffSigningValues.add(value);
   options.staff[name].issueCapability=issuer({
    keyId:config.signing[feature+'KeyId'],secret:Buffer.from(value,'utf8'),
    databaseRole:login('staff.'+name+'.pool')
   });
  }
  options.h4.issueTransitionCapability=createOrderOperationCapabilityIssuer({
   keyId:config.signing.keyId,secret:capabilitySecret,databaseRole:login('h4.operationsPool')});
  options.h4.issueReadCapability=createOrderOperationReadCapabilityIssuer({
   keyId:config.signing.keyId,secret:capabilitySecret,databaseRole:login('h4.operationsPool')});
  options.h6.stripe=disabledPayments();
  options.h6.issueStaffCapability=createH6StaffCapabilityIssuer({
   keyId:config.signing.keyId,secret:capabilitySecret,databaseRole:login('h6.operationsPool')});
  options.h6.issueCloseCapability=createH6StaffCapabilityIssuer({
   keyId:config.signing.keyId,secret:capabilitySecret,databaseRole:login('h6.closePool')});
  options.management.issueTablesCapability=createM3ManagementCapabilityIssuer({
   keyId:config.signing.keyId,secret:capabilitySecret,databaseRole:login('management.tablesPool')});
  options.management.issueCatalogCapability=createM3ManagementCapabilityIssuer({
   keyId:config.signing.keyId,secret:capabilitySecret,databaseRole:login('management.catalogPool')});
  options.management.dashboardTimeZone='Europe/Madrid';
  options.management.tableChangeWindow=config.features.tableChangeWindow===true;
  options.management.qr={secret:qrSecret,origin:config.origins.client,
   restaurantCode:config.restaurantCode};
  if(config.features.ownership){
   options.management.ownership.issueCapability=createOwnershipCapabilityIssuer({
    keyId:config.signing.keyId,secret:capabilitySecret,
    databaseRole:login('management.ownership.pool')});
  }
  if(config.features.communications){
   options.management.communications.issueCapability=createM3ManagementCapabilityIssuer({
    keyId:config.signing.keyId,secret:capabilitySecret,
    databaseRole:login('management.communications.adminPool')});
  }
  if(config.features.waiterCalls){
   options.waiterCalls.issueStaffCapability=createWaiterCallStaffIssuer({
    keyId:config.signing.keyId,secret:capabilitySecret,
    databaseRole:login('waiterCalls.staffPool')});
  }
  if(config.floorPush){
   const {ports,publicKey,privateKeyRef,subject}=config.floorPush;
   const privateKey=await readSecret(privateKeyRef);
   options.floorPush.origin=config.origins.management;
   options.floorPush.publicKey=publicKey;
   options.floorPush.send=createFloorPushSender({connectHost:config.network.egressGatewayHost,
    ports,vapid:{publicKey,privateKey,subject}});
   staffSigningValues.add(privateKey);
  }
  if(config.staffIdentity)identityKeyring=await materializeStaffIdentity({config,staff:options.staff,readSecret,staffSigningValues,passkey});
  options.dispatchWithoutStripe=config.features.groupedDispatchWithoutStripe===true;
  options.enableDeferredDispatch=options.dispatchWithoutStripe;
  options.requireTrustedKeysOnReadiness=true;
  options.observability=observability;
  options.observeFailure=observeFailure;
  return Object.freeze({options,listener:config.listener,summary:validated.summary,close});
 }catch(error){
  try{await close();}catch{}
  if(error?.message==='operational_activation_manifest_invalid'||
     error?.message==='operational_activation_secret_unavailable')throw error;
  throw secretFailure();
 }
}
