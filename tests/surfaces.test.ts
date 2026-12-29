import assert from 'node:assert/strict'
import test from 'node:test'
import { LinearMipmapLinearFilter, RepeatWrapping } from 'three'
import { createTextures, noise } from '../src/textures'

test('directional fields wrap independently along the two sheet axes',()=>{
  for(const [x,y] of [[.25,.75],[-2.375,18.125],[63.875,-.125]]){
    assert.equal(noise(x,y,63,7),noise(x+64,y,63,7))
    assert.equal(noise(x,y,63,7),noise(x,y+8,63,7))
  }
})

test('the finish atlas has continuous edges, directional hairlines and vertical drainage',()=>{
  const {finish}=createTextures()
  assert.equal(finish.wrapS,RepeatWrapping)
  assert.equal(finish.wrapT,RepeatWrapping)
  assert.equal(finish.minFilter,LinearMipmapLinearFilter)
  assert.equal(finish.generateMipmaps,true)
  const {width:w,height:h,data}=finish.image
  const variation=(channel:number)=>{
    let x=0,y=0,seamX=0,seamY=0
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const k=(j*w+i)*4+channel
      const dx=Math.abs(data[k]-data[i===w-1?k-4*(w-1):k+4])
      const dy=Math.abs(data[k]-data[j===h-1?k-4*w*(h-1):k+4*w])
      if(i===w-1)seamX+=dx
      if(j===h-1)seamY+=dy
      x+=dx
      y+=dy
    }
    // No edge may introduce a discontinuity larger than the field's grain.
    assert.ok(x>0&&y>0&&seamX*w<1.5*x&&seamY*h<1.5*y)
    return x/y
  }
  assert.ok(variation(0)<.85)
  assert.ok(variation(1)<.4)
  assert.ok(Math.abs(variation(2)-1)<.1)
  assert.ok(variation(3)>5)
})
