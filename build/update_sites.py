#!/usr/bin/env python3
"""Refreshes pages/public/config/known-sites.txt, the well-known websites that
open without any checks.

They are the 50,000 most visited sites worldwide and the 1,000 most visited of
every country, taken from the Chrome UX Report by Google (https://developer.chrome.com/docs/crux),
which is available under CC BY 4.0.
The list is sorted, so that the browser can search it without making a table first.
"""
import gzip
import http.client
import io
import json
import subprocess
import tempfile
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit

LISTS = 'zakird/crux-top-lists'
SUFFIXES = 'https://raw.githubusercontent.com/publicsuffix/list/main/public_suffix_list.dat'
WORLD, COUNTRY = 50_000, 1_000
# Services where anybody can make pages under a name of their own, but that the
# list of endings does not have.
PAGES_BY_ANYBODY = {'canva.site', 'godaddysites.com', 'jimdofree.com', 'jimdosite.com', 'livejournal.com', 'mystrikingly.com',
                    'narod.ru', 'neocities.org', 'over-blog.com', 'site123.me', 'square.site', 'strikingly.com', 'tilda.ws',
                    'ucoz.com', 'ucoz.net', 'ucoz.org', 'ucoz.ru', 'webnode.com', 'webnode.page', 'weebly.com', 'weeblysite.com',
                    'wixsite.com', 'wixstudio.com', 'wordpress.com', 'yolasite.com'}


def download(url, tries=5):
    try:
        with urllib.request.urlopen(url, timeout=120) as response:
            return response.read()
    except (OSError, http.client.HTTPException):
        if tries == 1:
            raise
        return download(url, tries - 1)


def newest_files():
    """The newest list of every country. Asks git, because the names contain the month."""
    with tempfile.TemporaryDirectory() as folder:
        subprocess.run(['git', 'clone', '-q', '--depth', '1', '--filter=blob:none', '--no-checkout',
                        f'https://github.com/{LISTS}', folder], check=True)
        names = subprocess.run(['git', '-C', folder, 'ls-tree', '-r', '--name-only', 'HEAD', 'data/country'],
                               check=True, capture_output=True, text=True).stdout.split()
    return list({name.split('/')[2]: name for name in sorted(names)}.values())


class Suffixes:
    """Knows which endings belong to nobody (com, co.uk) or to a service that
    gives everybody a name of their own (github.io)."""

    def __init__(self, text):
        self.rules = set()
        for line in text.splitlines():
            rule = line.split()[0] if line.strip() and not line.startswith('//') else ''
            if rule:
                mark = '!' if rule.startswith('!') else '*' if rule.startswith('*.') else ''
                name = rule.removeprefix('!').removeprefix('*.')
                self.rules.add(mark + '.'.join(part.encode('idna').decode() for part in name.split('.')))
        # The owners of such services: "amazonaws.com" must not make every page on it well known.
        names = [rule.lstrip('!*').split('.') for rule in self.rules]
        self.shared = PAGES_BY_ANYBODY | {'.'.join(parts[i:]) for parts in names for i in range(len(parts))}

    def site(self, host):
        """The part of a host that has one owner, or None."""
        parts = host.split('.')
        for i in range(len(parts)):
            name, parent = '.'.join(parts[i:]), '.'.join(parts[i + 1:])
            if '!' + name in self.rules:
                return name
            if name in self.rules or '*' + parent in self.rules or i == len(parts) - 1:
                site = '.'.join(parts[i - 1:]) if i else None
                return None if site in self.shared else site
        return None


def hosts(data, best):
    with gzip.open(io.BytesIO(data), 'rt') as lines:
        next(lines)
        for line in lines:
            origin, rank = line.rsplit(',', 1)
            if int(rank) <= best:
                yield urlsplit(origin).hostname


def main():
    raw = f'https://raw.githubusercontent.com/{LISTS}/main/'
    suffixes = Suffixes(download(SUFFIXES).decode('utf-8'))
    found = {suffixes.site(host) for host in hosts(download(raw + 'data/global/current.csv.gz'), WORLD)}
    with ThreadPoolExecutor(12) as pool:
        for data in pool.map(lambda name: download(raw + name), newest_files()):
            found |= {suffixes.site(host) for host in hosts(data, COUNTRY)}
    config = Path(__file__).resolve().parent.parent / 'pages' / 'public' / 'config'
    # The real addresses of the protected names are always well known.
    names = json.loads((config / 'protection.json').read_text(encoding='utf-8'))['names']
    found |= {domain for name in names for domain in name['domains'] if domain not in suffixes.shared}
    sites = sorted(site for site in found if site and site.isascii())
    target = config / 'known-sites.txt'
    target.write_text('\n'.join(sites) + '\n', encoding='utf-8')
    print(f'{len(sites)} sites, {target.stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
