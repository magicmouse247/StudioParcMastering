import * as C from './core.js'
import * as DB from './storage.js'
import {pack,parse,validate,promptText} from './backup.js'

const $=q=>document.querySelector(q), main=$('main'), dialog=$('dialog')
let state,revision,today=C.logical(),view={name:'home'},stack=[],cache=new Map()
let busy=false, timer, toastTimer, confirmAction, ready=false
const esc=x=>String(x).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
function date(d,opts={weekday:'short',month:'long',day:'numeric'}){
  return C.dateOf(d).toLocaleDateString('en-US',{...opts,timeZone:'UTC'})
}
const long=d=>date(d,{weekday:'long',month:'long',day:'numeric',year:'numeric'})
const short=d=>date(d,{month:'short',day:'numeric'})
function range(w){
  const end=C.add(w,6), y=w.slice(0,4), z=end.slice(0,4)
  return short(w)+(y===z?'':', '+y)+' – '+short(end)+', '+z
}
const paths={
 back:'M15 4L7 12l8 8',next:'M9 4l8 8-8 8',plus:'M5 12h14M12 5v14',
 down:'M5 9l7 7 7-7',up:'M5 15l7-7 7 7',tick:'M4 12l5 5L20 6',
 menu:'M4 12h.2M12 12h.2M20 12h.2'
}
function icon(name,size=20){
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24">${name==='colour'?'<circle cx="12" cy="12" r="8.5"/><path fill="currentColor" d="M12 3.5a8.5 8.5 0 0 0 0 17Z"/>':'<path '+(name==='menu'?'stroke-width="3"':'')+' d="'+paths[name]+'"/>'}</svg>`
}
function btn(a,text,cls='',more=''){
  return `<button type="button" class="${cls}" data-act="${a}" ${more}>${text}</button>`
}
const symbol=(act,label,name,more='',cls='')=>btn(act,icon(name,name==='plus'?23:name==='menu'?25:20),'icon '+cls,'aria-label="'+esc(label)+'" '+more)
function top(title,side=''){
  return `<header class="top sub">${symbol('back','Back','back','','back')}<h1>${esc(title)}</h1>${side?btn(side==='Cancel'?'back':'home',side,'side'):'<span class="side"></span>'}</header>`
}
const choice=(act,label,extra='')=>btn(act,esc(label)+icon('next',17),'choice '+extra)
const say=(title,line='')=>{
  clearTimeout(toastTimer)
  const n=$('#notice')
  n.innerHTML='<strong>'+esc(title)+'</strong>'+(line?'<span>'+esc(line)+'</span>':'')
  n.className='show'
  toastTimer=setTimeout(()=>{n.className='';n.textContent=''},line?3900:2300)
}
function warn(text){
  const el=$('#error')
  el.innerHTML=esc(text)+btn('dismiss','OK')
  el.hidden=false
}
function confirm(title,text,action,callback){
  confirmAction=callback
  dialog.innerHTML='<h1 id="question">'+esc(title)+'</h1><p>'+esc(text)+'</p>'+
    btn('confirm',action,'primary')+btn('cancel','Cancel','secondary','autofocus')
  dialog.showModal()
}
function menu(){
  dialog.innerHTML='<h1 id="question" class="caps">Menu</h1>'+
    ['History','Pillars','Calendar','Edit','Backup'].map(x=>choice(x.toLowerCase(),x)).join('')+btn('cancel','Cancel','secondary')
  dialog.showModal()
}
// Keep muted custom colours legible against either paper without modifying data.
const shades=new Map()
function ink(hex,night){
  const bg=night?'#242826':'#f6f3ec'
  const rgb=s=>s.slice(1).match(/../g).map(x=>parseInt(x,16))
  function lum(a){
    return a.map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4)
      .reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],.05)
  }
  const base=lum(rgb(bg))
  let a=rgb(hex)
  while((night?lum(a)/base:base/lum(a))<3.06) a=a.map(n=>night?Math.ceil(n+(255-n)*.04):Math.floor(n*.96))
  return '#'+a.map(n=>n.toString(16).padStart(2,'0')).join('')
}
function colour(c){
  if(!shades.has(c.hex)){
    const night=C.palette.find(x=>x[1]===c.hex)?.[2]||c.hex
    shades.set(c.hex,'style="--day:'+ink(c.hex,false)+';--night:'+ink(night,true)+'"')
  }
  return shades.get(c.hex)
}
function checklist(d){
  const items=C.available(state,d), r=C.record(state,d), week=C.week(state,C.monday(d),today)
  function row(h){
    const checked=r.checks.find(c=>c.id===h.id)
    const c=checked?C.shade(state,checked):C.catAt(state,h.primary,d)
    const rule=week.targets.find(t=>t.id===h.id)
    const reached=rule?rule.met:(week.count[h.id]||0)>=Math.min(week.eligible,h.target)
    const status=(h.target||rule)?(reached?'<b class="weekly">(weekly goal complete!)</b>':'<i class="weekly">(weekly goal incomplete)</i>'):''
    return btn('check:'+h.id,'<span aria-hidden="true" class="mark" '+colour(c)+'></span><span>'+esc(h.title)+status+'</span>','row',
      'role="checkbox" aria-checked="'+!!checked+'"')
  }
  return C.lists.map(list=>{
    const extra=list==='Extra',rows=items.filter(x=>x.list===list)
    const head=extra?btn('extra','Extra'+icon('down',18),'extra caps','aria-expanded="'+!!view.extra+'" aria-controls="extra"'):'<h2>'+list+'</h2>'
    return '<section class="'+(extra?'':'group')+'">'+head+'<div '+(extra?'id="extra" '+(!view.extra?'hidden':''):'')+'>'+rows.map(row).join('')+'</div></section>'
  }).join('')
}
function graph(w,home=false){
  const g=C.goal(state,w), col=state.colour
  let max=g
  const columns=Array.from({length:7},(_,i)=>{
    const d=C.add(w,i), before=d<state.first, future=d>today, {pass,checks}=C.record(state,d)
    const count=before||future?0:checks.length
    max=Math.max(max,count)
    const label=long(d)+', '+(before?'before first use':future?'future':count+' checked, goal '+g+(pass?', pass day':''))
    let cells='<span class="letter"><span>'+'MTWTFSS'[i]+'</span></span>'
    for(let j=0;j<Math.max(count,g);j++){
      const fill=j<count
      cells+='<span class="dot'+(fill?' filled':'')+(j>=g?' surplus':'')+(j===g?' beyond':'')+'" '+(fill&&col?colour(C.shade(state,checks[j])):'')+'></span>'
    }
    return btn('day:'+d,cells,'column'+(pass&&!future?' pass':'')+(before?' before':''),'aria-label="'+label+'" '+(before||future?'disabled':'')+(d===today?' aria-current="date"':''))
  }).join('')
  return `<article class="graph ${home?'current':'past'}"><div class="graphhead">${home?'<h2>This week</h2>':'<h3>'+range(w)+'</h3>'}
    ${symbol('colour','Category colours','colour','aria-pressed="'+col+'"')}</div>
    <div class="columns" style="--rows:${g}">${columns}${max>g?'<span class="rule"></span>':''}</div></article>`
}
function home(){
  const d=today,n=C.streaks(state,d,cache).current
  const title=btn('calendar',date(d),'date','aria-label="Calendar, '+long(d)+'"')
  const head='<header class="top">'+title+'<div class="actions">'+symbol('menu','Menu','menu')+symbol('add','Add Habit','plus')+'</div></header>'
  return head+'<div class="streaks">'+['Daily streak','Full days','Weeks'].map((x,i)=>'<div><span class="num">'+n[i]+'</span><span class="caption">'+x+'</span></div>').join('')+'</div>'+
    (d<state.first?'':checklist(d)+graph(C.monday(d),true))
}
function historyPage(){
  let w=C.monday(state.last),html=top('History'),first=C.monday(state.first)
  for(let i=0;i<view.limit&&w>=first;i++,w=C.add(w,-7)) html+=graph(w)
  return html+(w>=first?btn('more','Earlier weeks','secondary'):'')
}
function pager(title,prev,next,unit){
  return '<div class="pager">'+symbol('prev','Previous '+unit,'back',prev?'':'disabled')+'<span>'+title+'</span>'+symbol('next','Next '+unit,'next',next?'':'disabled')+'</div>'
}
function calendar(){
  const d=view.month,next=C.add(d,32).slice(0,7)+'-01'
  let grid=[...'MTWTFSS'].map(l=>'<span class="letter">'+l+'</span>').join('')
  for(let k=C.monday(d);k<next;k=C.add(k,1)){
    if(k<d){grid+='<span></span>';continue}
    const pass=C.record(state,k).pass&&k<=today
    grid+=btn('day:'+k,Number(k.slice(-2)),pass?'pass':'','aria-label="'+long(k)+(pass?', pass day':'')+'" '+
      (k<state.first||k>today?'disabled':'')+(k===today?' aria-current="date"':''))
  }
  return top('Calendar','Today')+pager(date(d,{month:'long',year:'numeric'}),d>state.first,next<=today,'month')+'<div class="calendar">'+grid+'</div>'
}
function dayPage(){
  const d=view.d,pass=C.record(state,d).pass
  return top(date(d)+', '+d.slice(0,4),'Today')+checklist(d)+btn('pass','Pass day'+(pass?icon('tick'):'＋'),'choice passbtn','aria-pressed="'+pass+'"')
}
function pillars(){
  const w=view.w, data=C.week(state,w,today).pillars
  const peak=Math.max(1,...data.map(x=>x.ratio||0))
  return top('Pillars')+pager(range(w),w>C.monday(state.first),w<C.monday(today),'week')+
    '<div style="--goal:'+100/peak+'%">'+(data.some(p=>p.ratio!==null)?'<div class="scale"><span>100%</span></div>':'')+
    data.map(p=>`<div class="pair"><span>${esc(p.name)}</span><small>${p.actual/4}${p.ratio===null?' pts · Unscored':' / '+p.expected/4+' pts'}</small></div>
      ${p.ratio===null?'<div style="height:18px"></div>':'<div class="track" aria-hidden="true"><span '+colour(p)+'><b style="display:block;width:'+100*p.ratio/peak+'%;background:var(--cat);height:100%;border-radius:2px"></b></span></div>'}`).join('')+'</div>'
}

const field=(id,title,html)=>'<label for="'+id+'">'+title+'</label>'+html
const input=(id,value,attrs='')=>'<input id="'+id+'" name="'+id+'" value="'+esc(value)+'" '+attrs+'>'
const select=(id,title,options,value,required=false)=>field(id,title,'<span class="selectwrap"><select id="'+id+'" name="'+id+'" '+(required?'required':'')+'>'+
  options.map(x=>{const [key,text]=Array.isArray(x)?x:[x,x];return '<option value="'+key+'" '+(String(key)===String(value)?'selected':'')+'>'+esc(text)+'</option>'}).join('')+'</select>'+icon('down',17)+'</span>')
const saveButton='<button type="submit" class="primary">Save</button>'
const note=t=>'<p class="note">'+esc(t)+'</p>'
const archiveButton=t=>btn('archive','Archive '+t,'archive')
const effectiveText=()=>C.effective(today)===today?'this week':'Monday, '+short(C.effective(today))
function edit(){
  const all=C.habits(state,today),w=C.monday(today), g=C.goal(state,w), future=C.goal(state,C.effective(today))
  const rules=C.rules(state,w)
  let html=top('Edit')+'<form id="goalForm">'+field('goal','Daily goal','<div class="pair">'+input('goal',future,'type="number" min="1" max="10000" step="1" inputmode="numeric" required')+saveButton+'</div>')+
    note('This week · '+g+(w!==today?'   /   From '+short(C.effective(today))+' · '+future:''))+
    '<p class="note" id="warning" '+(future<=all.length?'hidden':'')+'>Above the number of available habits ('+all.length+').</p></form>'
  html+='<section class="block"><h2>Habits</h2>'+choice('add','Add Habit')+note('Weekly changes apply '+effectiveText()+'.')+'</section>'
  for(const list of C.lists){
    const group=all.filter(h=>h.list===list)
    html+='<section class="block"><h2>'+list+'</h2>'+group.map((h,i)=>{
      const rule=rules.find(r=>r.id===h.id)?.target||0
      let text=h.target?h.target+'/week':''
      if(rule!==h.target) text=(rule?rule+'/week':'No target')+' → '+(text||'No target')+' · '+short(C.effective(today))
      return '<div class="item">'+btn('habit:'+h.id,'<span>'+esc(h.title)+(text?'<small>'+text+'</small>':'')+'</span>','choice')+
        '<div class="actions">'+symbol('up:'+h.id,'Move '+h.title+' up','up',i?'':'disabled')+symbol('down:'+h.id,'Move '+h.title+' down','down',i===group.length-1?'disabled':'')+'</div></div>'
    }).join('')+'</section>'
  }
  const cats=C.categories(state,today)
  return html+'<section class="block"><h2>Categories</h2>'+cats.map(c=>btn('category:'+c.id,'<span class="inline"><span class="swatch" '+colour(c)+'></span>'+esc(c.name)+'</span><small>'+(c.goal?c.goal/4+' pts/day':'Unset')+'</small>','choice')).join('')+choice('newcat','Add Category')+'</section>'
}
function habitForm(){
  const cats=C.categories(state,today).map(c=>[c.id,c.name])
  const h=C.habits(state,today).find(x=>x.id===view.id)||{title:'',list:'Daily',primary:'',secondary:null,weight:4,target:0}
  return top(h.id?'Edit Habit':'Add Habit','Cancel')+'<form id="habitForm">'+
    field('title','Title',input('title',h.title,'required autocapitalize="sentences"'))+
    select('list','List',C.lists,h.list)+
    select('primary','Primary category',[['','Choose a category'],...cats],h.primary,true)+
    (!cats.length?btn('newcat','Add Category','secondary'):'')+
    select('secondary','Secondary category',[['','None'],...cats],h.secondary||'')+
    select('weight','Weight',[[2,'Low'],[4,'Medium'],[8,'High']],h.weight)+
    '<div id="freq" '+(h.list==='Daily'?'':'hidden')+'>'+
    select('target','Frequency',[[0,'Daily'],[1,'Weekly'],...[2,3,4,5,6,7].map(n=>[n,n+' / week'])],h.target)+'</div>'+
    '<div id="when" '+(h.target?'':'hidden')+'>'+note('Weekly changes apply '+effectiveText()+'.')+'</div>'+
    saveButton+(h.id?archiveButton('Habit'):'')+'</form>'
}
function catForm(){
  const c=C.categories(state,today).find(x=>x.id===view.id)||{name:'',hex:'#718779',goal:4}
  const used=c.id&&C.available(state,today).some(h=>h.primary===c.id||h.secondary===c.id)
  const rate=c.id&&C.categoryRate(state,c.id,C.monday(today))
  return top(c.id?'Edit Category':'Add Category','Cancel')+'<form id="catForm">'+
    field('title','Name',input('title',c.name,'required'))+field('hex','Colour',input('hex',c.hex,'type="color"'))+
    field('points','Daily pillar goal',input('points',c.goal?c.goal/4:'','inputmode="decimal" type="number" min="0.25" max="1000000" step="0.25" placeholder="Unset"'))+
    note('Use quarter points or leave blank to turn off. Changes apply '+effectiveText()+'.')+
    (c.id&&today!==C.monday(today)?note('This week · '+(rate?rate/4+' pts/day':'Unset')):'')+
    saveButton+(used?note('In use. Reassign habits before archiving this category.'):c.id?archiveButton('Category'):'')+'</form>'
}
function backup(){
  return top('Backup')+btn('copy','Copy Backup','primary')+
    note('Keep a private copy outside Habits. Backups are plain text and unencrypted.')+
    btn('restore','Restore Backup','secondary')+btn('analysis','Copy for Analysis','secondary')+
    note('Includes your history and an analysis prompt. Nothing is sent automatically.')+
    '<div id="manual"></div><p class="note" id="offline">'+(ready?'Ready offline':'Offline setup pending')+'</p>'
}
function restore(){
  return top('Restore Backup','Cancel')+note('Restoring replaces everything on this device. Save a copy of your current history first.')+
    btn('copy','Copy Backup','secondary')+'<div id="manual"></div><form id="restoreForm">'+
    field('json','Paste backup','<textarea id="json" name="json" required autocorrect="off" autocapitalize="none" spellcheck="false"></textarea>')+
    '<button class="primary">Review Backup</button></form>'
}
async function copy(analysis){
  const text=(analysis?promptText+'\n\n':'')+pack(state)
  try{
    await navigator.clipboard.writeText(text)
    say(analysis?'Copied for analysis':'Backup copied')
  }catch{
    if(!$('#manual')) return
    $('#manual').innerHTML=field('plain','Select and copy this text','<textarea id="plain" readonly spellcheck="false"></textarea>')
    $('#plain').value=text
    $('#plain').focus();$('#plain').select()
  }
}
function syncForm(){
  if(!$('#habitForm')) return
  const daily=$('#list').value==='Daily'
  $('#freq').hidden=!daily
  $('#when').hidden=!(daily&&Number($('#target').value)||C.rules(state,C.monday(today)).some(h=>h.id===view.id))
  const primary=$('#primary').value, secondary=$('#secondary')
  if(secondary.value===primary) secondary.value=''
  for(const o of secondary.options) o.disabled=!!primary&&o.value===primary
}
const pages={home,history:historyPage,calendar,day:dayPage,edit,habit:habitForm,category:catForm,pillars,backup,restore}
function paint(y=scrollY,focus=false){
  const prior=document.activeElement?.dataset.act
  main.innerHTML=pages[view.name]()
  syncForm()
  if(focus) main.focus({preventScroll:true})
  else if(prior) [...main.querySelectorAll('button')].find(x=>x.dataset.act===prior&&!x.disabled)?.focus({preventScroll:true})
  scrollTo(0,y)
}
function go(name,options={}){
  stack.push({...view,y:scrollY})
  view={name,...options}
  paint(0,true)
}
function homePage(){
  stack=[];view={name:'home'}
  paint(0,true)
}
function back(){
  view=stack.pop()||{name:'home'}
  paint(view.y||0,true)
}
function failure(e){
  warn(e?.message?.startsWith('Another window')?e.message:'Couldn’t save. Reopen Habits and check available storage before trying again.')
}
function accept(result){
  state=result.state;revision=result.rev
}
async function commit(change,after=paint,d=null,replacement=null){
  if(busy) return
  busy=true
  try{
    const draft=replacement||(d?{...state,days:{...state.days}}:structuredClone(state))
    const events=change(draft)
    if(!d) validate(draft)
    const result=await DB.save(revision,draft,d,!!replacement)
    accept(result)
    if(!d||d!==today) cache.clear()
    after()
    if(events?.length){
      const titles=events.map(e=>e.text)
      // Concurrent awards share a single short-lived announcement.
      const runs=titles.filter(x=>/ in a Row!$|-Day Streak!$/.test(x))
      const other=titles.filter(x=>!runs.includes(x))
      const heading=other.slice(0,2).join(' · ')||runs.shift()
      const details=[...runs,...other.slice(2)].join(' · ')
      say(heading,details||events[0].by)
    }
  }catch(e){failure(e)}
  finally{busy=false}
}
function archive(){
  const kind=view.name==='habit'?'habits':'cats',id=view.id
  const item=C.snapshot(state[kind],today).find(h=>h.id===id)
  const weekly=kind==='habits'&&today!==C.monday(today)&&C.rules(state,C.monday(today)).some(h=>h.id===id)
  confirm('Archive '+(item.title||item.name)+'?','Past entries and checked items stay in your history.'+(weekly?' This week’s target remains through Sunday.':''),'Archive',()=>{
    commit(s=>{C.revise(s,kind,id,{archived:true},today)},back)
  })
}
function submit(form){
  const values=Object.fromEntries(new FormData(form))
  if(form.id==='restoreForm'){
    let data
    try{data=parse(values.json)}catch(e){warn((e.message==='Unsupported backup version.'?e.message:'Invalid backup.')+' Nothing was replaced.');return}
    confirm('Replace all data?',data.habits.length+' habits including archived items, starting '+long(data.first)+'. Your existing history will be replaced.','Replace All',()=>{
      commit(s=>{if(s.last<today)s.last=today},()=>{homePage();say('Backup restored')},null,data)
    })
    return
  }
  if(form.id==='goalForm'){
    commit(s=>{C.setGoal(s,today,+values.goal)},()=>{paint();say('Daily goal saved')})
    return
  }
  const title=values.title.trim()
  if(!title){warn('Enter a name.');$('#title').focus();return}
  if(form.id==='habitForm'){
    const {list,primary,secondary,weight,target}=values
    commit(s=>{C.revise(s,'habits',view.id,{title,list,primary,secondary:secondary||null,
      weight:+weight,target:list==='Daily'?+target:0},today)},back)
  }else{
    commit(s=>{C.revise(s,'cats',view.id,{name:title,hex:values.hex,goal:values.points?+values.points*4:null},today)},back)
  }
}

const queue=[]
async function toggle(id){
  const d=view.d||today
  const row=main.querySelector('[data-act="check:'+id+'"]')
  if(row) row.setAttribute('aria-checked',row.getAttribute('aria-checked')!=='true')
  queue.push({d,id})
  if(busy) return
  while(queue.length){
    const job=queue.shift(),before=revision
    if(C.logical()!==today){queue.length=0;refresh();return}
    await commit(s=>{
      const was=C.record(s,job.d)
      C.changeDay(s,job.d,job.id,today)
      if(job.d===today&&(!job.id||!was.checks.some(c=>c.id===job.id))) return C.recognize(s,today,cache)
    },paint,job.d)
    if(revision===before){queue.length=0;paint()}
  }
}
function action(a){
  const [key,id]=a.split(':')
  if(key==='dismiss'){$('#error').hidden=true;return}
  if(!state||!clockOK()) return
  if((key==='check'||key==='pass')&&(!busy||processing)){
    processing=true
    toggle(key==='pass'?null:id).finally(()=>{if(!busy)processing=false})
    return
  }
  if(busy)return
  if(dialog.open) dialog.close()
  if(['edit','add'].includes(key)&&today<state.last){
    warn('Your clock is behind your latest entry. Checklist history is preserved. Edit definitions when the date catches up.');return
  }
  switch(key){
    case 'home':homePage();break
    case 'back':back();break
    case 'confirm':confirmAction();break
    case 'menu':menu();break
    case 'calendar':go(key,{month:today.slice(0,7)+'-01'});break
    case 'history':go(key,{limit:12});break
    case 'more':view.limit+=12;paint();break
    case 'pillars':go(key,{w:C.monday(today)});break
    case 'prev':case 'next':
      if(view.w) view.w=C.add(view.w,key==='prev'?-7:7)
      else view.month=C.add(view.month,key==='prev'?-1:32).slice(0,7)+'-01'
      paint();break
    case 'day':if(id<=today&&id>=state.first)go('day',{d:id});break
    case 'extra':view.extra=!view.extra;paint();break
    case 'colour':commit(s=>{s.colour=!s.colour});break
    case 'up':case 'down':commit(s=>{C.move(s,id,key==='up'?-1:1,today)});break
    case 'add':go('habit');break
    case 'habit':case 'category':go(key,{id});break
    case 'newcat':go('category');break
    case 'archive':archive();break
    case 'edit':case 'backup':case 'restore':go(key);break
    case 'copy':case 'analysis':copy(key==='analysis');break
  }
}
let processing=false
function clockOK(){
  if(today===C.logical())return true
  refresh();return false
}
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-act]')
  if(button&&!button.disabled) action(button.dataset.act)
})
main.addEventListener('submit',event=>{
  event.preventDefault()
  if(!busy&&clockOK()) submit(event.target)
})
main.addEventListener('input',()=>{
  if($('#goal')) $('#warning').hidden=Number($('#goal').value)<=C.habits(state,today).length
})
main.addEventListener('change',syncForm)
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!dialog.open&&stack.length&&!busy) back()
})
function schedule(){
  clearTimeout(timer)
  const now=new Date(),boundary=new Date(now)
  boundary.setHours(4,0,0,0)
  if(boundary<=now) boundary.setDate(boundary.getDate()+1)
  timer=setTimeout(()=>{if(today!==C.logical()) refresh();else schedule()},Math.max(20,Math.min(30000,boundary-now+10)))
}
async function refresh(){
  if(!state)return
  if(busy){clearTimeout(timer);timer=setTimeout(refresh,150);return}
  const d=C.logical(),changed=d!==today
  // Check another window's revision without locking taps on ordinary focus.
  const expected=revision
  if(changed) busy=true
  try{
    const result=await DB.load(d,expected)
    if(expected!==revision||(!changed&&busy)) return
    if(result) accept(result)
    if(state.last<d) accept(await DB.save(revision,{...state,last:d}))
    if(result||changed){
      today=d;cache.clear()
      if(dialog.open)dialog.close()
      homePage()
    }
  }catch(e){failure(e)}
  finally{if(changed)busy=false;schedule()}
}
async function init(){
  try{
    await DB.open()
    accept(await DB.load(today))
    if(state.last<today) accept(await DB.save(revision,{...state,last:today}))
    paint(0)
    schedule()
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()})
    window.addEventListener('pageshow',refresh)
    window.addEventListener('focus',refresh)
    try{navigator.storage?.persist?.().catch(()=>{})}catch{}
  }catch{
    main.innerHTML='<p>Habits couldn’t open its local history. Close other copies, check storage and try again.</p>'+btn('reload','Try again','secondary')
    $('[data-act="reload"]').onclick=()=>location.reload()
  }
}
async function offline(){
  try{
    await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'})
    await navigator.serviceWorker.ready
    ready=true
    if($('#offline')) $('#offline').textContent='Ready offline'
  }catch{warn('Offline setup unavailable. Reopen online from the secure site.')}
}
init()
offline()
