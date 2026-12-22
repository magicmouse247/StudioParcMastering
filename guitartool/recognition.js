import {analyze,templates,bit,count,rootName,names,symbol,pretty,named,pc} from './music.js'

export const tiers=['exact','omission','pedal','rootless','partial']
const partialDyad=new Set(['major','minor','dim','aug','sus2','sus4','six','min6','dom7','maj7','min7','minmaj7','dim7','half_dim','add9','minadd9','add11','maj11','maj7#11','7sus4'])
const partialLarger=new Set([...partialDyad,'dom9','maj9','min9','dom11','min11','dom13','min13','maj13','9sus4','7sus2'])
const common=new Set(['major','minor','sus2','sus4','six','min6','dom7','maj7','min7','half_dim','dim','dim7','power'])
const intervals=['unison','minor second','major second','minor third','major third','perfect fourth','tritone','perfect fifth','minor sixth','major sixth','minor seventh','major seventh']
const compound=['octave','minor ninth','major ninth','minor tenth','major tenth','perfect eleventh','augmented eleventh','perfect twelfth','minor thirteenth','major thirteenth','minor fourteenth','major fourteenth']
function category(t,s,b,size){
  if(t.full===s)return 'exact'
  const extra=s&~t.full, absent=t.full&~s
  if(extra)return extra===bit(b)&&!absent&&size>=4?'pedal':null
  const needed=t.required&absent
  if(size>=3&&(!needed||(t.typeId==='dom11'&&needed===bit(t.rootPc+4))))return 'omission'
  if(needed&bit(t.rootPc)){
    if(needed===bit(t.rootPc)&&t.degrees.some(d=>d.degree===3)&&t.degrees.some(d=>d.degree===7)&&t.typeId!=='dim7')return 'rootless'
    return null
  }
  if(size===2){
    if(!partialDyad.has(t.typeId))return null
    if(t.degrees.length>4&&!(s&bit(t.rootPc+4)))return null
    return 'partial'
  }
  if(count(needed)===1&&count(absent)<=3&&partialLarger.has(t.typeId))return 'partial'
  return null
}
function grade(t,tier,s,b,k){
  const d=t.byPc[b],r=t.rootPc,missing=t.full&~s
  let n=b===r?16:d?.degree===3||[2,4].includes(d?.degree)?5:d?.degree===5?3:0
  n+=common.has(t.typeId)?8:4
  n-=count(missing)*2+count(t.required&missing)*3
  if(tier==='partial')n-=t.degrees.length
  if(k){
    n+=(r===k.base?5:0)+(k.byPc[r]?2:0)
    n+=!(t.full&~k.mask)?6:0
    n+=!(s&~k.mask)?2:0
    n-=Math.min(8,2*count(missing&~k.mask))
  }
  return n
}
export function recognize(midi,k=null){
  const a=analyze(midi),s=a.mask,b=a.bassPc,size=count(s)
  const res={...a,kind:size===0?'empty':size===1?'note':size===2?'interval':'unclassified',candidates:[]}
  if(size<2)return res
  if(size===2){
    const distance=a.sorted.find(n=>pc(n)!==b)-a.bassMidi
    res.distance=distance
    res.interval=distance<12?intervals[distance]:distance<24?compound[distance-12]:distance+' semitones'
  }
  let order=0
  for(const t of templates){
    order++
    const tier=category(t,s,b,size)
    if(!tier)continue
    const missing=t.degrees.filter(d=>!(s&d.bit)).map(d=>d.token)
    const spelling=names(t,k)
    if(tier==='pedal')spelling[b]=rootName(k,b)
    res.candidates.push({t,tier,rootPc:t.rootPc,typeId:t.typeId,bassPc:b,spelling,missingDegrees:missing,
      doubledPedal:tier==='pedal'&&midi.filter(n=>pc(n)===b).length>1,
      name:symbol(t,tier==='rootless'?null:b,k),score:grade(t,tier,s,b,k),order,
      identity:t.rootPc+'|'+t.typeId+'|'+tier})
  }
  res.candidates.sort((x,y)=>tiers.indexOf(x.tier)-tiers.indexOf(y.tier)||y.score-x.score||x.order-y.order)
  if(size>2&&res.candidates.length)res.kind='chords'
  return res
}
export function qualification(c){
  if(!c)return ''
  const m=c.missingDegrees.filter(x=>x!=='1')
  const prefix=({exact:'',omission:'',pedal:c.doubledPedal?'Pedal doubled':'Pedal bass',rootless:'Root absent',partial:'Possible'})[c.tier]
  return [prefix,m.length?'no '+pretty(m.join(', ')):''].filter(Boolean).join(' · ')
}
export function noteList(res,c,k){
  return [...new Set(res.sorted)].map(n=>pretty(named(n,c?.spelling[pc(n)]??rootName(k,pc(n))))).join('  ')
}
