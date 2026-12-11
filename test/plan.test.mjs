import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePlan, contextUsage } from '../src/plan.mjs';

const drawing = () => ({ kind: 'drawing', message: '已添加流程', nodes: [
  { id: 'a', label: '开始', x: 0, y: 0, shape: 'rectangle' },
  { id: 'b', label: '结束', x: 300, y: 0, shape: 'ellipse' },
], edges: [{ from: 'a', to: 'b', label: '下一步' }] });

test('parses structured drawing and fenced JSON', () => {
  assert.equal(parsePlan(JSON.stringify(drawing())).nodes.length, 2);
  assert.equal(parsePlan('```json\n' + JSON.stringify(drawing()) + '\n```').edges.length, 1);
});
test('rejects prose instead of a drawing', () => assert.throws(() => parsePlan('我建议画两个节点'), /JSON|图形/));
test('rejects a drawing without operations', () => assert.throws(() => parsePlan(JSON.stringify({ kind: 'drawing', nodes: [], edges: [] })), /图形/));
test('permits explicit clarification without pretending to draw', () => assert.equal(parsePlan(JSON.stringify({kind:'clarification',message:'要几个节点？'})).kind,'clarification'));
test('rejects duplicate node IDs, dangling edges and unsafe colors', () => {
  let p=drawing();p.nodes[1].id='a';assert.throws(()=>parsePlan(JSON.stringify(p)),/重复/);
  p=drawing();p.edges[0].to='missing';assert.throws(()=>parsePlan(JSON.stringify(p)),/连接/);
  p=drawing();p.nodes[0].fill='url(evil)';assert.throws(()=>parsePlan(JSON.stringify(p)),/颜色/);
});
test('rejects unsupported shapes, overflowing positions, and too many nodes', () => {
  let p=drawing();p.nodes[0].shape='script';assert.throws(()=>parsePlan(JSON.stringify(p)),/形状/);
  p=drawing();p.nodes[0].x=1e12;assert.throws(()=>parsePlan(JSON.stringify(p)),/坐标/);
  p=drawing();p.nodes=Array.from({length:81},(_,i)=>({...p.nodes[0],id:String(i)}));assert.throws(()=>parsePlan(JSON.stringify(p)),/80/);
});
test('only permits updates to the captured canvas elements', () => {
  const text=JSON.stringify({kind:'drawing',nodes:[],edges:[],updates:[{id:'existing',label:'改名'}]});
  assert.throws(()=>parsePlan(text,[]),/元素/);
  assert.equal(parsePlan(text,[{id:'existing',type:'text'}]).updates[0].label,'改名');
});
test('context usage uses current context, never cumulative totals', () => {
  assert.deepEqual(contextUsage({tokens:{total:999999},contextUsage:{tokens:48000,contextWindow:200000,percent:24}}),{tokens:48000,window:200000,percent:24});
  assert.equal(contextUsage({tokens:{total:999999}}),null);
  assert.deepEqual(contextUsage({contextUsage:{tokens:null,contextWindow:200000,percent:null}}),{tokens:null,window:200000,percent:null});
  assert.equal(contextUsage({contextUsage:{tokens:1,contextWindow:0}}),null);
});
test('validates node labels, update coordinates and JSON structure',()=>{
 assert.throws(()=>parsePlan('null'),/JSON/);assert.throws(()=>parsePlan('{}'),/类型/);assert.throws(()=>parsePlan('{"kind":"drawing","nodes":{}}'),/数组/);
 let p=drawing();p.nodes[0].label='';assert.throws(()=>parsePlan(JSON.stringify(p)),/文字/);
 p={kind:'drawing',updates:[{id:'a',label:'x',x:2,y:3,fill:'#fff',stroke:'#333'}]};assert.equal(parsePlan(JSON.stringify(p),[{id:'a'}]).updates[0].y,3);
 assert.equal(contextUsage({contextUsage:{tokens:500000,contextWindow:200000}}).percent,100);
});
test('accepts a native Excalidraw skill draft as a scene delivery',()=>{
 const p=parsePlan('{"kind":"scene","message":"按本地 Skill 设计","scenePath":"/drafts/graph.excalidraw"}');assert.equal(p.kind,'scene');assert.equal(p.scenePath,'/drafts/graph.excalidraw');
});
