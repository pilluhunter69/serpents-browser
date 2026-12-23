"""A tiny project with the same layout as Chromium, to try the steps of build.py on
several machines without waiting for hours: generated files that are needed by many
others, a program that writes a source file, test data that is needed, and a file name
with special letters."""
import importlib
import os
import shutil
import subprocess
import sys
from pathlib import Path

PARTS, FILES = 6, 5
GENERATE = '''import sys
target, *sources = sys.argv[1:]
text = "".join(open(source).read() for source in sources if source.endswith(".in"))
for name in (target + ".h", target + ".cc"):
    content = f"inline int {text.strip()}() {{ return 1; }}\\n" if name.endswith(".h") else f'#include "{target}.h"\\nint {text.strip()}_made() {{ return {text.strip()}(); }}\\n'
    with open(name, "w") as file:
        file.write(content)
'''


def prepare(source, out, ninja):
    windows = os.name == 'nt'
    for folder in (source / 'src', out, ninja.parent):
        folder.mkdir(parents=True, exist_ok=True)
    subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', 'ninja'], check=True)
    shutil.copy2(Path(importlib.import_module('ninja').BIN_DIR) / ('ninja.exe' if windows else 'ninja'), ninja)
    (source / 'src' / 'special \u00fc\u4e16.txt').write_text('x')
    (source / 'src' / 'generate.py').write_text(GENERATE)
    (source / 'src' / 'BUILD.gn').write_text('')
    python = f'"{sys.executable}"'
    compile_command = 'cl /nologo /showIncludes /I. /c $in /Fo$out' if windows else 'g++ -I. -MD -MF $out.d -c $in -o $out'
    # Not a real one: what matters is that it is made late, from a file without the usual endings.
    late_command = 'cl /nologo /c /Tp$in /Fo$out' if windows else 'g++ -x c++ -c $in -o $out'
    link = 'link /nologo /entry:main /subsystem:console $in libcmt.lib /out:$out' if windows else 'g++ $in -o $out'
    lines = ['ninja_required_version = 1.7.2',
             f'rule generate\n  command = {python} ../../src/generate.py $target $in\n  description = ACTION $target\n  restat = 1',
             f'rule cxx\n  command = {compile_command}\n  description = CXX $out\n' +
             ('  deps = msvc' if windows else '  depfile = $out.d\n  deps = gcc'),
             f'rule late\n  command = {late_command}\n  description = CXX $out',
             f'rule link\n  command = {link}\n  description = LINK $out',
             f'rule copy\n  command = {python} -c "import shutil, sys; shutil.copy(*sys.argv[1:])" $in $out\n  description = COPY $out',
             f'rule run\n  command = {python} -c "import subprocess, sys; open(sys.argv[2], \'w\').write(\'int embedded() {{ return %d; }}\' % subprocess.call([sys.argv[1]]))" ./$in $out\n  description = RUN $out']
    headers, objects = ['gen/common/common.h'], []
    # Test data is left out, except for what is needed.
    (source / 'v8' / 'test').mkdir(parents=True, exist_ok=True)
    (source / 'v8' / 'test' / 'common.in').write_text('common')
    (source / 'v8' / 'test' / 'not needed.in').write_text('')
    lines.append('build gen/common/common.h gen/common/common.cc: generate ../../v8/test/common.in\n  target = gen/common/common')
    for part in range(PARTS):
        (source / 'src' / f'part{part}.in').write_text(f'part{part}')
        name = f'gen/part{part}/part{part}'
        before = headers[-1]
        lines.append(f'build {name}.h {name}.cc: generate ../../src/part{part}.in | {before}\n  target = {name}')
        headers.append(f'{name}.h')
    everything = ' '.join(headers)
    for part in range(PARTS):
        lines.append(f'build obj/part{part}/made.obj: cxx gen/part{part}/part{part}.cc || {everything}')
        objects.append(f'obj/part{part}/made.obj')
        for number in range(FILES):
            file = source / 'src' / f'part{part}' / f'file{number}.cc'
            file.parent.mkdir(exist_ok=True)
            file.write_text(''.join(f'#include "{header}"\n' for header in headers) +
                            f'int use_{part}_{number}() {{ return part{part}() + common(); }}\n')
            lines.append(f'build obj/part{part}/file{number}.obj: cxx ../../src/part{part}/file{number}.cc || {everything}')
            objects.append(f'obj/part{part}/file{number}.obj')
    (source / 'src' / 'main.cc').write_text('int main() { return 0; }\n')
    lines += ['build obj/main.obj: cxx ../../src/main.cc', f'build writer.exe: link obj/main.obj {" ".join(objects)}',
              'build gen/v8/embedded.S: run writer.exe', 'build obj/v8/embedded.obj: late gen/v8/embedded.S',
              f'build chrome.exe: link obj/main.obj obj/v8/embedded.obj {" ".join(objects)}',
              *(f'build {name}: copy chrome.exe' for name in ('setup.exe', 'chrome.7z', 'mini_installer.exe')),
              'build chrome: phony chrome.exe', 'build mini_installer: phony mini_installer.exe setup.exe chrome.7z', 'default chrome']
    for folder in ['gen/common', 'gen/v8', *(f'gen/part{part}' for part in range(PARTS))]:
        (out / folder).mkdir(parents=True, exist_ok=True)
    (out / 'build.ninja').write_text('\n'.join(lines) + '\n')
    (out / 'build.ninja.d').write_text('build.ninja: ../../src/BUILD.gn\n')
    (out / 'args.gn').write_text('')
    state = source / '.serpents_originals'
    state.mkdir(exist_ok=True)
    (state / 'files.txt').write_text('changed src/part0/file0.cc\nchanged src/part1/file1.cc\n')
