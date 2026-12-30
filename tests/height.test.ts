import assert from 'node:assert/strict'
import test from 'node:test'
import {surfaceHeight} from '../src/surfaceHeight'
import {trackAt} from '../src/track'

test('Flight 15 clearance uses the local sea surface instead of bathymetry',()=>{
  // The Atlantic is roughly 4,909 m deep at the insertion subpoint.
  assert.equal(surfaceHeight(1590),-5)
  assert.equal(surfaceHeight(77757),3)
  assert.equal(surfaceHeight(54852),-106)
  assert.equal(surfaceHeight(-15),-23)
  assert.equal(surfaceHeight(81154),-23)
  assert.equal(surfaceHeight(90000),surfaceHeight(81154))
})

test('the ground profile resolves the Tibetan Plateau and interpolates subsecond values',()=>{
  const point=trackAt(32000)
  assert.ok(Math.abs(point.lat-30.2214)<.001&&Math.abs(point.lon-82.8548)<.001)
  // About 4730.9 m orthometric elevation plus -25.1 m geoid undulation.
  assert.equal(surfaceHeight(32000),4706)
  assert.equal(surfaceHeight(32000.25),4694.5)
  assert.equal(surfaceHeight(32001),4660)
  assert.equal(surfaceHeight(32024),5606)
  assert.ok(Math.abs(point.alt-surfaceHeight(32000)-259275.3)<.2)
})
