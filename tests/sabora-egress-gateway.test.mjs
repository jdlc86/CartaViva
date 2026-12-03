import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import tls from 'node:tls';
import {createSaboraEgressGateway,extractTlsServerName,isForbiddenEgressAddress,
 validateSaboraEgressPolicy}
 from '../apps/api/src/sabora-egress-gateway.mjs';

const policy=()=>({schemaVersion:1,bindHost:'0.0.0.0',targets:[
 {id:'database_main',listenPort:15432,host:'db.project.supabase.co',port:5432,protocol:'postgres_tls'},
 {id:'auth_jwks',listenPort:15443,host:'project.supabase.co',port:443,protocol:'tls'},
]});

test('egress policy is an exact allowlist without literal/private/shared destinations',()=>{
 assert.equal(validateSaboraEgressPolicy(policy()).targets.length,2);
 const mutations=[
  value=>{value.targets[1].listenPort=15432;},
  value=>{value.targets[0].host='127.0.0.1';},
  value=>{value.targets[0].host='db.example';},
  value=>{value.targets[0].extra=true;},
  value=>{value.bindHost='127.0.0.1';},
 ];
 for(const mutate of mutations){const value=policy();mutate(value);
  assert.throws(()=>validateSaboraEgressPolicy(value),/sabora_egress_policy_invalid/);}
});

test('binary IPv6 policy denies every special route spelling and permits global unicast',()=>{
 for(const address of [
  '::','::1','0:0:0:0:0:ffff:0a00:0001','::ffff:127.0.0.1',
  '::ffff:192.168.1.1','64:ff9b::0808:0808','64:ff9b:1::1','100::1',
  '2001::1','2001:db8::1','2002:c000:0201::','3fff::1','5f00::1',
  'fc00::1','fdff:ffff::1','fe80::1','ff02::1','4000::1'
 ])assert.equal(isForbiddenEgressAddress(address),true,address);
 for(const address of [
  '::ffff:8.8.8.8','2606:4700:4700::1111',
  '2a00:1450:4001:0810:0000:0000:0000:200e'
 ])assert.equal(isForbiddenEgressAddress(address),false,address);
});

async function freePort(){
 const server=net.createServer();
 await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',error=>error?reject(error):resolve()));
 const port=server.address().port;await new Promise(resolve=>server.close(resolve));return port;
}

test('gateway forwards only a ClientHello whose SNI matches the allowlisted TLS destination',async t=>{
 const listenPort=await freePort();
 let resolveUpstream,rejectUpstream;
 const upstreamHello=new Promise((resolve,reject)=>{resolveUpstream=resolve;rejectUpstream=reject;});
 const upstream=net.createServer(socket=>{
  let buffered=Buffer.alloc(0);socket.on('data',chunk=>{
   buffered=Buffer.concat([buffered,chunk]);const name=extractTlsServerName(buffered);
   if(name!==undefined){resolveUpstream(name);socket.destroy();}
  });
 });
 await new Promise((resolve,reject)=>upstream.listen(0,'127.0.0.1',error=>error?reject(error):resolve()));
 t.after(()=>upstream.close());
 const upstreamPort=upstream.address().port;
 const gateway=await createSaboraEgressGateway({policy:{schemaVersion:1,bindHost:'0.0.0.0',targets:[
  {id:'auth_jwks',listenPort,host:'project.supabase.co',port:443,protocol:'tls'},
 ]},lookup:async()=>[{address:'8.8.8.8',family:4}],
 connectImpl:()=>net.createConnection({host:'127.0.0.1',port:upstreamPort})});
 t.after(()=>gateway.close());
 const client=tls.connect({host:'127.0.0.1',port:listenPort,
  servername:'project.supabase.co',rejectUnauthorized:false});
 client.on('error',()=>{});t.after(()=>client.destroy());
 const timeout=setTimeout(()=>rejectUpstream(Error('gateway_forward_timeout')),2000);
 assert.equal(await upstreamHello,'project.supabase.co');clearTimeout(timeout);client.destroy();
});

test('gateway drops a different SNI before DNS resolution or outbound connection',async t=>{
 const listenPort=await freePort();let lookups=0,connections=0;
 const gateway=await createSaboraEgressGateway({policy:{schemaVersion:1,bindHost:'0.0.0.0',targets:[
  {id:'auth_jwks',listenPort,host:'project.supabase.co',port:443,protocol:'tls'},
 ]},lookup:async()=>{lookups++;return [{address:'8.8.8.8',family:4}];},
 connectImpl:()=>{connections++;throw Error('must_not_connect');}});
 t.after(()=>gateway.close());
 const client=tls.connect({host:'127.0.0.1',port:listenPort,
  servername:'attacker.invalid',rejectUnauthorized:false});
 await new Promise(resolve=>{client.once('error',resolve);client.once('close',resolve);});
 assert.equal(lookups,0);assert.equal(connections,0);
});

test('Apple Web Push survives DNS rotation within the authorized route and fails closed outside it',async t=>{
 const host='web.push.apple.com',listenPort=await freePort();
 const outbound=[],received=[];
 let resolved;
 const upstream=net.createServer(socket=>{
  let buffered=Buffer.alloc(0);
  socket.on('data',bytes=>{
   buffered=Buffer.concat([buffered,bytes]);
   const name=extractTlsServerName(buffered);
   if(name!==undefined){received.push(name);socket.end();}
  });
  socket.on('error',()=>{});
 });
 await new Promise(resolve=>upstream.listen(0,'127.0.0.1',resolve));
 t.after(()=>upstream.close());
 const gateway=await createSaboraEgressGateway({policy:{schemaVersion:1,bindHost:'0.0.0.0',targets:[
  {id:'floor_push_apple',listenPort,host,port:443,protocol:'tls'},
 ]},lookup:async name=>{
  assert.equal(name,host);
  return [{address:resolved,family:4}];
 },connectImpl:options=>{
  outbound.push(options);
  // Model the reviewed host ACL at the connector boundary, keeping bytes on loopback.
  const [a,b,c]=options.host.split('.').map(Number);
  if(a!==17||b!==188||c<128||c>191)throw Error('fixture_egress_denied');
  return net.createConnection({host:'127.0.0.1',port:upstream.address().port});
 }});
 t.after(()=>gateway.close());
 for(const address of ['17.188.143.46','17.249.10.11','17.188.181.14']){
  resolved=address;
  const client=tls.connect({host:'127.0.0.1',port:listenPort,servername:host,rejectUnauthorized:true});
  client.setTimeout(3000,()=>client.destroy(Error('fixture_connect_timeout')));
  const error=await new Promise(resolve=>client.once('error',resolve));
  assert.notEqual(error.message,'fixture_connect_timeout');
 }
 assert.deepEqual(outbound.map(({host,port,family})=>[host,port,family]),[
  ['17.188.143.46',443,4],['17.249.10.11',443,4],['17.188.181.14',443,4]
 ]);
 assert.deepEqual(received,[host,host]);
});

test('PostgreSQL gateway preserves SSLRequest then verifies the tunneled ClientHello SNI',async t=>{
 const listenPort=await freePort();
 let resolveUpstream,rejectUpstream;
 const upstreamHello=new Promise((resolve,reject)=>{resolveUpstream=resolve;rejectUpstream=reject;});
 const upstream=net.createServer(socket=>{
  let stage='ssl',buffered=Buffer.alloc(0);
  socket.on('data',chunk=>{
   buffered=Buffer.concat([buffered,chunk]);
   if(stage==='ssl'&&buffered.length>=8){
    assert.deepEqual(buffered.subarray(0,8),Buffer.from([0,0,0,8,4,210,22,47]));
    buffered=buffered.subarray(8);stage='hello';socket.write(Buffer.from('S'));
   }
   if(stage==='hello'&&buffered.length){
    const name=extractTlsServerName(buffered);
    if(name!==undefined){resolveUpstream(name);socket.destroy();}
   }
  });
 });
 await new Promise((resolve,reject)=>upstream.listen(0,'127.0.0.1',error=>error?reject(error):resolve()));
 t.after(()=>upstream.close());const upstreamPort=upstream.address().port;
 const gateway=await createSaboraEgressGateway({policy:{schemaVersion:1,bindHost:'0.0.0.0',targets:[
  {id:'database_main',listenPort,host:'db.project.supabase.co',port:5432,protocol:'postgres_tls'},
 ]},lookup:async()=>[{address:'8.8.8.8',family:4}],
 connectImpl:()=>net.createConnection({host:'127.0.0.1',port:upstreamPort})});
 t.after(()=>gateway.close());
 const raw=net.createConnection({host:'127.0.0.1',port:listenPort});t.after(()=>raw.destroy());
 await new Promise((resolve,reject)=>raw.once('connect',resolve).once('error',reject));
 raw.write(Buffer.from([0,0,0,8,4,210,22,47]));
 const response=await new Promise((resolve,reject)=>raw.once('data',resolve).once('error',reject));
 assert.equal(response[0],83);
 const client=tls.connect({socket:raw,servername:'db.project.supabase.co',rejectUnauthorized:false});
 client.on('error',()=>{});t.after(()=>client.destroy());
 const timeout=setTimeout(()=>rejectUpstream(Error('postgres_gateway_timeout')),2000);
 assert.equal(await upstreamHello,'db.project.supabase.co');clearTimeout(timeout);client.destroy();
});

test('TLS ClientHello parser extracts the exact SNI and rejects truncation or non-TLS',async t=>{
 let resolveHello,rejectHello;
 const hello=new Promise((resolve,reject)=>{resolveHello=resolve;rejectHello=reject;});
 const server=net.createServer(socket=>{
  let buffered=Buffer.alloc(0);
  socket.on('data',chunk=>{
   buffered=Buffer.concat([buffered,chunk]);
   const result=extractTlsServerName(buffered);
   if(result!==undefined){resolveHello({result,buffered});socket.destroy();}
  });
  socket.on('error',()=>{});
 });
 t.after(()=>server.close());
 await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',error=>error?reject(error):resolve()));
 const port=server.address().port;
 const client=tls.connect({host:'127.0.0.1',port,servername:'db.project.supabase.co',rejectUnauthorized:false});
 client.on('error',()=>{});t.after(()=>client.destroy());
 const timeout=setTimeout(()=>rejectHello(Error('client_hello_timeout')),2000);
 const captured=await hello;clearTimeout(timeout);
 assert.equal(captured.result,'db.project.supabase.co');
 assert.equal(extractTlsServerName(captured.buffered.subarray(0,4)),undefined);
 assert.equal(extractTlsServerName(Buffer.from('GET / HTTP/1.1\r\n')),null);
});
