import { InstancedMesh, MathUtils, Mesh, Scene, type Texture } from 'three'
import { createBunker } from './bunker'
import { createShip } from './ship'
import { createPlasma } from './plasma'
import { createUpperPlume } from './upperPlume'
import { launchEffects } from './effects'
import { Mission } from './flight'
import { makeTerrain, smooth } from './terrain'
import { createTower } from './tower'
import { V3, V4, type Vehicle } from './vehicle'
import { padBoundary, padOffsetX, padOffsetZ } from './launchSite'
import { events } from './orbit'
import { Walker } from './walker'

// Simulation, walkable surfaces and hardware are all in pad-local metres.
export function createSite(vehicle:Vehicle,textures:Record<string,Texture>,feeds:Texture[],night:{value:number}){
  const root=new Scene()
  root.name='Launch site / '+vehicle.id
  const tower=createTower(textures,vehicle)
  const yard=makeTerrain(root,textures,night,vehicle,tower.wet)
  root.add(tower.root)
  root.traverse(obj=>obj.layers.enable(4))
  tower.root.traverse(obj=>obj.layers.enable(3))
  const bunker=createBunker(textures,feeds,vehicle)
  root.add(bunker.root)
  const effects=launchEffects(root,textures,tower.lamps,vehicle)
  const player=new Walker(vehicle)
  const mission=new Mission(vehicle,true)
  // Add the stack after assigning the tower and ground reflection layers.
  const ship=createShip(textures,vehicle,root.position)
  ship.booster.position.copy(mission.position)
  ship.ship.position.copy(mission.upper)
  root.add(ship.booster,ship.ship)
  const plasma=createPlasma(ship.ship,textures.fields,vehicle)
  const upperFlame=createUpperPlume(ship.ship,textures,vehicle)
  // Each control room follows the mission until its operator selects a
  // particular feed. The two render targets remain shared GPU resources.
  const monitors={manual:false,offset:0}
  function feedOffset(){
    if(monitors.manual||!mission.orbitalFlight)return monitors.offset
    if(mission.clock<7)return 0
    if(mission.clock>=events.landing-5)return vehicle===V4?4:3
    return vehicle===V4?3:2
  }
  function update(time:number,night:number,walking=false,local=false,hover=-1,pressed=-1){
    yard.setTime(time)
    const flightTime=mission.orbitalFlight?mission.clock:time
    const inside=walking&&player.inside
    const hullNearby=walking&&Math.hypot(player.feet.x,player.feet.z)<12&&Math.abs(player.feet.y-vehicle.bridgeY)<15
    const gallery=walking&&player.feet.y>vehicle.roofY-4&&mission.mode==='idle'&&!inside?0:1
    const returning=mission.recovering
    // Boarding is an optional exploration cutaway. Flight 15 flew a closed
    // cargo nose, with the dispenser in place of the observation gallery.
    const boarding=mission.mode==='idle'&&walking&&(inside||player.feet.y>vehicle.bridgeY-19)
    const cargo=mission.orbital&&!boarding
    const {moved,padChanged}=tower.update({time,night,height:mission.armsY,spread:mission.spread,sled:mission.sled,damper:mission.damper,pusher:mission.pusher,stand:mission.transfer,bridge:mission.bridge,gallery,
      sqd:mission.sqd,clamps:mission.clamps,elevator:player.elevator,wet:mission.wet})
    ship.booster.visible=!mission.transfer&&!(mission.orbitalFlight&&mission.stageTime>=24)
    ship.booster.position.copy(mission.position);ship.booster.quaternion.copy(mission.attitude)
    ship.ship.position.copy(mission.upper);ship.ship.quaternion.copy(mission.separated?mission.upperAttitude:mission.attitude)
    ship.update(flightTime,player.hatch,mission.mode==='return'&&!mission.shipReturn?smooth(25,100,mission.pinGap)*.86:0,
      inside||hullNearby&&player.hatch>.01,night,mission.flaps,mission.skinHeat,returning||mission.separated?0:1-smooth(0,120,mission.altitude),cargo,mission.clock)
    const steam=effects(time,mission,night)
    ship.updateEngines(flightTime,mission.shipReturn?0:mission.engines,mission.shipReturn?0:mission.thrust,mission.upperEngines,mission.gimbal,mission.boosterGimbal)
    plasma(mission)
    upperFlame(time,mission.upperEngines,mission.upper.y,mission.gimbal,mission)
    // The monitor targets are shared. Only the nearby control room samples them.
    bunker.setInterior(local)
    const ascent=mission.upperAscent
    const upper=ascent||mission.shipReturn
    bunker.update({time,night,t:mission.clock,countdown:mission.countdown,vehicle,hover,altitude:mission.orbitalFlight?mission.track.alt:returning?mission.body.y:ascent?mission.upper.y-20:mission.altitude,
      speed:mission.orbitalFlight?mission.track.speed:upper?mission.upperVelocity.y:mission.motion.y,thrust:upper?mission.upperThrust:mission.thrust,
      engines:mission.engines,upperEngines:mission.upperEngines,fuel:upper?mission.upperFuel:mission.fuel,ascent,
      recovery:returning,ship:mission.shipReturn,gap:mission.pinGap,pitch:mission.orbitalFlight||returning?mission.pitch:-Math.asin(MathUtils.clamp(2*mission.attitude.x*mission.attitude.w,-1,1))*180/Math.PI,
      flaps:mission.flaps,spread:mission.spread,
      canShip:mission.canShip,canLower:mission.canLower,locked:mission.clamps<.01,phase:mission.phase,wet:mission.wet,pressed,door:player.door})
    const still=!moved&&!padChanged&&!mission.active&&!mission.water&&(mission.mode!=='caught'||mission.caughtTime>8)
    return {moved,padChanged,steam,still}
  }
  function dispose(){
    const shared=new Set([...Object.values(textures),...feeds])
    bunker.unsubscribe()
    ship.dispose()
    root.traverse(obj=>{
      if(!(obj instanceof Mesh))return
      if(obj instanceof InstancedMesh)obj.dispose()
      obj.geometry.dispose()
      for(const mat of Array.isArray(obj.material)?obj.material:[obj.material]){
        if(mat.map&&!shared.has(mat.map))mat.map.dispose()
        mat.dispose()
      }
    })
    yard.dispose()
  }
  return {root,vehicle,tower,bunker,player,mission,ship,
    get feedOffset(){return feedOffset()},
    set feedOffset(value:number){monitors.manual=true;monitors.offset=value},
    resetFeeds(){monitors.manual=false;monitors.offset=0},
    setPaired:yard.setPaired,update,dispose}
}

type Site=ReturnType<typeof createSite>

// Keep the focused pad at the origin for close-up cameras, physics and the
// reflection probes. Rebase both roots together without resetting either pad.
export function createRange(scene:Scene,build:(vehicle:Vehicle)=>Site){
  let current=build(V3),other:Site|undefined,paired=false
  scene.add(current.root)
  function layout(){
    current.root.position.set(0,0,0)
    if(other&&paired)other.root.position.set(padOffsetX,0,padOffsetZ).multiplyScalar(current.vehicle===V3?1:-1)
  }
  function select(vehicle:Vehicle,onFoot=false){
    if(vehicle!==current.vehicle){
      const previous=current
      current=other??build(vehicle)
      other=previous
      if(onFoot)current.player.walkFrom(previous.player,current.root.position)
      previous.player.clear()
      if(!paired){
        scene.remove(previous.root)
        scene.add(current.root)
      }
      layout()
    }
    return current
  }
  function enter(){
    if(paired)return
    other??=build(current.vehicle===V3?V4:V3)
    paired=true
    current.setPaired(true)
    other.setPaired(true)
    scene.add(other.root)
    layout()
  }
  // Both sites are visible during a setup flyover. Return to a single
  // preview afterwards, keeping the built site for the next selection.
  function preview(){
    if(!paired||!other)return
    paired=false
    scene.remove(other.root)
    other.root.position.set(0,0,0)
    current.setPaired(false)
    other.setPaired(false)
  }
  function advance(dt:number){
    if(paired&&other){
      other.mission.update(dt)
      other.player.mechanical(dt)
    }
    current.mission.update(dt)
    return current.player.mechanical(dt)
  }
  function crossing(){
    if(!paired||!other)return
    const z=current.player.feet.z
    if(current.vehicle===V3?z>padBoundary:z<padBoundary-padOffsetZ){
      return other.vehicle
    }
  }
  return {select,enter,preview,advance,crossing,get neighbor(){return paired?other:undefined}}
}
