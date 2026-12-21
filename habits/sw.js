// Change BUILD for each release. Let existing windows finish on their own
// version before activating. Only static, explicitly named files are cached.
const BUILD='1.0.0'
const base=self.registration.scope
const prefix='habits|'+base+'|', key=prefix+BUILD
const assets=['index.html','style.css','app.js','core.js','sky.js','backup.js','storage.js','manifest.webmanifest','apple.png','icon-192.png','icon-512.png','maskable.png']
  .map(path=>new URL(path,base).href)
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(key)
  await cache.addAll(assets.map(url=>new Request(url,{cache:'reload',redirect:'error'})))
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const old of await caches.keys()) if(old.startsWith(prefix)&&old!==key) await caches.delete(old)
  await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET') return
  const u=new URL(event.request.url)
  u.search=''; u.hash=''
  const url=u.href===base?assets[0]:u.href
  if(!assets.includes(url)) return
  event.respondWith((async()=>{
    const cache=await caches.open(key)
    const hit=await cache.match(url)
    if(hit) return hit
    const response=await fetch(new Request(url,{cache:'reload',redirect:'error'}))
    if(response.ok) await cache.put(url,response.clone()).catch(()=>{})
    return response
  })())
})
