import {search} from './voicing.js'
self.onmessage=({data:{key,t,r,id,b}})=>{
  try{self.postMessage({key,result:search(t,r,id,b,{maxMs:450})})}
  catch(e){self.postMessage({key,error:e.message})}
}
