import { Euler, Vector3 } from 'three'
import { STAND } from './recovery'
import { cargo, shoreDistance, terrainHeight } from './terrain'
import { launchSite, padOffsetX, padOffsetZ, type LaunchSite } from './launchSite'
import { V3, type Vehicle } from './vehicle'

export const stops=launchSite(V3).stops
const bound=(v:number,a:number,b:number)=>Math.min(b,Math.max(a,v))
const approach=(a:number,b:number,s:number)=>a+bound(b-a,-s,s)
function rectangle(x:number,z:number,l:number,r:number,a:number,b:number){return x>=l && x<=r && z>=a && z<=b}
const columns=[[-6,-24.5],[-6,-12.5],[6,-24.5],[6,-12.5]]
function overlaps(x:number,z:number,cx:number,cz:number,halfX:number,halfZ:number){
  const dx=Math.max(0,Math.abs(x-cx)-halfX),dz=Math.max(0,Math.abs(z-cz)-halfZ)
  return dx*dx+dz*dz<.31*.31
}
export class Walker {
  private readonly site:LaunchSite
  readonly stops:number[]
  constructor(readonly vehicle:Vehicle=V3) {
    this.site=launchSite(vehicle)
    this.stops=this.site.stops
    this.deck=vehicle.deckY
  }
  transferStand=false
  feet=new Vector3()
  view=new Euler(0,0,0,'YXZ')
  keys=new Set<string>()
  vertical=0
  grounded=true
  stride=0
  moving=0
  landing=0
  elevator=0
  target=0
  liftSpeed=0
  riding=false
  hatch=0
  hatchTarget=0
  door=0
  doorTarget=0
  ladder=false
  private nextStep=2.7
  private jumpHeld=false
  private deck:number
  dragX=0
  dragZ=0
  get inside(){
    const {x,y,z}=this.feet
    return y>this.vehicle.deckY-.9&&Math.hypot(x,z)<4.49
  }
  get inBunker(){
    const {x,z}=this.feet
    return Math.abs(x)<8.15&&Math.abs(z-this.vehicle.bunkerZ)<5.25
  }
  get inLift(){
    const {x,y,z}=this.feet
    return Math.abs(y-this.elevator)<.4&&rectangle(x,z,-4.64,-2.35,-16.15,-13.85)
  }
  get nearLift(){
    const {x,y,z}=this.feet
    return this.stops.some(h=>Math.abs(y-h)<.9)&& Math.hypot(x+2.15,z+13.86)<3.2
  }
  get nearDoor(){
    return Math.hypot(this.feet.x,this.feet.z-this.vehicle.bunkerZ-5)<3.25
  }
  get nearHatch(){
    return Math.hypot(this.feet.x,this.feet.z+4.46,this.feet.y-this.vehicle.bridgeY)<3.48
  }
  get nearLadder(){
    return this.inside&&Math.hypot(this.feet.x,this.feet.z)<1.42
  }
  get walkingSurface() {
    const {x,y,z}=this.feet
    if(this.inside)return 'hull'
    if(this.inBunker)return 'concrete'
    if(y>10||y<-.6||this.inLift)return 'grating'
    return Math.hypot(x,z)<85?'concrete':'sand'
  }
  place(eye:Vector3,at:Vector3){
    this.feet.copy(eye); this.feet.y-=1.7
    const d=at.clone().sub(eye).normalize()
    this.view.set(Math.asin(d.y),Math.atan2(-d.x,-d.z),0)
    this.vertical=this.stride=this.moving=this.landing=0
    this.ladder=this.riding=false
    const {deckY,deckSpacing}=this.vehicle
    this.deck=deckY+(this.inside?deckSpacing*bound(Math.round((this.feet.y-deckY)/deckSpacing),0,2):0)
    this.grounded=true
    this.nextStep=2.7
    this.clear()
  }
  // Crossing the service road changes the local origin. Carry movement and
  // held controls across, leaving doors, lifts and hatches at their own pad.
  walkFrom(from:Walker,offset:Vector3){
    this.feet.copy(from.feet).sub(offset)
    this.view.copy(from.view)
    this.vertical=from.vertical
    this.grounded=from.grounded
    this.stride=from.stride
    this.nextStep=from.nextStep
    this.moving=from.moving
    this.landing=from.landing
    this.jumpHeld=from.jumpHeld
    this.ladder=this.riding=false
    this.deck=this.vehicle.deckY
    this.keys=new Set(from.keys)
    this.dragX=from.dragX
    this.dragZ=from.dragZ
  }
  clear(){this.keys.clear();this.dragX=this.dragZ=0}
  turn(dx:number,dy:number){
    this.view.y-=dx*.00218
    this.view.x=bound(this.view.x-dy*.00218,-1.538,1.538)
  }
  call(){
    if(this.liftSpeed!==0)return
    this.target=this.stops.reduce((a,b)=>Math.abs(a-this.feet.y)<Math.abs(b-this.feet.y)?a:b)
    this.riding=false
  }
  ride(floor:number){
    if(!this.inLift||this.liftSpeed!==0)return
    this.target=this.stops[floor]
    this.riding=this.elevator!==this.target
  }
  mechanical(dt:number){
    this.hatch=approach(this.hatch,this.hatchTarget,dt*1.23)
    this.door=approach(this.door,this.doorTarget,dt*1.12)
    const gap=this.target-this.elevator
    if(gap===0)return false
    const v=Math.sign(gap)*Math.min(this.site.v4?10:8,Math.sqrt(Math.abs(gap)*14))
    this.liftSpeed=approach(this.liftSpeed,v,dt*7)
    this.elevator=approach(this.elevator,this.target,Math.abs(this.liftSpeed)*dt)
    if(this.riding){
      this.feet.y=this.elevator
      this.feet.x=approach(this.feet.x,-3.5,dt)
      this.feet.z=approach(this.feet.z,-15,dt)
    }
    if(this.elevator===this.target){
      this.liftSpeed=0;this.riding=false
      return true
    }
    return false
  }
  // Capsule sweeps are split by horizontal axis and substepped. Returning
  // -Infinity means no supporting floor, +Infinity means an impassable wall.
  floor(x:number,z:number,y:number,secured:boolean){
    const {bridgeY,roofY,bunkerY,bunkerZ}=this.vehicle
    const {stairIndex,stairY,flights,landings,trenchX,trenchZ}=this.site
    const rect=(l:number,r:number,a:number,b:number)=>rectangle(x,z,l,r,a,b)
    if(y>bridgeY-4 && !secured){
      if(y>roofY-2.6&&(rect(4,18.17,-15.09,-13.36)||rect(16.43,18.17,-14.7,11.25)||rect(2.32,18.17,9.55,11.25)))return roofY
      if(Math.hypot(x,z)<4.68&&z> -4.61){
        const ramp=bridgeY-(bridgeY-this.vehicle.deckY)*bound((z+4.4)/3,0,1)
        if(z< -3.54&&Math.abs(x)<.85&&y<bridgeY+2){
          if(this.hatch<.8&&z< -3.93)return Infinity
          return ramp
        }
        if(Math.hypot(x,z)>3.68)return Infinity
        if(y<bridgeY+1.5&&z< -1.4&&Math.abs(x)<1.04)return ramp
        return this.deck
      }
      if(y<bridgeY+2.2&&rect(-.91,.91,-13.1,-4.53)){
        return this.hatch<.8&&z> -4.86?Infinity:bridgeY
      }
    }
    if(rect(-5.53,5.53,-24.4,-12.62)){
      if(rect(-4.99,-2.16,-16.45,-13.58)){
        if(x< -4.35||z< -15.94||Math.abs(y-this.elevator)>.55||this.liftSpeed!==0)return Infinity
        return this.elevator
      }
      if(z<=-19.29&&z>=-22.98){
        if(Math.abs(x)>=2.57 && Math.abs(x)<4.45){
          const odd=x>0?1:0
          const k=bound(Math.round((stairIndex(y)-odd)/2)*2+odd,0,flights)
          return stairY(k)
        }
        if(Math.abs(x)<2.57){
          const lane=z< -21.1?0:1
          const t=.5+x*(lane===0?1:-1)/5.2
          const k=Math.round((stairIndex(y)-t-lane)*.5)*2+lane
          if(k>=0&&k<flights)return stairY(k+t)
        }
      }
      for(let i=1;i<this.stops.length;i++){
        const h=this.stops[i],k=landings[i],side=k%2?x:-x
        if(Math.abs(y-h)<2.06&&rectangle(side,z,2.58,4.45,-19.36,-17.05))return h+(stairY(k)-h)*(-17.05-z)/2.31
        if(y>=h-.36&&y<h+2.16&&z> -19.24)return h
      }
    }
    if(y>18&&y<22&&rect(-10.8,10.8,-11,10.8)&&Math.hypot(x,z)>5.05)return 20
    if(y>18&&y<22&&rect(-.91,.91,-12.7,-10.9))return 20
    if(y>10&&Math.hypot(x,z)<85)return -Infinity
    const bz=z-bunkerZ
    if(Math.abs(bz)<5.29&&Math.abs(x)<(this.site.v4?9.16:8.3)){
      if(bz>4.48&&Math.abs(x)<.92&&this.door>.81)return bunkerY
      if(Math.abs(x)>7.38||bz< -4.44||bz>4.51)return Infinity
      if(Math.abs(x)<6.83&&bz< -2.49)return Infinity
      return bunkerY
    }
    // The same east and west boundaries must apply on both sides of the road.
    const worldX=x+(this.site.v4?padOffsetX:0)
    const worldZ=z+(this.site.v4?padOffsetZ:0)
    if(worldX<padOffsetX-980||worldX>980||Math.abs(z)>980||shoreDistance(worldX,worldZ)>0)return Infinity
    if(this.transferStand&&Math.hypot(x,z-STAND.z)<5.3)return Infinity
    if(Math.abs(x)<trenchX&&Math.abs(z)<trenchZ){
      if(Math.abs(x)<8.7)return -1.27-.77*Math.abs(x)
      return Math.max(-8,(Math.abs(x)-trenchX)*.5)
    }
    if(rect(-35.3,-20.7,-19.3,-8.7))return Infinity
    const {farmX,farmZ,farmWidth,farmDepth,verticalTanks,horizontalTanks,v4}=this.site
    if(Math.abs(x-farmX)<farmWidth/2&&Math.abs(z-farmZ)<farmDepth/2){
      for(const tank of horizontalTanks)
        if(Math.abs(z-tank.z)<2.87&&Math.abs(x-tank.x)<(v4?14.4:13.4))return Infinity
      for(const tank of verticalTanks)
        if(Math.hypot(x-tank.x,z-tank.z)<3.4)return Infinity
    }
    if(Math.abs(x)<76&&Math.abs(z)<62){
      for(const [cx,cz] of columns)if(overlaps(x,z,cx,cz,.72,.72))return Infinity
      if(overlaps(Math.abs(x),Math.abs(z),8.43,9,1.73,1.53))return Infinity
      if(Math.abs(z)>16){
        for(const block of cargo)if(overlaps(x,z,block.x,block.z,4.47,1.4))return Infinity
      }
    }
    return terrainHeight(x,z,this.vehicle)
  }
  advance(dt:number,secured:boolean){
    if(this.riding||dt===0)return false
    const key=(name:string)=>+this.keys.has(name)
    let side=key('KeyD')-key('KeyA')+this.dragX
    let front=key('KeyW')-key('KeyS')-this.dragZ
    const len=Math.max(1,Math.hypot(side,front))
    const speed=key('ShiftLeft')||key('ShiftRight')?8.5:4.5
    side*=speed/len;front*=speed/len
    const dx=side*Math.cos(this.view.y)-front*Math.sin(this.view.y)
    const dz=-side*Math.sin(this.view.y)-front*Math.cos(this.view.y)
    const f=this.feet
    const prevX=f.x,prevZ=f.z
    const jump=!!key('Space')
    const climb=jump?1:key('ControlLeft')||key('KeyQ')?-1:0
    if(this.nearLadder&&climb){
      this.ladder=true
      f.x=approach(f.x,0,dt*2.5);f.z=approach(f.z,0,dt*2.5)
      const {deckY,deckSpacing}=this.vehicle
      f.y=bound(f.y+climb*dt*2.62,deckY,deckY+2*deckSpacing)
      this.deck=deckY+deckSpacing*Math.round((f.y-deckY)/deckSpacing)
      this.vertical=0;this.jumpHeld=jump
      this.moving=1
      return false
    }
    if(this.ladder){
      f.y=approach(f.y,this.deck,dt*3.5)
      if(Math.abs(f.y-this.deck)<.02)this.ladder=false
      return false
    }
    if(jump&&!this.jumpHeld&&this.grounded&&!this.inLift){
      this.vertical=4.17;this.grounded=false
    }
    this.jumpHeld=jump
    const steps=Math.max(1,Math.ceil(dt*90))
    for(let i=0;i<steps;i++){
      const h=dt/steps
      for(const axis of ['x','z'] as const){
        const old=f[axis]
        f[axis]+=h*(axis==='x'?dx:dz)
        const y=this.floor(f.x,f.z,f.y,secured)
        if(!Number.isFinite(y)||y>f.y+.35||y<f.y-1.62){
          f[axis]=old
        }else if(this.grounded&&y>=f.y-.34)f.y=y
      }
      const ground=this.floor(f.x,f.z,f.y,secured)
      if(!Number.isFinite(ground))continue
      this.vertical-=9.81*h
      f.y+=this.vertical*h
      if(f.y<=ground){
        if(!this.grounded&&this.vertical< -2)this.landing=.056
        this.grounded=true;this.vertical=0;f.y=ground
      }else this.grounded=false
    }
    this.landing*=Math.exp(-10*dt)
    const distance=Math.hypot(f.x-prevX,f.z-prevZ)
    this.moving=approach(this.moving,distance>.0001?1:0,dt*9)
    if(this.grounded)this.stride+=distance*2.85
    if(this.stride>this.nextStep){this.nextStep+=Math.PI;return true}
    return false
  }
}
