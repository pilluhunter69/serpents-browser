#!/usr/bin/env python3
"""Splits a Chromium compile over several machines and joins the results.

  shards.py codegen OUT [COUNT I]
                                 write codegen.ninja with everything that is not a compile
                                 step, or with part I (0-based) of it
  shards.py split OUT COUNT I    write shard.ninja with part I (0-based) of all object files
  shards.py merge OUT DIR...     merge the ninja records of unpacked parts into OUT
  shards.py own OUT              print the targets of the source files this project changes

Ninja decides what is up to date from two files in the output folder:
.ninja_log (commands that ran) and .ninja_deps (headers each object used).
Every machine writes its own copies, so joining the parts means merging both.
"""
import hashlib
import re
import struct
import subprocess
import sys
from pathlib import Path

TARGETS = ['chrome']
OBJECT = re.compile(r'\.(o|obj)$')
# Outputs other compile steps need first: generated sources and Rust libraries.
CODEGEN = re.compile(r'\.(h|hh|hpp|inc|rlib|rmeta|cc|cpp|c|json|pak|ts|js)$')
# Made from a file that a program made of all of V8 writes. The last machine
# does this, because it has all of V8 anyway.
LATE = re.compile(r'(^|[/\\])embedded\.(o|obj)$')
# Folders with files that are made from each other.
TOGETHER = re.compile(r'gen/(third_party/devtools-frontend|ui/webui/resources|chrome/browser/resources/[^/]+)/')


def ninja_inputs(out, ninja):
    text = subprocess.run([str(ninja), '-C', str(out), '-t', 'inputs', *TARGETS],
                          check=True, capture_output=True, text=True).stdout
    return [line.strip() for line in text.splitlines() if line.strip()]


def write_phony(out, name, targets):
    escape = lambda p: p.replace('$', '$$').replace(' ', '$ ').replace(':', '$:')
    lines = ['include build.ninja', f'build serpents_{name}: phony $']
    lines += [f'    {escape(t)} $' for t in targets]
    (out / f'{name}.ninja').write_text('\n'.join(lines) + '\n\n', encoding='utf-8')
    print(f'{name}: {len(targets)} targets')


def is_in_part(name, count, index):
    return int(hashlib.sha1(name.encode()).hexdigest(), 16) % count == index


def group(path):
    """Files that are likely made together have the same group and go to the same machine."""
    path = path.replace('\\', '/')
    if path.endswith(('.rlib', '.rmeta')):
        return 'rust'
    together = TOGETHER.match(path)
    return together[0] if together else path.rpartition('/')[0]


def codegen(out, ninja, count=1, index=0):
    inputs = ninja_inputs(out, ninja)
    missing = [p for p in inputs if p.startswith('../') and not (out / p).exists()]
    print(f'{len(missing)} source files are missing', *missing[:50], sep='\n  ')
    keep = [p for p in inputs
            if p.startswith(('gen/', 'gen\\', 'obj/', 'obj\\')) and CODEGEN.search(p)]
    print(f'{len(keep)} generated files in total')
    write_phony(out, 'codegen', [p for p in keep if is_in_part(group(p), count, index)])


def split(out, ninja, count, index):
    objects = [p for p in ninja_inputs(out, ninja) if OBJECT.search(p) and not LATE.search(p)]
    print(f'{len(objects)} object files in total')
    write_phony(out, 'shard', [p for p in objects if is_in_part(p, count, index)])


def own_targets(out, ninja):
    listing = out.parent.parent / '.serpents_originals' / 'files.txt'
    changed = [line.split(' ', 1)[1] for line in listing.read_text(encoding='utf-8').splitlines()]
    known = set(ninja_inputs(out, ninja))
    # "file.cc^" is ninja's way to say "whatever is made from file.cc".
    return [f'../../{name}^' for name in changed if name.endswith('.cc') and f'../../{name}' in known]


def read_deps(path):
    """Returns (version, {output: (mtime, [dependencies])})."""
    if not path.exists():
        return 4, {}  # nothing that tracks headers was built here
    data = path.read_bytes()
    magic = b'# ninjadeps\n'
    if not data.startswith(magic):
        raise ValueError(f'{path} is not a ninja deps file')
    pos = len(magic)
    version, = struct.unpack_from('<i', data, pos)
    pos += 4
    if version != 4:
        raise ValueError(f'unsupported ninja deps version {version}')
    names, deps = [], {}
    while pos + 4 <= len(data):
        size, = struct.unpack_from('<I', data, pos)
        pos += 4
        is_deps, size = bool(size >> 31), size & 0x7FFFFFFF
        if pos + size > len(data):
            break  # cut off while writing: ninja ignores this record as well
        if is_deps:
            out_id, low, high = struct.unpack_from('<iII', data, pos)
            ids = struct.unpack_from(f'<{(size - 12) // 4}i', data, pos + 12)
            deps[names[out_id]] = (low | high << 32, [names[i] for i in ids])
        else:
            names.append(data[pos:pos + size - 4].rstrip(b'\0'))
        pos += size
    return version, deps


def write_deps(path, version, deps):
    chunks, ids = [b'# ninjadeps\n', struct.pack('<i', version)], {}

    def name_id(name):
        if name not in ids:
            padded = name + b'\0' * (-len(name) % 4)
            chunks.append(struct.pack('<I', len(padded) + 4) + padded +
                          struct.pack('<I', ~len(ids) & 0xFFFFFFFF))
            ids[name] = len(ids)
        return ids[name]

    for output, (mtime, inputs) in deps.items():
        numbers = [name_id(output)] + [name_id(i) for i in inputs]
        chunks.append(struct.pack('<I', (12 + 4 * len(inputs)) | 0x80000000) +
                      struct.pack('<iII', numbers[0], mtime & 0xFFFFFFFF, mtime >> 32) +
                      struct.pack(f'<{len(inputs)}i', *numbers[1:]))
    path.write_bytes(b''.join(chunks))


def merge(out, parts, owners=None):
    """"owners" names the part whose record counts, for files that several parts have."""
    header, log, deps, version = None, {}, {}, 4
    owners = owners or {}
    for folder in [out, *parts]:
        is_mine = lambda name: owners.get(name, folder) == folder
        if not (folder / '.ninja_log').exists():
            continue  # nothing was built here yet
        text = (folder / '.ninja_log').read_text(encoding='utf-8', errors='surrogateescape')
        first, *lines = text.splitlines()
        if header not in (None, first):
            raise ValueError('the parts were built with different ninja versions')
        header = first
        for line in lines:
            fields = line.split('\t')
            if len(fields) == 5 and is_mine(fields[3]):
                log[fields[3]] = line
        version, more = read_deps(folder / '.ninja_deps')
        deps.update({name: value for name, value in more.items() if is_mine(name.decode('utf-8', 'surrogateescape'))})
    # Only keep records of files that made it into the joined folder.
    log = {name: line for name, line in log.items() if (out / name).exists()}
    deps = {name: value for name, value in deps.items()
            if (out / name.decode('utf-8', 'surrogateescape')).exists()}
    (out / '.ninja_log').write_text('\n'.join([header, *log.values()]) + '\n',
                                    encoding='utf-8', errors='surrogateescape')
    write_deps(out / '.ninja_deps', version, deps)
    print(f'merged {len(log)} build records and {len(deps)} dependency lists')


def main():
    command, out, rest = sys.argv[1], Path(sys.argv[2]), sys.argv[3:]
    ninja = 'ninja'
    if rest and rest[0].startswith('--ninja='):
        ninja = rest.pop(0).split('=', 1)[1]
    if command == 'codegen':
        codegen(out, ninja, *map(int, rest))
    elif command == 'split':
        split(out, ninja, int(rest[0]), int(rest[1]))
    elif command == 'merge':
        merge(out, [Path(p) for p in rest])
    elif command == 'own':
        print('\n'.join(own_targets(out, ninja)))
    else:
        sys.exit(__doc__)


if __name__ == '__main__':
    main()
