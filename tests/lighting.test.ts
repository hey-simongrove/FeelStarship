import { strict as assert } from 'node:assert'
import test from 'node:test'
import { Color, Group, InstancedMesh, Matrix4, Scene, Texture, Vector3, type WebGLRenderer, type WebGLRenderTarget } from 'three'
import { purgePort } from '../src/airframe'
import { launchEffects } from '../src/effects'
import { Mission } from '../src/flight'
import { towerReflection } from '../src/reflections'

test('the pad reflection catches up after motion and resets even when already stationary',()=>{
  const captures:Texture[]=[]
  let target:WebGLRenderTarget|null=null
  const renderer={
    extensions:{has:()=>true},shadowMap:{needsUpdate:true},
    getClearAlpha:()=>1,getClearColor:(out:Color)=>out.set(0),setClearColor:()=>{},
    getRenderTarget:()=>target,setRenderTarget:(next:WebGLRenderTarget|null)=>{target=next},
    render:()=>captures.push(target!.texture),
  }
  const probe=towerReflection(renderer as unknown as WebGLRenderer,new Scene(),new Group())
  const both=[probe.texture,probe.apron]
  probe.update(0,0,false,false)
  probe.update(0,.01,false,false)
  captures.length=0
  probe.update(0,1,false,false)
  assert.equal(captures.length,0)
  probe.update(0,2,true,false)
  probe.update(0,2.01,true,true)
  probe.update(0,2.3,true,false)
  probe.update(0,2.31,false,false)
  assert.deepEqual(captures,[...both,...both,...both])
  captures.length=0
  probe.invalidate()
  probe.update(0,2.32,false,false)
  assert.deepEqual(captures,both)
  assert.equal(target,null)
  assert.equal(renderer.shadowMap.needsUpdate,true)
})

test('both stationary purge streams stay attached to their outlet lips',()=>{
  const scene=new Scene(),mission=new Mission()
  const update=launchEffects(scene,{smoke:new Texture(),fields:new Texture()},[])
  const smoke=scene.children.find(obj=>obj instanceof InstancedMesh&&obj.geometry.hasAttribute('parameters')) as InstancedMesh
  const matrix=new Matrix4(),p=new Vector3()
  const ports=[mission.upper.clone(),mission.position.clone()]
  for(const [i,port] of ports.entries()){
    port.y+=i===0?purgePort.ship:purgePort.booster
    port.x+=Math.sin(purgePort.azimuth)*purgePort.radius
    port.z+=Math.cos(purgePort.azimuth)*purgePort.radius
  }
  for(const t of [0,.37,1,4.5,8.3,17,65.4]){
    update(t,mission,0)
    const gaps=[Infinity,Infinity]
    for(let i=0;i<smoke.count;i++){
      smoke.getMatrixAt(i,matrix)
      p.setFromMatrixPosition(matrix)
      for(let j=0;j<2;j++)gaps[j]=Math.min(gaps[j],p.distanceTo(ports[j]))
    }
    assert.ok(gaps.every(d=>d<.16),`outlet gaps at ${t}s: ${gaps}`)
  }
})
