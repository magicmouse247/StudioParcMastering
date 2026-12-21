// NOAA solar equations. Iterate at each event rather than using noon's
// declination for both. Times are absolute UTC milliseconds.
;(function(root){
  const rad=Math.PI/180, sin=x=>Math.sin(x*rad),cos=x=>Math.cos(x*rad)
  function sun(date){
    const midnight=Date.parse(date+'T00:00:00Z')
    function event(sign){
      let min=1020
      for(let i=0;i<4;i++){
        const t=((midnight/86400000+2440587.5+min/1440)-2451545)/36525
        const L=(280.46646+t*(36000.76983+.0003032*t))%360
        const M=357.52911+t*(35999.05029-.0001537*t)
        const e=.016708634-t*(.000042037+.0000001267*t)
        const omega=125.04-1934.136*t
        const angle=L+(1.914602-t*(.004817+.000014*t))*sin(M)+
          (.019993-.000101*t)*sin(2*M)+.000289*sin(3*M)-.00569-.00478*sin(omega)
        const tilt=23+(26+(21.448-t*(46.815+t*(.00059-.001813*t)))/60)/60+.00256*cos(omega)
        const dec=Math.asin(sin(tilt)*sin(angle))/rad
        const y=Math.tan(rad*tilt/2)**2
        const eq=4/rad*(y*sin(2*L)-2*e*sin(M)+4*e*y*sin(M)*cos(2*L)-.5*y*y*sin(4*L)-1.25*e*e*sin(2*M))
        const ha=Math.acos((sin(-.833)-sin(45.5017)*sin(dec))/(cos(45.5017)*cos(dec)))/rad
        min=720+4*73.5673-eq+sign*4*ha
      }
      return Math.round(midnight+min*60000)
    }
    return [event(-1),event(1)]
  }
  function theme(now,calc=sun){
    try{
      const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'})
      const {year,month,day,hour}=Object.fromEntries(fmt.formatToParts(now).map(x=>[x.type,x.value]))
      if(!Number.isFinite(+hour)) throw Error()
      try{
        const [rise,set]=calc(year+'-'+month+'-'+day)
        if(!(Number.isFinite(rise)&&Number.isFinite(set)&&rise<set)) throw Error()
        return {paper:now>=rise&&now<set,next:now<rise?rise:set}
      }catch{return {paper:hour>=7&&hour<19}}
    }catch{return {paper:!root.matchMedia?.('(prefers-color-scheme: dark)').matches}}
  }
  root.HabitsSky={sun,theme}
  if(!root.document) return
  let timer
  function refresh(){
    clearTimeout(timer)
    const now=new Date(),{paper,next}=theme(now)
    const name=paper?'paper':'quiet'
    if(document.documentElement.dataset.theme!==name){
      document.documentElement.dataset.theme=name
      document.querySelector('[name="theme-color"]').content=paper?'#f6f3ec':'#242826'
    }
    timer=setTimeout(refresh,next>now?Math.min(next-now,60000):60000)
  }
  refresh()
  document.addEventListener('visibilitychange',refresh)
  root.addEventListener('pageshow',refresh)
  root.addEventListener('focus',refresh)
})(globalThis)
