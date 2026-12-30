import './orbitHud.css'
import type { Mission } from './flight'
import { language, t } from './locale'
import { events } from './orbit'
import { daylightRelease, payloadState, satelliteCount } from './payload'
import { trackAt } from './track'
import { surfaceHeight } from './surfaceHeight'
import { Vector3 } from 'three'
import { earthFrame } from './earth'
import { clockLabel } from './flight'

type Actions={
  profile:(enabled:boolean)=>void
  rate:(rate:number)=>void
  scrub:(met:number)=>void
  terminal:()=>void
  payload:()=>void
  seek:(met:number,dispenser?:boolean)=>void
}
type GetMap=()=>CanvasImageSource|undefined

// Leave a few seconds of lead-in on short burns and the landing flip.
const {orbit,entry,catch:end}=events
const epoch=Date.UTC(2026,10,13,22,47,36)
const daylight=3800,deorbit=events.deorbit-5,landing=events.landing-6
const jumps=[
  [-30,'发射前 30 秒','Terminal count'],[events.maxQ-5,'最大动压','Max Q'],
  [events.stage-5,'热分离','Hot staging'],[events.cutoff-5,'二级关机','Engine cutoff'],
  [events.insertion-5,'入轨点火','Insertion burn'],[orbit,'入轨完成','Orbit insertion complete'],
  [events.deploy-9,'部署舱开启','Payload door opens'],[2870,'轨道日出','Orbital sunrise'],
  [daylight,'飞越昼面','Daylight pass'],[daylightRelease,'卫星释放 · 昼面','Daylight deployment'],
  [events.deployed-11,'最后一颗卫星','Final satellite'],[6205,'轨道日落','Orbital sunset'],
  [32000,'飞越青藏高原','Tibetan Plateau'],[deorbit,'离轨点火','Deorbit burn'],
  [entry,'大气再入','Reentry'],[80300,'等离子体','Plasma entry'],[landing,'翻转着陆','Landing flip'],
] as const
const rates=[1,10,60,300]
const icon=(path:string)=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+path+'</svg>'
const orbitIcon=icon('<ellipse cx="12" cy="12" rx="11" ry="5" transform="rotate(-35 12 12)"/><circle cx="12" cy="12" r="2.5"/><circle cx="19" cy="5" r="1.7" fill="currentColor"/>')
const skipIcon=icon('<path d="m5 5 7 7-7 7m8-14 7 7-7 7"/>')
const downIcon=icon('<path d="m5 9 7 7 7-7"/>')
const mapIcon=icon('<circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4.3" ry="9.5"/><path d="M3 12h18"/>')
const playIcon=icon('<path fill="currentColor" d="M7 5v14l12-7Z"/>')
const pauseIcon=icon('<path stroke-width="3.5" d="M8 6v12m8-12v12"/>')

// Equirectangular surface, north up. Cache a single downsample of the Earth
// texture and a sparse set of ground positions, never a full-resolution copy.
function groundTrack(canvas:HTMLCanvasElement,getMap:GetMap){
  const base=document.createElement('canvas')
  const w=260,h=w/2
  base.width=canvas.width=2*w
  base.height=canvas.height=2*h
  const bg=base.getContext('2d')!,ctx=canvas.getContext('2d')!
  bg.scale(2,2);ctx.scale(2,2)
  let source:CanvasImageSource|undefined
  function paint(image:CanvasImageSource){
    bg.fillStyle='#0b1828'
    bg.fillRect(0,0,w,h)
    bg.globalAlpha=.78
    bg.drawImage(image,0,0,w,h)
    bg.globalAlpha=1
    bg.strokeStyle='rgba(233,249,255,.19)'
    bg.lineWidth=.55
    bg.beginPath()
    for(let x=1;x<8;x++){bg.moveTo(w*x/8,0);bg.lineTo(w*x/8,h)}
    for(let y=1;y<6;y++){bg.moveTo(0,h*y/6);bg.lineTo(w,h*y/6)}
    bg.stroke()
  }
  function project(p:{lat:number,lon:number}){
    return {x:w*(p.lon+180)/360,y:h*(90-p.lat)/180}
  }
  const samples=new Map<number,ReturnType<typeof project>>()
  const step=24
  function point(time:number){
    let p=samples.get(time)
    if(!p){
      p=project(trackAt(time))
      samples.set(time,p)
    }
    return p
  }
  function line(start:number,stop:number,now:number,origin:ReturnType<typeof project>){
    let prev=start===now?origin:point(start)
    ctx.beginPath()
    ctx.moveTo(prev.x,prev.y)
    function segment(p:typeof prev){
      // Split at ±180° so a Pacific crossing never draws across the map.
      const delta=p.x-prev.x
      if(Math.abs(delta)>w/2){
        const offset=delta>0?w:-w
        ctx.lineTo(p.x-offset,p.y)
        ctx.moveTo(prev.x+offset,prev.y)
      }
      ctx.lineTo(p.x,p.y)
      prev=p
    }
    for(let i=(Math.floor(start/step)+1)*step;i<stop;i+=step)segment(point(i))
    segment(stop===now?origin:point(stop))
    const past=stop===now
    ctx.strokeStyle=past?'#ffaf78':'#edfbff'
    ctx.lineWidth=past?1.5:1.15
    ctx.setLineDash(past?[]:[3,2.5])
    ctx.stroke()
  }
  let last=-Infinity
  return (met:number,track:Mission['track'])=>{
    const image=getMap()
    if(!image)return false
    const now=Math.max(0,Math.min(end,met))
    if(image!==source){source=image;paint(image)}
    else if(now===last)return true
    last=now
    ctx.drawImage(base,0,0,w,h)
    const span=track.period/2,here=project(track)
    ctx.shadowColor='#051420'
    ctx.shadowBlur=2
    line(Math.max(0,Math.floor((now-span)/step)*step),now,now,here)
    line(now,Math.min(end,Math.ceil((now+span)/step)*step),now,here)
    ctx.setLineDash([])
    const {x,y}=here
    for(const dx of [-w,0,w]){
      ctx.beginPath()
      ctx.arc(x+dx,y,3.4,0,2*Math.PI)
      ctx.fillStyle='#ff7b32'
      ctx.fill()
      ctx.lineWidth=1.45
      ctx.strokeStyle='white'
      ctx.stroke()
    }
    ctx.shadowBlur=0
    return true
  }
}

// One shaded strip shows intervals when the spacecraft itself is in
// Earth's shadow, which can differ from local night at the subpoint.
function lightStrip(canvas:HTMLCanvasElement){
  canvas.width=1024;canvas.height=1
  const ctx=canvas.getContext('2d')!,earth=earthFrame(),zero=new Vector3()
  for(let i=0;i<canvas.width;i++){
    const met=end*i/(canvas.width-1)
    const exposure=earth.set(trackAt(met),met,zero)
    ctx.fillStyle=exposure>.5?'#edad70':'#38628b'
    ctx.fillRect(i,0,1,1)
  }
}

export function createOrbitHud(actions:Actions,getMap:GetMap){
  const root=document.createElement('section')
  root.id='orbitHud'
  root.className='glass'
  root.hidden=true
  root.innerHTML=`
    <div class="orb-setup">
      <div class="orb-modes">
        <button data-profile="orbit">${orbitIcon}<span></span></button>
        <button data-profile="quick"><span></span></button>
      </div>
      <div class="orb-line"><span class="orb-model"></span><button class="orb-count">T−30 s</button><button class="orb-direct" data-seek="orbit"><span></span>${skipIcon}</button></div>
    </div>
    <div class="orb-live">
      <button id="orbitToggle" aria-controls="orbitMetrics">
        ${orbitIcon}<span class="orb-title"></span><span class="orb-alt"></span><strong></strong>${downIcon}
      </button>
      <div id="orbitMetrics">
        <div class="orb-values">
          <div><span></span><b></b> km</div>
          <div><span></span><b></b> km/s</div>
          <div><span></span><b></b> km/s</div>
        </div>
        <div class="orb-line orb-clearance"><span></span><b></b></div>
        <div class="orb-line"><span class="orb-lap"></span><button class="orb-map" aria-controls="orbitTrack">${mapIcon}<span></span></button></div>
        <canvas id="orbitTrack" role="img" hidden></canvas>
        <div class="orb-coordinates"></div>
        <div class="orb-time">
          <div class="orb-line"><span></span><b></b></div>
          <label><canvas aria-hidden="true"></canvas><input type="range" min="0" max="${end-1}" step="1" value="0"></label>
        </div>
      </div>
      <div class="orb-line orb-payload"><span></span><button class="orb-bay"></button><button class="orb-bus"></button></div>
      <div class="orb-rates" role="group">
        <button data-rate="0"></button>${rates.map(rate=>'<button data-rate="'+rate+'">'+rate+'×</button>').join('')}
      </div>
      <div class="orb-jumps">
        <button class="orb-skip"><span></span>${skipIcon}</button>
        <label><span></span>${downIcon}<select></select></label>
      </div>
    </div>`
  document.querySelector('#hud')!.append(root)
  const el=<T extends HTMLElement=HTMLElement>(selector:string)=>root.querySelector<T>(selector)!
  const setup=el('.orb-setup'),live=el('.orb-live'),toggle=el('#orbitToggle'),details=el('#orbitMetrics')
  const orbital=el('[data-profile=orbit]'),quick=el('[data-profile=quick]'),direct=el('.orb-direct')
  const labels=root.querySelectorAll('.orb-values span'),values=root.querySelectorAll('.orb-values b')
  const height=el('.orb-alt'),rateLabel=el('#orbitToggle strong'),title=el('.orb-title'),model=el('.orb-model')
  const clearance=el('.orb-clearance b')
  const lap=el('.orb-lap'),coordinates=el('.orb-coordinates'),map=el<HTMLCanvasElement>('#orbitTrack')
  const drawMap=groundTrack(map,getMap),mapButton=el('.orb-map')
  const strip=el('.orb-time'),utc=el('.orb-time b'),slider=el<HTMLInputElement>('.orb-time input')
  let beforeDrag:number|undefined
  lightStrip(el<HTMLCanvasElement>('.orb-time canvas'))
  slider.oninput=()=>{
    if(beforeDrag===undefined){
      beforeDrag=current.rate
      actions.rate(0)
    }
    actions.scrub(slider.valueAsNumber)
    update(current)
  }
  function resumeAfterDrag(){
    if(beforeDrag===undefined)return
    const rate=beforeDrag
    beforeDrag=undefined
    actions.rate(current.clock>=landing?Math.min(1,rate):rate)
  }
  slider.onchange=slider.onblur=slider.onpointercancel=resumeAfterDrag
  const speeds=root.querySelectorAll<HTMLButtonElement>('[data-rate]'),pause=speeds[0]
  const skip=el('.orb-skip'),skipLabel=el('.orb-skip span'),select=el<HTMLSelectElement>('.orb-jumps select')
  const roomy=matchMedia('(min-width:1000px) and (min-height:715px)')
  const compact=matchMedia('(max-width:670px), (max-height:510px)')
  let expanded:boolean|undefined,showMap:boolean|undefined
  let lastLanguage='',lastSpeed=-1,seek=daylight
  const resume={V3:1,V4:1}
  let current:Mission,walking=false
  orbital.onclick=()=>actions.profile(true)
  quick.onclick=()=>actions.profile(false)
  direct.onclick=()=>actions.seek(daylight)
  const terminal=el('.orb-count'),bay=el('.orb-bay'),bus=el<HTMLButtonElement>('.orb-bus')
  const loadout=el('.orb-payload'),deployed=el('.orb-payload span')
  terminal.onclick=actions.terminal
  bay.onclick=actions.payload
  bus.onclick=()=>{
    const next=payloadState(current.clock).next
    if(next!=null)actions.seek(next-1,true)
  }
  toggle.onclick=()=>{expanded=details.hidden;update(current)}
  mapButton.onclick=()=>{showMap=map.hidden;update(current)}
  skip.onclick=()=>actions.seek(seek)
  select.onchange=()=>{
    if(!select.value)return
    const met=Number(select.value)
    select.selectedIndex=0
    select.blur()
    actions.seek(met)
  }
  for(const button of speeds)button.onclick=()=>{
    const rate=Number(button.dataset.rate)
    actions.rate(rate===0&&current.rate===0?resume[current.vehicle.id]:rate)
  }
  function translate(){
    root.setAttribute('aria-label',t('飞行任务','Flight profile'))
    el('[data-profile=orbit] span').textContent=t('轨道飞行','Orbit')
    el('[data-profile=quick] span').textContent=t('快速回收','Quick catch')
    el('.orb-direct span').textContent=t('直达轨道','View orbit')
    el('.orb-time span').textContent=t('任务时间','Mission time')
    slider.setAttribute('aria-label',t('拖动查看任意任务时刻','Scrub mission time'))
    strip.title=t('橙色为阳照，蓝色为地影。拖动查看。','Sunlight in orange, eclipse in blue. Drag to seek.')
    terminal.title=t('从发射前 30 秒开始倒计时','Start the terminal countdown at T−30 s')
    terminal.setAttribute('aria-label',terminal.title)
    bus.textContent=t('下一颗','Next sat')
    loadout.title=t('共 26 颗，单颗释放时刻与展开过程为模拟','26 satellites. Individual release times and unfolding are modeled.')
    direct.title=t('跳至入轨后的首次昼面飞行','Skip to the first daylight pass after insertion')
    labels[0].textContent=t('WGS84 高度','WGS84 height')
    labels[0].parentElement!.title=t('星舰参考点相对 WGS84 椭球面的高度','Height of the ship reference point above the WGS84 ellipsoid')
    labels[1].textContent=t('对地速度','Earth-relative')
    labels[1].parentElement!.title=t('相对自转地球的三维速度','Speed relative to the rotating Earth')
    labels[2].textContent=t('惯性速度','Inertial speed')
    el('.orb-clearance span').textContent=t('距地表 · 估算','Est. above surface')
    el('.orb-clearance').title=t('星舰参考点至下方地面或海面的垂直距离，采用区域平均地形','Vehicle reference point above mean terrain or sea surface beneath the track')
    el('.orb-map span').textContent=t('轨迹图','Ground track')
    map.setAttribute('aria-label',t('星下点轨迹，实线表示已飞航段，虚线表示预计航段','Ground track. Solid for the past, dashed for the predicted track.'))
    el('.orb-rates').setAttribute('aria-label',t('时间倍率','Time scale'))
    const prompt=t('跳转阶段','Jump to phase')
    el('.orb-jumps label span').textContent=prompt
    select.setAttribute('aria-label',prompt)
    select.replaceChildren(new Option(prompt,''))
    select.options[0].disabled=true
    for(const [met,zh,en] of jumps)select.add(new Option(t(zh,en),String(met)))
    select.selectedIndex=0
    lastLanguage=language
    lastSpeed=-1
  }
  function update(m:Mission,onFoot=walking){
    if(walking!==onFoot)expanded=undefined
    walking=onFoot
    if(m!==current)beforeDrag=undefined
    current=m
    const idle=m.mode==='idle',count=m.mode==='count'
    root.hidden=!idle&&(!m.orbital||!count&&m.mode!=='flight')
    if(root.hidden)return
    if(lastLanguage!==language)translate()
    setup.hidden=!idle;live.hidden=idle
    const id=m.vehicle.id
    const simulation=id==='V4'?t('V4 · V3 轨迹模拟','V4 · V3 track sim'):t('V3 · 第 15 次试飞','V3 · Flight 15')
    if(idle){
      orbital.setAttribute('aria-pressed',String(m.orbital))
      quick.setAttribute('aria-pressed',String(!m.orbital))
      terminal.hidden=direct.hidden=!m.orbital
      direct.dataset.seek='orbit'
      delete skip.dataset.seek
      model.textContent=m.orbital?simulation:t('高度 1,500 米解锁回收','Recovery unlocks at 1,500 m')
      return
    }
    delete direct.dataset.seek
    const p=m.track,met=m.clock
    loadout.hidden=met<events.deploy-10||met>events.deployed+70
    if(!loadout.hidden){
      const state=payloadState(met)
      deployed.textContent=t('星链 ','Starlink ')+state.count+' / '+satelliteCount
      const inBay=document.querySelector('[data-view=payload]')?.getAttribute('aria-pressed')==='true'
      bay.textContent=inBay?t('舰外','Ship'):t('部署舱','Bay')
      bus.disabled=state.next===null
    }
    details.hidden=!(expanded??(!compact.matches&&!walking))
    toggle.setAttribute('aria-expanded',String(!details.hidden))
    toggle.title=details.hidden?t('展开遥测','Show telemetry'):t('收起遥测','Hide telemetry')
    title.textContent=details.hidden?id:simulation
    height.hidden=!details.hidden
    const km=(p.alt/1000).toFixed(p.alt<10000?3:2)
    height.textContent=km+' km'
    if(!details.hidden){
      strip.hidden=count
      if(!count){
        const timestamp=new Date(epoch+met*1000).toISOString()
        utc.textContent=timestamp.slice(5,10)+'  '+timestamp.slice(11,19)+' UTC'
        if(beforeDrag===undefined)slider.valueAsNumber=Math.floor(met)
        slider.setAttribute('aria-valuetext',clockLabel(met,false))
      }
      values[0].textContent=km
      const heightAGL=p.alt-surfaceHeight(met)
      clearance.textContent='≈ '+(heightAGL/1000).toFixed(heightAGL<10000?2:1)+' km'
      values[1].textContent=(p.speed/1000).toFixed(3)
      values[2].textContent=(p.inertial/1000).toFixed(3)
      lap.textContent=p.lap>0&&met<events.deorbit
        ?t('第 '+p.lap+' 圈','Orbit '+p.lap)+' · '+(p.period/60).toFixed(1)+' min'
        :met<orbit?t('入轨前','Pre-orbit'):t('返回段','Return')
      coordinates.textContent=Math.abs(p.lat).toFixed(2)+'° '+(p.lat<0?'S':'N')+'    '+Math.abs(p.lon).toFixed(2)+'° '+(p.lon<0?'W':'E')
      mapButton.hidden=!getMap()
      map.hidden=!(showMap??roomy.matches)||!drawMap(met,p)
      mapButton.setAttribute('aria-expanded',String(!map.hidden))
    }
    if(m.rate>0)resume[id]=m.rate
    if(m.rate!==lastSpeed){
      lastSpeed=m.rate
      rateLabel.textContent=m.rate?m.rate+'×':t('暂停','Paused')
      pause.innerHTML=m.rate?pauseIcon:playIcon
      pause.title=m.rate?t('暂停','Pause'):t('继续','Resume')
      pause.setAttribute('aria-label',pause.title)
      for(const b of speeds)b.setAttribute('aria-pressed',String(Number(b.dataset.rate)===m.rate))
    }
    for(const b of speeds)b.disabled=count||met>=landing&&Number(b.dataset.rate)>1
    const next=met+p.period
    if(met<orbit||met>=landing){
      seek=daylight;skip.dataset.seek='orbit';skipLabel.textContent=t('直达轨道','View orbit')
    }else if(met<deorbit&&p.period>0&&next<deorbit){
      seek=next;skip.dataset.seek='next';skipLabel.textContent=t('下一圈','Next orbit')
    }else if(met<deorbit){
      seek=deorbit;skip.dataset.seek='deorbit';skipLabel.textContent=t('离轨点火','Deorbit burn')
    }else if(met<entry){
      seek=entry;skip.dataset.seek='entry';skipLabel.textContent=t('大气再入','Reentry')
    }else{
      seek=landing;skip.dataset.seek='landing';skipLabel.textContent=t('翻转着陆','Landing flip')
    }
  }
  return update
}
