import { type Object3D, Quaternion, Vector3 } from 'three'
import { smooth } from './terrain'

export const PIN = {booster:60.2, ship:39.5}
export const CATCH_Z=-4.5
export const BEARING_HEIGHT=1.94
export const STATIC_COMPRESSION=.35
export const STAND={y:6,z:17.5}
export const FLIP_AT=24
export const DEG=Math.PI/180
const xAxis=new Vector3(1,0,0), yAxis=new Vector3(0,1,0)
const bank=new Quaternion()

// The sea-level bells and their plumes share one thrust pivot above the lips.
export function gimbalEngines(group:Object3D,angle:number){
  group.rotation.x=angle
  group.position.set(0,1.6*(1-Math.cos(angle)),-1.6*Math.sin(angle))
}

// Cubic Hermite segments share both altitude and slope at each boundary.
function arc(t:number, duration:number, from:number, to:number, v0:number, v1:number){
  const u=Math.min(1,Math.max(0,t/duration))
  return from+(to-from)*u*u*(3-2*u)+duration*u*(1-u)*(v0*(1-u)-v1*u)
}

export function shipApproach(time:number, target:number, p:Vector3, q:Quaternion, flaps:number[]){
  const t=time-FLIP_AT
  const glide=smooth(3,13,time)
  const flip=smooth(.55,4.8,t), upright=smooth(4.8,6.8,t)
  const pitch=(65+20*glide+2*Math.sin(time*1.74)*(1-smooth(19,24,time)))*(1-flip)-8*(flip-upright)
  const roll=(19-15*glide)*Math.sin(time*1.18)*(1-smooth(19,24,time))
  q.setFromAxisAngle(xAxis,pitch*DEG).multiply(bank.setFromAxisAngle(yAxis,roll*DEG))
  const fold=smooth(0,1.25,t)
  for(let i=0;i<4;i++){
    const side=i%2? -1:1, fore=i<2?1:-1
    const trim=fore*6*Math.sin(time*2.1)+side*roll*.58+fore*side*4*Math.cos(time*2.7)
    flaps[i]=(37+trim)*(1-fold)+(i<2?65:15)*fold
  }

  // Fly the centre of mass through the flip. The skirt sweeps around it.
  const pivot=26
  const entry=580+pivot*Math.cos(85*DEG)
  const end=target+pivot
  const y=time<3?arc(time,3,6200,5000,-340,-460)
    :time<11?arc(time-3,8,5000,2200,-460,-235)
    :time<16?arc(time-11,5,2200,entry+600,-235,-75)
    :t<0?entry-75*t
    :t<10?arc(t,10,entry,end+78,-75,-20)
    :t<14?arc(t-10,4,end+78,end+15,-20,-8.4)
    :t<17?arc(t-14,3,end+15,end+2,-8.4,-2.5)
    :arc(t-17,1,end+2,end,-2.5,-1.2)
  const lateral=1-smooth(11,FLIP_AT+9,time)
  const z=CATCH_Z+85*(1-smooth(-4,10,t))+310*lateral
  p.set(0,-pivot,0).applyQuaternion(q)
  p.x+=lateral*(155+24*Math.sin(time*.52))
  p.y+=y
  p.z+=z
  return pitch
}

// Peak travel at 0.4s, damped rebound to the static load by 1.4s.
export function compression(t:number,ship:boolean){
  const peak=ship?.6:.8
  if(t<.4)return arc(t,.4,0,peak,1.2,0)
  const u=t-.4
  const decay=4,frequency=6.5
  const response=Math.cos(u*frequency)+decay/frequency*Math.sin(u*frequency)
  return STATIC_COMPRESSION+(peak-STATIC_COMPRESSION)*response*Math.exp(-decay*u)*(1-smooth(.8,1,u))
}

// Trapezoidal speed profile, including one second to start and stop.
export function travel(t:number, distance:number, speed:number){
  const cruise=distance/speed
  if(t<=0)return 0
  if(t<1)return speed*t*t/2
  if(t<cruise)return speed*(t-.5)
  return distance-speed*Math.max(0,cruise+1-t)**2/2
}
