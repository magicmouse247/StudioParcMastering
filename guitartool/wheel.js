// A single native scroll port per wheel. Padding centres endpoints. Each motion
// previews valid values, but only the settled root may initialize a new quality.
export class Wheel {
  constructor(el,title,change){
    this.el=el;this.change=change
    el.setAttribute('role','spinbutton');el.tabIndex=0
    el.setAttribute('aria-label',title)
    this.rows=[];this.index=-1
    this.size=()=>parseFloat(getComputedStyle(el).height)/3
    this.scroll=()=>{
      if(this.syncing&&!this.touching&&Math.abs(this.el.scrollTop-this.index*this.size())<1)return
      this.syncing=false
      const i=this.current()
      if(this.preview!==i){
        this.show(i)
        if(!this.touching&&this.rows.length)this.change(this.rows[i].key,false)
      }
      this.wait()
    }
    el.addEventListener('scroll',this.scroll)
    el.addEventListener('pointerdown',e=>{
      this.x=e.clientX;this.y=e.clientY;this.top=el.scrollTop;this.touching=true;this.syncing=false;this.moved=false
    })
    el.addEventListener('pointermove',e=>{
      if(this.touching&&Math.hypot(e.clientX-this.x,e.clientY-this.y)>5)this.moved=true
    })
    const end=()=>{this.touching=false;this.wait()}
    el.addEventListener('pointercancel',()=>{this.moved=true;end()})
    el.addEventListener('pointerup',end)
    el.addEventListener('pointerleave',()=>{if(this.touching)end()})
    el.addEventListener('click',e=>{
      if(e.detail&&this.moved)return
      const target=e.target.closest('[data-index]')
      if(target)this.pick(+target.dataset.index)
    })
    el.addEventListener('keydown',e=>{
      const i=({ArrowUp:this.index-1,ArrowDown:this.index+1,Home:0,End:this.rows.length-1,PageDown:this.index+4,PageUp:this.index-4})[e.key]
      if(i!=null){e.preventDefault();this.pick(i)}
    })
    this.resize=new ResizeObserver(()=>this.align())
    this.resize.observe(el)
  }
  wait(){
    clearTimeout(this.timer)
    this.timer=setTimeout(()=>{if(!this.touching&&this.rows.length&&this.el.isConnected)this.pick(this.current())},115)
  }
  current(){return Math.max(0,Math.min(this.rows.length-1,Math.round(this.el.scrollTop/this.size())))}
  pick(i){
    if(!this.rows.length)return
    clearTimeout(this.timer)
    i=Math.max(0,Math.min(i,this.rows.length-1))
    const changed=this.index!==i
    this.index=i;this.show(i);this.align()
    if(changed)this.change(this.rows[i].key,true)
    else this.change(null,true)
  }
  show(i){
    this.el.children[this.preview]?.classList.remove('chosen')
    this.el.children[i]?.classList.add('chosen');this.preview=i
    this.el.setAttribute('aria-valuenow',i+1)
    this.el.setAttribute('aria-valuetext',this.rows[i]?.label||'No position')
  }
  align(){
    if(!this.el.isConnected)return
    this.syncing=true;this.el.scrollTop=Math.max(0,this.index)*this.size()
  }
  set(rows,key){
    const sig=JSON.stringify(rows),i=Math.max(0,rows.findIndex(o=>o.key===key))
    if(sig===this.sig&&this.index===i)return
    clearTimeout(this.timer);this.touching=false;this.sig=sig;this.rows=rows;this.index=i
    this.el.setAttribute('aria-valuemin',1)
    this.el.setAttribute('aria-valuemax',Math.max(1,rows.length))
    this.el.setAttribute('aria-disabled',!rows.length)
    this.el.replaceChildren(...(rows.length?rows:[{label:'—'}]).map((o,j)=>{
      const row=document.createElement('div')
      row.dataset.index=j;row.textContent=o.label
      row.className=(o.quiet?'outside ':'')+(o.label.length>7?'long':o.label.length>5?'medium':'')
      return row
    }))
    this.show(i);this.align()
  }
  dispose(){this.resize.disconnect();clearTimeout(this.timer)}
}
