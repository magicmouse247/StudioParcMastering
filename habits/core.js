// Civil dates use UTC only as a calendar calculator. The device supplies the wall clock.
export const dateOf = key => new Date(key+'T12:00:00Z')
export const iso = date => date.toISOString().slice(0,10)
export function add(key,n){
  const d=dateOf(key)
  d.setUTCDate(d.getUTCDate()+n)
  return iso(d)
}
export const monday = key=>add(key,-((dateOf(key).getUTCDay()+6)%7))
export const effective = key=>key===monday(key)?key:add(monday(key),7)
export function logical(now=new Date()){
  const d=new Date(Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()))
  return add(iso(d),now.getHours()<4?-1:0)
}
export const lists=['Daily','Flex','Extra']
export const palette=[
 ['Nutrition','#6e886a','#9ab892'],['Exercise','#b56b58','#d09a88'],
 ['Brain','#6b829a','#9ab1ce'],['Spirit','#937ca5','#b5a1cc'],
 ['Music','#af8a47','#d4b478'],['Social','#b77e59','#d6a887'],
 ['Hygiene','#65949a','#91bdc0'],['House','#8b8578','#b8b0a2']
]
export function start(d){
  return {first:d,last:d,colour:false,goals:[{from:monday(d),value:5}],
    cats:palette.map(([name,hex],i)=>({id:'c'+(i+1),versions:[{d,name,hex,goal:4,archived:false}]})),
    habits:[],obligations:[],days:{}}
}
export function at(versions,d){
  let left=0,right=versions.length
  while(left<right){
    const mid=(left+right)>>1
    if(versions[mid].d<=d) left=mid+1
    else right=mid
  }
  return versions[left-1]
}
export function snapshot(rows,d,all=false){
  return rows.flatMap(({id,versions})=>{
    const v=at(versions,d)
    return v && (all||!v.archived)?[{id,...v}]:[]
  })
}
export const categories=(s,d)=>snapshot(s.cats,d)
export const habits=(s,d)=>snapshot(s.habits,d).sort((a,b)=>a.pos-b.pos)
export const goal=(s,w)=>s.goals.findLast(v=>v.from<=w)?.value
export function setGoal(s,d,value){
  const from=effective(d)
  s.goals=s.goals.filter(v=>v.from<from)
  s.goals.push({from,value})
}
// Copy-on-change weekly obligation snapshots, independent of checklist changes.
// A version remains in effect until the next dated snapshot.
export function rules(s,w){
  return at(s.obligations,w)?.targets||[]
}
function scheduleRules(s,d){
  const from=effective(d)
  const targets=habits(s,d).filter(h=>h.target).map(({id,target})=>({id,target}))
    .sort((a,b)=>Number(a.id.slice(1))-Number(b.id.slice(1)))
  s.obligations=s.obligations.filter(x=>x.d<from)
  if(JSON.stringify(rules(s,from))!==JSON.stringify(targets)) s.obligations.push({d:from,targets})
}
export function revise(s,kind,id,values,d){
  if(d!==s.last) throw Error('Edit definitions on the latest observed day.')
  const rows=s[kind]
  let row=rows.find(r=>r.id===id)
  if(!id){
    row={id:kind[0]+(rows.length+1),versions:[]}
    rows.push(row)
  }
  const previous=row.versions.at(-1)
  if(previous?.archived) throw Error('Already archived.')
  const v={archived:false,...previous,...values,d}
  if(kind==='habits' && v.list!==previous?.list){
    v.pos=habits(s,d).filter(h=>h.list===v.list).at(-1)?.pos+1||1
  }
  if(kind==='habits'&&v.archived) v.keep=record(s,d).checks.some(c=>c.id===id)
  row.versions.push(v)
  if(kind==='habits'&&(previous?.target||v.target)) scheduleRules(s,d)
  return row.id
}
export function move(s,id,by,d){
  const all=habits(s,d),h=all.find(x=>x.id===id)
  const list=all.filter(x=>x.list===h.list), other=list[list.indexOf(h)+by]
  if(other){
    revise(s,'habits',id,{pos:other.pos},d)
    revise(s,'habits',other.id,{pos:h.pos},d)
  }
}
export const record=(s,d)=>s.days[d]||{pass:false,checks:[],awards:[]}
const entity=(rows,id)=>rows[Number(id.slice(1))-1]
export const catAt=(s,id,d)=>at(entity(s.cats,id).versions,d)
export const credited=(s,c)=>entity(s.habits,c.id).versions[c.v]
export const shade=(s,c)=>entity(s.cats,credited(s,c).primary).versions[c.col]
// Current rules set Full eligibility. Archived checks stay reversible that day.
// A midweek retirement still offers the old weekly commitment through Sunday.
export function available(s,d){
  const required=rules(s,monday(d))
  return snapshot(s.habits,d,true).filter(h=>!h.archived || (h.keep&&h.d===d) ||
    required.some(r=>r.id===h.id)).sort((a,b)=>a.pos-b.pos)
}
export function changeDay(s,d,id,today){
  if(d<s.first||d>today||today>s.last) throw Error('Date outside your history.')
  const r=structuredClone(record(s,d))
  if(id===null) r.pass=!r.pass
  else {
    const i=r.checks.findIndex(c=>c.id===id)
    if(i>=0) r.checks.splice(i,1)
    else{
      const h=available(s,d).find(v=>v.id===id)
      if(!h) throw Error('Habit unavailable.')
      const versions=entity(s.habits,id).versions, colors=entity(s.cats,h.primary).versions
      r.checks.push({id,v:versions.indexOf(at(versions,d)),col:colors.indexOf(at(colors,d))})
    }
  }
  s.days[d]=r
}
export function day(s,d){
  const {pass,checks}=record(s,d)
  const ids=new Set(checks.map(c=>c.id)), all=habits(s,d)
  const daily=all.filter(h=>h.list==='Daily'&&!h.target), flex=all.filter(h=>h.list==='Flex')
  return {pass,checks,daily:!pass&&ids.size>=goal(s,monday(d)),
    full:!pass&&daily.length+flex.length>0&&daily.every(h=>ids.has(h.id))&&
      (!flex.length||flex.some(h=>ids.has(h.id)))}
}
export function categoryRate(s,id,w){
  const initial=w<s.first&&Number(id.slice(1))<=8
  return initial?entity(s.cats,id).versions[0].goal:catAt(s,id,w)?.goal??null
}
export function week(s,w,today){
  let eligible=0,elapsed=0,total=0
  const count={},points={}
  for(let i=0;i<7;i++){
    const d=add(w,i)
    if(d<s.first) continue
    if(d>today){ eligible++; continue }
    const r=record(s,d)
    if(!r.pass){eligible++;elapsed++}
    for(const c of r.checks){
      total++
      count[c.id]=(count[c.id]||0)+1
      const h=credited(s,c)
      points[h.primary]=(points[h.primary]||0)+h.weight
      if(h.secondary) points[h.secondary]=(points[h.secondary]||0)+h.weight/2
    }
  }
  const quota=goal(s,w)*Math.min(5,eligible)
  const targets=rules(s,w).map(h=>{
    const needed=Math.min(h.target,eligible),done=count[h.id]||0
    return {...h,needed,done,met:done>=needed}
  })
  const end=add(w,6)
  const pillars=snapshot(s.cats,today<end?today:end,true)
    .filter(c=>!c.archived||c.d>=w||points[c.id]).map(c=>{
      const rate=categoryRate(s,c.id,w)
      const expected=(rate||0)*elapsed, actual=points[c.id]||0
      return {...c,actual,expected,ratio:expected?actual/expected:null}
    })
  return {quota,eligible,elapsed,total,targets,pillars,count,
    success:eligible>0&&total>=quota&&targets.every(t=>t.met)}
}
// Reuse only complete weeks before an edit. No derived scores enter a backup.
export function streaks(s,today,cache=new Map()){
  let current=[0,0,0],best=[0,0,0],prior=[0,0,0]
  const live=monday(today)
  function score(i,met,skip,pending){
    if(skip) return
    if(met) current[i]++
    else if(!pending) current[i]=0
    best[i]=Math.max(best[i],current[i])
  }
  for(let w=monday(s.first);w<=live;w=add(w,7)){
    if(w<live&&cache.has(w)){
      const c=cache.get(w)
      current=c.current.slice();best=c.best.slice()
      continue
    }
    for(let i=0;i<7;i++){
      const d=add(w,i)
      if(d<s.first||d>today) continue
      if(d===today) prior=best.slice()
      const result=day(s,d)
      score(0,result.daily,result.pass,d===today)
      score(1,result.full,result.pass,d===today)
    }
    const x=week(s,w,today)
    score(2,x.success,!x.eligible,w===live)
    if(w<live) cache.set(w,{current:current.slice(),best:best.slice()})
  }
  return {current,best,prior}
}
export const milestone=n=>[1,2,3,5,7,10,14].includes(n)||(n>=15&&n%5===0)
export function recognize(s,d,cache){
  const w=monday(d),a=day(s,d),b=week(s,w,d),{current:n,prior}=streaks(s,d,cache)
  const seen=new Set()
  for(let k=w;k<=d;k=add(k,1)) for(const key of record(s,k).awards) seen.add(key)
  const awards=record(s,d).awards, news=[]
  function award(key,text,by='Nice work!',weekly=false){
    if((weekly?seen.has(key):awards.includes(key))) return
    awards.push(key)
    news.push({text,by})
  }
  if(a.daily){
    award('daily','Daily Goal Reached!')
    const special=milestone(n[0])
    award('run',special?n[0]+'-Day Streak!':n[0]+' Days in a Row!',special?'Congratulations!':'Nice work!')
  }
  if(a.full){
    award('full','Full Day Complete!','Well done!')
    if(n[1]>1) award('fullRun',n[1]+' Full Days in a Row!','Excellent work!')
  }
  if(b.success){
    award('week','Weekly Goal Reached!','Great work!',true)
    if(n[2]>1) award('weekRun',n[2]+' Weeks in a Row!','Congratulations!',true)
  }
  for(const t of b.targets) if(t.met&&t.needed) award(t.id,at(entity(s.habits,t.id).versions,d).title+' Goal Reached!','Nice work!',true)
  for(const p of b.pillars) if(p.ratio>=1) award(p.id,p.name+' Goal Reached!','Well done!',true)
  ;[a.daily,a.full,b.success].forEach((met,i)=>{
    if(met&&n[i]>prior[i]) award('record'+i,'New Personal Record!','Congratulations!',i===2)
  })
  return news.filter((x,i)=>news.findIndex(y=>y.text===x.text)===i)
}
