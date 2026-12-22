import {Ensemble,pickup} from './pulse.js'
export {pickup}
import {hz,clamp} from './music.js'

export const protect=x=>.92*Math.tanh(x/.92)
const safetyCurve=Float32Array.from({length:8193},(_,i)=>protect((i/4096-1)*4))
const snap=(param,t)=>{
  const v=param.value;param.cancelScheduledValues(t);param.setValueAtTime(v,t)
}
// Preserve pending attacks when replacing a delayed manual sweep. Rebuild
// the truncated segment and explicitly anchor a sustained level. Some
// engines leave the previous attack as the last automation event after
// cancelAndHoldAtTime, causing a release to reach backwards in time.
function envelope(v,points){
  const p=v.env.gain
  v.points=points;p.value=0;p.setValueAtTime(points[0][1],v.at)
  for(const [dt,value,exp] of points.slice(1)){
    if(exp)p.exponentialRampToValueAtTime(value,v.at+dt)
    else p.linearRampToValueAtTime(value,v.at+dt)
  }
}
const fade=(v,t)=>{
  const p=v.env.gain
  if(t<=v.at){
    p.cancelScheduledValues(v.at);p.setValueAtTime(0,t)
    for(const o of v.sources)o.stop(t)
    return
  }
  const dt=t-v.at,pts=v.points
  p.cancelScheduledValues(t)
  let [start,from]=pts[0]
  for(const [end,to,exp] of pts.slice(1)){
    if(v.at+end>=t){
      const r=clamp((dt-start)/(end-start),0,1)
      if(exp)p.exponentialRampToValueAtTime(from*(to/from)**r,t)
      else p.linearRampToValueAtTime(from+(to-from)*r,t)
      break
    }
    start=end;from=to
  }
  if(dt>pts.at(-1)[0])p.setValueAtTime(pts.at(-1)[1],t)
  p.linearRampToValueAtTime(0,t+.008)
  for(const o of v.sources)o.stop(t+.010)
}
const copyMeter=p=>({bpm:p.bpm,div:p.div,beats:p.beats,voice:p.voice,accents:p.accents.slice(),swing:p.swing,output:p.output})
// Render the same ensemble in absolute-time chunks on older engines.
class QueueClock{
  constructor(ctx,buses,onBeat,onLoss){
    this.ctx=ctx;this.buses=buses;this.onLoss=onLoss;this.sources=[new Set(),new Set()]
    this.engine=new Ensemble(ctx.sampleRate,x=>onBeat({...x,time:this.origin+x.time}))
  }
  postMessage(msg){
    const c=this.ctx,e=this.engine
    e.postMessage(msg)
    if(msg.op==='stop'||msg.op==='musicStop'){
      const bus=+(msg.op==='musicStop'),set=this.sources[bus]
      for(const s of set)s.stop(c.currentTime+.006)
      set.clear()
      if(bus)for(const v of e.hands.pool)v.active=false
      else{e.click.active.length=0;e.click.fade=0}
      if(!e.busy){clearInterval(this.timer);this.timer=null}
    }
    if(!this.timer&&e.busy){
      this.frame=0;this.origin=c.currentTime+.014
      const tick=()=>{
        const rate=c.sampleRate
        if(!e.busy){clearInterval(this.timer);this.timer=null;return}
        if(this.origin+this.frame/rate<c.currentTime){this.onLoss();return}
        while(e.busy&&this.origin+this.frame/rate<c.currentTime+.075){
          const len=Math.round(.02*rate),buffers=[e.click.running,e.music.running||e.hands.pool.some(v=>v.active)]
          for(const [i,active] of buffers.entries())if(active){
            const buf=c.createBuffer(1,len,rate),set=this.sources[i]
            const clock=i?e.music:e.click
            clock.render(buf.getChannelData(0),this.frame)
            const src=c.createBufferSource()
            src.buffer=buf;src.connect(this.buses[i]);set.add(src);src.onended=()=>set.delete(src)
            src.start(this.origin+this.frame/rate)
          }
          this.frame+=len
        }
      }
      this.timer=setInterval(tick,20);tick()
    }
  }
}
export class Sound {
  constructor(p,onChange,warn){
    this.p=p;this.onChange=onChange;this.warn=warn;this.voices=[];this.events=[];this.run=0
    this.running=false;this.starting=false;this.paused=false;this.reference=null
    this.token=0;this.playing=false;this.pulses=0;this.lastFlash=-Infinity
    this.wakeId=0;this.wakeStatus='';this.beat=-1
    document.addEventListener('visibilitychange',()=>{
      this.referenceOff()
      if(document.hidden){this.stopMusic();this.release()}
      else if(this.running){
        if(this.ctx.state==='running')this.acquire()
        else this.stop(true)
      }
    })
    window.addEventListener('pagehide',()=>{this.referenceOff();this.stopMusic();if(this.running||this.starting)this.stop(true)})
  }
  init(c){
    this.ctx=c
    const bus=to=>{const g=c.createGain();g.connect(to);return g}
    const limiter=c.createWaveShaper()
    limiter.curve=safetyCurve
    limiter.connect(c.destination)
    this.master=bus(limiter);this.click=bus(this.master);this.notes=bus(this.master);this.ref=bus(this.master)
    this.monitor=bus(this.click);this.monitor.gain.value=this.p.output===1?0:1
    this.gate=bus(this.monitor);this.stringsGate=bus(this.notes);this.levels(true)
    this.waves=[];this.envelopes=new Map()
    c.onstatechange=()=>{
      if(this.ctx!==c)return
      if(c.state!=='running'){
        this.referenceOff()
        this.stopMusic();if(this.running)this.stop(true)
      }else if(this.reference){clearTimeout(this.waiting);this.onChange()}
    }
  }
  wave(e){
    const a=pickup(e)
    return this.waves[+e]??=this.ctx.createPeriodicWave(new Float32Array(a.length),new Float32Array(a))
  }
  unlock(){
    try{
      if(!this.ctx||this.ctx.state==='closed'){this.referenceOff();this.stopMusic();this.voices=[];this.resume=null;this.loading=null;this.port=null;this.init(new AudioContext({latencyHint:'interactive'}))}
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
    const onBeat=x=>{
      if(c!==this.ctx)return
      if(x.kind){
        if(x.kind==='done'&&x.token===this.token){
          const finish=()=>{
            if(x.token!==this.token)return
            if(c.currentTime-(c.outputLatency||0)<x.time-.005){requestAnimationFrame(finish);return}
            this.playing=false;this.token++
            if(!this.running&&!this.starting)this.release()
            this.onChange()
          }
          finish()
        }
      }else if(x.run===this.run&&this.running){
        if(this.events.length>=12)this.events.shift()
        this.events.push(x)
      }
    }
    const loss=()=>{
      if(this.ctx!==c)return
      this.stopMusic()
      if(this.running||this.starting)this.stop(true)
      this.warn('Clock interrupted. Tap play to resume.')
    }
    const backup=()=>new QueueClock(c,[this.gate,this.stringsGate],onBeat,loss)
    try{
      await c.audioWorklet.addModule(new URL('./pulse.js',import.meta.url).href)
      if(this.ctx!==c)return
      const node=this.node=new AudioWorkletNode(c,'guitar-pulse',{numberOfInputs:0,numberOfOutputs:2,outputChannelCount:[1,1]})
      node.connect(this.gate,0);node.connect(this.stringsGate,1);node.port.onmessage=e=>onBeat(e.data)
      node.onprocessorerror=()=>{
        if(c!==this.ctx)return
        node.disconnect();loss();this.port=backup()
      }
      this.port=node.port
    }catch{
      if(this.ctx===c)this.port=backup()
    }
  }
  message(op){
    this.port.postMessage({op,token:this.token,meter:copyMeter(this.p),p:this.pattern})
  }
  configure(pattern){
    this.pattern=pattern
    if(this.playing&&!this.pending)this.message('musicSet')
  }
  async playMusic(pattern){
    if(this.playing)return
    const c=this.unlock();if(!c)return
    const token=++this.token
    this.playing=this.pending=true;this.pattern=pattern
    this.acquire();this.onChange()
    try{
      this.loading??=this.setup(c)
      await Promise.race([Promise.all([this.resume,this.loading]),new Promise((_,reject)=>setTimeout(reject,3500))])
      if(token!==this.token)return
      if(c.state!=='running'||document.hidden)throw Error()
      this.pending=false
      const g=this.stringsGate.gain
      snap(g,c.currentTime);g.linearRampToValueAtTime(1,c.currentTime+.003)
      this.message('musicStart')
    }catch{
      if(this.token===token){this.stopMusic();this.warn('Playback paused. Tap play to retry.')}
    }
  }
  stopMusic(){
    if(!this.playing&&!this.port)return
    const changed=this.playing
    this.token++;this.playing=this.pending=false
    if(this.port){
      this.port.postMessage({op:'musicStop'})
      if(this.port instanceof QueueClock||this.ctx.state!=='running'){
        const g=this.stringsGate.gain,t=this.ctx.currentTime
        snap(g,t);g.linearRampToValueAtTime(0,t+.005)
      }
    }
    if(changed){
      if(!this.running&&!this.starting)this.release()
      this.onChange()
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
      this.starting=false;this.running=true;this.events.length=0;this.lastFlash=-Infinity
      this.gate.gain.cancelScheduledValues(c.currentTime);this.gate.gain.setValueAtTime(1,c.currentTime)
      this.port.postMessage({op:'start',run,p:copyMeter(this.p)})
      const draw=()=>{
        if(this.run!==run)return
        let beat=this.beat,stamp
        const now=c.currentTime-(c.outputLatency||0)
        while(this.events.length&&this.events[0].time<=now+.006){
          const event=this.events.shift();beat=event.beat;stamp=event.time
        }
        // Whole beats only. Skip late frames and thin the visual pulse
        // above 120 BPM, independent of the audio subdivision.
        const flash=this.p.output>0&&stamp!=null&&stamp-this.lastFlash>=.5-1/c.sampleRate&&now-stamp<.12
        if(flash){this.pulses++;this.lastFlash=stamp}
        if(beat!==this.beat||flash){this.beat=beat;this.onChange()}
        requestAnimationFrame(draw)
      }
      this.onChange();draw()
    }catch{
      if(this.run===run){this.stop(true);this.warn('Audio paused. Check your output and tap play.')}
    }
  }
  edit(){
    if(this.monitor&&this.output!==this.p.output){
      this.output=this.p.output
      const g=this.monitor.gain,t=this.ctx.currentTime
      snap(g,t);g.linearRampToValueAtTime(this.output===1?0:1,t+.005)
    }
    if(this.running||this.playing&&!this.pending)this.port.postMessage({op:'set',p:copyMeter(this.p)})
  }
  stop(paused=false){
    this.run++;this.starting=this.running=false;this.paused=paused;this.beat=-1;this.events.length=0
    if(this.port){
      this.port.postMessage({op:'stop'})
      const t=this.ctx.currentTime
      snap(this.gate.gain,t);this.gate.gain.linearRampToValueAtTime(0,t+.005)
    }
    if(!this.playing)this.release()
    this.onChange()
  }
  release(){
    this.wakeId++
    const s=this.sentinel
    this.sentinel=null;this.wakeStatus=''
    if(s&&!s.released)s.release().catch(()=>{})
  }
  async acquire(retry=true){
    if(document.hidden||this.sentinel||!(this.running||this.starting||this.playing))return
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
    for(const v of outstanding){fade(v,at);this.voices.splice(this.voices.indexOf(v),1)}
    for(const n of ns){
      if(this.voices.length>=40)fade(this.voices.shift(),at)
      const freq=hz(n,this.p.a),duration=clamp((e?3.22:2.85)*(220/freq)**.16,1.8,3.85)
      const osc=c.createOscillator(),lp=c.createBiquadFilter(),env=c.createGain()
      osc.setPeriodicWave(this.wave(e));osc.frequency.value=freq
      lp.type='lowpass';lp.Q.value=-3
      lp.frequency.setValueAtTime(Math.min(c.sampleRate*.47,Math.max(2*freq,e?3700:8200)),at)
      lp.frequency.exponentialRampToValueAtTime(Math.min(c.sampleRate*.45,Math.max(1.6*freq,e?1000:1400)),at+.23)
      const peak=(e?.182:.21)/Math.sqrt(ns.length)
      osc.connect(lp);lp.connect(env);env.connect(this.notes)
      const v={sources:[osc],env,lane,at}
      envelope(v,[[0,0],[.0026,peak],[.09,peak*.61,true],[duration*.68,peak*.045,true],[duration,.00004,true]])
      this.voices.push(v)
      osc.onended=()=>{const i=this.voices.indexOf(v);if(i>=0)this.voices.splice(i,1);env.disconnect()}
      osc.start(at);osc.stop(at+duration+.01)
    }
  }
  // A five-second control signal, looped by the audio engine at its own
  // sample rate. It shapes a continuous pitched carrier, never a JS timer.
  envelope(high,electric){
    const key=(high?2:0)+Number(electric)
    if(this.envelopes.has(key))return this.envelopes.get(key)
    const c=this.ctx,r=c.sampleRate,buffer=c.createBuffer(1,5*r,r),a=buffer.getChannelData(0)
    const level=electric?.74:.69,tail=high?.024:.041
    const points=[[0,0],[.0026,1],[.12,level],[4.3,tail],[4.88,.00004],[4.94,0]]
    for(let j=1;j<points.length;j++){
      const [start,v]=points[j-1],[end,w]=points[j]
      const l=Math.round(start*r),h=Math.round(end*r)
      if(v*w===0){for(let i=l;i<h;i++)a[i]=v+(w-v)*(i-l)/(h-l)}
      else{
        const ratio=(w/v)**(1/(h-l))
        for(let i=l,x=v;i<h;i++,x*=ratio)a[i]=x
      }
    }
    this.envelopes.set(key,buffer)
    return buffer
  }
  referenceOff(quiet=false){
    const v=this.reference
    if(!v)return
    this.reference=null;clearTimeout(this.waiting)
    const c=this.ctx
    if(c.state==='running'||c.startRendering)fade(v,c.currentTime)
    else{
      // A ramp cannot complete on a suspended clock. Never leave a tone
      // waiting to emerge on the next user gesture.
      v.env.disconnect()
      for(const s of v.sources)s.stop()
    }
    if(!quiet)this.onChange()
  }
  peg(ns,i){
    if(this.reference?.lane===i){this.referenceOff();return}
    const c=this.unlock()
    if(c)this.beginReference(ns,i)
  }
  beginReference(ns,lane){
    const c=this.ctx,p=this.p
    this.referenceOff(true)
    const env=c.createGain(),sources=[],pairs=[],mix=[]
    env.connect(this.ref)
    const osc=(freq,target,type)=>{
      const o=c.createOscillator()
      if(type)o.type=type
      else o.setPeriodicWave(this.wave(p.electric))
      o.frequency.value=freq;o.connect(target);sources.push(o)
      return o
    }
    if(p.pluck){
      const gain=c.createGain(),shaper=c.createBufferSource()
      gain.gain.value=0;gain.connect(env)
      shaper.buffer=this.envelope(Math.min(...ns)>=60,p.electric)
      shaper.loop=true;shaper.connect(gain.gain)
      ns.forEach(n=>{
        const f=hz(n,p.a),filter=c.createBiquadFilter()
        filter.frequency.value=Math.min(.45*c.sampleRate,Math.max(f*1.8,p.electric?1650:2350))
        filter.Q.value=-3;filter.connect(gain)
        osc(f,filter)
      })
      sources.push(shaper)
    }else{
      // Both waveforms start on the same sample and stay phase aligned.
      // Only their complementary gains move when the waveform is changed.
      for(const tri of [false,true]){
        const bus=c.createGain();bus.gain.value=+(!!p.triangle===tri);bus.connect(env);mix.push(bus.gain)
        pairs.push(ns.map(n=>osc(hz(n,p.a),bus,tri?'triangle':'sine')))
      }
    }
    const t=c.currentTime
    this.reference={lane,ns:[...ns],env,sources,pairs,mix,at:t,pluck:p.pluck}
    // The repeating pluck has its own attack inside the control buffer.
    envelope(this.reference,p.pluck?[[0,(p.electric?.205:.235)/Math.sqrt(ns.length)]]:[[0,0],[.005,.18/ns.length]])
    for(const s of sources)s.start(t)
    if(c.state!=='running'&&!c.startRendering){
      this.waiting=setTimeout(()=>{
        if(c.state!=='running'&&this.reference?.env===env){
          this.referenceOff();this.warn('Audio paused. Tap the string to resume.')
        }
      },1800)
    }
    this.onChange()
  }
  refreshReference(change){
    const v=this.reference,c=this.ctx
    if(!v)return
    if(c.state!=='running'&&!c.startRendering){this.referenceOff();return}
    if(change==='mode'||v.pluck&&(change==='pitch'||change==='timbre')){
      this.beginReference(v.ns,v.lane);return
    }
    if(v.pluck)return
    const t=c.currentTime
    if(change==='wave')v.mix.forEach((g,i)=>g.setTargetAtTime(+(i===+this.p.triangle),t,.0025))
    if(change==='pitch')for(const pair of v.pairs)pair.forEach((o,i)=>o.frequency.setTargetAtTime(hz(v.ns[i],this.p.a),t,.004))
    this.onChange()
  }
}
