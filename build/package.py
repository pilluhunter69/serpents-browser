#!/usr/bin/env python3
"""Puts the finished Windows version together, on Linux:

  package.py BROWSER VERSION OUT

BROWSER is the folder made by "build/windows/build.py collect", or an installer
made by this script, to put newer pages or other pictures into it. The result is
OUT/Serpents-Browser-Setup.exe and OUT/Serpents-Browser-portable.zip.

This adds everything that is not Chromium: the pages (pages/), the Discord
helper (helper/) and the pictures (assets/). It takes a minute, while Chromium
takes hours, so changes to those parts are quick to try.

Needs node, go, 7z, x86_64-w64-mingw32-g++ and x86_64-w64-mingw32-windres.
"""
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MINGW = 'x86_64-w64-mingw32-'


def run(*command, **options):
    print('+', *command, flush=True)
    subprocess.run([str(part) for part in command], check=True, **options)


def extension_id():
    header = (ROOT / 'patches' / 'serpents' / 'pages.patch').read_text(encoding='utf-8')
    return re.search(r'kExtensionId\[\] = "([a-p]{32})"', header).group(1)


def add_resources(resources, version, system):
    """Adds the pages and the helper to the "resources" folder of a browser."""
    run('node', 'build.mjs', version, cwd=ROOT / 'pages')
    shutil.rmtree(resources / 'serpents', ignore_errors=True)
    shutil.copytree(ROOT / 'pages' / 'dist' / 'serpents', resources / 'serpents')

    folder = resources / 'serpents_helper'
    folder.mkdir(parents=True, exist_ok=True)
    program = folder / ('serpents-helper.exe' if system == 'windows' else 'serpents-helper')
    flags = '-s -w' + (' -H=windowsgui' if system == 'windows' else '')
    run('go', 'build', '-trimpath', '-buildvcs=false', '-ldflags', flags, '-o', program, '.', cwd=ROOT / 'helper',
        env=dict(os.environ, GOOS=system, GOARCH='amd64', CGO_ENABLED='0'))
    (folder / 'com.serpents.helper.json').write_text(json.dumps({
        'name': 'com.serpents.helper',
        'description': 'Connects Serpents Browser to Discord',
        # Windows looks next to this file, other systems need the whole path.
        'path': program.name if system == 'windows' else str(program),
        'type': 'stdio',
        'allowed_origins': [f'chrome-extension://{extension_id()}/'],
    }, indent=2) + '\n', encoding='utf-8')


def build_installer(target, version, work):
    numbers = ','.join((re.findall(r'\d+', version) + ['0'] * 4)[:4])
    resources = work / 'installer.res'
    run(MINGW + 'windres', f'-DVERSION_NUMBERS={numbers}', f'-DVERSION_TEXT=\\"{version}\\"', 'installer.rc',
        '-O', 'coff', '-o', resources, cwd=ROOT / 'installer')
    run(MINGW + 'g++', '-std=c++20', '-O2', '-Wall', '-Wextra', '-Wno-missing-field-initializers', '-Werror',
        '-municode', '-mwindows', '-static', '-s', '-DUNICODE', '-D_UNICODE', '-D_WIN32_WINNT=0x0A00',
        'installer.cpp', resources, '-o', target, '-lgdiplus', '-ldwmapi', '-lshlwapi', '-lole32', '-lshell32',
        cwd=ROOT / 'installer')


FOOTER = struct.Struct('<QQ8s')
MARK = b'SERPENT1'


def write_installer(target, setup, archive):
    """Appends both files and their sizes to the program, see installer.cpp."""
    with open(target, 'ab') as output:
        for part in (setup, archive):
            with open(part, 'rb') as source:
                shutil.copyfileobj(source, output, 1 << 24)
        output.write(FOOTER.pack(setup.stat().st_size, archive.stat().st_size, MARK))


def read_installer(installer, folder):
    """The opposite of write_installer()."""
    with open(installer, 'rb') as source:
        source.seek(-FOOTER.size, os.SEEK_END)
        end = source.tell()
        setup_size, archive_size, mark = FOOTER.unpack(source.read())
        if mark != MARK:
            sys.exit(f'{installer} was not made by this script')
        source.seek(end - setup_size - archive_size)
        (folder / 'setup.exe').write_bytes(source.read(setup_size))
        (folder / 'chrome.packed.7z').write_bytes(source.read(archive_size))
    run('7z', 'x', '-bso0', f'-o{folder}', folder / 'chrome.packed.7z')


def main():
    browser, version, out = Path(sys.argv[1]).resolve(), sys.argv[2], Path(sys.argv[3]).resolve()
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as name, tempfile.TemporaryDirectory() as source_name:
        work = Path(name)
        if browser.is_file():
            read_installer(browser, Path(source_name))
            browser = Path(source_name)
        run('7z', 'x', '-bso0', f'-o{work}', browser / 'chrome.7z')
        application = work / 'Chrome-bin'
        version_folder = next(folder for folder in application.iterdir() if re.fullmatch(r'\d+(\.\d+){3}', folder.name))
        add_resources(version_folder / 'resources', version, 'windows')

        # The same two steps and settings as Chromium's own create_installer_archive.py.
        run('7z', 'a', '-bso0', '-t7z', '-mx0', work / 'chrome.7z', 'Chrome-bin', cwd=work)
        run('7z', 'a', '-bso0', '-t7z', '-m0=BCJ2', '-m1=LZMA:d27:fb128', '-m2=LZMA:d22:fb128:mf=bt2',
            '-m3=LZMA:d22:fb128:mf=bt2', '-mb0:1', '-mb0s1:2', '-mb0s2:3', work / 'chrome.packed.7z', 'chrome.7z', cwd=work)

        installer = out / 'Serpents-Browser-Setup.exe'
        build_installer(installer, version, work)
        write_installer(installer, browser / 'setup.exe', work / 'chrome.packed.7z')

        portable = out / 'Serpents-Browser-portable.zip'
        portable.unlink(missing_ok=True)
        application.rename(work / 'Serpents Browser')
        run('7z', 'a', '-bso0', '-tzip', '-mx7', portable, 'Serpents Browser', cwd=work)
    for file in (installer, portable):
        print(f'{file.name}: {file.stat().st_size / 1e6:.0f} MB')


if __name__ == '__main__':
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main()
