export function validateVersions(manifest, pkg, lock, tag) {
  const version = manifest.version;
  if (!/^\d+\.\d+\.\d+$/.test(version) || [pkg.version, lock.version, lock.packages?.['']?.version].some(v => v !== version)) throw Error('Version mismatch: manifest, package and lockfile must use the same x.y.z version.');
  if (tag !== undefined && tag !== version) throw Error('Tag must exactly match the manifest version, without a v prefix.');
}
export function validateRelease(manifest, release) {
  if (release.tag_name !== manifest.version) throw Error('Release tag does not match manifest version.');
  if (release.draft || release.prerelease) throw Error('The community directory needs a published, non-prerelease GitHub release. Keep Beta in its title if needed.');
  for (const name of ['main.js', 'manifest.json', 'styles.css']) {
    if (!release.assets?.some(a => a.name === name && a.state === 'uploaded' && a.size > 0)) throw Error('Missing or incomplete release asset: ' + name);
  }
}
export function validateIdentity(author, committer) {
  const prefix = 'YannLex <3049310+YannLex@users.noreply.github.com> ';
  if (![author, committer].every(value => value.startsWith(prefix))) throw Error('Maintainer author and committer must both be YannLex <3049310+YannLex@users.noreply.github.com>. Run npm run setup:maintainer.');
}
