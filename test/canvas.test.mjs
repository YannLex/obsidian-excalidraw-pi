import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyPlan,captureCanvas} from '../src/canvas.mjs';

function setup(){
 const existing=[{id:'old',type:'rectangle',x:100,y:100,width:200,height:80,version:1}];let scene=[...existing],saved=false,commits=0;
 const view={file:{path:'a.excalidraw.md'},getViewType:()=> 'excalidraw',excalidrawAPI:{getSceneElements:()=>scene,getAppState:()=>({selectedElementIds:{}})},async save(){saved=true;}};
 const app={workspace:{getLeavesOfType:()=>[{view}]}};
 let seq=0;const ea={elementsDict:{},style:{},setView(){},setStyle(s){Object.assign(this.style,s);},addText(x,y,text,options){const id='new'+(++seq);this.elementsDict[id]={id,type:options?.box||'text',x,y,width:200,height:80,text};return id;},connectObjects(a,side,b){const id='edge'+(++seq);this.elementsDict[id]={id,type:'arrow',from:a,to:b};return id;},copyViewElementsToEAforEditing(es){for(const e of es)this.elementsDict[e.id]={...e};},getElement(id){return this.elementsDict[id];},getElements(){return Object.values(this.elementsDict);},async addElementsToView(){commits++;scene=scene.filter(e=>!this.elementsDict[e.id]).concat(Object.values(this.elementsDict));return true;},viewZoomToElements(){},destroy(){}};
 return {view,app,ea,existing,get scene(){return scene},get saved(){return saved},get commits(){return commits}};
}
const plan={kind:'drawing',message:'done',nodes:[{id:'a',label:'开始',x:0,y:0,shape:'rectangle'},{id:'b',label:'结束',x:300,y:0,shape:'ellipse'}],edges:[{from:'a',to:'b'}],updates:[]};
test('appends editable nodes and a bound arrow and verifies readback',async()=>{
 const s=setup(),snapshot=captureCanvas(s.view);const result=await applyPlan({app:s.app,view:s.view,snapshot,plan,createEA:()=>s.ea});
 assert.equal(s.commits,1);assert.equal(s.saved,true);assert.ok(s.scene.includes(s.existing[0]));assert.equal(result.ids.length,3);assert.ok(s.scene.find(e=>e.type==='arrow'));assert.ok(s.scene.find(e=>e.text==='开始').y>180);
});
test('does not write to a tab that changed files or closed while Pi ran',async()=>{
 const s=setup(),snapshot=captureCanvas(s.view);s.view.file={path:'different.excalidraw.md'};
 await assert.rejects(applyPlan({app:s.app,view:s.view,snapshot,plan,createEA:()=>s.ea}),/画布/);assert.equal(s.commits,0);
 s.view.file={path:snapshot.path};s.app.workspace.getLeavesOfType=()=>[];await assert.rejects(applyPlan({app:s.app,view:s.view,snapshot,plan,createEA:()=>s.ea}),/画布/);
});
test('detects missing committed elements and failed commit',async()=>{
 const s=setup(),snapshot=captureCanvas(s.view);s.ea.addElementsToView=async()=>true;
 await assert.rejects(applyPlan({app:s.app,view:s.view,snapshot,plan,createEA:()=>s.ea}),/回读/);
 s.ea.addElementsToView=async()=>false;await assert.rejects(applyPlan({app:s.app,view:s.view,snapshot,plan,createEA:()=>s.ea}),/写入/);
});
test('does not overwrite an edited element based on stale model context',async()=>{
 const s=setup(),snapshot=captureCanvas(s.view);s.existing[0].version=2;
 const edits={...plan,nodes:[],edges:[],updates:[{id:'old',fill:'#fff'}]};
 await assert.rejects(applyPlan({app:s.app,view:s.view,snapshot,plan:edits,createEA:()=>s.ea}),/已被修改/);assert.equal(s.commits,0);
});
test('applies captured element edits and propagates save failures',async()=>{
 const s=setup(),snapshot=captureCanvas(s.view);const edits={...plan,nodes:[],edges:[],updates:[{id:'old',fill:'#fff',x:42}]};
 await applyPlan({app:s.app,view:s.view,snapshot,plan:edits,createEA:()=>s.ea});assert.equal(s.scene[0].backgroundColor,'#fff');assert.equal(s.scene[0].x,42);
 const newer=captureCanvas(s.view);s.view.save=async()=>{throw Error('disk full')};await assert.rejects(applyPlan({app:s.app,view:s.view,snapshot:newer,plan,createEA:()=>s.ea}),/disk full/);
});
