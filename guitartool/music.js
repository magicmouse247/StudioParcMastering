// Pitch truth is always in physical course order. Sorting is analytical only.
import {types,tunings} from './catalog.js'
export {types,tunings}
export const registry = Object.fromEntries(types.map(t=>[t.id,t]))
export const presets = Object.fromEntries(tunings.map(t=>[t.id,t]))
export const qualities = [...new Set(types.map(t=>t.quality))]
export const extensions = q => types.filter(t=>t.quality===q)
export const fromSuffix = s => types.find(t=>t.suffix===s || t.aliases.includes(s))
export const pc = n => (n%12+12)%12
export const bit = n => 1<<pc(n)
export const mask = ns => ns.reduce((m,n)=>m|bit(n),0)
export const count = n => {let i=0; while(n){n&=n-1;i++} return i}
export const clamp = (n,l,h)=>Math.min(h,Math.max(l,n))
export const pretty = s => String(s).replaceAll('#','♯').replaceAll('b','♭')
export const toneLabel = d => d==='1'?'R':pretty(d)
export const hz = (n,a=440)=>a*2**((checkMidi(n)-69)/12)
function checkMidi(n){
  if(!Number.isInteger(n)||n<0||n>127)throw RangeError('MIDI out of range')
  return n
}
const letters='CDEFGAB', major=[0,2,4,5,7,9,11]
export const canonical='C Db D Eb E F F# G Ab A Bb B'.split(' ')
export const tonics='C C# Db D D# Eb E F F# Gb G G# Ab A A# Bb B Cb'.split(' ')
const chromatic='1 b2 2 b3 3 4 #4 5 b6 6 b7 7'.split(' ')
const accidental = n => (n<0?'b':'#').repeat(Math.abs(n))
const signed = n=>pc(n+6)-6
export function midi(note) {
  const m=/^([A-G])(b*|#*)(-?\d+)$/.exec(note.replaceAll('♯','#').replaceAll('♭','b'))
  if(!m)throw RangeError('Invalid note')
  const [,l,a,o]=m
  return checkMidi(12*(Number(o)+1)+major[letters.indexOf(l)]+(a.startsWith('b')?-a.length:a.length))
}
export function named(n,name=canonical[pc(n)]){
  checkMidi(n)
  const o=(n-midi(name+'4'))/12+4
  if(!Number.isInteger(o))throw RangeError('Spelling mismatch')
  return name+o
}
export function course(t,i,f) {
  const c=t.courses[i]
  if(!c)throw RangeError('No course')
  if(f===null)return []
  if(!Number.isInteger(f)||f>t.maxPhysicalFret||(f!==0&&f<=c.nutPhysicalFret))throw RangeError('Invalid physical fret')
  return c.openMidi.map(n=>checkMidi(n+(f===0?0:f-c.nutPhysicalFret)))
}
export function analyze(orderedMidi) {
  orderedMidi.forEach(checkMidi)
  const sorted=[...orderedMidi].sort((a,b)=>a-b)
  const bassMidi=sorted[0]??null
  return {orderedMidi,sorted,mask:mask(orderedMidi),bassMidi,bassPc:bassMidi===null?null:pc(bassMidi)}
}
export function project(t,fs) {
  if(fs.length!==t.courses.length)throw RangeError('Wrong course count')
  const lanes=Array.from(fs,(f,i)=>course(t,i,f))
  return {...analyze(lanes.flat()),lanes}
}
export function custom({id,name,note='',pitches,span}) {
  if(typeof name!=='string'||!name.trim()||name.length>36||typeof note!=='string'||note.length>120)throw RangeError('Enter a name of 1–36 characters.')
  if(!Array.isArray(pitches)||!pitches.length||pitches.length>12||!Number.isInteger(span)||span<1||span>30)throw RangeError('Use 1–12 strings and 1–30 frets.')
  const courses=Array.from(pitches,(n,i)=>{
    if(!Number.isInteger(n)||n<11||n>96)throw RangeError('Choose pitches from B0 to C7.')
    return {openMidi:[n],openNotes:[named(n)],nutPhysicalFret:0,number:pitches.length-i}
  })
  return {id,instrument:'custom',name:name.trim(),note:note.trim(),courses,nominalScaleMm:648,maxPhysicalFret:span,fretKind:'fretted'}
}
export const modes=['ionian','dorian','phrygian','lydian','mixolydian','aeolian','locrian']
export function spell(root,degree,p) {
  const idx=(letters.indexOf(root[0])+degree-1)%7
  return letters[idx]+accidental(signed(p-major[idx]))
}
export function keyOf(tonic,mode='ionian') {
  if(!tonic)return null
  const start=modes.indexOf(mode), base=pc(midi(tonic+'4'))
  if(start<0)throw RangeError('Unknown mode')
  const offsets=major.map((_,i)=>pc(major[(start+i)%7]-major[start]))
  const pcs=offsets.map(x=>pc(x+base)), notes=pcs.map((p,i)=>spell(tonic,i+1,p))
  const stack=(i,n)=>Array.from({length:n},(_,j)=>pcs[(i+2*j)%7])
  const choices=pcs.map((p,i)=>{
    const triad=stack(i,3)
    const interval=mask(triad.map(n=>pc(n-p)))
    const type=types.find(t=>t.pitchClassMask===interval&&t.extension==='none')
    const degreeToken=accidental(offsets[i]-major[i])+(i+1)
    return {pc:p,name:notes[i],triad,seventh:stack(i,4),type,degreeToken,label:degreeToken+type.suffix}
  })
  const byPc=Object.fromEntries(choices.map(c=>[c.pc,c]))
  return {tonic,mode,base,pcs,notes,mask:mask(pcs),byPc,choices}
}
export const degreeFor = (k,p)=>k?.byPc[p]?.degreeToken??(k?chromatic[pc(p-k.base)]:'')
export const rootName = (k,p)=>k?.byPc[p]?.name??(k?spell(k.tonic,+degreeFor(k,p).slice(-1),p):canonical[p])
export const roots = k=>Array.from({length:12},(_,i)=>pc(i+(k?.base??0)))
export function numberName(k,r,type){
  if(!k)return ''
  return pretty(degreeFor(k,r)+(/^\d/.test(type.suffix)?'\u2009':'')+type.suffix)
}
export function template(rootPc,typeId,type=registry[typeId]){
  const degrees=type.degrees.map(d=>({...d,p:pc(d.pc+rootPc),bit:bit(d.pc+rootPc)}))
  const full=mask(degrees.map(d=>d.p)), required=mask(degrees.filter(d=>d.required).map(d=>d.p))
  return {type,rootPc,typeId,degrees,full,required,byPc:Object.fromEntries(degrees.map(d=>[d.p,d]))}
}
export const templates = roots().flatMap(r=>types.map(t=>template(r,t.id)))
const table=Object.fromEntries(templates.map(t=>[t.rootPc+'|'+t.typeId,t]))
export const chord = (r,id)=>table[r+'|'+id]
export function names(t,k,root=rootName(k,t.rootPc)){
  return Object.fromEntries(t.degrees.map(d=>[d.p,spell(root,d.degree,d.p)]))
}
export function symbol(t,bass,k,root=rootName(k,t.rootPc)){
  const d=t.byPc[bass]
  return pretty(root+t.type.suffix+(bass==null||bass===t.rootPc?'':'/'+(d?spell(root,d.degree,bass):rootName(k,bass))))
}
// Only deliberate wheel edits enter here. Notation changes cannot affect a shape.
export function revise(s,field,value,k,number){
  let {r,id,b}=s
  if(field==='root'&&r!==value){
    r=value
    const preset=number&&k?.byPc[r]
    if(preset)id=preset.type.id
    b=r
  }
  if(field==='quality'){
    const list=extensions(value)
    id=(list.find(t=>t.extension===registry[id].extension)||list[0]).id
  }
  if(field==='extension')id=value
  if(field==='bass')b=value
  if(!chord(r,id)?.byPc[b])b=r
  return {r,id,b}
}

// The forward dictionary can request tertian stacks beyond the recognition
// vocabulary. Index exact interval sequences, including register and spelling.
// Both the worker and main thread build the same small, deterministic index.
const stackIds=new Map(),natural=[0,4,7,11,14,17,21]
function stack(k,degree,level){
  return natural.slice(0,3+level).map((base,i)=>{
    const semitones=pc(k.pcs[(degree+2*i)%7]-k.pcs[degree])+(i>=4?12:0)
    const token=accidental(semitones-base)+(2*i+1)
    return {token,degree:2*i+1,semitones,pc:pc(semitones),
      required:token!=='5'&&(i<=3||i===2+level)}
  })
}
const signature=ds=>ds.map(d=>d.token).join('_')
function indexStack(degrees){
  const sig=signature(degrees)
  const match=types.find(t=>signature(t.degrees)===sig)
  if(match){stackIds.set(sig,match.id);return}
  // A flat fifth defines the diminished triad. Inner colours above the
  // seventh can be omitted, but the UI must name any absent interval.
  const dim=degrees[2].token==='b5',minor=degrees[1].token==='b3'
  const quality=dim?'Dim':minor?'Min':'Maj'
  const altered=degrees.slice(4).map(d=>d.token).filter(s=>/^[b#]/.test(s))
  const top=degrees.at(-1).token
  const base=minor?(degrees.length>=6?'m11':'m7'):(top==='13'?'maj13':'maj9')
  if(dim)altered.unshift('b5')
  const suffix=base+'('+altered.join(',')+')'
  const id='stack-'+sig
  const type={id,suffix,quality,extension:top,degrees,pitchClassMask:mask(degrees.map(d=>d.pc))}
  stackIds.set(sig,id)
  for(const r of roots())table[r+'|'+id]=template(r,id,type)
}
// All supported modes are rotations of this interval family. Their actual
// notes and the pitch used for lookup always come from the player's key.
const reference=keyOf('C')
for(let i=0;i<7;i++)for(let l=0;l<5;l++)indexStack(stack(reference,i,l))
export function harmonize(k,degree,level){
  if(!k||!Number.isInteger(degree)||degree<0||degree>6||!Number.isInteger(level)||level<0||level>4)
    throw RangeError('Select a key, degree and extension level')
  const id=stackIds.get(signature(stack(k,degree,level)))
  return chord(k.pcs[degree],id)
}
