import type { Vehicle } from './vehicle'

// Dimensions shared by the visible structure and the player's walkable surfaces.
export function launchSite(vehicle:Vehicle) {
  const v4=vehicle.id==='V4'
  const flights=v4?47:35
  const {bridgeY,roofY}=vehicle
  const stops=[0,20,bridgeY,roofY]
  const landings=[0,5,v4?40:33,flights]
  // The 40th V4 landing opens west, directly onto the crew deck. Distribute the
  // final 26 m uniformly across the remaining flights below the shielded roof.
  const rise=v4?3.75:roofY/flights
  const upperRise=(roofY-bridgeY)/(flights-landings[2])
  const stairY=(index:number)=>v4&&index>40?bridgeY+(index-40)*upperRise:index*rise
  const stairIndex=(y:number)=>v4&&y>bridgeY?40+(y-bridgeY)/upperRise:y/rise
  const verticalTanks=Array.from({length:v4?8:6},(_,i)=>v4
    ? {x:-148+13*(i%4),z:i<4?-79:-68}
    : {x:i<3?-110:-100,z:(i<3?-72:-69)+9*(i%3)})
  const horizontalTanks=Array.from({length:v4?6:4},(_,i)=>({
    x:v4?-130:-115,z:(v4?-54:-45)+8*i,
  }))
  return {
    vehicle, v4, stops, landings, flights, stairY, stairIndex,
    bays:v4?12:9, bayHeight:v4?15:15.1, sqdY:v4?108:96,
    trenchX:v4?38:35,trenchZ:v4?7.5:7,
    farmX:v4?-125:-113,farmZ:v4?-48:-44,farmWidth:v4?66:58,farmDepth:v4?76:64,
    verticalTanks,horizontalTanks,
  }
}
export type LaunchSite=ReturnType<typeof launchSite>

// Centre the pad and the tower in the usable area of the preview. The
// in-game camera leaves extra space for the controls below the launch mount.
export const overviewAngle=2.045
export const overviewFov=38.3
export function launchOverview(vehicle:Vehicle,aspect:number,preview:boolean){
  const top=vehicle.id==='V4'?190:146
  const height=Math.max(top*(preview?1.21:aspect<.85?1.5:1.32),82/aspect)
  return {
    targetY:top*(preview?.5:.47),
    radius:height/(2*Math.tan(overviewFov*Math.PI/360)),
  }
}
