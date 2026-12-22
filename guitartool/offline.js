export function install(status){
  if(!('serviceWorker' in navigator)){
    status('Offline caching unavailable. Use HTTPS in Safari.');return
  }
  const sw=navigator.serviceWorker
  let applying=false
  sw.addEventListener('controllerchange',()=>{if(applying)location.reload()})
  sw.register('./sw.js',{scope:'./',updateViaCache:'none'}).then(reg=>{
    const check=()=>{
      if(reg.waiting&&reg.active){
        status('An update is available. Stop playback and tap Update ready.',()=>{
          applying=true
          if(reg.waiting)reg.waiting.postMessage('apply')
          else location.reload()
        })
      }else if(reg.active?.state==='activated'){
        const channel=new MessageChannel()
        channel.port1.onmessage=e=>status(e.data?'Ready offline':'Cache incomplete. Reopen online to retry.')
        reg.active.postMessage('check',[channel.port2])
      }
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
