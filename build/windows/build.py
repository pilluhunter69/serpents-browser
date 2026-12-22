#!/usr/bin/env python3
"""Builds the Windows version on GitHub's machines, one step per call:

  build.py prepare [fast]     download the source code, apply all patches and
                              create the build files. "fast" skips the slow
                              whole-program optimisation (for test builds).
  build.py codegen            everything that is not a compile step
  build.py own                the files this project changes, to see mistakes early
  build.py shard COUNT INDEX  one part of all object files
  build.py merge DIR          join the parts in DIR
  build.py update             apply changed patches to an earlier build
  build.py link               whatever is left: the browser and its installer
  build.py collect DIR        copy the finished browser to DIR
  build.py pack DIR           save the source and build folder in pieces
  build.py unpack DIR         bring them back

This project has to be in the folder "serpents" of a checkout of
ungoogled-chromium-windows, see setup.ps1.
"""
import os
import re
import shutil
import signal
import subprocess
import sys
import time
from pathlib import Path

SERPENTS = Path(__file__).resolve().parents[2]
ROOT = SERPENTS.parent
SOURCE = ROOT / 'build' / 'src'
OUT = SOURCE / 'out' / 'Default'
NINJA = SOURCE / 'third_party' / 'ninja' / 'ninja.exe'
TAR = Path(os.environ.get('SystemRoot', r'C:\Windows')) / 'System32' / 'tar.exe'
TARGETS = ['chrome', 'mini_installer']
TEST_DATA = ['third_party/blink/web_tests', 'chrome/test/data', 'content/test/data', 'media/test/data', 'net/data',
             'v8/test', 'third_party/webgl', 'third_party/catapult/tracing/test_data', 'third_party/angle/src/tests',
             'third_party/dawn/test', 'third_party/dawn/webgpu-cts', 'third_party/webrtc/resources']
BLOCK = 100 * 1000**2
CHUNK_BLOCKS = 40
TIME_IS_UP = 'time is up'
ERROR = re.compile(r'^FAILED|error:|error C\d|fatal error|lld-link: error|: error: ')

sys.path.insert(0, str(SERPENTS / 'build'))
import shards  # noqa: E402


def run(*command, **options):
    print('+', *command, flush=True)
    return subprocess.run([str(part) for part in command], check=True, **options)


def visual_studio():
    """The environment variables of a Visual Studio command prompt."""
    vswhere = Path(os.environ['ProgramFiles(x86)']) / 'Microsoft Visual Studio' / 'Installer' / 'vswhere.exe'
    folder = subprocess.run([vswhere, '-products', '*', '-latest', '-property', 'installationPath'],
                            check=True, capture_output=True, text=True).stdout.strip()
    batch = Path(folder) / 'VC' / 'Auxiliary' / 'Build' / 'vcvars64.bat'
    text = subprocess.run(f'"{batch}" >nul && set', shell=True, check=True, capture_output=True, text=True).stdout
    variables = dict(line.split('=', 1) for line in text.splitlines() if '=' in line)
    return {**variables, 'DEPOT_TOOLS_WIN_TOOLCHAIN': '0'}


def ninja(log, hours, *arguments, show_all=False):
    """Runs ninja and keeps going after errors. Stops it in time to save the results.
    Returns its exit code or TIME_IS_UP."""
    command = [str(NINJA), '-k', '0', '-C', str(OUT), *arguments]
    print('+', *command, flush=True)
    with open(ROOT / 'build' / log, 'w', encoding='utf-8', errors='replace') as output:
        process = subprocess.Popen(command, env=visual_studio(), cwd=SOURCE, stdout=output, stderr=subprocess.STDOUT,
                                   creationflags=subprocess.CREATE_NEW_PROCESS_GROUP)
        end, stopped = time.time() + hours * 3600, False
        while process.poll() is None:
            if time.time() > end:
                print(TIME_IS_UP)
                stopped = True
                process.send_signal(signal.CTRL_BREAK_EVENT)
                try:
                    process.wait(300)
                except subprocess.TimeoutExpired:
                    process.kill()
                break
            time.sleep(5)
    lines = (ROOT / 'build' / log).read_text(encoding='utf-8', errors='replace').splitlines()
    if show_all:
        print(*[line[:500] for line in lines if not line.startswith('[')][:1500], sep='\n')
    print(*lines[-5:], sep='\n')
    errors = [line for line in lines if ERROR.search(line)]
    (ROOT / 'build' / 'errors.txt').write_text('\n'.join(errors[:300]) + '\n' if errors else '', encoding='utf-8')
    return TIME_IS_UP if stopped else process.returncode


def apply_changes():
    for script in ('apply_patches.py', 'overlay.py'):
        run(sys.executable, SERPENTS / 'build' / script, SOURCE)


def prepare(*mode):
    """Runs the first half of the base project's build script, with our changes in between."""
    text = (ROOT / 'build.py').read_text(encoding='utf-8')
    middle = text.index('    # Check if rust-toolchain folder has been populated\n')
    end = text.index('    # Ninja commandline\n')
    ours = '    from build_serpents import apply_changes\n    apply_changes()\n\n'
    rest = text[text.index("if __name__ == '__main__':"):]
    (ROOT / 'prepare_serpents.py').write_text(text[:middle] + ours + text[middle:end] + '\n\n' + rest, encoding='utf-8')
    (ROOT / 'build_serpents.py').write_text(
        'import sys\nfrom pathlib import Path\n'
        "sys.path.insert(0, str(Path(__file__).parent / 'serpents' / 'build' / 'windows'))\n"
        'import importlib.util\n'
        "spec = importlib.util.spec_from_file_location('serpents_windows', sys.path[0] + '/build.py')\n"
        'module = importlib.util.module_from_spec(spec)\nspec.loader.exec_module(module)\n'
        'apply_changes = module.apply_changes\n', encoding='utf-8')
    with open(ROOT / 'flags.windows.gn', 'a', encoding='utf-8') as flags:
        # This would make Chromium's own settings pages open a little faster, but
        # needs half of the browser compiled before anything else can start.
        flags.write('\nenable_webui_generate_code_cache=false\n')
        if 'fast' in mode:
            flags.write('use_thin_lto=false\n')
    run(sys.executable, 'prepare_serpents.py', '--ci', cwd=ROOT)


def codegen():
    shards.codegen(OUT, NINJA)
    # When the time is up, the next machines make the rest themselves.
    if ninja('codegen.log', 3.5, '-f', 'codegen.ninja', 'serpents_codegen') not in (0, TIME_IS_UP):
        print((ROOT / 'build' / 'errors.txt').read_text(encoding='utf-8'))
        sys.exit('code generation failed')


def own():
    ninja('own.log', 1, 'build.ninja')
    ninja('own.log', 1, *shards.own_targets(OUT, NINJA), show_all=True)


def shard(count, index):
    ninja('update.log', 1, 'build.ninja')
    shards.split(OUT, NINJA, int(count), int(index))
    started = time.time()
    code = ninja('shard.log', 5, '-f', 'shard.ninja', 'serpents_shard')
    print('ninja finished with code', code)
    part = ROOT / 'build' / 'part'
    part.mkdir(exist_ok=True)
    files = [file.relative_to(OUT).as_posix() for file in OUT.rglob('*')
             if file.suffix != '.ninja' and file.is_file() and file.stat().st_mtime > started - 1]
    (part / 'files.txt').write_text('\n'.join(files) + '\n', encoding='utf-8')
    print(len(files), 'new files')
    compress([TAR, '-cf', '-', '--format=pax', '-C', OUT, '-T', part / 'files.txt'], part / 'part.tar.zst')
    shutil.copy2(ROOT / 'build' / 'errors.txt', part)


def merge(folder):
    records = []
    for archive in sorted(Path(folder).glob('*/part.tar.zst')):
        kept = archive.parent / 'records'
        kept.mkdir()
        extract(archive, OUT)
        for name in ('.ninja_log', '.ninja_deps'):
            if (OUT / name).exists():
                shutil.move(OUT / name, kept / name)
        records.append(kept)
        archive.unlink()
    shutil.copy2(ROOT / 'build' / 'ninja_log.before', OUT / '.ninja_log')
    shutil.copy2(ROOT / 'build' / 'ninja_deps.before', OUT / '.ninja_deps')
    shards.merge(OUT, records)


def link():
    code = ninja('link.log', 5, *TARGETS)
    (ROOT / 'build' / 'link.status').write_text(str(code), encoding='utf-8')


def collect(folder):
    """Copies the finished browser: chrome.7z has all its files in the layout the
    installer expects, and setup.exe is the program that installs them."""
    folder = Path(folder)
    folder.mkdir(parents=True)
    for name in ('chrome.7z', 'setup.exe', 'mini_installer.exe', 'args.gn'):
        shutil.copy2(OUT / name, folder)


def compress(tar, file):
    print('+', *tar, '| zstd', file, flush=True)
    with subprocess.Popen([str(part) for part in tar], stdout=subprocess.PIPE) as source:
        subprocess.run(['zstd', '-q', '-T0', '-3', '-f', '-o', str(file)], stdin=source.stdout, check=True)
    if source.returncode:
        sys.exit(f'tar failed with code {source.returncode}')


def extract(archive, folder):
    with subprocess.Popen(['zstd', '-q', '-d', '-c', str(archive)], stdout=subprocess.PIPE) as source:
        run(TAR, '-xf', '-', '-C', folder, stdin=source.stdout)


def files_to_keep():
    """Everything the next machine needs. Test data is large and only its build files are used."""
    read_by_gn = {os.path.normcase(os.path.normpath(OUT / name.replace('\\ ', ' ')))
                  for name in re.split(r'(?<!\\)\s+', (OUT / 'build.ninja.d').read_text(encoding='utf-8')) if name}
    test_data = tuple(os.path.normcase(SOURCE / name) + os.sep for name in TEST_DATA)
    for folder, folders, names in os.walk(ROOT / 'build'):
        folders[:] = [name for name in folders if name not in ('.git', 'download_cache', 'uc_staging')]
        is_test_data = (os.path.normcase(folder) + os.sep).startswith(test_data)
        for name in names:
            path = os.path.join(folder, name)
            if not is_test_data or os.path.normcase(path) in read_by_gn:
                yield os.path.relpath(path, ROOT).replace(os.sep, '/')


def pack(folder):
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    # The records have to survive merge(), which unpacks other ones over them.
    for name in ('log', 'deps'):
        if (OUT / f'.ninja_{name}').exists():
            shutil.copy2(OUT / f'.ninja_{name}', ROOT / 'build' / f'ninja_{name}.before')
    listing = folder / 'files.txt'
    listing.write_text('\n'.join(files_to_keep()) + '\n', encoding='utf-8')
    whole = folder / 'tree.tar.zst'
    compress([TAR, '-cf', '-', '--format=pax', '-C', ROOT, '-T', listing], whole)
    listing.unlink()
    # The storage for build results does not take files of any size.
    with open(whole, 'rb') as tree:
        number = 0
        while tree.tell() < whole.stat().st_size:
            piece = folder / str(number) / 'piece'
            piece.parent.mkdir()
            with open(piece, 'wb') as target:
                for _ in range(CHUNK_BLOCKS):
                    target.write(tree.read(BLOCK))
            (piece.parent / 'size').write_text(str(piece.stat().st_size), encoding='ascii')
            print('piece', number, piece.stat().st_size)
            number += 1
    whole.unlink()


def unpack(folder):
    pieces = sorted(Path(folder).glob('*/piece'), key=lambda piece: int(re.sub(r'\D', '', piece.parent.name)))
    whole = Path(folder) / 'tree.tar.zst'
    with open(whole, 'wb') as target:
        for piece in pieces:
            with open(piece, 'rb') as source:
                shutil.copyfileobj(source, target, 1 << 24)
            piece.unlink()
    extract(whole, ROOT)
    whole.unlink()


if __name__ == '__main__':
    steps = {'prepare': prepare, 'codegen': codegen, 'own': own, 'shard': shard, 'merge': merge,
             'update': apply_changes, 'link': link, 'collect': collect, 'pack': pack, 'unpack': unpack}
    if len(sys.argv) < 2 or sys.argv[1] not in steps:
        sys.exit(__doc__)
    shards.TARGETS = TARGETS
    steps[sys.argv[1]](*sys.argv[2:])
