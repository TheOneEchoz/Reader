#!/usr/bin/env python3
"""Builds the website from src/ (the app in parts, joined in name order) + changelog.json.
   python3 build.py beta     -> ../beta/ (the site's experimental folder)   (experimental: every changelog entry, EXP features on)
   python3 build.py stable   -> ../ (the site's root)        (normal: entries marked "beta" left out)
   python3 build.py beta OUT -> OUT/ (for testing)
   python3 build.py beta OUT --without games,sounds -> without those parts (parts.json), for testing that the rest works alone
   python3 build.py addon games "What is new" -> a new version of that add-on, for people to get without a new version of the app (addons.json)
   python3 build.py addon games               -> the same version again: its code changed, and nobody has that version yet
   python3 build.py main                      -> the app itself gets a new version: from now on it wants at least the add-ons of today
   python3 build.py join FILE -> only joins src/ into one file, nothing filled in (what modder/tools/parts.py reads)
The version is the newest changelog entry the channel shows. Other files (scripts, icons, wasm) are copied from
the existing site folder unless they already exist in OUT."""
import hashlib, json, os, re, shutil, sys
skip = set()
if '--without' in sys.argv: i = sys.argv.index('--without'); skip = set(sys.argv[i + 1].split(',')); del sys.argv[i:i + 2]
ch = sys.argv[1]; assert ch in ('beta', 'stable', 'join', 'addon', 'main')
here = os.path.dirname(os.path.abspath(__file__))
parts = json.load(open(os.path.join(here, 'parts.json'), encoding='utf-8'))
d = os.path.join(here, 'src')
names = lambda: sorted(f for f in os.listdir(d) if re.match(r'\d{3}-.*\.(html|css|js)$', f))
read = lambda f: open(os.path.join(d, f), encoding='utf-8').read()
def join(whole=False):
    assert not skip - set(parts), 'no such part'; assert not skip or len(sys.argv) > 2, 'only for testing: say where to'
    out = {n for p in parts if p in skip or ('file' in parts[p] and not whole) for n in parts[p]['files']}  # (a part with a file of its own is not in the page)
    return ''.join(read(f) for f in names() if f[:3] not in out)
if ch == 'join':
    open(sys.argv[2], 'w', encoding='utf-8', newline='\n').write(join(True)); sys.exit()
# the add-ons' own versions. v: the version; app: the app it needs, at least; base: the version this app needs, at least; sha: of its code
listf = os.path.join(here, 'addons.json'); listed = json.load(open(listf, encoding='utf-8'))
code = lambda p: ''.join(read(f) for f in names() if f[:3] in parts[p]['files'])
sha = lambda t: hashlib.sha256(t.encode('utf-8')).hexdigest()
if ch in ('addon', 'main'):
    now = json.load(open(os.path.join(here, 'changelog.json'), encoding='utf-8'))[0]['v']
    if ch == 'main':
        listed['main'] = now
        for x in listed['addons'].values(): x['base'] = x['v']
    else:
        p = sys.argv[2]; x = listed['addons'].setdefault(p, {'v': 0, 'base': 0})
        if len(sys.argv) > 3: x['v'] += 1; x['new'] = sys.argv[3]
        x['app'] = now; x['sha'] = sha(code(p)); print(f"{p}: version {x['v']}, needs the app from v{now} on")
    json.dump(listed, open(listf, 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1); sys.exit()
site = os.path.join(here, '..') if os.path.isdir(os.path.join(here, '..', 'beta')) else os.path.join(here, '..', 'reader')  # the website: this repo's root
out = sys.argv[2] if len(sys.argv) > 2 else (os.path.join(site, 'beta') if ch == 'beta' else site)
src = join()
log = json.load(open(os.path.join(here, 'changelog.json'), encoding='utf-8'))
if ch == 'stable': log = [c for c in log if not c.get('beta')]
top = log[0]; v = top['v']
assert bool(top.get('beta')) == (ch == 'beta'), 'the newest changelog entry must match the channel'
if ch == 'beta': assert listed['main'] == v, 'a new version of the app: python3 build.py main'
def rep(pat, new):
    global src
    src, n = re.subn(pat, lambda m: new, src, count=1, flags=re.S); assert n == 1, pat
rep(r"const APP_VERSION = 0; //", f"const APP_VERSION = {v}; //")
rep(r"const CHANGELOG = \[\]; // replaced", "const CHANGELOG = " + json.dumps(log, ensure_ascii=False) + "; // replaced")
rep(r"const APP_CHANNEL = 'stable'; //", f"const APP_CHANNEL = '{ch}'; //")
os.makedirs(out, exist_ok=True)
# add-ons in files of their own: downloaded by the app when somebody gets them (150-add-ons.js), which only takes the very files that addons.json names.
# The page itself says nothing of them but the lowest versions it works with, so an add-on's new version leaves it as it is.
addons = {}
for p, x in parts.items():
    if 'file' not in x: continue
    if p in skip: open(os.path.join(out, x['file']), 'w').close(); continue
    a = listed['addons'][p]; assert a['sha'] == sha(code(p)), f'{p} has changed: python3 build.py addon {p} "What is new" (or without the words, while nobody has version {a["v"]} yet)'
    body = f'/* add-on {p} {a["v"]} */\n' + code(p)
    open(os.path.join(out, x['file']), 'w', encoding='utf-8', newline='\n').write(body)
    raw = body.encode('utf-8'); addons[p] = {'v': a['v'], 'app': a['app'], **{k: a[k] for k in ('name', 'about', 'adds', 'icon', 'desk', 'opens', 'new') if k in a}, 'file': x['file'], 'size': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}
rep(r"const ADDON_BASE = \{\}; // replaced[^\n]*", "const ADDON_BASE = " + json.dumps({p: a['base'] for p, a in listed['addons'].items() if a['base']}) + ';')
json.dump({'addons': addons}, open(os.path.join(out, 'addons.json'), 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1)
open(os.path.join(out, 'index.html'), 'w', encoding='utf-8', newline='\n').write(src)
pics = os.path.join(here, 'addon-pictures')  # what the store shows of each
if os.path.isdir(pics): shutil.copytree(pics, os.path.join(out, 'addon-pictures'), dirs_exist_ok=True)
# shared files: take them from the site folder of the same channel if missing
base = os.path.join(site, 'beta') if ch == 'beta' else site
shell = ['Sortable.min.js', 'apple-touch-icon.png', 'capacitor.js', 'icon-192.png', 'icon-512.png', 'jbig2.wasm', 'jsQR.js', 'jszip.min.js',
         'manifest.webmanifest', 'maskable-512.png', 'openjpeg.wasm', 'p2p.js', 'pdf.min.js', 'pdf.worker.min.js', 'qcms_bg.wasm', 'qrcode.js']
extra = os.path.join(here, 'files')  # new or changed shared files live here
for f in shell + (os.listdir(extra) if os.path.isdir(extra) else []):
    dst = os.path.join(out, f)
    if os.path.isdir(extra) and os.path.exists(os.path.join(extra, f)): shutil.copy(os.path.join(extra, f), dst)
    elif not os.path.exists(dst) and os.path.abspath(base) != os.path.abspath(out): shutil.copy(os.path.join(base, f), dst)
files = sorted(set(shell + [x['file'] for p, x in parts.items() if x.get('comes')] + (os.listdir(extra) if os.path.isdir(extra) else []) + ['index.html', 'addons.json']))
pre = 'tankobon-beta-' if ch == 'beta' else 'tankobon-v'
sw = open(os.path.join(here, 'sw.js'), encoding='utf-8').read()
sw = sw.replace('__CACHE__', f"{'tankobon-beta-v' if ch == 'beta' else 'tankobon-v'}{v}").replace('__PREFIX__', pre)
sw = sw.replace('__SHELL__', ', '.join("'./" + f + "'" for f in ['', 'index.html'] + [f for f in files if f != 'index.html']).replace("'./'", "'./'"))
open(os.path.join(out, 'sw.js'), 'w', encoding='utf-8', newline='\n').write(sw)
json.dump({'version': v, 'name': top['name'], 'channel': ch, 'files': files, 'addons': addons, 'notes': top['items']}, open(os.path.join(out, 'version.json'), 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1)
if ch == 'stable' and os.path.abspath(out) == os.path.abspath(site):
    shutil.copy(os.path.join(here, 'changelog.json'), os.path.join(site, 'changelog.json'))
print(f'{ch} {top["name"]} (v{v}) -> {out}')
