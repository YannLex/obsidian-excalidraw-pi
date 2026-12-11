import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveLanguage,translate,english} from '../src/i18n.mjs';
test('auto follows Obsidian, explicit locale overrides, unsupported languages fall back to English',()=>{
 assert.equal(resolveLanguage('auto','zh-CN'),'zh');assert.equal(resolveLanguage('auto','en'),'en');assert.equal(resolveLanguage('en','zh'),'en');assert.equal(resolveLanguage('zh','en'),'zh');assert.equal(resolveLanguage('auto','de'),'en');
});
test('localized UI interpolates dynamic values without translating user content',()=>{
 assert.equal(translate('en','发送'),'Send');assert.equal(translate('zh','发送'),'发送');assert.equal(translate('en','当前画布 · {name}',{name:'中文画布'}),'Current canvas · 中文画布');assert.equal(translate('en','user message'),'user message');
 assert.equal(translate('en','Pi {type} 超时',{type:'get_state'}),'Pi get_state timed out');assert.ok(Object.keys(english).length>50);
});
