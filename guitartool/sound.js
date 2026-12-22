import {Pulse} from './pulse.js'
import {hz,clamp} from './music.js'

export const protect=x=>.92*Math.tanh(x/.92)
export function pickup(electric){
  return electric?[0,1,.34,.16,.18,.085,.06,.025,.03]:[0,1,.57,.37,.11,.18,.092,.065,.04,.026,.035,.016,.01]
}
const snap=(param,t)=>{if(param.cancelAndHoldAtTime)param.cancelAndHoldAtTime(t);else{const v=param.value;param.cancelScheduledValues(t);param.setValueAtTime(v,t)}}
const fade=(v,t)=>{
  const p=v.env.gain
  snap(p,t);p.linearRampToValueAtTime(0,t+.009)
  for(const o of v.sources)o.stop(t+.011)
}
const copyMeter=p=>({bpm:p.bpm,div:p.div,beats:p.beats,voice:p.voice,accents:p.accents.slice()})
// Fallback renders small absolute-time chunks of exactly the same PCM clock.
class QueueClock{
  constructor(ctx,bus,onBeat,onLoss){
    this.ctx=ctx;this.bus=bus;this.onBeat=onBeat;this.onLoss=onLoss;this.sources=new Set()
    this.pulse=new Pulse(ctx.sampleRate,(frame,beat,part)=>{if(!part)this.onBeat({time:this.origin+frame/ctx.sampleRate,beat,run:this.run})})
  }
  postMessage({op,p,run}){
    const c=this.ctx
    if(op==='set')this.pulse.set(p)
    if(op==='start'){
      this.run=run;this.frame=0;this.pulse.start(p);this.origin=c.currentTime+.014
      const tick=()=>{
        const rate=c.sampleRate
        if(this.origin+this.frame/rate<c.currentTime){this.onLoss();return}
        while(this.origin+this.frame/rate<c.currentTime+.075){
          const len=Math.round(.02*rate),buf=c.createBuffer(1,len,rate)
          this.pulse.render(buf.getChannelData(0),this.frame)
          const src=c.createBufferSource()
          src.buffer=buf;src.connect(this.bus);this.sources.add(src);src.onended=()=>this.sources.delete(src)
          src.start(this.origin+this.frame/rate);this.frame+=len
        }
      }
      this.timer=setInterval(tick,20);tick()
    }
    if(op==='stop'){
      clearInterval(this.timer);this.pulse.stop()
      for(const s of this.sources)s.stop(c.currentTime+.006)
      this.sources.clear()
    }
  }
}
export class Sound {
  constructor(p,onChange,warn){
    this.p=p;this.onChange=onChange;this.warn=warn;this.voices=[];this.events=[];this.run=0
    this.running=false;this.starting=false;this.paused=false;this.reference=null
    this.wakeId=0;this.wakeStatus='';this.beat=-1
    document.addEventListener('visibilitychange',()=>{
      this.referenceOff()
      if(document.hidden)this.release()
      else if(this.running){
        if(this.ctx.state==='running')this.acquire()
        else this.stop(true)
      }
    })
    window.addEventListener('pagehide',()=>{this.referenceOff();if(this.running||this.starting)this.stop(true)})
  }
  init(c){
    this.ctx=c
    const bus=to=>{const g=c.createGain();g.connect(to);return g}
    const limiter=c.createWaveShaper()
    limiter.curve=Float32Array.from({length:8193},(_,i)=>protect((i/4096-1)*4))
    limiter.connect(c.destination)
    this.master=bus(limiter);this.click=bus(this.master);this.notes=bus(this.master);this.ref=bus(this.master)
    this.gate=bus(this.click);this.levels(true)
    this.waves=[false,true].map(e=>{
      const a=pickup(e)
      return c.createPeriodicWave(new Float32Array(a.length),new Float32Array(a))
    })
    c.onstatechange=()=>{
      if(c.state!=='running'){
        this.referenceOff()
        if(this.running)this.stop(true)
      }
    }
  }
  unlock(){
    try{
      if(!this.ctx||this.ctx.state==='closed'){this.loading=null;this.port=null;this.init(new AudioContext({latencyHint:'interactive'}))}
      if(this.ctx.state!=='running'){
        this.resume=this.ctx.resume().catch(()=>this.warn('Audio paused. Tap again to resume.'))
      }
      return this.ctx
    }catch{this.warn('Audio unavailable. Check your output and reopen.');return null}
  }
  levels(immediate=false){
    if(!this.ctx)return
    const p=this.p
    for(const [bus,gain] of [[this.master,p.volume/400],[this.click,p.click/100],[this.notes,p.strings/100],[this.ref,p.tone/100]]){
      if(immediate)bus.gain.value=gain
      else bus.gain.setTargetAtTime(gain,this.ctx.currentTime,.008)
    }
  }
  async setup(c){
    const onBeat=x=>{if(x.run===this.run)this.events.push(x)}
    try{
      await c.audioWorklet.addModule(new URL('./pulse.js',import.meta.url).href)
      const node=this.node=new AudioWorkletNode(c,'guitar-pulse',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[1]})
      node.connect(this.gate);node.port.onmessage=e=>onBeat(e.data)
      node.onprocessorerror=()=>{this.stop(true);this.port=new QueueClock(c,this.gate,onBeat,()=>this.stop(true));this.warn('Clock interrupted. Tap play to use the backup clock.')}
      this.port=node.port
    }catch{
      this.port=new QueueClock(c,this.gate,onBeat,()=>this.stop(true))
    }
  }
  async start(){
    if(this.running||this.starting)return
    const c=this.unlock();if(!c)return
    const run=++this.run
    this.starting=true;this.paused=false;this.onChange()
    this.acquire()
    try{
      this.loading??=this.setup(c)
      await Promise.race([Promise.all([this.resume,this.loading]),new Promise((_,reject)=>setTimeout(reject,3500))])
      if(run!==this.run)return
      if(c.state!=='running')throw Error()
      this.starting=false;this.running=true;this.events.length=0
      this.gate.gain.cancelScheduledValues(c.currentTime);this.gate.gain.setValueAtTime(1,c.currentTime)
      this.port.postMessage({op:'start',run,p:copyMeter(this.p)})
      const draw=()=>{
        if(this.run!==run)return
        let beat=this.beat
        const now=c.currentTime-(c.outputLatency||0)
        while(this.events.length&&this.events[0].time<=now+.006)beat=this.events.shift().beat
        if(beat!==this.beat){this.beat=beat;this.onChange()}
        requestAnimationFrame(draw)
      }
      this.onChange();draw()
    }catch{
      if(this.run===run){this.stop(true);this.warn('Audio paused. Check your output and tap play.')}
    }
  }
  edit(){if(this.running)this.port.postMessage({op:'set',p:copyMeter(this.p)})}
  stop(paused=false){
    this.run++;this.starting=this.running=false;this.paused=paused;this.beat=-1;this.events.length=0
    if(this.port){
      this.port.postMessage({op:'stop'})
      const t=this.ctx.currentTime
      snap(this.gate.gain,t);this.gate.gain.linearRampToValueAtTime(0,t+.005)
    }
    this.release();this.onChange()
  }
  release(){
    this.wakeId++
    const s=this.sentinel
    this.sentinel=null;this.wakeStatus=''
    if(s&&!s.released)s.release().catch(()=>{})
  }
  async acquire(retry=true){
    if(document.hidden||this.sentinel||!(this.running||this.starting))return
    const id=++this.wakeId
    try{
      const s=await navigator.wakeLock.request('screen')
      if(id!==this.wakeId||document.hidden){await s.release();return}
      if(s.released)throw Error()
      this.sentinel=s;this.wakeStatus='held'
      s.addEventListener('release',()=>{
        if(s!==this.sentinel)return
        this.sentinel=null;this.wakeStatus='released';this.onChange()
        if(retry)setTimeout(()=>{if(this.wakeId===id)this.acquire(false)},600)
      },{once:true})
    }catch{if(id===this.wakeId)this.wakeStatus='unavailable'}
    this.onChange()
  }
  pluck(ns,lane,delay=0){
    if(!ns?.length)return
    const c=this.unlock();if(!c)return
    const at=c.currentTime+Math.max(delay,0),e=this.p.electric
    const outstanding=this.voices.filter(v=>v.lane===lane)
    for(const v of outstanding){if(v.at<=at){fade(v,at);this.voices.splice(this.voices.indexOf(v),1)}}
    for(const n of ns){
      if(this.voices.length>=40)fade(this.voices.shift(),at)
      const freq=hz(n,this.p.a),duration=clamp((e?1.92:1.47)*(220/freq)**.2,.55,2.1)
      const osc=c.createOscillator(),lp=c.createBiquadFilter(),env=c.createGain()
      osc.setPeriodicWave(this.waves[+e]);osc.frequency.value=freq
      lp.type='lowpass';lp.Q.value=-3
      lp.frequency.setValueAtTime(Math.min(c.sampleRate*.47,Math.max(2*freq,e?3700:8200)),at)
      lp.frequency.exponentialRampToValueAtTime(Math.min(c.sampleRate*.45,Math.max(1.6*freq,e?1000:1400)),at+.23)
      const peak=(e?.182:.21)/Math.sqrt(ns.length)
      env.gain.setValueAtTime(0,at);env.gain.linearRampToValueAtTime(peak,at+.0018)
      env.gain.exponentialRampToValueAtTime(peak*.54,at+.077)
      env.gain.exponentialRampToValueAtTime(.00004,at+duration)
      osc.connect(lp);lp.connect(env);env.connect(this.notes)
      const v={sources:[osc],env,lane,at}
      this.voices.push(v)
      osc.onended=()=>{const i=this.voices.indexOf(v);if(i>=0)this.voices.splice(i,1);env.disconnect()}
      osc.start(at);osc.stop(at+duration+.01)
    }
  }
  referenceOff(){
    if(this.reference){fade(this.reference,this.ctx.currentTime);this.reference=null;this.onChange()}
  }
  peg(ns,i){
    const repeat=this.reference?.lane===i
    this.referenceOff()
    if(repeat)return
    if(this.p.pluck){this.pluck(ns,i);return}
    const c=this.unlock();if(!c)return
    const t=c.currentTime,env=c.createGain()
    env.gain.setValueAtTime(0,t);env.gain.linearRampToValueAtTime(.18/ns.length,t+.014);env.connect(this.ref)
    const sources=ns.map(n=>{
      const o=c.createOscillator();o.type=this.p.triangle?'triangle':'sine';o.frequency.value=hz(n,this.p.a)
      o.connect(env);o.start(t);return o
    })
    this.reference={env,sources,lane:i};this.onChange()
  }
}
