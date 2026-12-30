import { strict as assert } from 'node:assert'
import test from 'node:test'
import { Vector3 } from 'three'
import { earthFrame, earthPosition, equator, polar } from '../src/earth'
import { Mission, clockLabel } from '../src/flight'
import { events } from '../src/orbit'
import { trackAt } from '../src/track'
import { flightTrack, recordedTime, trackWindow } from '../src/missionTime'
import { V3, V4 } from '../src/vehicle'
import { CATCH_Z } from '../src/recovery'
import { surfaceHeight } from '../src/surfaceHeight'

for(const vehicle of [V3,V4])test(vehicle.id+' completes one orbit, returns on the recorded approach and reaches the tower',()=>{
  const m=new Mission(vehicle,true)
  m.launch()
  m.update(vehicle.countdown)
  function advance(time:number,phase:string,engines:number){
    m.update(time-m.clock)
    assert.equal(m.clock,time)
    assert.equal(m.phase,phase)
    assert.equal(m.upperEngines,engines)
    assert.equal(m.canCatch,false)
    assert.equal(m.canShip,false)
    assert.ok(Math.abs(m.upperAttitude.length()-1)<1e-6)
  }
  advance(58,'MAX Q',0)
  assert.ok(m.track.alt>8000&&m.track.alt<10000)
  assert.equal(m.separated,false)
  advance(139,'HOT STAGING',0)
  assert.equal(m.engines,3)
  advance(141,'HOT STAGING',vehicle.upperEngines)
  assert.equal(m.separated,true)
  assert.ok(m.track.alt>59000&&m.track.alt<62000)
  assert.ok(Math.abs(m.position.distanceTo(m.upper)-vehicle.boosterHeight)<1e-6)
  advance(300,'SHIP ASCENT',vehicle.upperEngines)
  advance(489,'COAST',0)
  assert.equal(m.upperThrust,0)
  advance(1570,'INSERTION',1)
  advance(1590,'IN ORBIT',0)
  assert.ok(m.track.alt>276000&&m.track.alt<277000)
  assert.equal(m.track.lap,1)
  const start=m.track
  assert.ok(Math.abs(events.deorbit-events.orbit-start.period)<.5)
  advance(events.deorbit-.01,'IN ORBIT',0)
  assert.equal(m.track.lap,1)
  assert.ok(Math.abs(m.track.lat-start.lat)<.6)
  assert.ok(start.lon-m.track.lon>21&&start.lon-m.track.lon<24)
  m.seek(events.deploy-.01)
  advance(2101,'PAYLOAD DEPLOY',0)
  advance(4659.9,'PAYLOAD DEPLOY',0)
  advance(4660,'IN ORBIT',0)
  advance(events.deorbit,'DEORBIT',1)
  assert.equal(m.track.lap,1)
  assert.equal(recordedTime(m.clock),77757)
  advance(events.shutdown,'DESCENT',0)
  advance(events.entry,'ATMOSPHERIC ENTRY',0)
  advance(events.entry+454,'ATMOSPHERIC ENTRY',0)
  assert.ok(m.heating>.25)
  advance(events.landing-6,'BELLY FLOP',0)
  advance(events.landing,'FLIP',3)
  advance(events.landing+10,'LANDING BURN',2)
  advance(events.catch-1,'LANDING BURN',1)
  advance(events.catch,'SHIP CAUGHT',0)
  assert.equal(m.pinGap,0)
  assert.equal(m.upper.z,CATCH_Z)
  assert.equal(m.spread,0)
  assert.ok(m.transfer)
  m.update(m.settle)
  assert.equal(m.primaryAction,'lower')
  m.lower()
  m.update(80)
  assert.equal(m.primaryAction,'reset')
  m.reset()
  assert.deepEqual(m,new Mission(vehicle,true))
})

test('time scaling only advances its own mission, seeking is reversible, and a warp stops before landing',()=>{
  const a=new Mission(V3,true),b=new Mission(V4,true)
  a.seek(0);b.seek(1590)
  a.rate=300
  b.rate=0
  const state=b.track
  for(let i=0;i<600;i++){a.update(1/60);b.update(1/60)}
  assert.equal(a.clock,3000)
  assert.equal(b.clock,1590)
  assert.deepEqual(b.track,state)
  b.seek(3000)
  assert.deepEqual(a.track,b.track)
  b.seek(3800)
  b.seek(1590)
  assert.deepEqual(b.track,state)
  a.update((events.landing-6-a.clock)/a.rate)
  assert.equal(a.clock,events.landing-6)
  assert.equal(a.rate,1)
  assert.equal(a.upperEngines,0)
  assert.equal(clockLabel(a.clock),'T+02:52:25')
  assert.equal(clockLabel(3600),'T+01:00:00')
  assert.equal(clockLabel(489),'T+08:09.0')
})

test('final approach stays in the launch complex and the catch pins reach their rail continuously',()=>{
  const m=new Mission(V3,true)
  m.seek(events.catch-43)
  const p=m.upper.clone()
  for(let i=1;i<=4300;i++){
    m.seek(events.catch-43+i*.01)
    assert.ok(m.upper.distanceTo(p)<2.5)
    assert.ok(m.upper.y<=p.y+.01)
    p.copy(m.upper)
  }
})

test('the optional terminal sequence activates water, commands startup and releases at T+0',()=>{
  for(const spec of [V3,V4]){
    const m=new Mission(spec,true)
    m.launch(30)
    assert.equal(m.countdown,30)
    assert.equal(m.delugeAt,-17)
    assert.equal(m.ignitionAt,-3)
    assert.equal(m.bridge,0)
    assert.equal(m.primaryAction,'abort')
    m.update(12.9)
    assert.equal(m.water,false)
    m.update(.1)
    assert.equal(m.phase,'DELUGE')
    assert.equal(m.water,true)
    assert.equal(m.bridge,1)
    m.update(14)
    assert.equal(m.phase,'IGNITION')
    assert.equal(m.wet,1)
    assert.equal(m.engines,0) // The startup command precedes the first visible flame.
    m.update(.5)
    assert.equal(m.engines,3)
    assert.equal(m.spread,32)
    assert.equal(m.clamps,0)
    m.update(2.5)
    assert.equal(m.clock,0)
    assert.equal(m.engines,33)
    assert.equal(m.position.y,20)
    assert.ok(m.fuel<spec.fuelTonnes)
    m.update(13)
    assert.equal(m.water,false)
    assert.equal(m.wet,0)
    m.reset()
    assert.equal(m.countdown,spec.countdown)
    m.launch()
    assert.equal(m.clock,-spec.countdown)
    assert.equal(m.delugeAt,spec.delugeAt)
    m.reset()
    m.launch(30)
    m.update(29)
    m.reset()
    assert.deepEqual(m,new Mission(spec,true))
  }
})

test('a split frame crosses the warp limiter, rail contact and damper loading without losing time',()=>{
  const m=new Mission(V3,true)
  function play(dt:number,duration:number){
    m.seek(events.landing-11)
    m.rate=300
    for(let i=0;i<Math.round(duration/dt);i++)m.update(dt)
    return [m.clock,m.caughtTime,m.pinGap,m.pitch,m.upper.y,m.railY]
  }
  for(const duration of [1,24,25]){
    const single=play(duration,duration)
    for(const fps of [24,60,144]){
      const split=play(1/fps,duration)
      single.forEach((n,i)=>assert.ok(Math.abs(n-split[i])<1e-7))
    }
    assert.equal(m.rate,1)
  }
  assert.equal(m.mode,'caught')
  assert.ok(Math.abs(m.caughtTime-59/60)<1e-8)
})

for(const vehicle of [V3,V4])test(vehicle.id+' releases from a continuous joint and turns about the detached booster',()=>{
  const m=new Mission(vehicle,true)
  const height=vehicle.boosterHeight
  m.seek(events.stage-1e-6)
  const ship=m.upper.clone(),base=m.position.clone()
  m.update(1e-6)
  assert.ok(ship.distanceTo(m.upper)<.002)
  assert.ok(base.distanceTo(m.position)<.002)
  const initial=new Vector3(0,1,0).applyQuaternion(m.upperAttitude)
  for(let i=0;i<=120;i++){
    m.seek(events.stage+i/20)
    const axis=new Vector3(0,1,0).applyQuaternion(m.attitude)
    const projected=m.upper.clone().sub(m.position).dot(initial)
    const radial=4.5*axis.clone().cross(initial).length()
    const edge=Math.max(0,height*axis.dot(initial))+radial
    assert.ok(projected>=edge-1e-6,'the rotating hull must clear the separation plane')
    const center=m.position.clone().addScaledVector(axis,height*.4)
    assert.ok(center.sub(m.upper).dot(initial)<=-height*.6+1e-6)
    if(i===120)assert.ok(axis.dot(initial)<-.6)
  }
  assert.equal(m.engines,32)
  m.update(300)
  const direct=new Mission(vehicle,true)
  direct.seek(m.clock)
  for(const field of ['position','upper','attitude','upperAttitude','velocity','upperVelocity'] as const){
    assert.deepEqual(m[field],direct[field])
  }
})

for(const vehicle of [V3,V4])test(vehicle.id+' presents its shield on reentry and catches from the last recorded altitude',()=>{
  const m=new Mission(vehicle,true)
  for(let t=events.entry;t<events.subsonic-133;t+=10){
    m.seek(t)
    const shield=new Vector3(0,0,1).applyQuaternion(m.upperAttitude)
    assert.ok(shield.dot(m.upperVelocity.clone().normalize())>.48)
  }
  m.seek(events.catch)
  const reference=m.track.alt-surfaceHeight(recordedTime(events.catch))-m.upper.y
  const rail=m.railY
  assert.equal(rail,vehicle===V3?136:162)
  const point=new Vector3()
  for(let i=0;i<=360;i++){
    const t=events.landing+i/20
    m.seek(t)
    point.set(0,reference,0).applyQuaternion(m.upperAttitude).add(m.upper)
    assert.ok(Math.abs(point.y+surfaceHeight(recordedTime(t))-m.track.alt)<1e-6)
    assert.ok(m.pinGap>=0)
    assert.ok(m.upper.z>-7,'tail passes in front of the tower')
    if(m.spread<32){
      assert.equal(m.flaps[0],0)
      assert.equal(m.flaps[1],0)
      assert.equal(m.upper.z,CATCH_Z)
    }
  }
  m.seek(events.catch-.01)
  assert.ok(Math.abs(m.pinGap-.012)<.0001)
  m.update(.01)
  assert.equal(m.mode,'caught')
  assert.equal(m.pinGap,0)
  m.update(.4)
  assert.ok(Math.abs(m.damper-.6)<1e-7)
  assert.ok(Math.abs(m.pinGap)<1e-7)
})

test('ellipsoid and camera use geodetic height, with a separate eclipse test for the ship',()=>{
  const f=earthFrame(),p=new Vector3(),level=new Vector3()
  for(const t of [0,136,1590,2870,3800,5900,77757,80300]){
    const s=trackAt(t),illumination=f.set(s,t,level)
    assert.ok(earthPosition(s,p).distanceTo(f.eye)<1e-7)
    const vertical=new Vector3(0,1,0).applyMatrix3(f.basis)
    p.addScaledVector(vertical,-s.alt/1000)
    assert.ok(Math.abs(Math.hypot(p.x/equator,p.y/equator,p.z/polar)-1)<1e-10)
    assert.ok(Math.abs(f.basis.determinant()-1)<1e-10)
    assert.ok(Math.abs(f.sun.length()-1)<1e-10)
    if(t===1590)assert.equal(illumination,0)
    if(t===2870)assert.ok(f.localSun.y<0&&illumination>0&&illumination<1)
    if(t===3800)assert.equal(illumination,1)
  }
})

test('one-lap clock omits exactly the archived middle section in both directions',()=>{
  const cut=events.deorbit
  const m=new Mission(V3,true)
  assert.equal(recordedTime(cut),77757)
  assert.equal(recordedTime(events.entry),79846)
  assert.equal(recordedTime(events.catch),81154)
  for(const t of [cut-1,cut,events.landing,events.deploy,cut+.125,cut-.25,events.catch]){
    m.seek(t)
    const sample=trackAt(recordedTime(t))
    assert.deepEqual(m.track,{...sample,lap:1})
    const {from,to,now}=trackWindow(t,sample.period)
    assert.ok(from<=now&&now<=to)
    assert.ok(t<cut?to<=cut:from>=77757)
    assert.equal(m.track.lap,1)
  }
  m.seek(cut-1)
  m.rate=300
  m.update(1/60)
  assert.equal(m.clock,cut+4)
  assert.equal(m.phase,'DEORBIT')
  assert.deepEqual(m.track,flightTrack(cut+4))
  assert.equal(m.rate,300)
})

test('both ships return and reach the catch within one minute at 300× from liftoff',()=>{
  for(const spec of [V3,V4]){
    const m=new Mission(spec,true)
    m.launch()
    m.update(5)
    m.rate=300
    for(let i=0;i<60*30;i++){
      m.update(1/30)
      assert.ok(m.track.lap<=1)
    }
    assert.equal(m.mode,'caught')
    assert.equal(m.rate,1)
    assert.ok(Math.abs(m.pinGap)<1e-7)
  }
})
