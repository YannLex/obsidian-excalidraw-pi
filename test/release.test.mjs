import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateVersions, validateRelease, validateIdentity } from '../scripts/release-checks.mjs';
const manifest={version:'0.5.4'};
const pkg={version:'0.5.4'};
const lock={version:'0.5.4',packages:{'':{version:'0.5.4'}}};
const release=()=>({tag_name:'0.5.4',draft:false,prerelease:false,assets:['main.js','manifest.json','styles.css'].map(name=>({name,state:'uploaded',size:100}))});
test('release version must exactly match all manifests and tag without v prefix',()=>{
 validateVersions(manifest,pkg,lock,'0.5.4');
 assert.throws(()=>validateVersions(manifest,{version:'0.5.3'},lock),/version/i);
 assert.throws(()=>validateVersions(manifest,pkg,{...lock,packages:{'':{version:'0.5.3'}}}),/version/i);
 assert.throws(()=>validateVersions({...manifest,version:'0.5.4-beta'},pkg,lock),/version/i);
 assert.throws(()=>validateVersions(manifest,pkg,lock,'v0.5.4'),/tag/i);
});
test('directory release rejects prereleases, drafts, wrong tags and incomplete assets',()=>{
 validateRelease(manifest,release());
 for(const patch of [{prerelease:true},{draft:true},{tag_name:'v0.5.4'},{assets:[]},{assets:release().assets.map(a=>({...a,state:'new'}))},{assets:release().assets.map(a=>({...a,size:0}))}])assert.throws(()=>validateRelease(manifest,{...release(),...patch}));
});
test('maintainer identity checks actual author and committer including environment overrides',()=>{
 const good='YannLex <3049310+YannLex@users.noreply.github.com> 1234567890 +0800';
 validateIdentity(good,good);
 assert.throws(()=>validateIdentity('Spencer <somebody@example.org> 1 +0800',good),/YannLex/);
 assert.throws(()=>validateIdentity(good,'Spencer <somebody@example.org> 1 +0800'),/YannLex/);
});
