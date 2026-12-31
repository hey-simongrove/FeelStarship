import assert from 'node:assert/strict'
import test from 'node:test'
import { Soundscape } from '../src/audio'

test('a blocked start can be resumed in one press and explicit mute survives subsequent gestures',t=>{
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
  sound.unlock()
  assert.equal(sound.playing,false)
  sound.toggle()
  assert.equal(attempts,2)
  ctx.state='running'
  ctx.onstatechange!()
  assert.equal(sound.playing,true)
  ctx.state='suspended'
  ctx.onstatechange!()
  assert.deepEqual(states,[true,false])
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
