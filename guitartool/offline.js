export function install(status){
  if(!('serviceWorker' in navigator)){
    status('Offline caching unavailable. Use HTTPS in Safari.');return
  }
  const sw=navigator.serviceWorker
  let applying=false
  sw.addEventListener('controllerchange',()=>{if(applying)location.reload()})
  sw.register('./sw.js',{scope:'./',updateViaCache:'none'}).then(reg=>{
    let seen,serial=0
    const check=()=>{
      const id=++serial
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
        channel.port1.onmessage=e=>id===serial&&status(e.data?'Ready offline':'Cache incomplete. Reopen online to retry.')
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
