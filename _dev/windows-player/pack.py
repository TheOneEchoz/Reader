"""Makes what the Windows games add-on is built from: dist/ (the three files people download) and the add-on's source with their sizes and sums.
python pack.py REPO ENGINE SYSTEM WINE MOVABLE: the unpacked @gexemu/runtime, debian-slim.tar.zst of @gexemu/debian, and the trimmed Wine (trim.py, zst.js)"""
import sys,os,json,base64,gzip,hashlib,shutil,struct
here=os.path.dirname(os.path.abspath(__file__)); repo,eng,system,wine,mov=sys.argv[1:6]; d=here+'/dist'; os.makedirs(d,exist_ok=True)
used=[x for x in sorted(set(open(here+'/asked.txt').read().split())) if x.startswith('/rt/')]; l=[]; body=b''
used=[p for p in used if os.path.exists(eng+'/'+p[4:])]
for p in used:
    b=open(eng+'/'+p[4:],'rb').read(); l.append([p[4:],len(b)]); body+=b
j=json.dumps(l,separators=(',',':')).encode(); open(d+'/engine.gz','wb').write(gzip.compress(struct.pack('<I',len(j))+j+body,9,mtime=0))
shutil.copyfile(system,d+'/system.tar.zst'); shutil.copyfile(wine,d+'/wine.tar.zst'); F=[]
for n in ('engine.gz','system.tar.zst','wine.tar.zst'):
    b=open(d+'/'+n,'rb').read(); F.append({'name':n,'size':len(b),'sha':hashlib.sha256(b).hexdigest(),'sha1':hashlib.sha1(b'blob %d\0'%len(b)+b).hexdigest()}); print(F[-1])
t=open(here+'/addon.js',encoding='utf-8').read(); m=open(mov,encoding='utf-8').read().split('if (typeof module')[0].strip()
t=t.replace('/*FILES*/[]',json.dumps(F)).replace("/*HOST*/''",json.dumps(open(here+'/host.html',encoding='utf-8').read().strip().replace('/*HOLD*/',base64.b64encode(open(here+'/hold.dll','rb').read()).decode()),ensure_ascii=False).replace('</script','<\\/script')).replace('/*MOVABLE*/',m)
open(repo+'/_dev/src/398-windows-games.js','w',encoding='utf-8',newline='\n').write(t)
