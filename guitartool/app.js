import {tunings,presets,registry,qualities,extensions,modes,tonics,pc,hz,course,custom,named,project,clamp,pretty,toneLabel,keyOf,rootName,numberName,roots,chord,names,symbol,revise} from './music.js'
import {recognize,noteList,qualification,tiers} from './recognition.js'
import {instant,search,keyFor} from './voicing.js'
import {Sound} from './sound.js'
import {voices} from './pulse.js'
import {Taps,Dial,Sweep} from './gestures.js'
import {Wheel} from './wheel.js'
import {icon,face,rhythm,grain,head,strings,bridge} from './art.js'
import {install} from './offline.js'

const $=(q,el=document)=>el.querySelector(q), all=(q,el=document)=>[...el.querySelectorAll(q)]
const main=$('main'),dialog=$('dialog'),tabs=['Metronome','Chords','Tuning']
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const cap=s=>s[0].toUpperCase()+s.slice(1),fmt=n=>Number(n).toFixed(1)
const storage='lila:guitar-tool:v1:'+new URL('./',location.href).pathname
let noticeTimer,storageOK=true,pendingSave
function notify(s,time=4400){
  const el=$('#notice');el.textContent=s;el.hidden=false
  clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>el.hidden=true,time)
}
const defaults={tab:0,dict:false,tuning:'g6_standard',tonic:'',mode:'ionian',number:false,electric:false,a:440,pluck:false,triangle:false,
  bpm:120,beats:4,den:4,div:1,voice:0,accents:Array.from({length:16},(_,i)=>!i),
  volume:85,click:83,strings:86,tone:80,customs:[],forward:{r:0,id:'major',b:0}}
const p={...defaults}
function read(){
  try{
    const s=JSON.parse(localStorage.getItem(storage)||'{}')
    for(const k of Object.keys(p))if(typeof s[k]==='boolean'&&typeof p[k]==='boolean')p[k]=s[k]
    for(const [k,a,b] of [['tab',0,2],['a',415,466],['beats',1,16],['div',1,4],['voice',0,4],...['click','volume','strings','tone'].map(k=>[k,0,100])])
      if(Number.isInteger(s[k])&&s[k]>=a&&s[k]<=b)p[k]=s[k]
    if(typeof s.bpm==='number'&&s.bpm>=20&&s.bpm<=300)p.bpm=Math.round(s.bpm*10)/10
    if([2,4,8,16].includes(s.den))p.den=s.den
    if(Array.isArray(s.accents)&&s.accents.length===16)p.accents=s.accents.map(Boolean)
    if(tonics.includes(s.tonic))p.tonic=s.tonic
    if(modes.includes(s.mode))p.mode=s.mode
    if(!p.tonic)p.number=false
    if(s.forward&&chord(s.forward.r,s.forward.id)?.byPc[s.forward.b]&&Number.isInteger(s.forward.r)&&Number.isInteger(s.forward.b))p.forward=s.forward
    if(Array.isArray(s.customs))for(const item of s.customs){
      if(typeof item?.id==='string'&&/^local-[a-z0-9-]+$/.test(item.id)){custom(item);p.customs.push(item)}
    }
    if(tunings.some(t=>t.id===s.tuning)||p.customs.some(t=>t.id===s.tuning))p.tuning=s.tuning
  }catch{storageOK=false;notify('Local settings unavailable. Changes may last only until you close the app.')}
}
read()
function save(){
  clearTimeout(pendingSave)
  try{localStorage.setItem(storage,JSON.stringify(p));storageOK=true;return true}
  catch{storageOK=false;notify('Storage unavailable. Changes are temporary.');return false}
}
function deferSave(){clearTimeout(pendingSave);pendingSave=setTimeout(save,250)}
window.addEventListener('pagehide',()=>{if(pendingSave)save()})
const available=()=>[...tunings,...p.customs.map(custom)]
const tuning=()=>presets[p.tuning]||custom(p.customs.find(x=>x.id===p.tuning))
const key=()=>keyOf(p.tonic,p.mode)
let selected=tuning().courses.map(()=>null),findId=null,positions=[],pos=0,jobKey='',busy=false,truncated=false,failed=false
let scrolls=[0,0],wheels=[],watchers=[],cancels=[],draft=null,offStatus='Checking offline files…',update=null
const sound=new Sound(p,indicators,notify)
const taps=new Taps()
const active=(el,val)=>{if(el){el.classList.toggle('on',val);el.setAttribute('aria-pressed',!!val)}}
const radio=(id,items,value)=>`<div id="${id}" class="group">${items.map(([id,title])=>`<button data-value="${id}" aria-pressed="${id===value}" class="${id===value?'on':''}">${title}</button>`).join('')}</div>`
const choose=(id,values,value,name)=>`<span class="select"><select aria-label="${name}" id="${id}">${values.map(x=>{
  const [v,l]=Array.isArray(x)?x:[x,x]
  return `<option value="${esc(v)}" ${v===value?'selected':''}>${esc(l)}</option>`
}).join('')}</select>${icon('down')}</span>`
const textButton=(id,s,cls='pill')=>`<button class="${cls}" id="${id}">${s}</button>`
const iconButton=(id,name,label)=>`<button class="round" id="${id}" aria-label="${label}">${icon(name)}</button>`
const level=(k,label)=>`<label class="level">${label}<input type="range" min="0" max="100" value="${p[k]}" data-level="${k}"><output>${p[k]}</output></label>`
const concert=(id='concert')=>choose(id,Array.from({length:52},(_,i)=>[415+i,415+i+' Hz']),p.a,'Concert A')
function bindLevels(el){
  all('[data-level]',el).forEach(input=>input.oninput=()=>{
    const k=input.dataset.level;p[k]=+input.value
    all('[data-level="'+k+'"]').forEach(i=>{i.value=p[k];i.nextElementSibling.value=p[k]})
    sound.levels();deferSave()
  })
  const a=$('#concert,#setupA',el)
  if(a)a.onchange=()=>{
    sound.referenceOff();p.a=+a.value;all('#concert,#setupA').forEach(s=>s.value=p.a);save()
    if(p.tab===2)pegIndicators()
  }
}
function modal(title,body){
  sound.referenceOff()
  dialog.innerHTML=`<div class="sheet-head"><h2 id="sheetTitle">${title}</h2>${iconButton('close','close','Close')}</div><div class="sheet-body">${body}</div>`
  if(!dialog.open)dialog.showModal()
  $('#close').onclick=()=>dialog.close()
  dialog.onclick=e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()}}
  dialog.onsubmit=e=>e.preventDefault()
  indicators()
}
dialog.onclose=()=>{
  if(dialog.open)return
  const preview=$('#preview')
  if(preview){preview.abortGesture();cancels=cancels.filter(f=>f!==preview.abortGesture)}
  draft=null;dialog.innerHTML='';indicators()
}
function settings(){
  modal('Settings',`${level('volume','Master')}${level('click','Click')}${level('strings','Pluck')}${level('tone','Reference')}<label class="line">Concert A ${concert('setupA')}</label>
    <div class="info"><b>Guitar Tool · 1.0.0</b><p id="cacheState"></p><p>${storageOK?'Tunings and settings live on this device. Clearing site data can erase them.':'Storage unavailable. Changes are temporary.'}</p><p id="clockStatus"></p></div>`)
  bindLevels(dialog);indicators()
}
$('#settings').onclick=settings
function indicators(){
  const run=sound.running||sound.starting
  const btn=$('#play')
  if(btn){
    if(btn.dataset.run!==String(run)){
      btn.innerHTML=icon(run?'stop':'play');btn.dataset.run=run
      btn.setAttribute('aria-label',run?'Stop':'Play')
    }
    all('.beat').forEach((el,i)=>el.classList.toggle('now',sound.beat===i))
  }
  const status=$('#status'),wake=run&&['unavailable','released'].includes(sound.wakeStatus)
  let mode=wake?'wake':sound.paused?'paused':run&&p.tab!==0?'stop':!run&&update&&!draft&&!sound.reference?'update':''
  if(status.dataset.mode!==mode){
    status.dataset.mode=mode
    status.innerHTML=mode?textButton('statusBtn',({wake:'Auto-Lock help',paused:'Paused · Resume',stop:'■  Stop',update:'Update ready'})[mode]):''
    if(mode)$('#statusBtn').onclick=()=>{
      if(mode==='wake')modal('Keep the screen on','<p>The screen lock is unavailable or was released. In iPhone Settings → Display &amp; Brightness → Auto-Lock, choose Never if available. Restore your usual setting after practice. Low Power Mode or a managed device may limit this option.</p>')
      if(mode==='paused')sound.start()
      if(mode==='stop')sound.stop()
      if(mode==='update'&&!sound.running&&!sound.starting&&!dialog.open){sound.referenceOff();save();update()}
    }
  }
  if($('#cacheState'))$('#cacheState').textContent=offStatus
  if($('#clockStatus'))$('#clockStatus').textContent=run?(sound.wakeStatus==='held'?'Screen wake lock active.':'Screen wake lock unconfirmed.'):''
  if(p.tab===2)pegIndicators()
}
const instLabels={guitar6:'Guitar · 6',guitar7:'Guitar · 7',guitar12:'Guitar · 12',bass4:'Bass · 4',bass5:'Bass · 5',bass6:'Bass · 6',ukulele:'Ukulele',mandolin:'Mandolin',mandola:'Mandola',banjo5:'Banjo · 5',violin:'Violin',viola:'Viola',cello:'Cello',upright:'Upright',custom:'Custom'}
function instrument(){
  const list=[...new Set(available().map(t=>t.instrument))]
  return choose('instrument',list.map(i=>[i,instLabels[i]]),tuning().instrument,'Instrument')
}
function preset(){
  const t=tuning()
  return choose('tuning',available().filter(x=>x.instrument===t.instrument).map(x=>[x.id,x.name]),p.tuning,'Tuning')
}
function setTuning(id){
  sound.referenceOff()
  p.tuning=id;selected=tuning().courses.map(()=>null);findId=null;scrolls=[0,0];jobKey='';positions=[];pos=0;busy=false;cancelJob()
  save();render(false)
}
function bindTuning(){
  $('#instrument').onchange=e=>setTuning(available().find(t=>t.instrument===e.target.value).id)
  $('#tuning').onchange=e=>setTuning(e.target.value)
}
const timbre=()=>radio('timbre',[[0,icon('acoustic')+'Acoustic'],[1,icon('electric')+'Electric']],+p.electric)
const bindGroup=(id,action)=>all('#'+id+' [data-value]').forEach(b=>b.onclick=()=>action(+b.dataset.value))
function setElectric(v){
  p.electric=!!v;save()
  all('#timbre [data-value]').forEach(el=>active(el,+el.dataset.value===v))
  if($('#toneSwitch'))$('#toneSwitch').innerHTML=toneSwitch()
  if($('#head'))drawHead()
  all('.pad').forEach(el=>drawPad(el))
}
function cleanup(){
  for(const w of wheels)w.dispose()
  for(const o of watchers)o.disconnect()
  for(const f of cancels)f()
  wheels=[];watchers=[];cancels=[]
}
function rememberScroll(){if($('#neck'))scrolls[+p.dict]=$('#neck').scrollTop}
function render(remember=true){
  if(remember)rememberScroll()
  cleanup()
  main.className=['metro','chords','tuner'][p.tab]
  all('nav button').forEach((el,i)=>{el.setAttribute('aria-current',i===p.tab?'page':'false')})
  ;[metro,chords,tuner][p.tab]()
  indicators()
}
$('nav').innerHTML=tabs.map((t,i)=>`<button data-tab="${i}">${icon(t)}<span>${t}</span></button>`).join('')
all('nav button').forEach((b,i)=>b.onclick=()=>{
  if(i===p.tab)return
  rememberScroll();sound.referenceOff();p.tab=i;save();render(false)
})
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){for(const f of cancels)f();save()}
})
function meterDialog(){
  modal('Time signature',`<div class="meterSheet">${choose('beats',Array.from({length:16},(_,i)=>i+1),p.beats,'Beats per measure')} / ${choose('den',[2,4,8,16],p.den,'Beat unit')}</div><p>The bottom number sets the beat unit. In 6/8 each click marks an eighth note. Tap beats 1 and 4 to set two accents.</p>${textButton('apply','Set meter','pill solid wide')}`)
  $('#apply').onclick=()=>{
    p.beats=+$('#beats').value;p.den=+$('#den').value
    p.accents=Array.from({length:16},(_,i)=>!i||i===3&&p.beats===6&&p.den===8)
    sound.edit();dialog.close();save();render()
  }
}
function tempo(n){
  p.bpm=clamp(Math.round(n*10)/10,20,300)
  $('#bpm').textContent=fmt(p.bpm)
  $('#needle').setAttribute('transform','rotate('+(-101.25+(p.bpm-20)*202.5/280)+')')
  $('#dial').setAttribute('aria-valuenow',fmt(p.bpm))
  sound.edit();deferSave()
}
function exact(){
  modal('Tempo',`<form id="exact"><input id="tempo" type="text" inputmode="decimal" autocomplete="off" maxlength="6" aria-label="BPM" value="${fmt(p.bpm)}"><p>20.0 – 300.0 BPM</p><button class="pill solid wide">Set tempo</button></form>`)
  const el=$('#tempo');el.focus();el.select()
  $('#exact').onsubmit=e=>{
    e.preventDefault()
    const v=el.value.trim().replace(',','.')
    if(!/^\d{1,3}(\.\d*)?$/.test(v)||Number(v)<20||Number(v)>300){el.setCustomValidity('Enter 20.0 to 300.0 BPM.');el.reportValidity();return}
    tempo(Number(v));dialog.close()
  }
  el.oninput=()=>el.setCustomValidity('')
}
function metro(){
  main.innerHTML=`<h1>Metronome</h1>
    <div id="dialRow">${iconButton('minus','minus','Decrease by one BPM')}
      <div class="dialBox"><div id="dial" role="slider" tabindex="0" aria-label="Tempo" aria-valuemin="20" aria-valuemax="300">${face()}</div>
      <button id="exactBtn" aria-label="Enter exact tempo"><b id="bpm"></b><small>${p.den===4?'BPM':'BPM · 1/'+p.den}</small></button></div>
      ${iconButton('plus','plus','Increase by one BPM')}</div>
    <div id="transport">${textButton('tap','Tap')}${textButton('play',icon('play'),'pill solid')}</div>
    <div class="metroRows">
    <div class="meter"><div><label>Time sig.</label>${textButton('signature','‹ <b>'+p.beats+' / '+p.den+'</b> ›')}</div>
    <div><label>Subdivision</label><div id="division">${[1,2,3,4].map(i=>`<button class="round" aria-label="${i===1?'No subdivision':i+' pulses per beat'}" data-value="${i}">${p.den===4?rhythm(i):i===1?'Off':'×'+i}</button>`).join('')}</div></div></div>
    <div class="accents"><label>Accents</label><div id="beatsRow" class="${p.beats>8?'many':''}">${p.accents.slice(0,p.beats).map((v,i)=>`<button aria-label="Accent beat ${i+1}" class="beat" data-value="${i}"><span>${i+1}</span></button>`).join('')}</div></div>
    <div class="clickRow"><label>Click sound</label>${radio('sounds',voices.map((s,i)=>[i,s]),p.voice)}</div>
    ${level('click','Click level')}</div>`
  bindLevels(main)
  $('#play').onclick=()=>sound.running||sound.starting?sound.stop():sound.start()
  $('#tap').onclick=e=>{const v=taps.tap(e.timeStamp);if(v!==null)tempo(v)}
  $('#minus').onclick=()=>tempo(p.bpm-1);$('#plus').onclick=()=>tempo(p.bpm+1)
  $('#signature').onclick=meterDialog
  const set=()=>{
    all('.beat').forEach((el,i)=>active(el,p.accents[i]))
    all('#division button').forEach((el,i)=>active(el,p.div===i+1))
    all('#sounds button').forEach((el,i)=>active(el,p.voice===i))
  }
  for(const [id,k] of [['division','div'],['sounds','voice'],['beatsRow','accents']])bindGroup(id,v=>{
    if(k==='accents')p.accents[v]=!p.accents[v];else p[k]=v
    set();sound.edit();save()
  })
  set();tempo(p.bpm)
  let dial=null,rect,pointer,origin,drag=false
  const box=$('.dialBox'),surface=$('#dial')
  const reset=()=>{dial=null;pointer=null}
  cancels.push(reset)
  box.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||dial)return
    rect=box.getBoundingClientRect()
    origin=e;drag=false;pointer=e.pointerId
    const r=rect.width/2
    dial=new Dial(p.bpm,e.clientX-rect.left-r,e.clientY-rect.top-r,e.timeStamp,.8*r)
    box.setPointerCapture(pointer)
  }
  box.onpointermove=e=>{
    if(!dial||pointer!==e.pointerId)return
    if(!drag&&Math.hypot(e.clientX-origin.clientX,e.clientY-origin.clientY)<2)return
    drag=true
    const v=dial.move(e.clientX-rect.left-rect.width/2,e.clientY-rect.top-rect.width/2,e.timeStamp)
    if(v!==p.bpm)tempo(v)
  }
  box.onpointerup=e=>{
    if(e.pointerId!==pointer)return
    if(!drag&&origin.target.closest('#exactBtn'))exact()
    reset()
  }
  box.onlostpointercapture=box.onpointercancel=e=>{if(e.pointerId===pointer)reset()}
  surface.onkeydown=e=>{if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();tempo(p.bpm+(['ArrowUp','ArrowRight'].includes(e.key)?1:-1)*(e.shiftKey?1:.1))}}
  $('#exactBtn').onclick=e=>{if(e.detail===0)exact()}
}

function drawPad(pad){
  const t=pad.getTuning()
  pad.innerHTML=bridge(t,p.electric)+'<div class="padStrings">'+strings(t)+'</div>'
}
function bindPad(pad,getTuning,getFrets){
  pad.getTuning=getTuning;drawPad(pad)
  pad.setAttribute('role','group');pad.setAttribute('aria-label','Strum across strings or pluck a single string')
  let sweep=null,pointer=null,bounds,queue=[]
  const cancel=()=>{sweep=null;pointer=null;queue=[]}
  pad.abortGesture=cancel; cancels.push(cancel)
  const process=e=>{
    if(!sweep||pointer!==e.pointerId)return
    const events=e.getCoalescedEvents?.()||[]
    for(const a of [...events,e])sweep.step(a.clientX,a.timeStamp,a.clientY>=bounds.top&&a.clientY<=bounds.bottom)
    if(!queue.length)return
    const start=queue[0][1],range=queue.at(-1)[1]-start
    const t=getTuning(),fs=getFrets()
    queue.forEach(([i,time],j)=>{
      const ns=course(t,i,fs[i])
      if(!ns.length)return
      const offset=range>0?(time-start)*Math.min(1,16/range):j*.65
      sound.pluck(ns,i,offset/1000)
      const el=all('.wire',pad)[i]
      el.classList.add('hit');clearTimeout(el.timeout);el.timeout=setTimeout(()=>el.classList.remove('hit'),105)
    })
    queue=[]
  }
  pad.onpointerdown=e=>{
    if(e.button!==0||!e.isPrimary||sweep)return
    bounds=pad.getBoundingClientRect()
    const g=$('.padStrings',pad).getBoundingClientRect(),n=getTuning().courses.length,step=g.width/n
    pointer=e.pointerId;pad.setPointerCapture(pointer)
    sweep=new Sweep(Array.from({length:n},(_,i)=>g.left+(i+.5)*step),step,(i,time)=>queue.push([i,time]))
    process(e)
  }
  pad.onpointermove=process
  pad.onpointerup=e=>{if(pointer===e.pointerId){
    process(e);cancel()
    // Some mobile policies grant user activation only on the release.
    if(sound.ctx?.state==='suspended')sound.unlock()
  }}
  pad.onpointercancel=pad.onlostpointercapture=e=>{if(pointer===e.pointerId)cancel()}
  pad.oncontextmenu=e=>e.preventDefault()
}
function playAll(){
  const t=tuning(),fs=currentFrets()
  fs.forEach((f,i)=>{if(f!==null)sound.pluck(course(t,i,f),i,i*.022)})
}
function currentFrets(){
  return p.dict?(positions[pos]?.f||tuning().courses.map(()=>null)):selected
}
function board(t){
  const n=t.courses.length
  let rows=''
  for(let row=0;row<=t.maxPhysicalFret;row++){
    const dotted=[3,5,7,9,12,15,17,19,21,24,27,29].includes(row),nut=row===0
    const mark=dotted?`<i class="inlay ${row%12===0?'double':''}"></i>`:''
    const cells=t.courses.map((c,i)=>{
      const start=c.nutPhysicalFret
      if(row<start)return '<span></span>'
      const f=row===start?0:row
      const pitches=course(t,i,f).map(m=>pretty(named(m))).join(', ')
      return `<button data-i="${i}" data-f="${f}" aria-label="Course ${c.number}, ${!f?'open':t.fretKind==='fretted'?'fret '+f:'position '+f}, ${pitches}" class="cell ${f?'':'open'} ${!f&&!nut?'shortNut':''}"><i class="wire ${c.openMidi.length>1?'paired':''}" style="--thick:${Math.max(1,2.25-i*.25)}px"></i><span></span></button>`
    }).join('')
    rows+=`<div class="fret ${nut?'nut':''} ${dotted?'marked':''}">${nut?'':'<b>'+row+'</b>'}${mark}${cells}</div>`
  }
  return `<div id="board" class="${t.fretKind==='reference_positions'?'bowed':''} ${n>8?'narrow':''}" style="--n:${n}">
    <div id="neck"><div id="wood">${rows}</div></div>
    <div id="strip" hidden></div></div><div id="strum" class="pad"></div>`
}
let picked=null,result=null
function fretValue(t,i,f){
  const n=course(t,i,f)[0],v=pc(n)
  if(p.dict){
    const q=chord(p.forward.r,p.forward.id)
    return [toneLabel(q.byPc[v].token),v===q.rootPc]
  }
  return [pretty(picked?.spelling[v]??rootName(key(),v)),v===picked?.rootPc]
}
function paintBoard(){
  const t=tuning(),fs=currentFrets()
  all('#neck .cell').forEach(el=>{
    const i=+el.dataset.i,f=+el.dataset.f,on=fs[i]===f,token=el.lastElementChild
    el.classList.toggle('selected',on)
    el.setAttribute('aria-pressed',on)
    el.tabIndex=p.dict&&!on?-1:0
    if(on){
      const [text,root]=fretValue(t,i,f)
      token.textContent=text;token.className=(root?'root ':'')+(text.length>2?'tiny':'')
    }else{token.textContent=f===0&&fs[i]===null?'×':'';token.className=''}
  })
  updateStrip()
}
function updateStrip(){
  const neck=$('#neck'),strip=$('#strip'),t=tuning()
  if(!neck)return
  strip.hidden=neck.scrollTop<$('.nut').offsetHeight*.58
  if(strip.hidden)return
  const fs=currentFrets(),sig=JSON.stringify([fs,p.dict,p.tonic,p.mode,findId,p.forward])
  if(strip.dataset.sig===sig)return
  strip.dataset.sig=sig
  strip.innerHTML=fs.map((f,i)=>{
    const [label,root]=f==null?['×',false]:fretValue(t,i,f)
    return `<button data-lane="${i}" aria-label="Course ${t.courses[i].number}, ${f===null?'muted':f===0?'open '+label:'fret '+f+' '+label}"><span class="${f===0?'ring ':''}${root?'isRoot':''}">${label}</span>${f>0?'<small>'+f+'</small>':''}</button>`
  }).join('')
  all('button',strip).forEach((el,i)=>el.onclick=()=>{
    const f=fs[i]??0,node=$(`.cell[data-i="${i}"][data-f="${f}"]`)
    if(p.dict&&fs[i]!==null)sound.pluck(course(t,i,f),i)
    neck.scrollTop=Math.max(0,node.parentElement.offsetTop-70)
  })
}
function scrollPosition(){
  const neck=$('#neck'),shape=positions[pos]
  if(!neck||!p.dict||!shape)return
  const rows=$('#wood').children
  const top=rows[shape.lo].offsetTop
  const bottom=rows[shape.hi].offsetTop+rows[shape.hi].offsetHeight
  const free=neck.clientHeight-(bottom-top)
  neck.scrollTop=bottom<=neck.clientHeight?0:Math.max(0,top-Math.max(30,(free+28)/2))
  updateStrip()
}
function bindBoard(){
  const neck=$('#neck')
  let press
  const cancel=()=>press=null
  cancels.push(cancel)
  function commit(cell){
    const i=+cell.dataset.i,f=+cell.dataset.f
    if(p.dict){
      if(currentFrets()[i]===f)sound.pluck(course(tuning(),i,f),i)
      return
    }
    selected[i]=selected[i]===f?null:f
    if(selected[i]!==null)sound.pluck(course(tuning(),i,f),i)
    findId=null;find()
  }
  neck.onpointerdown=e=>{
    const cell=e.target.closest('.cell')
    if(!cell||e.button!==0||!e.isPrimary||press)return
    press={cell,x:e.clientX,y:e.clientY,y0:neck.scrollTop,id:e.pointerId}
  }
  const moved=e=>press&&Math.hypot(press.x-e.clientX,press.y-e.clientY)>8
  neck.onpointermove=e=>{if(moved(e))cancel()}
  neck.onpointercancel=neck.onpointerleave=e=>{if(e.pointerId===press?.id)cancel()}
  neck.onpointerup=e=>{
    if(press&&press.id!==e.pointerId)return
    if(press&&!moved(e)&&Math.abs(neck.scrollTop-press.y0)<1)commit(press.cell)
    cancel()
  }
  neck.onclick=e=>{const el=e.target.closest('.cell');if(e.detail===0&&el)commit(el)}
  neck.oncontextmenu=e=>e.preventDefault()
  neck.onscroll=()=>{cancel();updateStrip()}
  bindPad($('#strum'),tuning,currentFrets)
  // Fit whole rows at rest, keeping the normal fret targets at least 28 px.
  function fit(){
    if(neck.clientHeight===neck.lastHeight)return
    neck.lastHeight=neck.clientHeight
    const h=neck.clientHeight-$('.nut',neck).offsetHeight
    if(h<28)return
    const rows=Math.min(Math.floor(h/28),Math.max(10,Math.round(h/34)))
    neck.style.setProperty('--fretH',Math.floor(h*64/rows)/64+'px')
    if(p.dict&&positions[pos])scrollPosition()
    updateStrip()
  }
  fit()
  const observer=new ResizeObserver(fit)
  observer.observe(neck);watchers.push(observer)
}
function allNames(){
  const k=key()
  const groups=tiers.map((tier,j)=>{
    const cs=result.candidates.filter(c=>c.tier===tier)
    if(!cs.length)return ''
    return '<h3>'+['Exact','Omissions','Pedal bass','Possible rootless chords','Possible completions'][j]+'</h3>'+cs.map(c=>{
      const num=k&&result.kind==='chords'?numberName(k,c.rootPc,c.t.type):''
      const message=[num,qualification(c),tier==='rootless'?'Bass '+pretty(rootName(k,c.bassPc)):''].filter(Boolean).join(' · ')
      return `<button class="candidate ${c===picked?'chosen':''}" data-candidate="${c.identity}"><b>${c.name}</b> <small>${message}</small></button>`
    }).join('')
  }).join('')
  modal('Interpretations','<p class="pitchList">'+noteList(result,picked,k)+'</p>'+groups)
  all('[data-candidate]',dialog).forEach(el=>el.onclick=()=>{findId=el.dataset.candidate;dialog.close();find()})
}
function find(){
  const t=tuning(),k=key(),a=project(t,selected)
  result=recognize(a.orderedMidi,k)
  const sparse=result.kind!=='chords'
  picked=result.candidates.find(c=>c.identity===findId)??(!sparse?result.candidates[0]:null)
  let title='',sub='',alts=[]
  if(result.kind==='interval'||result.kind==='note'){
    title=result.kind==='interval'?cap(result.interval):pretty(named(result.bassMidi,rootName(k,result.bassPc)))
    sub=result.kind==='interval'||new Set(a.orderedMidi).size>1?noteList(result,null,k):''
    if(picked)sub= 'Possible · '+picked.name+' '+qualification(picked).replace('Possible · ','')
    else if(result.kind==='interval'&&result.candidates[0]?.tier==='exact')sub+='  ·  '+result.candidates[0].name
  }else if(picked){
    title=picked.name
    const q=qualification(picked)
    const alt=result.candidates.filter(c=>c!==picked&&['exact','omission','pedal'].includes(c.tier)).slice(0,2)
    alts=alt.map(c=>`<button data-alt="${c.identity}">${c.name}${c.tier==='exact'?'':' · '+qualification(c)}</button>`)
    sub=[numberName(k,picked.rootPc,picked.t.type),q].filter(Boolean).join(' · ')
    if(!sub&&!alts.length)sub=noteList(result,picked,k)
  }else if(result.kind==='unclassified'){title='Notes';sub=noteList(result,null,k)}
  const empty=!a.orderedMidi.length
  $('#readout').innerHTML=`<button id="clear" ${empty?'disabled':''}>Clear</button>
    <div class="reading"><div class="symbol ${title.length>10?'long':''}">${title||'<span class="empty">Tap a string</span>'}${sub&&alts.length?'<small>'+sub+'</small>':''}</div>
    <div class="alternates">${alts.length?alts.join('<i>·</i>'):sub}</div></div>
    <button id="all" ${empty?'disabled':''}>All</button>`
  $('#clear').onclick=()=>{selected=selected.map(()=>null);findId=null;find()}
  $('#all').onclick=allNames
  all('[data-alt]').forEach(el=>el.onclick=()=>{findId=el.dataset.alt;find()})
  paintBoard()
}
const cache=new Map()
let worker=null,timer=0,jobId=0,workerTimer=0
function cancelJob(){
  jobId++;clearTimeout(timer);clearTimeout(workerTimer)
  if(worker){worker.terminate();worker=null}
}
function dictionary(){
  const t=tuning(),{r,id,b}=p.forward
  const key=keyFor(t,r,id,b)
  if(jobKey===key){drawDictionary();return}
  cancelJob()
  const seq=jobId
  let initialShape
  jobKey=key;busy=false;failed=false;truncated=false
  function show(v,done){
    if(jobKey!==key||seq!==jobId)return
    const keep=busy&&positions[pos]!==initialShape&&positions[pos]?.f.join(',')
    positions=v.items;pos=keep?positions.findIndex(o=>o.f.join(',')===keep):-1
    if(pos<0)pos=v.initial
    if(!done)initialShape=positions[pos]
    busy=!done;truncated=!!v.truncated
    if(done&&!failed){
      if(cache.size>=60)cache.delete(cache.keys().next().value)
      cache.set(key,v)
    }
    if(p.tab===1&&p.dict){drawDictionary();scrollPosition()}
  }
  if(cache.has(key)){const hit=cache.get(key);cache.delete(key);show(hit,true);return}
  show(instant(t,r,id,b),false)
  function fallback(){
    if(seq!==jobId)return
    worker?.terminate();worker=null;clearTimeout(workerTimer)
    try{show(search(t,r,id,b,{budget:t.courses.length>7?13000:36000,maxMs:45}),true)}
    catch{failed=true;show(instant(t,r,id,b),true)}
  }
  timer=setTimeout(()=>{
    if(seq!==jobId)return
    try{
      worker=new Worker(new URL('./search-worker.js',import.meta.url),{type:'module'})
      workerTimer=setTimeout(fallback,2800)
      worker.onerror=e=>{e.preventDefault();fallback()}
      worker.onmessage=e=>{
        if(seq!==jobId||e.data.key!==jobKey)return
        if(e.data.error){fallback();return}
        clearTimeout(workerTimer);worker.terminate();worker=null
        show(e.data.result,true)
      }
      worker.postMessage({key,t,r,id,b})
    }catch{fallback()}
  },25)
}
function drawDictionary(){
  if(!$('#wheelRow'))return
  const k=key(),{r,id,b}=p.forward,q=chord(r,id),s=positions[pos],sp=names(q,k)
  const number=p.number&&!!k,diatonic=k&&!(q.full&~k.mask)
  const label=symbol(q,b,k),num=numberName(k,r,q.type)
  const tips=[]
  if(s?.omit.length)tips.push('no '+pretty(s.omit.join(', ')))
  if(s?.stretch)tips.push('Stretch')
  if(busy)tips.push('Searching…')
  else if(failed)tips.push('Search failed')
  else if(!s)tips.push(truncated?'Search limited · no match yet':'No shape · try another bass')
  else if(truncated)tips.push('Limited search')
  if(!tips.length&&s)tips.push(s.hi?'Fret'+(s.lo===s.hi?' ':'s ')+s.lo+(s.lo===s.hi?'':'–'+s.hi):'Open')
  $('#dictName').innerHTML=`<b class="${label.length>9?'lengthy':''}">${label}</b>${num?'<span class="'+(diatonic?'inKey':'')+'">'+num+'</span>':''}`
  $('#dictDetail').textContent=tips.join(' · ')
  $('#listen').disabled=!s
  $('#numberSwitch').hidden=!k
  all('#numberSwitch button').forEach((el,i)=>active(el,!!i===number))
  const row=(key,label,quiet=false)=>({key,label,quiet})
  wheels[0].set(roots(k).map(x=>{
    const hint=k?.byPc[x]
    const chosenQuality=x===r?extensions(q.type.quality)[0]:null
    const txt=number?(chosenQuality?numberName(k,x,chosenQuality):hint?.label??numberName(k,x,registry.major)):rootName(k,x)
    return row(x,pretty(txt),!!k&&!hint)
  }),r)
  wheels[1].set(qualities.map(v=>row(v,v)),q.type.quality)
  wheels[2].set(extensions(q.type.quality).map(t=>row(t.id,t.extension==='none'?'—':pretty(t.extension))),id)
  wheels[3].set(q.degrees.map(d=>row(d.p,pretty(sp[d.p]))),b)
  wheels[4].set(positions.map((item,i)=>row(i,(i+1)+'/'+positions.length)),pos)
  paintBoard()
}
function wheelRow(){
  return `<div class="dictResult"><div id="description"><div id="dictName"></div><div id="dictDetail"></div></div>${radio('numberSwitch',[[0,'Name'],[1,'Number']],+p.number)}${iconButton('listen','play','Play current voicing')}</div>
    <div id="wheelRow">${['Root','Qual','Ext','Bass','Pos'].map((s,i)=>`<div><label>${s}</label><div class="wheel" id="wheel${i}"></div></div>`).join('')}</div>`
}
function setupWheels(){
  const fields=['root','quality','extension','bass','position']
  all('.wheel').forEach((el,i)=>{
    const w=new Wheel(el,['Root','Quality','Extension','Bass','Position'][i],(v,settled)=>{
      if(!settled)return
      if(v==null)return
      if(i===4){pos=v;drawDictionary();scrollPosition();return}
      p.forward=revise(p.forward,fields[i],v,key(),p.number)
      save();dictionary()
    })
    wheels.push(w)
  })
  bindGroup('numberSwitch',v=>{p.number=!!v&&!!p.tonic;save();drawDictionary()})
  $('#listen').onclick=playAll
}
function toneSwitch(){return icon(p.electric?'electric':'acoustic')+(p.electric?'Electric':'Acoustic')}
function chords(){
  const t=tuning(),dict=p.dict
  const warning=t.derived?'Derived pairs · pitch reference':t.fretKind==='reference_positions'?'Pitch positions · reference only':''
  main.innerHTML=`<div id="chordTop"><div class="modeRow">${radio('chordMode',[[0,'Find'],[1,'Dictionary']],+dict)}
   ${textButton('toneSwitch',toneSwitch())}</div>
   <div class="selectors"><label>Instrument${instrument()}</label><label>Tuning${preset()}</label>
   <label>Key${choose('key',[['','None'],...tonics.map(k=>[k,pretty(k)])],p.tonic,'Key')}</label>
   <label>Mode${choose('mode',modes.map(m=>[m,cap(m)]),p.mode,'Mode')}</label></div>
   ${warning?'<p class="warning">'+warning+'</p>':''}
   ${dict?wheelRow():'<div id="readout" aria-live="polite"></div>'}</div>${board(t)}`
  bindTuning()
  $('#toneSwitch').onclick=()=>setElectric(+!p.electric)
  $('#toneSwitch').setAttribute('aria-label','Switch acoustic or electric sound')
  bindGroup('chordMode',v=>{if(p.dict!==!!v){rememberScroll();p.dict=!!v;save();render(false)}})
  $('#mode').disabled=!p.tonic
  $('#key').onchange=$('#mode').onchange=()=>{
    p.tonic=$('#key').value;p.mode=$('#mode').value;$('#mode').disabled=!p.tonic
    if(!p.tonic)p.number=false
    save();if(dict)drawDictionary();else find()
  }
  bindBoard()
  if(dict){setupWheels();dictionary()}
  else find()
  if(dict&&positions[pos])scrollPosition()
  else $('#neck').scrollTop=scrolls[+dict]
  updateStrip()
}
function pegIndicators(){
  const i=sound.reference?.lane
  all('.peg').forEach(b=>active(b,+b.dataset.peg===i))
  const label=$('#hz')
  if(label){
    const t=tuning()
    label.textContent=i!=null?t.courses[i].openMidi.map(n=>hz(n,p.a).toFixed(2)).join(' / ')+' Hz':t.derived?'Derived pairs · pitch reference':t.note||''
  }
}
function drawHead(){
  const el=$('#head'),t=tuning()
  if(!el||!el.clientWidth||!el.clientHeight)return
  el.innerHTML=head(t,p.electric,el.clientWidth,el.clientHeight)
  all('.peg',el).forEach((b,i)=>b.onclick=()=>sound.peg(t.courses[i].openMidi,i))
  pegIndicators()
}
function tuner(){
  const t=tuning()
  main.innerHTML=`<div class="tuneControls"><h1>Tuning &amp; Pitch Reference</h1>
    ${timbre()}<label class="line">Instrument ${instrument()}</label>
    <label class="line">Tuning ${preset()}</label><label class="line">Concert A ${concert()}</label>
    <div class="customRow"><span id="hz"></span>${textButton('newTuning','+ Custom','link')}${t.instrument==='custom'?textButton('editTuning','Edit','link'):''}</div></div>
    <div id="head"></div><div class="playmode">${radio('playmode',[[0,'Oscillator'],[1,'Pluck']],+p.pluck)}
    ${textButton('wave',p.triangle?'Triangle':'Sine')}</div><div class="pad" id="strum"></div>`
  bindTuning();bindLevels(main);bindGroup('timbre',setElectric)
  $('#wave').disabled=p.pluck
  $('#wave').onclick=()=>{sound.referenceOff();p.triangle=!p.triangle;$('#wave').textContent=p.triangle?'Triangle':'Sine';save()}
  bindGroup('playmode',v=>{
    sound.referenceOff();p.pluck=!!v;save();$('#wave').disabled=p.pluck
    all('#playmode button').forEach((b,i)=>active(b,i===v))
  })
  $('#newTuning').onclick=()=>editor(false)
  if($('#editTuning'))$('#editTuning').onclick=()=>editor(true)
  const watch=new ResizeObserver(drawHead);watchers.push(watch);watch.observe($('#head'));drawHead()
  bindPad($('#strum'),tuning,()=>t.courses.map(()=>0))
}
function editor(editing){
  const t=tuning()
  const data=editing?p.customs.find(x=>x.id===p.tuning):{name:'',note:'',span:t.maxPhysicalFret,pitches:t.courses.map(c=>c.openMidi[0]),id:'local-'+Date.now().toString(36)}
  draft={...data,pitches:[...data.pitches]}
  const options=(n,start)=>Array.from({length:n},(_,i)=>i+start)
  modal(editing?'Edit tuning':'Custom tuning',`
    <form id="editForm"><input id="tName" aria-label="Name" placeholder="Name" maxlength="36" value="${esc(draft.name)}" required>
    <input id="tNote" aria-label="Short note" placeholder="Short note (optional)" maxlength="120" value="${esc(draft.note)}">
    <div class="editorLine"><label>Strings ${choose('count',options(12,1),draft.pitches.length,'String count')}</label>
    <label>Frets ${choose('span',options(30,1),draft.span,'Number of frets')}</label></div>
    ${!editing&&t.courses.some(c=>c.nutPhysicalFret||c.openMidi.length>1)?'<p>Custom strings use one pitch per lane and a shared nut.</p>':''}
    <div id="editorNotes"></div><div id="preview" class="pad"></div>
    <p id="editError" role="alert"></p>
    <div id="editorActions">${editing?'<button type="button" id="delete">Delete</button>':''}<button type="button" id="cancel">Cancel</button><button class="solid pill" id="save">Save</button></div></form>`)
  const temp=()=>custom({...draft,name:'Preview'})
  function rows(){
    const list=$('#editorNotes')
    list.innerHTML=draft.pitches.map((m,i)=>`<div class="editorNote"><small>${draft.pitches.length-i}</small>
      <button type="button" aria-label="Lower string ${draft.pitches.length-i}" data-step="-1">${icon('minus')}</button>
      <button type="button" class="playNote" data-step="0"></button>
      <button type="button" aria-label="Raise string ${draft.pitches.length-i}" data-step="1">${icon('plus')}</button></div>`).join('')
    all('.editorNote',list).forEach((row,i)=>{
      const draw=()=>{
        $('.playNote',row).innerHTML=pretty(named(draft.pitches[i]))+icon('play')
        $('[data-step="-1"]',row).disabled=draft.pitches[i]<=11
        $('[data-step="1"]',row).disabled=draft.pitches[i]>=96
      }
      draw()
      all('button',row).forEach(b=>b.onclick=()=>{
        draft.pitches[i]=clamp(draft.pitches[i]+Number(b.dataset.step),11,96)
        sound.pluck([draft.pitches[i]],i);draw()
      })
    })
    drawPad($('#preview'))
  }
  bindPad($('#preview'),temp,()=>draft.pitches.map(()=>0));rows()
  $('#count').onchange=e=>{
    const n=+e.target.value
    while(draft.pitches.length<n)draft.pitches.push(Math.min(96,draft.pitches.at(-1)+5))
    draft.pitches.length=n;rows()
  }
  $('#span').onchange=e=>draft.span=+e.target.value
  $('#cancel').onclick=()=>dialog.close()
  if(editing)$('#delete').onclick=()=>{
    if(!confirm('Delete “'+draft.name+'” from this device?'))return
    p.customs=p.customs.filter(c=>c.id!==draft.id);dialog.close();setTuning('g6_standard')
  }
  $('#editForm').onsubmit=e=>{
    e.preventDefault()
    draft.name=$('#tName').value.trim();draft.note=$('#tNote').value.trim()
    try{
      custom(draft)
      if(p.customs.some(c=>c.id!==draft.id&&c.name.toLowerCase()===draft.name.toLowerCase()))throw Error('Choose a different name.')
    }catch(e){$('#editError').textContent=e.message;return}
    p.customs=[...p.customs.filter(c=>c.id!==draft.id),draft]
    const id=draft.id;dialog.close();setTuning(id)
  }
}
document.documentElement.style.setProperty('--grain',grain())
render()
install((message,apply)=>{offStatus=message;update=apply;indicators()})
