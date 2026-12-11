import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitWindow } from '../src/window-geometry.mjs';

test('keeps a dragged window completely inside its canvas', () => {
  assert.deepEqual(fitWindow({ x: -100, y: 900, width: 380, height: 400 }, { width: 900, height: 700 }), { x: 12, y: 288, width: 380, height: 400 });
});
test('enforces usable minimum dimensions and canvas maximum dimensions', () => {
  assert.deepEqual(fitWindow({ x: 40, y: 50, width: 5, height: 2 }, { width: 900, height: 700 }), { x: 40, y: 50, width: 280, height: 320 });
  assert.deepEqual(fitWindow({ x: 800, y: 600, width: 1200, height: 900 }, { width: 900, height: 700 }), { x: 12, y: 12, width: 876, height: 676 });
});
test('keeps restored windows accessible after the canvas shrinks', () => {
  const actual = fitWindow({ x: 700, y: 400, width: 500, height: 500 }, { width: 400, height: 300 });
  assert.deepEqual(actual, { x: 12, y: 12, width: 376, height: 276 });
  assert.deepEqual(fitWindow(actual, { width: 400, height: 300 }), actual);
});
test('uses defaults for invalid persisted dimensions', () => {
  const actual = fitWindow({ x: null, y: NaN, width: Infinity, height: 'bad' }, { width: 900, height: 700 });
  assert.deepEqual(actual, { x: 12, y: 12, width: 380, height: 440 });
});

test('resizes from each edge while keeping the opposite edge fixed',async()=>{
 const {resizeWindow}=await import('../src/window-geometry.mjs');const s={x:200,y:180,width:400,height:400},h={width:1000,height:900};
 assert.deepEqual(resizeWindow(s,'w',-50,0,h),{x:150,y:180,width:450,height:400});
 assert.deepEqual(resizeWindow(s,'n',0,-40,h),{x:200,y:140,width:400,height:440});
 assert.deepEqual(resizeWindow(s,'e',50,0,h),{x:200,y:180,width:450,height:400});
 assert.deepEqual(resizeWindow(s,'s',0,40,h),{x:200,y:180,width:400,height:440});
 for(const direction of ['nw','ne','sw','se']){const r=resizeWindow(s,direction,-30,-20,h);assert.equal(r.width,direction.includes('w')?430:370);assert.equal(r.height,direction.includes('n')?420:380);}
});
test('north/west resizing clamps at minimum size and canvas edges without moving the fixed corner',async()=>{
 const {resizeWindow}=await import('../src/window-geometry.mjs');const s={x:200,y:180,width:400,height:400},h={width:1000,height:900};
 assert.deepEqual(resizeWindow(s,'nw',999,999,h),{x:320,y:260,width:280,height:320});
 assert.deepEqual(resizeWindow(s,'nw',-999,-999,h),{x:12,y:12,width:588,height:568});
 assert.deepEqual(resizeWindow(s,'se',999,999,h),{x:200,y:180,width:788,height:708});
});
