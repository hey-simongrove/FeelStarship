import { strict as assert } from 'node:assert'
import test from 'node:test'
import { MouseLook } from '../src/mouseLook'

const pointer=(x:number,y:number)=>({pointerId:1,clientX:x,clientY:y} as PointerEvent)
function setup(){
  const doc=Object.assign(new EventTarget(),{
    pointerLockElement:null as HTMLCanvasElement|null,
    exitPointerLock:()=>lock(false)
  })
  const canvas={ownerDocument:doc,requestPointerLock(){},setPointerCapture(){}} as unknown as HTMLCanvasElement
  const send=(type:string,values={})=>doc.dispatchEvent(Object.assign(new Event(type),values))
  function lock(on=true){
    doc.pointerLockElement=on?canvas:null
    send('pointerlockchange')
  }
  const turns:number[][]=[],clicks:number[][]=[]
  const mouse=new MouseLook(canvas,(x,y)=>turns.push([x,y]),()=>{},()=>{},(x,y)=>clicks.push([x,y]))
  return {mouse,canvas,lock,send,turns,clicks}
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

test('drag releases on mouseup, and returning to the origin does not count as a click',()=>{
  const {mouse,lock,send,turns,clicks}=setup()
  mouse.startDrag(pointer(100,220))
  lock()
  for(const dy of [900,-900])send('mousemove',{movementX:0,movementY:dy})
  send('mouseup')
  assert.equal(mouse.locked,false)
  assert.equal(turns.length,2)
  assert.deepEqual(clicks,[])
  mouse.startDrag(pointer(100,220))
  send('mouseup')
  lock() // A delayed grant after a quick click must not trap the cursor.
  assert.equal(mouse.locked,false)
  assert.deepEqual(clicks,[[100,220]])
})

test('denied lock allows a short held drag, stops on release and can be retried',async()=>{
  const {mouse,canvas,lock,send,turns}=setup()
  canvas.requestPointerLock=()=>Promise.reject(new Error('denied'))
  mouse.enter()
  await Promise.resolve()
  assert.equal(mouse.requested,false)
  canvas.requestPointerLock=()=>Promise.resolve()
  mouse.startDrag(pointer(100,220))
  send('pointerlockerror')
  mouse.dragTo(pointer(100,260))
  mouse.update(.1)
  assert.ok(turns.length===2&&turns[1][1]>0)
  send('mouseup')
  mouse.update(.1)
  assert.equal(turns.length,2)
  mouse.enter()
  lock()
  assert.equal(mouse.active,true)
})
