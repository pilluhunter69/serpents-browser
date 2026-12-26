#!/usr/bin/env python3
"""Looks for a newer Chromium for the workflow "update-chromium".

If there is one, this writes it to base.env, gives the browser its next version
(version.txt), commits that to a branch of its own and tells the workflow which
commit to build ("ref"). A Chromium that was tried before is not tried again, unless
its branch is deleted. Usage: next_chromium.py [CHROMIUM_TO_BUILD_AGAIN]
"""
import os
import re
import subprocess
import sys
from pathlib import Path

ENV = Path(__file__).with_name('base.env')
VERSION = Path(__file__).with_name('version.txt')
BASE = 'https://github.com/ungoogled-software/ungoogled-chromium-'


def output(*command):
    return subprocess.run(command, check=True, capture_output=True, text=True).stdout


def numbers(tag):
    return [int(number) for number in re.findall(r'\d+', tag)]


def tags(project, pattern):
    """The release tags of a base project, oldest first."""
    lines = output('git', 'ls-remote', '--tags', '--refs', f'{BASE}{project}.git').splitlines()
    return sorted((tag for tag in (line.rpartition('/')[2] for line in lines) if re.fullmatch(pattern, tag)), key=numbers)


def next_version():
    """The version in version.txt, counted one up if that one is published already."""
    version = VERSION.read_text(encoding='utf-8').strip()
    if output('git', 'ls-remote', 'origin', f'refs/tags/v{version}'):
        major, minor, patch = numbers(version)
        version = f'{major}.{minor}.{patch + 1}'
        VERSION.write_text(version + '\n', encoding='utf-8')
    return version


def main():
    text = ENV.read_text(encoding='utf-8')
    current = re.search(r'^WINDOWS_BASE_TAG=(.+)$', text, re.M)[1]
    newest = tags('windows', r'\d+(\.\d+){3}-\d+\.\d+')[-1]
    chromium = newest.partition('-')[0]
    again = sys.argv[1:] == [chromium]
    if numbers(newest) <= numbers(current) and not again:
        return print(f'{current} is the newest')
    branch = f'chromium-{newest}'
    if output('git', 'ls-remote', 'origin', f'refs/heads/{branch}') and not again:
        return print(f'{newest} was tried before')

    changes = {'CHROMIUM_VERSION': chromium, 'WINDOWS_BASE_TAG': newest}
    # The Linux preview is only for testing, so it can stay behind.
    linux = [tag for tag in tags('portablelinux', r'\d+(\.\d+){3}-\d+') if tag.startswith(f'{chromium}-')]
    if linux:
        changes['LINUX_BASE_TAG'] = linux[-1]
    for name, value in changes.items():
        text = re.sub(rf'^{name}=.+$', f'{name}={value}', text, flags=re.M)
    ENV.write_text(text, encoding='utf-8')
    version = next_version()
    author = ['-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com']
    # Nothing changes when a version of our own is published with the same Chromium.
    output('git', *author, 'commit', '--allow-empty', '-am', f'Version {version}: Chromium {chromium}')
    output('git', 'push', '--force', 'origin', f'HEAD:refs/heads/{branch}')
    result = {'ref': output('git', 'rev-parse', 'HEAD').strip(), 'branch': branch, 'chromium': chromium, 'version': version}
    print(result)
    with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as file:
        file.writelines(f'{name}={value}\n' for name, value in result.items())


if __name__ == '__main__':
    main()
