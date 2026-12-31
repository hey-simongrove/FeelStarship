import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, Raycaster, Scene, ShaderLib, Texture, Vector3, type WebGLRenderer } from 'three'
import { launchOverview, overviewFov, padOffsetX, padOffsetZ, padSpacing, padBoundary } from '../src/launchSite'
import { events } from '../src/missionTime'
import { createRange, createSite } from '../src/site'
import { V3, V4, type Vehicle } from '../src/vehicle'

function setup(t:TestContext){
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
  function build(vehicle:Vehicle){
    const site=createSite(vehicle,textures,feeds,{value:0})
    t.after(()=>site.dispose())
    return site
  }
  return {textures,build}
}

test('each launch site contains just its selected stack, held on the pad until launch',t=>{
  const {textures,build}=setup(t)
  for(const vehicle of [V3,V4]){
    const site=build(vehicle)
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
  }
})

for(const first of [V3,V4])test(first.id+' preview starts with two complete, independently running pads',t=>{
  const {build}=setup(t)
  const scene=new Scene()
  const range=createRange(scene,build)
  const selected=range.select(first)
  assert.equal(selected.root.position.length(),0)
  const second=first===V3?V4:V3
  const other=range.neighbor
  assert.equal(other.vehicle,second)
  assert.equal(scene.children.length,2)
  for(const site of [selected,other]){
    assert.equal(site.root.parent,scene)
    for(const child of [site.tower.root,site.bunker.root,site.ship.booster,site.ship.ship]){
      assert.equal(child.parent,site.root)
    }
  }
  assert.ok(Math.abs(selected.root.position.distanceTo(other.root.position)-padSpacing)<1e-6)
  selected.mission.launch()
  selected.player.doorTarget=1
  selected.feedOffset=2
  range.advance(1)
  assert.equal(range.select(second),other)
  assert.equal(range.neighbor,selected)
  assert.equal(other.root.position.length(),0)
  assert.equal(other.mission.phase,'STANDBY')
  assert.equal(other.player.door,0)
  assert.equal(other.feedOffset,0)
  range.advance(first.countdown)
  selected.update(first.countdown+1,1)
  other.update(first.countdown+1,1)
  assert.equal(selected.mission.mode,'flight')
  assert.ok(selected.ship.booster.position.y>20)
  assert.equal(other.ship.booster.position.y,20)
  other.mission.launch()
  range.advance(1)
  assert.equal(range.select(first),selected)
  assert.equal(selected.feedOffset,2)
  assert.equal(selected.player.door,1)
  selected.mission.reset()
  assert.equal(other.mission.mode,'count')
  assert.ok(Math.abs(other.mission.clock+second.countdown-1)<1e-6)
  assert.equal(scene.children.length,2)
})

test('both tower beams cover their bright cores when viewed through the wide end from the bunker',t=>{
  const {build}=setup(t)
  for(const vehicle of [V3,V4]){
    const site=build(vehicle)
    site.update(0,1)
    const beams=site.root.getObjectByName('Pad floodlight beams') as InstancedMesh
    const eye=site.bunker.spawn,pose=new Matrix4()
    for(const i of [2,3]){
      beams.getMatrixAt(i,pose)
      // Look 85% down the axis. From this angle the ray enters through
      // the end cap, so the front-facing wall alone would miss it.
      const point=new Vector3(0,-.35,0).applyMatrix4(pose)
      const ray=new Raycaster(eye,point.clone().sub(eye).normalize(),0,eye.distanceTo(point))
      assert.ok(ray.intersectObject(beams).some(hit=>hit.instanceId===i),vehicle.id+' beam '+i)
    }
  }
})

test('walking between pads preserves position, direction and input in either direction',t=>{
  const range=createRange(new Scene(),setup(t).build)
  const a=range.select(V3),b=range.neighbor
  a.player.feet.set(29,0,padBoundary+.5)
  a.player.view.y=2.1
  a.player.keys.add('KeyW')
  a.player.dragX=.6
  assert.equal(range.crossing(),V4)
  range.select(V4,true)
  assert.equal(range.crossing(),undefined)
  assert.deepEqual(b.player.feet.toArray(),[29-padOffsetX,0,padBoundary+.5-padOffsetZ])
  assert.equal(b.player.view.y,2.1)
  assert.ok(b.player.keys.has('KeyW'))
  assert.equal(b.player.dragX,.6)
  b.player.feet.z-=1
  assert.equal(range.crossing(),V3)
  range.select(V3,true)
  assert.equal(range.crossing(),undefined)
  assert.deepEqual(a.player.feet.toArray(),[29,0,padBoundary-.5])
})

test('preview and in-game overview separate both towers and rockets',()=>{
  for(const vehicle of [V3,V4])for(const [aspect,footer] of [[320/640,120/640],[390/844,120/844],[.74,.15],[1,.14],[16/9,.1],[844/390,108/390],[2.8,.11]]){
    for(const preview of [true,false]){
      const {angle,radius,targetY,tilt,yaw}=launchOverview(vehicle,aspect,preview,footer)
      const target=new Vector3(0,targetY,-7)
      for(const pitch of preview?[.034,-.178]:[tilt]){
        const camera=new PerspectiveCamera(overviewFov,aspect,.15,8500)
        camera.position.setFromSphericalCoords(radius,Math.PI/2-pitch,angle).add(target)
        camera.lookAt(target)
        camera.rotateOnWorldAxis(camera.up,yaw)
        camera.updateMatrixWorld()
        for(const spec of [V3,V4]){
          const side=spec===vehicle?0:spec===V4?1:-1
          const project=(y:number,z=0)=>new Vector3(side*padOffsetX,y,z+side*padOffsetZ).project(camera)
          for(const p of [project(0),project(20+spec.boosterHeight+spec.shipHeight),project(spec===V4?190:146,-18.5)]){
            assert.ok(Math.abs(p.x)<(side?.9:.5)&&Math.abs(p.y)<1&&p.z<1,
              vehicle.id+' at '+aspect+' sees '+spec.id+' at '+p.toArray())
          }
          if(!preview)assert.ok(project(0).y>2*footer-1,'the launch mount must clear the bottom bar')
          if(side)assert.ok(Math.abs(project(75).x-target.clone().project(camera).x)>.5)
          const separation=Math.abs(project(75).x-project(75,-18.5).x)
          const distance=-(new Vector3(side*padOffsetX,75,side*padOffsetZ).applyMatrix4(camera.matrixWorldInverse)).z
          const rocketWidth=9*camera.projectionMatrix.elements[0]/distance
          assert.ok(separation>rocketWidth)
        }
      }
    }
  }
})

test('orbital hardware, cabin exploration and automatic control-room cameras stay local to the selected pad',t=>{
  const {build}=setup(t)
  for(const vehicle of [V3,V4]){
    const site=build(vehicle),{mission,ship,player}=site
    const crew=ship.ship.getObjectByName(ship.ship.name+' / steel and ceramic shield')!
    const bay=ship.ship.getObjectByName('Orbital cargo configuration')!
    const cabin=ship.ship.getObjectByName('Annular decks')!.parent!
    site.update(0,1)
    assert.ok(bay.visible&&!crew.visible&&!cabin.visible)
    player.feet.set(0,vehicle.deckY,1)
    site.update(1,1,true)
    assert.ok(!bay.visible&&crew.visible&&cabin.visible)
    mission.seek(3840)
    site.update(2,0)
    assert.ok(bay.visible&&!crew.visible&&!cabin.visible)
    assert.equal(site.feedOffset,vehicle===V3?2:3)
    site.feedOffset=1
    mission.seek(events.catch-1)
    assert.equal(site.feedOffset,1)
    site.resetFeeds()
    assert.equal(site.feedOffset,vehicle===V3?3:4)
    mission.reset()
    assert.equal(site.feedOffset,0)
    mission.orbital=false
    site.update(3,1)
    assert.ok(crew.visible&&!bay.visible)
  }
})
