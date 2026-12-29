import { strict as assert } from 'node:assert'
import test from 'node:test'
import { Box3, DoubleSide, Group, InstancedMesh, LOD, Matrix4, Mesh, MeshBasicMaterial,
  Raycaster, Texture, Vector2, Vector3 } from 'three'
import { createShip } from '../src/ship'
import { createHull } from '../src/shipParts'
import { createUpperPlume } from '../src/upperPlume'
import { V4 } from '../src/vehicle'

function near(value:number,target:number){
  assert.ok(Math.abs(value-target)<1e-5,`${value} != ${target}`)
}

test('V4 pressure liner and steel skin have matching openings without a windward window',()=>{
  const hull=createHull(V4)
  assert.deepEqual(hull.deck,[48.5,53,57.5])
  near(hull.hullRadius(54),4.5)
  near(hull.hullRadius(70),0)
  near(20+V4.boosterHeight+hull.doorY-hull.doorR,149.95)
  for(const offset of [0,.2]){
    const skin=new Mesh(hull.shipSkin(offset),new MeshBasicMaterial({side:DoubleSide}))
    const hit=(y:number,z:number)=>new Raycaster(new Vector3(0,y,0),new Vector3(0,0,z)).intersectObject(skin).length>0
    assert.ok(!hit(hull.doorY,-1)&&hit(hull.doorY,1))
    assert.ok(!hit(60,-1)&&hit(60,1))
    assert.ok(hit(54,-1)&&hit(64,-1))
  }
})

// Only decal and instrument texture baking needs a canvas. Meshes, materials,
// LOD selection, transforms and the hatch are the real game objects.
const textures={fields:new Texture(),grate:new Texture(),metal:new Texture()}
function buildStacks(){
  const noop=()=>{}
  const ctx={save:noop,translate:noop,fillRect:noop,fillText:noop,beginPath:noop,
    moveTo:noop,lineTo:noop,stroke:noop,restore:noop}
  const original=Object.getOwnPropertyDescriptor(globalThis,'document')
  Object.defineProperty(globalThis,'document',{value:{createElement:()=>({getContext:()=>ctx})},configurable:true})
  try{return [createShip(textures),createShip(textures,V4)]}
  finally{
    if(original)Object.defineProperty(globalThis,'document',original)
    else Reflect.deleteProperty(globalThis,'document')
  }
}

test('V3 and V4 have independent cabins, catch hardware and engine banks',()=>{
  const [old,current]=buildStacks()
  const matrix=new Matrix4(),p=new Vector3()
  const extent=(group:Group)=>new Box3().setFromObject(group).getSize(new Vector3())
  near(extent(old.booster).y,72.3)
  near(extent(old.ship).y,52.1)
  near(extent(current.booster).y,80)
  near(extent(current.ship).y,70)
  near(extent(current.ship).x,17.2)
  const {booster,ship}=current
  const fins=booster.getObjectByName('T-pattern grid fins') as InstancedMesh
  assert.equal(fins.count,3)
  for(let i=0;i<3;i++){
    fins.getMatrixAt(i,matrix)
    p.setFromMatrixPosition(matrix)
    near(p.y,68)
    near(p.z,i===2?4.55:0)
  }
  assert.equal((booster.getObjectByName('Hot stage / 40 struts') as InstancedMesh).count,40)
  const flaps=ship.getObjectByName('Forward flaps · 140°') as InstancedMesh
  for(let i=0;i<2;i++){
    flaps.getMatrixAt(i,matrix)
    p.setFromMatrixPosition(matrix)
    near(Math.atan2(p.x,p.z)*180/Math.PI,i===0?110:-110)
    const vertices=flaps.geometry.attributes.position
    for(let j=0;j<vertices.count;j++){
      p.fromBufferAttribute(vertices,j).applyMatrix4(matrix)
      if(p.y<V4.shipPin)assert.ok(Math.abs(p.x)<4.75)
    }
  }
  current.update(1,1,0,true)
  assert.ok(ship.getObjectByName('Annular decks')!.parent!.visible)
  assert.ok(!old.ship.getObjectByName('Annular decks')!.parent!.visible)

  const banks=(group:Group)=>group.children.filter(o=>o instanceof LOD).map(o=>o.children[0] as InstancedMesh)
  assert.deepEqual(banks(old.ship).map(b=>b.count),[3,3])
  const [cluster]=banks(booster)
  assert.equal(cluster.count,33)
  const [sea,vacuum]=banks(ship)
  assert.deepEqual([sea.count,vacuum.count],[3,6])
  const burn=createUpperPlume(ship,textures,V4)
  burn(2,9,1500,0)
  const jets=ship.children.at(-1) as InstancedMesh
  assert.equal(jets.count,9)
  for(let i=0;i<9;i++){
    const sl=i<3, bank=sl?sea:vacuum
    bank.getMatrixAt(sl?i:i-3,matrix)
    p.setFromMatrixPosition(matrix)
    near(Math.hypot(p.x,p.z),sl?.9:3.15)
    jets.getMatrixAt(i,matrix)
    near(p.distanceTo(new Vector3().setFromMatrixPosition(matrix)),0)
  }
  burn(4,3,600,0)
  assert.equal(jets.count,3)
  current.updateEngines(2,13,39,0,0,new Vector2(.13,.1))
  for(let i=0;i<33;i++){
    cluster.getMatrixAt(i,matrix)
    near(matrix.elements[5],i<13?Math.cos(Math.hypot(.13,.1)):1)
  }
  current.updateEngines(3,0,0,0,0)
  cluster.getMatrixAt(0,matrix)
  near(matrix.elements[5],1)
})
