# trim.py : a smaller wine64.tar. What no game asks for stays out; a file that is there twice becomes a link
import tarfile,re,io,hashlib
t=tarfile.open('w64/wine64.tar'); o=tarfile.open('w64/wine-s.tar','w',format=tarfile.PAX_FORMAT)
OUT=re.compile(r'(winedbg|dbghelp_|mshtml|ieframe|iexplore|wineps|winegstreamer|wordpad|winhlp32|msxml30|aero\.msstyles|sapi\.|winemine|/resources/themes/.*|/spool/|hhctrl|jscript\.|vbscript|winefile|sane\.|gphoto2|twain|capi2032|winebth|winprint|localspl|schedsvc|taskschd|msi\.dll\.wasm.bak|/games/|/share/man|/include/|/share/doc|gecko|mscoree.*msi|explorerframe\.bak)',re.I)
have={}; n=0; cut=0
for m in t.getmembers():
    if OUT.search('/'+m.name) and not m.isdir(): cut+=m.size; continue
    b=t.extractfile(m).read() if m.isreg() else None
    if b and len(b)>20000:
        h=hashlib.sha256(b).digest()
        if h in have and not m.pax_headers: cut+=m.size; m.type=tarfile.SYMTYPE; m.linkname=have[h]; m.size=0; o.addfile(m); continue
        have.setdefault(h,'/'+m.name)
    n+=m.size; o.addfile(m,io.BytesIO(b) if b is not None else None)
o.close(); print('kept',n>>20,'MB, left out',cut>>20)
