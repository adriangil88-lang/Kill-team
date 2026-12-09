const V='kt-v281',A='kt-assets';
const CORE=['./','net.js','es.js','es.json','data.json','weights.json','manifest.webmanifest','index.html','style.css','app.js','engine.js','ai.js','ai_fploy.json','view3d.js','sandbox.js','gl3d.js','fx.js','peerjs.min.js','tutorial.js','dcrop.js','camp.js','nemesis.js','ground.webp','vground.webp','tyground.webp','twground.webp','vwall.webp','vgrate.webp','sk1c.webp','sk1o.webp','sk2c.webp','sk2o.webp','sk3c.webp','sk3o.webp','skb.webp','skt0.webp','skt1.webp','skt2.webp','sks0.webp','sks1.webp','sks2.webp','mesh26.webp','vkt_A.webp','vkt_B.webp','vkt_C.webp','vkt_D.webp','vkt_E.webp','vkt_F.webp','vkt_G.webp','vkt_H.webp','vkt_I.webp','vkt_J.webp','vkt_K.webp','vkt_L.webp','vkt_M.webp','vkt_N.webp','meshes.json','mesh24.webp','mesh25.webp','data.json','weights.json','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png'];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const abs=f=>new URL(f,self.registration.scope).href;
async function getOk(u,o){let last;for(let i=0;i<4;i++){try{const r=await fetch(u,o||{cache:'reload'});if(r.ok)return r;last=new Error(u+' '+r.status)}catch(e){last=e}await sleep(400*(i+1))}throw last}
/* instalación ATÓMICA: si falla una descarga no se instala y se conserva la versión anterior (antes se ignoraban los fallos y se borraba la caché buena) */
self.addEventListener('install',e=>{e.waitUntil((async()=>{const c=await caches.open(V);
  const fr=await getOk('files.json',{cache:'no-store'});const L=await fr.clone().json();await c.put('files.json',fr);
  const all=[...new Set(CORE.concat(L.filter(f=>!/\.webp$/.test(f)&&f!=='files.json')))];
  const w=async()=>{while(all.length){const u=all.shift();await c.put(u,await getOk(u))}};
  await Promise.all([w(),w(),w(),w()]);await self.skipWaiting()})())});
async function prune(){try{const r=await(await caches.open(V)).match('files.json');if(!r)return;const ok=new Set((await r.json()).map(abs));const d=await caches.open(A);for(const q of await d.keys())if(!ok.has(q.url))await d.delete(q)}catch(_){}}
self.addEventListener('activate',e=>{e.waitUntil((async()=>{for(const k of await caches.keys())if(k!==V&&k!==A)await caches.delete(k);await prune();await self.clients.claim()})())});
const hit=async(r,u)=>(await caches.match(r))||(u.search?await caches.match(r,{ignoreSearch:true}):undefined);
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;const u=new URL(r.url);if(u.origin!==location.origin)return;
  const isCode=/\.(html|js|css|json)$|\/$/.test(u.pathname);
  e.respondWith((async()=>{
    if(isCode){ /* código: red primero (máx. 4 s) para recibir novedades; sin red, la copia guardada */
      try{const ac=new AbortController(),t=setTimeout(()=>ac.abort(),4000);const x=await fetch(r,{signal:ac.signal});clearTimeout(t);
        if(x.status===200){const cp=x.clone();caches.open(V).then(ch=>ch.put(r,cp)).catch(()=>{})}return x}
      catch(_){const m=await hit(r,u);if(m)return m;
        if(r.mode==='navigate'){const h=(await caches.match('index.html'))||(await caches.match('./'));if(h)return h}
        return new Response('',{status:504,statusText:'Sin conexion'})}}
    const m=await hit(r,u);if(m)return m;
    try{const x=await fetch(r);if(x.status===200){const cp=x.clone();caches.open(/\.webp$/.test(u.pathname)?A:V).then(ch=>ch.put(r,cp)).catch(()=>{})}return x}
    catch(_){return new Response('',{status:504,statusText:'Sin conexion'})}})())});
self.addEventListener('message',e=>{
  const d=e.data||{};if(d.t!=='precache')return;const src=e.source;
  e.waitUntil((async()=>{
    const ch=await caches.open(A);const urls=(d.urls||[]).filter(f=>/\.webp$/.test(f));let done=0,fail=0;const q=urls.slice();
    const say=o=>{try{src&&src.postMessage(Object.assign({t:'precache'},o))}catch(_){}};
    const work=async()=>{while(q.length){const u=q.shift();try{if(!(await caches.match(u))){const r=await getOk(u,{});await ch.put(u,r)}}catch(_){fail++}done++;if(done%10===0||done===urls.length)say({done,total:urls.length,fail})}};
    await Promise.all([work(),work(),work(),work(),work(),work()]);say({done:urls.length,total:urls.length,fail,end:true});
  })());
});
