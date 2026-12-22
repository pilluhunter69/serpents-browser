#!/usr/bin/env python3
"""Copies the files in overlay/ over the Chromium source tree (icons and other
binary files that cannot be patches). Usage: overlay.py SOURCE_TREE"""
import filecmp
import os
import shutil
import sys
from pathlib import Path

overlay = Path(__file__).resolve().parent.parent / 'overlay'
tree = Path(sys.argv[1])
copied = 0
for file in sorted(p for p in overlay.rglob('*') if p.is_file()):
    target = tree / file.relative_to(overlay)
    # Unchanged files keep their date, so nothing is rebuilt without a reason.
    if target.exists() and filecmp.cmp(file, target, shallow=False):
        continue
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(file, target)
    if when := int(os.environ.get('SERPENTS_TIME') or 0):
        os.utime(target, (when, when))
    copied += 1
print(f'copied {copied} overlay files')
