import { execFileSync } from 'node:child_process';
import { validateIdentity } from './release-checks.mjs';
validateIdentity(...['GIT_AUTHOR_IDENT', 'GIT_COMMITTER_IDENT'].map(name => execFileSync('git', ['var', name], { encoding: 'utf8' }).trim()));
console.log('Maintainer identity: YannLex.');
