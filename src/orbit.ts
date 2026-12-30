import { MathUtils, Quaternion, Vector3 } from 'three'
import type { Mission } from './flight'
import { CATCH_Z, DEG, entryHeating, FLIP_AT } from './recovery'
import { surfaceHeight } from './surfaceHeight'
import { smooth } from './terrain'
import { trackAt } from './track'

// SpaceX's approximate Flight 15 event times, seconds after 2026-11-13
// 22:47:36 UTC. https://www.spacex.com/launches/starship-flight-15/
// Positions come from the archive. Attitudes and the untracked booster
// motion are reconstructions constrained by these events.
export const events={
  maxQ:58,meco:139,stage:141,boostback:146,cutoff:489,insertion:1570,orbit:1590,
  deploy:2101,deployed:4660,deorbit:77757,shutdown:77767,entry:79846,
  transonic:80974,subsonic:81013,landing:81136,flip:81138,catch:81154,
}
export function orbitalPhase(t:number){
  const e=events
  if(t<9)return 'LIFTOFF'
  if(t<e.meco)return Math.abs(t-e.maxQ)<2?'MAX Q':'ASCENT'
  if(t<e.stage+4)return 'HOT STAGING'
  if(t<e.cutoff)return 'SHIP ASCENT'
  if(t<e.insertion)return 'COAST'
  if(t<e.orbit)return 'INSERTION'
  if(t>=e.deploy&&t<e.deployed)return 'PAYLOAD DEPLOY'
  if(t<e.deorbit)return 'IN ORBIT'
  if(t<e.shutdown)return 'DEORBIT'
  if(t<e.entry)return 'DESCENT'
  if(t<e.landing)return t<e.transonic?'ATMOSPHERIC ENTRY':'BELLY FLOP'
  return t<e.flip+5?'FLIP':'LANDING BURN'
}
export function shipEngines(t:number,engines:number){
  const e=events
  if(t>=e.stage&&t<e.cutoff)return engines
  if(t>=e.insertion&&t<e.orbit||t>=e.deorbit&&t<e.shutdown)return 1
  if(t<e.landing||t>=e.catch)return 0
  return t<e.landing+10?3:t<e.landing+17?2:1
}

const up=new Vector3(0,1,0),xAxis=new Vector3(1,0,0)
const axis=new Vector3(),joint=new Quaternion()
const origin=trackAt(0),ground=surfaceHeight(0)
const arrival=trackAt(events.catch),landingGround=surfaceHeight(events.catch)
const lerp=MathUtils.lerp
export const shipReference=(height:number)=>origin.alt-ground-20-height
const staging=trackAt(events.stage),exit=trackAt(events.stage+24)
function direction(s:typeof staging){
  const tilt=Math.acos(s.climb/s.speed)
  return new Quaternion().setFromAxisAngle(up,Math.PI-s.heading).multiply(joint.setFromAxisAngle(xAxis,tilt))
}
const stagePose=direction(staging)
const stageAxis=up.clone().applyQuaternion(stagePose)
const downrange=stageAxis.clone().setY(0).normalize()
const exitAxis=up.clone().applyQuaternion(direction(exit))
// Integral of a smoothstep throttle ramp. The startup rings reach full
// power in sequence, so the mass at T+0 already reflects that impulse.
function integratedRamp(start:number,end:number,t:number){
  const u=MathUtils.clamp((t-start)/(end-start),0,1)
  return (end-start)*u**3*(1-.5*u)+Math.max(0,t-end)
}
const startupSeconds=(3*2.25+10*1.94+20*1.02)/33

// Track Super Heavy for the first 24 s after separation. Rotate around its
// own mass centre, with a short straight release before turning back toward
// the Gulf. Its opposite ends describe arcs on either side of that centre.
function booster(m:Mission,reference:number){
  const age=Math.min(m.stageTime,24)
  const turn=smooth(.48,5.65,age)
  const burn=Math.max(0,age-(events.boostback-events.stage))
  const h=m.vehicle.boosterHeight,pivot=h*.4
  const angle=-turn*(Math.acos(staging.climb/staging.speed)+1.37)
  m.attitude.copy(stagePose).multiply(joint.setFromAxisAngle(xAxis,angle))
  if(age<24){
    m.position.copy(m.upper)
    m.velocity.copy(m.upperVelocity)
  }else{
    // Retain the last observed pose even on a direct seek past staging.
    m.position.set(0,exit.alt,0).addScaledVector(exitAxis,-reference)
    const speed=Math.sqrt(exit.speed**2-exit.climb**2)
    m.velocity.set(speed*Math.sin(exit.heading),exit.climb,-speed*Math.cos(exit.heading))
  }
  m.position.addScaledVector(stageAxis,-(h-pivot+age*(3+3*age)))
    .addScaledVector(downrange,-16*burn*burn)
    .addScaledVector(axis.copy(up).applyQuaternion(m.attitude),-pivot)
  m.velocity.addScaledVector(stageAxis,-(3+6*age)).addScaledVector(downrange,-32*burn)
}

// The ship uses local +Y toward the nose and +Z on the windward shield.
// The scene's moving east/up/south frame follows the archived subpoint.
export function sampleFlight(m:Mission,t:number){
  const e=events,s=m.track=trackAt(t),spec=m.vehicle
  const h=s.alt,elapsed=t-e.stage
  const heading=s.heading
  const horizontal=Math.sqrt(Math.max(0,s.speed*s.speed-s.climb*s.climb))
  const headingTilt=Math.atan2(horizontal,s.climb)
  const entry=smooth(e.entry-195,e.entry,t)
  const approach=smooth(e.subsonic,81124,t)
  // Account for Earth rotation when aligning the ascent, insertion and
  // retrograde burns in orbit. Entry attitude follows the air-relative flow.
  const spin=(6378137+h)*7.292115e-5*Math.cos(s.lat*DEG)
  const east=horizontal*Math.sin(heading),south=-horizontal*Math.cos(heading)
  const space=smooth(450,540,t)*(1-entry)
  const retro=smooth(e.deorbit-125,e.deorbit-18,t)-smooth(e.shutdown+16,e.shutdown+150,t)
  const yaw=Math.atan2(east+spin*space,south)*smooth(7,55,t)*(1-approach)+retro*Math.PI
  const bank=.58*Math.sin((t-e.entry)*.009)*smooth(e.entry,80090,t)*(1-approach)
  const roll=.42*Math.sin(t*.00093)*smooth(510,690,t)*(1-smooth(e.deorbit-160,e.deorbit-30,t))+bank
  const inOrbit=Math.atan2(Math.hypot(east+spin,south),s.climb)
  const glide=lerp(headingTilt-39*DEG,85*DEG,smooth(80880,e.subsonic,t))
  const prograde=lerp(headingTilt*smooth(6,37,t),lerp(inOrbit,Math.PI-inOrbit,retro),space)
  let pitch=lerp(prograde,glide,entry)
  const braking=smooth(e.flip,e.flip+4.25,t),upright=smooth(e.flip+4.25,e.flip+6.25,t)
  pitch=pitch*(1-braking)-6*DEG*(braking-upright)

  m.clock=t
  m.mode='flight'
  m.shipReturn=t>=e.landing-FLIP_AT
  m.separated=elapsed>=0
  m.stageTime=Math.max(0,elapsed)
  m.returnTime=m.shipReturn?FLIP_AT+t-e.landing:Math.max(0,t-e.entry)
  m.pitch=pitch/DEG
  m.upperAttitude.setFromAxisAngle(up,yaw).multiply(joint.setFromAxisAngle(xAxis,pitch))
    .multiply(joint.setFromAxisAngle(up,roll))
  m.upperVelocity.set(east,s.climb,south)

  // Fit the telemetry reference to the launch mount and the high catch
  // rails. The reference stays inside the ship before and after staging.
  // During the flip the skirt swings about it; the measured height is fixed.
  const offset=smooth(13500,3500,h)
  const align=smooth(81120,e.landing,t)
  const launchReference=shipReference(spec.boosterHeight)
  const catchReference=arrival.alt-landingGround-m.targetRail+spec.shipPin
  const reference=lerp(launchReference,catchReference,smooth(81112,81131,t))
  const x=(s.lon-origin.lon)*100130*offset
  const z=(origin.lat-s.lat)*110780*offset
  // Stand off by one pivot length while broadside to clear the tower
  // during the tail sweep, then translate into the open arms.
  const standOff=catchReference*(1-smooth(e.flip,e.landing+10,t))
  m.upper.set(lerp(x,0,align),h-offset*lerp(ground,landingGround,approach),lerp(z,CATCH_Z+standOff,align))
    .addScaledVector(axis.copy(up).applyQuaternion(m.upperAttitude),-reference)
  if(!m.separated){
    m.attitude.copy(m.upperAttitude)
    m.position.copy(m.upper).addScaledVector(axis,-spec.boosterHeight)
    m.velocity.copy(m.upperVelocity)
  }else booster(m,launchReference)

  m.skinHeat=entry*entryHeating(h,s.speed)
  const fold=smooth(e.landing,e.flip+1,t)
  const forward=65*(1-smooth(e.landing+9,e.landing+13.5,t))
  const trim=entry*(16+24*smooth(78000,42000,h))
  for(let i=0;i<4;i++)m.flaps[i]=lerp(trim+(i%2?-1:1)*bank*13,i<2?forward:15,fold)
  m.gimbal=15*DEG*(smooth(e.landing,e.flip,t)-2*smooth(e.flip+.3,e.flip+1.8,t)+upright)

  // Deluge ends at 95 m of rise (T+6.95 s on this track). Calculate the
  // runoff and burn state directly so scrubbing and playback agree.
  m.wet=MathUtils.clamp(1-.19*Math.max(0,t-6.95),0,1)
  m.engines=t<e.meco?33:t<e.boostback?3:elapsed<24?32:0
  const boost=MathUtils.clamp(t-e.boostback,0,24+e.stage-e.boostback)
  const dip=.13*(integratedRamp(44,56,t)-integratedRamp(60,75,t))
  const seconds=startupSeconds+Math.min(t,e.meco)-dip+MathUtils.clamp(t-e.meco,0,e.boostback-e.meco)*3/33+boost*.75*32/33
  const flow=spec.id==='V4'?26:spec.thrustMN*1000/(350*9.80665)
  m.thrust=spec.thrustMN*(m.engines/33)*(t>=e.boostback?.75:1-.13*(smooth(44,56,t)-smooth(60,75,t)))
  m.fuel=Math.max(0,spec.fuelTonnes-seconds*flow-(m.separated?spec.upperFuelTonnes:0))
  const reserve=55-11*smooth(e.insertion,e.orbit,t)-5.5*smooth(e.deorbit,e.shutdown,t)
  m.upperFuel=reserve+(spec.upperFuelTonnes-55)*(1-MathUtils.clamp(elapsed/(e.cutoff-e.stage),0,1))
  if(m.shipReturn){
    m.engines=shipEngines(t,spec.upperEngines)
    m.thrust=m.engines*1.84
    const duration=Math.max(0,t-e.landing)
    const engineSeconds=3*duration-Math.max(0,duration-10)-Math.max(0,duration-17)
    m.upperFuel-=engineSeconds*1.84e3/(350*9.80665)
    if(t>=e.catch){
      m.upper.set(0,m.targetRail-m.pin,CATCH_Z)
      m.upperVelocity.set(0,0,0)
      m.upperAttitude.identity()
      m.mode='caught'
      m.rate=1
    }
  }
}
