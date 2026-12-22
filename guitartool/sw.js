// The precache is content-checked before the worker can install. Only handle
// this exact release's local paths. Storage and caches are per mount point.
const entries={
  "NOTICE.txt": "db6c31750e6eb49d420d1f79a066edb1cabed8f398bf1e8c59d29efe26f43435",
  "app.js": "a31905fa859d6039035351259f54a266d5839c12405989d5e8a516dc05a17d06",
  "apple.png": "a5d6dd0b6e4bdc653b29d1c475322d854d0c519f30660d0d65fb0c4467ae7698",
  "art.js": "6c39c8ff3e0a15ccdcccdfd10c9b1e34e0c247d8077cb355406dde2b5f841119",
  "catalog.js": "5fb763f89e4c631708e325850a4ab0ec61070ccfaf2736fcbca5d68e524d1d98",
  "gestures.js": "9fe3c97f162a2a4d6a1b7b3fd96a33a3f63ba65b92b7d9c3b6d61e850051d555",
  "hand.js": "4105e84cfd9a684afd7596af8caed90de57deaac22f653f8e154c02769dfcee5",
  "icon-192.png": "e27a2dd3c12cf010fdea243c0f5e0777e272375eb7f82f9152098efd91fa08ae",
  "icon-512.png": "2c23d60a402ed12dcfec47fe879ef16c459621c0e1548bcdc4d208ad4c12e607",
  "index.html": "a6186b6271eeb35dc789a7698d827bfa459f7011e761ce815b2831b01148aa1a",
  "instrument.js": "40c99db92359d879ee67f0b3496130c6b053faafc3586c73b672f9764a9ed760",
  "manifest.webmanifest": "fa4e38bc8ce71c862c63147df1b28a215157b1ed6049e337e446957f2a1edc7e",
  "music.js": "07230dbc9de87413800855ba3c36ebb280aebaaca3b6287ea7a93c8b782d55cf",
  "offline.js": "531e622b646a10bbebbb9a9a4e1fdcc38f8e8d96374fb0bb2017d517b6a9a3b7",
  "pulse.js": "57678bf17f84f140ed1d3018472e1121276b5f94c21dddce41b4a0df98687e3d",
  "recognition.js": "b4aa29a707f6e195f1e8033bdff4b484e0dc996b39166c7f0113737c3830cdc1",
  "search-worker.js": "22fe5813658a1e7ce75078a1283f03fafe5920aab9d2dab0c07f2d81ce09250c",
  "seeds.js": "67e64cea74e08d9d7b9e959af0cbe1b979da51e4883c4a35fd3f32788184d9d7",
  "sound.js": "6420276c9d00363fa7e37a192cbde051829e107935fe89bef7b8a7b528439c2d",
  "style.css": "e1073ffb885c646e05c81a072962f1137d16f52c9c6c71664af41030d5daea5c",
  "voicing.js": "c8732c84fbb8daa31ed4afc2130430a1b73efbebe0220563ec3569985b920eab",
  "wheel.js": "024dca59c353d2837b8deb261ef6c8344a1c7cd5fa0e8bdf9d0d288679f28022"
},base=self.registration.scope
const app='lila:guitar-tool:'+base+'|',name=app+'1.2.0-5efeaacfb2f289'
const url=path=>new URL(path,base).href
const urls=new Map(Object.keys(entries).map(path=>[url(path),path]))
async function populate(){
  const responses=await Promise.all(Object.keys(entries).map(async path=>{
    const r=await fetch(url(path),{cache:'reload',credentials:'same-origin'})
    if(!r.ok||r.redirected)throw Error('Missing '+path)
    const hash=await crypto.subtle.digest('SHA-256',await r.clone().arrayBuffer())
    const hex=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
    if(hex!==entries[path])throw Error('Wrong version of '+path)
    return [url(path),r]
  }))
  const c=await caches.open(name)
  await Promise.all(responses.map(([u,r])=>c.put(u,r)))
}
self.addEventListener('install',e=>e.waitUntil(populate()))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  await Promise.all((await caches.keys()).filter(k=>k.startsWith(app)&&k!==name).map(k=>caches.delete(k)))
  await self.clients.claim()
})()))
self.addEventListener('message',e=>{
  if(e.data==='apply')e.waitUntil(self.skipWaiting())
  if(e.data==='check')e.waitUntil((async()=>{
    const c=await caches.open(name)
    const complete=async()=>{const keys=new Set((await c.keys()).map(r=>r.url));return [...urls.keys()].every(u=>keys.has(u))}
    if(!await complete())await populate().catch(()=>{})
    e.ports[0].postMessage(await complete())
  })())
})
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return
  const u=new URL(e.request.url);u.hash='';u.search=''
  const path=u.href===base?url('index.html'):u.href
  if(!urls.has(path))return
  e.respondWith(caches.open(name).then(c=>c.match(path)).then(hit=>hit||fetch(e.request)))
})
