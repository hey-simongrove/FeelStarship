import assert from 'node:assert/strict'
import test from 'node:test'
import { Soundscape } from '../src/audio'

test('sound defaults to on even when autoplay is blocked and only a toggle changes the preference',t=>{
  let attempts=0
  const param=()=>({value:0,setTargetAtTime(){},cancelScheduledValues(){}})
  const node=()=>({connect:(dest:unknown)=>dest,start(){},gain:param(),frequency:param(),playbackRate:param(),Q:param()})
  class Context {
    state='suspended'
    sampleRate=8000
    currentTime=0
    onstatechange?:()=>void
    async resume(){attempts++}
    createBuffer(_:number,n:number){return {getChannelData:()=>new Float32Array(n)}}
    createGain=node
    createOscillator=node
    createBufferSource=node
    createBiquadFilter=node
    createDynamicsCompressor(){
      return {...node(),threshold:param(),knee:param(),ratio:param(),attack:param(),release:param()}
    }
  }
  const ctx=new Context()
  const previous=Object.getOwnPropertyDescriptor(globalThis,'AudioContext')
  Object.defineProperty(globalThis,'AudioContext',{configurable:true,value:class {constructor(){return ctx}}})
  t.after(()=>{
    if(previous)Object.defineProperty(globalThis,'AudioContext',previous)
    else Reflect.deleteProperty(globalThis,'AudioContext')
  })
  const states:boolean[]=[]
  const sound=new Soundscape(()=>states.push(sound.playing))
  assert.equal(sound.enabled,true)
  sound.unlock()
  assert.equal(sound.enabled,true)
  assert.equal(sound.playing,false)
  // Muting before the first successful resume must also silence a late start.
  sound.toggle()
  assert.equal(sound.enabled,false)
  sound.unlock()
  assert.equal(attempts,1)
  ctx.state='running'
  ctx.onstatechange!()
  assert.equal(sound.playing,false)
  ctx.state='suspended'
  ctx.onstatechange!()
  sound.toggle()
  assert.equal(sound.enabled,true)
  assert.equal(attempts,2)
  ctx.state='running'
  ctx.onstatechange!()
  assert.equal(sound.playing,true)
  ctx.state='suspended'
  ctx.onstatechange!()
  assert.equal(sound.enabled,true)
  assert.deepEqual(states,[false,false,true,false])
  sound.unlock()
  assert.equal(attempts,3)
  ctx.state='running'
  ctx.onstatechange!()
  sound.toggle()
  sound.reset()
  sound.unlock()
  assert.equal(sound.playing,false)
  sound.toggle()
  assert.equal(sound.playing,true)
})
