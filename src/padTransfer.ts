import { MathUtils, Spherical, Vector3, type PerspectiveCamera } from 'three'
import { padSpacing } from './launchSite'

// Each camera pose is in the selected pad's local coordinates. Translate
// the departure pose by the old root's new offset when the range rebases.
export function padTransfer(camera:PerspectiveCamera,offset:Vector3,distance:number,preview:boolean){
  const start=camera.position.clone().add(offset)
  const direction=camera.getWorldDirection(new Vector3())
  const aim=start.clone().addScaledVector(direction,distance)
  const from=new Spherical().setFromVector3(start.sub(aim))
  const fov=camera.fov
  const to=new Spherical(),focus=new Vector3()
  let elapsed=0,turn=0

  return {
    distance,
    // Sample the destination afresh so resize, zoom or a launch can
    // change the arriving pose without a snap at the end of the move.
    update(dt:number,range:number){
      elapsed+=dt
      const t=Math.min(1,elapsed/(preview?1.25:1.65))
      if(t>=1)return false
      const u=t*t*(3-2*t),arc=4*u*(1-u)
      camera.getWorldDirection(direction)
      focus.copy(camera.position).addScaledVector(direction,range)
      to.setFromVector3(camera.position.sub(focus))
      // Unwrap across ±π, including when the destination is being dragged.
      const angle=to.theta-from.theta-turn
      turn+=Math.atan2(Math.sin(angle),Math.cos(angle))
      const yaw=from.theta+turn*u
      // Pull out over the service road, then descend towards the new stack.
      const lens=MathUtils.lerp(fov,camera.fov,u)
      camera.fov=MathUtils.lerp(lens,camera.aspect<1?59:48,arc)
      const width=Math.tan(camera.fov*Math.PI/360)*camera.aspect
      const wide=padSpacing*Math.max(1,.61/width)
      const base=MathUtils.lerp(from.radius,to.radius,u)
      this.distance=MathUtils.lerp(base,Math.max(base,wide),arc)
      const phi=MathUtils.lerp(MathUtils.lerp(from.phi,to.phi,u),1.08,arc)
      focus.lerpVectors(aim,focus,u)
      camera.position.setFromSphericalCoords(this.distance,phi,yaw).add(focus)
      camera.lookAt(focus)
      camera.updateProjectionMatrix()
      return true
    }
  }
}
