import { test } from 'node:test';
import assert from 'node:assert/strict';
import { updateProgress, finishProgress } from '../src/progress.mjs';
import { canvasSystemPrompt, DEFAULT_SYSTEM_PROMPT } from '../src/system-prompt.mjs';
test('thinking and tools retain authoritative native contents and error state', () => {
 const steps=[];
 updateProgress(steps,{type:'message_update',assistantMessageEvent:{type:'thinking_delta',contentIndex:0,delta:'partial'}});
 updateProgress(steps,{type:'message_update',assistantMessageEvent:{type:'thinking_end',contentIndex:0,content:'final thought'}});
 updateProgress(steps,{type:'message_start',message:{role:'assistant'}});
 updateProgress(steps,{type:'message_update',assistantMessageEvent:{type:'thinking_delta',contentIndex:0,delta:'next turn'}});
 updateProgress(steps,{type:'tool_execution_start',toolCallId:'1',toolName:'bash',args:{command:'pwd'}});
 updateProgress(steps,{type:'tool_execution_update',toolCallId:'1',partialResult:{content:[{type:'text',text:'partial'}]}});
 updateProgress(steps,{type:'tool_execution_end',toolCallId:'1',isError:true,result:{content:[{type:'text',text:'failed'},{type:'image',data:'SECRET_BASE64'}]}});
 assert.equal(steps.length,3);assert.equal(steps[0].text,'final thought');assert.equal(steps[2].text,'failed');assert.equal(steps[2].state,'error');assert.match(steps[2].args,/pwd/);
 finishProgress(steps,true);assert.equal(steps[1].state,'interrupted');assert.equal(steps[2].state,'error');
 assert.deepEqual(JSON.parse(JSON.stringify(steps)),steps);
});
test('progress handles retries and limits large tool output',()=>{
 const steps=[];updateProgress(steps,{type:'auto_retry_start',errorMessage:'retry'});updateProgress(steps,{type:'auto_compaction_start'});
 updateProgress(steps,{type:'tool_execution_end',toolCallId:'1',toolName:'read',result:{content:[{type:'text',text:'a'.repeat(20000)}]}});
 finishProgress(steps);assert.equal(steps[2].text.length,16000);assert.equal(steps[2].state,'done');assert.equal(steps.length,3);
});
test('canvas prompt uses real paths without special replacement interpretation and allows disabling',()=>{
 const prompt=canvasSystemPrompt(undefined,'My $& drawing.excalidraw.md','/Vault');assert.match(prompt,/Obsidian/);assert.ok(prompt.includes('My $& drawing.excalidraw.md'));assert.match(prompt,/\/Vault/);
 assert.equal(canvasSystemPrompt('', 'x','y'),'');assert.equal(canvasSystemPrompt('{{canvasPath}}: {{vaultPath}}','x','y'),'x: y');assert.ok(DEFAULT_SYSTEM_PROMPT.includes('Excalidraw'));
});
