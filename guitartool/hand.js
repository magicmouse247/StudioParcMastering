// Conservative fretting witness. Source checks and suggested performance grips
// are deliberately separate. A consistent contact map is not a comfort rating.
export function profile(t) {
  const bass=t.instrument.startsWith('bass')||t.instrument==='upright'
  const bowed=t.fretKind==='reference_positions'
  const small=t.nominalScaleMm<510, guitar=t.instrument.startsWith('guitar')||t.instrument==='custom'
  return {bass,bowed,guitar,width:guitar?5:bass||bowed?3:4,limit:guitar?110:bass?90:small?78:101,
    pitch:bass?13:small?9:8.7,wire:Array.from({length:t.maxPhysicalFret+1},(_,f)=>t.nominalScaleMm*(1-2**(-f/12)))}
}
export function sourceWitness(fs,ids) {
  if(fs.length!==ids.length||ids.some((n,i)=>!Number.isInteger(n)||n<0||n>4||!!n!==(fs[i]>0)))return false
  const stops=fs.filter(n=>n>0)
  if(Math.max(...stops)-Math.min(...stops)>3)return false
  let last=0,bar=0,bars=0
  for(let n=1;n<=4;n++){
    const a=ids.indexOf(n),b=ids.lastIndexOf(n)
    if(a<0)continue
    const f=fs[a]
    if(f<last-1)return false
    last=f
    for(let i=a;i<=b;i++)if(fs[i]<f||ids[i]===n&&fs[i]!==f)return false
    if(a!==b){
      if(n!==1&&b-a>2||bar>=f||++bars>2)return false
      bar=f
    }
  }
  return true
}
// A complete shifted G form has the two outside stops at the same fret.
// Retain this specific reach as an advanced option, never as a blanket relaxation.
export function movedG(fs){
  const s=fs[2]
  return fs.length===6&&s>0&&fs[0]===s+3&&fs[1]===s+2&&fs[3]===s&&fs[4]===s&&fs[5]===s+3
}
function pairOK(a,b,gap,p,stretch,relax){
  const axial=p.wire[b.f]-p.wire[a.f]
  const side=Math.max(0,a.a-b.b,b.a-a.b)*p.pitch
  const cap=!relax?[0,62,82,Math.min(p.limit,101)][gap]:[0,stretch?70:p.guitar?68:62,stretch?p.limit:p.guitar?92:82,p.limit][gap]
  if(axial<0||axial>p.limit||axial*axial+side*side>cap*cap)return false
  if((!relax||!p.guitar)&&a.f===b.f&&gap===1&&b.a-a.b>3)return false
  return true
}
function assign(groups,p,fs) {
  const list=groups.slice().sort((a,b)=>a.f-b.f||a.a-b.a)
  const fingers=[],stretch=movedG(fs)
  function place(i,lo,relax){
    if(i===list.length)return true
    const g=list[i],bar=g.a!==g.b
    for(let n=lo;n<=5-list.length+i;n++){
      if(bar&&n>1&&(g.b-g.a>2||n===2||fs.slice(g.a,g.b+1).some(x=>x!==g.f)))continue
      let ok=true
      for(let j=0;j<i;j++)if(!pairOK(list[j],g,n-fingers[j],p,stretch,relax)){ok=false;break}
      if(!ok)continue
      fingers[i]=n
      if(place(i+1,n+1,relax))return true
    }
    return false
  }
  // Try the comfortable assignment first. A spare finger can avoid an
  // unnecessary reach between adjacent fingers, including in open G.
  if(!place(0,1,false)&&!(p.guitar&&place(0,1,true))){
    if(!p.guitar)return null
    // Fingers stopping separate strings at a shared fret may trade places
    // without crossing in the longitudinal direction (e.g. Cm x31013).
    let found=false
    for(let j=1;j<list.length&&!found;j++)if(list[j-1].f===list[j].f){
      const previous=list[j-1]
      list[j-1]=list[j];list[j]=previous
      found=place(0,1,false)||place(0,1,true)
      if(!found){list[j]=list[j-1];list[j-1]=previous}
    }
    if(!found)return null
  }
  let wide=stretch
  for(let i=0;i<list.length;i++)for(let j=0;j<i;j++){
    const a=list[j],b=list[i],gap=fingers[i]-fingers[j]
    const span=Math.hypot(p.wire[b.f]-p.wire[a.f],Math.max(0,a.a-b.b,b.a-a.b)*p.pitch)
    if(span>[0,62,82,101][gap]||b.f-a.f>3||a.f===b.f&&gap===1&&b.a-a.b>3)wide=true
  }
  const ids=fs.map(()=>0)
  list.forEach((g,i)=>{for(let j=g.a;j<=g.b;j++)if(fs[j]===g.f)ids[j]=fingers[i]})
  return {ids,wide,contacts:list.length,bars:list.filter(g=>g.a!==g.b).map(g=>[g.a,g.b,g.f])}
}
export function solve(fs,p) {
  let active=0,min=Infinity,max=0,first=-1,last=-1
  for(let i=0;i<fs.length;i++)if(fs[i]>0){
    active|=1<<i;min=Math.min(min,fs[i]);max=Math.max(max,fs[i])
    if(first<0)first=i
    last=i
  }
  if(!active)return {ids:fs.map(()=>0),contacts:0,bars:[],reach:0}
  const reach=p.wire[max]-p.wire[min]
  if(max-min>=p.width||reach>p.limit||p.bowed&&last-first>1)return null
  const groups=[]
  function cover(left,bars,broad){
    if(!left)return assign(groups,p,fs)
    if(groups.length===4)return null
    const a=31-Math.clz32(left&-left),f=fs[a]
    let right=a
    if(!p.bowed&&bars.length<2&&!bars.includes(f)){
      const end=Math.min(fs.length-1,a+(p.bass||broad?2:5))
      for(let j=a+1;j<=end&&fs[j]>=f;j++){
        if(fs[j]===f){
          if(!(left&(1<<j)))break
          right=j
        }
      }
    }
    for(let b=right;b>=a;b--){
      if(fs[b]!==f)continue
      let set=0
      for(let j=a;j<=b;j++)if(fs[j]===f)set|=1<<j
      groups.push({a,b,f})
      const done=cover(left^set,a===b?bars:[...bars,f],broad||b-a>2)
      groups.pop()
      if(done)return done
    }
    return null
  }
  const w=cover(active,[],false)
  if(w)w.reach=reach
  return w
}
