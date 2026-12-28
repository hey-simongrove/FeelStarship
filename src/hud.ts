import { bindLanguage, language, phaseName, t } from './locale'
import { clockLabel, type Mission } from './flight'
export const $=<T extends HTMLElement=HTMLElement>(selector:string)=>document.querySelector<T>(selector)!
export const ui={
  mode:$('#lookMode'), lang:$('#language'),
  canvas:$<HTMLCanvasElement>('#world'), hud:$('#hud'),guide:$<HTMLDialogElement>('#guide'),
  lift:$<HTMLDialogElement>('#floors'),angles:$('#angles'),prompt:$('#prompt'),dot:$('#cross'),touch:$('#touch'),
  shipCatch:$<HTMLButtonElement>('#shipCatch'),guidance:$('#guidance'),
  start:$<HTMLButtonElement>('#start'),reset:$('#reset'),audio:$('#audio'),day:$('#day'),more:$('#more'),readout:$('#readout')
}
const paths:Record<string,string>={
  ground:'<path d="M2 19h20M3 15l5-6 4 4 3-3 6 5M14 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z"/>',
  overview:'<ellipse cx="12" cy="12" rx="10" ry="5" transform="rotate(-30 12 12)"/><circle cx="12" cy="12" r="3"/><path d="m17 3 2 2-3 1"/>',
  tower:'<path d="M4 21h16M7 21l1-16h8l1 16M7 5h10M12 2v3M8 6l8 7H8l9 7M16 6l-8 7 8 7"/>',
  bunker:'<rect x="2.5" y="4" width="19" height="13.5" rx="2"/><path d="M9 21h6m-3 0v-3.5M6 11h2l2-3 3 6 1.6-3H18"/>',
  cabin:'<path d="M9 17V9c0-3 3-7 3-7s3 4 3 7v8H9Zm0-6-4 5v4l4-3m6-6 4 5v4l-4-3m-4 3v2m2-2v2"/><circle cx="12" cy="9.5" r=".8"/>',
  more:'<rect x="2" y="6" width="13.7" height="12" rx="2"/><path d="m16 10 6-3v10l-6-3"/>',
  day:'<circle cx="12" cy="12" r="4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4.2 4.2l2 2m11.6 11.6 2 2M4.2 19.8l2-2M17.8 6.2l2-2"/>',
  moon:'<path d="M20.8 14.4A9.2 9.2 0 0 1 9.6 3.2 9.2 9.2 0 1 0 20.8 14.4Z"/>',
  audio:'<path d="M3 9h4l5-4v14l-5-4H3Zm13-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  mute:'<path d="M3 9h4l5-4v14l-5-4H3Zm13 1 5 5m0-5-5 5"/>',
  help:'<circle cx="12" cy="12" r="9.6"/><path d="M9.3 9a2.75 2.75 0 1 1 4.1 2.4c-1.1.6-1.4.9-1.4 2.4m0 3h.01"/>',
  reset:'<path d="M3.5 10a8.6 8.6 0 1 1 .8 6M3 4v6h6"/>',
  screen:'<path d="M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5"/>',
  launch:'<path d="M8.6 15.4C10.1 9 14 3 21 3c0 7-6 10.9-12.4 12.4ZM9.8 11l-2.1-.7-4.1 3.9 4.9.2m4.5-.2.7 2.1-3.9 4.1-.2-4.9M6.9 17.1 3.5 20.5"/><circle cx="16" cy="8" r="1.4"/>',
  recover:'<path d="M12 2v14m-6-6 6 6 6-6M3 16v5h18v-5"/>',
  close:'<path d="m6 6 12 12m0-12L6 18"/>',
  stop:'<rect x="5" y="5" width="14" height="14" rx="2"/>'
}
export function icon(name:string){return '<svg aria-hidden="true" viewBox="0 0 24 24">'+paths[name]+'</svg>'}
for(const el of document.querySelectorAll<HTMLElement>('nav > button,.tools button:not(#language),#reset,button.close:not(.primary)')){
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
export function markView(name:string){
  angles(false)
  for(const button of document.querySelectorAll<HTMLElement>('[data-view]')){
    const on=button.dataset.view===name
    button.classList.toggle('active',on)
    button.setAttribute('aria-pressed',String(on))
  }
  ui.more.classList.toggle('active',!!ui.angles.querySelector('.active'))
}
const phase=$('#phase'),timer=$('#timer'),status=$('.status'),alt=$('#alt'),speed=$('#vel'),power=$('#power')
let last=''
export function telemetry(m:Mission){
  const name=m.phase
  if(name+language!==last){
    last=name+language
    phase.textContent=phaseName(name)
    status.classList.toggle('live',m.active)
    ui.reset.hidden=m.mode==='idle'&&!m.manualWater||m.mode==='count'
    ui.start.hidden=!(m.mode==='idle'||m.mode==='count'||m.canCatch||m.mode==='caught')
    ui.shipCatch.hidden=!m.canShip
    ui.shipCatch.textContent=t('星舰再入 · B','Ship return · B')
    ui.start.classList.toggle('busy',m.mode==='count')
    ui.start.classList.toggle('recover',m.canCatch||m.mode==='caught')
    ui.start.innerHTML=m.canCatch?icon('recover')+t('回收助推器','Booster'):m.mode==='count'?icon('stop')+t('中止发射','Abort'):icon('launch')+t('点火发射','Launch')
    ui.readout.hidden=m.mode==='idle'||m.mode==='count'&&m.clock< -2.5
  }
  ui.start.disabled=m.mode==='caught'&&!m.canLower
  if(m.mode==='caught'){
    ui.start.textContent=m.canLower?(m.shipReturn&&!m.transfer?t('复装 · 5','Restack · 5'):t('下放 · 5','Lower · 5'))
      :t('稳定中 ','Settling ')+Math.ceil(m.settle-m.caughtTime)+' s'
  }
  timer.textContent=clockLabel(m.clock)
  if(!ui.readout.hidden){
    const ascent=m.separated&&m.mode==='flight'
    const upper=ascent||m.shipReturn
    const vehicle=upper?'S2 · ':m.separated?'B · ':''
    const force=ascent?(m.upperFuel>0?15.8:0):m.thrust
    const height=m.recovering?m.body.y:upper?m.upper.y-20:m.altitude
    alt.textContent=vehicle+(m.recovering?t('离地 ','AGL ')+height.toFixed(1):Math.round(height).toLocaleString('en-US'))+' m'
    speed.textContent=(upper?m.upperVelocity.y:m.velocity.y).toFixed(1)+' m/s'
    power.textContent=force.toFixed(1)+' MN'
    ui.guidance.hidden=!m.recovering
    if(m.recovering){
      const gap=m.mode==='return'?t('距导轨 ','To rail ')+Math.max(0,m.pinGap).toFixed(1)+' m'
        :t('净空 ','Clearance ')+Math.max(0,m.clearance).toFixed(1)+' m'
      ui.guidance.textContent=gap+'  ·  '+t('臂角 ','Arms ')+m.spread.toFixed(0)+'°  ·  '+m.engines+'/'+(m.shipReturn?6:33)
        +(m.shipReturn?'  ·  '+t('俯仰 ','Pitch ')+m.pitch.toFixed(0)+'°':'')
    }
  }
}
