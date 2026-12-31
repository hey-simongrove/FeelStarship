import type { Vector3 } from 'three'
import { returnShockTime } from './atmosphere'
import type { Mission } from './flight'
import { events } from './missionTime'
import { payloadState, releaseTime } from './payload'

type Surface = 'sand' | 'grating' | 'concrete' | 'hull'
type Effect = 'click' | 'door' | 'caught' | 'beep' | 'lift'
const clamp = (n:number) => Math.min(1,Math.max(0,n))
const soundSpeed = 343

// Retain emission positions. On ascent the audible location trails the visual
// position, and after a camera change the listener encounters a different wave.
class PressureHistory {
  private static readonly mask=4095
  private write=0
  private size=0
  private data=new Float64Array((PressureHistory.mask+1)*6)
  distance=0
  water=0

  reset(){
    this.write=this.size=this.distance=this.water=0
  }
  push(t:number,mission:Mission) {
    const upper=(mission.vehicle.id==='V4'||mission.orbital)&&mission.upperAscent
    const p=upper?mission.upper:mission.body
    const thrust=upper?mission.upperThrust:mission.thrust
    const i=this.write*6
    const d=this.data
    d[i]=t; d[i+1]=p.x; d[i+2]=p.y; d[i+3]=p.z
    d[i+4]=clamp(thrust/mission.vehicle.thrustMN); d[i+5]=mission.water?1:0
    this.write=(this.write+1)&PressureHistory.mask
    this.size=Math.min(PressureHistory.mask+1,this.size+1)
  }
  read(t:number,listener:Vector3,padDistance:number) {
    const d=this.data
    let newer=-1, nextArrival=0, foundWater=false, foundEngines=false, pressure=0
    this.water=this.distance=0
    const waterTime=t-padDistance/soundSpeed
    for(let j=1;j<=this.size;j++){
      const i=((this.write-j)&PressureHistory.mask)*6
      if(!foundWater && d[i]<=waterTime){
        this.water=d[i+5]
        foundWater=true
      }
      if(!foundEngines){
        const x=d[i+1]-listener.x,y=d[i+2]-listener.y,z=d[i+3]-listener.z
        const distance=Math.sqrt(x*x+y*y+z*z)
        const arrival=d[i]+distance/soundSpeed
        if(arrival<=t){
          const f=newer<0?0:clamp((t-arrival)/Math.max(.00001,nextArrival-arrival))
          // Interpolate sustained thrust only. A zero sample belongs to silence
          // until the actual leading edge of the next wave reaches the listener.
          pressure=d[i+4]+(newer<0||!d[i+4]?0:f*(d[newer+4]-d[i+4]))
          this.distance=distance
          foundEngines=true
        }
        nextArrival=arrival
      }
      if(foundWater && foundEngines)break
      newer=i
    }
    return pressure
  }
}

function noiseBank(ctx:AudioContext) {
  const sr=ctx.sampleRate,n=Math.round(sr*3.72)
  const create=()=>ctx.createBuffer(1,n,sr)
  const white=create(),brown=create(),crackle=create(),pink=create()
  const w=white.getChannelData(0),b=brown.getChannelData(0),c=crackle.getChannelData(0),p=pink.getChannelData(0)
  let low=0,a=0,h=0
  const attack=Math.max(1,Math.round(.0002*sr)),fall=Math.round(.003*sr)
  for(let i=0;i<n;i++){
    const v=Math.random()*2-1
    w[i]=v
    low=low*.993+v*.057
    b[i]=Math.tanh(low)
    a=.987*a+.078*v; h=.82*h+.23*v
    p[i]=a*.65+h*.5+v*.22
    // Sparse, asymmetric shock fronts. Wrap impulse tails at the loop point.
    if(Math.random()<123/sr) {
      const gain=(.34+.66*Math.random())*(Math.random()<.5?-1:1)
      for(let j=0;j<attack+fall;j++){
        const u=(j-attack)/fall
        c[(i+j)%n]+=gain*(j<attack?j/attack:(1-2*u)*(1-u))
      }
    }
  }
  return {white,brown,crackle,pink}
}

function gain(ctx:AudioContext,output:AudioNode,level=0) {
  const node=ctx.createGain()
  node.gain.value=level
  node.connect(output)
  return node
}
function filter(ctx:AudioContext,kind:BiquadFilterType,hz:number,q=.72){
  const node=ctx.createBiquadFilter()
  node.type=kind
  node.frequency.value=hz
  node.Q.value=q
  return node
}

class Mixer {
  private bank:ReturnType<typeof noiseBank>
  private master:GainNode
  private bus:DynamicsCompressorNode
  private transients=new Set<AudioScheduledSourceNode>()
  private windBand:BiquadFilterNode
  private windBand2:BiquadFilterNode
  private wind:GainNode
  private gust:GainNode
  private lift:GainNode
  private interior:GainNode
  private cabin:GainNode
  private fan:BiquadFilterNode
  private exhaust:GainNode
  private rumble:OscillatorNode
  private lowpass:BiquadFilterNode
  private crack:GainNode
  private water:GainNode
  private vapor:GainNode

  constructor(readonly ctx:AudioContext) {
    this.master=gain(ctx,ctx.destination)
    this.bus=ctx.createDynamicsCompressor()
    this.bus.threshold.value=-17
    this.bus.knee.value=10
    this.bus.ratio.value=7
    this.bus.attack.value=.003
    this.bus.release.value=.21
    this.bus.connect(this.master)
    this.bank=noiseBank(ctx)
    const loop=(buffer:AudioBuffer,dest:AudioNode,rate=1)=>{
      const source=ctx.createBufferSource()
      source.buffer=buffer
      source.loop=true
      source.playbackRate.value=rate
      source.connect(dest)
      source.start(0,Math.random()*buffer.duration)
    }
    const constant=(freq:number,dest:AudioNode,level:number)=>{
      const osc=ctx.createOscillator()
      osc.frequency.value=freq
      osc.connect(gain(ctx,dest,level))
      osc.start()
      return osc
    }
    const noise=(buffer:AudioBuffer,kind:BiquadFilterType,hz:number,q:number,rate:number)=>{
      const out=gain(ctx,this.bus),band=filter(ctx,kind,hz,q)
      loop(buffer,band,rate)
      band.connect(out)
      return out
    }

    this.wind=gain(ctx,this.bus)
    this.windBand=filter(ctx,'bandpass',260,.71)
    this.windBand2=filter(ctx,'bandpass',310,.95)
    loop(this.bank.white,this.windBand)
    this.windBand.connect(this.windBand2).connect(this.wind)
    this.gust=noise(this.bank.pink,'bandpass',1060,1.5,.88)
    this.vapor=noise(this.bank.white,'bandpass',1760,.62,1.16)
    this.water=noise(this.bank.pink,'bandpass',560,.6,.94)
    this.lift=gain(ctx,this.bus)
    constant(71,this.lift,.48)
    constant(143.4,this.lift,.18)
    const motor=filter(ctx,'bandpass',502,2)
    loop(this.bank.pink,motor,.74)
    motor.connect(this.lift)
    this.interior=noise(this.bank.pink,'bandpass',312,1.1,.64)
    constant(58.5,this.interior,.11)
    constant(120,this.interior,.035)

    // Onboard perspective in vacuum: structure-borne pump vibration and
    // two softly beating fan harmonics over filtered ventilation noise.
    this.cabin=gain(ctx,this.bus)
    this.fan=filter(ctx,'bandpass',410,.84)
    loop(this.bank.pink,this.fan,.77)
    this.fan.connect(this.cabin)
    constant(74.6,this.cabin,.17)
    constant(149.2,this.cabin,.057)
    constant(150.1,this.cabin,.035)
    const airflow=filter(ctx,'bandpass',1440,1.2)
    loop(this.bank.white,airflow,.61)
    airflow.connect(gain(ctx,this.cabin,.18))

    this.exhaust=gain(ctx,this.bus)
    this.lowpass=filter(ctx,'lowpass',500,.65)
    loop(this.bank.brown,this.lowpass)
    this.lowpass.connect(this.exhaust)
    const jet=filter(ctx,'bandpass',287,.78)
    loop(this.bank.pink,jet,1.34)
    jet.connect(gain(ctx,this.exhaust,.78))
    this.rumble=constant(32,this.exhaust,.146)
    constant(48,this.exhaust,.115)
    this.crack=noise(this.bank.crackle,'bandpass',1820,.71,1)
  }

  mute(muted:boolean){
    this.master.gain.setTargetAtTime(muted?0:.67,this.ctx.currentTime,.014)
  }
  reset() {
    for(const source of this.transients)source.stop()
    this.transients.clear()
    for(const node of [this.exhaust,this.crack,this.water,this.lift,this.vapor,this.cabin]){
      node.gain.cancelScheduledValues(this.ctx.currentTime)
      node.gain.setTargetAtTime(0,this.ctx.currentTime,.015)
    }
  }
  private pulse(source:AudioScheduledSourceNode,level:number,length:number,delay:number,attack:number,band?:BiquadFilterNode) {
    const t=this.ctx.currentTime+delay
    const node=gain(this.ctx,this.bus)
    node.gain.setValueAtTime(0,t)
    node.gain.linearRampToValueAtTime(level,t+attack)
    node.gain.exponentialRampToValueAtTime(.00001,t+length)
    if(band)source.connect(band).connect(node)
    else source.connect(node)
    this.transients.add(source)
    source.onended=()=>{
      source.disconnect()
      band?.disconnect()
      node.disconnect()
      this.transients.delete(source)
    }
    if('buffer' in source) (source as AudioBufferSourceNode).start(t,Math.random()*1.6)
    else source.start(t)
    source.stop(t+length+.01)
  }
  tone(hz:number,end:number,level:number,length:number,delay=0,attack=.002) {
    const osc=this.ctx.createOscillator()
    const t=this.ctx.currentTime+delay
    osc.frequency.setValueAtTime(hz,t)
    osc.frequency.exponentialRampToValueAtTime(end,t+length*.62)
    this.pulse(osc,level,length,delay,attack)
  }
  burst(hz:number,level:number,length:number,delay=0,kind:keyof Mixer['bank']='white',q=.89,attack=.002) {
    const source=this.ctx.createBufferSource()
    source.buffer=this.bank[kind]
    source.playbackRate.value=.9+Math.random()*.2
    this.pulse(source,level,length,delay,attack,filter(this.ctx,'bandpass',hz,q))
  }
  deploy(cue:'drive'|'clear',fast:boolean){
    if(cue==='drive'){
      // Latch opens, then the dispenser motor spins up.
      this.burst(2260,.26,.08)
      this.tone(185,87,.12,.19,.012)
      this.burst(450,.18,1.25,.06,'pink',1.3,.16)
      this.tone(116,274,.041,1.35,.06,.17)
    }else{
      // Rail impact and a short confirmation chirp at physical separation.
      const d=fast?.27:1
      this.burst(860,.36,.26*d,0,'pink')
      this.tone(143,55,.2,.52*d)
      this.burst(2880,.17,.43*d,.038*d,'white',1.6)
      this.tone(1580,1470,.045,.34*d,.05*d)
      this.tone(782,1240,.052,.46*d,.21*d,.009)
    }
  }
  update(t:number,height:number,indoors:boolean,ship:boolean,lift:boolean,power:number,distance:number,deluge:number,vent:number,block4:boolean,space=0) {
    const now=this.ctx.currentTime
    const target=(param:AudioParam,value:number,rate=.1)=>param.setTargetAtTime(value,now,rate)
    const air=clamp((height-50)/100)
    const density=clamp((60000-height)/40000)**2
    const breeze=.73+.17*Math.sin(.7*t)+.1*Math.sin(1.52*t+.7)
    const hz=286+87*Math.sin(.35*t)+19*Math.sin(.67*t)+28*air
    target(this.windBand.frequency,hz)
    target(this.windBand2.frequency,hz*1.05)
    target(this.wind.gain,density*breeze*(indoors?.041:.259+air*.21))
    target(this.gust.gain,density*breeze*(indoors?.003:.012+air*.115))
    target(this.interior.gain,indoors?(ship?.098:.063):0)
    target(this.fan.frequency,420+67*Math.sin(t*.32)+21*Math.sin(t*.81),.4)
    target(this.cabin.gain,space*(.126+.012*Math.sin(t*.57)),space?.38:.09)
    target(this.lift.gain,lift?.069:0,.085)
    target(this.water.gain,deluge*(indoors?.24:.45),.08)
    target(this.vapor.gain,vent*(indoors?.026:.076),.16)
    this.rumble.frequency.value=block4?30:32
    target(this.lowpass.frequency,(180+420/(1+distance/192))*(indoors?.79:1))
    const flicker=.89+.064*Math.sin(t*19)+.045*Math.sin(t*33)
    target(this.exhaust.gain,power*.91*flicker,power>.01?.028:.19)
    target(this.crack.gain,Math.pow(power,1.28)*(indoors?.39:.72),.028)
  }
}

export class Soundscape {
  // Only an explicit toggle changes the preference, even if autoplay is blocked.
  private muted=false
  get enabled(){return !this.muted}
  private context?:AudioContext
  private mixer?:Mixer
  private history=new PressureHistory()
  private lastTime=-Infinity
  private previousMet=NaN
  private previousPressure=0
  private previousTick=0
  private shock=0
  private shake=0
  private wave:Vector3|null=null
  private waveAge=0
  private heardBoom=false
  private heardCatch=false

  constructor(private readonly onStateChange?:()=>void){}

  get playing(){return this.enabled&&this.mixer?.ctx.state==='running'}

  private syncContext(){
    const ctx=this.context
    // Starting every loop on a suspended context queues inaudible sources
    // and produces an autoplay warning per source in some browsers.
    if(ctx?.state==='running'&&!this.mixer){
      try {
        this.mixer=new Mixer(ctx)
        this.mixer.mute(this.muted)
      } catch {return}
    }
    this.onStateChange?.()
  }
  unlock(){
    if(!this.enabled||typeof AudioContext==='undefined')return
    if(!this.context){
      try {this.context=new AudioContext({latencyHint:'interactive'})}
      catch {return}
      this.context.onstatechange=()=>this.syncContext()
      if(this.context.state==='running')this.syncContext()
    }
    if(this.context.state!=='running')void this.context.resume().catch(()=>{})
  }
  toggle(){
    this.muted=!this.muted
    if(this.enabled)this.unlock()
    else this.mixer?.reset()
    this.mixer?.mute(this.muted)
  }
  reset(){
    this.history.reset()
    this.wave=null
    this.heardBoom=this.heardCatch=false
    this.lastTime=-Infinity
    this.previousMet=NaN
    this.shock=this.shake=this.previousPressure=0
    this.previousTick=0
    this.mixer?.reset()
  }

  step(surface:Surface){
    const m=this.mixer
    if(!m||!this.enabled)return
    const f=.94+.12*Math.random()
    if(surface==='sand'){
      m.burst(858*f,.28,.116,0,'pink',.74,.007)
      m.burst(286*f,.19,.154,.023,'pink')
      m.tone(92*f,44,.036,.095)
    }else if(surface==='grating'){
      m.tone(850*f,801*f,.047,.106)
      m.tone(1420*f,1375*f,.025,.076,.007)
      m.burst(1120*f,.14,.085)
      m.tone(195*f,94,.079,.14)
    }else if(surface==='hull'){
      m.tone(142*f,95,.11,.18)
      m.tone(354*f,302,.04,.19)
      m.burst(528*f,.158,.117,0,'pink')
      m.tone(313*f,288,.019,.34,.067)
      m.burst(681*f,.048,.32,.09,'pink')
    }else{
      m.tone(120*f,61,.09,.118)
      m.burst(1349*f,.14,.035)
      m.burst(483*f,.09,.075,.017,'pink')
    }
  }
  effect(kind:Effect){
    const m=this.mixer
    if(!m||!this.enabled)return
    switch(kind){
      case 'click':
        m.burst(2560,.23,.042)
        m.tone(683,308,.074,.069)
        m.burst(1267,.16,.052,.044)
        break
      case 'door':
        m.burst(1332,.15,.86,.01,'white',.6,.12)
        m.tone(127,64,.076,.93,.04,.16)
        m.tone(146,48,.13,.19,.65)
        m.burst(850,.18,.16,.65,'pink')
        break
      case 'caught':
        m.tone(78,65,.36,.72)
        m.tone(794,332,.124,.38,.023)
        m.burst(627,.35,.46,0,'pink')
        m.burst(1872,.21,1.9,.07,'white',1,.21)
        break
      case 'beep':
        m.tone(974,974,.054,.185,0,.005)
        break
      case 'lift':
        m.burst(618,.16,.17,0,'pink')
        m.tone(614,612,.068,.46,0,.006)
        m.tone(1237,1237,.019,.26)
        break
    }
  }
  update(dt:number,time:number,listener:Vector3,mission:Mission,inBunker:boolean,inShip:boolean,liftMoving:boolean) {
    if(mission.orbitalFlight&&mission.rate===0){
      this.previousMet=mission.clock
      this.mixer?.update(time,100000,false,false,false,0,0,0,0,false)
      return 0
    }
    if(time<this.lastTime)this.reset()
    if(time!==this.lastTime)this.history.push(time,mission)
    this.lastTime=time
    const pad=Math.hypot(listener.x,listener.y,listener.z)
    const air=clamp((60000-listener.y)/40000)**2
    const raw=air*this.history.read(time,listener,pad)
    const distance=this.history.distance
    const attenuation=1/Math.sqrt(1+(distance/390)**2)
    const indoors=inBunker||inShip
    const power=Math.pow(raw,.58)*attenuation*(indoors?.89:1)
    const m=this.enabled?this.mixer:undefined
    const space=mission.orbitalFlight?clamp((Math.min(listener.y,mission.track.alt)-42000)/38000):0
    if(m&&space&&mission.clock>=events.deploy&&mission.clock<=events.deployed+dt*mission.rate){
      const cue=deploymentCue(this.previousMet,mission.clock,dt,mission.rate)
      if(cue)m.deploy(cue,mission.rate>=60)
    }
    const tick=mission.mode==='count'?Math.floor(mission.clock+1e-6):0
    if(inBunker && tick!==this.previousTick && tick<0){
      const hz=tick>=-3?1120:830
      m?.tone(hz,hz,.046,.185,0,.007)
    }
    this.previousTick=tick
    this.shock*=Math.exp(-dt*6.5)
    // Retain the emission point. A camera change while the wave is in
    // flight changes the arrival time, never the number of impacts.
    if(mission.boom!==this.wave){
      this.wave=mission.boom
      this.waveAge=0
      this.heardBoom=this.heardCatch=false
    }
    let arrival=false
    if(this.wave&&!this.heardBoom){
      this.waveAge+=dt
      arrival=this.waveAge+1e-9>=this.wave.distanceTo(listener)/soundSpeed
    }else if(mission.orbitalFlight&&!this.heardBoom&&listener.y<1500&&mission.clock>events.landing-106&&mission.clock<events.approach){
      const at=returnShockTime(listener)
      arrival=this.previousMet<at&&mission.clock>=at
    }
    this.previousMet=mission.clock
    if(arrival){
      this.heardBoom=true
      this.shock=1
      for(const delay of [0,.22]){
        m?.tone(75,28,.48,.26,delay)
        m?.burst(330,.46,.15,delay,'crackle')
        m?.burst(69,.32,1.5,delay+.08,'brown')
        if(inBunker)m?.tone(158,146,.085,.31,delay+.015)
      }
    }
    if(mission.mode==='caught'&&!this.heardCatch&&mission.caughtTime>=
        Math.hypot(listener.x,listener.y-mission.targetRail,listener.z-mission.sled)/soundSpeed){
      this.heardCatch=true
      this.effect('caught')
      this.shock=.48
    }
    if(raw>.002 && this.previousPressure<=.002){
      this.shock=attenuation
      m?.tone(107,31,.36*attenuation,.7)
      m?.burst(422,.46*attenuation,.57,0,'brown')
      m?.burst(1570,.23*attenuation,.245,0,'crackle')
    }
    this.previousPressure=raw
    const spray=air*this.history.water/Math.sqrt(1+(pad/172)**2)
    const block4=mission.vehicle.id==='V4'
    const farm=Math.hypot(listener.x+(block4?125:115),listener.z+(block4?48:45),listener.y-9)
    const vents=(mission.mode==='count'||(mission.mode==='caught'&&mission.caughtTime<8))?1:.25
    const vapor=air*Math.max(1/(1+farm/23),vents/(1+pad/59))
    m?.update(time,listener.y,indoors,inShip,liftMoving,power,distance,spray,vapor,block4,space)
    const impact=clamp(power*.87+this.shock*.82+spray*.023)
    this.shake+=(impact-this.shake)*(1-Math.exp(-Math.max(0,dt)*(impact>this.shake?45:8)))
    return air*this.shake
  }
}

// Only play events crossed by forward playback. At high warp compress
// each cycle to the release cue so closely spaced motors cannot pile up.
export function deploymentCue(previous:number,met:number,dt:number,rate:number){
  if(!(previous<met)||rate<=0||met-previous>dt*rate+1e-6)return
  const state=payloadState(met)
  if(state.count>payloadState(previous).count)return 'clear'
  const start=releaseTime(state.cycle)
  if(rate<60&&previous<start&&met>=start)return 'drive'
}
