import assert from 'node:assert/strict'
import test from 'node:test'
import { Group, InstancedMesh, Matrix4, MeshStandardMaterial, Scene, ShaderMaterial, Texture, Vector3 } from 'three'
import { Mission } from '../src/flight'
import { makeFlaps } from '../src/flaps'
import { events } from '../src/orbit'
import { createPlasma } from '../src/plasma'
import { createBoosterPlume } from '../src/plume'
import { createHull, Parts } from '../src/shipParts'
import { createUpperPlume } from '../src/upperPlume'
import { V3, V4 } from '../src/vehicle'

test('booster exhaust widens through ascent independently of the quick-catch threshold',()=>{
  const scene=new Scene(),m=new Mission(V3,true)
  const update=createBoosterPlume(scene,new Texture())
  const jets=scene.children[0] as InstancedMesh
  const {expansion,time}= (jets.material as ShaderMaterial).uniforms
  let last=0
  for(const t of [18,32,58,100,135]){
    m.seek(t)
    update(1000,m)
    assert.equal(time.value,t)
    assert.equal(jets.count,34)
    assert.ok(expansion.value>last&&expansion.value<1)
    last=expansion.value
  }
  assert.ok(last>.9)
  m.seek(events.stage)
  update(1001,m)
  assert.equal(jets.count,4) // Three centre engines and their mixed wake.
  m.seek(events.stage+24)
  update(1001,m)
  assert.equal(jets.visible,false)
})

for(const vehicle of [V3,V4])test(vehicle.id+' hot-stage exhaust follows the dome and each relight uses its own clock',()=>{
  const ship=new Group(),m=new Mission(vehicle,true)
  const update=createUpperPlume(ship,{fields:new Texture()},vehicle)
  const jets=ship.getObjectByName('Starship '+vehicle.id+' / sea level + RVac exhaust') as InstancedMesh
  const vents=ship.getObjectByName('Hot stage / deflected exhaust') as InstancedMesh
  const {impingement,clock,ember,start,rarefaction}= (jets.material as ShaderMaterial).uniforms
  let elapsed=0
  function render(){update(elapsed+=5,m.upperEngines,m.upper.y,m.gimbal,m)}
  function seek(t:number){m.seek(t);render()}
  seek(events.stage-.1)
  assert.ok(!vents.visible&&!jets.visible)
  seek(events.stage+.4)
  assert.ok(vents.visible&&impingement.value>.8)
  assert.equal(jets.count,vehicle.upperEngines)
  const centre=vents.position.clone().applyQuaternion(m.upperAttitude).add(m.upper)
  const expected=new Vector3(0,vehicle.boosterHeight-2.32,0).applyQuaternion(m.attitude).add(m.position)
  assert.ok(centre.distanceTo(expected)<1e-6)
  const pose=new Matrix4()
  for(let i=0;i<vents.count;i++){
    vents.getMatrixAt(i,pose)
    const radial=new Vector3().setFromMatrixPosition(pose).normalize()
    assert.ok(radial.dot(new Vector3(0,-1,0).transformDirection(pose))>.98)
  }
  seek(events.stage+3)
  assert.ok(!vents.visible&&jets.visible&&rarefaction.value>.98)
  for(const t of [events.insertion,events.deorbit,events.insertion]){
    seek(t+2)
    assert.equal(jets.count,1)
    assert.equal(clock.value,2)
    assert.equal(start.value,1)
    m.rate=0
    m.update(.5);render()
    assert.equal(clock.value,2)
    seek(t+.1)
    assert.ok(start.value>0&&start.value<1)
    seek(t+25)
    assert.equal(jets.visible,false)
    assert.equal(ember.value,0)
  }
  seek(events.landing+10.1)
  assert.equal(jets.count,3)
  assert.ok(Math.abs(ember.value-.5)<1e-6)
  seek(events.orbit+10)
  assert.ok(!jets.visible&&!vents.visible)
  m.reset()
  m.orbital=false
  render()
  assert.ok(!jets.visible&&!vents.visible)
})

test('the entry glow follows the actual hinge transforms and disappears on a reverse seek',()=>{
  const ship=new Group(),m=new Mission(V3,true),hull=createHull(V3)
  const turn=makeFlaps(ship,new MeshStandardMaterial(),new Parts(),false,hull)
  const blade=ship.children[0] as InstancedMesh
  const update=createPlasma(ship,new Texture())
  const edge=ship.getObjectByName(blade.name+' / shock layer') as InstancedMesh
  assert.equal(edge.instanceMatrix,blade.instanceMatrix)
  const snapshot=blade.instanceMatrix.array.slice()
  m.seek(events.entry+454);turn(m.flaps);update(m)
  assert.notDeepEqual(edge.instanceMatrix.array,snapshot)
  assert.ok(edge.visible)
  const {heat,wind,speed}= (edge.material as ShaderMaterial).uniforms
  assert.equal(heat.value,m.heating)
  assert.ok(speed.value>.8&&speed.value<1)
  assert.ok(wind.value.clone().applyQuaternion(m.upperAttitude).distanceTo(m.upperVelocity.clone().normalize())<1e-6)
  m.seek(3800);update(m)
  assert.ok(!edge.visible&&blade.visible)
})
