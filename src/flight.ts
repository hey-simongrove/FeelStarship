import { Quaternion, Vector2, Vector3 } from 'three'
import { STATIC_COMPRESSION, CATCH_Z, boosterTilt, compression, DEG, entryHeating, entrySeconds, FLIP_AT, shipApproach, STAND, travel } from './recovery'
import { smooth } from './terrain'
import { V3, type Vehicle } from './vehicle'
import { events, orbitalPhase, sampleFlight, shipEngines } from './orbit'
import { trackAt } from './track'

const G=9.80665
const launchHeight=trackAt(0).alt
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x))
const up=new Vector3(0,1,0)
const tmp=new Vector3(),torque=new Vector3(),dq=new Quaternion()
export const COUNTDOWN_SECONDS=V3.countdown
export const BOOSTER_THRUST_MN=V3.thrustMN
export const STAGING_ALTITUDE=1500
export function ignitionLevels(t:number,levels:Vector3){
  return levels.set(smooth(-2.5,-2,t),smooth(-2.2,-1.68,t),smooth(-1.8,-.24,t))
}
export type FlightMode='idle'|'count'|'flight'|'return'|'caught'|'lowering'|'parked'
export class Mission {
  constructor(readonly vehicle:Vehicle=V3,public orbital=false){
    this.clock=-vehicle.countdown
    this.fuel=vehicle.fuelTonnes
    this.upperFuel=vehicle.upperFuelTonnes
    this.upper=new Vector3(0,this.interfaceY,0)
    this.com=this.initialCom
  }
  mode:FlightMode='idle'
  track=trackAt(0)
  rate=1
  get orbitalFlight(){return this.orbital&&this.mode==='flight'}
  get followingShip(){return this.shipReturn||this.orbitalFlight&&this.separated}
  clock:number
  returnTime=0
  caughtTime=0
  manualWater=false
  wet=0
  engines=0
  thrust=0
  fuel:number
  com:number
  position=new Vector3(0,20,0)
  velocity=new Vector3()
  attitude=new Quaternion()
  omega=new Vector3()
  separated=false
  stageTime=0
  upperFuel:number
  upper:Vector3
  upperVelocity=new Vector3()
  upperAttitude=new Quaternion()
  shipReturn=false
  boosterParked=false
  skinHeat=0
  flaps=[0,0,0,0]
  pitch=0
  gimbal=0
  boosterGimbal=new Vector2()
  boom:Vector3|null=null
  private closingTime=0
  private initialRail=0
  operationTime=0
  private speedIntegral=0
  private accum=0
  private clockError=0
  private terminal=false
  get countdown(){return this.terminal?30:this.vehicle.countdown}
  get delugeAt(){return this.terminal?-17:this.vehicle.delugeAt}
  get ignitionAt(){return this.terminal?-3:-2.5}
  private get block4(){return this.vehicle.id==='V4'}
  private get initialCom(){return this.block4?72:60}
  private get interfaceY(){return 20+this.vehicle.boosterHeight}
  get canCatch(){return !this.orbital&&this.mode==='flight' && this.altitude>=STAGING_ALTITUDE}
  get canShip(){return !this.orbital&&this.mode==='idle'||this.canCatch||this.mode==='parked'&&!this.shipReturn}
  get recovering(){return this.mode==='return'||this.mode==='caught'||this.mode==='lowering'||this.mode==='parked'}
  get body(){return this.followingShip?this.upper:this.position}
  get motion(){return this.followingShip?this.upperVelocity:this.velocity}
  get orientation(){return this.followingShip?this.upperAttitude:this.attitude}
  get pin(){return this.shipReturn?this.vehicle.shipPin:this.vehicle.boosterPin}
  private get highRail(){return this.block4?162:136}
  get targetRail(){
    if(!this.shipReturn)return this.block4?100:92
    return this.orbital||this.boosterParked?this.highRail:this.block4?102:85
  }
  get pinGap(){return this.body.y+this.pin*(1-2*(this.orientation.x**2+this.orientation.z**2))-this.railY}
  get settle(){return this.shipReturn?10:this.block4?8:15}
  get canLower(){return this.mode==='caught'&&this.caughtTime+1e-8>=this.settle}
  // The main control follows the full two-stage recovery. The individual
  // console controls can also initiate a solo ship return.
  get primaryAction(){
    switch(this.mode){
      case 'idle':return 'launch'
      case 'count':return 'abort'
      case 'flight':return this.canCatch?'booster':null
      case 'caught':return !this.canLower?null:this.shipReturn&&!this.transfer?'restack':'lower'
      case 'parked':return this.shipReturn?'reset':'ship'
      default:return null
    }
  }
  get transfer(){return this.shipReturn&&!this.boosterParked}
  get flipTime(){return this.returnTime-FLIP_AT}
  get heating(){
    if(this.orbitalFlight)return this.skinHeat
    return this.shipReturn&&this.mode==='return'?entryHeating(this.upper.y,this.upperVelocity.length()):0
  }
  get upperAscent(){return this.separated&&this.mode==='flight'}
  get upperEngines(){
    if(this.orbitalFlight)return shipEngines(this.clock,this.vehicle.upperEngines)
    return this.shipReturn?this.engines:this.upperAscent&&this.upperFuel>0?this.vehicle.upperEngines:0
  }
  private get orbitalThrust(){return this.block4?27:15.8}
  get upperThrust(){return this.orbitalFlight&&this.upperEngines===1?1.84:this.shipReturn?this.thrust:this.upperEngines?this.orbitalThrust:0}
  get clearance(){
    const base=this.transfer&&this.sled>11?STAND.y:this.shipReturn&&this.boosterParked?this.interfaceY:20
    return this.body.y-base
  }
  get altitude(){return this.orbitalFlight?this.track.alt-launchHeight:this.body.y-20}
  get elapsed(){return this.clock}
  get active(){return this.mode!=='idle'&&this.mode!=='caught'&&this.mode!=='parked'}
  get phase(){
    if(this.orbitalFlight)return orbitalPhase(this.clock)
    if(this.mode==='idle')return this.manualWater?'DELUGE ACTIVE':'STANDBY'
    if(this.mode==='parked')return !this.shipReturn?'BOOSTER SECURED':this.transfer?'SHIP SECURED':'RESTACK COMPLETE'
    if(this.mode==='lowering')return this.shipReturn&&!this.transfer?'RESTACKING':'LOWERING'
    if(this.mode==='caught')return this.shipReturn?'SHIP CAUGHT':'BOOSTER CAUGHT'
    if(this.mode==='return'&&this.shipReturn){
      const t=this.flipTime+1e-9
      return this.returnTime+1e-9<3?'DEORBIT':this.returnTime+1e-9<13?'PLASMA ENTRY':t<0?'BELLY FLOP':t<6.8?'FLIP':t<10?'SHIP BRAKING':t<17?'SHIP ALIGN':'SINGLE ENGINE'
    }
    if(this.mode==='return')return this.engines===3?'FINAL APPROACH':this.engines?'LANDING BURN':'REENTRY'
    if(this.canCatch)return 'CATCH READY'
    if(this.clock>=0)return this.altitude<120?'LIFTOFF':'ASCENT'
    return this.clock+1e-9>=this.ignitionAt?'IGNITION':this.clock+1e-9>=this.delugeAt?'DELUGE':'COUNTDOWN'
  }
  get water(){
    return this.mode==='idle'?this.manualWater:this.mode==='count'?(this.manualWater||this.clock+1e-9>=this.delugeAt):this.mode==='flight'&&!this.separated&&this.altitude<95
  }
  get bridge(){return smooth(-this.countdown,this.delugeAt,this.clock)}
  get sqd(){return smooth(this.block4?0:-.25,.92,this.clock)}
  private get destination(){return !this.shipReturn?20:this.transfer?STAND.y:this.interfaceY}
  private get drop(){return this.targetRail-STATIC_COMPRESSION-this.pin-this.destination}
  private get speed(){return this.transfer?(this.orbital?1.65:1.6):.8}
  private get alignTime(){return this.transfer?12:4}
  private get released(){return this.operationTime-this.alignTime-this.drop/this.speed-1}
  get clamps(){
    if(this.boosterParked)return 0
    if(!this.shipReturn&&this.mode==='lowering')return 1-smooth(0,1,this.released)
    return smooth(this.block4?0:-.02,.31,this.clock)
  }
  get spread(){
    if(this.orbitalFlight&&this.shipReturn)return 32*(1-smooth(events.catch-3.1,events.catch,this.clock))
    if(!this.recovering)return 1+smooth(this.terminal&&this.block4?-9:-4.5,-2.5,this.clock)*31
    if(this.mode==='return')return 32*(1-smooth(0,this.shipReturn?3.1:4.3,this.closingTime))
    return 32*smooth(2,5.1,this.released)
  }
  get armsY(){
    if(!this.recovering){
      const standby=this.block4?100:80
      if(this.orbitalFlight&&this.clock>events.entry){
        return standby+(this.highRail-standby)*smooth(events.entry,events.entry+85,this.clock)
      }
      return standby+(this.vehicle.idleRail-standby)*(1-smooth(3,22,this.clock))
    }
    if(this.mode==='return')return this.initialRail+(this.targetRail-this.initialRail)*smooth(0,this.shipReturn?15:6,this.returnTime)
    return this.targetRail-travel(this.operationTime-this.alignTime,this.drop,this.speed)-.95*smooth(1,2,this.released)
  }
  get damper(){return compression(this.caughtTime,this.shipReturn)*(1-smooth(1,2,this.released))}
  get railY(){return this.armsY-this.damper}
  get sled(){
    if(this.orbitalFlight&&this.shipReturn)return CATCH_Z*smooth(events.landing-24,events.landing-10,this.clock)
    if(!this.recovering)return 0
    if(this.mode==='return')return CATCH_Z*smooth(0,5,this.returnTime)
    return CATCH_Z+((this.transfer?STAND.z:0)-CATCH_Z)*smooth(0,this.alignTime,this.operationTime)
  }
  get pusher(){return smooth(.45,1.45,this.caughtTime)*(1-smooth(0,1,this.released))}
  launch(countdown=this.vehicle.countdown){
    if(this.mode!=='idle')return
    this.terminal=this.orbital&&countdown===30
    this.clock=-this.countdown
    this.mode='count'
  }
  reset(){Object.assign(this,new Mission(this.vehicle,this.orbital))}
  seek(met:number){
    if(!this.orbital||!Number.isFinite(met))return
    const countdown=met===-30?30:this.countdown
    this.reset()
    if(met<0){
      this.launch(countdown)
      this.update(Math.max(0,this.countdown+met))
      return
    }
    const t=Math.min(met,events.catch)
    sampleFlight(this,t)
  }
  private replay(dt:number){
    if(this.rate===0)return
    // Consume only the fast part of a frame at the requested rate. Carry
    // the remaining wall time across the real-time finale and tower contact.
    const slow=events.approach
    const fastTime=this.rate>1?Math.max(0,(slow-this.clock)/this.rate):Infinity
    if(dt>=fastTime){
      this.clock=Math.max(slow,this.clock)
      dt-=fastTime
      this.clockError=0
      this.rate=1
    }
    // Preserve sub-frame time after tens of thousands of seconds of flight.
    const elapsed=dt*this.rate-this.clockError
    const t=this.clock+elapsed
    this.clockError=(t-this.clock)-elapsed
    sampleFlight(this,Math.min(t,events.catch))
    if(t>events.catch)this.update(t-events.catch)
  }
  recover(ship=false){
    if(!(ship?this.canShip:this.canCatch))return
    this.initialRail=this.armsY
    this.separate()
    if(this.mode==='idle'){this.clock=30;this.manualWater=false}
    this.shipReturn=ship
    this.mode='return'
    this.closingTime=this.caughtTime=this.returnTime=this.operationTime=0
    this.boom=null
    this.thrust=this.engines=0
    if(ship){
      this.upperFuel=26
      this.shipDescent(0)
      return
    }
    this.fuel=106
    if(this.block4)this.position.set(130,1500,40)
    else this.position.set(120,2800,35)
    this.velocity.set(0,-368,0)
    this.attitude.setFromAxisAngle(tmp.set(0,0,1),.105)
    this.omega.set(0,0,0)
  }
  lower(){
    if(this.canLower)this.mode='lowering'
  }
  private separate(){
    if(this.separated)return
    this.separated=true
    this.upperVelocity.copy(this.velocity).addScaledVector(up,4)
    this.upperAttitude.copy(this.attitude)
  }
  update(dt:number){
    if(this.orbitalFlight)return this.replay(dt)
    this.accum+=dt
    const h=1/120
    // Frame boundaries can leave a full step a few ulps short at T+0.
    while(this.accum+1e-10>=h){
      this.accum-=h
      this.wet=clamp(this.wet+(this.water?1.3:-.19)*h,0,1)
      if(this.mode==='idle')continue
      this.clock+=h
      if(this.mode==='count'){
        const t=this.clock+1e-9
        this.engines=t>=-1.8?33:t>=-2.2?13:t>=-2.5?3:0
        const rings=ignitionLevels(t,tmp)
        this.thrust=this.vehicle.thrustMN*(3*rings.x+10*rings.y+20*rings.z)/33
        this.consume(h)
        if(t>=0){this.clock=0;this.mode='flight'}
      }
      if(this.orbitalFlight){
        const remaining=this.accum>1e-10?this.accum:0
        this.accum=0
        this.replay(remaining)
        return
      }
      if(this.mode==='flight')this.ascent(h)
      if(this.mode==='return')this.approach(h)
      else if(this.mode==='caught'||this.mode==='lowering')this.suspended(h)
      if(this.shipReturn)continue
      if(this.separated){
        this.stageTime+=h
        if(this.upperFuel>0){
          const impulse=this.orbitalThrust*1000*h
          this.upperFuel=Math.max(0,this.upperFuel-impulse/(372*G))
          this.upperVelocity.addScaledVector(tmp.copy(up).applyQuaternion(this.upperAttitude),impulse/(120+this.upperFuel))
        }
        this.upperVelocity.y-=h*G
        this.upper.addScaledVector(this.upperVelocity,h)
      }else this.upper.copy(up).applyQuaternion(this.attitude).multiplyScalar(this.vehicle.boosterHeight).add(this.position)
    }
  }
  private consume(dt:number){
    const flow=this.block4?26*this.thrust/this.vehicle.thrustMN:this.thrust*1000/(350*G)
    this.fuel=Math.max(0,this.fuel-flow*dt)
  }
  private rotate(dt:number,pitch:number,roll:number){
    // Local attitude servo. Changing propellant distribution shifts the torque arm.
    const gain=(this.com/this.initialCom)*7
    torque.set(pitch,0,roll).multiplyScalar(gain).addScaledVector(this.omega,-5)
    this.omega.addScaledVector(torque,dt)
    const speed=this.omega.length()
    if(speed>1e-8)this.attitude.multiply(dq.setFromAxisAngle(tmp.copy(this.omega).divideScalar(speed),speed*dt)).normalize()
  }
  private ascent(dt:number){
    if(this.canCatch)this.separate()
    if(this.separated){
      this.thrust=this.engines=0
      // Continue the coast to apogee until the operator selects the re-entry scenario.
      this.velocity.y=Math.max(0,this.velocity.y-dt*G)
      this.velocity.x*=1-dt*.15
      this.velocity.z*=1-dt*.15
      this.position.addScaledVector(this.velocity,dt)
      return
    }
    this.consume(dt)
    const mass=1000*(this.vehicle.dryTonnes+this.fuel)
    this.com=this.initialCom+(this.block4?13:11)*(1-this.fuel/this.vehicle.fuelTonnes)
    const throttleLimit=this.block4?.065:.12
    this.thrust=this.vehicle.thrustMN*(1-throttleLimit*(1-smooth(1,9,this.clock)))
    const pitch=-.19*(this.block4?smooth(450,1970,this.position.y):smooth(400,1950,this.altitude))
    this.rotate(dt,pitch-2*this.attitude.x,-2*this.attitude.z)
    const rho=1.225*Math.exp(-this.altitude/8500)
    const drag=.5*rho*.39*63.62*this.velocity.length()
    const a=tmp.copy(up).applyQuaternion(this.attitude).multiplyScalar(this.thrust*1e6/mass).addScaledVector(this.velocity,-drag/mass)
    a.y-=G
    this.velocity.addScaledVector(a,dt)
    this.position.addScaledVector(this.velocity,dt)
  }
  private approach(dt:number){
    this.returnTime+=dt
    if(this.shipReturn)this.shipDescent(dt)
    else this.boosterDescent(dt)
    const p=this.body,v=this.motion
    if(!this.boom&&v.lengthSq()<343**2)this.boom=p.clone()
    // Track the support axis (booster pins or the two forward flap shoes).
    const pinCentre=tmp.set(0,this.pin,0).applyQuaternion(this.orientation).add(p)
    const lateral=Math.hypot(pinCentre.x,pinCentre.z-CATCH_Z)
    const ready=!this.shipReturn||(this.flaps[0]===0&&this.flaps[1]===0)
    if(ready&&this.pinGap<=(this.shipReturn?15:18)&&lateral<2.5)this.closingTime+=dt
    if(this.pinGap<=1e-7&&this.spread===0&&lateral<.2&&v.y<0&&v.y> -2){
      this.mode='caught'
      this.engines=this.thrust=this.gimbal=0
      this.boosterGimbal.set(0,0)
      this.suspended(0)
    }
  }

  private boosterDescent(dt:number){
    const p=this.position,v=this.velocity, mass=275000+this.fuel*1000
    const h=p.y-(this.targetRail-this.pin)
    // V4 starts its offset approach much lower. Steer on the fins during
    // the coast so the final three engines only need to trim the alignment.
    const gain=.48+.2*smooth(300,0,h)
    const ax=clamp((clamp(-p.x*gain,-14,14)-v.x)*1.35,-5,5)
    const az=clamp(((CATCH_Z-p.z)*gain-v.z)*1.35,-4,4)
    const coast=p.y>(this.block4?600:1500)
    if(coast){
      v.y+=dt*(this.block4?49:10)
    }else{
      const cutoff=this.block4?260-(this.targetRail-this.pin):250
      this.engines=h>cutoff?13:3
      // Outer loop: braking envelope at each engine transition. Inner loop:
      // track velocity with gravity and nominal deceleration feed-forward.
      const braking=h>cutoff?(this.block4?68:43.6):h>18?4.28:h>0?1:0
      const cutoffSpeedSq=this.block4?37.44+2*4.28*(cutoff-18):45**2
      const rate=Math.sqrt(h>cutoff?cutoffSpeedSq+2*braking*(h-cutoff):h>18?37.44+2*braking*(h-18):1.44+2*Math.max(0,h))
      const error=-rate-v.y
      this.speedIntegral=clamp(this.speedIntegral+error*dt,-3,3)
      const ay=G+braking+error*3.8+.13*this.speedIntegral
      if(this.block4){
        // Project the guidance vector into the engine frame, limit the
        // gimbal cone and preserve vertical authority during lateral trim.
        tmp.set(ax,ay,az).applyQuaternion(dq.copy(this.attitude).conjugate())
        const angle=Math.min(15*DEG,Math.atan2(Math.hypot(tmp.x,tmp.z),tmp.y))
        this.boosterGimbal.set(tmp.z,-tmp.x).setLength(angle)
        tmp.copy(up).applyQuaternion(boosterTilt(this.boosterGimbal,dq)).applyQuaternion(this.attitude)
        this.thrust=clamp(ay*mass/Math.max(.1,tmp.y)/1e6,0,this.engines*3)
        v.addScaledVector(tmp,dt*this.thrust*1e6/mass)
        v.y-=G*dt
      }else{
        const force=clamp(ay*mass,0,this.engines*2452000)
        this.thrust=force/1e6
        v.y+=dt*(force/mass-G)
      }
      this.consume(dt)
    }
    if(this.block4||!coast){
      if(coast||!this.block4){v.x+=dt*ax;v.z+=dt*az}
      this.rotate(dt,az*.026-2*this.attitude.x,-ax*.026-2*this.attitude.z)
    }
    p.addScaledVector(v,dt)
  }

  private shipDescent(dt:number){
    const t=this.flipTime+1e-9
    tmp.copy(this.upper)
    this.pitch=shipApproach(this.returnTime,this.targetRail-this.pin,this.upper,this.upperAttitude,this.flaps,this.vehicle)
    if(dt){
      const elapsed=entrySeconds(this.returnTime)-entrySeconds(this.returnTime-dt)
      this.upperVelocity.subVectors(this.upper,tmp).divideScalar(elapsed)
    }else this.upperVelocity.set(0,-170,7600)
    // The tiles cool more slowly than the shocked gas around them.
    const heat=this.heating
    this.skinHeat+=(heat-this.skinHeat)*(1-Math.exp(-dt/(heat>this.skinHeat?.55:1.75)))
    this.engines=this.returnTime+1e-9<3?1:t<0?0:t<10?3:t<17?2:1
    this.gimbal=15*DEG*(smooth(0,.8,t)-2*smooth(2.3,3.8,t)+smooth(4.8,6.8,t))
    this.thrust=this.engines*(t<0?1.75:t<10?2.18:t<17?1.02:1.26)
    this.upperFuel=Math.max(0,this.upperFuel-this.thrust*1000*dt/(350*G))
  }

  private suspended(dt:number){
    this.caughtTime+=dt
    if(this.mode==='lowering')this.operationTime+=dt
    const t=this.caughtTime
    const length=this.shipReturn?20:this.block4?38:35
    const swing=(this.shipReturn?.008:.034)*Math.exp(-.45*t)*Math.sin(Math.sqrt(G/length)*t)*(1-smooth(6,8,t))
    this.pitch=swing/DEG
    this.orientation.setFromAxisAngle(tmp.set(1,0,0),swing)
    // Keep both bearings fixed in rail coordinates while the tail swings.
    const support=Math.max(this.destination+this.pin,this.railY)
    tmp.copy(this.body)
    this.body.set(0,support-this.pin*Math.cos(swing),this.sled-this.pin*Math.sin(swing))
    if(dt)this.motion.subVectors(this.body,tmp).divideScalar(dt)
    else this.motion.set(0,0,0)
    if(this.shipReturn)this.flaps[2]=this.flaps[3]=15+60*smooth(0,5,t)
    if(this.released>=5.1){
      this.mode='parked'
      if(!this.shipReturn)this.boosterParked=true
    }
  }
}
export function clockLabel(t:number,tenths=true){
  const n=Math.floor(Math.abs(t)*10+1e-6)
  if(n>=36000)return 'T'+(t>=0?'+':'−')+[Math.floor(n/36000),Math.floor(n/600)%60,Math.floor(n/10)%60].map(x=>String(x).padStart(2,'0')).join(':')
  return 'T'+(t>=0?'+':'−')+String(Math.floor(n/600)).padStart(2,'0')+':'+String(Math.floor(n/10)%60).padStart(2,'0')+(tenths?'.'+n%10:'')
}
