// This module is also the worklet. No imports or network in the rendering thread.
export const voices=['Wood','Click','Rim','Bell','Hat']
const tau=2*Math.PI
export function clickBank(rate){
  let seed=7103
  return voices.map((name,j)=>[false,true].map(accent=>{
    const duration=[.064,.034,.058,.19,.06][j]
    const out=new Float32Array(Math.round(rate*duration))
    let prev=0,peak=0
    for(let i=0;i<out.length;i++){
      const t=(i+.25)/rate,u=t*tau*(accent?1.32:1)
      seed=(Math.imul(1664525,seed)+1013904223)>>>0
      const noise=seed/2147483648-1,air=noise-prev;prev=noise
      const sin=f=>Math.sin(f*u)
      const y=[
        (.72*sin(790)+.35*sin(1350)+.12*air*Math.exp(-t*560))*Math.exp(-t*87),
        (sin(1670)+.38*sin(3340))*Math.exp(-t*176),
        (.7*sin(515)+.28*sin(2080)+.43*air)*Math.exp(-t*112),
        (sin(1060)+.37*sin(2678)+.22*sin(3980))*Math.exp(-t*32),
        (.82*air+.18*sin(6910)+.12*sin(8170))*Math.exp(-t*100)
      ][j]
      out[i]=y*Math.min(1,t*5000,(duration-t)*400)
      peak=Math.max(peak,Math.abs(out[i]))
    }
    for(let i=0;i<out.length;i++)out[i]/=peak
    return out
  }))
}
// One beat = 600 * sample rate integer units. Each sample contributes BPM * 10.
// Keep the remainder even on an edit. A denominator beat always lasts 60/BPM.
export class Pulse {
  constructor(rate,onEvent,bank=clickBank(rate)){
    this.rate=rate;this.unit=600*rate;this.bank=bank;this.event=onEvent
    this.active=[];this.running=false;this.fade=0
  }
  set(p){this.p=p;this.step=Math.round(p.bpm*10)}
  // An odd split in an even grid may move later. 100 is an exact
  // triplet ratio. Every even split and the end of the beat stay put.
  target(){
    return this.part*this.unit+((this.part&1)&&!(this.div&1)?this.delay:0)
  }
  follow(clock){
    // Join on the next beat, so the first thumb or downstroke never
    // lands on a swung offbeat. Two starts in one quantum share frame 0.
    if(!clock?.running)return
    this.phase=clock.phase
    this.part=this.phase?this.div:0
    this.delay=clock.delay
  }
  start(p){
    this.set(p);this.delay=Math.round(this.unit*(p.swing||0)/300);this.phase=0;this.part=0;this.beat=-1;this.div=p.div;this.active.length=0;this.fade=0;this.running=true
  }
  stop(){this.running=false;this.fade=Math.ceil(.004*this.rate)}
  render(out,frame){
    out.fill(0)
    if(!this.running&&!this.fade&&!this.mix)return
    let offset=0
    while(offset<out.length){
      if(this.running&&this.phase*this.div>=this.target()){
        if(this.part===this.div){this.phase-=this.unit;this.part=0}
        const p=this.p,main=this.part===0
        if(main){this.beat=(this.beat+1)%p.beats;this.div=p.div;this.delay=Math.round(this.unit*(p.swing||0)/300)}
        const accent=main&&p.accents?.[this.beat]
        if(this.bank&&p.output!==1)this.active.push({buf:this.bank[p.voice][accent?1:0],idx:0,level:accent?.43:main?.29:.135})
        this.event(frame+offset,this.beat,this.part,accent,p.voice)
        this.part++
      }
      const len=this.running?Math.min(out.length-offset,Math.ceil((this.target()-this.phase*this.div)/(this.div*this.step))):out.length-offset
      for(let v=this.active.length-1;v>=0;v--){
        const a=this.active[v],n=Math.min(len,a.buf.length-a.idx)
        for(let j=0;j<n;j++)out[offset+j]+=a.buf[a.idx++]*a.level
        if(a.idx===a.buf.length)this.active.splice(v,1)
      }
      if(this.mix)this.mix(out,offset,len)
      if(this.running)this.phase+=len*this.step
      else if(this.bank){
        for(let j=0;j<len;j++)out[offset+j]*=Math.max(0,this.fade--)/Math.ceil(.004*this.rate)
        if(this.fade<=0){this.fade=0;this.active.length=0}
      }
      offset+=len
    }
  }
}
// This score uses course indices. A doubled course sounds as a pair.
// Picking follows sounding pitch (including re-entrant tunings). A brush
// follows the physical rake across the strings, in either direction.
export const picks=['Ascending','Alternating bass','Travis picking','Folk pinch']
export const brushes=['Downbeats','Down & up','Folk strum']
export const strokes=['D-D-D-D-','DUDUDUDU','D-DU-UDU']
export function score(p){
  const lanes=p.lanes
  const ids=lanes.map((_,i)=>i).filter(i=>lanes[i].length)
  if(p.strum)return [...strokes[p.brush]].map(d=>d==='-'?[]:d==='D'?ids:[...ids].reverse())
  const order=ids.sort((a,b)=>Math.min(...lanes[a])-Math.min(...lanes[b]))
  if(!order.length)return Array.from({length:8},()=>[])
  const n=order.length,at=i=>order[Math.max(0,Math.min(n-1,i))]
  const low=at(0),thumb=at(n>=5?2:1),high=at(n-1),middle=at(n-2),inside=at(n-3)
  if(!p.pick){
    // A seven/eight-course shape fits. On larger instruments sample
    // the complete register, on small ones start a new rise.
    return Array.from({length:8},(_,i)=>[at(n>8?Math.round(i*(n-1)/7):i%n)])
  }
  const pattern=[
    null,
    [[low],[middle],[thumb],[high],[low],[inside],[thumb],[middle]],
    [[low,high],[],[thumb],[middle],[low],[high],[thumb],[middle]],
    [[low,middle],[inside],[high],[middle],[thumb,high],[middle],[inside],[middle]]
  ][p.pick]
  return pattern.map(chord=>[...new Set(chord)])
}
export function pickup(electric){
  return electric?[0,1,.34,.16,.18,.085,.06,.025,.03]:[0,1,.57,.37,.11,.18,.092,.065,.04,.026,.035,.016,.01]
}
const size=2048
// Prepare progressively band-limited tables once. High partials decay
// faster than the fundamental. No trig functions in the sample loop.
function strings(){
  return [false,true].map(e=>{
    const a=pickup(e),tables=[null]
    for(let k=1;k<a.length;k++){
      const table=new Float32Array(size+1)
      for(let i=0;i<=size;i++)table[i]=(tables[k-1]?.[i]||0)+a[k]*Math.sin(tau*i*k/size)
      tables.push(table)
    }
    return tables
  })
}
class Hands {
  constructor(rate){
    this.rate=rate;this.tables=strings();this.release=Math.round(rate*.008)
    // At most 12 physical strings, with room for two release generations.
    this.pool=Array.from({length:36},()=>({active:false}))
    this.bright=Math.exp(-11/rate)
  }
  configure(p){
    this.rows=score(p)
    const bank=this.tables[+p.electric],rate=this.rate
    this.tones=p.lanes.map(ns=>ns.map(n=>{
      const f=p.a*2**((n-69)/12),peak=(p.electric?.13:.122)/Math.sqrt(ns.length)
      const k=Math.max(1,Math.min(bank.length-1,Math.floor(rate*.46/f)))
      const duration=Math.min(3.85,Math.max(1.8,(p.electric?3.22:2.85)*(220/f)**.16))
      return {n,peak,step:size*f/rate,table:bank[k],dark:bank[Math.min(2,k)],
        decay:Math.exp(-5.4/(rate*duration)),life:Math.round(duration*rate)}
    }))
    for(const v of this.pool)if(v.active&&v.wait&&!p.lanes[v.lane]?.includes(v.tone.n))v.active=false
  }
  releaseAll(){
    for(const v of this.pool)if(v.active){
      if(v.wait)v.active=false
      else if(!v.release)v.release=this.release
    }
  }
  trigger(p,cursor,step,div){
    const chord=this.rows[cursor],n=chord.length
    const spread=p.strum?Math.min(.032*this.rate,600*this.rate/(step*div)*.28):0
    for(let j=0;j<n;j++){
      const lane=chord[j],wait=n>1?Math.round(spread*j/(n-1)):0
      for(const v of this.pool)if(v.active&&v.lane===lane&&!v.release){
        if(v.wait)v.active=false
        else v.release=this.release
      }
      for(const tone of this.tones[lane]){
        const v=this.pool.find(o=>!o.active)
        if(!v)continue
        v.lane=lane;v.tone=tone;v.x=0;v.wait=wait;v.age=0;v.release=0;v.light=1
        v.gain=tone.peak*(cursor%2?.81:1);v.active=true
      }
    }
    return chord
  }
  mix(out,offset,len){
    const attack=this.rate*.0026
    for(const v of this.pool)if(v.active){
      const skip=Math.min(len,v.wait);v.wait-=skip
      const t=v.tone,b=t.table,d=t.dark
      for(let i=skip;i<len;i++){
        const k=v.x|0,r=v.x-k
        const dark=d[k]+r*(d[k+1]-d[k]),full=b[k]+r*(b[k+1]-b[k])
        const edge=Math.min(1,v.age/attack,(t.life-v.age)/this.release)
        out[offset+i]+=(dark+(full-dark)*v.light)*v.gain*edge*(v.release?v.release/this.release:1)
        v.light*=this.bright;v.gain*=t.decay;v.age++
        v.x+=t.step;if(v.x>=size)v.x-=size
        if(v.age>=t.life||(v.release&&!--v.release)){v.active=false;break}
      }
    }
  }
}

// One render callback for both transports. Two independent cursors allow
// different grids. When linked, the same integer beat phase is integrated
// on both outputs, even through changes of tempo, meter and subdivision.
export class Ensemble {
  constructor(rate,send){
    this.rate=rate;this.send=send
    this.click=new Pulse(rate,(frame,beat,part)=>{
      if(!part)send({time:frame/rate,beat,run:this.run})
    })
    const hands=this.hands=new Hands(rate)
    this.music=new Pulse(rate,(frame,beat,part)=>{
      const m=this.music,p=this.p,time=frame/rate,token=this.token
      if(this.finish){
        m.stop();send({kind:'done',token,time});return
      }
      const index=this.cursor,lanes=hands.trigger(p,index,m.step,m.div)
      send({kind:'step',token,time,index,part,lanes})
      this.cursor=(index+1)%8
      if(!this.cursor&&!p.loop)this.finish=true
    },null)
    this.music.mix=(out,i,n)=>hands.mix(out,i,n)
  }
  get busy(){return this.click.running||this.music.running||this.hands.pool.some(v=>v.active)}
  grid(){
    const p=this.p
    return {bpm:p.link?this.meter.bpm:p.speed,div:p.split,beats:1,swing:p.link?this.meter.swing:0}
  }
  postMessage({op,p,run,token,meter}){
    const c=this.click,m=this.music
    if(op==='start'||op==='set'){
      this.meter=p
      if(op==='start'){
        this.run=run;c.start(p)
        if(this.p?.link)c.follow(m)
      }else c.set(p)
      if(m.running&&this.p.link)m.set(this.grid())
    }
    if(op==='stop')c.stop()
    if(op==='musicStop'){m.stop();this.hands.releaseAll()}
    if(op==='musicStart'||op==='musicSet'){
      const start=op==='musicStart',join=p.link&&(start||!this.p?.link)
      if(!start&&!m.running)return
      this.meter=meter;this.p=p;this.hands.configure(p)
      if(start){
        this.hands.releaseAll();this.cursor=0;this.token=token;this.finish=false
        m.start(this.grid())
      }else{
        m.set(this.grid())
        if(p.loop)this.finish=false
      }
      if(join&&c.running){m.div=p.split;m.follow(c)}
    }
  }
  render(click,music,frame){
    this.click.render(click,frame)
    if(music){
      if(this.music.running||this.hands.pool.some(v=>v.active))this.music.render(music,frame)
      else music.fill(0)
    }
  }
}
if(typeof AudioWorkletProcessor!=='undefined'){
  class GuitarPulse extends AudioWorkletProcessor {
    constructor(){
      super()
      this.engine=new Ensemble(sampleRate,x=>this.port.postMessage(x))
      this.port.onmessage=({data})=>this.engine.postMessage(data)
    }
    process(_,outputs){this.engine.render(outputs[0][0],outputs[1]?.[0],currentFrame);return true}
  }
  registerProcessor('guitar-pulse',GuitarPulse)
}
