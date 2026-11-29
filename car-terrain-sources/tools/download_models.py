#!/usr/bin/env python3
"""Optional: fetch pinned, unchanged map/car GLBs. Requires authenticated gh CLI."""
import hashlib,json,subprocess
from pathlib import Path
root=Path(__file__).resolve().parents[1]
spec=json.loads((root/'SOURCE.json').read_text())
for asset in spec['optional_assets']:
    destination=root/asset['path'];destination.parent.mkdir(parents=True,exist_ok=True)
    endpoint=f"repos/{spec['repository']}/contents/{asset['path']}?ref={spec['commit']}"
    data=subprocess.check_output(['gh','api',endpoint,'-H','Accept: application/vnd.github.raw+json'])
    blob=hashlib.sha1(f'blob {len(data)}\0'.encode()+data).hexdigest()
    if blob!=asset['git_blob_sha1']:raise RuntimeError(f"Invalid response or model hash: {asset['path']}")
    destination.write_bytes(data);print(f'{destination.name}: {len(data)} bytes, verified')
