#!/usr/bin/env python3
"""Refreshes pages/public/rules/trackers.json, the list of trackers that are blocked.

The trackers come from EasyPrivacy (https://easylist.to), which is available
under CC BY-SA 3.0. This takes the parts that name tracking companies, and all
exceptions that keep websites working. The rules for single pages of single
websites are left out to keep the list small.
"""
import json
import re
import urllib.request
from pathlib import Path

SOURCE = 'https://raw.githubusercontent.com/easylist/easylist/master/easyprivacy/easyprivacy_{}.txt'
BLOCK = ['trackingservers', 'trackingservers_general', 'trackingservers_thirdparty', 'trackingservers_international',
         'trackingservers_notifications', 'trackingservers_mining', 'trackingservers_admiral',
         'thirdparty', 'thirdparty_international']
ALLOW = ['allowlist', 'allowlist_international']
# Hosts that only measure or advertise, but that EasyPrivacy leaves to EasyList.
MORE_HOSTS = ['adform.net', 'adnxs.com', 'ads-twitter.com', 'ads.linkedin.com', 'adservice.google.com', 'adsrvr.org',
              'amazon-adsystem.com', 'analytics.twitter.com', 'casalemedia.com', 'criteo.com', 'criteo.net',
              'doubleclick.net', 'google-analytics.com', 'googlesyndication.com', 'googletagservices.com',
              'moatads.com', 'openx.net', 'outbrain.com', 'pubmatic.com', 'quantserve.com', 'rlcdn.com',
              'rubiconproject.com', 'serving-sys.com', 'sharethrough.com', 'smartadserver.com', 'taboola.com',
              'teads.tv', 'yieldmo.com', 'zedo.com']
# The Facebook pixel. The rest of these hosts is needed to sign in with Facebook.
MORE_RULES = ['||connect.facebook.net^*/fbevents.js$third-party', '||facebook.com/tr^$third-party']

TYPES = {'script': 'script', 'image': 'image', 'xmlhttprequest': 'xmlhttprequest', 'xhr': 'xmlhttprequest',
         'subdocument': 'sub_frame', 'stylesheet': 'stylesheet', 'ping': 'ping', 'websocket': 'websocket',
         'media': 'media', 'font': 'font', 'object': 'object', 'other': 'other'}
HOST_ONLY = re.compile(r'\|\|([a-z0-9-]+(?:\.[a-z0-9-]+)+)\^')


def convert(line):
    """Turns one line of the list into the condition of a rule. Returns None if
    it uses something the browser does not know."""
    pattern, _, options = line.partition('$')
    if not pattern.isascii() or pattern.startswith('/') or '#' in pattern or len(pattern.strip('|*^')) < 4:
        return None
    condition = {'urlFilter': pattern}
    types, not_types, sites, not_sites = [], [], [], []
    for option in filter(None, options.split(',')):
        name, _, value = option.partition('=')
        negative, name = name.startswith('~'), name.lstrip('~')
        if name in TYPES:
            (not_types if negative else types).append(TYPES[name])
        elif name in ('third-party', '3p'):
            condition['domainType'] = 'firstParty' if negative else 'thirdParty'
        elif name == 'match-case':
            condition['isUrlFilterCaseSensitive'] = True
        elif name == 'domain':
            for site in value.split('|'):
                if not site.isascii() or '*' in site or '/' in site:
                    return None
                (not_sites if site.startswith('~') else sites).append(site.lstrip('~').lower())
        else:
            return None
    if types:
        condition['resourceTypes'] = sorted(set(types))
    elif not_types:
        condition['excludedResourceTypes'] = sorted({'main_frame', *not_types})
    if sites:
        condition['initiatorDomains'] = sorted(set(sites))
    if not_sites:
        condition['excludedInitiatorDomains'] = sorted(set(not_sites))
    return condition


def lines(names):
    for name in names:
        with urllib.request.urlopen(SOURCE.format(name), timeout=60) as response:
            for line in response.read().decode('utf-8').splitlines():
                if line.strip() and not line.startswith('!') and '##' not in line and '#?#' not in line and '#@#' not in line:
                    yield line.strip()


def main():
    hosts, block, allow, skipped = set(MORE_HOSTS), [], [], 0
    for line in [*MORE_RULES, *lines(BLOCK)]:
        pattern, _, options = line.partition('$')
        host = HOST_ONLY.fullmatch(pattern)
        if host and options in ('', 'third-party'):
            hosts.add(host.group(1))
        elif condition := convert(line):
            block.append(condition)
        else:
            skipped += 1
    for line in lines(ALLOW):
        if line.startswith('@@') and (condition := convert(line[2:])):
            allow.append(condition)
        else:
            skipped += 1

    # A host includes its subdomains, so those need no entry of their own.
    parents = lambda host: ('.'.join(host.split('.')[i:]) for i in range(1, host.count('.')))
    hosts = sorted(host for host in hosts if not any(parent in hosts for parent in parents(host)))
    # Visiting the website of such a company still works: only requests from other sites are blocked.
    conditions = [('block', {'requestDomains': hosts, 'domainType': 'thirdParty'})]
    conditions += [('block', condition) for condition in block] + [('allow', condition) for condition in allow]
    rules = [{'id': number, 'priority': 1 if action == 'block' else 2, 'action': {'type': action}, 'condition': condition}
             for number, (action, condition) in enumerate(conditions, 1)]
    target = Path(__file__).resolve().parent.parent / 'pages' / 'public' / 'rules' / 'trackers.json'
    target.write_text('[\n' + ',\n'.join(json.dumps(rule, separators=(',', ':')) for rule in rules) + '\n]\n', encoding='utf-8')
    print(f'{len(hosts)} hosts, {len(block)} other rules, {len(allow)} exceptions, {skipped} lines skipped, '
          f'{target.stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
