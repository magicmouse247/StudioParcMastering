// The precache is content-checked before the worker can install. Only handle
// this exact release's local paths. Storage and caches are per mount point.
const entries={
  "NOTICE.txt": "3827cbbdcc15a96391447280ac604067fbea152fa9537363034d39cdeb5eb173",
  "app.js": "4f46a4986d62e561e89db7d72914a901e9a3d4a5c72d04133c505c912a5dd29b",
  "apple.png": "a5d6dd0b6e4bdc653b29d1c475322d854d0c519f30660d0d65fb0c4467ae7698",
  "art.js": "5df5a243c6dd17a5a57b916c84792aa3489a7848d5a8b83fba52a0aa9d8014cc",
  "catalog.js": "5fb763f89e4c631708e325850a4ab0ec61070ccfaf2736fcbca5d68e524d1d98",
  "gestures.js": "9fe3c97f162a2a4d6a1b7b3fd96a33a3f63ba65b92b7d9c3b6d61e850051d555",
  "hand.js": "4105e84cfd9a684afd7596af8caed90de57deaac22f653f8e154c02769dfcee5",
  "icon-192.png": "e27a2dd3c12cf010fdea243c0f5e0777e272375eb7f82f9152098efd91fa08ae",
  "icon-512.png": "2c23d60a402ed12dcfec47fe879ef16c459621c0e1548bcdc4d208ad4c12e607",
  "index.html": "3b1b2ad3e2aea61f5d8b0a7ddae41d552dbf52d47b3e275cb928db1d739f9f30",
  "instrument.js": "40c99db92359d879ee67f0b3496130c6b053faafc3586c73b672f9764a9ed760",
  "manifest.webmanifest": "fa4e38bc8ce71c862c63147df1b28a215157b1ed6049e337e446957f2a1edc7e",
  "music.js": "07230dbc9de87413800855ba3c36ebb280aebaaca3b6287ea7a93c8b782d55cf",
  "offline.js": "5d006e6afcedc10fa78bf81d43c2a3afa9d7401f8857dd2e2f0e039fea093242",
  "pulse.js": "80d90a30a5181b5766d2463b6731ae33e6c7c9d107c51eb67aae4bf62816af6f",
  "recognition.js": "b4aa29a707f6e195f1e8033bdff4b484e0dc996b39166c7f0113737c3830cdc1",
  "search-worker.js": "22fe5813658a1e7ce75078a1283f03fafe5920aab9d2dab0c07f2d81ce09250c",
  "seeds.js": "67e64cea74e08d9d7b9e959af0cbe1b979da51e4883c4a35fd3f32788184d9d7",
  "sound.js": "9ab728079067283fcf685d5c363f498a6fb2b75e6891a9e32273215d6b9fabfa",
  "style.css": "069af9cfed4d513a6a00a6fbb10a9f348998b2b5239a720edd7cf8a6a332d998",
  "voicing.js": "c8732c84fbb8daa31ed4afc2130430a1b73efbebe0220563ec3569985b920eab",
  "wheel.js": "42ac3b03a09a9dbb38e69f99045dfa7689613e181db15345a76f3de1dd999723"
},base=self.registration.scope
const app='lila:guitar-tool:'+base+'|',name=app+'1.1.0-b552d4838a021a'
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
