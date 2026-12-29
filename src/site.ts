import { InstancedMesh, Mesh, Scene, type Texture } from 'three'
import { createBunker } from './bunker'
import { createShip } from './ship'
import { createPlasma } from './plasma'
import { createUpperPlume } from './upperPlume'
import { launchEffects } from './effects'
import { Mission } from './flight'
import { makeTerrain } from './terrain'
import { createTower } from './tower'
import type { Vehicle } from './vehicle'
import { Walker } from './walker'

// A site owns its launch vehicle. Swapping the site replaces both stages,
// the matching tower and the mission together, including in the live preview.
export function createSite(vehicle:Vehicle,textures:Record<string,Texture>,feeds:Texture[],night:{value:number}){
  const root=new Scene()
  const tower=createTower(textures,vehicle)
  const yard=makeTerrain(root,textures,night,vehicle,tower.wet)
  root.add(tower.root)
  root.traverse(obj=>obj.layers.enable(4))
  tower.root.traverse(obj=>obj.layers.enable(3))
  const bunker=createBunker(textures,feeds,vehicle)
  root.add(bunker.root)
  const effects=launchEffects(root,textures,tower.lamps)
  const player=new Walker(vehicle)
  const mission=new Mission(vehicle)
  // Add the stack after assigning the tower and ground reflection layers.
  const ship=createShip(textures,vehicle)
  ship.booster.position.copy(mission.position)
  ship.ship.position.copy(mission.upper)
  root.add(ship.booster,ship.ship)
  const plasma=createPlasma(ship.ship,textures.fields,vehicle)
  const upperFlame=createUpperPlume(ship.ship,textures,vehicle)
  function dispose(){
    const shared=new Set([...Object.values(textures),...feeds])
    bunker.unsubscribe()
    ship.dispose()
    root.traverse(obj=>{
      if(!(obj instanceof Mesh))return
      if(obj instanceof InstancedMesh)obj.dispose()
      obj.geometry.dispose()
      for(const mat of Array.isArray(obj.material)?obj.material:[obj.material]){
        if(mat.map&&!shared.has(mat.map))mat.map.dispose()
        mat.dispose()
      }
    })
    yard.dispose()
  }
  return {root,tower,bunker,effects,player,mission,ship,plasma,upperFlame,dispose}
}
