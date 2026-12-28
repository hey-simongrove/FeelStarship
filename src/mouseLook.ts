// Pointer capture routes events but cannot keep the OS cursor inside the window.
// Only a confirmed pointer lock supports unlimited relative movement.
export class MouseLook {
  private continuous=false
  private drag?:{id:number,x:number,y:number,dx:number,dy:number,moved:boolean}
  private pending=false
  private warned=false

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
        if(!this.continuous&&!this.drag){document.exitPointerLock();return}
        this.pending=this.warned=false
        if(this.continuous)this.changed()
      }else if(!this.pending){
        // Esc may be consumed by the browser without dispatching keydown.
        this.release()
      }
    })
    document.addEventListener('pointerlockerror',()=>this.failed())
    document.addEventListener('mousemove',e=>{
      if(!this.locked)return
      if(this.continuous)this.turn(e.movementX,e.movementY)
      else if(this.drag)this.move(this.drag.dx+e.movementX,this.drag.dy+e.movementY)
    })
    document.addEventListener('mouseup',e=>{
      if(!this.drag||e.buttons)return
      const {x,y,moved}=this.drag
      this.release()
      if(!moved)this.click(x,y)
    })
    document.addEventListener('pointercancel',e=>{
      if(e.pointerId===this.drag?.id)this.release()
    })
  }

  get locked(){return this.canvas.ownerDocument.pointerLockElement===this.canvas}
  get active(){return this.continuous&&this.locked}
  get requested(){return this.continuous}

  enter(){
    this.drag=undefined
    this.continuous=true
    this.request()
  }
  startDrag(e:PointerEvent){
    if(this.continuous||this.locked)return
    this.drag={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,dy:0,moved:false}
    this.canvas.setPointerCapture(e.pointerId)
    this.request()
  }
  private request(){
    if(this.locked){this.changed();return}
    if(this.pending)return
    this.pending=true
    try{
      // Older browsers signal the result only through pointerlockchange/error.
      this.canvas.requestPointerLock()?.catch(()=>this.failed())
    }catch{this.failed()}
  }
  private failed(){
    if(!this.pending||this.locked)return
    this.pending=false
    if(this.continuous){
      this.continuous=false
      this.changed()
      this.warned=false
    }
    if(!this.warned)this.unavailable()
    this.warned=true
  }
  release(){
    const wasContinuous=this.continuous
    this.continuous=this.pending=false
    this.drag=undefined
    if(this.locked)this.canvas.ownerDocument.exitPointerLock()
    if(wasContinuous)this.changed()
  }

  dragTo(e:PointerEvent){
    if(!this.drag||e.pointerId!==this.drag.id)return false
    this.move(e.clientX-this.drag.x,e.clientY-this.drag.y)
    return true
  }
  private move(dx:number,dy:number){
    const drag=this.drag!
    if(Math.hypot(dx,dy)>5)drag.moved=true
    this.turn((dx-drag.dx)*1.15,(dy-drag.dy)*1.15)
    drag.dx=dx;drag.dy=dy
  }
  update(dt:number){
    // In restricted embeds a short held drag keeps turning without further travel.
    if(!this.drag||this.pending||this.locked)return
    const {dx,dy}=this.drag
    const length=Math.hypot(dx,dy)
    if(length<=24)return
    const scale=Math.min(1,(length-24)/64)*950*dt/length
    this.turn(dx*scale,dy*scale)
  }
}
