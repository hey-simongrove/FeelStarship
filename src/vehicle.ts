// Heights are in metres. Pins are local to their stage, all site elevations
// (including deckY and the unloaded catch rail) are measured from the apron.
export interface Vehicle {
  readonly id:'V3'|'V4'
  readonly boosterHeight:number
  readonly shipHeight:number
  readonly boosterPin:number
  readonly shipPin:number
  readonly upperEngines:number
  readonly bridgeY:number
  readonly roofY:number
  readonly deckY:number
  readonly deckSpacing:number
  readonly idleRail:number
  readonly bunkerZ:number
  readonly bunkerY:number
  readonly countdown:number
  readonly delugeAt:number
  readonly thrustMN:number
  readonly fuelTonnes:number
  readonly upperFuelTonnes:number
  readonly dryTonnes:number
}
const quickLaunch={countdown:5,delugeAt:-3.5}
export const V3:Vehicle={
  id:'V3',boosterHeight:72.3,shipHeight:52.1,boosterPin:60.2,shipPin:39.5,upperEngines:6,
  bridgeY:124,roofY:132,deckY:122.5,deckSpacing:4.2,idleRail:130.94,bunkerZ:260,bunkerY:6,
  ...quickLaunch,thrustMN:80.8,fuelTonnes:5250,upperFuelTonnes:1600,dryTonnes:395,
}
export const V4:Vehicle={
  id:'V4',boosterHeight:80,shipHeight:70,boosterPin:67.7,shipPin:56.5,upperEngines:9,
  bridgeY:150,roofY:176,deckY:148.5,deckSpacing:4.5,idleRail:156,bunkerZ:290,bunkerY:8,
  ...quickLaunch,thrustMN:99,fuelTonnes:6610,upperFuelTonnes:2560,dryTonnes:390,
}
