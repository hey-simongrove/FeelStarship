import assert from 'node:assert/strict'
import test from 'node:test'
import { trackAt } from '../src/track'

function near(value:number,expected:number,epsilon=1e-6){
  assert.ok(Math.abs(value-expected)<epsilon,`${value} differs from ${expected}`)
}

test('Flight 15 matches the recorded ascent, corrected orbital positions and return',()=>{
  // Independent knots from StarDash flight15-derived.csv. The middle three
  // are corrected lat_track / lon_track positions, not the raw outliers.
  for(const [t,lat,lon,alt,speed,inertial,climb] of [
    [29.461,25.995747,-97.156988,1907.975899,135.60,478.74,127.78],
    [489.468,22.115949,-85.49679,162524.225636,7122.60,7534.86,210.51],
    [1609.487,-13.48324,-23.145161,276665.083695,7312.63,7727.35,5.03],
    [12479.868,-16.6733369,-63.0044622,275220.716668,7316.77,7731.84,3.69],
    [14049.894,-19.4947707,43.2357123,264724.389676,7336.70,7751.51,-13.82],
    [56321.717,-30.6419807,169.1269783,267390.783857,7335.96,7753.23,-8.79],
    [80085.397,27.621592,-139.38363,75570.628199,7163.17,7568.70,-34.14],
    [81136.815,25.996833,-97.158057,263.780452,60.48,427.86,-57.15],
  ]){
    const sample=trackAt(t)
    near(sample.lat,lat,1e-8)
    near(sample.lon,lon,1e-8)
    near(sample.alt,alt,.00501)
    near(sample.speed,speed)
    near(sample.inertial,inertial)
    near(sample.climb,climb)
  }
})

test('orbit count starts at insertion and tracks equator passages, independent of the longitude seam',()=>{
  assert.equal(trackAt(1589.999).lap,0)
  const insertion=trackAt(1590)
  assert.equal(insertion.lap,1)
  near(insertion.period,5382.35,.01)
  assert.equal(trackAt(1590+insertion.period).lap,2)
  let prev=insertion,wraps=0
  for(let t=1591;t<77757;t++){
    const point=trackAt(t)
    assert.ok(point.lon>=-180&&point.lon<180)
    const jump=point.lon-prev.lon
    if(jump< -180)wraps++
    const east=jump< -180?jump+360:jump
    assert.ok(east>.04&&east<.09)
    assert.ok(point.heading>0&&point.heading<Math.PI)
    assert.ok(Math.abs(point.heading-prev.heading)<.001)
    assert.ok(point.alt>248000&&point.alt<278400)
    assert.ok(point.inertial>7700&&point.inertial<7800)
    assert.ok(point.lap===prev.lap||point.lap===prev.lap+1)
    prev=point
  }
  assert.equal(wraps,13)
  assert.equal(prev.lap,15)
  near(prev.period,5370.50,.01)
})

test('the two unsampled tower intervals respect liftoff and catch rather than drifting through the stand',()=>{
  const start=trackAt(0),end=trackAt(81154)
  assert.deepEqual(trackAt(-60),start)
  assert.deepEqual(trackAt(90000),end)
  assert.equal(start.alt,95)
  assert.equal(start.speed,0)
  assert.equal(end.speed,0)
  assert.equal(end.climb,0)
  near(end.alt,105.071989,.005)
  near(end.lat,25.996882)
  near(end.lon,-97.158027)
  assert.ok(Math.hypot(trackAt(5).lat-start.lat,trackAt(5).lon-start.lon)*111320<.2)
  for(let t=0;t<29.461;t+=.1){
    const sample=trackAt(t)
    assert.ok(sample.alt>=start.alt&&sample.climb>=0&&sample.speed>=sample.climb)
  }
  for(let t=81136.815;t<81154;t+=.1){
    const sample=trackAt(t)
    assert.ok(sample.alt>=end.alt&&sample.alt<=263.78&&sample.climb<=0)
    assert.ok(sample.alt>=trackAt(t+.1).alt)
  }
})
