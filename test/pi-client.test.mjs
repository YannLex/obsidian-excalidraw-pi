import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough,Writable} from 'node:stream';
import {homedir} from 'node:os';
import {join,delimiter} from 'node:path';
import {PiClient} from '../src/pi-client.mjs';

function setup(){
  const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>child.emit('exit',0);
  const writes=[];child.stdin=new Writable({write(chunk,enc,cb){writes.push(JSON.parse(chunk));cb();}});
  let launch;
  const client=new PiClient({command:'pi',cwd:'/vault',spawn:(...args)=>{launch=args;return child},timeout:30});client.start();
  return {client,child,writes,launch,emit:obj=>child.stdout.write(JSON.stringify(obj)+'\n')};
}
test('GUI app launch finds user-installed Node without a login shell',()=>{
 const old=process.env.PATH;let s;
 try{process.env.PATH='/usr/bin:/bin';s=setup();assert.ok(s.launch[2].env.PATH.split(delimiter).includes(join(homedir(),'.local','bin')));assert.equal(s.launch[2].shell,false);}
 finally{process.env.PATH=old;s?.client.dispose();}
});
test('correlates out-of-order RPC responses by ID',async()=>{
  const {client,writes,emit}=setup();const a=client.request('get_state'),b=client.request('get_session_stats');
  emit({type:'response',id:writes[1].id,success:true,data:2});emit({type:'response',id:writes[0].id,success:true,data:1});
  assert.deepEqual(await Promise.all([a,b]),[1,2]);client.dispose();
});
test('reads chunked JSONL without splitting Unicode separators',async()=>{
  const {client,child,writes}=setup();const p=client.request('get_state');const line=JSON.stringify({type:'response',id:writes[0].id,success:true,data:'甲\u2028乙'})+'\r\n';
  child.stdout.write(line.slice(0,10));child.stdout.write(line.slice(10));assert.equal(await p,'甲\u2028乙');client.dispose();
});
test('waits for agent_settled after authoritative assistant message',async()=>{
  const {client,writes,emit}=setup();const deltas=[];const p=client.prompt('draw',d=>deltas.push(d));
  emit({type:'response',id:writes[0].id,success:true,data:{disposition:'started'}});
  emit({type:'message_update',assistantMessageEvent:{type:'text_delta',delta:'partial'}});
  emit({type:'message_end',message:{role:'assistant',content:[{type:'text',text:'final'}]}});
  emit({type:'agent_end'});let ended=false;p.then(()=>ended=true);await Promise.resolve();assert.equal(ended,false);
  emit({type:'agent_settled',aborted:false});assert.equal(await p,'final');assert.deepEqual(deltas,['partial']);client.dispose();
});
test('rejects command failures, timeouts, process errors and empty replies',async()=>{
  let s=setup();let p=s.client.request('bad');s.emit({type:'response',id:s.writes[0].id,success:false,error:'bad command'});await assert.rejects(p,/bad command/);s.client.dispose();
  s=setup();await assert.rejects(s.client.request('late'),/超时/);s.client.dispose();
  s=setup();p=s.client.request('get_state');s.child.emit('error',new Error('ENOENT'));await assert.rejects(p,/ENOENT/);s.client.dispose();
  s=setup();p=s.client.prompt('draw');s.emit({type:'response',id:s.writes[0].id,success:true,data:{disposition:'started'}});s.emit({type:'agent_settled'});await assert.rejects(p,/回复/);s.client.dispose();
});
test('rejects provider errors and aborted runs rather than accepting streamed prose',async()=>{
  const s=setup();let p=s.client.prompt('draw');s.emit({type:'response',id:s.writes[0].id,success:true,data:{disposition:'started'}});s.emit({type:'message_end',message:{role:'assistant',stopReason:'error',errorMessage:'quota'}});s.emit({type:'agent_settled'});await assert.rejects(p,/quota/);
  p=s.client.prompt('again');s.emit({type:'response',id:s.writes.at(-1).id,success:true,data:{disposition:'started'}});s.emit({type:'agent_settled',aborted:true});await assert.rejects(p,/取消/);s.client.dispose();
});
test('cancellation and disposal reject pending work',async()=>{
  const s=setup();const p=s.client.prompt('draw');const rejection=assert.rejects(p,/关闭/);s.client.dispose();await rejection;
  assert.throws(()=>s.client.request('get_state'),/关闭/);
});
test('rejects malformed protocol and handles empty and unrelated records',async()=>{
 const s=setup();const p=s.client.request('get_state');s.child.stdout.write('\n');s.emit({type:'response',id:'other',success:true});s.child.stdout.write('not json\n');await assert.rejects(p,/JSONL/);s.client.dispose();
});
test('rejects a concurrent prompt, handles non-starting commands and sends abort',async()=>{
 const s=setup();const p=s.client.prompt('draw');await assert.rejects(s.client.prompt('overlap'),/上一条/);
 s.emit({type:'response',id:s.writes[0].id,success:true,data:{disposition:'handled'}});await assert.rejects(p,/未启动/);
 const abort=s.client.abort();s.emit({type:'response',id:s.writes.at(-1).id,success:true});await abort;s.client.dispose();await s.client.abort();
});
test('starts the local Pi without prompts, skill selection or capability overrides',()=>{
 let launch;const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.stdin=new PassThrough();child.kill=()=>{};
 const client=new PiClient({command:'/bin/pi',cwd:'/vault',sessionFile:'/session.jsonl',spawn:(...args)=>{launch=args;return child}});client.start();client.start();
 assert.deepEqual(launch[1],['--mode','rpc','--session','/session.jsonl']);client.dispose();
});
test('fresh Pi uses its native defaults including native session storage',()=>{
 const s=setup();assert.deepEqual(s.launch[1],['--mode','rpc']);s.client.dispose();
});
test('sends the user message verbatim to native Pi',async()=>{
 const s=setup();const text='按我本地的习惯画图，不添加任何指令。\n保留这行。';const p=s.client.prompt(text);assert.equal(s.writes[0].message,text);
 s.emit({type:'response',id:s.writes[0].id,success:true,data:{disposition:'started'}});s.emit({type:'message_end',message:{role:'assistant',content:[{type:'text',text:'普通回复，无 JSON'}]}});s.emit({type:'agent_settled'});assert.equal(await p,'普通回复，无 JSON');s.client.dispose();
});
test('process exit and prompt command errors reject the active turn',async()=>{
 let s=setup();let p=s.client.prompt('draw');s.child.emit('exit',1,null);await assert.rejects(p,/关闭/);s.client.dispose();
 s=setup();p=s.client.prompt('draw');s.emit({type:'response',id:s.writes[0].id,success:false,error:'prompt rejected'});await assert.rejects(p,/prompt rejected/);s.client.dispose();
});

test('forwards native work events only during the active turn', async()=>{
 const s=setup(), events=[];const p=s.client.prompt('work',undefined,event=>events.push(event));
 s.emit({type:'response',id:s.writes[0].id,success:true});
 for(const type of ['message_start','message_update','tool_execution_start','tool_execution_update','tool_execution_end','auto_retry_start'])s.emit({type});
 s.emit({type:'message_end',message:{role:'assistant',content:[{type:'text',text:'done'}]}});s.emit({type:'agent_settled'});
 assert.equal(await p,'done');assert.ok(events.some(e=>e.type==='tool_execution_end'));assert.ok(events.some(e=>e.type==='message_update'));s.client.dispose();
});
test('appends explicitly supplied canvas system prompt to local Pi',()=>{
 let args;const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.stdin=new PassThrough();child.kill=()=>{};
 const client=new PiClient({command:'pi',cwd:'/vault',systemPrompt:'Current Excalidraw canvas',spawn:(command,a)=>{args=a;return child}});client.start();
 assert.deepEqual(args,['--mode','rpc','--append-system-prompt','Current Excalidraw canvas']);client.dispose();
});
