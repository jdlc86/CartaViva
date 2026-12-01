// Pure migration contract. Callers supply independently reviewed inventory and
// evidence. This module has no CLI, filesystem, database or credentials.
import {createHash} from 'node:crypto';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const stop=reason=>{throw Error('sabora_migration_contract_stop:'+reason);};
const namePattern=/^[0-9]{14}_[A-Za-z0-9_-]+\.sql$/;
const ledgerRow=({version,name,sha256})=>({version,name,sha256,application_count:1});

export function migrationInventorySha256(inventory){
 if(!Array.isArray(inventory)||!inventory.length)stop('inventory_required');
 let previous='';
 const entries=Array.from(inventory,entry=>{
  if(!entry||typeof entry.name!=='string'||!namePattern.test(entry.name)||
   entry.version!==entry.name.slice(0,14)||entry.version<=previous||
   Object.keys(entry).length!==4||!hash(entry.sha256)||!Number.isSafeInteger(entry.bytes)||entry.bytes<1)
   stop('inventory_invalid');
  const {version,name,sha256,bytes}=entry;
  previous=version;
  return {version,name,sha256,bytes};
 });
 return digest(JSON.stringify(entries));
}

export function migrationBaselineSha256(inventory,count){
 if(!Number.isInteger(count)||count<0||count>inventory.length)stop('baseline_count');
 return digest(JSON.stringify(count===0?null:inventory.slice(0,count).map(ledgerRow)));
}

export function matchesMigrationLedger(observed,expected){
 return Array.isArray(observed)&&observed.length===expected.length&&expected.every((entry,index)=>{
  const row=observed[index],columns=Object.entries(entry);
  return row!==null&&typeof row==='object'&&!Array.isArray(row)&&
   Object.keys(row).length===columns.length&&columns.every(([key,value])=>
    Object.hasOwn(row,key)&&row[key]===value);
 });
}

// Plan a new batch only from the independently approved baseline. Head/count
// alone cannot turn past commits, a missing receipt or an intent into approval.
export function planMigrationBatch({sourceSha,approval,inventory,observedLedger,hasUnresolvedAttempt}){
 const {sourceSha:approvedSha,manifestSha256,baselineCount,baselineSha256}=approval??{};
 if(typeof sourceSha!=='string'||!(/^[a-f0-9]{40}$/).test(sourceSha)||approvedSha!==sourceSha||
   manifestSha256!==migrationInventorySha256(inventory)||
   baselineSha256!==migrationBaselineSha256(inventory,baselineCount)||
   typeof hasUnresolvedAttempt!=='boolean')stop('plan_subject_mismatch');
 const target=inventory.map(ledgerRow);
 const observedCount=observedLedger===null?0:Array.isArray(observedLedger)?observedLedger.length:null;
 let state='divergent-stop';
 if(observedLedger===null||observedCount>0&&observedCount<=target.length&&
   matchesMigrationLedger(observedLedger,target.slice(0,observedCount))){
  if(observedCount===baselineCount){
   state=hasUnresolvedAttempt?'uncertain-stop':baselineCount===target.length?'no-changes':'plan-ready';
  }else if(observedCount>baselineCount){
   state=observedCount===target.length?'complete-receipt-required':'partial-stop';
  }
 }
 return Object.freeze({sourceSha,manifestSha256,baselineSha256,baselineCount,observedCount,state,
  pendingVersions:Object.freeze(state==='plan-ready'?target.slice(baselineCount).map(row=>row.version):[]),
  executionAuthorized:false});
}

// This verifies the framing of trusted reviewed bytes. It is not a parser
// that can grant SQL admission. Domain-specific guards remain with callers.
export function reviewedMigrationFrame(entry,bytes,{caseSensitive=false,reject=stop}={}){
 if(!Buffer.isBuffer(bytes)||bytes.length!==entry?.bytes||digest(bytes)!==entry.sha256){
  reject('reviewed_bytes_changed');
 }
 const sql=bytes.toString('utf8');
 const flags=caseSensitive?'gm':'gim';
 const begins=[...sql.matchAll(new RegExp('^BEGIN;[ \\t]*\\r?$',flags))];
 const commits=[...sql.matchAll(new RegExp('^COMMIT;[ \\t]*\\r?$',flags))];
 const uncommented=value=>value.replace(/--[^\n]*(?:\n|$)/g,'').trim();
 if(!Buffer.from(sql,'utf8').equals(bytes)||/^\s*\\/m.test(sql)||
  begins.length!==1||commits.length!==1||begins[0].index>=commits[0].index||
  uncommented(sql.slice(0,begins[0].index))||
  uncommented(sql.slice(commits[0].index+commits[0][0].length))){
  reject('reviewed_transaction_shape');
 }
 return {sql,cut:begins[0].index+begins[0][0].length,commit:commits[0].index};
}

export function renderMigrationTransaction({sql,cut,commit},{beginGuard='',commitGuard='',afterCommit=''}={}){
 return sql.slice(0,cut)+'\n'+beginGuard+sql.slice(cut,commit)+'\n'+commitGuard+
  sql.slice(commit)+'\n'+afterCommit;
}

// One session lock across commits and across both historical adapters.
export function migrationSessionLockGuard(stopCode){
 if(typeof stopCode!=='string'||!/^sabora_[a-z0-9_]+$/.test(stopCode))stop('lock_stop_code');
 return "IF NOT pg_catalog.pg_try_advisory_lock(513046,1) THEN RAISE EXCEPTION '"+stopCode+"'; END IF;";
}
