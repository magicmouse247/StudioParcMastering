// Small original line illustrations. Instrument artwork and hit areas share geometry.
export const svg=(body,view='0 0 24 24',attr='')=>`<svg aria-hidden="true" viewBox="${view}" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" ${attr}>${body}</svg>`
const icons={
 listen:'<path d="M3 9h4l5-4v14l-5-4H3zM16 8c2 2 2 6 0 8M19 5c4 4 4 10 0 14"/>',
 pause:'<path d="M6 4h4v16H6zM14 4h4v16h-4z" stroke-width="1" fill="currentColor"/>',
 right:'<path d="m9 5 7 7-7 7"/>',
 adjust:'<path d="M2 7h5m5 0h10M2 17h10m5 0h5"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>',
 sine:'<path d="M1 12c4-15 7-15 11 0s7 15 11 0"/>',
 triangle:'<path d="m1 12 5.5-10 11 20L23 12"/>',
 Metronome:'<path d="M4.5 21h15Q21 21 20.5 19.5L15 3.5Q14.7 2.5 13.5 2.5h-3Q9 2.5 8.8 3.5L3.5 19.5Q3 21 4.5 21Z"/><path d="M10 17 17 6M12.6 10.8l3.1 2"/><circle cx="10" cy="17" r="1" fill="currentColor"/>',
 Chords:'<rect x="3.2" y="3.2" width="17.6" height="17.6" rx="1.3"/><path d="M9 3.2v17.6M15 3.2v17.6M3.2 9h17.6M3.2 15h17.6"/>',
 Tuning:'<path d="M6.5 2.5V11a5.5 5.5 0 0 0 11 0V2.5M12 16.5v4.7"/><circle cx="12" cy="21.6" r=".6" fill="currentColor"/>',
 play:'<path d="M6.7 3.4v17.2L21 12Z" stroke-width="1.4" fill="currentColor"/>',
 stop:'<rect x="4.8" y="4.8" width="14.4" height="14.4" rx=".7" fill="currentColor"/>',
 close:'<path d="M5 5l14 14M19 5 5 19"/>',
 plus:'<path d="M5 12h14M12 5v14"/>',minus:'<path d="M5 12h14"/>',
 acoustic:'<path stroke-width="1.4" d="M10 8q-3 0-3.6 3c-1.5 1-3.3.3-4.5 3-2.2 5 4.4 10 8 7q1.4-1 1.9-4.4c2.9-.4 4.5-3.1 2.4-6L20 5l1 .1 1.6-2-1.7-1.7-2.2 1.7.1.9-6 5.4Q11 8 10 8Z"/><circle cx="9.4" cy="13.4" r="1.75" stroke-width="1.3"/><path d="m4.7 15.5 3 3" stroke-width="1.3"/>',
 electric:'<path stroke-width="1.4" d="M15 6C9 6 8 10 5 12q-6 3-2 8c2 2 6 2 8-1l2-4q4-2 3-4l-2 1-1-1 7-6 1 .2 2-2-2-2-2 2v1l-7.5 6Q10 8 15 6Z"/><path d="m6 15 3 3m-1-5 3 3" stroke-width="1.3"/>',
 down:'<path d="m5 9 7 7 7-7" stroke-width="2.3"/>'
}
export const icon=n=>svg(icons[n]||'')
export function rhythm(n){
  const m=n===3?3:n===4?2:n,base=m===1?14:8,space=m===2?12:7
  let body=''
  for(let i=0;i<m;i++){
    const x=base+i*space
    body+=`<ellipse cx="${x-2.5}" cy="20" rx="3.5" ry="2.45" transform="rotate(-23 ${x-2.5} 20)" fill="currentColor" stroke="none"/><path d="M${x} 19V${n===3?9:4}"/>`
  }
  if(n>1)body+=`<path d="M8 ${n===3?9:4}h${space*(m-1)}${n===4?'M8 8h12':''}" stroke-width="2.7"/>`
  if(n===3)body+='<text fill="currentColor" stroke="none" font-size="9" font-weight="bold" x="12" y="7">3</text>'
  return svg(body,'0 0 26 25')
}
export function face(){
  return svg('<circle r="108" stroke-width="1.65"/><g id="needle"><path stroke-width="2" d="M0 -1V-97"/><circle cy="-108" r="5.2" stroke="none" fill="#03AFFD"/></g>','-116 -116 232 232','class="face"')
}
export function grain(){
  let seed=194
  const rand=()=>((seed=Math.imul(48271,seed)>>>0)/4294967296)
  let body=''
  for(let i=0;i<300;i++){
    const x=rand()*170,y=rand()*270,l=rand()*168
    body+=`<path stroke="${i%4?'#160a07':'#d4a07b'}" opacity="${(.04+rand()*.14).toFixed(2)}" stroke-width="${(.24+rand()*1.2).toFixed(1)}" d="M${x.toFixed(1)} ${(y-80).toFixed(1)}q${(rand()*6-3).toFixed(1)} ${l.toFixed(0)} 0 ${(l*1.8).toFixed(0)}"/>`
  }
  return 'url("data:image/svg+xml,'+encodeURIComponent(`<svg width="170" height="270" xmlns="http://www.w3.org/2000/svg" fill="none">${body}</svg>`)+'")'
}
export function strings(t){
  return t.courses.map((c,i)=>`<i class="wire ${c.openMidi.length>1?'paired':''}" style="left:${100*(i+.5)/t.courses.length}%;--thick:${Math.max(1,2.25-i*.25)}px"></i>`).join('')
}
export function bridge(t,e){
  if(!e)return '<div class="rosette"></div>'
  const dots=t.courses.map((_,i)=>`<i style="left:${100*(i+.5)/t.courses.length}%"></i>`).join('')
  return `<div class="pickup"><b>${dots}</b><b>${dots}</b></div>`
}
export function head(t,e,w,h){
  const n=t.courses.length,bowed=t.fretKind==='reference_positions'
  if(e&&n===6&&(t.instrument==='guitar6'||t.instrument==='custom'))return inlineHead(t,w,h)
  const left=Math.ceil(n/2),cx=w/2,rows=left
  const width=Math.min(w*(bowed?.29:e?.36:.38),h*.51,162),a=width/2
  const top=Math.max(0,Math.min(h*.08,16)),bottom=h-4
  const crown=Math.min(32,h*.11)
  const shape=bowed?
    `M${-a*.7} ${top+crown} Q0 ${top} ${a*.7} ${top+crown}L${a*.52} ${bottom-22}L${a*.65} ${bottom}H${-a*.65}L${-a*.52} ${bottom-22}Z`:e?
    `M${-a*.82} ${bottom}L${-a} ${top+crown*1.7}Q${-a} ${top} ${-a*.35} ${top}Q${a*.3} ${top} ${a*.6} ${top+crown*1.3}L${a} ${top+crown*2.2}L${a*.68} ${bottom}Z`:
    `M0 ${top}C${a*.4} ${top} ${a*.56} ${top+crown} ${a*.94} ${top+crown}Q${a} ${top+crown} ${a} ${top+crown+5}L${a*.82} ${bottom-42}Q${a*.6} ${bottom-29} ${a*.6} ${bottom}H${-a*.6}Q${-a*.6} ${bottom-29} ${-a*.82} ${bottom-42}L${-a} ${top+crown+5}Q${-a} ${top+crown} ${-a*.94} ${top+crown}C${-a*.56} ${top+crown} ${-a*.4} ${top} 0 ${top}Z`
  let art='',labels=''
  if(bowed)art+=`<circle cy="${top+13}" r="19" fill="#493024"/><circle cy="${top+13}" r="12" stroke="#d6c5b4"/><circle cy="${top+13}" r="6" stroke="#d6c5b4"/>`
  t.courses.forEach((c,i)=>{
    const side=i<left?-1:1,rank=side<0?left-i-1:i-left
    const count=side<0?left:n-left
    const zone=Math.max(1,h-top-crown-28),gy=top+crown+zone*(rank+.5)/count
    const x=side*a*(bowed?.39:.64-.13*rank/rows),end=side*(a+17)
    const nutX=a*(bowed?1:1.12)*((i+.5)/n-.5)
    const pair=c.openMidi.length>1
    art+=`<g transform="translate(0 ${gy})">
      <path d="M${x} 0H${end}" stroke-width="5"/><path d="M${x} 0H${end}" stroke="#d6c5b4" stroke-width="2.5"/>
      <rect x="${end-9}" y="-11" width="18" height="22" rx="${bowed?9:6}" fill="${bowed?'#201512':'#d6c5b4'}"/>
      <circle cx="${x}" r="10" fill="#e8d3b9"/><circle cx="${x}" r="5" fill="#ab9179"/></g>
      <path d="M${x} ${gy}L${nutX} ${h}${pair?'M'+(x+3)+' '+gy+'L'+(nutX+3)+' '+h:''}" stroke="#efddc5" stroke-width="${pair?1:1.9}"/>`
    labels+=`<button class="peg ${side<0?'onLeft':'onRight'} ${pair?'duo':''}" data-peg="${i}" aria-label="Course ${c.number}, ${c.openNotes.join(' and ')}" style="${side===1?'right':'left'}:0;top:${gy}px;width:${cx-7}px;--badge:${Math.min(78,cx-a-32)}px;height:${Math.min(61,zone/count-1)}px"><span>${c.openNotes.map(s=>s.replaceAll('#','♯').replaceAll('b','♭')).join(' / ')}</span></button>`
  })
  return svg(`<g transform="translate(${cx} 0)" stroke-width="1.35"><path d="${shape}" fill="#493024"/><clipPath id="burl"><path d="${shape}"/></clipPath><g clip-path="url(#burl)">${Array.from({length:110},(_,i)=>`<path d="M${-a+width*i/110} 0q${Math.sin(i*21)*7} ${h*.4} 0 ${h}" opacity=".16" stroke-width="${i%4?.85:1.8}" stroke="${i%5?'#130806':'#c88761'}"/>`).join('')}</g>${art}<path d="M${-a*.62} ${bottom}h${a*1.24}v4h${-a*1.24}Z" fill="#e5d1bf"/></g>`,`0 0 ${w} ${h}`)+labels
}
// Face-on, string 6 nearest the nut. Posts stand along one sloped edge.
// Each string meets its own post tangentially, clear of lower hardware.
function inlineHead(t,w,h){
  const cx=w/2,a=Math.min(48,w*.132,h*.155)
  const y0=h-41,step=(h-86)/5
  const x=i=>a*(-1+2*i/5)-5,y=i=>y0-step*i
  const edge=x(5)-24,base=x(0)-24
  const outline=`M${-a-6} ${h-4}Q${-a-6} ${h-23} ${base} ${y0}
    L${edge} ${y(5)}Q${edge+7} 6 ${x(5)+24} 6
    C${x(5)+78} 6 ${x(5)+75} ${y(5)+34} ${x(5)+41} ${y(5)+40}
    Q${x(5)+17} ${y(5)+43} ${x(5)+18} ${y(5)+62}
    L${a+12} ${y0-28}Q${a+12} ${y0} ${a+6} ${h-14}V${h-4}Z`
  let hardware='',labels='',strings=''
  t.courses.forEach((c,i)=>{
    const px=x(i),py=y(i),length=43
    hardware+=`<g transform="translate(${px} ${py})"><path d="M0 0H-${length}" stroke-width="6"/><path d="M0 0H-${length}" stroke="#dacbbd" stroke-width="3"/>
    <rect x="-53" y="-11.5" width="18" height="23" rx="6" fill="#dacbbd"/>
    <circle r="10.5" fill="#ecd8c4"/><circle r="6" fill="#b39880"/></g>`
    strings+=`<path d="M${px+5} ${py}V${h-4}" stroke="#f2e4d4" stroke-width="${2.3-i*.22}"/>`
    const badge=Math.min(72,w*.215,cx+x(0)-60)
    const left=cx+px-60-badge
    labels+=`<button class="peg inline" data-peg="${i}" aria-label="Course ${c.number}, ${c.openNotes[0]}" style="left:${left}px;top:${py}px;--badge:${badge}px;width:${cx+px-left+12}px;height:${Math.min(56,step-1)}px"><span>${c.openNotes[0].replaceAll('#','♯').replaceAll('b','♭')}</span></button>`
  })
  const texture=Array.from({length:126},(_,i)=>`<path d="M${base+i*1.67} 0q${Math.sin(i*17)*5} ${h*.64} 0 ${h}" stroke-width="${i%4?1:2}" stroke="${i%5?'#130806':'#c88761'}"/>`).join('')
  return svg(`<g transform="translate(${cx} 0)" stroke-width="1.35"><path d="${outline}" fill="#493024"/><clipPath id="burl"><path d="${outline}"/></clipPath><g clip-path="url(#burl)" opacity=".15">${texture}</g>${hardware}${strings}<rect x="${-a-6}" y="${h-4}" width="${2*a+12}" height="4" fill="#eddbc5"/></g>`,`0 0 ${w} ${h}`)+labels
}
