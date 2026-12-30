import type { Vehicle } from './vehicle'
import { language, phaseName, t } from './locale'
import { CanvasTexture, SRGBColorSpace } from 'three'
import { clockLabel } from './flight'

export type BunkerState = {
  vehicle:Vehicle; countdown?:number; upperEngines:number; ascent:boolean; hover:number
  time: number; night: number; t: number; altitude: number; speed: number; fuel: number
  recovery:boolean; ship:boolean; gap:number; pitch:number; flaps:number[]; spread:number
  canShip:boolean; canLower:boolean; locked:boolean
  thrust: number; engines: number; phase: string; wet: number; door: number; pressed: number
}

type Ctx = CanvasRenderingContext2D
const cyan = '#8de7df', white = '#edf4f8', muted = '#a8bac8', amber = '#ffb171'

function surface(w: number, h: number, scale = 1) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { alpha: false })!
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 4
  ctx.scale(scale,scale)
  return { ctx, tex }
}

const instrumentLabels:Record<string,string>={
  'OPTICAL TRACKING':'光学跟踪','LAUNCH CONTROL':'发射控制','PAD SURVEILLANCE':'发射场监控',
  'LINK  OK':'连接正常','RAPTOR 3     /     CHAMBER STATUS':'猛禽 3  /  燃烧室状态',
  '03 INNER     10 MID     20 OUTER':'内圈 03    中圈 10    外圈 20','MISSION ELAPSED TIME':'任务时间',
  ALTITUDE:'高度','V / SPEED':'垂直速度',THRUST:'推力','PROP.':'推进剂',FUEL:'燃料',WATER:'冷却水',
  'STAGE STATUS':'系统状态',AVIONICS:'航电系统','GSE LINK':'地面连接',TANKS:'储罐','GN₂ PURGE':'氮气吹扫',
  DELUGE:'水冷导流',ENGINES:'发动机',MOUNT:'发射台',UPLINK:'上行链路',OK:'正常',ON:'开启',
  ARM:'就绪',RUN:'运行',IDLE:'待机',OPEN:'释放',LOCK:'锁定','IGNITION  /  COMMAND':'点火指令',
  'RT   /   16:9   •   CAMERA ARRAY':'实时监控  /  16:9','LIVE  ●':'直播  ●','LAUNCH VEHICLE':'运载火箭',
  'PWR %':'功率 %',PROP:'推进剂','RAPTOR  /  CHANNELS':'猛禽发动机通道',IGNITION:'点火发射',
  'CAM CYCLE':'切换监控',CATCH:'助推回收','WATER SYSTEM':'冷却系统','LAUNCH SEQ':'发射程序',
  'VIDEO ROUTE':'视频通道',BOOSTER:'助推器',
  'STARBASE    /    PAD 02     •     FLIGHT NETWORK     /     V3':'STARBASE    /    PAD 02     •     飞行网络     /     V3'
}

function label(c: Ctx, str: string, x: number, y: number, size: number, color = white, align: CanvasTextAlign = 'left') {
  c.fillStyle = color
  c.textAlign = align
  c.font = `600 ${size}px "SF Mono", Consolas, Menlo, monospace`
  c.fillText(t(instrumentLabels[str]??str,str), x, y)
}

function rect(c: Ctx, x: number, y: number, w: number, h: number, color: string) {
  c.fillStyle = color
  c.fillRect(x,y,w,h)
}

function disk(c: Ctx, x: number, y: number, r: number, color: string, fill = false, width = 1) {
  c.beginPath()
  c.arc(x,y,r,0,Math.PI * 2)
  c.lineWidth = width
  c.strokeStyle = c.fillStyle = color
  if (fill) c.fill()
  else c.stroke()
}

function strokeBox(c: Ctx, x: number, y: number, w: number, h: number, r: number, color: string, width = 1) {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.lineWidth = width
  c.strokeStyle = color
  c.stroke()
}

function dialScale(c:Ctx,x:number,y:number,radius:number){
  c.save()
  c.translate(x,y)
  for(let k=0;k<48;k++){
    const major=k%4===0
    rect(c,major?-2:-1,radius,major?4:2,major?11:5,major?'#82a5b8':'#47616c')
    c.rotate(Math.PI/24)
  }
  c.restore()
}

function graph(c: Ctx, x: number, y: number, w: number, h: number, samples: number[][], names: string[]) {
  const series = [cyan, amber, '#829aba']
  rect(c,x,y,w,h,'#091119')
  for (let a = 0; a < names.length; a++) {
    label(c, names[a], x + a * 95, y-12, 14, series[a])
  }
  for (let i = 0; i <= 5; i++) {
    rect(c,x,y+h*i/5,w,1,'#314351')
    label(c,String(100-i*20),x+w+8,y+h*i/5+5,12,muted)
  }
  for (let i = 0; i <= 8; i++) {
    rect(c,x+i*w/8,y,1,h,'#35434d')
    if(i%2===0)label(c,String(-12+i*1.5),x+i*w/8,y+h+16,11,muted,'center')
  }
  names.forEach((_, k) => {
    c.strokeStyle = series[k]
    c.lineWidth = 2.5
    c.beginPath()
    samples.forEach((s,i)=>{
      const value = Math.max(0,Math.min(1, s[k]))
      c.lineTo(x+w*i/179, y+h-4-(h-8)*value)
    })
    c.stroke()
    disk(c,x+w,y+h-4-(h-8)*Math.max(0,Math.min(1,samples[179][k])),4,series[k],true)
  })
}

// The black rectangle behind each video is covered by the associated render target.
export const videoRect = { x: 16, y: 96, w: 656, h: 369 }
const titles = ['OPTICAL TRACKING', 'LAUNCH CONTROL', 'PAD SURVEILLANCE']

function frame(c: Ctx, i: number, phase: string) {
  const g = c.createLinearGradient(0,0,0,576)
  g.addColorStop(0,'#192530')
  g.addColorStop(.5,'#0d151c')
  g.addColorStop(1,'#121a22')
  c.fillStyle = g
  c.fillRect(0,0,1024,576)
  rect(c,0,0,1024,42,'#25313c')
  rect(c,0,40,1024,2,'#62717d')
  rect(c,16,12,9,17,cyan)
  label(c,'S B   /   0 2',38,29,20)
  label(c,titles[i],232,29,19)
  label(c,phase==='SHIP CAUGHT'?t('星舰已捕获 · 回收成功','SHIP CAUGHT — FULL REUSE ACHIEVED'):phaseName(phase),995,28,18,cyan,'right')
  rect(c,0,536,1024,40,'#1d2933')
  rect(c,0,534,1024,2,'#435566')
  label(c,'STARBASE    /    PAD 02     •     FLIGHT NETWORK     /     V3',19,561,15,muted)
  for (let j = 0; j < 8; j++) rect(c,774+13*j,554-j,8,10+j,cyan)
  label(c,'LINK  OK',995,563,17,cyan,'right')
  for (const x of [0,1022]) rect(c,x,0,2,576,'#536171')
}

const ring = [3,10,20]
function enginePanel(c: Ctx, s: BunkerState) {
  rect(c,356,44,2,491,'#3a4a55')
  rect(c,745,44,2,491,'#3a4a55')
  label(c,'RAPTOR 3     /     CHAMBER STATUS',551,84,16,muted,'center')
  const ox=551, oy=267
  disk(c,ox,oy,152,'#09121b',true)
  disk(c,ox,oy,154,'#293d4b',false,10)
  for (const r of [45,103,154,173]) disk(c,ox,oy,r,'#42606a',false,1.5)
  for(let j=0;j<20;j++) {
    c.save()
    c.translate(ox,oy)
    c.rotate((j+.5)*Math.PI/10)
    rect(c,-1,102,2,52,'#41535f')
    rect(c,-2,150,4,5,'#7295a4')
    c.restore()
  }
  for (let j=0;j<120;j++) {
    const a=j*Math.PI/60
    c.save()
    c.translate(ox,oy)
    c.rotate(a)
    rect(c,0,162,1.6,j%5===0?8:3,j%5===0?cyan:muted)
    c.restore()
  }
  let id=0
  const rings=s.ship?[3,3]:ring
  rings.forEach((n,i)=>{
    for(let j=0;j<n;j++){
      const a = Math.PI*2*j/n+(s.ship&&i?Math.PI/3:0), r=s.ship?[35,113][i]:[28,75,128][i]
      const x=ox+r*Math.sin(a), y=oy-r*Math.cos(a)
      const lit=id++ < s.engines
      const color=lit?amber:s.phase.includes('CAUGHT')?muted:cyan
      disk(c,x,y,17.7,'#091115',true)
      disk(c,x,y,15,color,false,2.3)
      disk(c,x,y,11,lit?'#ff913a':'#25545b',true)
      if(lit)disk(c,x,y,6,'#fff2d8',true)
      else label(c,String(id).padStart(2,'0'),x,y+4,12,cyan,'center')
    }
  })
  label(c,String(s.engines).padStart(2,'0')+' / '+(s.ship?6:33)+t(' 运行中',' ACTIVE'),551,489,28,s.engines>0?amber:cyan,'center')
  label(c,s.ship?t('海平面 03    真空 03','03 SEA LEVEL    03 RVAC'):'03 INNER     10 MID     20 OUTER',551,518,15,muted,'center')
}

function center(c: Ctx, s: BunkerState, history:number[][]) {
  frame(c,1,s.phase)
  label(c,clockLabel(s.t),22,114,47)
  label(c,'MISSION ELAPSED TIME',23,143,16,muted)
  rect(c,22,161,305,1,'#526271')
  const rows = [
    ['ALTITUDE',s.altitude.toFixed(0),'m'],
    ['V / SPEED',s.speed.toFixed(1),'m/s'],
    ['THRUST',s.thrust.toFixed(2),'MN'],
    ['PROP.',s.fuel.toFixed(0),'t'],
  ]
  rows.forEach(([name,value,unit],i)=>{
    const y=205+i*44
    rect(c,22,y+9,305,1,'#2b3b45')
    label(c,name,23,y,18,muted)
    label(c,value,274,y,30,white,'right')
    label(c,unit,283,y,18,cyan)
  })
  graph(c,24,404,268,100,history,['THRUST','FUEL','WATER'])
  enginePanel(c,s)
  label(c,'STAGE STATUS',765,91,23)
  ;['AVIONICS','GSE LINK','TANKS','GN₂ PURGE','DELUGE','ENGINES','MOUNT','UPLINK'].forEach((name,i)=>{
    const y=129+36*i
    const status=[ 'OK','OK','OK','OK',s.wet>.1?'ON':'ARM',s.engines?'RUN':'IDLE',s.locked?'LOCK':'OPEN','OK' ][i]
    const color=(i===5&&s.engines)?amber:cyan
    rect(c,768,y+8,229,1,'#263846')
    label(c,name,769,y,17,muted)
    disk(c,931,y-6,5,color,true)
    label(c,status,997,y,18,color,'right')
  })
  rect(c,766,406,228,1,'#526271')
  ;['LOX','CH₄'].forEach((name,i)=>{
    label(c,name,767,447+49*i,18)
    for(let j=0;j<22;j++) rect(c,821+j*8,429+49*i,5,19,j/22<s.fuel/(s.ascent?s.vehicle.upperFuelTonnes:s.ship?26:s.vehicle.fuelTonnes)?cyan:'#394955')
  })
}

// Commanded valve sequence from the launch timeline. This panel is intentionally
// separate from the rolling measured thrust, propellant and water traces.
function sequencing(c:Ctx,s:BunkerState) {
  label(c,'IGNITION  /  COMMAND',711,84,18)
  const x=711,y=108,w=282,h=130
  rect(c,x,y,w,h,'#091119')
  for(let i=0;i<7;i++){
    rect(c,x+i*w/6,y,1,h,'#384750')
    rect(c,x,y+i*h/6,w,1,'#384750')
    label(c,['−3','','−2','','−1','','0'][i],x+i*w/6,y+h+16,12,muted,'center')
  }
  const ramp=(t:number,a:number,b:number)=>{
    const f=Math.max(0,Math.min(1,(t-a)/(b-a)))
    return f*f*(3-2*f)
  }
  c.beginPath()
  for(let j=0;j<=100;j++){
    const t=-3+3*j/100
    const p=(3*ramp(t,-2.5,-2)+10*ramp(t,-2.2,-1.68)+20*ramp(t,-1.8,-.24))/33
    c.lineTo(x+w*j/100,y+h-4-p*(h-8))
  }
  c.lineWidth=2.6
  c.strokeStyle=cyan
  c.stroke()
  for(const time of [-2.5,-2.2,-1.8]) {
    const dx=(time+3)*w/3
    rect(c,x+dx,y,1.5,h,s.t>=time?amber:'#465e69')
    disk(c,x+dx,y+8,4,s.t>=time?amber:muted,true)
  }
  if(s.t>=-3&&s.t<=0)rect(c,x+w*(s.t+3)/3,y,3,h,white)
}

function side(c: Ctx, s:BunkerState, history:number[][], i:number) {
  frame(c,i,s.phase)
  label(c,t('●   实时视频  /  机位 0','●   VIDEO     /     FEED  0')+(i===0?1:2),17,78,18,cyan)
  label(c,clockLabel(s.t),668,79,19,white,'right')
  strokeBox(c,13,93,662,375,2,'#627586',2)
  rect(c,16,96,656,369,'#0c1318')
  label(c,'RT   /   16:9   •   CAMERA ARRAY',16,506,17,muted)
  label(c,'LIVE  ●',668,506,18,cyan,'right')
  rect(c,690,43,2,492,'#3e4b52')
  if(i===0&&s.recovery){
    label(c,s.ship?t('前翼距导轨','FLAP TO RAIL'):t('捕获销距导轨','ALT TO ARMS'),713,90,19,muted)
    label(c,Math.max(0,s.gap).toFixed(2)+' m',987,133,34,white,'right')
    label(c,t('双臂开角','SPREAD'),713,181,18,muted)
    label(c,s.spread.toFixed(1)+'°',987,181,26,cyan,'right')
    const count=s.ship?6:33
    for(let j=0;j<count;j++){
      const active=j<s.engines
      const x=732+(j%6)*46,y=227+Math.floor(j/6)*41
      disk(c,x,y,14,active?amber:'#25545b',true)
      if(active)disk(c,x,y,7,'#fff5dc',true)
    }
    if(s.ship){
      label(c,t('俯仰角','PITCH'),713,290,17,muted)
      label(c,s.pitch.toFixed(1)+'°',987,290,28,white,'right')
      rect(c,715,311,266,3,'#42606a')
      rect(c,715+(s.pitch+10)*2.6,303,5,19,amber)
      for(let j=0;j<4;j++){
        const y=361+j*41
        label(c,['F1','F2','A1','A2'][j],713,y,16,muted)
        rect(c,751,y-10,158,9,'#263846')
        rect(c,751,y-10,s.flaps[j]*2,9,cyan)
        label(c,Math.round(s.flaps[j])+'°',987,y,19,white,'right')
      }
    }else label(c,s.engines+' / 33 '+t('运行中','ACTIVE'),982,502,26,cyan,'right')
  }else if (i===0) {
    sequencing(c,s)
    label(c,'LAUNCH VEHICLE',711,289,19)
    for (let n=0;n<3;n++) {
      const x=757+n*100, y=357
      disk(c,x,y,38,'#314651',false,7)
      c.beginPath()
      c.arc(x,y,38,Math.PI*.75,Math.PI*(.76+1.5*Math.min(1,history[179][n])))
      c.lineWidth=7
      c.strokeStyle=n===1?amber:cyan
      c.stroke()
      label(c,Math.round(history[179][n]*100)+'',x,y+6,22,white,'center')
      label(c,['PWR %','PROP','H₂O'][n],x,y+68,15,muted,'center')
    }
    label(c,'THRUST',712,485,16,muted)
    label(c,s.thrust.toFixed(2)+' MN',995,487,24,white,'right')
  } else {
    label(c,'RAPTOR  /  CHANNELS',715,87,19)
    for (let j=0;j<(s.ship?6:33);j++) {
      const x=731+(j%6)*48,y=123+Math.floor(j/6)*41, fired=j<s.engines
      rect(c,x-20,y-16,42,35,fired?'#493129':'#142930')
      rect(c,x-17,y+11,35,4,fired?amber:'#438782')
      disk(c,x-12,y-3,3.8,fired?amber:cyan,true)
      label(c,String(j+1).padStart(2,'0'),x+6,y+2,15,fired?amber:'#abc7cb','center')
    }
    graph(c,710,403,259,99,history,['THRUST','FUEL','H₂O'])
  }
}

// Both feeds keep their native 16:9 aspect inside the 32:9 surveillance panel.
export const splitVideo=[{x:55,y:85,w:832,h:468},{x:1161,y:85,w:832,h:468}]

function chamberMap(c:Ctx,cx:number,cy:number,rings:number[],firing:number,upper=false){
  const radii=upper?[41,142]:[42,104,172]
  disk(c,cx,cy,205,'#07101a',true)
  disk(c,cx,cy,205,'#344d5e',false,8)
  dialScale(c,cx,cy,198)
  let engine=0
  rings.forEach((count,index)=>{
    const radius=radii[index]
    disk(c,cx,cy,radius,'#253f4d',false,2)
    for(let i=0;i<count;i++){
      const angle=(i+(upper&&index===1?.5:0))*Math.PI*2/count
      const x=cx+radius*Math.sin(angle),y=cy-radius*Math.cos(angle)
      const lit=engine++<firing
      const size=upper&&index===1?44:21
      disk(c,x,y,size,lit?'#ff973f':upper&&index===1?'#183249':'#134346',true)
      disk(c,x,y,size,lit?amber:upper&&index===1?'#8bbef0':cyan,false,3)
      if(lit)disk(c,x,y,size*.53,'#fff0cd',true)
      else label(c,String(engine).padStart(2,'0'),x,y+8,size>22?31:23,white,'center')
    }
  })
}

function widePanel(c:Ctx,s:BunkerState,i:number,samples:number[][]){
  const gradient=c.createLinearGradient(0,0,0,576)
  gradient.addColorStop(0,'#14232c')
  gradient.addColorStop(.64,'#08121b')
  gradient.addColorStop(1,'#0d171e')
  c.fillStyle=gradient
  c.fillRect(0,0,2048,576)
  rect(c,0,0,2048,66,'#20303b')
  rect(c,0,64,2048,2,'#49616d')
  rect(c,23,17,9,32,cyan)
  label(c,'V4   /   '+[t('姿态与轨迹','ATTITUDE'),t('猛禽 4   /   42 台','RAPTOR 4   /   42'),t('实景监控','LIVE FEEDS')][i],52,46,38)
  label(c,clockLabel(s.t),1024,49,45,white,'center')
  const phase=s.phase==='SHIP CAUGHT'?t('星舰 V4 已捕获 · 回收成功','STARSHIP V4 CAUGHT — FULL REUSE ACHIEVED'):phaseName(s.phase)
  label(c,phase,2014,46,phase.length>30?31:37,s.engines||s.upperEngines?amber:cyan,'right')
  if(i===2){
    for(const r of splitVideo){
      strokeBox(c,r.x-3,r.y-3,r.w+6,r.h+6,4,'#455a69',4)
      for(const side of [-1,1])for(const edge of [-1,1]){
        const x=side<0?r.x-5:r.x+r.w+5,y=edge<0?r.y-5:r.y+r.h+5
        rect(c,x,y,-44*side,-5*edge,cyan)
        rect(c,x,y,-5*side,-32*edge,cyan)
      }
    }
    label(c,'◀  01',1024,233,45,white,'center')
    rect(c,946,316,156,3,'#355260')
    label(c,'02  ▶',1024,432,45,white,'center')
    return
  }
  if(i===1){
    const booster=s.ship?0:s.engines
    for(const x of [459,1540])rect(c,x,91,2,460,'#2e414e')
    for(const [x,txt,count] of [[701,'B',booster],[1291,'S',s.upperEngines]] as const){
      const upper=txt==='S'
      chamberMap(c,x,299,upper?[3,6]:ring,count,upper)
      label(c,(upper?'S2   ':'B1   ')+count+' / '+(upper?9:33),x,555,40,count?amber:cyan,'center')
    }
    const metrics=[
      ['THRUST',s.thrust.toFixed(2)+' MN'],['PROP.',Math.round(s.fuel)+' t'],
      [t('水冷','DELUGE'),Math.round(s.wet*100)+' %'],
      [t('距导轨','ALT TO ARMS'),s.recovery?Math.max(0,s.gap).toFixed(2)+' m':'—'],
      [t('双臂开角','SPREAD'),s.spread.toFixed(1)+'°'],
      ['MOUNT',s.locked?t('锁定','LOCK'):t('释放','OPEN')],
    ]
    metrics.forEach(([key,value],j)=>{
      const x=j<3?43:1584,y=130+154*(j%3)
      label(c,key,x,y,36,muted)
      label(c,value,x,y+66,58,j===0&&s.thrust>0?amber:white)
      rect(c,x,y+85,394,j<3?7:3,'#354b55')
      if(j<3)rect(c,x,y+85,394*Math.min(1,samples[179][j]),7,j===0?amber:cyan)
    })
    return
  }
  // Pitch rotates a wireframe silhouette about the pressure vessel centre.
  c.save()
  c.translate(285,296)
  for(const r of [109,196,212])disk(c,0,0,r,'#34515c',false,3)
  dialScale(c,0,0,199)
  for(const sign of [-1,1])rect(c,sign*85,-2,sign*104,4,amber)
  c.rotate(s.pitch*Math.PI/180)
  c.strokeStyle=cyan
  c.lineWidth=4
  for(const sign of [-1,1]){
    c.beginPath()
    c.moveTo(0,-176)
    c.quadraticCurveTo(27*sign,-146,27*sign,-92)
    c.lineTo(27*sign,155)
    c.lineTo(0,155)
    c.moveTo(27*sign,52)
    c.lineTo(sign*61,107)
    c.lineTo(sign*61,155)
    c.lineTo(sign*27,155)
    c.moveTo(sign*23,-126)
    c.lineTo(sign*45,-81)
    c.lineTo(sign*27,-81)
    c.stroke()
  }
  for(let j=-90;j<=150;j+=30)rect(c,-26,j,52,2,'#489c9f')
  c.restore()
  label(c,s.pitch.toFixed(1)+'°',285,556,37,white,'center')
  for(let j=0;j<4;j++){
    const y=148+j*107
    label(c,['F1','F2','A1','A2'][j],559,y,36,muted)
    rect(c,626,y-20,214,16,'#34434d')
    rect(c,626,y-20,s.flaps[j]*3,16,cyan)
    label(c,Math.round(s.flaps[j])+'°',942,y,33,white,'right')
  }
  for(let j=0;j<2;j++){
    const y=128+239*j,colour=j?amber:cyan
    label(c,j?'V / SPEED':'ALTITUDE',1010,y,36,muted)
    label(c,j?s.speed.toFixed(1)+' m/s':Math.round(s.altitude)+' m',1990,y,49,colour,'right')
    for(let k=0;k<4;k++)rect(c,1010,y+36+38*k,978,2,'#233e4d')
    const values=samples.map(point=>point[3+j]||0)
    const low=Math.min(...values,0),range=Math.max(...values,1)-low
    c.beginPath()
    values.forEach((v,k)=>c.lineTo(1010+978*k/179,y+150-114*(v-low)/range))
    c.lineWidth=5;c.strokeStyle=colour;c.stroke()
    disk(c,1988,y+150-114*(values[179]-low)/range,7,colour,true)
  }
}

export function createDisplays(wide=false) {
  const screens = wide?[surface(1024,288,.5),surface(1536,432,.75),surface(1024,288,.5)]:[surface(512,288,.5),surface(1024,576),surface(512,288,.5)]
  const samples:number[][] = Array.from({length:180},()=>[0,1,0])
  let lastTime = -Infinity, prevT = -Infinity, lastPhase='',lastLanguage=''
  function update(s:BunkerState) {
    if(lastLanguage!==language){lastTime=-Infinity;lastLanguage=language}
    if (lastPhase===s.phase && s.time >= lastTime && s.time-lastTime < 1/15 && s.t>=prevT) return
    lastPhase=s.phase
    if (s.t===prevT && samples.every(v=>v[2]===s.wet) && lastTime!==-Infinity && s.phase==='STANDBY') return
    if(s.t<prevT || s.time<lastTime) samples.forEach(v=>{v[0]=v[2]=v[3]=v[4]=0;v[1]=1})
    prevT=s.t
    lastTime=s.time
    samples.shift()
    samples.push([s.thrust/(s.ship?7.35:s.vehicle.thrustMN),s.fuel/(s.ship?26:s.ascent?s.vehicle.upperFuelTonnes:s.vehicle.fuelTonnes),s.wet,s.altitude,s.speed])
    if(wide){
      screens.forEach((screen,i)=>widePanel(screen.ctx,s,i,samples))
    }else{
      const active=s.ascent?{...s,engines:s.upperEngines,ship:true}:s
      center(screens[1].ctx,active,samples)
      for(const n of [0,2]) side(screens[n].ctx,active,samples,n)
    }
    for(const screen of screens) screen.tex.needsUpdate=true
  }
  return { screens:screens.map(v=>v.tex), update }
}

export const keyColors=['#f4b460','#ff6635','#83ccef','#7de6b0','#76e4e2','#d7dfa6']
export function buttonAtlas(){
  const {ctx,tex}=surface(384*3,240*2)
  keyColors.forEach((_,i)=>{
    ctx.save()
    ctx.translate(384*(i%3),240*Math.floor(i/3))
    ctx.beginPath()
    ctx.rect(0,0,384,240)
    ctx.clip()
    buttonFace(ctx,i)
    ctx.restore()
  })
  return tex
}

function buttonFace(c:Ctx,i:number) {
  const color=keyColors[i]
  const face=c.createLinearGradient(0,0,42,240)
  face.addColorStop(0,'#36424a')
  face.addColorStop(.13,'#1d272e')
  face.addColorStop(.76,'#11181f')
  face.addColorStop(1,'#090e13')
  c.fillStyle=face
  c.fillRect(0,0,384,240)
  c.shadowBlur=15
  c.shadowColor=color
  strokeBox(c,15,15,354,210,18,color,7)
  c.shadowBlur=0
  strokeBox(c,24,24,336,192,13,'#080d10',3)
  rect(c,47,48,33,10,color)
  rect(c,86,48,10,10,color)
  label(c,['01','02','03','4A','4B','05'][i],337,66,34,color,'right')
  c.shadowBlur=4
  label(c,['DELUGE','IGNITION','CAM CYCLE','CATCH',t('星舰回收','CATCH'),t('下放','LOWER')][i],192,138,i===2?53:60,white,'center')
  label(c,['WATER SYSTEM','LAUNCH SEQ','VIDEO ROUTE','BOOSTER',t('星舰主体','SHIP'),t('转运 / 复装','RESTACK')][i],192,190,33,color,'center')
}

export function operatorKeys() {
  const {ctx:c,tex}=surface(768,384)
  rect(c,0,0,768,384,'#10161a')
  const keys = [
    ['SYS','CTRL','GSE','VEH','CAM','TLM','PWR','ESC'],
    ['ALT','VEL','TWR','FUEL','GAS','ARM','HOLD','RST'],
    ['LNK','SEL','AUX','S1','S2','S3','RCS','ENV'],
    ['◀','▶','UP','DN','FAN','LAMP','RAD','ENT'],
  ]
  keys.forEach((row,j)=>row.forEach((k,i)=>{
    c.shadowColor='#52c4e0'
    c.shadowBlur=0
    const x=11+i*96,y=11+j*96,color=(i+j)%6===0?'#bcf1ff':'#97b9cd'
    strokeBox(c,x-3,y-3,81,79,9,'#496471',2)
    rect(c,x+7,y+6,13,3,color)
    c.shadowBlur=3
    label(c,k,x+37,y+47,27,color,'center')
  }))
  return tex
}
