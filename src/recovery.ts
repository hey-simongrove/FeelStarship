import { type Matrix4, type Object3D, Quaternion, type Vector2, Vector3 } from 'three'
import { smooth } from './terrain'
import { V3, type Vehicle } from './vehicle'

export const PIN = {booster:V3.boosterPin, ship:V3.shipPin}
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

// The two components encode an axis-angle vector in the local XZ plane.
// Each SL bell and its exhaust rotate about the same stationary thrust joint.
const axis=new Vector3(),tilt=new Quaternion(),pivot=new Vector3()
export function boosterTilt(gimbal:Vector2,out:Quaternion){
  const angle=gimbal.length()
  return angle?out.setFromAxisAngle(axis.set(gimbal.x/angle,0,gimbal.y/angle),angle):out.identity()
}
export function boosterGimbalPose(gimbal:Vector2,pose:Matrix4,x=0,z=0){
  boosterTilt(gimbal,tilt)
  pivot.set(x,1.6,z).applyQuaternion(tilt)
  return pose.makeRotationFromQuaternion(tilt).setPosition(x-pivot.x,1.6-pivot.y,z-pivot.z)
}

// Cubic Hermite segments share both altitude and slope at each boundary.
function arc(t:number, duration:number, from:number, to:number, v0:number, v1:number){
  const u=Math.min(1,Math.max(0,t/duration))
  return from+(to-from)*u*u*(3-2*u)+duration*u*(1-u)*(v0*(1-u)-v1*u)
}

// Compress the long hypersonic glide into the first part of the replay.
// Integrate a smooth 20x -> 1x playback ramp from 13 to 16 s. The low
// altitude descent, flip, and catch run in real time.
export function entrySeconds(time:number){
  const u=Math.min(1,Math.max(0,(time-13)/3))
  return time+19*(Math.min(time,13)+3*u*(1-u*u+.5*u*u*u))
}

// Relative convective heating, scaled for this trajectory. The square
// root of density grows with descent while the speed term collapses.
export function entryHeating(altitude:number,speed:number){
  const flux=Math.exp((45000-altitude)/14400)*(speed/4600)**3
  return smooth(.27,1.03,flux)
}

export function shipApproach(time:number, target:number, p:Vector3, q:Quaternion, flaps:number[],vehicle:Vehicle=V3){
  const t=time-FLIP_AT
  const glide=smooth(3,13,time)
  const flip=smooth(.55,4.8,t), upright=smooth(4.8,6.8,t)
  const pitch=(65+20*glide+2*Math.sin(time*1.74)*(1-smooth(19,24,time)))*(1-flip)-8*(flip-upright)
  const roll=(19-15*glide)*Math.sin(time*1.18)*(1-smooth(19,24,time))
  q.setFromAxisAngle(xAxis,pitch*DEG).multiply(bank.setFromAxisAngle(yAxis,roll*DEG))
  const fold=smooth(0,1.25,t)
  // Open the forward pair as the ship centres. Both shoes must be level
  // before the chopsticks start their inward sweep at 15 m clearance.
  const forward=65*(1-smooth(9,13.5,t))
  const brake=37-22*smooth(10,16,time)
  for(let i=0;i<4;i++){
    const side=i%2? -1:1, fore=i<2?1:-1
    const trim=fore*6*Math.sin(time*2.1)+side*roll*.58+fore*side*4*Math.cos(time*2.7)
    flaps[i]=(brake+trim)*(1-fold)+(i<2?forward:15)*fold
  }

  // Fly the centre of mass through the flip. The skirt sweeps around it.
  const pivot=vehicle.id==='V4'?35:26
  const entry=(vehicle.id==='V4'?600:580)+pivot*Math.cos(85*DEG)
  const end=target+pivot
  const s=entrySeconds(time)
  const y=time<8?arc(s,160,89500,45500,-170,-350)
    :time<13?arc(s-160,100,45500,5500,-350,-210)
    :time<16?arc(s-260,31.5,5500,entry+600,-210,-75)
    :t<0?entry-75*t
    :t<10?arc(t,10,entry,end+78,-75,-20)
    :t<14?arc(t-10,4,end+78,end+15,-20,-8.4)
    :t<17?arc(t-14,3,end+15,end+2,-8.4,-2.5)
    :arc(t-17,1,end+2,end,-2.5,-1.2)
  const lateral=1-smooth(11,FLIP_AT+9,time)
  // Bleed off the along-track velocity before the broadside descent.
  const downrange=time<8?arc(s,160,-1290500,-250500,7600,4800)
    :time<13?arc(s-160,100,-250500,-2100,4800,180)
    :time<16?arc(s-260,31.5,-2100,0,180,0):0
  const z=CATCH_Z+85*(1-smooth(-4,10,t))+310*lateral+downrange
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
