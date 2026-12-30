import type { Vector3 } from 'three'
import { events, flightTrack } from './missionTime'

// Dry standard atmosphere, restricted to the lower 32 km. The public
// trajectory gives Earth-relative velocity; no local winds were recorded.
export function soundAt(altitude:number){
  const h=Math.max(0,Math.min(32000,altitude))
  const T=288.15-.0065*Math.min(11000,h)+.001*Math.max(0,h-20000)
  return Math.sqrt(1.4*287.05*T)
}

// Approximate the arrival of the return shock from the minimum propagation
// time of the supersonic pass. Integrate slowness on a straight ray through
// layers of different temperature. This is a playback cue, not a pressure
// prediction. Positions here are relative to Starbase, not the moving ship.
const pad=flightTrack(0)
const pass=Array.from({length:61},(_,i)=>{
  const t=events.subsonic-60+i,p=flightTrack(t)
  let secondsPerMetre=0
  for(let j=0;j<12;j++)secondsPerMetre+=1/(12*soundAt((j+.5)*p.alt/12))
  return {t,x:(p.lon-pad.lon)*100130,y:p.alt+23,z:(pad.lat-p.lat)*110780,secondsPerMetre,supersonic:p.speed>soundAt(p.alt)}
}).filter(p=>p.supersonic)

export function returnShockTime(listener:Vector3){
  let first=Infinity
  for(const p of pass){
    const ray=Math.hypot(p.x-listener.x,p.y-listener.y,p.z-listener.z)
    first=Math.min(first,p.t+ray*p.secondsPerMetre)
  }
  return first
}
