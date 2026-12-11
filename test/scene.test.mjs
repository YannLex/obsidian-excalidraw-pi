import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {validateScene,prepareScene,loadScene} from '../src/scene.mjs';
const elements=()=>[
 {id:'title',type:'text',text:'机制',x:10,y:20,width:100,height:40,fontSize:32,fontFamily:3,roughness:0,strokeColor:'#1e40af',groupIds:['group']},
 {id:'node',type:'ellipse',x:250,y:20,width:16,height:16,backgroundColor:'#3b82f6',roughness:0,groupIds:['group']},
 {id:'edge',type:'arrow',x:120,y:28,width:130,height:0,points:[[0,0],[130,0]],startBinding:{elementId:'title'},endBinding:{elementId:'node'},roughness:0},
];
test('imports skill-produced geometry and style without reducing it to fixed boxes',()=>{
 const result=prepareScene(validateScene(elements()),{x:100,y:200});
 assert.ok(result.every(e=>/^[a-f0-9]{8}$/.test(e.id)));assert.equal(new Set(result.map(e=>e.id)).size,3);
 assert.equal(result[0].fontSize,32);assert.equal(result[0].roughness,0);assert.equal(result[0].strokeColor,'#1e40af');
 assert.equal(result[0].x,100);assert.equal(result[0].y,200);assert.equal(result[1].x,340);
 assert.equal(result[0].groupIds[0],result[1].groupIds[0]);assert.equal(result[2].endBinding.elementId,result[1].id);
});
test('rejects invalid scene geometry, executable/media elements and dangling bindings',()=>{
 assert.throws(()=>validateScene([]),/图形/);
 let e=elements();e[0].x=Infinity;assert.throws(()=>validateScene(e),/坐标/);
 e=elements();e[1].type='image';assert.throws(()=>validateScene(e),/类型/);
 e=elements();e[2].endBinding.elementId='missing';assert.throws(()=>validateScene(e),/引用/);
});
test('reads a native skill draft only from the designated drafts directory',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'excalidraw-pi-'));try{
 const path=join(dir,'draft.excalidraw');await writeFile(path,JSON.stringify({type:'excalidraw',elements:elements()}));
 const plan=await loadScene({kind:'scene',scenePath:path},dir);assert.equal(plan.elements.length,3);
 await assert.rejects(loadScene({kind:'scene',scenePath:join(dir,'..','outside')},dir),/草稿/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
