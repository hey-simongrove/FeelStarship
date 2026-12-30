import {heightProfile} from './heightProfile'

// One sample per mission second. A zero word repeats the preceding height
// for the next byte's count. Nonzero words encode signed metre differences.
function decode(){
  const data=atob(heightProfile),values=new Int16Array(81155)
  let i=0,t=0,height=0
  while(i<data.length){
    let b=data.charCodeAt(i++)
    if(b===0){
      const end=t+data.charCodeAt(i++)
      values.fill(height,t,end)
      t=end
      continue
    }
    let word=b&127,shift=7
    while(b&128){
      b=data.charCodeAt(i++)
      word|=(b&127)<<shift
      shift+=7
    }
    height+=(word>>>1)^-(word&1)
    values[t++]=height
  }
  if(t!==values.length)throw Error('Invalid Flight 15 surface profile')
  return values
}
const heights=decode()

// Approximate surface height above the WGS84 ellipsoid, in metres, beneath
// trackAt(met). Subtract from its ellipsoid altitude for estimated clearance.
// GMT's 6′ grids have a 31.5 km full-width filter. The sea-level floor also
// clips inland depressions. Tides, buildings and small ridges are unresolved.
export function surfaceHeight(met:number){
  const t=Math.max(0,Math.min(heights.length-1,met))
  const i=Math.floor(t)
  return heights[i]+(t-i)*(heights[Math.ceil(t)]-heights[i])
}
