import {clamp} from './music.js'
const median=xs=>{const a=xs.slice().sort((x,y)=>x-y);return (a[(a.length-1)>>1]+a[a.length>>1])/2}
export class Taps {
  times=[]
  last=null
  tap(t){
    if(this.last===null||t-this.last>3200){this.last=t;this.times=[];return null}
    const dt=t-this.last
    if(dt<150)return null
    this.last=t
    const a=this.times
    if(a.length>=3&&Math.abs(dt/median(a)-1)>.13&&Math.abs(dt/a.at(-1)-1)<.09)this.times=a.slice(-1)
    this.times.push(dt)
    if(this.times.length>7)this.times.shift()
    const m=median(this.times),valid=this.times.filter(n=>Math.abs(n/m-1)<.2)
    const mean=valid.length?valid.reduce((x,y)=>x+y)/valid.length:m
    return clamp(Math.round(600000/mean)/10,20,300)
  }
}
export class Dial {
  constructor(bpm,x,y,t,r){
    this.value=bpm;this.angle=Math.atan2(y,x);this.y=y;this.time=t;this.r=r;this.speed=0
    this.center=Math.hypot(x,y)<r*.36
  }
  move(x,y,t){
    const theta=Math.atan2(y,x),d=theta-this.angle
    let px=this.center?this.y-y:this.r*Math.atan2(Math.sin(d),Math.cos(d))
    if(!this.center&&Math.hypot(x,y)<this.r*.27){px=0;this.gap=true}
    else if(this.gap){px=0;this.gap=false}
    const dt=Math.max(4,t-this.time),v=Math.abs(px)/dt
    this.speed=dt>90?v:this.speed*.42+v*.58
    const mix=clamp((this.speed-.065)/.8,0,1)
    this.value=clamp(this.value+px*(.02+.31*mix**1.25),20,300)
    this.angle=theta;this.y=y;this.time=t
    if(this.speed>.65)return Math.round(this.value)
    return Math.round(this.value*10)/10
  }
}
// Cross centres exactly once until the pointer has moved clear. Interpolate
// within the segment, retaining its direction even when samples are coalesced.
export class Sweep {
  constructor(centres,spacing,fire){
    this.xs=centres;this.band=Math.min(20,spacing*.42);this.fire=fire
    this.blocked=new Set();this.last=null
  }
  step(x,t,inside=true){
    if(!inside){this.last=null;this.blocked.clear();return}
    const prev=this.last;this.last={x,t}
    if(!prev){
      const i=this.xs.findIndex(c=>Math.abs(x-c)<=this.band)
      if(i>=0){this.fire(i,t);this.blocked.add(i)}
      return
    }
    if(prev.x===x)return
    const reverse=x<prev.x
    for(let j=0;j<this.xs.length;j++){
      const i=reverse?this.xs.length-1-j:j,c=this.xs[i]
      if(!this.blocked.has(i)&&(reverse?prev.x>c&&x<=c:prev.x<c&&x>=c)){
        this.fire(i,prev.t+(t-prev.t)*(c-prev.x)/(x-prev.x))
        this.blocked.add(i)
      }
      // A down near one edge of the hit band is already a pluck. Keep it
      // armed against duplicates until we pass the centre or move away.
      if(Math.abs(x-c)>5&&((x-c)*(prev.x-c)<=0||Math.abs(x-c)>Math.abs(prev.x-c)))this.blocked.delete(i)
    }
  }
}
