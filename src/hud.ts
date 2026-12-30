import { bindLanguage, language, phaseName, t } from './locale'
import { events } from './orbit'
import { clockLabel, type Mission } from './flight'
export const $=<T extends HTMLElement=HTMLElement>(selector:string)=>document.querySelector<T>(selector)!
export const ui={
  mode:$('#lookMode'), lang:$('#language'),
  welcome:$<HTMLDialogElement>('#welcome'),setup:$<HTMLFormElement>('#setup'),
  solo:$('#soloReturn'),restart:$('#restart'),
  canvas:$<HTMLCanvasElement>('#world'), hud:$('#hud'),guide:$<HTMLDialogElement>('#guide'),
  lift:$<HTMLDialogElement>('#floors'),angles:$('#angles'),prompt:$('#prompt'),dot:$('#cross'),touch:$('#touch'),
  guidance:$('#guidance'),start:$<HTMLButtonElement>('#start'),audio:$('#audio'),day:$('#day'),more:$('#more'),readout:$('#readout')
}
const paths:Record<string,string>={
  ground:'<path d="M2 19h20M3 15l5-6 4 4 3-3 6 5M14 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z"/>',
  overview:'<ellipse cx="12" cy="12" rx="10" ry="5" transform="rotate(-30 12 12)"/><circle cx="12" cy="12" r="3"/><path d="m17 3 2 2-3 1"/>',
  tower:'<path d="M4 21h16M7 21l1-16h8l1 16M7 5h10M12 2v3M8 6l8 7H8l9 7M16 6l-8 7 8 7"/>',
  bunker:'<rect x="2.5" y="4" width="19" height="13.5" rx="2"/><path d="M9 21h6m-3 0v-3.5M6 11h2l2-3 3 6 1.6-3H18"/>',
  cabin:'<path d="M9 17V9c0-3 3-7 3-7s3 4 3 7v8H9Zm0-6-4 5v4l4-3m6-6 4 5v4l-4-3m-4 3v2m2-2v2"/><circle cx="12" cy="9.5" r=".8"/>',
  more:'<rect x="2" y="6" width="13.7" height="12" rx="2"/><path d="m16 10 6-3v10l-6-3"/>',
  solar:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2M4 3l-2 2M20 3l2 2"/>',
  day:'<circle cx="12" cy="12" r="4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4.2 4.2l2 2m11.6 11.6 2 2M4.2 19.8l2-2M17.8 6.2l2-2"/>',
  moon:'<path d="M20.8 14.4A9.2 9.2 0 0 1 9.6 3.2 9.2 9.2 0 1 0 20.8 14.4Z"/>',
  audio:'<path d="M3 9h4l5-4v14l-5-4H3Zm13-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  mute:'<path d="M3 9h4l5-4v14l-5-4H3Zm13 1 5 5m0-5-5 5"/>',
  help:'<circle cx="12" cy="12" r="9.6"/><path d="M9.3 9a2.75 2.75 0 1 1 4.1 2.4c-1.1.6-1.4.9-1.4 2.4m0 3h.01"/>',
  reset:'<path d="M3.5 10a8.6 8.6 0 1 1 .8 6M3 4v6h6"/>',
  lookMode:'<circle cx="12" cy="12" r="7"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/>',
  screen:'<path d="M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5"/>',
  launch:'<path d="M8.6 15.4C10.1 9 14 3 21 3c0 7-6 10.9-12.4 12.4ZM9.8 11l-2.1-.7-4.1 3.9 4.9.2m4.5-.2.7 2.1-3.9 4.1-.2-4.9M6.9 17.1 3.5 20.5"/><circle cx="16" cy="8" r="1.4"/>',
  recover:'<path d="M12 2v14m-6-6 6 6 6-6M3 16v5h18v-5"/>',
  close:'<path d="m6 6 12 12m0-12L6 18"/>',
  stop:'<rect x="5" y="5" width="14" height="14" rx="2"/>'
}
export function icon(name:string){return '<svg aria-hidden="true" viewBox="0 0 24 24">'+paths[name]+'</svg>'}
for(const button of document.querySelectorAll<HTMLButtonElement>('nav > [data-view]')){
  const choice=document.createElement('label')
  const input=document.createElement('input')
  input.type='radio'
  input.name='view'
  input.value=button.dataset.view!
  input.defaultChecked=input.value==='overview'
  choice.dataset.en=button.dataset.en!
  choice.append(input,button.textContent!)
  choice.insertAdjacentHTML('afterbegin',icon(input.value))
  $('#views').append(choice)
}
for(const input of document.querySelectorAll<HTMLInputElement>('#lighting input')){
  input.insertAdjacentHTML('afterend',icon(input.value==='night'?'moon':input.value))
}
for(const el of document.querySelectorAll<HTMLElement>('nav > button,.tools button:not(#language),button.close:not(.primary)')){
  el.insertAdjacentHTML('afterbegin',icon(el.dataset.view||(el.id||'close')))
}
ui.more.insertAdjacentHTML('beforeend','<svg aria-hidden="true" class="chevron" viewBox="0 0 14 14"><path d="m3 9 4-4 4 4"/></svg>')
export const toggleLanguage=bindLanguage()
let toastTimer=0
export function notify(message:string){
  const el=$('#toast')
  el.textContent=message;el.classList.add('on')
  clearTimeout(toastTimer)
  toastTimer=window.setTimeout(()=>el.classList.remove('on'),2450)
}
export function angles(open:boolean){
  ui.angles.hidden=!open
  ui.more.setAttribute('aria-expanded',String(open))
}
export function markPad(id:Mission['vehicle']['id']){
  const tower=id==='V3'?'OLIT-03':'OLIT-04'
  $('#active-vehicle').textContent=id
  $('#active-tower').textContent=tower
  $('#lift-id').textContent=tower+'  /  LIFT'
  for(const button of document.querySelectorAll<HTMLButtonElement>('[data-pad]')){
    button.setAttribute('aria-pressed',String(button.dataset.pad===id))
  }
}
let currentView=''
export function markView(name:string){
  currentView=name
  angles(false)
  for(const button of document.querySelectorAll<HTMLElement>('[data-view]')){
    const on=button.dataset.view===name
    button.classList.toggle('active',on)
    button.setAttribute('aria-pressed',String(on))
  }
  ui.more.classList.toggle('active',!!ui.angles.querySelector('.active'))
}
const phase=$('#phase'),timer=$('#timer'),status=$('.status'),alt=$('#alt'),speed=$('#vel'),power=$('#power')
const commands:Record<NonNullable<Mission['primaryAction']>,[string,string,string]>={
  launch:['launch','点火发射','Launch'],abort:['stop','终止发射','Abort launch'],
  booster:['recover','回收推进器','Recover booster'],ship:['recover','回收星舰','Recover ship'],
  lower:['recover','下放','Lower'],restack:['recover','复装星舰','Restack ship'],reset:['reset','归位','Reset']
}
let last='',lastAction=''
function primaryButton(m:Mission){
  const action=m.primaryAction
  const seconds=m.mode==='caught'&&!action?Math.ceil(m.settle-m.caughtTime):0
  const globe=m.track.alt>25000
  const key=(action??m.phase)+seconds+language+m.orbital+(m.orbitalFlight?currentView+globe:'')
  if(key===lastAction)return
  lastAction=key
  ui.start.disabled=!action&&!m.orbitalFlight
  ui.start.dataset.action=action??(m.orbitalFlight?'camera':'waiting')
  if(m.orbitalFlight){
    ui.start.innerHTML=currentView!=='overview'?icon('overview')+t('跟随星舰','Track ship')
      :globe?icon('overview')+t('地球全景','Earth view'):icon('more')+t('箭载视角','Onboard')
  }else if(action){
    const [symbol,zh,en]=commands[action]
    ui.start.innerHTML=icon(symbol)+t(zh,en)
  }else{
    ui.start.textContent=seconds?t('稳定中 ','Settling ')+seconds+' s'
      :m.mode==='flight'?t('爬升中','Ascending'):m.mode==='return'?t('回收中','Recovering'):phaseName(m.phase)
  }
}
export function telemetry(m:Mission){
  const name=m.phase
  primaryButton(m)
  const payload=m.orbitalFlight&&m.separated&&m.clock<=events.deployed+70
  const key=m.vehicle.id+name+language+m.orbital+payload
  if(key!==last){
    last=key
    $('[data-view=globe]').hidden=!m.orbitalFlight
    $('[data-view=payload]').hidden=!payload
    phase.textContent=phaseName(name)
    status.classList.toggle('live',m.active)
    ui.solo.hidden=!m.canShip||m.boosterParked
    ui.restart.hidden=m.mode==='idle'&&!m.manualWater
    ui.readout.hidden=m.orbitalFlight||m.mode==='idle'||m.mode==='count'&&m.clock< -2.5
  }
  timer.textContent=clockLabel(m.clock)
  if(!ui.readout.hidden){
    const ascent=m.upperAscent
    const upper=ascent||m.shipReturn
    const vehicle=upper?'S2 · ':m.separated?'B · ':''
    const force=ascent?m.upperThrust:m.thrust
    const height=m.recovering?m.body.y:upper?m.upper.y-20:m.altitude
    alt.textContent=vehicle+(m.recovering?t('离地 ','AGL ')+height.toFixed(1):Math.round(height).toLocaleString('en-US'))+' m'
    speed.textContent=(upper?m.upperVelocity.y:m.velocity.y).toFixed(1)+' m/s'
    power.textContent=force.toFixed(1)+' MN'
    ui.guidance.hidden=!m.recovering
    if(name==='DEORBIT'||name==='PLASMA ENTRY'){
      ui.guidance.textContent=t('空速 ','Airspeed ')+(m.motion.length()/1000).toFixed(2)+' km/s  ·  '
        +t('俯仰 ','Pitch ')+m.pitch.toFixed(0)+'°  ·  '+m.engines+'/'+m.vehicle.upperEngines
    }else if(m.recovering){
      const gap=m.mode==='return'?(m.shipReturn?t('前翼距导轨 ','Flap to rail '):t('距导轨 ','To rail '))+Math.max(0,m.pinGap).toFixed(1)+' m'
        :t('净空 ','Clearance ')+Math.max(0,m.clearance).toFixed(1)+' m'
      ui.guidance.textContent=gap+'  ·  '+t('臂角 ','Arms ')+m.spread.toFixed(0)+'°  ·  '+m.engines+'/'+(m.shipReturn?m.vehicle.upperEngines:33)
        +(m.shipReturn?'  ·  '+t('俯仰 ','Pitch ')+m.pitch.toFixed(0)+'°':'')
    }
  }
}
