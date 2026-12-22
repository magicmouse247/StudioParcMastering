// The base tuning always belongs to the machine heads. Only Chords receives
// this projection. A zero in a grip denotes the effective open string.
import {named,clamp} from './music.js'
export const maxCapo=t=>t.fretKind==='fretted'&&t.courses.every(c=>!c.nutPhysicalFret)
  ?Math.min(t.maxPhysicalFret-1,12):0
export function effective(t,capo=0){
  if(!capo)return t
  if(!Number.isInteger(capo)||capo<0||capo>maxCapo(t))throw RangeError('Unsupported capo')
  return {...t,capo,courses:t.courses.map(c=>{
    const openMidi=c.openMidi.map(n=>n+capo)
    return {...c,nutPhysicalFret:capo,openMidi,openNotes:openMidi.map(n=>named(n))}
  })}
}
export function compatible(a,b){
  // Physical order is defined by the numbered lanes, never pitch order.
  const family=t=>t.instrument.replace(/\d+$/,'')
  return (family(a)===family(b)||[a,b].some(t=>t.instrument==='custom'))&&
    a.fretKind===b.fretKind&&a.courses.length===b.courses.length&&a.courses.every((c,i)=>{
      const d=b.courses[i]
      return c.number===d.number&&c.nutPhysicalFret===d.nutPhysicalFret&&c.openMidi.length===d.openMidi.length
    })
}
export function retune(a,b,fs,requested){
  const capo=clamp(requested,0,maxCapo(b)),messages=[]
  if(capo!==requested)messages.push(capo?'Capo moved to fret '+capo+'.':'Capo removed.')
  const keep=compatible(a,b)
  let mute=0,opened=0
  const grip=b.courses.map((c,i)=>{
    if(!keep)return null
    const f=fs[i]
    if(f==null||f===0)return f??null
    if(f===capo){opened++;return 0}
    if(f>Math.max(capo,c.nutPhysicalFret)&&f<=b.maxPhysicalFret)return f
    mute++;return null
  })
  if(!keep&&fs.some(f=>f!==null))messages.push('Different string layout. Find cleared.')
  if(opened)messages.push('Notes at the capo are now open.')
  if(mute)messages.push(mute+' unreachable '+(mute===1?'note':'notes')+' muted.')
  return {grip,capo,keep,message:messages.join(' ')}
}
