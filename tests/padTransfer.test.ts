import { strict as assert } from 'node:assert'
import test from 'node:test'
import { PerspectiveCamera, Vector3 } from 'three'
import { launchOverview, overviewFov, padOffsetX, padOffsetZ } from '../src/launchSite'
import { padTransfer } from '../src/padTransfer'
import { V3, V4, type Vehicle } from '../src/vehicle'

function pose(vehicle:Vehicle,aspect:number,preview:boolean){
  const {angle,radius,targetY,tilt,yaw}=launchOverview(vehicle,aspect,preview)
  const camera=new PerspectiveCamera(overviewFov,aspect,.15,8500)
  const target=new Vector3(0,targetY,-7)
  camera.position.setFromSphericalCoords(radius,Math.PI/2-tilt,angle).add(target)
  camera.lookAt(target)
  camera.rotateOnWorldAxis(camera.up,yaw)
  return {camera,radius}
}

for(const preview of [false,true])test((preview?'preview':'in-game')+' flyovers rebase smoothly and finish on the exact destination',()=>{
  for(const first of [V3,V4])for(const aspect of [390/844,16/9,2.5]){
    const a=pose(first,aspect,preview),b=pose(first===V3?V4:V3,aspect,preview)
    const offset=new Vector3(padOffsetX,0,padOffsetZ).multiplyScalar(first===V3?-1:1)
    const path=padTransfer(a.camera,offset,a.radius,preview)
    const before=a.camera.clone()
    before.position.add(offset)
    const current=b.camera.clone()
    // The render loop writes the ordinary destination camera before each sample.
    a.camera.copy(b.camera)
    assert.ok(path.update(0,b.radius))
    assert.ok(before.position.distanceTo(a.camera.position)<1e-6)
    assert.ok(before.quaternion.angleTo(a.camera.quaternion)<1e-6)
    let highest=0
    for(let i=0;i<120;i++){
      current.copy(a.camera)
      a.camera.copy(b.camera)
      const active=path.update(1/60,b.radius)
      assert.ok(current.quaternion.angleTo(a.camera.quaternion)<.1)
      highest=Math.max(highest,a.camera.position.y)
      if(!active)break
    }
    assert.ok(highest>200)
    assert.deepEqual(a.camera.position,b.camera.position)
    assert.ok(a.camera.quaternion.equals(b.camera.quaternion))
    assert.equal(a.camera.fov,b.camera.fov)
  }
})
