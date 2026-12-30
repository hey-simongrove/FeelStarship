import { strict as assert } from 'node:assert'
import test from 'node:test'
import { Mission } from '../src/flight'
import { V3 } from '../src/vehicle'
import { nextPhase, flightPhases } from '../src/flightPhases'
import { events } from '../src/missionTime'
import { deploymentCue } from '../src/audio'
import { releaseTime, satelliteCount } from '../src/payload'

test('every menu destination advances to the next named phase without looping',()=>{
  const m=new Mission(V3,true)
  const phases=flightPhases(m)
  for(const [i,phase] of phases.entries()){
    assert.ok(phase.at<events.catch&&phase.zh&&phase.en)
    assert.equal(nextPhase(phases,phase.at-.01),phase)
    assert.equal(nextPhase(phases,phase.at),phases[i+1])
  }
  assert.equal(nextPhase(phases,0)?.zh,'加速爬升')
  assert.equal(nextPhase(phases,3800)?.shot,'payload')
  assert.equal(nextPhase(phases,6205)?.at,events.deorbit)
  assert.equal(nextPhase(phases,events.entry)?.zh,'等离子体')
  assert.equal(nextPhase(phases,events.catch),undefined)
})

test('each deployment plays one release cue at all rates and only normal playback runs the motor',()=>{
  for(const rate of [1,10,60,300]){
    const cues={drive:0,clear:0}
    let previous=events.deploy-2
    const dt=.12
    while(previous<events.deployed){
      const next=previous+dt*rate
      const cue=deploymentCue(previous,next,dt,rate)
      if(cue)cues[cue]++
      previous=next
    }
    assert.equal(cues.clear,satelliteCount)
    assert.equal(cues.drive,rate>=60?0:satelliteCount)
  }
})

test('pausing, rewinding or seeking past a satellite does not replay a burst of sounds',()=>{
  const release=releaseTime(17)+9
  for(const previous of [NaN,0,release,release+.1]){
    assert.equal(deploymentCue(previous,release,.1,1),undefined)
  }
  assert.equal(deploymentCue(release-.01,release,.01,0),undefined)
  assert.equal(deploymentCue(release-.01,release,.01,1),'clear')
  assert.equal(deploymentCue(release,release+.02,.02,1),undefined)
})

test('phase selection honors both five-second and extended countdown cues',()=>{
  for(const countdown of [5,30]){
    const m=new Mission(V3,true)
    m.launch(countdown)
    const phases=flightPhases(m)
    for(const name of ['DELUGE','IGNITION','LIFTOFF']){
      const {at}=nextPhase(phases,m.clock)!
      m.seek(at)
      assert.ok(Math.abs(m.clock-at)<1e-8)
      assert.equal(m.phase,name)
    }
    m.seek(-30)
    assert.equal(m.clock,-30)
    assert.equal(m.mode,'count')
  }
})
