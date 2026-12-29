import { strict as assert } from 'node:assert'
import test from 'node:test'
import { Color, Group, InstancedMesh, Matrix4, Mesh, Scene, ShaderMaterial, Texture, Vector3, type WebGLRenderer, type WebGLRenderTarget } from 'three'
import { purgePort } from '../src/airframe'
import { launchEffects } from '../src/effects'
import { createBoosterPlume } from '../src/plume'
import { createPlasma } from '../src/plasma'
import { COUNTDOWN_SECONDS, Mission } from '../src/flight'
import { towerReflection } from '../src/reflections'

test('booster exhaust tracks the firing rings, cuts off at staging and relights only for booster landing',()=>{
  const scene=new Scene(),m=new Mission()
  const update=createBoosterPlume(scene,new Texture())
  const jets=scene.children[0] as InstancedMesh
  function check(dt:number,count:number){
    m.update(dt)
    update(m.clock,m)
    assert.equal(jets.visible,count>0)
    if(!count)return
    assert.equal(jets.count,count+1) // Nozzle volumes plus the mixed wake.
    assert.ok(jets.position.equals(m.position)&&jets.quaternion.equals(m.attitude))
  }
  m.launch()
  check(COUNTDOWN_SECONDS-3,0)
  check(.6,3)
  check(.4,13)
  check(1,33)
  check(15,33)
  check(13,0)
  m.recover()
  check(1,0)
  check(5,13)
  check(12,3)
  check(9,0)
  m.reset()
  m.recover(true)
  check(1,0)
  check(25,0)
})

test('plasma follows airspeed in ship coordinates and clears on cooldown and reset',()=>{
  const m=new Mission(),ship=new Group()
  const update=createPlasma(ship,new Texture())
  const check=(visible:boolean)=>{
    update(m)
    assert.equal(ship.children.length,2)
    for(const mesh of ship.children){
      assert.equal(mesh.visible,visible)
      if(!visible)continue
      assert.ok(mesh instanceof Mesh&&mesh.material instanceof ShaderMaterial)
      const {wind,heat}=mesh.material.uniforms
      const velocity=wind.value.clone().applyQuaternion(m.upperAttitude)
      assert.ok(velocity.distanceTo(m.motion.clone().normalize())<1e-6)
      assert.equal(heat.value,m.heating)
    }
  }
  check(false)
  m.recover(true)
  m.update(6)
  check(true)
  m.update(7)
  check(false)
  m.update(14)
  check(false)
  m.reset()
  m.recover(true)
  m.update(8)
  check(true)
  m.reset()
  check(false)
})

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

test('launch steam wraps the booster, rolls up on both sides and stays at the pad',()=>{
  const scene=new Scene(),mission=new Mission()
  const update=launchEffects(scene,{smoke:new Texture(),fields:new Texture()},[])
  const smoke=scene.children.find(obj=>obj instanceof InstancedMesh&&obj.geometry.hasAttribute('parameters')) as InstancedMesh
  const props=smoke.geometry.getAttribute('parameters'),matrix=new Matrix4()
  mission.launch()
  function steamAt(clock:number){
    mission.update(clock-mission.clock)
    update(clock+COUNTDOWN_SECONDS,mission,0)
    const clouds:Vector3[]=[]
    for(let i=0;i<smoke.count;i++){
      if(props.getW(i)<2||props.getY(i)<.1)continue
      smoke.getMatrixAt(i,matrix)
      clouds.push(new Vector3().setFromMatrixPosition(matrix))
    }
    return clouds
  }
  assert.equal(steamAt(-2.6).length,0)
  const liftoff=steamAt(0)
  for(const sign of [-1,1]){
    assert.ok(liftoff.some(({x,y,z})=>sign*z>5&&Math.hypot(x,z)<20&&y>35))
  }
  const rising=steamAt(1)
  for(const sign of [-1,1]){
    assert.ok(rising.some(({x,y})=>sign*x>100&&y>75))
  }
  const clearing=steamAt(9)
  assert.ok(clearing.length>0&&clearing.every(p=>p.y<mission.position.y))
  assert.equal(steamAt(24).length,0)
})
