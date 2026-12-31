import assert from 'node:assert/strict'
import test from 'node:test'
import { InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Raycaster, Scene, ShaderLib, Texture, Vector3, type WebGLRenderer } from 'three'
import { launchSite, padBoundary, padOffsetX, padOffsetZ } from '../src/launchSite'
import { makeTerrain, shoreDistance, terrainHeight } from '../src/terrain'
import { lightDirection } from '../src/earth'
import { V3, V4 } from '../src/vehicle'
import { Walker } from '../src/walker'

test('the two terrain meshes meet along one shared row while standalone sites retain the full ground', t=>{
  // The yard mask only writes to its canvas. Exercise actual geometry, draw
  // ranges and instance buffers without needing a WebGL context.
  const ctx=new Proxy({},{get:()=>()=>{}})
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document')
  Object.defineProperty(globalThis,'document',{value:{createElement:()=>({getContext:()=>ctx})},configurable:true})
  t.after(()=>{
    if(previous)Object.defineProperty(globalThis,'document',previous)
    else Reflect.deleteProperty(globalThis,'document')
  })
  const edges=[V3,V4].map(vehicle=>{
    const scene=new Scene()
    const yard=makeTerrain(scene,{sand:new Texture()},{value:0},vehicle)
    t.after(()=>yard.dispose())
    const offsetX=vehicle===V3?0:padOffsetX,offsetZ=vehicle===V3?0:padOffsetZ
    const ground=scene.children.find(o=>o instanceof Mesh&&!(o instanceof InstancedMesh)) as Mesh
    const {index,drawRange,attributes:{position,normal,uv,shore}}=ground.geometry
    const material=ground.material as MeshStandardMaterial
    const shader={...ShaderLib.standard,uniforms:{}} as Parameters<typeof material.onBeforeCompile>[0]
    material.onBeforeCompile(shader,{} as WebGLRenderer)
    yard.setTime(53.25)
    assert.equal(shader.uniforms.uTide.value,53.25)
    assert.equal(shader.uniforms.uGroundSun.value,lightDirection)
    assert.ok(index)
    assert.equal(drawRange.start,0)
    assert.ok(drawRange.count>=index.count)
    yard.setPaired(true)
    const edge=new Map<number,number[]>()
    let min=Infinity,max=-Infinity
    for(let i=drawRange.start;i<drawRange.start+drawRange.count;i++){
      const k=index.getX(i),z=position.getZ(k)+offsetZ
      min=Math.min(min,z);max=Math.max(max,z)
      if(z===padBoundary){
        const x=position.getX(k),y=position.getY(k)
        assert.ok(Math.abs(y+.016-terrainHeight(x,z-offsetZ,vehicle))<.00001)
        assert.equal(shore.getX(k),Math.fround(shoreDistance(x+offsetX,z)))
        edge.set(x+offsetX,[y,normal.getX(k),normal.getY(k),normal.getZ(k),uv.getX(k),uv.getY(k),shore.getX(k)])
      }
    }
    assert.equal(vehicle===V3?max:min,padBoundary)
    assert.ok(edge.size>0)
    const matrix=new Matrix4()
    for(const object of scene.children)if(object instanceof InstancedMesh){
      for(let i=0;i<object.count;i++){
        object.getMatrixAt(i,matrix)
        const z=matrix.elements[14]+offsetZ
        assert.ok(vehicle===V3?z<padBoundary:z>padBoundary)
        assert.ok(shoreDistance(matrix.elements[12]+offsetX,z)<-47)
      }
    }
    // Each aperture still matches its own trench, even on a common grid.
    const {trenchX,trenchZ}=launchSite(vehicle)
    const ray=new Raycaster(new Vector3(0,10,0),new Vector3(0,-1,0))
    ray.ray.origin.set(trenchX-.2,10,trenchZ-.2)
    assert.equal(ray.intersectObject(ground).length,0)
    ray.ray.origin.x+=.4
    assert.ok(ray.intersectObject(ground).length)
    yard.setPaired(false)
    assert.deepEqual(drawRange,{start:0,count:index.count})
    return edge
  })
  assert.deepEqual(edges[0],edges[1])
})

test('both local frames lead over a low foredune and beach to the same level Gulf',()=>{
  for(const worldZ of [0,90,padBoundary-1,padBoundary,padBoundary+1,padOffsetZ,920]){
    const coast=-shoreDistance(0,worldZ)
    assert.ok(coast>300&&coast<420)
    assert.ok(shoreDistance(coast-.1,worldZ)<0&&shoreDistance(coast+.1,worldZ)>0)
    const sea=terrainHeight(coast+200,worldZ)
    assert.equal(sea,-1.6)
    assert.ok(terrainHeight(coast-75,worldZ)>sea+2)
    let previous=sea
    for(let offset=80;offset>=-120;offset--){
      const x=coast+offset,y=terrainHeight(x,worldZ)
      assert.ok(Math.abs(y-previous)<.35)
      assert.ok(Math.abs(y-terrainHeight(x-padOffsetX,worldZ-padOffsetZ,V4))<1e-8)
      if(offset>=0)assert.equal(y,sea)
      previous=y
    }
  }
})

test('each pad lets the player cross its dunes and stops them at the tide line',()=>{
  for(const vehicle of [V3,V4]){
    const walker=new Walker(vehicle)
    const coast=vehicle===V3?-shoreDistance(0,0):-shoreDistance(padOffsetX,padOffsetZ)
    const x=coast-110,y=terrainHeight(x,0,vehicle)+1.7
    walker.place(new Vector3(x,y,0),new Vector3(x,y,-1))
    walker.keys.add('KeyD')
    for(let i=0;i<1800;i++)walker.advance(1/60,false)
    assert.ok(walker.feet.x>coast-.1&&walker.feet.x<=coast)
    assert.equal(walker.grounded,true)
    assert.equal(walker.floor(coast+.01,0,0,false),Infinity)
  }
})
