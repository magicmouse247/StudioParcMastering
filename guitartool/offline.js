// This manifest mirrors the runtime paths in sw.js. The release integrity
// test requires exact agreement, including every relative filename.
const assets='NOTICE.txt app.js apple.png art.js catalog.js gestures.js hand.js icon-192.png icon-512.png index.html instrument.js manifest.webmanifest music.js offline.js pulse.js recognition.js search-worker.js seeds.js sound.js style.css voicing.js wheel.js'.split(' ')
async function cached(reg,sw){
  // After a controller change, some WebKit clients retain an activating
  // wrapper or lose the transferred port. Confirm what is actually on disk.
  if(reg.waiting||!sw.controller||sw.controller.scriptURL!==new URL('sw.js',reg.scope).href)return false
  const prefix='lila:guitar-tool:'+reg.scope+'|'
  const names=(await caches.keys()).filter(n=>n.startsWith(prefix))
  if(names.length!==1||!names[0].startsWith(prefix+'1.3.0-'))return false
  const files=new Set((await (await caches.open(names[0])).keys()).map(r=>r.url))
  return assets.every(name=>files.has(new URL(name,reg.scope).href))
}
export function install(status){
  if(!('serviceWorker' in navigator)){
    status('Offline caching unavailable. Use HTTPS in Safari.');return
  }
  const sw=navigator.serviceWorker
  let applying=false
  sw.addEventListener('controllerchange',()=>{if(applying)location.reload()})
  sw.register('./sw.js',{scope:'./',updateViaCache:'none'}).then(reg=>{
    let seen,serial=0,retries=0,timer
    const check=()=>{
      clearTimeout(timer)
      const id=++serial
      // During controller replacement WebKit may briefly expose a stale
      // registration or lose the first status reply. Bound the retries.
      const retry=async()=>{
        if(id!==serial||applying)return
        if(++retries>=2){
          const complete=await cached(reg,sw).catch(()=>false)
          if(id!==serial||applying)return
          if(complete&&!reg.waiting){retries=0;status('Ready offline');return}
          if(retries>=4&&!reg.waiting){
            status('Offline status unconfirmed. Reopen online to check.')
            return
          }
        }
        check()
      }
      // A controller can claim the page before activation finishes. Wait for
      // the worker itself before asking it to report cache completeness.
      if(reg.active?.state==='activating'&&seen!==reg.active){
        seen=reg.active
        seen.addEventListener('statechange',check,{once:true})
      }
      if(reg.waiting&&reg.active){
        status('An update is available. Stop playback and tap Update ready.',()=>{
          applying=true
          if(reg.waiting)reg.waiting.postMessage('apply')
          else location.reload()
        })
      }else if(reg.active?.state==='activated'){
        const channel=new MessageChannel()
        channel.port1.onmessage=e=>{
          channel.port1.close()
          if(id!==serial)return
          clearTimeout(timer);retries=0
          status(e.data?'Ready offline':'Cache incomplete. Reopen online to retry.')
        }
        timer=setTimeout(()=>{channel.port1.close();retry()},800)
        try{reg.active.postMessage('check',[channel.port2])}catch{}
      }else if(reg.active||sw.controller)timer=setTimeout(retry,800)
    }
    function track(){
      const w=reg.installing
      w?.addEventListener('statechange',()=>{
        if(w.state==='redundant')status('Cache installation failed. Reopen online to retry.')
        else if(['installed','activated'].includes(w.state))setTimeout(check,50)
      })
    }
    track();reg.addEventListener('updatefound',track)
    sw.ready.then(check);check()
    document.addEventListener('visibilitychange',()=>{if(!document.hidden&&navigator.onLine)reg.update().catch(()=>{})})
  }).catch(()=>status('Offline files unavailable. Check HTTPS and reopen online.'))
}
