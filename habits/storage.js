import {start} from './core.js'
import {validate} from './backup.js'

const name='habits:'+new URL('./',import.meta.url).pathname
let db
export function open(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(name,1)
    request.onupgradeneeded=e=>{
      // Future upgrades must migrate existing stores in the upgrade transaction.
      if(e.oldVersion!==0) return request.transaction.abort()
      request.result.createObjectStore('settings')
      request.result.createObjectStore('days')
    }
    request.onerror=()=>reject(request.error)
    request.onblocked=()=>reject(Error('Close other copies of Habits.'))
    request.onsuccess=()=>{
      db=request.result
      db.onversionchange=()=>db.close()
      resolve()
    }
  })
}
const stale='Another window changed Habits. Reopen before editing.'
// Compare and write in one transaction. Normal taps touch just one day and
// the revision counter. A replacement is read back before allowing commit.
function transaction(action){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(['settings','days'],'readwrite')
    const meta=tx.objectStore('settings'),store=tx.objectStore('days')
    let result,error
    function guard(fn){
      return e=>{try{fn(e.target.result)}catch(err){error=err;tx.abort()}}
    }
    tx.oncomplete=()=>resolve(result)
    tx.onabort=()=>reject(error||tx.error||Error('Storage unavailable.'))
    meta.get('rev').onsuccess=guard(rev=>{
      function write(s,d,replace){
        const next=(rev||0)+1
        meta.put(next,'rev')
        if(!d){
          const {days,...data}=s
          meta.put({schema:1,data},'config')
          if(replace){
            store.clear()
            for(const key in days) store.put(days[key],key)
          }
        }else store.put(s.days[d],d)
        result={state:s,rev:next}
      }
      function read(done){
        meta.get('config').onsuccess=guard(config=>{
          if(config?.schema!==1) throw Error('Unrecognized storage version.')
          const state={...config.data,days:{}}
          const keys=store.getAllKeys()
          store.getAll().onsuccess=guard(values=>{
            state.days=Object.fromEntries(values.map((value,i)=>[keys.result[i],value]))
            done(validate(state))
          })
        })
      }
      const proceed=()=>action({rev,read,write,finish:r=>{result=r}})
      if(rev===undefined){
        const settings=meta.count()
        store.count().onsuccess=guard(count=>{
          if(count||settings.result) throw Error('Missing storage revision.')
          proceed()
        })
      }else if(Number.isSafeInteger(rev)&&rev>0) proceed()
      else throw Error('Invalid storage revision.')
    })
  })
}
export function load(today,known){
  return transaction(({rev,read,write,finish})=>{
    if(rev===undefined){
      if(known) throw Error(stale)
      write(start(today))
    }else if(rev===known) finish(null)
    else read(state=>finish({state,rev}))
  })
}
export function save(expected,s,date=null,replace=false){
  return transaction(({rev,read,write})=>{
    if(rev!==expected) throw Error(stale)
    write(s,date,replace)
    if(replace) read(copy=>{
      const canonical=x=>{
        const {days,...data}=x
        return JSON.stringify([data,Object.entries(days).sort(([a],[b])=>a.localeCompare(b))])
      }
      if(canonical(copy)!==canonical(s)) throw Error('Restore verification failed.')
    })
  })
}
