import {monday, effective, dateOf, iso, at, available, snapshot, catAt} from './core.js'

export const promptText='Analyse my Habits history to encourage sustainable participation, motivation and a balanced, fulfilling life. Recognize accomplishments and meaningful patterns with evidence. Account for changing goals, habit definitions, weights, categories, weekly surplus and pass days. Distinguish Daily, Full and Weekly successes. Where useful, calculate descriptive statistics, comparisons and visualizations. Be constructive and encouraging without generic praise, guilt, moralizing, perfectionism or treating more activity as inherently better. Suggest changes only if they improve sustainability, enjoyment or achievability. Do not fabricate missing data. The goal is continued meaningful participation, not maximal productivity.'
export const pack=(data,now=new Date())=>JSON.stringify({format:'habits-backup',schema:1,exported:now.toISOString(),data})
function check(valid){
  if(!valid) throw Error('This backup is incomplete or invalid.')
}
function fields(x,keys){
  check(x&&typeof x==='object'&&!Array.isArray(x))
  if(keys) check(Object.keys(x).sort().join('|')===keys.split(' ').sort().join('|')&&keys.split(' ').every(k=>Object.hasOwn(x,k)))
}
function date(d){
  check(typeof d==='string'&&/^[1-9]\d{3}-\d\d-\d\d$/.test(d)&&Number.isFinite(+dateOf(d))&&iso(dateOf(d))===d)
}
function list(a){check(Array.isArray(a))}
function int(x,max=Number.MAX_SAFE_INTEGER){check(Number.isSafeInteger(x)&&x>=1&&x<=max)}
function label(x){check(typeof x==='string'&&x.length>0&&x===x.trim()&&!/[\u0000-\u001f]/.test(x))}
function unique(a){check(new Set(a).size===a.length)}
export function validate(s){
  fields(s,'first last goals colour cats habits obligations days')
  date(s.first);date(s.last)
  check(s.last>=s.first&&typeof s.colour==='boolean')
  list(s.goals);list(s.cats);list(s.habits);fields(s.days)
  check(s.goals[0]?.from===monday(s.first)&&s.cats.length>=8)
  let prev=''
  for(const g of s.goals){
    fields(g,'from value');date(g.from);int(g.value,10000)
    check(g.from>prev&&monday(g.from)===g.from&&g.from<=effective(s.last))
    prev=g.from
  }
  const cats=new Map(),habits=new Map(),dates=new Set()
  for(const kind of ['cats','habits']){
    const habit=kind==='habits'
    s[kind].forEach((row,index)=>{
      fields(row,'id versions');list(row.versions)
      const {id,versions}=row
      check(id===kind[0]+(index+1)&&versions.length&&versions[0].archived===false)
      if(!habit&&index<8) check(versions[0].d===s.first&&versions[0].goal===4)
      let last=null
      for(const v of versions){
        fields(v,habit?'d title list primary secondary weight target pos archived'+(v.archived?' keep':''):'d name hex goal archived')
        date(v.d);dates.add(v.d)
        check(typeof v.archived==='boolean'&&v.d>=s.first&&v.d<=s.last&&(!last||(!last.archived&&last.d<=v.d)))
        if(habit){
          label(v.title);int(v.pos)
          check(['Daily','Flex','Extra'].includes(v.list)&&[2,4,8].includes(v.weight))
          check(Number.isInteger(v.target)&&v.target>=0&&v.target<=(v.list==='Daily'?7:0))
          check(v.secondary!==v.primary&&(v.secondary===null||cats.has(v.secondary)))
          for(const cid of [v.primary,v.secondary].filter(x=>x!==null)){
            const c=cats.get(cid)
            check(c&&c[0].d<=v.d&&(!c.at(-1).archived||c.at(-1).d>=v.d))
          }
          if(v.archived) check(typeof v.keep==='boolean'&&Object.keys(last).every(k=>['archived','d'].includes(k)||v[k]===last[k]))
        }else{
          label(v.name)
          check(typeof v.hex==='string'&&/^#[a-f0-9]{6}$/.test(v.hex))
          if(v.goal!==null) int(v.goal,4000000)
        }
        last=v
      }
      ;(habit?habits:cats).set(id,versions)
    })
  }
  for(const d of dates){
    const active=snapshot(s.habits,d)
    unique(active.map(h=>h.list+h.pos))
    for(const h of active) check(!catAt(s,h.primary,d).archived&&(!h.secondary||!catAt(s,h.secondary,d).archived))
  }
  list(s.obligations)
  const changeDates=new Set([...dates].map(effective))
  let previous=[]
  let index=0
  for(const w of [...changeDates].sort()){
    const expected=snapshot(s.habits,w).filter(h=>h.target).map(({id,target})=>({id,target}))
    if(JSON.stringify(previous)===JSON.stringify(expected)) continue
    const rule=s.obligations[index++]
    fields(rule,'d targets');check(rule.d===w)
    list(rule.targets);check(rule.targets.length===expected.length)
    rule.targets.forEach((r,i)=>{
      fields(r,'id target');check(r.id===expected[i].id&&r.target===expected[i].target)
    })
    previous=expected
  }
  check(index===s.obligations.length)
  for(const [d,r] of Object.entries(s.days)){
    date(d);check(d>=s.first&&d<=s.last)
    fields(r,'checks pass awards');check(typeof r.pass==='boolean')
    list(r.checks);list(r.awards);unique(r.awards)
    const allowed=new Set(available(s,d).map(h=>h.id))
    unique(r.checks.map(c=>c.id))
    for(const c of r.checks){
      fields(c,'id v col');check(allowed.has(c.id))
      int(c.v+1);int(c.col+1)
      const validVersion=(vs,index)=>vs[index]?.d<=d&&(!vs[index+1]||vs[index+1].d>=d)
      const vs=habits.get(c.id)
      check(validVersion(vs,c.v)&&validVersion(cats.get(vs[c.v].primary),c.col))
    }
    for(const k of r.awards){
      check(['daily','run','full','fullRun','week','weekRun','record0','record1','record2'].includes(k)||
        (cats.has(k)&&at(cats.get(k),d))||(habits.has(k)&&at(habits.get(k),d)))
    }
  }
  return s
}
// Reject duplicate object members before JSON.parse can silently collapse a date.
function uniqueKeys(text){
  const stack=[]
  for(const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}]/g)){
    if(token==='{') stack.push(new Set())
    else if(token==='}') stack.pop()
    else if(token.endsWith(':')){
      const key=JSON.parse(token.slice(0,-1)), keys=stack.at(-1)
      check(keys&&!keys.has(key));keys.add(key)
    }
  }
}
export function parse(text){
  const x=JSON.parse(text)
  uniqueKeys(text)
  fields(x,'format schema exported data')
  check(x.format==='habits-backup')
  if(x.schema!==1) throw Error('Unsupported backup version.')
  check(typeof x.exported==='string'&&new Date(x.exported).toISOString()===x.exported)
  return validate(x.data)
}
