#!/usr/bin/env python3
"""Applies the Serpents Browser patches to a prepared Chromium source tree.

Usage: apply_patches.py SOURCE_TREE

Run it again after changing a patch: it puts the original files back first, and
files that end up the same keep their date, so only real changes are rebuilt.
"""
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

serpents = Path(__file__).resolve().parent.parent
patch_dir = serpents / 'patches' / 'serpents'
tree = Path(sys.argv[1]).resolve()
state = tree / '.serpents_originals'


def touched_files(patch):
    text = patch.read_text(encoding='utf-8', errors='surrogateescape')
    return {p for p in re.findall(r'^diff --git a/(\S+) b/\S+$', text, re.M)}


def restore_originals():
    """Undoes an earlier run. Returns what the files looked like before."""
    before = {}
    listing = state / 'files.txt'
    if not listing.exists():
        return before
    for line in listing.read_text(encoding='utf-8').splitlines():
        kind, name = line.split(' ', 1)
        file = tree / name
        if file.exists():
            before[name] = (file.read_bytes(), file.stat().st_mtime_ns)
        if kind == 'changed':
            shutil.copy2(state / 'files' / name, file)
        elif file.exists():
            file.unlink()
    shutil.rmtree(state)
    return before


def main():
    before = restore_originals()
    names = (patch_dir / 'series').read_text(encoding='utf-8').split()
    patches = [serpents / 'patches' / name for name in names]
    touched = sorted(set().union(*(touched_files(p) for p in patches)))

    state.mkdir()
    listing = []
    for name in touched:
        if (tree / name).exists():
            copy = state / 'files' / name
            copy.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(tree / name, copy)
            listing.append(f'changed {name}')
        else:
            listing.append(f'new {name}')
    (state / 'files.txt').write_text('\n'.join(listing) + '\n', encoding='utf-8')

    # The source tree lies inside another git project; keep git from using it.
    env = dict(os.environ, GIT_CEILING_DIRECTORIES=str(tree.parent))
    for patch in patches:
        print('applying', patch.relative_to(serpents), flush=True)
        subprocess.run(['git', 'apply', '--whitespace=nowarn', str(patch)],
                       cwd=tree, env=env, check=True)
    unchanged = 0
    for name, (content, mtime) in before.items():
        file = tree / name
        if file.exists() and file.read_bytes() == content:
            os.utime(file, ns=(mtime, mtime))
            unchanged += 1
    print(f'{len(touched)} files patched, {unchanged} of them same as before')


if __name__ == '__main__':
    main()
