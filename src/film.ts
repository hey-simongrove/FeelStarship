import {
  DepthTexture, FramebufferTexture, Frustum, HalfFloatType, Matrix4, Mesh, OrthographicCamera, PerspectiveCamera, PlaneGeometry,
  Scene, ShaderMaterial, UnsignedIntType, Vector2, WebGLRenderer, WebGLRenderTarget,
} from 'three'
import { createSteamPass, steamBounds, type SteamSource } from './steam'

const vs=`varying vec2 st;
void main(){ st=uv; gl_Position=vec4(position.xy,0.,1.); }`
const reconstruct=`varying vec2 st;
uniform sampler2D zBuffer,frame,steamBuffer;
uniform bool hasSteam;
uniform vec2 size, clip, lens, principal;
float viewZ(vec2 uv) {
  float d=texture2D(zBuffer,uv).r;
  return clip.x/(1.-d*(1.-clip.x/clip.y));
}
vec3 pointAt(vec2 uv){
  // Match the reconstructed ray to the actual nearest depth texel, including
  // when the half-resolution pass and the drawing buffer have odd dimensions.
  vec2 center=(clamp(floor(uv*size),vec2(0.),size-1.)+.5)/size;
  return vec3((center*2.-1.+principal)*lens,-1.)*viewZ(center);
}
`
const lightPass=reconstruct+`
float obscurance(vec3 p, vec3 n, vec2 uv, float radius){
  vec3 delta = pointAt(uv)-p;
  float d=length(delta);
  return max(0.,dot(n,delta)/max(d,.0001)-.074)*(1.-smoothstep(radius*.06,radius,d));
}
void main(){
  vec2 pixel=1./size;
  // Choose an exact full-resolution pixel, not a boundary between four texels.
  vec2 anchor=(floor(gl_FragCoord.xy)*2.+.5)*pixel;
  vec3 p=pointAt(anchor);
  float z=-p.z;
  vec3 hdr=texture2D(frame,st).rgb;
  if(hasSteam){
    vec4 fog=texture2D(steamBuffer,st);
    hdr=hdr*(1.-fog.a)+fog.rgb;
  }
  float peak=max(hdr.r,max(hdr.g,hdr.b));
  vec3 bloom=hdr*smoothstep(1.15,3.4,peak)*min(1.,8./max(peak,.01));
  float ao=0.;
  if(z<650.){
    // Face tangents are taken on the nearer depth slope to preserve silhouettes.
    vec3 east=pointAt(anchor+vec2(pixel.x,0.))-p,west=p-pointAt(anchor-vec2(pixel.x,0.));
    vec3 north=pointAt(anchor+vec2(0.,pixel.y))-p,south=p-pointAt(anchor-vec2(0.,pixel.y));
    vec3 dx=abs(east.z)<abs(west.z)?east:west;
    vec3 dy=abs(north.z)<abs(south.z)?north:south;
    vec3 n=cross(dx,dy);
    n/=max(1.e-12,length(n));
    float radius=clamp(.071*z,.29,9.);
    float stepPixels=clamp(radius/(2.*lens.y*z)*size.y,7.,68.);
    float a=6.2831853*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    vec2 dir=vec2(cos(a),sin(a));
    for(int i=0;i<8;i++){
      float f=(float(i)+.52)/8.;
      vec2 kernel=dir*pixel*(1.2+stepPixels*f*f);
      ao+=obscurance(p,n,anchor+kernel,radius)+obscurance(p,n,anchor-kernel,radius);
      dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
    }
    ao=clamp(ao*.182,0.,.74)*(1.-smoothstep(315.,650.,z));
  }
  gl_FragColor=vec4(bloom,ao);
}`
const blurPass=`
varying vec2 st;
uniform sampler2D image;
uniform vec2 stride;
void main(){
  vec3 sum=texture2D(image,st).rgb*.18;
  for(int i=1;i<=5;i++){
    float f=float(i);
    vec2 delta=stride*(f*2.-.42);
    float weight=.18*exp(-f*f*.097);
    sum+=weight*(texture2D(image,st+delta).rgb+texture2D(image,st-delta).rgb);
  }
  gl_FragColor=vec4(sum,1.);
}`
const finish=reconstruct+`
uniform sampler2D lighting,halo;
// Depth-aware reconstruction keeps thin latticework and hull edges sharp
// even when the optical integral uses fewer pixels than the scene.
vec4 steamAt(float z){
  vec2 res=vec2(textureSize(steamBuffer,0));
  vec2 base=floor(st*res-.5)+.5;
  vec4 sum=vec4(0.);
  float weights=0.;
  for(int i=0;i<=1;i++)for(int j=0;j<=1;j++){
    vec2 p=base+vec2(float(i),float(j));
    vec2 f=1.-abs(st*res-p);
    float dz=abs(viewZ(p/res)-z)/max(2.,.04*z);
    float weight=f.x*f.y/(1.+dz*dz);
    sum+=weight*texture2D(steamBuffer,p/res);
    weights+=weight;
  }
  return sum/max(.0001,weights);
}
uniform float night,shake,retention;
uniform sampler2D previous;
float grain(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))))-.5;}
void main(){
  vec2 px=1./size;
  vec2 shift=(st-.5)*shake*.00165;
  vec4 scene=texture2D(frame,st);
  vec3 radiance=scene.rgb;
  if(shake>.015){
    radiance.r=texture2D(frame,st+shift).r;
    radiance.b=texture2D(frame,st-shift).b;
  }
  float z=viewZ(st);
  float occlusion=0.,weight=0.;
  if(z<650.){
    // Upsample AO against the depth at the actual half-resolution anchor.
    // Bilinear reads across a railing would also darken the sky behind it.
    vec2 lo=floor(gl_FragCoord.xy*.5);
    vec2 extent=ceil(size*.5);
    for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
      vec2 tap=lo+vec2(float(i),float(j));
      vec2 delta=tap*2.+.5-gl_FragCoord.xy;
      float diff=abs(z-viewZ((tap*2.+.5)*px));
      float k=1./((1.+diff*118./z)*(1.+.24*dot(delta,delta)));
      occlusion+=k*texture2D(lighting,(tap+.5)/extent).a;
      weight+=k;
    }
    occlusion/=max(.001,weight);
  }
  vec3 flare=texture2D(halo,st).rgb;
  vec4 fog=hasSteam?steamAt(z):vec4(0.);
  radiance=radiance*(1.-occlusion*.86)*(1.-fog.a)+fog.rgb+flare*(.114+.115*night);
  gl_FragColor=vec4(max(vec3(0.),radiance),1.);
  #include <tonemapping_fragment>
  vec3 film=gl_FragColor.rgb;
  // Preserve the calibrated sky chromaticity and attenuate the aerial veil
  // only on nearby structures. Keep highlights soft through the AgX shoulder.
  float covered=mix(clamp(scene.a,0.,1.),1.,fog.a);
  // Terrain fades its coverage to zero at the horizon. Use that same
  // coverage on both sides, including when a plume crosses the skyline.
  float sky=smoothstep(1600.,4000.,z)*(1.-covered);
  film=mix(film,min(vec3(1.),radiance),sky*.91);
  vec3 cc=film;
  float luma=dot(cc,vec3(.2126,.7152,.0722));
  cc=mix(vec3(luma),cc,mix(1.113,1.055,sky));
  cc=pow(max(cc,vec3(0.)),vec3(1.113,1.107,1.10)-sky*.098);
  cc*=mix(vec3(1.072,1.055,1.044),vec3(1.),sky);
  float v=dot(st-.5,st-.5);
  cc*=1.-.32*v*v;
  gl_FragColor.rgb=cc;
  #include <colorspace_fragment>
  gl_FragColor.rgb+=grain(gl_FragCoord.xy)*.009;
  if(retention>0.){
    // Resolve in display space to prevent a subpixel glint from poisoning
    // the average. Repeated sky samples can contain moving vent vapour.
    float hold=mix(retention,min(.47,retention),sky*covered);
    gl_FragColor.rgb=mix(gl_FragColor.rgb,texture2D(previous,st).rgb,hold);
  }
}`

export function film(renderer:WebGLRenderer,scene:Scene,camera:PerspectiveCamera){
  const supported=renderer.extensions.has('EXT_color_buffer_float')
  if(!supported)return {render:()=>renderer.render(scene,camera),resize:()=>{}}
  const depth=new DepthTexture(1,1,UnsignedIntType)
  const frame=new WebGLRenderTarget(1,1,{type:HalfFloatType,depthTexture:depth,samples:2})
  const aux=()=>new WebGLRenderTarget(1,1,{type:HalfFloatType,depthBuffer:false})
  const light=aux(),a=aux(),b=aux()
  const size=new Vector2(),clip=new Vector2(),lens=new Vector2(),principal=new Vector2()
  const ortho=new OrthographicCamera(-1,1,1,-1,0,1)
  const u={zBuffer:{value:depth},frame:{value:frame.texture},size:{value:size},clip:{value:clip},lens:{value:lens},principal:{value:principal}}
  const shader=(fs:string,uniforms:Record<string,{value:unknown}>)=>new ShaderMaterial({
    vertexShader:vs,fragmentShader:fs,uniforms,depthWrite:false,depthTest:false,
  })
  const steamPass=createSteamPass(vs,reconstruct,u)
  const volume=aux(),frustum=new Frustum()
  const input={...u,steamBuffer:{value:volume.texture},hasSteam:{value:false}}
  const maxPixels=matchMedia('(pointer:coarse)').matches?320000:780000
  const gather=shader(lightPass,input)
  const blur=shader(blurPass,{image:{value:light.texture},stride:{value:new Vector2()}})
  const previous={value:new FramebufferTexture(1,1)},retention={value:0}
  const composite=shader(finish,{...input,lighting:{value:light.texture},halo:{value:b.texture},
    night:{value:0},shake:{value:0},previous,retention})
  // A centred eight-position sequence with one visit to each row and column.
  // Fixed inspection cameras progressively resolve subpixel cables and gratings
  // without rendering multiple copies of this scene during a frame.
  const pattern=[[-7,1],[5,-3],[-1,-5],[3,7],[-5,-7],[7,3],[-3,5],[1,-1]]
  const lastView=new Matrix4(),currentView=new Matrix4()
  let samples=0,lastNight=-1
  const surface=new Mesh(new PlaneGeometry(2,2),gather)
  surface.frustumCulled=false
  function resize(){
    renderer.getDrawingBufferSize(size)
    previous.value.dispose()
    previous.value=new FramebufferTexture(size.x,size.y)
    samples=0
    frame.setSize(size.x,size.y)
    light.setSize(Math.ceil(size.x/2),Math.ceil(size.y/2))
    for(const rt of [a,b])rt.setSize(Math.ceil(size.x/4),Math.ceil(size.y/4))
  }
  function pass(mat:ShaderMaterial,target:WebGLRenderTarget|null){
    surface.material=mat
    renderer.setRenderTarget(target);renderer.render(surface,ortho)
  }
  function render(night:number,shake:number,stationary:boolean,steam?:SteamSource){
    camera.updateMatrixWorld()
    currentView.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    let stable=stationary&&lastNight===night&&shake<.001
    for(let i=0;i<16&&stable;i++){
      if(Math.abs(currentView.elements[i]-lastView.elements[i])>1e-5)stable=false
    }
    if(!stable)samples=0
    lastView.copy(currentView)
    lastNight=night
    retention.value=samples===0?0:Math.min(.875,samples/(samples+1))
    const projection=camera.projectionMatrix.elements
    const cx=projection[8],cy=projection[9]
    if(samples){
      const offset=pattern[(samples-1)%pattern.length]
      projection[8]+=offset[0]/(size.x*8)
      projection[9]+=offset[1]/(size.y*8)
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    }
    clip.set(camera.near,camera.far)
    lens.set(1/camera.projectionMatrix.elements[0],1/camera.projectionMatrix.elements[5])
    principal.set(cx,cy)
    renderer.setRenderTarget(frame)
    // Auxiliary cameras keep the sprite approximation. Only the primary
    // HDR view replaces the launch particles with their integrated volume.
    input.hasSteam.value=false
    if(steam&&frustum.setFromProjectionMatrix(currentView).intersectsBox(steamBounds)){
      const material=steamPass(steam,camera.matrixWorld,night)
      const count=steam.smoke.count
      steam.smoke.count=steam.first
      try{renderer.render(scene,camera)}
      finally{steam.smoke.count=count}
      const scale=Math.min(.9,Math.sqrt(maxPixels/(size.x*size.y)))
      volume.setSize(Math.ceil(size.x*scale),Math.ceil(size.y*scale))
      pass(material,volume)
      input.hasSteam.value=true
    }else{
      renderer.render(scene,camera)
    }
    if(samples){
      projection[8]=cx
      projection[9]=cy
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    }
    pass(gather,light)
    blur.uniforms.image.value=light.texture
    blur.uniforms.stride.value.set(1.6/size.x,0)
    pass(blur,a)
    blur.uniforms.image.value=a.texture
    blur.uniforms.stride.value.set(0,1.6/size.y)
    pass(blur,b)
    composite.uniforms.night.value=night
    composite.uniforms.shake.value=shake
    pass(composite,null)
    if(stationary){
      renderer.copyFramebufferToTexture(previous.value)
      samples++
    }
  }
  return {resize,render}
}
