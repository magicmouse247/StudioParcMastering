import {chord,pc,project,mask,bit,count,course,presets} from './music.js'
import {movedG,solve,profile,sourceWitness} from './hand.js'
import seeds from './seeds.js'
export const keyFor=(t,r,id,b)=>JSON.stringify([t.id,t.instrument,t.nominalScaleMm,t.maxPhysicalFret,t.fretKind,t.courses.map(c=>[c.nutPhysicalFret,...c.openMidi]),r,id,b])
export const seedRows=(t,r,id,b)=>seeds[[t.id,id,pc(r-(t.capo||0)),pc(b-(t.capo||0))].join('|')]||[]
export function allowed(q,b,a){
  return a.bassPc===b&&!(a.mask&~q.full)&&!(q.required&~a.mask)&&count(a.mask)>=(q.typeId==='power'?2:3)
}
const missing=(q,m)=>q.degrees.filter(d=>!(m&d.bit)).map(d=>d.token)
function build(t,q,b,fs,p,bonus=0,origin='search',known=null){
  const a=project(t,fs)
  if(!allowed(q,b,a))return null
  const w=known||solve(fs,p)
  if(!w)return null
  const f=fs.slice(),sounded=f.filter(n=>n!==null),stops=sounded.filter(n=>n>0)
  const lo=stops.length?Math.min(...stops):0,hi=stops.length?Math.max(...stops):0
  const omit=missing(q,a.mask)
  let gaps=0,prev=false,gap=0
  for(const n of f){
    if(n===null){if(prev)gap++}
    else{gaps+=gap;gap=0;prev=true}
  }
  let score=bonus+Math.min(sounded.length,6)*2.6+Math.min(sounded.length-stops.length,3)*1.2
  score-=w.contacts*1.55+w.reach*.047+gaps*(q.degrees.length>=4?3.6:5)+lo*.68+Math.max(0,lo-7)*.25
  score-=w.bars.reduce((n,[x,y])=>n+1+(y-x)*(t.instrument==='guitar12'?.85:.45),0)
  score-=omit.reduce((n,d)=>n+(d==='5'?3:d==='11'&&q.type.quality==='Maj'?0:1.4),0)
  if(hi>7&&sounded.length!==stops.length&&t.id==='g6_standard')score-=3
  const mid=a.sorted
  for(let i=1;i<mid.length;i++){
    const gap=mid[i]-mid[i-1]
    if(gap===0&&t.courses.every(c=>c.openMidi.length===1))score-=3
    if(gap>0&&gap<3)score-=mid[i-1]<48?6:gap===1?1.8:0
    if(gap>0&&gap<5&&mid[i-1]<36)score-=4
  }
  if(q.type.quality==='Maj'&&q.type.extension.includes('13')&&!omit.includes('11')&&q.degrees.some(d=>d.token==='11'))score-=5
  const stretch=!!w.wide
  if(movedG(f))score-=2
  else if(stretch)score-=6
  return {f,lo,hi,omit,score,w,origin,stretch,bass:a.bassMidi}
}
const movable=[]
for(const [k,rows] of Object.entries(seeds)){
  if(!k.startsWith('g6_standard|'))continue
  for(const [fs,,,label] of rows)if(label?.startsWith('canon_seed_'))movable.push({fs,id:k.split('|')[1],root:+k.split('|')[2]})
}
function start(t,r,id,b){
  const p=profile(t),q=chord(r,id),bag=new Map()
  function offer(fs,bonus,origin,w,omits){
    if(fs.some((f,i)=>f!==null&&(f<0||f>t.maxPhysicalFret||f&&f<=t.courses[i].nutPhysicalFret)))return
    const k=fs.join(',')
    if(bag.has(k))return
    const item=build(t,q,b,fs,p,bonus,origin,w)
    if(item&&(!omits||item.omit.join()===omits.join()))bag.set(k,item)
  }
  // Look up the uncapoed seed, validate its source witness, then locate
  // its stops on this physical neck. offer() rechecks pitch, bass and reach.
  const capo=t.capo||0
  const locate=fs=>capo?fs.map(f=>f>0?f+capo:f):fs
  for(const [f,i,o,label] of seedRows(t,r,id,b)){
    if(sourceWitness(f,i))offer(locate(f),label?.startsWith('canon_seed_')?80:label?30:14,label||'GDB',null,o)
  }
  if(t.courses.length===6&&t.instrument.startsWith('guitar')){
    for(const shape of movable){
      if(shape.id!==id)continue
      for(let shift=pc(r-capo-shape.root)-12;shift<=t.maxPhysicalFret-capo;shift+=12){
        const relative=shape.fs.map(n=>n===null?null:n+shift)
        const simple=locate(relative)
        const corrected=locate(relative.map((n,i)=>n===null?null:n+pc(presets.g6_standard.courses[i].openMidi[0]-t.courses[i].openMidi[0]+capo+6)-6))
        offer(simple,14,'movable')
        if(shape.root===7&&shape.id==='major'){
          offer(simple.map((x,i)=>i<3?x:null),12,'G lower')
          offer(simple.map((x,i)=>i>=2?x:null),12,'G upper')
        }
        offer(corrected,8,'adapted')
      }
    }
  }
  return {q,p,bag,offer}
}
const rank=(a,b)=>b.score-a.score||a.lo-b.lo||a.hi-b.hi
function select(bag){
  const pool=[...bag.values()].sort(rank)
  const picks=[],counts=new Map()
  for(let round=0;round<2;round++)for(const v of pool){
    if(picks.includes(v))continue
    const used=counts.get(v.lo)||0
    if(used>(round?1:0))continue
    if(round&&picks.some(u=>u.lo===v.lo&&v.f.reduce((n,f,i)=>n+(f!==u.f[i]),0)<2))continue
    picks.push(v);counts.set(v.lo,used+1)
    if(picks.length>=32)break
  }
  for(const g of pool.filter(v=>movedG(v.f)||v.origin==='G lower'||v.origin==='G upper')){
    if(!picks.includes(g)){
      if(picks.length>=32){const i=picks.findLastIndex(u=>!movedG(u.f)&&!u.origin.startsWith("G ")&&u!==picks[0]);if(i>=0)picks.splice(i,1)}
      picks.push(g)
    }
  }
  const best=picks[0]
  picks.sort((a,b)=>a.lo-b.lo||rank(a,b))
  return {items:picks,initial:Math.max(0,picks.indexOf(best))}
}
export const instant=(t,r,id,b)=>select(start(t,r,id,b).bag)
// Windows have a unique leftmost stopped fret. All-open shapes are considered
// once. Split the budget by window so complex searches still visit high frets.
export function search(t,r,id,b,{budget=145000,maxMs=Infinity}={}){
  const begin=performance.now(),{q,p,bag,offer}=start(t,r,id,b)
  let nodes=0,truncated=false,timeout=false
  const N=t.courses.length,F=t.maxPhysicalFret,required=q.required|bit(b)
  const opts=t.courses.map((c,i)=>{
    const lane=[]
    for(let f=0;f<=F;f++){
      if(f&&f<=c.nutPhysicalFret)continue
      const ns=course(t,i,f),m=mask(ns)
      if(!(m&~q.full))lane.push({f,m,low:Math.min(...ns)})
    }
    return lane
  })
  const stopAt=begin+maxMs,quota=Math.ceil(budget/F)
  const fs=Array(N).fill(null),maxActive=N>7?Math.max(6,count(required)+1):N
  const windows=Array.from({length:F},(_,i)=>i+1).sort((a,b)=>(a-1)%6-(b-1)%6||a-b)
  const multi=t.courses.some(c=>count(mask(c.openMidi))>1)
  for(const lo of windows){
    let hi=Math.min(lo+p.width-1,F)
    while(p.wire[hi]-p.wire[lo]>p.limit)hi--
    const lanes=opts.map(arr=>arr.filter(o=>!o.f||o.f>=lo&&o.f<=hi))
    const union=Array(N+1).fill(0),bassMin=Array(N+1).fill(Infinity),anchor=Array(N+1).fill(false)
    for(let i=N-1;i>=0;i--){
      union[i]=union[i+1];bassMin[i]=bassMin[i+1];anchor[i]=anchor[i+1]
      for(const o of lanes[i]){
        union[i]|=o.m
        if(pc(o.low)===b)bassMin[i]=Math.min(bassMin[i],o.low)
        if(o.f===lo)anchor[i]=true
      }
    }
    const end=Math.min(budget,nodes+quota)
    let cut=false
    function dfs(i,seen,low,anchored,stopped,active){
      if(nodes>=end){truncated=cut=true;return}
      if((++nodes&1023)===0&&performance.now()>stopAt){timeout=truncated=cut=true;return}
      if((required&~(union[i]|seen))||!anchored&&!anchor[i]&&(stopped||lo!==1))return
      if(!multi&&count(required&~seen)>N-i)return
      if(pc(low)!==b&&bassMin[i]>=low)return
      if(i===N){
        if(count(seen)<(id==='power'?2:3))return
        const w=solve(fs,p)
        if(w)offer(fs,0,'search',w)
        return
      }
      const options=lanes[i]
      // On wide tunings choose new defining tones before redundant doublings.
      const passes=N>7?2:1
      for(let pass=0;pass<passes;pass++){
        if(active<maxActive)for(const o of options){
          if(passes>1&&Number(!(o.m&required&~seen))!==pass)continue
          fs[i]=o.f
          dfs(i+1,seen|o.m,Math.min(low,o.low),anchored||o.f===lo,stopped||o.f>0,active+1)
          if(cut)return
        }
        if(!pass){
          fs[i]=null;dfs(i+1,seen,low,anchored,stopped,active)
          if(cut)return
        }
      }
    }
    dfs(0,0,Infinity,false,false,0)
    if(timeout||nodes>=budget){truncated=true;break}
  }
  return {...select(bag),nodes,truncated,timeout,ms:performance.now()-begin}
}
