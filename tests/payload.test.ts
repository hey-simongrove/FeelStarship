import test from 'node:test'
import {strict as assert} from 'node:assert'
import {DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Raycaster, Vector3} from 'three'
import {events} from '../src/orbit'
import {Mission} from '../src/flight'
import {bayHeight,createPayload,daylightRelease,payloadState,releasePose,releaseTime,satelliteCount} from '../src/payload'
import {createHull} from '../src/shipParts'
import {V3,V4} from '../src/vehicle'

test('Flight 15 releases exactly 26 spacecraft in the published window, using one conveyor cycle per bus',()=>{
  assert.equal(satelliteCount,26)
  assert.equal(events.deploy,2101)
  assert.equal(events.deployed,4660)
  const m=new Mission(V3,true)
  m.seek(events.deploy-9)
  assert.equal(m.phase,'IN ORBIT')
  assert.equal(payloadState(m.clock).opening,0)
  assert.equal(payloadState(m.clock).next,events.deploy)
  for(let i=0;i<satelliteCount;i++){
    const start=releaseTime(i)
    m.seek(start)
    assert.equal(m.phase,'PAYLOAD DEPLOY')
    const state=payloadState(start)
    assert.equal(state.count,i)
    assert.equal(state.opening,1)
    assert.equal(state.cycle,i)
    assert.equal(state.next,i===25?null:releaseTime(i+1))
    assert.equal(payloadState(start+9).count,i+1)
  }
  m.seek(4660)
  assert.equal(m.phase,'IN ORBIT')
  assert.equal(payloadState(m.clock).count,26)
  assert.equal(payloadState(m.clock+9).opening,0)
  m.seek(daylightRelease)
  assert.equal(payloadState(m.clock).count,17)
  m.rate=300
  m.update(3)
  assert.equal(payloadState(m.clock).count,26)
  m.seek(2120)
  assert.equal(payloadState(m.clock).count,1)
})

test('the outward trajectory is continuous and the folded satellite clears the lip before deployment',()=>{
  let last=releasePose(-1)
  for(let i=0;i<=4500;i++){
    const p=releasePose(i*.1)
    assert.ok(p.z<=last.z&&p.z>=last.z-.105)
    assert.ok(p.along<=last.along&&p.unfold>=last.unfold)
    if(p.z>-6.25)assert.equal(p.unfold,0)
    last=p
  }
  assert.equal(last.unfold,1)
})

for(const vehicle of [V3,V4])test(vehicle.id+' uses a sealed cargo shell with an operable dispenser and articulated arrays',t=>{
  const noop=()=>{}
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document')
  Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>({fillRect:noop,fillText:noop})})}})
  t.after(()=>{
    if(previous)Object.defineProperty(globalThis,'document',previous)
    else Reflect.deleteProperty(globalThis,'document')
  })
  const ship=new Group(),material=new MeshBasicMaterial({side:DoubleSide})
  const hull=createHull(vehicle)
  const {update,cargo,barrel}=createPayload(ship,hull,material,material)
  const door=ship.getObjectByName('Inboard sliding door') as Mesh
  const buses=ship.getObjectByName('Starlink V3 / dispenser and released spacecraft') as InstancedMesh
  const wings=ship.getObjectByName('Starlink V3 / folding photovoltaic arrays') as InstancedMesh
  const slot=bayHeight(vehicle.shipHeight)
  const ray=new Raycaster(new Vector3(0,slot,-9),new Vector3(0,0,1),0,6)
  function at(t:number){update(true,t);ship.updateMatrixWorld(true)}
  at(0)
  assert.ok(cargo.visible)
  assert.equal(ray.intersectObject(barrel).length,0)
  assert.ok(ray.intersectObject(door).length)
  at(events.deploy)
  assert.equal(ray.intersectObject(door).length,0)
  ray.ray.origin.y=(hull.sill+hull.lintel)/2
  assert.ok(ray.intersectObject(barrel).length>0,'no crew window in orbital hull')
  const matrix=new Matrix4()
  function span(t:number){
    at(t)
    assert.ok(buses.count<=buses.instanceMatrix.count&&wings.count===8*buses.count)
    wings.getMatrixAt(3,matrix)
    return Math.abs(matrix.elements[12])
  }
  const extended=span(events.deploy+59)
  assert.ok(extended>12)
  assert.ok(span(events.deploy+1)<3.49)
  assert.equal(span(events.deploy+59),extended)
  at(events.deployed+35)
  ray.ray.origin.y=slot
  assert.ok(ray.intersectObject(door).length)
  update(false,0)
  assert.equal(cargo.visible,false)
})
