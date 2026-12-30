import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { earthFrame, earthPosition, equator, polar } from '../src/earth'
import { trackAt } from '../src/track'

test('Earth-fixed horizon and solar directions remain continuous across the dateline',()=>{
  const east=earthFrame(),west=earthFrame()
  const t=3800,point=trackAt(t),camera=new Vector3(18,56,-47)
  const sunlit=east.set({...point,lon:180},t,camera)
  const other=west.set({...point,lon:-180},t,camera)
  assert.ok(east.eye.distanceTo(west.eye)<1e-8)
  assert.ok(east.localSun.distanceTo(west.localSun)<1e-12)
  assert.ok(Math.abs(sunlit-other)<1e-9)
  assert.ok(east.localSun.clone().applyMatrix3(east.basis).distanceTo(east.sun)<1e-12)
})

test('camera offsets use local metres on the ellipsoid including both poles',()=>{
  const frame=earthFrame()
  for(const lat of [-90,0,90]){
    const point={...trackAt(3800),alt:250000,lat}
    const zenith=new Vector3(0,100,0)
    frame.set(point,3800,zenith)
    const subpoint=earthPosition({...point,alt:0},new Vector3())
    assert.ok(Math.abs(subpoint.length()-(lat?polar:equator))<1e-8)
    assert.ok(Math.abs(frame.eye.distanceTo(subpoint)-250.1)<1e-8)
    assert.ok(Math.abs(frame.basis.determinant()-1)<1e-12)
    assert.ok(Math.abs(frame.localSun.length()-1)<1e-12)
  }
})
