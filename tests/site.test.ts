import assert from 'node:assert/strict'
import test from 'node:test'
import { Mesh, MeshStandardMaterial, PerspectiveCamera, ShaderLib, Texture, Vector3, type WebGLRenderer } from 'three'
import { launchOverview, overviewAngle, overviewFov } from '../src/launchSite'
import { createSite } from '../src/site'
import { V3, V4 } from '../src/vehicle'

test('each launch site contains just its selected stack, held on the pad until launch', t=>{
  // Use the real site geometry and mission. Only texture painting needs the DOM.
  const noop=()=>{}
  const ctx={save:noop,restore:noop,translate:noop,scale:noop,fillRect:noop,fillText:noop,
    beginPath:noop,rect:noop,clip:noop,roundRect:noop,stroke:noop,moveTo:noop,lineTo:noop,
    setTransform:noop,setLineDash:noop,strokeRect:noop,bezierCurveTo:noop,quadraticCurveTo:noop,
    ellipse:noop,fill:noop,closePath:noop,createLinearGradient:()=>({addColorStop:noop})}
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document')
  Object.defineProperty(globalThis,'document',{value:{createElement:()=>({getContext:()=>ctx})},configurable:true})
  t.after(()=>{
    if(previous)Object.defineProperty(globalThis,'document',previous)
    else Reflect.deleteProperty(globalThis,'document')
  })
  const textures={fields:new Texture(),finish:new Texture(),metal:new Texture(),grate:new Texture(),sand:new Texture(),concrete:new Texture()}
  const feeds=[new Texture(),new Texture()]
  for(const vehicle of [V3,V4]){
    const site=createSite(vehicle,textures,feeds,{value:0})
    const {root,mission,ship}=site
    const stages:string[]=[]
    root.traverse(obj=>{
      if(/^(Super Heavy|Starship) V\d+$/.test(obj.name))stages.push(obj.name)
    })
    assert.deepEqual(stages,['Super Heavy '+vehicle.id,'Starship '+vehicle.id])
    assert.deepEqual(ship.booster.position.toArray(),[0,20,0])
    assert.deepEqual(ship.ship.position.toArray(),[0,20+vehicle.boosterHeight,0])
    for(let i=0;i<2;i++){
      mission.update(30)
      assert.equal(mission.phase,'STANDBY')
      assert.equal(mission.primaryAction,'launch')
      assert.equal(mission.clock,-vehicle.countdown)
      assert.equal(mission.engines,0)
      assert.equal(mission.upperEngines,0)
      assert.equal(mission.clamps,0)
      assert.ok(mission.position.equals(ship.booster.position))
      assert.ok(mission.upper.equals(ship.ship.position))
      mission.launch()
      mission.update(1)
      assert.equal(mission.phase,'COUNTDOWN')
      mission.reset()
    }
    // Exercise the real material bindings through cooldown and reset.
    const skin=ship.ship.getObjectByName(ship.ship.name+' / steel and ceramic shield') as Mesh
    const material=skin.material as MeshStandardMaterial
    const shader={...ShaderLib.standard,uniforms:{}} as Parameters<typeof material.onBeforeCompile>[0]
    material.onBeforeCompile(shader,{} as WebGLRenderer)
    const {uFrost,uHeatTrace,uSkinHeat,uFinish}=shader.uniforms
    assert.equal(uFinish.value,textures.finish)
    assert.equal(uFrost.value,1)
    ship.update(1,0,0,false,0,undefined,.78,0)
    ship.update(2,0,0,false,0,undefined,.03,0)
    assert.equal(uSkinHeat.value,.03)
    assert.equal(uHeatTrace.value,.78)
    assert.equal(uFrost.value,0)
    ship.update(3,0,0,false)
    assert.equal(uHeatTrace.value,0)
    assert.equal(uFrost.value,1)
    site.dispose()
  }
})

test('both single-vehicle presets keep the stack and tower in frame in portrait and landscape',()=>{
  for(const vehicle of [V3,V4])for(const aspect of [390/844,.74,1,16/9,2.8]){
    for(const preview of [true,false])for(const pitch of [.034,-.178]){
      const {radius,targetY}=launchOverview(vehicle,aspect,preview)
      const target=new Vector3(0,targetY,-7)
      const camera=new PerspectiveCamera(overviewFov,aspect,.15,8500)
      camera.position.setFromSphericalCoords(radius,Math.PI/2-pitch,overviewAngle).add(target)
      camera.lookAt(target)
      camera.updateMatrixWorld()
      for(const [y,z] of [[0,0],[20+vehicle.boosterHeight+vehicle.shipHeight,0],[vehicle===V4?190:146,-18.5]]){
        const p=new Vector3(0,y,z).project(camera)
        assert.ok(Math.abs(p.x)<.5&&Math.abs(p.y)<1&&p.z<1,`${vehicle.id} at ${aspect}: ${p.toArray()}`)
      }
    }
  }
})
