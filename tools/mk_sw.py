#!/usr/bin/env python3
"""Genera sw.js (instalación ATÓMICA) y añade offline.js a files.json.  Uso tras cada cambio:  python3 tools/mk_sw.py [--keep]
(sin --keep sube la versión V). CORE se conserva de la versión anterior de sw.js.
- V: código/datos y lo imprescindible, instalación atómica (si falla algo se mantiene la versión anterior).
- kt-assets: texturas y mallas (.webp); persistente, solo se poda lo que ya no está en files.json. Las descarga offline.js (aviso) o el botón del menú."""
import json, re, sys, os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
old = open('sw.js').read()
v = int(re.search(r"const V='kt-v(\d+)'", old).group(1)) + (0 if '--keep' in sys.argv else 1)
core = re.search(r"const CORE=(\[.*?\]);", old, re.S).group(1)
L = json.load(open('files.json'))
if 'offline.js' not in L:
    L.append('offline.js'); json.dump(L, open('files.json', 'w'), separators=(',', ':'), ensure_ascii=False)
open('sw.js', 'w').write("""const V='kt-v%d',A='kt-assets';
const CORE=%s;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const abs=f=>new URL(f,self.registration.scope).href;
async function getOk(u,o){let last;for(let i=0;i<4;i++){try{const r=await fetch(u,o||{cache:'reload'});if(r.ok)return r;last=new Error(u+' '+r.status)}catch(e){last=e}await sleep(400*(i+1))}throw last}
/* instalación ATÓMICA: si falla una descarga no se instala y se conserva la versión anterior (antes se ignoraban los fallos y se borraba la caché buena) */
self.addEventListener('install',e=>{e.waitUntil((async()=>{const c=await caches.open(V);
  const fr=await getOk('files.json',{cache:'no-store'});const L=await fr.clone().json();await c.put('files.json',fr);
  const all=[...new Set(CORE.concat(L.filter(f=>!/\\.webp$/.test(f)&&f!=='files.json')))];
  const w=async()=>{while(all.length){const u=all.shift();await c.put(u,await getOk(u))}};
  await Promise.all([w(),w(),w(),w()]);await self.skipWaiting()})())});
async function prune(){try{const r=await(await caches.open(V)).match('files.json');if(!r)return;const ok=new Set((await r.json()).map(abs));const d=await caches.open(A);for(const q of await d.keys())if(!ok.has(q.url))await d.delete(q)}catch(_){}}
self.addEventListener('activate',e=>{e.waitUntil((async()=>{for(const k of await caches.keys())if(k!==V&&k!==A)await caches.delete(k);await prune();await self.clients.claim()})())});
const hit=async(r,u)=>(await caches.match(r))||(u.search?await caches.match(r,{ignoreSearch:true}):undefined);
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;const u=new URL(r.url);if(u.origin!==location.origin)return;
  const isCode=/\\.(html|js|css|json)$|\\/$/.test(u.pathname);
  e.respondWith((async()=>{
    if(isCode){ /* código: red primero (máx. 4 s) para recibir novedades; sin red, la copia guardada */
      try{const ac=new AbortController(),t=setTimeout(()=>ac.abort(),4000);const x=await fetch(r,{signal:ac.signal});clearTimeout(t);
        if(x.status===200){const cp=x.clone();caches.open(V).then(ch=>ch.put(r,cp)).catch(()=>{})}return x}
      catch(_){const m=await hit(r,u);if(m)return m;
        if(r.mode==='navigate'){const h=(await caches.match('index.html'))||(await caches.match('./'));if(h)return h}
        return new Response('',{status:504,statusText:'Sin conexion'})}}
    const m=await hit(r,u);if(m)return m;
    try{const x=await fetch(r);if(x.status===200){const cp=x.clone();caches.open(/\\.webp$/.test(u.pathname)?A:V).then(ch=>ch.put(r,cp)).catch(()=>{})}return x}
    catch(_){return new Response('',{status:504,statusText:'Sin conexion'})}})())});
self.addEventListener('message',e=>{
  const d=e.data||{};if(d.t!=='precache')return;const src=e.source;
  e.waitUntil((async()=>{
    const ch=await caches.open(A);const urls=(d.urls||[]).filter(f=>/\\.webp$/.test(f));let done=0,fail=0;const q=urls.slice();
    const say=o=>{try{src&&src.postMessage(Object.assign({t:'precache'},o))}catch(_){}};
    const work=async()=>{while(q.length){const u=q.shift();try{if(!(await caches.match(u))){const r=await getOk(u,{});await ch.put(u,r)}}catch(_){fail++}done++;if(done%%10===0||done===urls.length)say({done,total:urls.length,fail})}};
    await Promise.all([work(),work(),work(),work(),work(),work()]);say({done:urls.length,total:urls.length,fail,end:true});
  })());
});
""" % (v, core))
p = 'index.html'; s = open(p).read()
if 'OFFLINE_CFG' not in s:
    inj = ('<script>window.OFFLINE_CFG={key:"kt",data:"kt-assets",list:async function(){return (await (await fetch("files.json",{cache:"no-store"})).json())}};</script>\n'
           '<script src="offline.js"></script>\n')
    t = '<script type="module" src="app.js"></script>'; assert t in s
    open(p, 'w').write(s.replace(t, inj + t, 1))
print('sw v%d' % v)
