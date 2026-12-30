type PendingLock={manual:boolean,eventOnly:boolean,elapsed:number}

export class MouseLook {
  private continuous=false
  private tried=false
  private pending?:PendingLock
  private drag?:{id:number,x:number,y:number,dx:number,dy:number,moved:boolean,held:number}

  constructor(
    private canvas:HTMLCanvasElement,
    private turn:(dx:number,dy:number)=>void,
    private changed:()=>void,
    private unavailable:()=>void,
    private click:(x:number,y:number)=>void
  ){
    const document=canvas.ownerDocument
    document.addEventListener('pointerlockchange',()=>{
      if(this.locked){
        // The grant can arrive after Esc, a camera change or the start of a drag.
        if(!this.requested){document.exitPointerLock();return}
        if(this.continuous)return
        this.pending=undefined
        this.continuous=true
        this.changed()
      }else if(this.continuous){
        // Esc may be consumed by the browser without dispatching keydown.
        this.release()
      }
    })
    document.addEventListener('pointerlockerror',()=>{
      // Promise-based browsers also emit this event, sometimes after a retry.
      if(this.pending?.eventOnly)this.failed(this.pending)
    })
    document.addEventListener('mousemove',e=>{
      if(this.active)this.turn(e.movementX,e.movementY)
    })
    document.addEventListener('pointerup',e=>{
      const drag=this.drag
      if(!drag||e.pointerId!==drag.id)return
      this.drag=undefined
      if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<=5)this.click(drag.x,drag.y)
    })
    const cancel=(e:PointerEvent)=>{
      if(e.pointerId===this.drag?.id)this.drag=undefined
    }
    document.addEventListener('pointercancel',cancel)
    document.addEventListener('lostpointercapture',cancel)
  }

  get supported(){return typeof this.canvas.requestPointerLock==='function'&&typeof this.canvas.ownerDocument.exitPointerLock==='function'}
  get locked(){return this.canvas.ownerDocument.pointerLockElement===this.canvas}
  get active(){return this.continuous&&this.locked}
  get requested(){return this.continuous||!!this.pending}

  enter(source:'walk'|'manual'='manual'){
    // Try once on entry. Respect Esc and denied requests across camera changes.
    if(this.requested||this.locked||source==='walk'&&this.tried)return
    this.tried=true
    const document=this.canvas.ownerDocument
    const manual=source==='manual'
    if(!this.supported||!document.hasFocus()||document.defaultView?.navigator.userActivation?.isActive===false){
      if(manual)this.unavailable()
      return
    }
    this.cancelDrag()
    const pending:PendingLock={manual,eventOnly:true,elapsed:0}
    this.pending=pending
    try{
      const result=this.canvas.requestPointerLock()
      if(result){
        pending.eventOnly=false
        result.catch(()=>this.failed(pending))
      }
    }catch{this.failed(pending)}
  }
  private failed(pending:PendingLock){
    if(this.pending!==pending||this.locked)return
    this.pending=undefined
    if(pending.manual)this.unavailable()
  }
  release(){
    const wasContinuous=this.continuous
    this.continuous=false
    this.pending=undefined
    this.cancelDrag()
    if(this.locked)this.canvas.ownerDocument.exitPointerLock()
    if(wasContinuous)this.changed()
  }

  private cancelDrag(){
    const drag=this.drag
    this.drag=undefined
    if(drag&&this.canvas.hasPointerCapture(drag.id))this.canvas.releasePointerCapture(drag.id)
  }
  startDrag(e:PointerEvent){
    // A normal click or drag must never consume a browser pointer-lock request.
    if(this.locked||this.drag)return
    this.pending=undefined
    this.canvas.setPointerCapture(e.pointerId)
    this.drag={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,dy:0,moved:false,held:0}
  }
  dragTo(e:PointerEvent){
    const drag=this.drag
    if(!drag||e.pointerId!==drag.id)return false
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y
    if(!drag.moved&&Math.hypot(dx,dy)<=5)return true
    if(dx===drag.dx&&dy===drag.dy)return true
    drag.moved=true
    drag.held=0
    this.turn((dx-drag.dx)*1.15,(dy-drag.dy)*1.15)
    drag.dx=dx;drag.dy=dy
    return true
  }
  update(dt:number){
    // Some embedded browsers never report a result. Keep the next V press usable.
    if(this.pending&&(this.pending.elapsed+=dt)>=4)this.failed(this.pending)
    // Wait until the cursor stops so a normal drag never gets extra rotation.
    if(!this.drag||(this.drag.held+=dt)<=.15)return
    const {dx,dy}=this.drag
    const length=Math.hypot(dx,dy)
    if(length<=24)return
    const heldTime=Math.min(dt,this.drag.held-.15)
    const scale=Math.min(1,(length-24)/64)*950*heldTime/length
    this.turn(dx*scale,dy*scale)
  }
}
