import { MathUtils, Vector3, type PerspectiveCamera } from 'three'
import { earthPosition, equator, polar } from './earth'
import { trackAt } from './track'
import { events, recordedTime, trackWindow } from './missionTime'
import type { Mission } from './flight'
import { DEG } from './recovery'
import { t } from './locale'

// Render the same ellipsoid from an observer tens of thousands of km away.
// A 52 m ship would be subpixel, so project a locator at its actual position.
export function createGlobe(hud:HTMLElement){
  const canvas=document.createElement('canvas')
  canvas.id='orbitPath'
  canvas.setAttribute('aria-hidden','true')
  hud.prepend(canvas)
  canvas.hidden=true
  const toggle=document.createElement('button')
  toggle.id='globeMode'
  toggle.className='glass'
  toggle.hidden=true
  hud.append(toggle)
  let plane=false
  function change(){
    plane=!plane
    toggle.setAttribute('aria-pressed',String(plane))
  }
  const ctx=canvas.getContext('2d')!
  const eye=new Vector3(),p=new Vector3(),scaled=new Vector3(),dir=new Vector3()
  const axes=new Vector3(equator,equator,polar)
  const omega=2*Math.PI/86164.09054
  const before=new Vector3(),after=new Vector3()
  function draw(camera:PerspectiveCamera,m:Mission,theta:number,elevation:number,zoom:number,inset=0){
    const width=innerWidth,height=innerHeight
    const ratio=Math.min(2,devicePixelRatio)
    if(canvas.width!==Math.round(width*ratio)||canvas.height!==Math.round(height*ratio)){
      canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio)
      ctx.setTransform(ratio,0,0,ratio,0,0)
    }
    ctx.clearRect(0,0,width,height)
    const s=m.track,{now,from,to}=trackWindow(m.clock,s.period)
    const label=plane?t('跟随星下点','Follow ground track'):t('轨道俯视','View orbital plane')
    if(toggle.textContent!==label)toggle.textContent=label
    let lat=(s.lat+14)*DEG,lon=(s.lon-26)*DEG
    if(plane){
      // Build the osculating plane from a chord on either side of the
      // spacecraft. Keep it stable through ascent and atmospheric flight.
      const mid=MathUtils.clamp(now,events.orbit+600,recordedTime(events.deorbit)-600)
      earthPosition(trackAt(mid-600),before,(mid-600-now)*omega)
      earthPosition(trackAt(mid+600),after,(mid+600-now)*omega)
      const normal=after.cross(before).normalize()
      lat=Math.asin(normal.z)
      lon=Math.atan2(normal.y,normal.x)
    }
    lat=MathUtils.clamp(lat+elevation,-1.51,1.51)
    lon+=theta
    const sidebar=width>=1000&&!hud.classList.contains('clean')?Math.min(300,width*.23):0
    const fit=Math.min(height<530?.54:.71,.85*(width-sidebar)/height,1-inset-.17)
    const lens=plane?Math.tan(Math.asin(equator/36000))/fit:.415
    const distance=Math.max(equator+750,zoom*equator/Math.sin(Math.atan(lens*fit)))
    eye.set(Math.cos(lon)*Math.cos(lat),Math.sin(lon)*Math.cos(lat),Math.sin(lat)).multiplyScalar(distance)
    camera.position.copy(eye).multiplyScalar(.1)
    camera.up.set(0,0,1)
    camera.lookAt(0,0,0)
    camera.fov=Math.atan(lens)*360/Math.PI
    camera.near=.15
    camera.updateProjectionMatrix()
    camera.projectionMatrix.elements[8]=-sidebar/width
    camera.projectionMatrix.elements[9]=height<530?-.13:inset
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    camera.updateMatrixWorld()
    scaled.copy(eye).divide(axes)
    const horizon=scaled.lengthSq()-1
    // Correct each archived Earth-fixed position for the sidereal rotation
    // since the current sample. Both arcs then share the same inertial epoch.
    function project(time:number){
      const record=time===now?s:trackAt(time)
      earthPosition(record,p,(time-now)*omega)
      dir.copy(p).divide(axes).sub(scaled)
      const b=scaled.dot(dir),a=dir.lengthSq()
      if(-b<a&&b*b>a*horizon)return false
      p.multiplyScalar(.1).project(camera)
      p.x=(p.x+1)*.5*width
      p.y=(1-p.y)*.5*height
      return true
    }
    ctx.lineCap='round';ctx.lineJoin='round'
    ctx.shadowColor='#00152f';ctx.shadowBlur=4
    for(const sign of [-1,1]){
      ctx.lineWidth=sign<0?2.1:1.6
      ctx.strokeStyle=sign<0?'#ffad67':'#f2faffeb'
      ctx.setLineDash(sign<0?[]:[6,5])
      ctx.beginPath()
      let started=false
      for(let i=0;i<=180;i++){
        const t=now+((sign<0?from:to)-now)*i/180
        if(!project(t)){started=false;continue}
        if(started)ctx.lineTo(p.x,p.y)
        else ctx.moveTo(p.x,p.y)
        started=true
      }
      const color=ctx.strokeStyle,line=ctx.lineWidth
      ctx.strokeStyle='#03122492';ctx.lineWidth=line+1.5;ctx.stroke()
      ctx.strokeStyle=color;ctx.lineWidth=line;ctx.stroke()
    }
    ctx.setLineDash([])
    if(project(now)){
      const x=p.x,y=p.y
      ctx.fillStyle='#ff7021';ctx.strokeStyle='white';ctx.lineWidth=2
      ctx.beginPath();ctx.arc(x,y,5.4,0,Math.PI*2);ctx.fill();ctx.stroke()
      ctx.strokeStyle='#ffffff99';ctx.lineWidth=1
      ctx.beginPath();ctx.arc(x,y,10,0,Math.PI*2);ctx.stroke()
      const caption=m.vehicle.id+'  ·  '+(s.alt/1000).toFixed(1)+' km'
      ctx.font='600 12px Menlo,monospace'
      const w=ctx.measureText(caption).width+20
      const left=MathUtils.clamp(x-w/2,4,width-w-4)
      const top=y<110?y+19:y-47
      ctx.fillStyle='#081522de';ctx.beginPath();ctx.roundRect(left,top,w,27,8);ctx.fill()
      ctx.fillStyle='white';ctx.fillText(caption,left+10,top+18)
    }
    return eye
  }
  return {canvas,draw,toggle,change}
}
