import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, InstancedMesh, Matrix4, Texture, Vector3 } from 'three'
import { createTower } from '../src/tower'
import { Walker } from '../src/walker'
import { V3, V4 } from '../src/vehicle'

test('the V4 roof, bridge, SQD, catch rails and tanks match the working site', t => {
  // Station stencils are the only part of tower assembly that needs a canvas.
  const labels:string[]=[]
  const ctx={save(){},restore(){},translate(){},fillRect(){},fillText(s:string){labels.push(s)}}
  Object.assign(globalThis,{document:{createElement:()=>({getContext:()=>ctx})}})
  t.after(()=>Reflect.deleteProperty(globalThis,'document'))
  const {root,update}=createTower({concrete:new Texture(),grate:new Texture()},V4)
  const bounds=new Box3().setFromObject(root,true)
  assert.ok(Math.abs(bounds.max.y-190)<.001)
  assert.ok(labels.includes('L2   150 m')&&labels.includes('L3   176 m'))
  const boxes=root.getObjectByName('Pad 2 / box') as InstancedMesh
  const drums=root.getObjectByName('Pad 2 / drum') as InstancedMesh
  const matrix=new Matrix4(), p=new Vector3()
  function count(mesh:InstancedMesh, match:(x:number,y:number,z:number)=>boolean){
    let hits=0
    for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,matrix)
      p.setFromMatrixPosition(matrix)
      if(match(p.x,p.y,p.z))hits++
    }
    return hits
  }
  const close=(a:number,b:number)=>Math.abs(a-b)<.001
  assert.equal(count(drums,(x,y,z)=>x< -90&&close(y,13.69)&&z< -60),8)
  assert.equal(count(drums,(x,y)=>close(x,-130)&&close(y,4.41)&&close(Math.abs(matrix.elements[4]),25.28)),6)
  const bridge=()=>count(boxes,(x,y,z)=>close(x,0)&&close(y,150.005)&&close(z,-4.55))
  const coupling=()=>count(boxes,(x,y,z)=>close(x,-.03)&&close(y,107.97)&&close(z,-4.59))
  assert.equal(bridge(),1)
  assert.equal(coupling(),1)
  update({time:1,night:0,height:162,spread:0,sled:-4.5,damper:.6,pusher:0,
    stand:false,bridge:1,sqd:1,clamps:1,elevator:176,wet:1})
  assert.equal(bridge(),0)
  assert.equal(coupling(),0)
  assert.equal(count(boxes,(x,y,z)=>close(Math.abs(x),5.23)&&close(y,161.375)&&close(z,-4.5)),2)
})

test('V4 trench ramps and expanded storage yard have matching ground collisions',()=>{
  const v4=new Walker(V4),v3=new Walker(V3)
  for(const side of [-1,1]){
    assert.equal(v4.floor(side*36,7.25,0,false),-1)
    assert.equal(v3.floor(side*36,7.25,0,false),0)
    assert.equal(v4.floor(side*22,0,0,false),-8)
    assert.equal(v4.floor(side*38,0,0,false),0)
  }
  assert.equal(v4.floor(-148,-79,0,false),Infinity)
  assert.equal(v4.floor(-130,-14,0,false),Infinity)
  assert.equal(v4.floor(-130,-18,0,false),0)
})
