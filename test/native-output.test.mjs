import {test} from 'node:test';
import assert from 'node:assert/strict';
import {drawingPaths} from '../src/native-output.mjs';

test('finds native output drawings without requiring a reply schema',()=>{
 const paths=drawingPaths('已保存：[流程](<图表/流程图.excalidraw.md>)，草稿在 `draft.excalidraw`。',[],'/vault');
 assert.deepEqual(paths,['/vault/图表/流程图.excalidraw.md','/vault/draft.excalidraw']);
});
test('observes native file writes and excludes read-only tools and unrelated files',()=>{
 const events=[{name:'read',path:'reference.excalidraw'},{name:'write',path:'new.excalidraw'},{name:'edit',path:'current.excalidraw.md'},{name:'write',path:'note.md'}];
 assert.deepEqual(drawingPaths('普通文字回复',events,'/vault'),['/vault/new.excalidraw','/vault/current.excalidraw.md']);
});
test('supports wiki links and deduplicates an artifact mentioned in both tools and replies',()=>{
 assert.deepEqual(drawingPaths('[[图.excalidraw.md|查看绘图]]',[{name:'write',path:'图.excalidraw.md'}],'/vault'),['/vault/图.excalidraw.md']);
});
