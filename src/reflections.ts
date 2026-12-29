import { Color, Group, HalfFloatType, LinearMipmapLinearFilter, OrthographicCamera, Scene, UnsignedByteType, WebGLRenderer, WebGLRenderTarget } from 'three'

// Two orthogonal projections share the main scene's lighting. The elevation
// follows the carriage, while the plan tracks the pad and its contact shadows.
export function towerReflection(renderer:WebGLRenderer,scene:Scene,root?:Group) {
  const format={
    type:renderer.extensions.has('EXT_color_buffer_float') ? HalfFloatType : UnsignedByteType,
    generateMipmaps:true,minFilter:LinearMipmapLinearFilter,
  }
  const elevation=new WebGLRenderTarget(384,2048,format)
  const ground=new WebGLRenderTarget(768,768,format)
  const front=new OrthographicCamera(-14,14,75,-75,.05,38)
  front.position.set(0,75,-4.81)
  front.layers.set(3)
  // Clip the upper tower above the tank farm to avoid projecting its roof
  // straight onto the concrete. UV increases towards +X and -Z.
  const down=new OrthographicCamera(-192,192,192,-192,.1,58)
  down.position.set(0,38,0)
  down.rotation.x=-Math.PI/2
  down.layers.set(4)
  root?.traverse(obj=>obj.layers.enable(3))
  // Called after the site is built and before adding the vehicle. Keeping
  // the ship off both layers also prevents a render-target feedback loop.
  scene.traverse(obj=>{
    obj.layers.enable(4)
    if('isLight' in obj)obj.layers.enable(3)
  })
  root?.traverse(obj=>obj.layers.enable(4))
  const old=new Color()
  let state=-1,refresh=0,wasMoving=false,first=true,groundDirty=true
  function invalidate(){
    state=-1
    first=true
  }
  function setHeight(height:number){
    front.position.y=front.top=height/2
    front.bottom=-height/2
    front.updateProjectionMatrix()
    invalidate()
  }
  function update(night:number,time:number,moved:boolean,padChanged:boolean){
    const active=moved||padChanged
    groundDirty ||= padChanged||state!==night||wasMoving!==active
    if(state===night&&wasMoving===active&&(!active||time<refresh))return
    const alpha=renderer.getClearAlpha(),target=renderer.getRenderTarget()
    const shadow=renderer.shadowMap.needsUpdate
    renderer.getClearColor(old)
    renderer.setClearColor(0,0)
    renderer.shadowMap.needsUpdate=false
    try{
      renderer.setRenderTarget(elevation)
      renderer.render(scene,front)
      if(groundDirty){
        renderer.setRenderTarget(ground)
        renderer.render(scene,down)
        groundDirty=false
      }
    }finally{
      renderer.shadowMap.needsUpdate=shadow
      renderer.setRenderTarget(target)
      renderer.setClearColor(old,alpha)
    }
    // The first main render populates the shadow atlas. Capture it once
    // more on the next frame, without a separate shadow pass for the probes.
    if(!first)state=night
    first=false
    wasMoving=active
    refresh=time+.24
  }
  return {texture:elevation.texture,apron:ground.texture,update,invalidate,setHeight}
}
