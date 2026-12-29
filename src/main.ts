import { towerReflection } from './reflections'
import { film } from './film'
import './style.css'
import { AgXToneMapping, HalfFloatType, MathUtils, PCFSoftShadowMap, PerspectiveCamera, Raycaster, Scene, SpotLight, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget } from 'three'
import { V3, V4, type Vehicle } from './vehicle'
import { createSite } from './site'
import { launchOverview, overviewAngle, overviewFov } from './launchSite'
import { createTextures } from './textures'
import { smooth } from './terrain'
import { surroundings } from './environment'
import { MouseLook } from './mouseLook'
import { Soundscape } from './audio'
import { createGloves } from './gloves'
import { t } from './locale'
import { $, angles, icon, markView, notify, telemetry, toggleLanguage, ui } from './hud'

const {canvas}=ui
const v=(x:number,y:number,z:number)=>new Vector3(x,y,z)
const clamp=MathUtils.clamp
const mobile=matchMedia('(pointer:coarse)').matches
const views=['engines','down','onboard','tele','rail']
// Inspection rigs are fixed to the hardware. Each has a calibrated clearance
// for the orbit and a separate optical zoom so the lens stays outside the shell.
const details:Record<string,{eye:Vector3,at:Vector3,fov:number,limit:number}>={
  raptor:{eye:v(4.97,20.81,.85),at:v(3.5,21.34,0),fov:66,limit:.17},
  clamps:{eye:v(8.4,21.7,6.47),at:v(3.2,22.6,1),fov:67,limit:.89},
  grid:{eye:v(10.7,85.7,-4.6),at:v(4.78,80.5,0),fov:63,limit:.98},
  hotstage:{eye:v(9.4,88.8,-7.8),at:v(0,89.48,-1),fov:55,limit:.67},
  // Surface cameras are in upper-stage coordinates and follow it through staging.
  panels:{eye:v(8,23.7,-10),at:v(0,22.7,-1),fov:59,limit:.55},
  tiles:{eye:v(7.8,24.6,1.1),at:v(4.5,24,0),fov:49,limit:1.05},
  arms:{eye:v(19,134,16),at:v(2.7,125,-6.2),fov:57,limit:.91},
}
const inspectOffset=new Vector3()
// Stay inside the sweep of the service hydraulics at the V4 frost line.
const upperTankRig={eye:v(6.7,44.3,-5.25),at:v(3.48,44,-2.85),fov:59,limit:.49}
let panY=0,rotate=0,pitch=0,optic=1
const sound=new Soundscape()
const scene=new Scene(),camera=new PerspectiveCamera(38,1,.045,8500)
function createRenderer(){
  try{return new WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance'})}
  catch(error){
    $('#splash small').textContent=t('无法创建 WebGL 2 上下文，请启用硬件加速后重新加载。','WebGL 2 unavailable. Enable hardware acceleration and reload.')
    $('#splash i').hidden=true
    throw error
  }
}
const renderer=createRenderer()
canvas.addEventListener('webglcontextlost',event=>{
  event.preventDefault()
  notify(t('图形上下文已中断，正在等待恢复','Graphics interrupted. Waiting for recovery.'))
})
canvas.addEventListener('webglcontextrestored',()=>location.reload())
renderer.toneMapping=AgXToneMapping
renderer.shadowMap.enabled=true;renderer.shadowMap.type=PCFSoftShadowMap
renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true
const textures=createTextures()
const sky=surroundings(scene,renderer,textures)
const reflection=towerReflection(renderer,scene)
textures.gantry=reflection.texture
textures.apron=reflection.apron
const feeds=[0,1].map(()=>new WebGLRenderTarget(512,288,{type:renderer.extensions.has('EXT_color_buffer_float')?HalfFloatType:undefined}))
const monitor=new PerspectiveCamera(50,16/9,.12,8500)
function prepareSite(spec:Vehicle){
  return createSite(spec,textures,feeds.map(feed=>feed.texture),sky.night)
}
let vehicle=V3
let site=prepareSite(vehicle),alternate:typeof site|undefined
let {mission,player,tower,bunker,effects,ship}=site
const gloves=createGloves()
camera.add(gloves.root)
const lamp=new SpotLight(0xe3efff,0,48,.54,.52,1.6)
lamp.target.position.set(0,0,-6)
camera.add(lamp,lamp.target)
scene.add(camera,site.root)
const finish=film(renderer,scene,camera)
const ray=new Raycaster(),aim=new Vector2()
ray.far=3.8
let view='',walking=false,clean=false,time=0,pressed=-1,unpress=0
let night=1, nightTarget=1, reach=0, pov=0
let pixelRatio=Math.min(2,devicePixelRatio),frames=0,qualityTime=0
let feedFrame=0,feedTime=0,feedOffset=0,uiTime=0,hover=-1
let theta=overviewAngle,elevation=0,radius=250,trackY=73
let framing=launchOverview(vehicle,1,true)
let overviewAspect=1
const shadowPos=v(1e3,1e3,1e3)
let prevPhase='',lastZone=false
const dial=v(0,0,0),focus=v(0,0,0)
const points=new Map<number,Vector2>()
const mouse=new MouseLook(canvas,(dx,dy)=>player.turn(dx,dy),onLookChange,lockUnavailable,clickScene)
const modal=()=>ui.welcome.open||ui.guide.open||ui.lift.open
function onLookChange(){
  player.clear()
  refreshMode()
  if(mouse.active)notify(t('鼠标已锁定 · 按 Esc 恢复拖动视角','Mouse locked · Press Esc to return to dragging'))
  else $('#toast').classList.remove('on')
}
function lockUnavailable(){
  notify(t('未能锁定鼠标 · 短拖后按住可持续转头，按 V 重试','Mouse lock unavailable · Drag a little and hold to turn, or press V to retry'))
}
function refreshMode(){
  const freeLook=mouse.active
  ui.hud.classList.toggle('immersive',freeLook)
  canvas.classList.toggle('free-look',freeLook)
  ui.mode.hidden=!walking||mobile
  ui.mode.setAttribute('aria-pressed',String(freeLook))
  const mode=freeLook?t('退出第一人称 · Esc','Exit first person · Esc'):t('进入第一人称 · V','Enter first person · V')
  ui.mode.setAttribute('aria-label',mode)
  ui.mode.innerHTML=icon('lookMode')+'<span>'+mode+'</span>'
}
function release(){
  mouse.release()
  points.clear()
  player.clear()
  refreshMode()
}
function enterLook(){
  if(walking&&!mobile&&!modal())mouse.enter()
}
function toggleLook(){if(mouse.requested)release();else enterLook()}
ui.mode.onclick=toggleLook
ui.lang.onclick=()=>{
  toggleLanguage()
  refreshMode()
  telemetry(mission)
  $('#toast').classList.remove('on')
  uiTime=0
}
function resize(){
  // Keep the live camera centred in the space beside or above the setup panel.
  const panel=ui.welcome.open?ui.setup.getBoundingClientRect():null
  let height=innerHeight
  if(panel){
    if(panel.left>0)camera.setViewOffset(innerWidth,height,(innerWidth-panel.left)/2,0,innerWidth,height)
    else{
      // Extend the sky behind the header and the rounded corners of the sheet.
      const top=$('header').getBoundingClientRect().bottom-8
      height=Math.min(innerHeight,Math.ceil(panel.top)+24)
      camera.setViewOffset(innerWidth,Math.max(1,panel.top-top),0,-top,innerWidth,height)
    }
  }else{
    camera.aspect=innerWidth/height
    camera.clearViewOffset()
  }
  overviewAspect=(panel?.left||innerWidth)/(panel&&panel.left===0?camera.view!.fullHeight:height)
  const zoomRatio=radius/framing.radius
  framing=launchOverview(vehicle,overviewAspect,ui.welcome.open)
  if(view==='overview'&&!mission.recovering)radius=framing.radius*zoomRatio
  // Cap the multisampled HDR buffers on high-DPI displays.
  renderer.setPixelRatio(Math.min(pixelRatio,Math.sqrt(2048000/(innerWidth*height))))
  renderer.setSize(innerWidth,height,false)
  canvas.style.width=innerWidth+'px';canvas.style.height=height+'px'
  finish.resize()
  camera.updateProjectionMatrix()
}
ui.setup.reset()
ui.welcome.showModal()
const setupObserver=new ResizeObserver(resize)
setupObserver.observe(ui.setup)
resize();addEventListener('resize',resize)
function recoveryRadius(){
  return (mission.shipReturn?162:198)*(vehicle===V4?1.19:1)
}
function cameraPreset(name:string){
  if(mission.mode!=='idle'&&['cabin','bridge'].includes(name)){notify(t('栈桥已收回，重置任务后可登舰','Bridge retracted. Reset to board.'));return}
  if(mission.mode!=='idle'&&name==='tower'){name='down';notify(t('栈道已收回，已切换至塔顶相机','Walkway retracted. Switched to the tower camera.'))}
  hover=-1
  view=name;walking=name!=='overview'&&name!=='upperArray'&&!views.includes(name)&&!details[name]
  panY=rotate=pitch=0;optic=1
  markView(view);release()
  canvas.classList.toggle('fp',walking)
  ui.touch.hidden=!mobile||!walking
  ui.dot.hidden=!walking;ui.prompt.hidden=true
  shadowPos.x=1e5
  renderer.shadowMap.needsUpdate=true
  if(name==='overview'){
    theta=overviewAngle;elevation=0;radius=framing.radius
    if(mission.recovering)radius=recoveryRadius()
    trackY=mission.recovering?mission.body.y+29:framing.targetY+mission.altitude
  }
  if(!walking)return
  pov=70
  const upperDeck=vehicle.deckY+2*vehicle.deckSpacing
  switch(name){
    case 'bunker':
      player.place(bunker.spawn,bunker.target);pov=bunker.fov;feedTime=0;feedFrame=0
      break
    case 'cabin':player.place(v(1.85,upperDeck+1.7,1.1),v(-1.35,upperDeck+.5,-4.55));break
    case 'tower':player.place(v(15.15,vehicle.roofY+1.7,9.95),v(0,vehicle.bridgeY+.6,2.4));break
    case 'ground':player.place(v(26,1.7,23),v(0,47,-6));pov=78;break
    case 'lift':player.place(v(-1.26,1.7,-14.63),v(-3.28,1.47,-15.25));break
    case 'bridge':player.place(v(0,vehicle.bridgeY+1.7,-11),v(0,vehicle.bridgeY+1.35,-4.48));break
  }
  // A click can arrive before the first animation frame in the new view.
  cameraPose(0)
  camera.updateMatrixWorld(true)
  if(name==='bunker')bunker.root.updateMatrixWorld(true)
  enterLook()
}
function selectVehicle(spec:Vehicle){
  if(spec!==vehicle){
    const previous=site
    site=alternate??prepareSite(spec)
    alternate=previous
    scene.remove(previous.root)
    scene.add(site.root)
    ;({mission,player,tower,bunker,effects,ship}=site)
    vehicle=spec
  }
  reflection.setHeight(spec===V4?190:150)
  framing=launchOverview(spec,overviewAspect,ui.welcome.open)
  $('#active-vehicle').textContent=spec.id
  $('#lift-id').textContent='OLIT-0'+spec.id.slice(1)+'  /  LIFT'
  for(const button of document.querySelectorAll<HTMLElement>('[data-floor]')){
    button.querySelector('small')!.textContent=player.stops[Number(button.dataset.floor)]+' m'
  }
  feedFrame=feedOffset=feedTime=0
  cameraPreset(view||'overview')
  telemetry(mission)
}
selectVehicle(V3)
function setNight(enabled:boolean){
  nightTarget=Number(enabled)
  ui.day.innerHTML=icon(nightTarget?'moon':'day')
  ui.day.setAttribute('aria-pressed',String(enabled))
}
setNight(true)
function toggleNight(){setNight(!nightTarget)}
ui.setup.onchange=e=>{
  const input=e.target as HTMLInputElement
  if(input.name==='vehicle')selectVehicle(input.value==='v4'?V4:V3)
  if(input.name==='view')cameraPreset(input.value)
  if(input.name==='light')setNight(input.value==='night')
}
function enterScene(event:Event){
  event.preventDefault()
  setupObserver.disconnect()
  ui.welcome.close()
  ui.hud.prepend($('header'))
  alternate?.dispose()
  alternate=undefined
  ui.hud.hidden=false
  resize()
  sound.unlock()
  if(event.type==='click')enterLook()
}
// Production CSP blocks form submission, including the submit event.
$('#enter').onclick=enterScene
ui.welcome.oncancel=enterScene
function toggleSound(){
  sound.toggle()
  ui.audio.innerHTML=icon(sound.enabled?'audio':'mute')
  ui.audio.setAttribute('aria-pressed',String(sound.enabled))
}
function reset(){
  const abort=mission.mode==='count'
  mission.reset();sound.reset();feedOffset=0;feedFrame=0
  renderer.shadowMap.needsUpdate=true
  reflection.invalidate()
  player.hatchTarget=0
  if(view!=='bunker'&&!walking)cameraPreset('overview')
  notify(abort?t('已终止发射，系统复位','Launch aborted. Systems reset.'):t('发射系统已复位','Launch systems reset'))
}
function control(i:number){
  sound.effect('click');pressed=i;unpress=time+.21;reach=1
  if(i===0){
    if(mission.mode!=='idle')return notify(t('水冷系统由发射程序自动控制','Deluge is controlled by the launch sequence'))
    mission.manualWater=!mission.manualWater
    notify(mission.manualWater?t('水冷导流已启动','Water deluge on'):t('水冷导流已关闭','Water deluge off'))
  }else if(i===1){
    if(mission.mode!=='idle')return
    if(walking&&(player.inside||player.feet.y>vehicle.bridgeY-3&&player.feet.z> -12.6||player.feet.x>5.5&&player.feet.y>vehicle.roofY-2))cameraPreset('overview')
    player.hatchTarget=0;mission.launch()
    notify(t('发射倒计时已启动','Launch countdown started'))
  }else if(i===2){
    feedOffset=(feedOffset+1)%views.length;feedFrame=0
    if(walking&&player.inBunker)notify(t('监控机位已切换','Camera feeds switched'))
    else cameraPreset(views[feedOffset])
  }else if(i===3||i===4){
    const upper=i===4
    if(!(upper?mission.canShip:mission.canCatch))return notify(mission.recovering?
      t('机械臂作业中，请先完成下放','Finish the current recovery first'):t('助推器升至 1,500 米后可启动回收','Recovery unlocks at 1,500 m'))
    player.hatchTarget=0
    mission.recover(upper)
    feedOffset=3;feedFrame=0
    if(!walking||!player.inBunker)cameraPreset('overview')
    notify(upper?t('星舰再入 · 开始离轨点火','Ship return · Deorbit burn'):t('助推器返航制导已接管','Booster return guidance active'))
  }else if(i===5){
    if(!mission.canLower)return notify(t('捕获并稳定后可下放','Wait for capture and stabilization'))
    mission.lower()
  }
}
ui.start.onclick=()=>{
  switch(mission.primaryAction){
    case 'launch':control(1);break
    case 'abort':case 'reset':reset();break
    case 'booster':control(3);break
    case 'ship':control(4);break
    case 'lower':case 'restack':control(5);break
  }
  telemetry(mission)
}
ui.day.onclick=toggleNight
ui.audio.onclick=toggleSound
$('#screen').onclick=async()=>{
  try{
    if(document.fullscreenElement)await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  }catch{notify(t('当前浏览器不支持全屏','Fullscreen unavailable'))}
}
ui.more.onclick=()=>angles(ui.angles.hidden)
function guide(){release();angles(false);telemetry(mission);ui.guide.showModal()}
$('#help').onclick=guide
ui.solo.onclick=()=>{ui.guide.close();control(4)}
ui.restart.onclick=()=>{ui.guide.close();reset()}
for(const button of document.querySelectorAll<HTMLButtonElement>('[data-view]')){
  button.onclick=()=>cameraPreset(button.dataset.view!)
}
for(const dialog of [ui.guide,ui.lift]){
  for(const b of dialog.querySelectorAll<HTMLButtonElement>('.close'))b.onclick=()=>dialog.close()
  dialog.onclick=e=>{if(e.target===dialog)dialog.close()}
}
for(const b of document.querySelectorAll<HTMLButtonElement>('[data-floor]'))b.onclick=()=>{ui.lift.close();ride(Number(b.dataset.floor))}
function ride(index:number){
  if(player.stops[index]===player.elevator)return
  player.ride(index);sound.effect('lift')
  notify(t('电梯前往 L','Lift to L')+index+' · '+player.stops[index]+' m')
}
function selectedButton(x=innerWidth/2,y=innerHeight/2){
  if(!walking)return -1
  aim.set(x/innerWidth*2-1,1-y/innerHeight*2)
  ray.setFromCamera(aim,camera)
  if(player.inBunker){
    const hit=ray.intersectObject(bunker.buttons,false)[0]
    if(hit?.faceIndex!=null)return Math.floor(hit.faceIndex/2)
  }
  if(player.inLift&&!player.riding){
    for(let i=0;i<4;i++){
      const center=dial.set(-2.70,player.elevator+1.10+.2*i,-15.9)
      if(ray.ray.distanceToPoint(center)<.104)return i+bunker.keyCount
    }
  }
  return -1
}
function actionName(){
  if(!walking)return ''
  const liftStatus=t('电梯运行中','Lift moving')+' · '+player.elevator.toFixed(1)+' m'
  if(player.riding)return liftStatus
  const id=selectedButton()
  const key='[E]  '
  if(id!==-1)return key+(id>=bunker.keyCount?t('前往 L','Go to L')+(id-bunker.keyCount):[
    t('水冷导流','Water deluge'),t('点火发射','Launch'),t('切换监控机位','Cycle feeds'),t('回收助推器','Recover booster'),t('回收星舰','Recover ship'),t('下放 / 复装','Lower / restack')
  ][id])
  if(player.inLift)return key+t('选择电梯楼层','Select floor')
  if(player.nearLift)return player.liftSpeed?liftStatus:key+(Math.abs(player.elevator-player.feet.y)<.5?t('进入电梯','Enter lift'):t('呼叫电梯','Call lift'))
  if(player.nearHatch&&mission.mode==='idle')return key+(player.hatchTarget?t('关闭气闸舱门','Close hatch'):t('开启气闸舱门','Open hatch'))
  if(player.nearDoor)return key+(player.doorTarget?t('关闭防爆门','Close blast door'):t('开启防爆门','Open blast door'))
  if(player.nearLadder)return mobile?t('↑ 上行　↓ 下行','↑ Up　↓ Down'):t('[Space] 上行　[Q] 下行','[Space] Up　[Q] Down')
  return ''
}
function interact(id=selectedButton()){
  if(!walking||player.riding)return
  reach=1
  if(id!==-1)return id>=bunker.keyCount?ride(id-bunker.keyCount):control(id)
  if(player.inLift){release();ui.lift.showModal();return}
  if(player.nearLift){
    if(player.liftSpeed)return
    if(Math.abs(player.elevator-player.feet.y)>.5){player.call();sound.effect('beep');return}
    player.place(v(-3.6,player.elevator+1.7,-14.53),v(-2.76,player.elevator+1.41,-15.95))
    release();ui.lift.showModal()
  }else if(player.nearDoor){
    if(player.doorTarget&&Math.abs(player.feet.z-vehicle.bunkerZ-5)<.58)return notify(t('请先离开门框','Step clear of the doorway'))
    player.doorTarget=1-player.doorTarget;sound.effect('door')
  }else if(player.nearHatch&&mission.mode==='idle'){
    if(player.hatchTarget&&Math.abs(player.feet.z+4.41)<.54)return notify(t('请先离开舱门轨道','Step clear of the hatch'))
    player.hatchTarget=1-player.hatchTarget;sound.effect('door')
  }
}

addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey)return
  if(ui.welcome.open){
    if(e.key==='Enter'&&e.target===$('#welcome-title'))$('#enter').click()
    return
  }
  if(e.code==='Escape'){angles(false);release()}
  if(modal())return
  if(e.code==='Space')e.preventDefault()
  player.keys.add(e.code)
  if(e.repeat)return
  sound.unlock()
  switch(e.code){
    case 'KeyV':toggleLook();break
    case 'KeyC':clean=!clean;ui.hud.classList.toggle('clean',clean);break
    case 'KeyF':lamp.intensity=lamp.intensity?0:47;notify(lamp.intensity?t('头灯已开启','Headlamp on'):t('头灯已关闭','Headlamp off'));break
    case 'KeyM':toggleSound();break
    case 'KeyH':guide();break
    case 'KeyN':toggleNight();break
    case 'KeyE':interact();break
    case 'KeyR':reset();break
    case 'KeyB':control(4);break
    case 'Digit5':control(5);break
    case 'Digit1':case 'Digit2':case 'Digit3':case 'Digit4':control(Number(e.code.slice(-1))-1);break
  }
})
addEventListener('keyup',e=>player.keys.delete(e.code))
addEventListener('blur',release)
addEventListener('pointerdown',e=>{
  if(ui.welcome.open)return
  sound.unlock()
  if(!(e.target as Element).closest('nav'))angles(false)
})
let startX=0,startY=0,pinch=0
function pinchLength(){const [a,b]=[...points.values()];return a.distanceTo(b)}
canvas.onpointerdown=e=>{
  if(walking&&e.pointerType==='mouse'){
    if(mouse.active)interact()
    else mouse.startDrag(e)
    return
  }
  startX=e.clientX;startY=e.clientY
  points.set(e.pointerId,new Vector2(startX,startY))
  if(points.size===2)pinch=pinchLength()
  canvas.setPointerCapture(e.pointerId)
}
function zoom(factor:number){
  if(view==='overview')radius=clamp(radius*factor,11,720)
  else if(walking)pov=clamp(pov*factor,28,94)
  else optic=clamp(optic*factor,.26,1.38)
}
canvas.oncontextmenu=e=>e.preventDefault()
canvas.onwheel=e=>{e.preventDefault();zoom(Math.exp(e.deltaY*.00105))}
canvas.onpointermove=e=>{
  if(mouse.locked||mouse.dragTo(e))return
  const p=points.get(e.pointerId)
  if(!p){
    hover=selectedButton(e.clientX,e.clientY)
    canvas.classList.toggle('aim',hover>=0)
    return
  }
  const dx=e.clientX-p.x,dy=e.clientY-p.y
  p.set(e.clientX,e.clientY)
  if(points.size===2){
    const next=pinchLength()
    if(next>0)zoom(pinch/next)
    pinch=next
  }else if(view==='overview'){
    if(e.buttons===2||e.shiftKey)panY=clamp(panY+dy*radius*.0012,-64,74)
    else{theta-=dx*.005;elevation=clamp(elevation+dy*.004,-1.17,1.46)}
  }else if(details[view]){
    const max=details[view].limit
    rotate=clamp(rotate-dx*.003,-max,max)
    pitch=clamp(pitch+dy*.002,-max*.54,max*.54)
  }else if(walking)player.turn(dx*(mobile?1.64:1.15),dy*(mobile?1.64:1.15))
}
canvas.onpointerup=e=>{
  if(!points.delete(e.pointerId)||mouse.locked||!walking||Math.hypot(e.clientX-startX,e.clientY-startY)>5)return
  clickScene(e.clientX,e.clientY,e.pointerType==='touch')
}
function clickScene(x:number,y:number,touch=false){
  const id=selectedButton(x,y)
  if(id!==-1)return interact(id)
  if(touch||player.nearHatch||player.nearDoor||player.nearLift)interact()
}
canvas.onpointercancel=e=>points.delete(e.pointerId)
$('#use').onclick=()=>interact()
for(const [id,key] of [['jump','Space'],['descend','KeyQ']]){
  const button=$('#'+id)
  button.onpointerdown=e=>{button.setPointerCapture(e.pointerId);player.keys.add(key)}
  button.onlostpointercapture=()=>player.keys.delete(key)
}
const stick=$('#stick')
stick.onpointerdown=e=>stick.setPointerCapture(e.pointerId)
stick.onpointermove=e=>{
  if(!stick.hasPointerCapture(e.pointerId))return
  const r=stick.getBoundingClientRect()
  player.dragX=clamp((e.clientX-r.left-r.width/2)/32,-1,1)
  player.dragZ=clamp((e.clientY-r.top-r.height/2)/32,-1,1)
  $('#stick span').style.transform='translate('+player.dragX*24+'px,'+player.dragZ*24+'px)'
}
stick.onlostpointercapture=()=>{player.dragX=player.dragZ=0;$('#stick span').style.transform=''}

function feedCamera(cam:PerspectiveCamera,index:number){
  const p=mission.body
  cam.up.set(0,1,0)
  const aspect=Math.min(1,cam.aspect/1.35)
  if(index===0){
    cam.position.set(0,9.8,.04);cam.up.set(0,0,-1);cam.lookAt(0,20,0);cam.fov=58/aspect
  }else if(index===1){
    cam.position.set(7.15,vehicle.roofY+7,-11.22);cam.lookAt(-2,vehicle.bridgeY-12,1);cam.fov=73
  }else if(index===2){
    cam.position.copy(dial.set(5,31,1.5).applyQuaternion(mission.orientation)).add(p)
    cam.lookAt(focus.set(p.x-6,p.y-40,p.z));cam.fov=68
  }else if(index===3){
    focus.set(0,mission.shipReturn?vehicle.shipHeight*.49:vehicle.boosterHeight*.51,0).applyQuaternion(mission.orientation).add(p)
    cam.position.copy(focus).add(dial.set(220,6,85));cam.lookAt(focus);cam.fov=(vehicle.id==='V4'?29:24)/aspect
  }else{
    const y=mission.railY,z=mission.sled
    const wide=mission.recovering?smooth(.2,9,mission.pinGap)*Number(mission.mode==='return'):1
    const ship=mission.shipReturn
    cam.position.set((ship?7.45:6.8)+wide*3.9,y+(ship?.72:.025)+wide*.5,z-4.15)
    cam.lookAt((ship?5.68:4.98)+wide*1.5,y+(ship?.48:.14)+wide*2.2,z)
    cam.fov=((ship?39:30)+wide*37)/aspect
  }
  cam.fov=Math.min(115,cam.fov)
  cam.updateProjectionMatrix()
}
function cameraPose(dt:number){
  camera.up.set(0,1,0)
  if(walking){
    const bob=Math.sin(player.stride*2)*.024*player.moving-player.landing
    camera.position.copy(player.feet)
    camera.position.y+=1.7+bob
    camera.rotation.copy(player.view)
    camera.rotation.z=Math.sin(player.stride)*.005*player.moving
    if(camera.position.y>100&&!player.inside)camera.rotation.z+=Math.sin(time*1.45)*.0022
    camera.fov=Math.min(109,pov+Math.max(0,1.36-camera.aspect)*25)
  }else if(view==='upperArray'){
    // Look up from inside the open interstage, then pull clear on separation.
    const q=mission.separated?mission.upperAttitude:mission.attitude
    const gap=mission.transfer?1:mission.shipReturn?1-smooth(0,5,mission.operationTime):smooth(0,1,mission.stageTime)
    camera.position.set(0,-2.55-2.7*gap,0).applyQuaternion(q).add(mission.upper)
    camera.up.set(0,0,-1).applyQuaternion(q)
    camera.lookAt(mission.upper)
    camera.fov=clamp(360/Math.PI*Math.atan(4.65/((2.55+2.7*gap)*Math.min(camera.aspect,1)))*optic,20,158)
  }else if(view==='overview'){
    const returning=mission.recovering
    const p=mission.body
    const rise=mission.mode==='flight'?mission.altitude:0
    const baseline=framing.targetY
    // Pull back as the exhaust clears the pad, then tighten on the upper
    // stage after separation. Leave room below the engines on return too.
    const plume=smooth(0,85,rise)
    // Move from the midpoint of the pad and tower to the rocket axis
    // during liftoff or a close inspection, then ease back after restacking.
    const padZ=-7*smooth(.4,.95,radius/(returning?recoveryRadius():framing.radius))
    const restack=mission.shipReturn&&mission.boosterParked?smooth(0,9,mission.operationTime):0
    const belly=mission.shipReturn?1-smooth(0,6.8,mission.flipTime):0
    // Orbit towards the gap between the arms. Frame both wings through
    // contact, then ease back out as the dampers settle.
    const approach=mission.shipReturn?smooth(6,14,mission.flipTime):0
    const contact=approach*smooth(13,18,mission.flipTime)*(1-smooth(3,9,mission.caughtTime))
    if(returning){
      const middle=vehicle.shipHeight*.49
      const centre=mission.shipReturn?middle+(mission.pin-middle)*contact:vehicle.boosterHeight*.46-14*smooth(0,240,mission.pinGap)
      focus.set(0,centre,0).applyQuaternion(mission.orientation).add(p)
      focus.lerp(dial.set(0,baseline,padZ),restack)
      trackY=focus.y
      focus.y+=panY
    }else{
      trackY+=(baseline+Math.max(0,rise-3)-9*plume-trackY)*(1-Math.exp(-dt*9.5))
      focus.set(p.x,trackY+panY,p.z+padZ*(1-plume))
    }
    if(mission.upperAscent){
      dial.copy(mission.upper)
      dial.y+=vehicle.shipHeight*.25
      focus.lerp(dial,smooth(0,3,mission.stageTime))
    }
    const glide=belly*(1-smooth(10,21,mission.returnTime))
    const returnTilt=-.03+.93*belly-1.01*glide+.22*contact
    const padTilt=(.034-.212*night)*(1-smooth(0,290,rise))
    const tilt=clamp(elevation+(returning?MathUtils.lerp(returnTilt,padTilt,restack):padTilt),-1.54,1.54)
    const azimuth=theta-(.84*approach+.19*glide)*(1-restack)
    const fit=returning?(1+Math.max(0,1-camera.aspect)*.55)*(clean?1:1.045+Math.max(0,780-innerHeight)*.00038):1
    const entry=belly*(1-smooth(19,27,mission.returnTime))
    const returnZoom=1-.38*entry*clamp((camera.aspect-.58)*1.7,0,1)-(.34*approach+.39*contact)*(1-restack)
    const zoomScale=returning?MathUtils.lerp(returnZoom*fit,framing.radius/recoveryRadius(),restack)
      :1+.18*plume-.66*smooth(1.2,8,mission.stageTime)
    const orbitR=Math.max(11,radius*zoomScale)
    const horizontal=orbitR*Math.cos(tilt)
    camera.position.set(horizontal*Math.sin(azimuth),Math.max(1.8,trackY+Math.sin(tilt)*orbitR),horizontal*Math.cos(azimuth)).add(dial.set(focus.x,focus.y-trackY,focus.z))
    camera.lookAt(focus)
    camera.fov=overviewFov
  }else if(details[view]){
    const rig=view==='panels'&&vehicle===V4?upperTankRig:details[view]
    focus.copy(rig.at)
    inspectOffset.subVectors(rig.eye,rig.at)
    if(view==='arms')focus.y+=mission.armsY-V3.idleRail
    if(view==='grid')focus.y+=vehicle.boosterPin-V3.boosterPin
    if(view==='hotstage')focus.y+=vehicle.boosterHeight-V3.boosterHeight
    if(view==='tiles'&&vehicle===V3)focus.set(4.41,24,.9)
    const angle=Math.atan2(inspectOffset.x,inspectOffset.z)+rotate
    const d=inspectOffset.length()
    const phi=clamp(Math.asin(inspectOffset.y/d)+pitch,-1.42,1.42)
    inspectOffset.setFromSphericalCoords(d,Math.PI/2-phi,angle)
    if(view==='panels'||view==='tiles'){
      const q=mission.separated?mission.upperAttitude:mission.attitude
      focus.applyQuaternion(q).add(mission.upper)
      inspectOffset.applyQuaternion(q)
    }else if(!['arms','clamps'].includes(view)){
      focus.y-=20
      if(mission.transfer){
        if(view==='raptor'){
          focus.set(2.49,1.2,1.435)
          inspectOffset.multiplyScalar(1.8)
        }else focus.set(4.92,mission.pin,0)
        focus.applyQuaternion(mission.upperAttitude).add(mission.upper)
        inspectOffset.applyQuaternion(mission.upperAttitude)
      }else{
        focus.applyQuaternion(mission.attitude).add(mission.position)
        inspectOffset.applyQuaternion(mission.attitude)
      }
    }
    camera.position.copy(focus).add(inspectOffset)
    camera.lookAt(focus)
    camera.fov=clamp(rig.fov*optic+Math.max(0,1.3-camera.aspect)*24,15,105)
  }else{
    feedCamera(camera,views.indexOf(view))
    camera.fov=clamp(camera.fov*optic,13,114)
  }
  camera.near=walking?.045:.15
  camera.updateProjectionMatrix()
}
// In standby the engine bell and rail close-ups are fixed. Reuse both
// targets until the hardware, lighting, camera routing or launch state changes.
let fixedFeeds=false
function displayFeeds(still:boolean){
  const fixed=vehicle===V4&&feedOffset===0&&still&&mission.mode==='idle'&&mission.wet===0
  const force=feedFrame===0||fixed!==fixedFeeds
  if(!force&&(fixed||time<feedTime))return
  fixedFeeds=fixed
  feedTime=time+1/30
  bunker.root.visible=false
  const shadow=renderer.shadowMap.needsUpdate
  renderer.shadowMap.needsUpdate=false
  for(let i=0;i<(force?2:1);i++){
    const index=(feedFrame++)%2
    feedCamera(monitor,(feedOffset+(index&&vehicle===V4?4:index))%views.length)
    renderer.setRenderTarget(feeds[index]);renderer.render(scene,monitor)
  }
  renderer.shadowMap.needsUpdate=shadow
  renderer.setRenderTarget(null);bunker.root.visible=true
}
function frame(dt:number){
  time+=dt
  const prevNight=night
  night+=clamp(nightTarget-night,-dt*1.35,dt*1.35)
  mouse.update(dt)
  mission.update(dt)
  if(mission.phase!==prevPhase){
    if(mission.mode==='caught')notify(mission.shipReturn?t('前翼已落座 · 发动机关机','Forward flaps seated · Engine cutoff'):t('助推器已悬吊 · 发动机关机','Booster caught · Engine cutoff'))
    if(mission.canCatch)notify(t('已达到 1,500 米，可以回收推进器','1,500 m reached · Booster recovery available'))
    if(mission.phase==='BOOSTER SECURED')notify(t('助推器已锁定，可以回收星舰','Booster secured · Ship recovery available'))
    prevPhase=mission.phase
  }
  if(player.mechanical(dt)){
    sound.effect('lift');notify(t('已到达 L','Arrived at L')+player.stops.indexOf(player.elevator)+' · '+player.elevator+' m')
    if(player.inLift)player.view.y=-Math.PI/2
  }
  player.transferStand=mission.transfer
  if(walking&&!modal()&&player.advance(dt,mission.mode!=='idle'))sound.step(player.walkingSurface)
  cameraPose(dt)
  const inBunker=walking&&player.inBunker
  const inside=walking&&player.inside
  const shake=sound.update(dt,time,camera.position,mission,inBunker,inside,player.liftSpeed!==0)
  if(shake>.001){
    camera.rotateX(shake*.0047*Math.sin(time*112.3))
    camera.rotateZ(shake*.0034*Math.cos(time*123.13))
  }
  const hullNearby=walking&&Math.hypot(player.feet.x,player.feet.z)<12&&Math.abs(player.feet.y-vehicle.bridgeY)<15
  if(lastZone&&!inside)renderer.toneMappingExposure=1.6
  renderer.toneMappingExposure+=((inside?1.45:1)-renderer.toneMappingExposure)*(1-Math.exp(-dt*3.2))
  lastZone=inside
  const gallery=walking&&player.feet.y>vehicle.roofY-4&&mission.mode==='idle'&&!inside?0:1
  const returning=mission.recovering
  const {moved,padChanged}=tower.update({time,night,height:mission.armsY,spread:mission.spread,sled:mission.sled,damper:mission.damper,pusher:mission.pusher,stand:mission.transfer,bridge:mission.bridge,gallery,
    sqd:mission.sqd,clamps:mission.clamps,elevator:player.elevator,wet:mission.wet})
  ship.booster.visible=!mission.transfer
  ship.booster.position.copy(mission.position);ship.booster.quaternion.copy(mission.attitude)
  ship.ship.position.copy(mission.upper);ship.ship.quaternion.copy(mission.separated?mission.upperAttitude:mission.attitude)
  ship.update(time,player.hatch,mission.mode==='return'&&!mission.shipReturn?smooth(25,100,mission.pinGap)*.86:0,
    inside||hullNearby&&player.hatch>.01,night,mission.flaps,mission.skinHeat,returning?0:1-smooth(0,120,mission.altitude))
  const steam=effects(time,mission,night)
  ship.updateEngines(time,mission.shipReturn?0:mission.engines,mission.shipReturn?0:mission.thrust,mission.upperEngines,mission.gimbal,mission.boosterGimbal)
  site.plasma(mission)
  site.upperFlame(time,mission.upperEngines,mission.upper.y,mission.gimbal)
  sky.update(camera.position,night,!walking&&!details[view]&&view!=='engines',mission.railY)
  if(time>unpress)pressed=-1
  const local=walking&&camera.position.distanceToSquared(bunker.spawn)<140
  bunker.setInterior(local)
  const ascent=mission.upperAscent
  const upper=ascent||mission.shipReturn
  if(inBunker&&(mouse.active||mobile))hover=selectedButton()
  bunker.update({time,night,t:mission.clock,vehicle,hover,altitude:returning?mission.body.y:ascent?mission.upper.y-20:mission.altitude,
    speed:upper?mission.upperVelocity.y:mission.motion.y,thrust:upper?mission.upperThrust:mission.thrust,
    engines:mission.engines,upperEngines:mission.upperEngines,fuel:upper?mission.upperFuel:mission.fuel,ascent,
    recovery:returning,ship:mission.shipReturn,gap:mission.pinGap,pitch:returning?mission.pitch:-Math.asin(clamp(2*mission.attitude.x*mission.attitude.w,-1,1))*180/Math.PI,
    flaps:mission.flaps,spread:mission.spread,
    canShip:mission.canShip,canLower:mission.canLower,locked:mission.clamps<.01,phase:mission.phase,wet:mission.wet,pressed,door:player.door})
  reach=Math.max(0,reach-dt*2.6)
  gloves.root.visible=walking&&!clean
  if(gloves.root.visible)gloves.update(time,player.moving,reach,camera.fov,camera.aspect,night,inBunker||inside)
  if((walking&&camera.position.distanceToSquared(shadowPos)>6.25)||sky.sun.shadow.needsUpdate||
    prevNight!==night||moved||(mission.active&&mission.altitude<225)||mission.mode==='caught'&&mission.caughtTime<8){
    renderer.shadowMap.needsUpdate=true
    shadowPos.copy(camera.position)
  }
  reflection.update(night,time,moved||(mission.active&&mission.altitude<145),padChanged)
  if(local){
    gloves.root.visible=false
    displayFeeds(!moved&&!padChanged&&prevNight===night&&night===nightTarget)
    gloves.root.visible=walking&&!clean
  }
  const still=!mission.active&&!mission.water&&(mission.mode!=='caught'||mission.caughtTime>8)
  finish.render(night,shake,!walking&&still&&!moved&&!padChanged&&night===nightTarget,steam)
  if(!clean&&time>=uiTime){
    telemetry(mission)
    const prompt=actionName()
    ui.prompt.hidden=!prompt;ui.prompt.textContent=prompt;ui.dot.classList.toggle('hot',!!prompt)
    uiTime=time+.049
  }
}
let lastTick=0,started=false
function animate(now:number){
  const delta=lastTick?(now-lastTick)/1000:0
  lastTick=now
  if(!document.hidden){
    if(started&&qualityTime<3.2&&delta<.25){
      qualityTime+=delta;frames++
      if(qualityTime>1.5&&frames/qualityTime<45&&pixelRatio>1){
        pixelRatio=pixelRatio>1.25?1.25:1;resize()
        frames=0;qualityTime=0
      }
    }
    frame(Math.min(delta,.15))
    if(!started){
      started=true
      $('#splash').style.opacity='0'
      setTimeout(()=>$('#splash')?.remove(),500)
    }
  }
  requestAnimationFrame(animate)
}
document.addEventListener('visibilitychange',()=>{lastTick=0;if(document.hidden)release()})
requestAnimationFrame(animate)
