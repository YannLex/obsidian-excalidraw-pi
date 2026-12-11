"""Build a clean installable ZIP and checksums using only release-owned files."""
import hashlib
import json
import pathlib
import zipfile

root = pathlib.Path(__file__).resolve().parent.parent
version = json.loads((root / 'manifest.json').read_text())['version']
out = root / 'dist'
archive = out / f'excalidraw-pi-assistant-{version}-beta.zip'
files = {name: out / name for name in ('main.js', 'manifest.json', 'styles.css')}
files.update({name: root / name for name in ('LICENSE', 'README.md', 'INSTALL.md')})
with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED) as bundle:
    for name, source in files.items():
        entry = zipfile.ZipInfo('excalidraw-pi-assistant/' + name, (2026, 1, 1, 0, 0, 0))
        entry.compress_type = zipfile.ZIP_DEFLATED
        entry.external_attr = 0o100644 << 16
        bundle.writestr(entry, source.read_bytes())
assets = [files[name] for name in ('main.js', 'manifest.json', 'styles.css')] + [archive]
(out / 'SHA256SUMS.txt').write_text(''.join(
    f'{hashlib.sha256(path.read_bytes()).hexdigest()}  {path.name}\n' for path in assets
))
print(archive.name)
