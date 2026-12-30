import { strict as assert } from 'node:assert'
import test from 'node:test'
import { InstancedMesh, Matrix4, PointLight, Scene, Texture, Vector3 } from 'three'
import { purgePort } from '../src/airframe'
import { Soundscape } from '../src/audio'
import { launchEffects } from '../src/effects'
import { Mission } from '../src/flight'
import { boosterGimbalPose, DEG } from '../src/recovery'
import { V4 } from '../src/vehicle'

function near(actual:number,expected:number,tolerance=1e-6){
  assert.ok(Math.abs(actual-expected)<tolerance,`${actual} ≠ ${expected}`)
}

test('V4 countdown, engine staging and reset preserve the selected stack',()=>{
  const mission=new Mission(V4)
  assert.equal(mission.clock,-5)
  assert.equal(mission.bridge,0)
  assert.equal(mission.spread,1)
  assert.equal(mission.fuel+V4.dryTonnes,7000)
  assert.equal(mission.upper.y,100)
  assert.equal(mission.railY,156)
  mission.launch()
  mission.update(1)
  assert.equal(mission.phase,'COUNTDOWN')
  assert.ok(mission.bridge>0&&mission.bridge<1)
  assert.ok(mission.spread>1&&mission.spread<32)
  assert.equal(mission.water,false)
  mission.update(.5)
  assert.equal(mission.phase,'DELUGE')
  assert.equal(mission.bridge,1)
  assert.equal(mission.water,true)
  mission.reset()
  assert.deepEqual(mission,new Mission(V4))
  mission.launch()
  for(const [clock,count] of [[-2.5,3],[-2.2,13],[-1.8,33],[-.1,33]]){
    mission.update(clock-mission.clock)
    assert.equal(mission.spread,32)
    assert.equal(mission.wet,1)
    assert.equal(mission.engines,count)
    assert.equal(mission.sqd,0)
    assert.equal(mission.clamps,0)
    assert.equal(mission.position.y,20)
    assert.equal(mission.upper.y,100)
  }
  near(mission.thrust,99)
  mission.update(.1)
  assert.equal(mission.mode,'flight')
  near(mission.thrust*1000/(mission.fuel+V4.dryTonnes)/9.80665,1.35,.02)
  mission.update(10)
  assert.equal(mission.sqd,1)
  assert.equal(mission.clamps,1)
  const fuel=mission.fuel
  mission.update(1)
  near(fuel-mission.fuel,26)
  near(mission.upper.distanceTo(mission.position),80)
  mission.update(16)
  assert.ok(mission.separated&&mission.canCatch)
  assert.equal(mission.engines,0)
  assert.equal(mission.upperEngines,9)
  assert.equal(mission.upperThrust,27)
  assert.ok(mission.upperFuel<2560)
  mission.reset()
  assert.deepEqual(mission,new Mission(V4))
})

test('V4 brakes at 600 m and 260 m, catches at 100 m and restacks at 162 m',()=>{
  const m=new Mission(V4)
  m.launch()
  m.update(m.countdown+28)
  m.recover()
  assert.deepEqual(m.position.toArray(),[130,1500,40])
  const cutoffs:number[]=[]
  const pose=new Matrix4(),joint=new Vector3(.85,1.6,0),lip=new Vector3()
  let peak=0
  for(let i=0;i<30*120&&m.mode==='return';i++){
    const engines=m.engines,y=m.position.y
    m.update(1/120)
    if(m.engines>0&&m.engines!==engines)cutoffs.push(y)
    assert.ok(m.thrust<=m.engines*3)
    peak=Math.max(peak,m.boosterGimbal.length())
    boosterGimbalPose(m.boosterGimbal,pose,joint.x,joint.z)
    near(lip.copy(joint).applyMatrix4(pose).distanceTo(joint),0)
    if(m.spread<32)assert.ok(m.pinGap<=18)
    assert.ok(m.clearance>=12.2999)
  }
  assert.equal(cutoffs.length,2)
  near(peak,15*DEG)
  near(m.boosterGimbal.length(),0)
  near(cutoffs[0],600,2)
  near(cutoffs[1],260,.5)
  assert.ok(m.boom)
  assert.equal(m.mode,'caught')
  near(m.railY,100)
  near(m.position.y,32.3)
  near(m.pinGap,0)
  assert.equal(m.engines,0)
  m.update(.4)
  near(m.damper,.8)
  m.update(7.6)
  assert.ok(m.canLower)
  m.lower()
  m.update(6)
  near(m.motion.y,-.8)
  m.update(20)
  assert.equal(m.phase,'BOOSTER SECURED')
  near(m.position.y,20)
  m.recover(true)
  m.update(24)
  near(m.upper.y,600)
  near(m.pitch,85)
  assert.equal(m.upperEngines,3)
  m.update(10)
  assert.equal(m.upperEngines,2)
  m.update(7)
  assert.equal(m.upperEngines,1)
  m.update(1)
  assert.equal(m.upperEngines,0)
  assert.equal(m.mode,'caught')
  near(m.railY,162)
  near(m.clearance,5.5)
  m.update(10)
  m.lower()
  m.update(17)
  assert.equal(m.phase,'RESTACK COMPLETE')
  near(m.upper.y+V4.shipHeight,170)
  near(m.upper.distanceTo(m.position),80)
})

test('V4 solo return leaves the pad clear and transfers to the stand',()=>{
  for(const fps of [30,144]){
    const mission=new Mission(V4)
    mission.recover(true)
    for(let i=0;i<42*fps;i++)mission.update(1/fps)
    assert.equal(mission.mode,'caught')
    near(mission.clearance,25.5)
    near(mission.railY,102)
    near(mission.pinGap,0)
    mission.update(10)
    mission.lower()
    mission.update(44)
    assert.equal(mission.phase,'SHIP SECURED')
    near(mission.upper.y,6)
  }
})

test('V4 cold gas tracks all four outlets, steam travels down both trenches and pressure takes 0.85 s to reach the bunker',()=>{
  const scene=new Scene(),m=new Mission(V4)
  const update=launchEffects(scene,{smoke:new Texture(),fields:new Texture()},[])
  const smoke=scene.children.find(obj=>obj instanceof InstancedMesh&&obj.geometry.hasAttribute('parameters')) as InstancedMesh
  const props=smoke.geometry.getAttribute('parameters'),matrix=new Matrix4(),p=new Vector3()
  const x=Math.sin(purgePort.azimuth)*purgePort.radius,z=Math.cos(purgePort.azimuth)*purgePort.radius
  const ports=[new Vector3(x,61,z),new Vector3(-x,93,z),new Vector3(x,112.7,z),new Vector3(0,108,-4.9)]
  m.launch()
  const ventTime=1,steamTime=m.countdown+5
  m.update(ventTime)
  update(ventTime,m,0)
  for(const port of ports){
    let nearest=Infinity
    for(let i=0;i<smoke.count;i++){
      smoke.getMatrixAt(i,matrix)
      nearest=Math.min(nearest,p.setFromMatrixPosition(matrix).distanceTo(port))
    }
    assert.ok(nearest<.16)
  }
  m.update(steamTime-ventTime)
  update(steamTime,m,0)
  const fire=scene.children.find(obj=>obj instanceof PointLight&&obj.distance===520) as PointLight
  assert.ok(fire.intensity>15000&&fire.intensity<=55000)
  for(const sign of [-1,1]){
    let far=0
    for(let i=0;i<smoke.count;i++){
      if(props.getW(i)<2||props.getY(i)<.1)continue
      smoke.getMatrixAt(i,matrix)
      far=Math.max(far,sign*p.setFromMatrixPosition(matrix).x)
    }
    assert.ok(far>200)
  }
  const listener=new Vector3(0,V4.bunkerY+1.7,V4.bunkerZ),sound=new Soundscape()
  m.reset()
  m.thrust=99
  for(let i=0;i<102;i++)assert.equal(sound.update(1/120,i/120,listener,m,true,false,false),0)
  assert.ok(sound.update(1/120,.85,listener,m,true,false,false)>0)
})
