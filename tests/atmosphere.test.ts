import test from 'node:test'
import {strict as assert} from 'node:assert'
import {InstancedMesh,Scene,Texture,Vector3} from 'three'
import {returnShockTime,soundAt} from '../src/atmosphere'
import {Soundscape} from '../src/audio'
import {Mission} from '../src/flight'
import {recordedTime} from '../src/missionTime'
import {launchEffects} from '../src/effects'
import {V3} from '../src/vehicle'

test('moisture appears briefly during the transonic ascent and follows the ship while paused',()=>{
  const scene=new Scene(),m=new Mission(V3,true)
  const draw=launchEffects(scene,{smoke:new Texture(),fields:new Texture()},[])
  const particles=scene.children.find(o=>o instanceof InstancedMesh&&o.geometry.hasAttribute('parameters')) as InstancedMesh
  const at=(met:number)=>{
    m.seek(met)
    draw(1,m,0)
    return particles.count
  }
  assert.ok(Math.abs(soundAt(0)-340.3)<.1)
  assert.ok(Math.abs(soundAt(11000)-295)<.2)
  const quiet=at(38)
  assert.ok(at(53)>quiet+400)
  const before=particles.instanceMatrix.array.slice(0,particles.count*16)
  m.rate=0
  m.update(1)
  draw(2,m,0)
  assert.deepEqual(particles.instanceMatrix.array.slice(0,particles.count*16),before)
  assert.equal(at(70),quiet)
})

test('the incoming shock reaches a pad listener once, with no replay on a seek past it',()=>{
  const p=new Vector3(0,7,260),arrival=returnShockTime(p)
  assert.ok(recordedTime(arrival)>81040&&recordedTime(arrival)<81090)
  const m=new Mission(V3,true),audio=new Soundscape()
  m.seek(arrival-.1)
  const read=(time:number)=>audio.update(.1,time,p,m,true,false,false)
  assert.equal(read(0),0)
  m.update(.2)
  assert.ok(read(.2)>0)
  m.update(2)
  for(let i=0;i<25;i++)read(.3+i*.1)
  assert.ok(read(3)<.001)
  audio.reset()
  m.seek(arrival+4)
  assert.equal(read(4),0)
  m.rate=0
  assert.equal(read(5),0)
})
