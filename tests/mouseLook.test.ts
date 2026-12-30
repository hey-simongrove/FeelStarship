import { strict as assert } from 'node:assert'
import test from 'node:test'
import { MouseLook } from '../src/mouseLook'

const pointer=(x:number,y:number)=>({pointerId:1,clientX:x,clientY:y} as PointerEvent)
function setup(){
  const stats={requests:0,unavailable:0,changes:0}
  const capture=new Set<number>()
  const doc=Object.assign(new EventTarget(),{
    hasFocus:()=>true,
    defaultView:{navigator:{userActivation:{isActive:true}}},
    pointerLockElement:null as HTMLCanvasElement|null,
    exitPointerLock:()=>lock(false)
  })
  const canvas={
    ownerDocument:doc,
    requestPointerLock(){stats.requests++},
    setPointerCapture:(id:number)=>capture.add(id),
    hasPointerCapture:(id:number)=>capture.has(id),
    releasePointerCapture:(id:number)=>capture.delete(id)
  } as unknown as HTMLCanvasElement
  const send=(type:string,values={})=>doc.dispatchEvent(Object.assign(new Event(type),values))
  function lock(on=true){
    doc.pointerLockElement=on?canvas:null
    send('pointerlockchange')
  }
  const turns:number[][]=[],clicks:number[][]=[]
  const mouse=new MouseLook(canvas,(x,y)=>turns.push([x,y]),()=>stats.changes++,()=>stats.unavailable++,(x,y)=>clicks.push([x,y]))
  return {mouse,canvas,doc,lock,send,turns,clicks,stats}
}

test('free look only follows relative motion under a confirmed lock',()=>{
  const {mouse,lock,send,turns}=setup()
  mouse.enter()
  assert.equal(mouse.active,false)
  const move=()=>send('mousemove',{movementX:12,movementY:1600})
  move()
  lock()
  assert.equal(mouse.active,true)
  move()
  lock(false)
  move()
  assert.equal(mouse.requested,false)
  assert.deepEqual(turns,[[12,1600]])
})

test('Esc followed by drags, clicks and view changes leaves the next lock for V',()=>{
  const {mouse,lock,send,clicks,stats}=setup()
  mouse.enter('walk')
  lock()
  lock(false) // browser consumes Esc
  for(let i=0;i<20;i++){
    mouse.enter('walk')
    mouse.startDrag(pointer(100,220))
    if(i%2)mouse.dragTo(pointer(100,260))
    send('pointerup',pointer(100,220))
  }
  assert.equal(clicks.length,10)
  assert.deepEqual(stats,{requests:1,unavailable:0,changes:2})
  mouse.enter()
  lock()
  assert.equal(stats.requests,2)
  assert.equal(mouse.active,true)
})

test('dragging back to the origin is not a click and small click jitter does not turn',()=>{
  const {mouse,send,turns,clicks,stats}=setup()
  mouse.startDrag(pointer(100,220))
  for(const y of [420,220])mouse.dragTo(pointer(100,y))
  send('pointerup',pointer(100,220))
  assert.equal(turns.length,2)
  assert.deepEqual(clicks,[])
  mouse.startDrag(pointer(100,220))
  mouse.dragTo(pointer(101,222))
  send('pointerup',pointer(101,222))
  assert.deepEqual(clicks,[[100,220]])
  assert.equal(turns.length,2)
  assert.equal(stats.requests,0)
})

test('denied auto lock falls back to held drag and only retries on explicit input',async()=>{
  const {mouse,canvas,lock,send,turns,stats}=setup()
  canvas.requestPointerLock=()=>{stats.requests++;return Promise.reject(new Error('denied'))}
  mouse.enter('walk')
  await Promise.resolve()
  send('pointerlockerror')
  assert.equal(mouse.requested,false)
  mouse.enter('walk')
  mouse.startDrag(pointer(100,220))
  mouse.dragTo(pointer(100,260))
  mouse.update(.1)
  assert.equal(turns.length,1)
  mouse.update(.1)
  assert.ok(turns.length===2&&turns[1][1]>0)
  send('pointerup',pointer(100,260))
  mouse.update(.1)
  assert.equal(turns.length,2)
  assert.deepEqual(stats,{requests:1,unavailable:0,changes:0})
  canvas.requestPointerLock=()=>Promise.resolve()
  mouse.enter()
  lock()
  assert.equal(mouse.active,true)
})

test('a delayed grant after cancellation cannot capture the cursor or interrupt a drag',()=>{
  const {mouse,canvas,lock,turns,clicks}=setup()
  mouse.enter('walk')
  mouse.startDrag(pointer(100,220))
  lock()
  assert.equal(mouse.locked,false)
  mouse.dragTo(pointer(140,220))
  mouse.release()
  assert.equal(canvas.hasPointerCapture(1),false)
  mouse.update(.25)
  assert.equal(turns.length,1)
  assert.deepEqual(clicks,[])
})

test('V during a drag switches to relative movement without a click or continued turning',()=>{
  const {mouse,canvas,lock,send,turns,clicks}=setup()
  mouse.startDrag(pointer(100,220))
  mouse.dragTo(pointer(140,220))
  mouse.enter()
  assert.equal(canvas.hasPointerCapture(1),false)
  lock()
  send('pointerup',pointer(100,220))
  mouse.update(.3)
  send('mousemove',{movementX:6,movementY:15})
  assert.equal(mouse.active,true)
  assert.equal(turns.length,2)
  assert.deepEqual(turns[1],[6,15])
  assert.deepEqual(clicks,[])
})

test('a cancelled pointer or lost capture stops turning without clicking',()=>{
  for(const event of ['pointercancel','lostpointercapture']){
    const {mouse,send,turns,clicks}=setup()
    mouse.startDrag(pointer(100,220))
    mouse.dragTo(pointer(140,220))
    send(event,{pointerId:2})
    mouse.update(.2)
    send(event,{pointerId:1})
    mouse.update(.2)
    send('pointerup',pointer(100,220))
    assert.equal(turns.length,2)
    assert.deepEqual(clicks,[])
  }
})

test('a stale rejection and its error event cannot cancel a newer lock request',async()=>{
  const {mouse,canvas,send,lock,stats}=setup()
  canvas.requestPointerLock=()=>Promise.reject(new Error('cancelled'))
  mouse.enter('walk')
  mouse.release()
  canvas.requestPointerLock=()=>Promise.resolve()
  mouse.enter()
  await Promise.resolve()
  send('pointerlockerror')
  assert.equal(mouse.requested,true)
  lock()
  assert.equal(mouse.active,true)
  assert.equal(stats.unavailable,0)
})

test('legacy errors, silent requests and synchronous denials all allow recovery',()=>{
  const {mouse,canvas,send,lock,stats}=setup()
  mouse.enter()
  send('pointerlockerror')
  assert.equal(mouse.requested,false)
  mouse.enter()
  mouse.update(5)
  lock()
  assert.equal(mouse.locked,false)
  canvas.requestPointerLock=()=>{throw new Error('denied')}
  mouse.enter()
  assert.equal(mouse.requested,false)
  assert.equal(stats.unavailable,3)
})

test('no request without focus, user activation or API support',()=>{
  const {mouse,canvas,doc,stats,turns}=setup()
  doc.hasFocus=()=>false
  mouse.enter('walk')
  doc.hasFocus=()=>true
  doc.defaultView.navigator.userActivation.isActive=false
  mouse.enter()
  doc.defaultView.navigator.userActivation.isActive=true
  Reflect.deleteProperty(canvas,'requestPointerLock')
  mouse.enter()
  assert.equal(mouse.supported,false)
  assert.equal(mouse.requested,false)
  assert.deepEqual(stats,{requests:0,unavailable:2,changes:0})
  mouse.startDrag(pointer(100,220))
  mouse.dragTo(pointer(140,220))
  assert.equal(turns.length,1)
})
