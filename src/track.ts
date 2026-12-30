import { flight15 } from './flight15'

// Ship 42, 2026-11-13 22:47:36 UTC. See https://stardash.live/archive.
// Positions are corrected lat_track/lon_track in degrees. Altitude is WGS84
// ellipsoid height in metres, not clearance over terrain. The three speeds
// (Earth-fixed, inertial, vertical) are StarDash's estimates in m/s.
interface Sample {
  t:number
  lat:number
  lon:number
  alt:number
  speed:number
  inertial:number
  climb:number
}

const insertion=1590,deorbit=77757,catchTime=81154
const rad=Math.PI/180,earthRate=7.292115e-5
function scales(lat:number,alt:number){
  const phi=lat*rad,e2=.00669437999014
  const w=1-e2*Math.sin(phi)**2,N=6378137/Math.sqrt(w)
  return {east:(N+alt)*Math.cos(phi)*rad,north:(N*(1-e2)/w+alt)*rad}
}
function decode(){
  const bytes=atob(flight15)
  let index=0
  function delta(){
    let value=0,shift=0,byte
    do{
      byte=bytes.charCodeAt(index++)
      value|=(byte&127)<<shift
      shift+=7
    }while(byte&128)
    return (value>>>1)^-(value&1)
  }
  const samples:Sample[]=[{t:0,lat:25.99683,lon:-97.158038,alt:95,speed:0,inertial:418.31,climb:0}]
  let t=0,lat=0,lon=0,alt=0,speed=0,inertial=0,climb=0
  while(index<bytes.length){
    // Keep longitude unwrapped through all 14 revolutions, including when
    // computing bearings and tangents. Only wrap the final display value.
    samples.push({t:(t+=delta())/1000,lat:(lat+=delta())/1e7,lon:(lon+=delta())/1e7,
      alt:(alt+=delta())/100,speed:(speed+=delta())/100,
      inertial:(inertial+=delta())/100,climb:(climb+=delta())/100})
  }
  // The first sample on the tower was 12.815 s after the nominal catch.
  // Use its position and stop residual motion from the speed estimator.
  Object.assign(samples[samples.length-1],{t:catchTime,speed:0,inertial:418.31,climb:0})
  return samples
}
const samples=decode()
const last=samples.length-1

// Shape-preserving piecewise cubic interpolation on the irregular 30–40 s
// schedule. Shared knot slopes avoid jumps in the moving camera's velocity.
function slopes(i:number){
  const s=samples[i],a=samples[i-1],b=samples[i+1]
  function slope(key:keyof Sample){
    if(!a||!b)return 0
    const before=s.t-a.t,after=b.t-s.t
    const left=(s[key]-a[key])/before,right=(b[key]-s[key])/after
    // At high speed a latitude extremum can fall between samples. Allow
    // the path to curve through it, so the course doesn't jerk due east.
    if((key==='lat'||key==='lon')&&s.t>200&&s.t<80800)return (after*left+before*right)/(before+after)
    if(left*right<=0)return 0
    return 3*(before+after)/((before+2*after)/left+(after+2*before)/right)
  }
  // Limit the recorded vertical rate against both adjacent height changes.
  // The same tangent then applies on either side of a local extremum.
  function altitudeSlope(){
    if(!a||!b)return 0
    if(i===last-1)return s.climb // The final braking curve is non-cubic.
    const left=(s.alt-a.alt)/(s.t-a.t),right=(b.alt-s.alt)/(b.t-s.t)
    if(s.climb*left<=0||s.climb*right<=0)return 0
    return Math.sign(s.climb)*Math.min(Math.abs(s.climb),3*Math.abs(left),3*Math.abs(right))
  }
  return {lat:slope('lat'),lon:slope('lon'),alt:altitudeSlope(),speed:slope('speed'),inertial:slope('inertial'),climb:slope('climb')}
}
const tangents=samples.map((_,i)=>slopes(i))
// The initial horizontal velocity components follow from the difference
// between the measured inertial and rotating-frame speeds at T+29.461.
const first=samples[1],metres=scales(first.lat,first.alt)
const spin=earthRate*metres.east/rad
const east=(first.inertial**2-first.speed**2-spin**2)/(2*spin)
const north=-Math.sqrt(first.speed**2-first.climb**2-east**2)
tangents[1].lat=north/metres.north
tangents[1].lon=east/metres.east
const latPower=first.t*tangents[1].lat/(first.lat-samples[0].lat)
const lonPower=first.t*tangents[1].lon/(first.lon-samples[0].lon)
tangents[last-1].lat=tangents[last-1].lon=0

// Count revolutions by successive northbound equator crossings. A longitude
// wrap alone misses Earth's rotation and would make each lap too long.
const nodes:number[]=[]
for(let i=1;i<samples.length;i++){
  const a=samples[i-1],b=samples[i]
  if(a.t>=insertion&&b.t<=deorbit&&a.lat<0&&b.lat>=0)nodes.push(a.t-a.lat*(b.t-a.t)/(b.lat-a.lat))
}
const initialPhase=(insertion-nodes[0])/(nodes[1]-nodes[0])

// Mission seconds from liftoff. Heading runs clockwise from true north in
// radians. Period is in seconds, lap is one-based from orbital insertion.
export function trackAt(time:number){
  const t=Math.max(0,Math.min(catchTime,time))
  let i=0,hi=last
  while(hi-i>1){
    const mid=(i+hi)>>1
    if(samples[mid].t<=t)i=mid
    else hi=mid
  }
  const a=samples[i],b=samples[i+1],p=tangents[i],q=tangents[i+1]
  const dt=b.t-a.t,u=(t-a.t)/dt,v=1-u
  function cubic(start:number,end:number,left:number,right:number){
    return start+(end-start)*u*u*(3-2*u)+dt*u*v*(left*v-right*u)
  }
  function rate(start:number,end:number,left:number,right:number){
    return 6*u*v*(end-start)/dt+left*v*(1-3*u)+right*u*(3*u-2)
  }
  let lat=cubic(a.lat,b.lat,p.lat,q.lat),lon=cubic(a.lon,b.lon,p.lon,q.lon)
  let speed=cubic(a.speed,b.speed,p.speed,q.speed)
  let inertial=cubic(a.inertial,b.inertial,p.inertial,q.inertial)
  let climb=cubic(a.climb,b.climb,p.climb,q.climb)
  let alt=cubic(a.alt,b.alt,p.alt,q.alt)
  let dLat=rate(a.lat,b.lat,p.lat,q.lat),dLon=rate(a.lon,b.lon,p.lon,q.lon)
  if(i===0){
    // There are no published samples between the tower and T+29.461 s.
    // Ease into downrange travel only once the vehicle has cleared the pad.
    lat=a.lat+(b.lat-a.lat)*u**latPower
    lon=a.lon+(b.lon-a.lon)*u**lonPower
    climb=rate(a.alt,b.alt,0,b.climb)
    const x=east*u**(lonPower-1),y=north*u**(latPower-1)
    speed=Math.hypot(x,y,climb)
    inertial=Math.hypot(x+earthRate*scales(lat,alt).east/rad,y,climb)
    // Hold the first resolved azimuth while the stack is nearly vertical.
    dLat=q.lat;dLon=q.lon
  }else if(i===last-1){
    // No in-flight sample follows 263.78 m. Fit a braking segment followed
    // by a slower descent, meeting the tower's dampers at 1.2 m/s. Both
    // segments agree in height and vertical rate at the end of the flip.
    const upright=catchTime-12,early=t<upright
    const length=early?upright-a.t:catchTime-upright
    const x=(t-(early?a.t:upright))/length,y=1-x
    const top=early?a.alt:b.alt+38,bottom=early?b.alt+38:b.alt
    const start=early?a.climb:-6,end=early?-6:-1.2
    alt=top+(bottom-top)*x*x*(3-2*x)+length*x*y*(start*y-end*x)
    climb=t===catchTime?0:6*x*y*(bottom-top)/length+start*y*(1-3*x)+end*x*(3*x-2)
    const lateral=(climb/a.climb)**2
    speed=Math.hypot(climb,Math.sqrt(a.speed*a.speed-a.climb*a.climb)*lateral)
    inertial=b.inertial+(a.inertial-b.inertial)*lateral
    // Freeze the incoming course as horizontal motion vanishes.
    const prev=samples[i-1],dir=tangents[i-1]
    dLat=3*(a.lat-prev.lat)/(a.t-prev.t)-dir.lat
    dLon=3*(a.lon-prev.lon)/(a.t-prev.t)-dir.lon
  }
  const scale=scales(lat,alt)
  const heading=Math.atan2(dLon*scale.east,dLat*scale.north)
  let node=0
  while(node<nodes.length-2&&t>=nodes[node+1])node++
  const period=nodes[node+1]-nodes[node]
  const lap=t<insertion?0:1+Math.floor(node+(t-nodes[node])/period-initialPhase)
  return {lat,lon:lon-360*Math.floor((lon+180)/360),alt,speed,inertial,climb,
    heading:heading<0?heading+2*Math.PI:heading,lap,period}
}
