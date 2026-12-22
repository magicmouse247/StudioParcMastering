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
  start(p){
    this.set(p);this.phase=0;this.part=0;this.beat=-1;this.div=p.div;this.active.length=0;this.fade=0;this.running=true
  }
  stop(){this.running=false;this.fade=Math.ceil(.004*this.rate)}
  render(out,frame){
    out.fill(0)
    if(!this.running&&!this.fade)return
    let offset=0
    while(offset<out.length){
      if(this.running&&this.phase*this.div>=this.unit*this.part){
        if(this.part===this.div){this.phase-=this.unit;this.part=0}
        const p=this.p,main=this.part===0
        if(main){this.beat=(this.beat+1)%p.beats;this.div=p.div}
        const accent=main&&p.accents[this.beat]
        this.active.push({buf:this.bank[p.voice][accent?1:0],idx:0,level:accent?.43:main?.29:.135})
        this.event(frame+offset,this.beat,this.part,accent,p.voice)
        this.part++
      }
      const len=this.running?Math.min(out.length-offset,Math.ceil((this.unit*this.part-this.phase*this.div)/(this.div*this.step))):out.length-offset
      for(let v=this.active.length-1;v>=0;v--){
        const a=this.active[v],n=Math.min(len,a.buf.length-a.idx)
        for(let j=0;j<n;j++)out[offset+j]+=a.buf[a.idx++]*a.level
        if(a.idx===a.buf.length)this.active.splice(v,1)
      }
      if(this.running)this.phase+=len*this.step
      else{
        for(let j=0;j<len;j++)out[offset+j]*=Math.max(0,this.fade--)/Math.ceil(.004*this.rate)
        if(this.fade<=0){this.fade=0;this.active.length=0}
      }
      offset+=len
    }
  }
}
if(typeof AudioWorkletProcessor!=='undefined'){
  class GuitarPulse extends AudioWorkletProcessor {
    constructor(){
      super()
      this.engine=new Pulse(sampleRate,(frame,beat,part)=>{
        if(!part)this.port.postMessage({time:frame/sampleRate,beat,run:this.run})
      })
      this.port.onmessage=({data:m})=>{
        if(m.op==='start'){this.run=m.run;this.engine.start(m.p)}
        if(m.op==='set')this.engine.set(m.p)
        if(m.op==='stop')this.engine.stop()
      }
    }
    process(_,outputs){this.engine.render(outputs[0][0],currentFrame);return true}
  }
  registerProcessor('guitar-pulse',GuitarPulse)
}
