import { trackAt } from './track'

// Flight 15 event times are relative to 2026-11-13 22:47:36 UTC.
// https://www.spacex.com/launches/starship-flight-15/
// The game edits Flight 15 down to one measured revolution. Keep game
// seconds continuous, but use the original UTC, position and terrain on
// each side of the edit. Never interpolate across the omitted orbits.
const orbit=1590
const deorbit=orbit+Math.round(trackAt(orbit).period)
const omitted=77757-deorbit
const landing=81136-omitted
export const events={
  maxQ:58,meco:139,stage:141,boostback:146,cutoff:489,insertion:1570,orbit,
  deploy:2101,deployed:4660,deorbit,shutdown:77767-omitted,entry:79846-omitted,
  transonic:80974-omitted,subsonic:81013-omitted,approach:landing-6,landing,
  flip:81138-omitted,catch:81154-omitted,
}

export function recordedTime(met:number){
  return met<deorbit?met:met+omitted
}

export function flightTrack(met:number){
  const point=trackAt(recordedTime(met))
  if(met>=orbit)point.lap=1
  return point
}

// Draw only one continuous section of the recorded path. As the first lap
// ends, keep its completed arc in view rather than showing another lap.
export function trackWindow(met:number,period:number){
  const now=recordedTime(Math.max(0,met))
  const returning=met>=deorbit
  const start=returning?recordedTime(deorbit):0
  const stop=returning?recordedTime(events.catch):deorbit
  const to=Math.min(stop,now+period/2)
  return {now,from:Math.max(start,to-period),to}
}
