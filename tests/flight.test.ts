import { strict as assert } from 'node:assert'
import test from 'node:test'
import { Group, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3 } from 'three'
import { COUNTDOWN_SECONDS, Mission, clockLabel } from '../src/flight'
import { Soundscape } from '../src/audio'
import { makeFlaps } from '../src/flaps'
import { Parts } from '../src/shipParts'
import { V3, V4 } from '../src/vehicle'

test('the primary control follows the full mission and waits through automatic phases',()=>{
  const m=new Mission()
  assert.equal(m.primaryAction,'launch')
  m.launch()
  m.update(COUNTDOWN_SECONDS-.4)
  assert.equal(m.primaryAction,'abort')
  m.reset()
  assert.equal(m.primaryAction,'launch')
  m.launch()
  m.update(COUNTDOWN_SECONDS)
  assert.equal(m.primaryAction,null)
  m.update(25)
  assert.equal(m.primaryAction,null)
  m.update(1)
  assert.equal(m.primaryAction,'booster')
  for(const ship of [false,true]){
    m.recover(ship)
    assert.equal(m.primaryAction,null)
    m.update(ship?42:25)
    assert.equal(m.mode,'caught')
    assert.equal(m.primaryAction,null)
    m.update(m.settle)
    assert.equal(m.primaryAction,ship?'restack':'lower')
    m.lower()
    assert.equal(m.primaryAction,null)
    m.update(ship?16:26)
    assert.equal(m.primaryAction,ship?'reset':'ship')
  }
  m.reset()
  assert.equal(m.primaryAction,'launch')
})

test('water, staggered ignition, release and reset',()=>{
  const m=new Mission()
  m.recover()
  assert.equal(m.mode,'idle')
  m.manualWater=true
  m.update(1)
  assert.equal(m.wet,1)
  assert.equal(m.clock,-5)
  m.reset()
  assert.equal(m.wet,0)
  assert.equal(clockLabel(m.clock),'T−00:05.0')
  assert.equal(m.bridge,0)
  assert.equal(m.spread,1)
  m.launch()
  m.update(1)
  assert.equal(m.phase,'COUNTDOWN')
  assert.ok(m.bridge>0&&m.bridge<1)
  assert.ok(m.spread>1&&m.spread<32)
  assert.equal(m.water,false)
  m.update(.5)
  assert.equal(m.phase,'DELUGE')
  assert.equal(m.bridge,1)
  assert.equal(m.water,true)
  m.update(.9)
  assert.equal(m.wet,1)
  assert.equal(m.engines,0)
  for(const [at,count] of [[-2.5,3],[-2.2,13],[-1.8,33],[-.1,33]]){
    m.update(at-m.clock)
    assert.equal(m.phase,'IGNITION')
    assert.equal(m.spread,32)
    assert.equal(m.engines,count)
    assert.equal(m.position.y,20)
    assert.equal(m.upper.y,92.3)
    assert.equal(m.mode,'count')
  }
  assert.ok(Math.abs(m.thrust-80.8)<.01)
  m.update(5.1)
  assert.ok(m.altitude>30&&m.altitude<50)
  assert.ok(m.velocity.y>12&&m.velocity.y<22)
  assert.ok(m.fuel<5250&&m.com>60)
  m.reset()
  assert.deepEqual(m,new Mission())
})

for(const vehicle of [V3,V4])test(vehicle.id+' launch and restart both lift off after five seconds',()=>{
  const m=new Mission(vehicle)
  m.launch()
  m.update(4)
  m.reset()
  for(let i=0;i<2;i++){
    m.launch()
    assert.equal(m.clock,-5)
    assert.equal(m.bridge,0)
    assert.equal(m.spread,1)
    assert.equal(m.water,false)
    assert.equal(m.engines,0)
    m.update(4.99)
    assert.equal(m.mode,'count')
    assert.equal(m.spread,32)
    m.update(.01)
    assert.equal(m.mode,'flight')
    assert.equal(clockLabel(m.clock),'T+00:00.0')
    m.reset()
  }
})

test('fixed timestep preserves the trajectory across frame rates',()=>{
  const at=(fps:number)=>{
    const m=new Mission()
    m.launch()
    for(let i=0;i<(COUNTDOWN_SECONDS+18)*fps;i++)m.update(1/fps)
    return m
  }
  const a=at(30),b=at(144)
  assert.ok(a.position.distanceTo(b.position)<1)
  assert.ok(a.attitude.x<0&&Math.abs(a.attitude.length()-1)<1e-7)
  assert.ok(Math.abs(a.position.distanceTo(a.upper)-72.3)<1e-6)
})

test('staging unlocks guided return, thirteen-engine braking, three-engine terminal burn and pin capture',()=>{
  const m=new Mission()
  m.launch()
  m.update(COUNTDOWN_SECONDS+19)
  m.recover()
  assert.equal(m.mode,'flight')
  m.update(10)
  assert.ok(m.separated && m.canCatch)
  assert.ok(m.upper.distanceTo(m.position)>72.3)
  assert.ok(m.upperFuel<1600)
  m.recover()
  assert.deepEqual(m.position.toArray(),[120,2800,35])
  verifyApproach(m,18,[13,3])
  near(m.armsY,92)
  near(m.position.y,31.8)
  near(m.clearance,11.8)
  verifySuspension(m,.8,15)
  assert.equal(m.clamps,1)
  m.lower()
  m.update(4)
  near(m.sled,0)
  near(m.body.y,31.45)
  m.update(5)
  near(m.motion.y,-.8)
  assert.equal(m.clamps,1)
  m.update(17)
  assert.equal(m.phase,'BOOSTER SECURED')
  near(m.body.y,20)
  assert.equal(m.clamps,0)
  assert.equal(m.canShip,true)
})

function near(actual:number,expected:number,tolerance=1e-6){
  assert.ok(Math.abs(actual-expected)<tolerance,actual+' ≠ '+expected)
}

function verifyApproach(m:Mission,window:number,counts:number[]){
  const events=new Set<number>()
  let closing=false,closed=false,v=0
  for(let i=0;i<45*120&&m.mode==='return';i++){
    v=m.motion.y
    const spread=m.spread
    m.update(1/120)
    assert.ok(m.clearance>0)
    assert.ok(m.fuel>0&&m.upperFuel>0)
    assert.ok(m.thrust>=0&&m.thrust<=m.engines*2.452+.00001)
    if(m.engines>0)events.add(m.engines)
    assert.ok(m.spread<=spread&&spread-m.spread<=16/120+.00001)
    if(m.spread>0&&m.spread<32){
      assert.ok(m.pinGap>0&&m.pinGap<=window)
      if(m.shipReturn)assert.deepEqual(m.flaps.slice(0,2),[0,0])
      assert.ok(Math.hypot(m.body.x,m.body.z+4.5)<2.5)
      assert.ok(m.motion.y<0)
      closing=true
    }
    if(m.spread===0&&m.pinGap>.3&&m.motion.y<0&&m.engines>0)closed=true
  }
  assert.deepEqual([...events],counts)
  assert.ok(closing&&closed&&m.boom)
  assert.equal(m.mode,'caught')
  near(v,-1.2,.04)
  near(m.pinGap,0)
  near(m.sled,-4.5)
  assert.equal(m.engines,0)
  assert.equal(m.thrust,0)
  assert.equal(m.spread,0)
}

function verifySuspension(m:Mission,peak:number,wait:number){
  m.lower()
  m.recover(true)
  assert.equal(m.mode,'caught')
  const clearance=m.clearance
  for(let i=1;i<=wait*120;i++){
    m.update(1/120)
    assert.equal(m.canLower,i===wait*120)
    assert.ok(m.clearance>=clearance-peak-.001)
    if(m.shipReturn)assert.deepEqual(m.flaps.slice(0,2),[0,0])
    for(const x of [-5,5]){
      const pin=new Vector3(x,m.pin,0).applyQuaternion(m.orientation).add(m.body)
      near(pin.y,m.railY)
      near(pin.z,m.sled)
    }
    if(i===48)near(m.damper,peak)
    if(i===120)assert.ok(Math.abs(m.body.z-m.sled)>.05)
    if(i>=8*120)near(m.body.z,m.sled)
  }
  near(m.damper,.35)
  assert.equal(m.pusher,1)
  m.update(30)
  near(m.clearance,clearance-.35)
  assert.equal(m.mode,'caught')
}

test('the ship decelerates through peak heating before the subsonic belly flop',()=>{
  const m=new Mission()
  m.recover(true)
  assert.equal(m.heating,0)
  assert.ok(m.upper.y>80000&&m.motion.z>7000)
  let lastHeight=m.upper.y, lastSpeed=m.motion.length()
  for(let i=1;i<=16*120;i++){
    m.update(1/120)
    assert.ok(m.upper.y<lastHeight)
    const speed=m.motion.length()
    if(i<13*120)assert.ok(speed<lastSpeed)
    if(i===8*120)assert.ok(m.heating>.95&&m.skinHeat>.7&&m.upperEngines===0)
    if(i===12*120)assert.ok(m.heating===0&&m.skinHeat>.2)
    if(speed>343)assert.equal(m.boom,null)
    lastHeight=m.upper.y
    lastSpeed=speed
  }
  assert.ok(m.boom&&m.motion.length()<85)
  assert.ok(m.flaps.every(angle=>angle>=0&&angle<30))
  m.reset()
  assert.equal(m.skinHeat,0)
})

test('both deployed flap shoes bear on the pads and hook outside the rails',()=>{
  const m=new Mission(),root=new Group()
  const update=makeFlaps(root,new MeshStandardMaterial(),new Parts(),true)
  const blades=root.children[0] as InstancedMesh
  const matrix=new Matrix4(),p=new Vector3()
  const vertices=blades.geometry.attributes.position
  m.recover(true)
  m.update(35)
  assert.ok(m.flaps[0]>0&&m.flaps[0]<65&&m.flaps[0]===m.flaps[1])
  assert.equal(m.spread,32)
  m.update(7)
  for(const dt of [0,.4,1,8.6,12]){
    if(m.canLower)m.lower()
    m.update(dt)
    update(m.flaps)
    for(let side=0;side<2;side++){
      blades.getMatrixAt(side,matrix)
      let inside=Infinity,outside=0,lip=Infinity
      for(let i=0;i<vertices.count;i++){
        p.fromBufferAttribute(vertices,i).applyMatrix4(matrix).applyQuaternion(m.orientation).add(m.body)
        const x=p.x*(side===0?1:-1)
        if(p.y<m.railY-.002)lip=Math.min(lip,x)
        if(Math.abs(p.y-m.railY)<.002){
          assert.ok(Math.abs(p.z-m.sled)<.16)
          inside=Math.min(inside,x)
          outside=Math.max(outside,x)
        }
      }
      assert.ok(inside>=4.75&&outside<=5.71&&outside-inside>.8)
      assert.ok(lip>6.27&&lip<6.4)
    }
  }
})

test('solo ship reentry, belly-first flip, staged cutoff, suspended capture and transfer',()=>{
  const m=new Mission()
  m.recover(true)
  assert.equal(m.phase,'DEORBIT')
  assert.equal(m.upperEngines,1)
  m.update(5)
  assert.equal(m.phase,'PLASMA ENTRY')
  assert.equal(m.upperEngines,0)
  m.update(13)
  assert.equal(m.phase,'BELLY FLOP')
  assert.ok(new Vector3(0,0,1).applyQuaternion(m.upperAttitude).y<-.97)
  assert.equal(new Set(m.flaps).size,4)
  m.update(6)
  near(m.upper.y,580)
  near(m.upperVelocity.y,-75,.05)
  near(m.pitch,85)
  assert.equal(m.upperEngines,3)
  m.update(2)
  assert.deepEqual(m.flaps,[65,65,15,15])
  near(Math.abs(m.gimbal),Math.PI/12)
  m.update(2.8)
  near(m.pitch,-8)
  m.update(2)
  near(m.pitch,0)
  near(m.gimbal,0)
  m.update(3.2)
  assert.equal(m.upperEngines,2)
  m.update(7)
  assert.equal(m.upperEngines,1)
  m.update(1)
  assert.equal(m.upperEngines,0)
  assert.equal(m.mode,'caught')
  near(m.armsY,85)
  near(m.body.y,45.5)
  near(m.clearance,25.5)
  verifySuspension(m,.6,10)
  assert.equal(m.primaryAction,'lower')
  m.lower()
  m.update(12)
  near(m.sled,17.5)
  near(m.body.y,45.15)
  m.update(32)
  assert.equal(m.phase,'SHIP SECURED')
  assert.equal(m.primaryAction,'reset')
  near(m.upper.y,6)
  near(m.clearance,0)
  assert.equal(m.canShip,false)
  m.reset()
  assert.deepEqual(m,new Mission())
})

test('ship only uses the high catch and restack path after securing the booster',()=>{
  const m=new Mission()
  m.launch()
  m.update(40)
  m.recover()
  m.update(40)
  m.lower()
  m.update(26)
  m.recover(true)
  m.update(23)
  near(m.armsY,136)
  verifyApproach(m,15,[3,2,1])
  near(m.flipTime,18)
  near(m.upper.y,96.5)
  near(m.clearance,4.2)
  verifySuspension(m,.6,10)
  m.lower()
  m.update(16)
  assert.equal(m.phase,'RESTACK COMPLETE')
  near(m.upper.distanceTo(m.position),72.3)
  near(m.upper.z,0)
  assert.equal(m.clamps,0)
  assert.equal(m.pusher,0)
})

test('post-separation ship shortcut skips the booster and is frame-rate independent',()=>{
  for(const fps of [30,60,144]){
    const m=new Mission()
    m.launch()
    m.update(40)
    m.recover(true)
    assert.ok(m.transfer)
    for(let i=0;i<42*fps;i++)m.update(1/fps)
    assert.equal(m.mode,'caught')
    near(m.upper.y,45.5)
    near(m.caughtTime,0)
    assert.equal(m.clamps,1)
  }
})

test('transonic shock reaches the listener after the acoustic travel time, once per approach',()=>{
  const m=new Mission(),sound=new Soundscape()
  const listener=new Vector3(0,0,0)
  m.boom=new Vector3(343,0,0)
  for(let i=1;i<120;i++)assert.equal(sound.update(1/120,i/120,listener,m,false,false,false),0)
  assert.ok(sound.update(1/120,1,listener,m,false,false,false)>0)
  for(let i=121;i<=360;i++)sound.update(1/120,i/120,listener,m,false,false,false)
  assert.ok(sound.update(1/120,3.01,listener,m,false,false,false)<.001)
})

test('pressure arrives at the bunker with speed-of-sound delay, independent of playback',()=>{
  const p=new Vector3(0,20,260)
  const m=new Mission(),sound=new Soundscape()
  m.thrust=80.8
  let arrival=0
  for(let i=1;i<=120;i++){
    if(sound.update(1/120,i/120,p,m,true,false,false)>0){arrival=(i-1)/120;break}
  }
  assert.ok(Math.abs(arrival-260/343)<.01)
})
