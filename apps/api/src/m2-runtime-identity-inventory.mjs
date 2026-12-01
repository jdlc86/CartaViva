// Candidate H3-H6/M3 SQL identity contract for explicit dependency injection.
// This module never opens sockets, reads secrets or generates physical LOGINs.
// It is intentionally sourced from the pool/expectedLogin pairs assembled by
// createM2RestaurantCandidate. SQL capability preflights remain mandatory.
const CORE = Object.freeze([
 ['customer.catalogReaderPool','customer.expectedCatalogLogin'],
 ['customer.registrationPool','customer.expectedRegistrationLogin'],
 ['customer.sessionPool','customer.expectedSessionLogin'],
 ['customer.flowPool','customer.expectedFlowLogin'],
 ['tableChange.customerPool','tableChange.expectedCustomerLogin'],
 ['tableChange.operationsPool','tableChange.expectedOperationsLogin'],
 ['tableChange.confirmationPool','tableChange.expectedConfirmationLogin'],
 ['tableChange.h6ReadPool','tableChange.expectedH6ReadLogin'],
 ['tableChange.pendingPool','tableChange.expectedPendingLogin'],
 ['staff.pool','staff.expectedLogin'],
 ['h4.operationsPool','h4.expectedOperationsLogin'],
 ['h6.customerPool','h6.expectedCustomerLogin'],
 ['h6.providerPool','h6.expectedProviderLogin'],
 ['h6.operationsPool','h6.expectedOperationsLogin'],
 ['h6.closePool','h6.expectedCloseLogin'],
 ['h6.eventPool','h6.expectedEventLogin']
]);
const MANAGEMENT = Object.freeze([
 ['management.tablesPool','management.expectedTablesLogin'],
 ['management.catalogPool','management.expectedCatalogLogin']
]);
const OWNERSHIP = Object.freeze([
 ['management.ownership.pool','management.ownership.expectedLogin']
]);
const COMMUNICATIONS = Object.freeze([
 ['management.communications.adminPool','management.communications.expectedAdminLogin'],
 ['management.communications.publicPool','management.communications.expectedPublicLogin']
]);
const WAITER_CALLS = Object.freeze([
 ['waiterCalls.customerPool','waiterCalls.expectedCustomerLogin'],
 ['waiterCalls.staffPool','waiterCalls.expectedStaffLogin']
]);
const FLOOR_PUSH = Object.freeze([['floorPush.pool','floorPush.expectedLogin']]);
const STAFF_DIRECTORY = Object.freeze([
 ['staff.directory.pool','staff.directory.expectedLogin']
]);
const STAFF_REVOCATION = Object.freeze([
 ['staff.revocation.pool','staff.revocation.expectedLogin']
]);
const ROOT_RECOVERY = Object.freeze([
 ['staff.rootRecovery.control.pool','staff.rootRecovery.control.expectedLogin'],
 ['staff.rootRecovery.worker.pool','staff.rootRecovery.worker.expectedLogin']
]);
const STAFF_IDENTITY_LIFECYCLE=Object.freeze(
 ['bootstrap','firstAdmin','admin','enrollment','invitationDispatch'].map(name=>
  ['staff.identityLifecycle.'+name+'.pool','staff.identityLifecycle.'+name+'.expectedLogin']));
const LOGIN = /^[a-z][a-z0-9_]{0,62}$/;
const invalid = () => Error('m2_restaurant_candidate_isolation_required');

const read = (object,path) =>
 path.split('.').reduce((value,key)=>value?.[key],object);

export function describeM2RuntimeSqlSlots({
 management=true,ownership=false,communications=false,waiterCalls=false,staffDirectory=false,
 staffRevocation=false,rootRecovery=false,staffIdentityLifecycle=false,floorPush=false
}={}){
 if(typeof management!=='boolean'||typeof ownership!=='boolean'||
    typeof communications!=='boolean'||typeof waiterCalls!=='boolean'||typeof staffDirectory!=='boolean'||
    typeof staffRevocation!=='boolean'||typeof rootRecovery!=='boolean'||(rootRecovery&&!ownership)||
    typeof floorPush!=='boolean'||(floorPush&&!waiterCalls)||
    typeof staffIdentityLifecycle!=='boolean'||(staffIdentityLifecycle&&(!rootRecovery||!staffDirectory||staffRevocation))||
    (staffRevocation&&(!ownership||!staffDirectory))||
    (!management&&(ownership||communications)))throw invalid();
 const groups=[...CORE,...(management?MANAGEMENT:[]),
  ...(ownership?OWNERSHIP:[]),...(communications?COMMUNICATIONS:[]),
  ...(waiterCalls?WAITER_CALLS:[]),...(floorPush?FLOOR_PUSH:[]),...(staffDirectory?STAFF_DIRECTORY:[]),
  ...(staffRevocation?STAFF_REVOCATION:[]),...(rootRecovery?ROOT_RECOVERY:[]),
  ...(staffIdentityLifecycle?STAFF_IDENTITY_LIFECYCLE:[])];
 return Object.freeze(groups.map(([poolPath,loginPath]) =>
  Object.freeze({poolPath,loginPath})));
}
function duplicateIdentity(left,right){
 if(left.pool===right.pool)return true;
 const x=left.pool.options??{},y=right.pool.options??{};
 return Boolean((x.user&&x.user===y.user)||
  (x.connectionString&&x.connectionString===y.connectionString));
}
export function validateM2RuntimeSqlIdentities(options={}){
 if(!options||typeof options!=='object'||Array.isArray(options))throw invalid();
 const management=options.management!=null;
 const ownership=management&&options.management.ownership!=null;
 const communications=management&&options.management.communications!=null;
 const waiterCalls=options.waiterCalls!=null;
 const requirements=describeM2RuntimeSqlSlots({
  management,ownership,communications,waiterCalls,staffDirectory:options.staff?.directory!=null,
  staffRevocation:options.staff?.revocation!=null,rootRecovery:options.staff?.rootRecovery!=null,
  staffIdentityLifecycle:options.staff?.identityLifecycle!=null,floorPush:options.floorPush!=null
 });
 const entries=[];
 for(const spec of requirements){
  const pool=read(options,spec.poolPath);
  const login=read(options,spec.loginPath);
  if(!pool||typeof pool.connect!=='function'||typeof login!=='string'||!LOGIN.test(login))throw invalid();
  const entry={pool,login};
  if(entries.some(existing=>existing.login===login||duplicateIdentity(existing,entry)))
   throw invalid();
  entries.push(entry);
 }
 // Notifiers hold dedicated LISTEN connections, not extra data capabilities.
 // They must exist; the live SQL privileges/ownership are checked separately.
 for(const path of ['tableChange.notificationPool','h6.notifierPool']){
  const pool=read(options,path);
  if(!pool||typeof pool.connect!=='function')throw invalid();
 }
 // Only slot names and counts may be returned. Never echo LOGINs, passwords,
 // DSNs, pool options, target hosts, or other injected configuration.
 return Object.freeze({
  capabilityCount:requirements.length,
  notifierCount:2,
  slots:Object.freeze(requirements.map(item=>item.poolPath))
 });
}

// Shared static capability metadata; no dependency on API runtime or packages.
export const M2_SQL_CAPABILITY_META=Object.freeze(Object.fromEntries(Object.entries({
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
}).map(([path,meta])=>[path,Object.freeze(meta)])));

export function describeHistoricalS51SqlContract(){
 return Object.freeze(describeM2RuntimeSqlSlots({ownership:true,communications:true,waiterCalls:true}).map(slot=>
  Object.freeze({...slot,capabilityRole:M2_SQL_CAPABILITY_META[slot.poolPath][0]})));
}
