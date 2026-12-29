import assert from 'node:assert/strict'
import test from 'node:test'
import { Raycaster, Texture, Vector3 } from 'three'
import { createBunker } from '../src/bunker'
import { V3,V4 } from '../src/vehicle'

test('the six console switches are individually reachable from both control room presets', t=>{
  // These stand-ins only cover the canvas used to paint the labels. Picking
  // uses the actual sloped console, baked button mesh and operator position.
  const noop=()=>{}
  const ctx={save:noop,restore:noop,translate:noop,scale:noop,fillRect:noop,fillText:noop,
    beginPath:noop,rect:noop,clip:noop,roundRect:noop,stroke:noop,
    createLinearGradient:()=>({addColorStop:noop})}
  const original=Object.getOwnPropertyDescriptor(globalThis,'document')
  Object.defineProperty(globalThis,'document',{value:{createElement:()=>({getContext:()=>ctx})},configurable:true})
  t.after(()=>{
    if(original)Object.defineProperty(globalThis,'document',original)
    else Reflect.deleteProperty(globalThis,'document')
  })
  for(const vehicle of [V3,V4]){
    const bunker=createBunker({fields:new Texture(),concrete:new Texture()},[new Texture(),new Texture()],vehicle)
    const {buttons,spawn}=bunker
    assert.equal(spawn.y,vehicle.bunkerY+1.7)
    assert.equal(bunker.keyCount,6)
    bunker.root.updateMatrixWorld(true)
    // The fourth key from the left is the guarded ignition button.
    const leftToRight=[0,2,3,1,4,5]
    let lastX=-Infinity
    for(const id of leftToRight){
      const point=new Vector3()
      for(let i=0;i<4;i++)point.add(new Vector3().fromBufferAttribute(buttons.geometry.attributes.position,4*id+i))
      buttons.localToWorld(point.multiplyScalar(.25))
      assert.ok(point.x>lastX)
      lastX=point.x
      const ray=new Raycaster(spawn,point.sub(spawn).normalize(),0,3.8)
      const hit=ray.intersectObject(buttons,false)[0]
      assert.ok(hit?.faceIndex!=null)
      assert.equal(Math.floor(hit.faceIndex/2),id)
    }
    bunker.unsubscribe()
  }
})
