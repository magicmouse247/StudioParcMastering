import {maxCapo,retune,effective} from './instrument.js'
import {tunings,presets,registry,qualities,extensions,modes,tonics,pc,hz,course,count,bit,custom,named,project,clamp,pretty,toneLabel,keyOf,rootName,numberName,roots,chord,names,symbol,revise,harmonize} from './music.js'
import {recognize,noteList,qualification,tiers} from './recognition.js'
import {instant,search,keyFor} from './voicing.js'
import {Sound} from './sound.js'
import {voices,picks,brushes,strokes,score} from './pulse.js'
import {Taps,Dial,Sweep} from './gestures.js'
import {Wheel} from './wheel.js'
import {icon,svg,face,rhythm,grain,head,strings,bridge} from './art.js'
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
const defaults={capo:0,tab:0,dict:false,tuning:'g6_standard',tonic:'',mode:'ionian',number:false,electric:false,a:440,pluck:false,triangle:false,
  stay:false,scale:{degree:0,level:0,inversion:0},optimize:false,output:0,swing:0,link:true,speed:120,split:2,strum:false,pick:0,brush:1,loop:true,
  bpm:120,beats:4,den:4,div:1,voice:0,accents:Array.from({length:16},(_,i)=>!i),
  volume:85,click:83,strings:86,tone:80,customs:[],forward:{r:0,id:'major',b:0}}
const p={...defaults}
function read(){
  try{
    const s=JSON.parse(localStorage.getItem(storage)||'{}')
    for(const k of Object.keys(p))if(typeof s[k]==='boolean'&&typeof p[k]==='boolean')p[k]=s[k]
    for(const [k,a,b] of [['capo',0,12],['tab',0,2],['a',415,466],['beats',1,16],['div',1,4],['voice',0,4],['output',0,2],['swing',0,150],['split',1,4],['pick',0,3],['brush',0,2],...['click','volume','strings','tone'].map(k=>[k,0,100])])
      if(Number.isInteger(s[k])&&s[k]>=a&&s[k]<=b)p[k]=s[k]
    if(typeof s.bpm==='number'&&s.bpm>=20&&s.bpm<=300)p.bpm=Math.round(s.bpm*10)/10
    if(typeof s.speed==='number'&&s.speed>=20&&s.speed<=300)p.speed=Math.round(s.speed*10)/10
    if([2,4,8,16].includes(s.den))p.den=s.den
    if(Array.isArray(s.accents)&&s.accents.length===16)p.accents=s.accents.map(Boolean)
    if(tonics.includes(s.tonic))p.tonic=s.tonic
    if(modes.includes(s.mode))p.mode=s.mode
    if(!p.tonic)p.number=false
    if(!p.number)p.stay=false
    const {degree,level,inversion}=s.scale||{}
    if([degree,level,inversion].every(Number.isInteger)&&degree>=0&&degree<=6&&level>=0&&level<=4&&inversion>=0&&inversion<=level+2)
      p.scale={degree,level,inversion}
    else p.stay=false
    if(s.forward&&Object.hasOwn(registry,s.forward.id)&&chord(s.forward.r,s.forward.id)?.byPc[s.forward.b]&&Number.isInteger(s.forward.r)&&Number.isInteger(s.forward.b))p.forward=s.forward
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
p.capo=Math.min(p.capo,maxCapo(tuning()))
let keyCache
function key(){
  if(!p.tonic)return null
  if(keyCache?.tonic!==p.tonic||keyCache.mode!==p.mode)keyCache=keyOf(p.tonic,p.mode)
  return keyCache
}
// Keep a separate degree, stack depth and inversion so that key changes
// preserve musical roles. The original unrestricted selection stays intact.
const locked=()=>p.stay&&p.number&&!!p.tonic
function forward(k=key()){
  if(!locked())return p.forward
  const {degree,level,inversion}=p.scale,q=harmonize(k,degree,level)
  return {r:q.rootPc,id:q.typeId,b:q.degrees[inversion].p}
}
let freeShape=null
function setLock(on){
  if(on&&p.number&&p.tonic){
    const k=key(),{r,id,b}=forward(k)
    const degree=Math.max(0,k.pcs.indexOf(r)),source=chord(r,id)
    const top=Math.max(...source.degrees.map(d=>d.degree))
    const level=[7,9,11,13].filter(n=>top>=n).length
    const q=harmonize(k,degree,level)
    const inversion=r===q.rootPc?q.degrees.findIndex(d=>d.p===b):-1
    p.scale={degree,level,inversion:Math.max(0,inversion)}
    freeShape={key:jobKey,f:positions[pos]?.f.join(',')}
    p.stay=true
  }else p.stay=false
  save();dictionary()
}
let selected=tuning().courses.map(()=>null),findId=null,positions=[],pos=0,jobKey='',busy=false,truncated=false,failed=false
let scrolls=[0,0],wheels=[],watchers=[],cancels=[],draft=null,offStatus='Checking offline files…',update=null
const sound=new Sound(p,indicators,notify)
const taps=new Taps()
const active=(el,val)=>{if(el){el.classList.toggle('on',val);el.setAttribute('aria-pressed',!!val)}}
const radio=(id,items,value)=>`<div id="${id}" class="group">${items.map(([id,title])=>`<button data-value="${id}" aria-pressed="${id===value}" class="${id===value?'on':''}">${title}</button>`).join('')}</div>`
// One surface at the same grid position as main. Detached parents preserve
// focus, entered text and scroll while a nested picker is active.
let subpage=null,returnFocus,previousFocus
const lists=new Map()
const choose=(id,values,value,name)=>{
  const rows=values.map(x=>Array.isArray(x)?x:[x,x])
  lists.set(id,{name,rows})
  const label=rows.find(([v])=>v===value)?.[1]??'—'
  return `<button type="button" class="choice" id="${id}" value="${esc(value)}" aria-label="${name}, ${esc(label)}"><span>${esc(label)}</span>${icon('down')}</button>`
}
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
    p.a=+a.value;sound.refreshReference('pitch');syncMusic();save();refreshTitle();pegIndicators()
  }
}
function back(){
  if(subpage){
    const {nodes,top,kind,focus}=subpage
    subpage=null;dialog.replaceChildren(...nodes);dialog.dataset.kind=kind
    $('#settings').disabled=!!draft||kind==='global'
    $('.sheet-body').scrollTop=top;focus?.focus({preventScroll:true});indicators()
  }else if(draft){discardEditor();context();$('#'+previousFocus)?.focus({preventScroll:true})}
  else closeView()
}
function discardEditor(){
  const preview=$('#preview')
  if(preview){preview.abortGesture();cancels=cancels.filter(f=>f!==preview.abortGesture)}
  draft=null
}
function closeView(){
  if(!dialog.open)return
  if(subpage)back()
  discardEditor()
  dialog.close();dialog.replaceChildren();main.inert=false
  main.removeAttribute('aria-hidden')
  $('#settings').disabled=false
  document.body.style.removeProperty('--occluded')
  const target=returnFocus?.isConnected?returnFocus:$('#context')||$('#settings')
  target?.focus({preventScroll:true});indicators()
}
function modal(title,body,kind='plain',nested=false,focus=null){
  // A previous page's transient status must never cover this page's actions.
  $('#notice').hidden=true;clearTimeout(noticeTimer)
  if(!dialog.open){
    returnFocus=document.activeElement
    main.inert=true;main.setAttribute('aria-hidden','true')
    dialog.show()
  }else if(nested){
    subpage={nodes:[...dialog.childNodes],kind:dialog.dataset.kind,top:$('.sheet-body').scrollTop,focus}
  }
  dialog.dataset.kind=kind
  dialog.innerHTML=`<div class="sheet-head"><h2 id="sheetTitle" tabindex="-1">${title}</h2><button id="close">${nested||draft?'Back':'Done'}</button></div><div class="sheet-body">${body}</div>`
  $('#close').onclick=back
  $('#settings').disabled=!!draft||nested||kind==='global'
  $('#sheetTitle').focus({preventScroll:true})
  indicators()
}
dialog.onsubmit=e=>e.preventDefault()
document.addEventListener('keydown',e=>{
  if(dialog.open&&e.key==='Escape'){e.preventDefault();back()}
})
dialog.onclick=e=>{
  const trigger=e.target.closest('.choice')
  if(!trigger||trigger.disabled)return
  const {rows,name}=lists.get(trigger.id)
  const grid=rows.length>=10&&rows.every(([,s])=>String(s).length<8)
  const options=rows.map(([v,label],i)=>`<button type="button" data-option="${esc(v)}" aria-pressed="${String(v)===trigger.value}">${esc(label)}</button>`).join('')
  modal(name,`<div class="pickList ${grid?'tiles':''}">${options}</div>`,'picker',true,trigger)
  const on=$('[data-option][aria-pressed="true"]')
  on?.focus({preventScroll:true});on?.scrollIntoView({block:'nearest'})
  all('[data-option]').forEach((b,i)=>b.onclick=()=>{
    back()
    if(b.dataset.option===trigger.value)return
    trigger.value=b.dataset.option;const label=rows[i][1]
    $('span',trigger).textContent=label
    trigger.setAttribute('aria-label',name+', '+label)
    trigger.dispatchEvent(new Event('change',{bubbles:true}))
    $('#'+trigger.id)?.focus({preventScroll:true})
  })
}
const stopPitch=()=>'<button id="stopPitch" class="pill wide">Stop pitch reference</button>'
function hookStop(){
  if($('#stopPitch'))$('#stopPitch').onclick=()=>sound.referenceOff()
}
const lockHelp='While playing, keep the app visible. If the screen lock is unavailable, open iPhone Settings → Display &amp; Brightness → Auto-Lock and choose Never if offered. Restore your usual setting after practice. Low Power Mode or device management may limit this option.'
function settings(){
  if(dialog.open)closeView()
  modal('Settings',`<h3>Levels</h3>${level('volume','Master')}${level('click','Click')}${level('strings','Pluck')}${level('tone','Reference')}
    <div class="line">Concert A ${concert('setupA')}</div>${stopPitch()}
    <div class="info"><div class="version"><b>Guitar Tool · 1.3.0</b><span id="cacheState"></span></div><p id="clockStatus"></p>
    <p>${storageOK?'Clearing site data erases local settings and tunings.':'Storage unavailable. Changes are temporary.'}</p></div>
    <div class="info"><h3>Add to Home Screen</h3><p>In Safari, tap Share → Add to Home Screen. Enable Open as Web App if offered, then tap Add.</p>
    <p>Open online once and check for Ready offline.</p>
    <button id="optimize" role="switch" aria-checked="${p.optimize}" aria-describedby="layoutHint">Optimize Home Screen layout<i></i></button>
    <div id="layoutLine"><p id="layoutHint">Use if tabs sit too high.</p><button id="checkLayout">Check layout ${icon('right')}</button></div></div>
    <button id="aboutLock" class="moreLine">Keeping the screen on ${icon('right')}</button>`,'global')
  $('#optimize').onclick=e=>{
    p.optimize=!p.optimize;e.currentTarget.setAttribute('aria-checked',p.optimize)
    save();settleDisplay()
  }
  $('#checkLayout').onclick=()=>{
    modal('Layout check','<div id="geometry"></div>','help',true,$('#checkLayout'))
    display()
  }
  $('#aboutLock').onclick=()=>wakeHelp(true)
  bindLevels(dialog);hookStop();indicators()
}
function wakeHelp(nested=false){
  modal('Keep the screen on',`<p class="lead">${lockHelp}</p>`,'help',nested,$('#aboutLock'))
}
$('#settings').onclick=settings
function indicators(){
  patternBar();pulseBackground()
  const run=sound.running||sound.starting
  const btn=$('#play')
  if(btn){
    if(btn.dataset.run!==String(run)){
      btn.innerHTML='<span>'+icon(run?'pause':'play')+'</span>';btn.dataset.run=run
      btn.setAttribute('aria-label',run?'Pause':'Play')
    }
    all('.beat').forEach((el,i)=>el.classList.toggle('now',sound.beat===i))
    const indicator=$('#currentBeat')
    if(indicator)indicator.textContent=sound.beat<0?'':String(sound.beat+1)
  }
  const status=$('#status'),wake=run&&['unavailable','released'].includes(sound.wakeStatus)
  const mode=sound.paused&&!dialog.open?'paused':run&&(p.tab!==0||dialog.open)?'stop':wake?'wake':!run&&!sound.playing&&update&&!dialog.open&&!sound.reference?'update':''
  if(status.dataset.mode!==mode){
    status.dataset.mode=mode
    status.innerHTML=mode?textButton('statusBtn',({wake:'Auto-Lock help',paused:'Paused · Resume',stop:'Ⅱ  Pause',update:'Update ready'})[mode]):''
    if(mode==='stop'){
      $('#statusBtn').innerHTML=icon('Metronome')+icon('pause')
      $('#statusBtn').setAttribute('aria-label','Pause metronome')
    }
    if(mode)$('#statusBtn').onclick=()=>{
      if(mode==='wake')wakeHelp()
      if(mode==='paused')sound.start()
      if(mode==='stop')sound.stop()
      if(mode==='update'&&!sound.running&&!sound.starting&&!sound.playing&&!dialog.open&&!sound.reference){save();update()}
    }
  }
  if($('#cacheState'))$('#cacheState').textContent=offStatus
  if($('#clockStatus'))$('#clockStatus').textContent=run||sound.playing?(sound.wakeStatus==='held'?'Screen wake lock active.':'Screen wake lock unconfirmed.'):''
  if($('#stopPitch'))$('#stopPitch').hidden=!sound.reference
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
const sounding=()=>effective(tuning(),p.capo)
function titleBar(title,accessory){
  return `<div class="titleRow"><h1>${title}</h1>${accessory}</div>`
}
function contextTitle(){
  const t=tuning(),k=key()
  const setup=[instLabels[t.instrument],t.name].join(' · ')
  const details=[k&&pretty(k.tonic)+' '+cap(k.mode),p.capo?'Capo '+p.capo:''].filter(Boolean).join(' · ')
  const subtitle=p.tab===2?(p.capo?'Open strings · no capo':('A '+p.a+' Hz')):details
  return titleBar(tabs[p.tab],`<button id="context" aria-label="Musical settings, ${esc(setup+' '+subtitle)}"><span><b>${esc(setup)}</b>${subtitle?'<small>'+subtitle+'</small>':''}</span>${icon('down')}</button>`)
}
function context(message=''){
  const t=tuning(),limit=maxCapo(t)
  modal('Musical settings',`<p id="contextNotice" role="status">${esc(message)}</p><h3>Instrument &amp; pitch</h3>
    <div class="line">Instrument ${instrument()}</div>
    <div class="line">Tuning ${preset()}</div>
    <div class="line">Concert A ${concert()}</div>
    <div class="customRow">${textButton('newTuning','+ Custom tuning','link')}${t.instrument==='custom'?textButton('editTuning','Edit tuning','link'):''}</div>
    ${t.note?'<p class="smallNote">'+esc(t.note)+'</p>':''}${stopPitch()}
    <div class="info"><h3>Chords</h3>
    <div class="line">Key ${choose('key',[['','None'],...tonics.map(k=>[k,pretty(k)])],p.tonic,'Key')}</div>
    <div class="line">Mode ${choose('mode',modes.map(m=>[m,cap(m)]),p.mode,'Mode')}</div>
    <div class="line">Capo ${choose('capo',Array.from({length:limit+1},(_,i)=>[i,i?'Fret '+i:'Off']),p.capo,'Capo')}</div>
    <p>${limit?'Frets keep their physical numbers. Tuning always plays the strings without a capo.':t.fretKind!=='fretted'?'Capo unavailable on pitch reference instruments.':t.maxPhysicalFret<2?'A capo needs at least two frets.':'Capo unavailable on instruments with a short string.'}</p>
    </div>`,'context')
  $('#capo').disabled=!limit
  $('#mode').disabled=!p.tonic
  $('#key').onchange=$('#mode').onchange=()=>{
    p.tonic=$('#key').value;p.mode=$('#mode').value;$('#mode').disabled=!p.tonic
    if(!p.tonic)p.stay=p.number=false
    save();refreshTitle()
    if(p.tab===1&&p.dict)dictionary()
    else{
      // A dormant board can still hold a worker and a scrolled grip.
      // Invalidate only if the new key has changed the requested notes.
      const {r,id,b}=forward()
      if(jobKey&&jobKey!==keyFor(sounding(),r,id,b)){
        cancelJob();jobKey='';positions=[];pos=0;busy=false
      }
      if(p.tab===1)find()
    }
  }
  $('#capo').onchange=e=>setTuning(p.tuning,+e.target.value)
  $('#instrument').onchange=e=>setTuning(available().find(t=>t.instrument===e.target.value).id)
  $('#tuning').onchange=e=>setTuning(e.target.value)
  $('#newTuning').onclick=()=>editor(false)
  if($('#editTuning'))$('#editTuning').onclick=()=>editor(true)
  bindLevels(dialog);hookStop()
}
function refreshTitle(){
  const title=$('.titleRow',main)
  if(title&&p.tab!==0){
    title.outerHTML=contextTitle()
    $('#context').onclick=()=>context()
  }
}
function setTuning(id,requested=p.capo,old=tuning(),leave=false){
  const switched=id!==p.tuning||leave
  if(switched)sound.referenceOff()
  rememberScroll()
  const prior=p.capo
  p.tuning=id
  const change=retune(old,tuning(),selected,requested)
  p.capo=change.capo;selected=change.grip;findId=null
  if(!change.keep)scrolls[0]=0
  else if(prior!==p.capo&&scrolls[0]>0)scrolls[0]=Math.max(0,scrolls[0]+(prior-p.capo)*lastRow)
  scrolls[1]=0;jobKey='';positions=[];pos=0;busy=false;cancelJob()
  save()
  if(p.tab===1||switched)render(false)
  else refreshTitle()
  if(!leave)context(change.message)
  else if(change.message)notify(change.message,3200)
}
const timbre=()=>radio('timbre',[[0,icon('acoustic')+'Acoustic'],[1,icon('electric')+'Electric']],+p.electric)
const bindGroup=(id,action)=>all('#'+id+' [data-value]').forEach(b=>b.onclick=()=>action(+b.dataset.value))
function setElectric(v){
  if(!!v===p.electric)return
  p.electric=!!v;sound.refreshReference('timbre');syncMusic();save()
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
  if(dialog.open){
    if(draft){notify('Save or cancel the tuning first.');return}
    closeView()
  }
  if(i===p.tab)return
  if(i===2)sound.stopMusic()
  rememberScroll();sound.referenceOff();p.tab=i;save();render(false)
})
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){for(const f of cancels)f();save()}
})
// Automatic picking always reads the same projected courses as the pad.
// Replacing a grip never restarts the clock or advances its cursor.
function pattern(){
  const {link,speed,split,strum,pick,brush,loop,a,electric}=p
  return {link,speed,split,strum,pick,brush,loop,a,electric,lanes:project(sounding(),currentFrets()).lanes}
}
function syncMusic(){if(sound.playing)sound.configure(pattern())}
$('#autoPlay').onclick=()=>{
  if(sound.playing){sound.stopMusic();return}
  const part=pattern()
  if(!part.lanes.some(ns=>ns.length)){
    if(!p.loop){notify('Select a note first.');return}
    notify('Loop running. Tap a fret or open string to begin.',2200)
  }
  sound.playMusic(part)
}
$('#playback').onclick=playback
function patternBar(){
  const bar=$('#patternBar'),visible=(p.tab===1||sound.playing)&&(!dialog.open||dialog.dataset.kind==='playback')
  bar.hidden=!visible
  if(!visible)return
  const b=$('#autoPlay'),name=p.strum?'Strum':'Arp'
  if(b.dataset.playing!==String(sound.playing)){
    b.dataset.playing=sound.playing
    $('span',b).innerHTML=icon(sound.playing?'pause':'play')
  }
  b.setAttribute('aria-label',(sound.playing?'Pause ':'Play ')+(p.strum?'strum':'arpeggio'))
  const open=$('#playback')
  if(open.dataset.name!==name){
    open.dataset.name=name;open.innerHTML=name+icon('down')
  }
  open.disabled=dialog.open
}
function illustration(i){
  // Eight positions share one left-to-right time scale.
  let marks=''
  if(p.strum){
    for(const [j,d] of [...strokes[i]].entries()){
      const x=6+j*15
      marks+=d==='-'?`<path d="M${x-1} 12h2"/>`:
        `<path transform="translate(${x} 12) scale(1 ${d==='D'?1:-1})" d="M0 -7V7m-4 -4 4 4 4 -4"/>`
    }
  }else{
    const rows=score({lanes:[[40],[45],[50],[55],[59],[64]],pick:i})
    rows.forEach((lanes,j)=>{
      const x=6+j*15
      for(const lane of lanes)marks+=`<circle cx="${x}" cy="${20-3.2*lane}" r="2.55" fill="currentColor" stroke="none"/>`
    })
  }
  return svg(marks,'0 0 117 24')
}
function playback(){
  modal('Playback settings',`
    ${radio('method',[[0,'Arpeggio'],[1,'Strum']],+p.strum)}
    <section><h3>Pattern</h3><div id="patterns"></div></section>
    <section><h3>Duration</h3>${radio('duration',[[0,'Single pass'],[1,'Loop']],+p.loop)}</section>
    <section><h3>Steps per beat</h3>${radio('split',[[1,'1'],[2,'2'],[3,'3'],[4,'4']],p.split)}</section>
    <section><div class="speedLine"><label for="speed">Tempo</label><output for="speed" id="rate"></output>
      <button id="link" class="pill"></button></div>
      <input type="range" min="20" max="300" step="1" id="speed">
      <p id="timing" class="smallNote"></p></section>`,'playback')
  function paint(){
    for(const [id,value] of [['method',+p.strum],['duration',+p.loop],['split',p.split],['patterns',p.strum?p.brush:p.pick]]){
      for(const b of all('#'+id+' button'))active(b,+b.dataset.value===value)
    }
    const bpm=p.link?p.bpm:p.speed
    $('#speed').value=bpm;$('#rate').value=(Number.isInteger(bpm)?bpm:fmt(bpm))+' BPM'
    $('#speed').setAttribute('aria-valuetext',$('#rate').value)
    $('#link').innerHTML=icon('Metronome')+(p.link?'Linked':'Link tempo')
    active($('#link'),p.link)
    $('#link').setAttribute('aria-label',p.link?'Unlink from metronome':'Link to metronome')
    $('#timing').textContent=p.link?'Move the slider to unlink the tempo.':'Link tempo to follow the metronome.'
    indicators()
  }
  function update(){paint();syncMusic();deferSave()}
  function rows(){
    $('#patterns').innerHTML=(p.strum?brushes:picks).map((label,i)=>`<button data-value="${i}"><i></i>${label}${illustration(i)}</button>`).join('')
    bindGroup('patterns',i=>{p[p.strum?'brush':'pick']=i;update()})
  }
  bindGroup('method',v=>{p.strum=!!v;rows();update()})
  bindGroup('duration',v=>{p.loop=!!v;update()})
  bindGroup('split',v=>{p.split=v;update()})
  $('#speed').oninput=e=>{p.speed=+e.target.value;p.link=false;update()}
  $('#link').onclick=()=>{if(p.link)p.speed=p.bpm;p.link=!p.link;update()}
  rows();paint()
}
const reduce=matchMedia('(prefers-reduced-motion: reduce)')
let animation,pulses=0
function pulseBackground(){
  if(!p.output||!sound.running||reduce.matches){
    animation?.cancel();pulses=sound.pulses;return
  }
  if(pulses===sound.pulses)return
  pulses=sound.pulses
  animation?.cancel()
  animation=$('#app').animate?.([{backgroundColor:'#d4e3e5'},{backgroundColor:'#eee3da'}],{duration:300,easing:'ease-out'})
}
reduce.addEventListener?.('change',pulseBackground)
const swingLabel=()=>p.swing===0?'Straight':p.swing===100?'Triplet':(50+p.swing/6).toFixed(1).replace(/\.0$/,'')+'%'

function meterDialog(){
  modal('Metronome settings',`
    <h3>Time signature</h3><div class="meterSheet">${choose('beats',Array.from({length:16},(_,i)=>i+1),p.beats,'Beats per measure')} / ${choose('den',[2,4,8,16],p.den,'Beat unit')}</div>
    <div class="meterNote"></div>
    <div class="meterGroup"><h3>Accents</h3><div id="beatsRow"></div></div>
    <div class="meterGroup"><h3>Subdivision</h3><div id="division"></div></div>
    <label class="level swing">Swing<input id="swing" type="range" min="0" max="150" value="${p.swing}" aria-describedby="swingHint"><output></output></label>
    <p class="smallNote" id="swingHint">Swings pairs at ×2 and ×4. Other grids stay even.</p>
    <div class="meterGroup"><h3>Output</h3>${radio('output',[[0,'Sound'],[1,'Flash'],[2,'Both']],p.output)}</div>
    <div id="clickGroup" class="meterGroup"><h3>Click sound</h3>${radio('sounds',voices.map((s,i)=>[i,s]),p.voice)}</div>
    ${level('click','Click level')}`,'meter')
  function paint(){
    all('.beat').forEach((el,i)=>active(el,p.accents[i]))
    all('#division button').forEach((el,i)=>active(el,p.div===i+1))
    all('#sounds button').forEach((el,i)=>active(el,p.voice===i))
    all('#output button').forEach((el,i)=>active(el,p.output===i))
    $('#clickGroup').hidden=$('[data-level="click"]',dialog).parentElement.hidden=p.output===1
    $('.swing output').value=swingLabel()
    $('#swing').setAttribute('aria-valuetext',swingLabel())
    indicators();meterLabel()
  }
  function buttons(){
    $('.meterNote').textContent='Each beat is '+({2:'a half',4:'a quarter',8:'an eighth',16:'a sixteenth'})[p.den]+' note.'
    const row=$('#beatsRow')
    row.classList.toggle('many',p.beats>8)
    row.innerHTML=p.accents.slice(0,p.beats).map((v,i)=>`<button aria-label="Accent beat ${i+1}" class="beat" data-value="${i}"><span>${i+1}</span></button>`).join('')
    $('#division').innerHTML=[1,2,3,4].map(i=>`<button class="round" aria-label="${i===1?'No subdivision':i+' pulses per beat'}" data-value="${i}">${p.den===4?rhythm(i):i===1?'Off':'×'+i}</button>`).join('')
    for(const [id,k] of [['division','div'],['sounds','voice'],['beatsRow','accents']])bindGroup(id,v=>{
      if(k==='accents')p.accents[v]=!p.accents[v];else p[k]=v
      paint();sound.edit();save()
    })
    paint()
  }
  $('#beats').onchange=$('#den').onchange=()=>{
    p.beats=+$('#beats').value;p.den=+$('#den').value
    p.accents=Array.from({length:16},(_,i)=>!i||i===3&&p.beats===6&&p.den===8)
    sound.edit();save();buttons()
  }
  $('#swing').oninput=e=>{p.swing=+e.target.value;sound.edit();paint();deferSave()}
  bindGroup('output',v=>{p.output=v;sound.edit();save();paint()})
  bindLevels(dialog);buttons()
}
function meterLabel(){
  $('#signature span').textContent=p.beats+' / '+p.den+(p.div===1?'':'  ·  ×'+p.div)
  $('#exactBtn small').textContent=p.den===4?'BPM':'BPM · 1/'+p.den
}
function tempo(n){
  p.bpm=clamp(Math.round(n*10)/10,20,300)
  $('#bpm').textContent=fmt(p.bpm)
  $('#needle').setAttribute('transform','rotate('+(-101.25+(p.bpm-20)*202.5/280)+')')
  $('#dial').setAttribute('aria-valuenow',fmt(p.bpm))
  sound.edit();deferSave()
}
function exact(){
  modal('Tempo',`<form id="exact" novalidate><input id="tempo" type="text" inputmode="decimal" autocomplete="off" maxlength="6" aria-label="BPM" aria-describedby="tempoRange" value="${fmt(p.bpm)}"><p id="tempoRange" role="status">20.0 – 300.0 BPM</p><button class="pill solid wide">Set tempo</button></form>`)
  const el=$('#tempo');el.focus();el.select()
  $('#exact').onsubmit=e=>{
    e.preventDefault()
    const v=el.value.trim().replace(',','.')
    if(!/^\d{1,3}(\.\d*)?$/.test(v)||Number(v)<20||Number(v)>300){
      el.setAttribute('aria-invalid','true')
      $('#tempoRange').textContent='Enter a tempo from 20.0 to 300.0 BPM.'
      el.focus();el.select();return
    }
    tempo(Number(v));closeView()
  }
  el.oninput=()=>{el.removeAttribute('aria-invalid');$('#tempoRange').textContent='20.0 – 300.0 BPM'}
}
function metro(){
  main.innerHTML=titleBar('Metronome',`<button id="signature" aria-label="Metronome settings"><i id="currentBeat" aria-hidden="true"></i><span></span>${icon('adjust')}</button>`)+`
    <button id="tap" aria-label="Tap tempo">TAP</button>
    <div id="dialRow">${iconButton('minus','minus','Decrease by one BPM')}
      <div class="dialBox"><div id="dial" role="slider" tabindex="0" aria-label="Tempo" aria-valuemin="20" aria-valuemax="300">${face()}</div>
      <button id="exactBtn" aria-label="Enter exact tempo"><b id="bpm"></b><small></small></button>
      </div>
      ${iconButton('plus','plus','Increase by one BPM')}</div>
    <button id="play"></button>`
  $('#play').onclick=()=>sound.running||sound.starting?sound.stop():sound.start()
  const tap=t=>{const v=taps.tap(t);if(v!==null)tempo(v)}
  const surfaceTap=$('#tap')
  let down=null
  surfaceTap.onpointerdown=e=>{
    if(e.isPrimary&&!e.button){down=e;surfaceTap.setPointerCapture(e.pointerId)}
  }
  const clearTap=()=>down=null
  const away=e=>down&&Math.hypot(e.clientX-down.clientX,e.clientY-down.clientY)>12
  surfaceTap.onpointermove=e=>{if(away(e))clearTap()}
  surfaceTap.onpointercancel=surfaceTap.onlostpointercapture=clearTap
  surfaceTap.onpointerup=e=>{if(down?.pointerId===e.pointerId&&!away(e))tap(down.timeStamp);clearTap()}
  surfaceTap.onclick=e=>{if(!e.detail)tap(e.timeStamp)}
  cancels.push(clearTap)
  $('#minus').onclick=()=>tempo(p.bpm-1);$('#plus').onclick=()=>tempo(p.bpm+1)
  $('#signature').onclick=meterDialog
  meterLabel();tempo(p.bpm)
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
  const t=sounding(),fs=currentFrets()
  fs.forEach((f,i)=>{if(f!==null)sound.pluck(course(t,i,f),i,i*.022)})
}
function currentFrets(){
  return p.dict?(positions[pos]?.f||tuning().courses.map(()=>null)):selected
}
let lastRow=30
function board(t){
  const n=t.courses.length
  const cell=(c,i,f)=>{
    const names=course(t,i,f).map(m=>pretty(named(m))).join(' / ')
    const loc=f?(t.fretKind==='fretted'?'fret ':'position ')+f:'open'+(c.nutPhysicalFret?' at '+c.nutPhysicalFret:'')
    return `<button data-i="${i}" data-f="${f}" aria-label="Course ${c.number}, ${loc}, ${names}" class="cell ${f?'':'open'}"><i class="wire ${c.openMidi.length>1?'paired':''}" style="--thick:${Math.max(1,2.25-i*.25)}px"></i><span></span></button>`
  }
  let rows=''
  for(let row=p.capo+1;row<=t.maxPhysicalFret;row++){
    const dotted=[3,5,7,9,12,15,17,19,21,24,27,29].includes(row)
    const mark=dotted?`<i class="inlay ${row%12===0?'double':''}"></i>`:''
    const cells=t.courses.map((c,i)=>row>c.nutPhysicalFret?cell(c,i,row):
      row===c.nutPhysicalFret?'<span class="shortNut"></span>':'<span></span>').join('')
    rows+=`<div class="fret ${dotted?'marked':''}" data-row="${row}"><b>${row}</b>${mark}${cells}</div>`
  }
  const strip=t.courses.map((c,i)=>cell(c,i,0)).join('')
  const nutLabel=p.capo?'Capo '+p.capo:(p.dict?'':'Open')
  return `<div id="board" class="${t.fretKind==='reference_positions'?'bowed':''} ${n>8?'narrow':''}" style="--n:${n}">
    <div id="strip" class="nut ${p.capo?'barred':''}">${nutLabel?'<b data-capo="'+p.capo+'">'+nutLabel+'</b>':''}${strip}</div>
    <div id="neck"><div id="wood">${rows}</div></div></div><div id="strum" class="pad"></div>`
}
let picked=null,result=null
function fretValue(t,i,f){
  const n=course(t,i,f)[0],v=pc(n)
  if(p.dict){
    const {r,id}=forward(),q=chord(r,id)
    return [toneLabel(q.byPc[v].token),v===q.rootPc]
  }
  return [pretty(picked?.spelling[v]??rootName(key(),v)),v===picked?.rootPc]
}
function paintBoard(){
  syncMusic()
  const t=sounding(),fs=currentFrets()
  all('#board .cell').forEach(el=>{
    const i=+el.dataset.i,f=+el.dataset.f,on=fs[i]===f,token=el.lastElementChild
    el.classList.toggle('selected',on)
    el.setAttribute('aria-pressed',on)
    el.tabIndex=p.dict&&!on&&(f||fs[i]==null)?-1:0
    if(on){
      const [text,root]=fretValue(t,i,f)
      token.textContent=text;token.className=(root?'root ':'')+(text.length>2?'tiny':'')
    }else{token.textContent=f===0&&fs[i]===null?'×':'';token.className=''}
  })
  delete $('#strip').dataset.sig;updateStrip()
}
function updateStrip(){
  const neck=$('#neck')
  if(!neck)return
  const strip=$('#strip'),fs=currentFrets(),top=neck.scrollTop,bottom=top+neck.clientHeight
  const h=$('#wood').firstElementChild.getBoundingClientRect().height
  const sig=fs.map(f=>f>0&&((f-p.capo-.5)*h<top||(f-p.capo-.5)*h>bottom)?'1':'0').join('')
  if(strip.dataset.sig===sig)return
  strip.dataset.sig=sig
  const t=sounding()
  all('.open',strip).forEach((el,i)=>{
    const f=fs[i],off=sig[i]==='1'
    el.classList.toggle('offscreen',off)
    if(f>0){
      const [label,root]=fretValue(t,i,f)
      el.lastElementChild.innerHTML=off?`<em class="${root?'isRoot':''}">${label}</em><small>${f}</small>`:''
    }
    const desc=f===null?'muted':f===0?'open':'fret '+f
    const open=t.courses[i].openNotes.map(pretty).join(' / ')
    el.setAttribute('aria-label','Course '+t.courses[i].number+', '+desc+', '+(p.dict?(f===null?'silent':'audition '+fretValue(t,i,f)[0]):f===0?'mute':'play open '+open))
  })
}
function scrollPosition(){
  const neck=$('#neck'),shape=positions[pos]
  if(!neck||!p.dict||!shape)return
  if(!shape.hi){neck.scrollTop=0;updateStrip();return}
  const rows=$('#wood').children
  const top=rows[shape.lo-p.capo-1].offsetTop,high=rows[shape.hi-p.capo-1]
  const bottom=high.offsetTop+high.offsetHeight
  const free=neck.clientHeight-(bottom-top)
  neck.scrollTop=bottom<=neck.clientHeight?0:Math.max(0,top-free/2)
  updateStrip()
}
function bindBoard(){
  const neck=$('#neck'),surface=$('#board')
  let press
  const cancel=()=>press=null
  cancels.push(cancel)
  function commit(cell){
    const i=+cell.dataset.i,f=+cell.dataset.f
    if(p.dict){
      const now=currentFrets()[i]
      if(now!==null&&(now===f||!f))sound.pluck(course(sounding(),i,now),i)
      return
    }
    selected[i]=selected[i]===f?null:f
    if(selected[i]!==null&&!sound.playing)sound.pluck(course(sounding(),i,f),i)
    findId=null;find()
  }
  surface.onpointerdown=e=>{
    const cell=e.target.closest('.cell')
    if(!cell||e.button!==0||!e.isPrimary||press)return
    press={cell,x:e.clientX,y:e.clientY,y0:neck.scrollTop,id:e.pointerId}
  }
  const moved=e=>press&&Math.hypot(press.x-e.clientX,press.y-e.clientY)>8
  surface.onpointermove=e=>{if(moved(e))cancel()}
  surface.onpointercancel=surface.onpointerleave=e=>{if(e.pointerId===press?.id)cancel()}
  surface.onpointerup=e=>{
    if(press&&press.id!==e.pointerId)return
    if(press&&!moved(e)&&(press.cell.classList.contains('open')||Math.abs(neck.scrollTop-press.y0)<1))commit(press.cell)
    cancel()
  }
  surface.onclick=e=>{const el=e.target.closest('.cell');if(e.detail===0&&el)commit(el)}
  surface.oncontextmenu=e=>e.preventDefault()
  neck.onscroll=()=>{if(!press?.cell.classList.contains('open'))cancel();updateStrip()}
  bindPad($('#strum'),sounding,currentFrets)
  function fit(){
    const h=neck.clientHeight
    if(h===neck.lastHeight||h<28)return
    neck.lastHeight=h
    const original=Math.min(Math.floor(h/28),Math.max(12,Math.round(h/31)))
    const roomy=getComputedStyle(neck).getPropertyValue('--roomy').trim()==='1'
    const rows=roomy?Math.max(1,Math.floor(h/28.6)):original
    const height=Math.floor(h*64/rows)/64
    neck.style.setProperty('--fretH',height+'px')
    if(!p.dict)lastRow=height
    if(p.dict&&positions[pos])scrollPosition()
    updateStrip()
  }
  fit()
  const observer=new ResizeObserver(fit)
  observer.observe(neck);watchers.push(observer)
}
const explanation=[
  '', 'A chord with one or more of its usual notes left out. It can still sound like that chord.', '',
  'Chords whose root note is missing. Another instrument might play the root, or the other notes might imply it.',
  'Chords you could create by adding notes to the ones you’ve selected.'
]
function allNames(){
  const k=key()
  const groups=tiers.map((tier,j)=>{
    const cs=result.candidates.filter(c=>c.tier===tier)
    if(!cs.length)return ''
    const title=['Exact','Omissions','Pedal bass','Possible rootless chords','Possible completions'][j]
    const hint=explanation[j]?`<button class="hint" data-meaning="${j}" aria-label="Explain ${title}"><span>?</span></button>`:''
    return `<h3 class="interpret">${title}${hint}</h3>`+cs.map(c=>{
      const num=k&&result.kind==='chords'?numberName(k,c.rootPc,c.t.type):''
      const message=[num,qualification(c),tier==='rootless'?'Bass '+pretty(rootName(k,c.bassPc)):''].filter(Boolean).join(' · ')
      return `<button class="candidate ${c===picked?'chosen':''}" data-candidate="${c.identity}"><b>${c.name}</b> <small>${message}</small></button>`
    }).join('')
  }).join('')
  modal('Interpretations','<p class="pitchList">'+noteList(result,picked,k)+'</p>'+groups)
  all('.hint',dialog).forEach(b=>b.onclick=()=>{
    modal(b.parentElement.firstChild.textContent,`<p class="lead">${explanation[+b.dataset.meaning]}</p>`,'help',true,b)
  })
  all('[data-candidate]',dialog).forEach(el=>el.onclick=()=>{findId=el.dataset.candidate;closeView();find()})
}
function find(){
  const t=sounding(),k=key(),a=project(t,selected)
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
  const t=sounding(),{r,id,b}=forward()
  const key=keyFor(t,r,id,b)
  if(jobKey===key){
    if(!locked()&&freeShape?.key===key){
      const saved=positions.findIndex(o=>o.f.join(',')===freeShape.f)
      if(saved>=0){pos=saved;scrollPosition()}
      freeShape=null
    }
    drawDictionary();return
  }
  cancelJob()
  const seq=jobId
  let initialShape
  jobKey=key;busy=false;failed=false;truncated=false
  function show(v,done){
    if(jobKey!==key||seq!==jobId)return
    const keep=busy&&(positions[pos]!==initialShape||locked()&&sound.playing)&&positions[pos]?.f.join(',')
      ||(!locked()&&freeShape?.key===key&&freeShape.f)
    if(!locked()&&done)freeShape=null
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
  // New scale colours have no curated seeds. Try a small synchronous
  // search so the next tick can play while the full worker ranks positions.
  let preview=instant(t,r,id,b)
  if(locked()&&!preview.items.length)preview=search(t,r,id,b,{budget:6500,maxMs:6})
  show(preview,false)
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
  const k=key(),{r,id,b}=forward(k),q=chord(r,id),s=positions[pos],sp=names(q,k)
  const number=p.number&&!!k,diatonic=k&&!(q.full&~k.mask)
  const label=symbol(q,b,k),num=numberName(k,r,q.type)
  const tips=[]
  if(s?.omit.length)tips.push('no '+pretty(s.omit.join(', ')))
  if(s?.stretch)tips.push('Stretch')
  if(busy)tips.push('Searching…')
  else if(failed)tips.push('Search failed')
  else if(!s){
    const capacity=sounding().courses.reduce((n,c)=>n+new Set(c.openMidi.map(pc)).size,0)
    const needed=count(q.required|bit(b))
    tips.push(truncated?'Search limited · no match yet':locked()&&needed>capacity?
      'No shape · needs '+needed+' notes':'No shape · try another bass')
  }
  else if(truncated)tips.push('Limited search')
  if(!tips.length&&s)tips.push(s.hi?'Fret'+(s.lo===s.hi?' ':'s ')+s.lo+(s.lo===s.hi?'':'–'+s.hi):'Open')
  $('#dictName').innerHTML=`<b class="${label.length>9?'lengthy':''}">${label}</b>${num?'<span class="'+(diatonic?'inKey':'')+'">'+num+'</span>':''}`
  $('#dictDetail').textContent=tips.join(' · ')
  $('#listen').disabled=!s
  const auto=locked()
  $('#notation').hidden=!k
  $('#numberSwitch').hidden=!k
  $('#lockLabel').hidden=!number
  $('#stay').checked=auto
  $('#stay').disabled=!number
  all('#numberSwitch button').forEach((el,i)=>active(el,!!i===number))
  const title=$('#dictName b')
  if(locked()&&label.length>7){
    // Keep accidentals and slash bass together, even with double flats.
    title.innerHTML=label.replace(/[(\/]/g,c=>'<wbr>'+c)
    title.style.whiteSpace='nowrap'
    const space=$('#description').clientWidth
    if(title.scrollWidth>space){
      const size=parseFloat(getComputedStyle(title).fontSize)
      title.style.fontSize=Math.max(15,Math.floor(size*space/title.scrollWidth))+'px'
    }
    title.style.whiteSpace=''
  }
  const row=(key,label,quiet=false)=>({key,label,quiet})
  wheels[0].set((auto?k.pcs:roots(k)).map(x=>{
    const hint=k?.byPc[x]
    const chosenQuality=!auto&&x===r?extensions(q.type.quality)[0]:null
    const txt=number?(chosenQuality?numberName(k,x,chosenQuality):hint?.label??numberName(k,x,registry.major)):rootName(k,x)
    return row(x,pretty(txt),!!k&&!hint)
  }),r)
  const qual=$('#wheel1')
  wheels[1].set((auto?[q.type.quality]:qualities).map(v=>row(v,v)),q.type.quality)
  qual.previousElementSibling.textContent=auto?'Auto':'Qual'
  qual.setAttribute('aria-label',auto?'Quality, automatic':'Quality')
  qual.setAttribute('aria-readonly',auto);qual.setAttribute('aria-disabled',auto)
  qual.tabIndex=auto?-1:0
  if(auto){
    wheels[2].set([0,1,2,3,4].map(i=>{
      const q=harmonize(k,p.scale.degree,i)
      return row(i,i===0?'—':i===1?pretty(q.type.extension):pretty(q.degrees.at(-1).token))
    }),p.scale.level)
  }else wheels[2].set(extensions(q.type.quality).map(t=>row(t.id,t.extension==='none'?'—':pretty(t.extension))),id)
  wheels[3].set(q.degrees.map(d=>row(d.p,pretty(sp[d.p]))),b)
  wheels[4].set(positions.map((item,i)=>row(i,(i+1)+'/'+positions.length)),pos)
  paintBoard()
}
function wheelRow(){
  return `<div class="dictResult"><div id="description"><div id="dictName"></div><div id="dictDetail"></div></div><div id="notation">${radio('numberSwitch',[[0,'Name'],[1,'Number']],+p.number)}<label id="lockLabel" hidden><input id="stay" type="checkbox">Stay in key</label></div>${iconButton('listen','listen','Play current voicing')}</div>
    <div id="wheelRow">${['Root','Qual','Ext','Bass','Pos'].map((s,i)=>`<div><label>${s}</label><div class="wheel" id="wheel${i}"></div></div>`).join('')}</div>`
}
function setupWheels(){
  const fields=['root','quality','extension','bass','position']
  all('.wheel').forEach((el,i)=>{
    const w=new Wheel(el,['Root','Quality','Extension','Bass','Position'][i],(v,settled)=>{
      if(!settled)return
      if(v==null)return
      if(i===4){pos=v;drawDictionary();scrollPosition();return}
      if(locked()){
        const a=p.scale,k=key()
        if(i===1)return
        if(i===0)a.degree=k.pcs.indexOf(v)
        if(i===2){a.level=v;if(a.inversion>2+v)a.inversion=0}
        if(i===3)a.inversion=harmonize(k,a.degree,a.level).degrees.findIndex(d=>d.p===v)
      }else p.forward=revise(p.forward,fields[i],v,key(),p.number)
      save();dictionary()
    },i===0)
    wheels.push(w)
  })
  bindGroup('numberSwitch',v=>{
    p.number=!!v&&!!p.tonic
    if(!p.number)p.stay=false
    save();dictionary()
  })
  $('#stay').onchange=e=>setLock(e.target.checked)
  $('#listen').onclick=playAll
}
function toneSwitch(){return icon(p.electric?'electric':'acoustic')+(p.electric?'Electric':'Acoustic')}
function chords(){
  const t=sounding(),dict=p.dict
  const warning=t.derived?'Derived pairs · pitch reference':t.fretKind==='reference_positions'?'Pitch positions · reference only':t.instrument==='banjo5'?'Short string · open at fret 5':''
  main.innerHTML=contextTitle()+`<div id="chordTop"><div class="modeRow">${radio('chordMode',[[0,'Find'],[1,'Dictionary']],+dict)}
   ${textButton('toneSwitch',toneSwitch())}</div>
   ${warning?'<p class="warning">'+warning+'</p>':''}
   ${dict?wheelRow():'<div id="readout" aria-live="polite"></div>'}</div>${board(t)}`
  $('#context').onclick=()=>context()
  $('#toneSwitch').onclick=()=>setElectric(+!p.electric)
  $('#toneSwitch').setAttribute('aria-label','Switch acoustic or electric sound')
  bindGroup('chordMode',v=>{if(p.dict!==!!v){rememberScroll();p.dict=!!v;save();render(false)}})
  bindBoard()
  if(dict){setupWheels();dictionary()}
  else find()
  if(dict&&positions[pos])scrollPosition()
  else $('#neck').scrollTop=scrolls[+dict]
  updateStrip()
}
function pegIndicators(){
  const i=sound.ctx?.state==='running'?sound.reference?.lane:null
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
  const sig=[t.id,p.electric,el.clientWidth,el.clientHeight].join(':')
  if(el.dataset.shape===sig)return
  el.dataset.shape=sig
  el.innerHTML=head(t,p.electric,el.clientWidth,el.clientHeight)
  all('.peg',el).forEach((b,i)=>{
    const select=()=>sound.peg(t.courses[i].openMidi,i)
    let pressed
    b.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0)return
      pressed=e.pointerId;b.setPointerCapture(pressed);select()
    }
    b.onpointerup=e=>{
      if(pressed!==e.pointerId)return
      pressed=null
      if(sound.reference?.lane===i&&sound.ctx?.state==='suspended')sound.unlock()
    }
    b.onpointercancel=e=>{
      if(e.pointerId===pressed&&sound.reference?.lane===i)sound.referenceOff()
      pressed=null
    }
    b.onclick=e=>{if(!e.detail)select()}
  })
  pegIndicators()
}
function tuner(){
  const t=tuning()
  main.innerHTML=contextTitle()+`<div class="tuneControls">${timbre()}
    <div class="playmode">${radio('playmode',[[0,'Oscillator'],[1,'Pluck']],+p.pluck)}
    ${textButton('wave','')}<small id="repeat">Every 5 s</small></div></div>
    <div id="hz" role="status"></div><div id="head"></div><div class="pad" id="strum"></div>`
  $('#context').onclick=()=>context()
  bindGroup('timbre',setElectric)
  const wave=()=>{
    $('#wave').hidden=p.pluck;$('#repeat').hidden=!p.pluck
    $('#wave').innerHTML=icon(p.triangle?'triangle':'sine')+(p.triangle?'Triangle':'Sine')
    all('#playmode button').forEach((b,i)=>active(b,i===+p.pluck))
  }
  wave()
  $('#wave').onclick=()=>{p.triangle=!p.triangle;sound.refreshReference('wave');wave();save()}
  bindGroup('playmode',v=>{
    if(!!v===p.pluck)return
    p.pluck=!!v;sound.refreshReference('mode');wave();save()
  })
  const watch=new ResizeObserver(drawHead);watchers.push(watch);watch.observe($('#head'));drawHead()
  bindPad($('#strum'),tuning,()=>t.courses.map(()=>0))
}
function editor(editing){
  sound.referenceOff();previousFocus=editing?'editTuning':'newTuning'
  const t=tuning()
  const data=editing?p.customs.find(x=>x.id===p.tuning):{name:'',note:'',span:t.maxPhysicalFret,pitches:t.courses.map(c=>c.openMidi[0]),id:'local-'+Date.now().toString(36)}
  draft={...data,pitches:[...data.pitches]}
  const options=(n,start)=>Array.from({length:n},(_,i)=>i+start)
  modal(editing?'Edit tuning':'Custom tuning',`
    <form id="editForm" novalidate><input id="tName" aria-label="Name" placeholder="Name" maxlength="36" value="${esc(draft.name)}" required>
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
  $('#cancel').onclick=back
  $('#editForm').oninput=()=>$('#editError').textContent=''
  if(editing)$('#delete').onclick=()=>{
    modal('Delete tuning?',`<p class="lead">Remove “${esc(t.name)}” from this device and switch to Standard guitar?</p><div class="confirmActions"><button class="pill" id="never">Cancel</button><button id="remove" class="pill">Delete</button></div>`,'confirm',true,$('#delete'))
    $('#never').onclick=back
    $('#remove').onclick=()=>{
      closeView()
      p.customs=p.customs.filter(c=>c.id!==t.id)
      setTuning('g6_standard',p.capo,t,true)
    }
  }
  $('#editForm').onsubmit=e=>{
    e.preventDefault()
    draft.name=$('#tName').value.trim();draft.note=$('#tNote').value.trim()
    try{
      custom(draft)
      if(p.customs.some(c=>c.id!==draft.id&&c.name.toLowerCase()===draft.name.toLowerCase()))throw Error('Choose a different name.')
    }catch(e){
      $('#editError').textContent=e.message
      $('#editError').scrollIntoView({block:'nearest'})
      return
    }
    p.customs=[...p.customs.filter(c=>c.id!==draft.id),draft]
    const id=draft.id;closeView();setTuning(id,p.capo,t,true)
  }
}
function keyboard(){
  const view=window.visualViewport
  const edit=dialog.open&&document.activeElement.matches('input:not([type=range]):not([type=checkbox])')
  const cut=edit&&view&&view.scale===1?Math.max(0,innerHeight-view.height-view.offsetTop):0
  document.body.style.setProperty('--occluded',cut+'px')
  if(cut)requestAnimationFrame(()=>{if(dialog.open)document.activeElement.scrollIntoView({block:'nearest'})})
}
const installed=()=>navigator.standalone===true||matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches
function geometry(){
  const out=$('#geometry')
  if(!out)return
  const doc=document.documentElement,app=$('#app'),view=window.visualViewport
  const root=doc.getBoundingClientRect(),box=app.getBoundingClientRect(),nav=$('nav').getBoundingClientRect()
  const css=getComputedStyle(app),top=parseFloat(css.paddingTop),bottom=parseFloat(css.paddingBottom)
  const round=Math.round,h=round(box.height),screenH=screen.height
  const verdict=!installed()?'Browser layout':h+1<screenH?'Short viewport':Math.abs(h-screenH)<=1?'Full height':'Installed layout'
  const rows=[
    ['Optimize',p.optimize?'On':'Off'],['Screen',screen.width+' × '+screenH],
    ['Window / visual',innerHeight+' / '+(view?round(view.height):'—')],
    ['Layout / root',doc.clientHeight+' / '+round(root.height)],
    ['App height',h],['Safe area, top / bottom',round(top)+' / '+round(bottom)],
    ['Navigation, top / bottom',round(nav.top)+' / '+round(nav.bottom)],
    ['Space below tabs',round((installed()?screenH:box.bottom)-nav.bottom)]]
  const note=!installed()?'Open from the Home Screen to check the installed layout.':
    h+1<screenH?(p.optimize?'If the gap persists, close and reopen from the Home Screen.':'Enable Optimize Home Screen layout to request full height.'):
    'Space below the tabs is reserved for the home indicator.'
  out.innerHTML=`<p class="lead">${verdict}</p><dl>${rows.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl><p>${note}</p><p>Measurements in CSS pixels. Nothing is sent.</p>`
}
function display(){
  const doc=document.documentElement,view=window.visualViewport,home=installed()
  doc.classList.toggle('installed',home)
  doc.classList.toggle('optimized',home&&p.optimize)
  // The document must be allowed to request its full vh even when the
  // first visual and layout viewports both report a short launch. Cap only
  // the interactive grid until WebKit exposes the remaining touch surface.
  if(!home||!p.optimize)doc.style.removeProperty('--reachable')
  else if((!view||view.scale===1)&&!document.activeElement.matches('input:not([type=range]):not([type=checkbox])')){
    const available=view?Math.min(innerHeight,view.height+view.offsetTop):innerHeight
    if(available>0)doc.style.setProperty('--reachable',Math.round(available)+'px')
  }
  keyboard();geometry()
}
let settling=[]
function settleDisplay(){
  settling.forEach(clearTimeout);settling=[]
  display()
  if(installed()&&p.optimize&&!document.hidden)settling=[250,750,1500].map(ms=>setTimeout(display,ms))
}
window.visualViewport?.addEventListener('resize',display)
window.addEventListener('pageshow',settleDisplay)
window.addEventListener('resize',display)
document.addEventListener('visibilitychange',settleDisplay)
dialog.addEventListener('focusin',keyboard)
dialog.addEventListener('focusout',()=>requestAnimationFrame(display))
settleDisplay()
document.documentElement.style.setProperty('--grain',grain())
render()
install((message,apply)=>{offStatus=message;update=apply;indicators()})
