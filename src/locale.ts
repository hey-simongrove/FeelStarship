export function preferredLanguage(languages:readonly string[], fallback:string) {
  return /^zh(?:-|_|$)/i.test(languages[0] || fallback) ? 'zh' : 'en'
}
export let language: 'zh'|'en'=typeof navigator==='undefined'?'en':preferredLanguage(navigator.languages ?? [],navigator.language)
export const t=(zh:string,en:string)=>language==='zh'?zh:en

// Keep the original text nodes so switching languages preserves icons, keycaps,
// floor elevations and event listeners on the surrounding elements.
export function bindLanguage() {
  const bindings:Array<()=>void>=[]
  for(const el of document.querySelectorAll<HTMLElement>('[data-en]')){
    const text=[...el.childNodes].find(n=>n.nodeType===Node.TEXT_NODE&&n.textContent?.trim())
    if(!text)continue
    const original=text.textContent!
    bindings.push(()=>{text.textContent=t(original,el.dataset.en!)})
  }
  for(const el of document.querySelectorAll<HTMLElement>('[data-label]')){
    const zh=el.getAttribute('aria-label')!
    const suffix=el.dataset.tip?.match(/ · .+$/)?.[0]??''
    bindings.push(()=>{
      const label=t(zh,el.dataset.label!)
      el.setAttribute('aria-label',label)
      if(el.dataset.tip!==undefined)el.dataset.tip=label+suffix
    })
  }
  const toggle=document.querySelector<HTMLButtonElement>('#language')!
  function apply(){
    document.documentElement.lang=t('zh-CN','en')
    for(const update of bindings)update()
    toggle.textContent=t('EN','中')
    toggle.setAttribute('aria-label',t('Switch to English','切换到中文'))
    toggle.dataset.tip=t('English','中文')
  }
  apply()
  return ()=>{
    language=language==='zh'?'en':'zh'
    apply()
    for(const refresh of redraw)refresh()
  }
}

const redraw=new Set<()=>void>()
export function onLanguageChange(refresh:()=>void){
  redraw.add(refresh)
  return ()=>redraw.delete(refresh)
}

const phaseNames:Record<string,string>={
  'MAX Q':'最大动压','HOT STAGING':'热分离','SHIP ASCENT':'星舰爬升','COAST':'惯性滑行',
  'INSERTION':'入轨点火','IN ORBIT':'在轨飞行','PAYLOAD DEPLOY':'部署卫星','DESCENT':'离轨滑行','ATMOSPHERIC ENTRY':'大气再入',
  'STANDBY':'待发射','DELUGE ACTIVE':'水冷已启动','COUNTDOWN':'发射倒计时','DELUGE':'水冷导流','IGNITION':'发动机点火',
  'LIFTOFF':'离架升空','ASCENT':'加速爬升','CATCH READY':'回收就绪','REENTRY':'助推器返航','LANDING BURN':'着陆点火',
  'FINAL APPROACH':'机械臂对准','BOOSTER CAUGHT':'助推器已捕获','BOOSTER SECURED':'助推器已就位',
  DEORBIT:'星舰离轨点火','PLASMA ENTRY':'等离子体再入','BELLY FLOP':'腹部平坠',FLIP:'点火翻转',
  'SHIP BRAKING':'星舰垂直制动','SHIP ALIGN':'星舰对中','SINGLE ENGINE':'单机减推','SHIP CAUGHT':'星舰已捕获',
  LOWERING:'下放中',RESTACKING:'星舰复装中','SHIP SECURED':'星舰已转运','RESTACK COMPLETE':'两级复装完成'
}
export const phaseName=(name:string)=>t(phaseNames[name]??name,name)
