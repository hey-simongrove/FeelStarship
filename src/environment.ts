import { BackSide, Color, DirectionalLight, FogExp2, HemisphereLight, Mesh, OrthographicCamera, PlaneGeometry, PMREMGenerator, PointLight, Scene, ShaderMaterial, SphereGeometry, Texture, Vector3, WebGLRenderer } from 'three'

export const sunDirection=new Vector3(.76,.525,.64).normalize()
const solarVector=`vec3(${sunDirection.toArray().join(',')})`

// The mesh and sky share the same low-elevation scattering. This removes the
// straight edge of the ground tile without dithering against a bright backdrop.
export const distantAir=`
vec3 horizonRadiance(vec3 d,float n){
  float mu=max(dot(d,${solarVector}),0.);
  vec3 day=vec3(.679,.743,.797)+vec3(1.,.845,.644)*(.011/(1.027-mu));
  return mix(day,vec3(.145,.149,.213),n);
}
vec3 aerialPerspective(vec3 d,float n,vec3 sky,sampler2D fields){
  float heightM=max(0.,cameraPosition.y);
  float dip=sqrt(2.*min(140000.,heightM)/6371000.);
  float high=smoothstep(520.,14500.,heightM);
  if(high<=.0001)return sky;
  float haze=exp(-abs(d.y+dip)*12.);
  vec3 orbital=mix(vec3(.029,.131,.323),vec3(.00032,.001,.005),smoothstep(.0,.65,max(0.,d.y+dip)+heightM/86000.));
  orbital=mix(orbital,vec3(.001,.002,.012),n);
  vec3 limb=mix(vec3(.56,.715,.916),vec3(.044,.076,.149),n);
  vec3 sea=mix(vec3(.136,.265,.403),vec3(.012,.02,.047),n);
  vec2 curved=d.xz/(.095+abs(d.y+dip))*.56;
  vec3 cover=texture2D(fields,curved).rgb;
  sea+=smoothstep(.55,.8,dot(cover,vec3(.57,.27,.16)))*.34*(1.-.9*n);
  orbital=mix(orbital,sea,1.-smoothstep(-.04,.025,d.y+dip));
  return mix(sky,mix(orbital,limb,haze),high);
}
`

// Precompute both roughness pyramids once. Blending the matching texels
// during a transition keeps the sun out of nighttime specular highlights.
function environmentMaps(renderer:WebGLRenderer,sky:Mesh<SphereGeometry,ShaderMaterial>){
  if(!renderer.extensions.has('EXT_color_buffer_float')&&!renderer.extensions.has('EXT_color_buffer_half_float'))return ()=>null
  const ibl=new Scene(),pmrem=new PMREMGenerator(renderer)
  const {uNight,uEnv}=sky.material.uniforms
  const options={size:matchMedia('(pointer:coarse)').matches?128:256}
  ibl.add(sky)
  uEnv.value=1
  const day=pmrem.fromScene(ibl,0,1,2500,options)
  uNight.value=1
  const night=pmrem.fromScene(ibl,0,1,2500,options)
  uNight.value=uEnv.value=0
  pmrem.dispose()
  const blend=day.clone()
  blend.depthBuffer=false
  const camera=new OrthographicCamera(-1,1,1,-1,0,1)
  const quad=new Mesh(new PlaneGeometry(2,2),new ShaderMaterial({
    uniforms:{sunlit:{value:day.texture},moonlit:{value:night.texture},amount:uNight},
    depthTest:false,depthWrite:false,
    vertexShader:`varying vec2 st;
      void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`varying vec2 st;
      uniform sampler2D sunlit,moonlit;
      uniform float amount;
      void main(){gl_FragColor=mix(texture2D(sunlit,st),texture2D(moonlit,st),amount);}`
  }))
  quad.frustumCulled=false
  return (n:number)=>{
    if(n===0)return day.texture
    if(n===1)return night.texture
    const target=renderer.getRenderTarget()
    renderer.setRenderTarget(blend)
    renderer.render(quad,camera)
    renderer.setRenderTarget(target)
    return blend.texture
  }
}

export function surroundings(scene: Scene, renderer:WebGLRenderer, textures:Record<string,Texture>){
  const sunlight=sunDirection
  const sun=new DirectionalLight(0xfff1dc,3.7)
  const ambient=new HemisphereLight(0xe1edff,0xead0b2,1.2)
  // Give the travelling carriage one local work light. Its inverse-square
  // falloff catches the edge of a rail and the passing ship independently.
  const workLight=new PointLight(0xe3efff,0,29,2)
  scene.add(workLight)
  sun.castShadow=true
  const coarse=matchMedia('(pointer:coarse)').matches
  sun.shadow.mapSize.setScalar(coarse?2048:3072)
  sun.shadow.camera.near=5
  sun.shadow.camera.far=685
  scene.add(ambient,sun,sun.target)
  const night={value:0}
  const skyMat=new ShaderMaterial({
    side:BackSide,depthWrite:false, uniforms:{uNight:night, sun:{value:sunlight}, uNoise:{value:textures.fields}, uEnv:{value:0}},
    vertexShader:`varying vec3 dir;
    void main(){dir=position; vec4 clip=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position=clip.xyww;}`,
    fragmentShader:`varying vec3 dir;
    uniform vec3 sun;
    uniform float uNight, uEnv;
    uniform sampler2D uNoise;
    ${distantAir}
    void main(){
      vec3 d=normalize(dir);
      float h=max(0.,d.y), mu=max(dot(d,sun),0.);
      float air=exp(-h*5.1), dust=exp(-h*17.);
      vec3 day=mix(vec3(.042,.172,.416),vec3(.5,.736,.97),air);
      float mie=.011/(1.027-mu);
      day+=vec3(1.,.845,.644)*(mie+pow(mu,1550.)*1.9+smoothstep(.999974,.999989,mu)*32.);
      // A wind-sheared high cloud layer. Project onto a plane in the sky,
      // fade at the horizon and keep the sun's aureole behind the ice.
      vec2 uv=d.xz/(.061+h)*.14;
      vec2 curl=texture2D(uNoise,uv*.61).rg-.5;
      vec2 wisps=mat2(.43,-.63,.23,1.78)*uv+curl*.069;
      float cloud=texture2D(uNoise,wisps).r*.51+
                  texture2D(uNoise,wisps*2.23+curl*.053).r*.31+
                  texture2D(uNoise,wisps*6.4).r*.18;
      float ice=smoothstep(.518,.74,cloud)*smoothstep(.01,.13,h);
      day=mix(day,vec3(.929,.952,1.04),ice*(.206+.19*mu));
      vec3 dusk=mix(vec3(.005,.016,.048),vec3(.06,.138,.283),exp(-h*3.2));
      dusk+=ice*vec3(.032,.042,.061);
      vec3 sky=mix(mix(day,dusk,uNight),horizonRadiance(d,uNight),dust);
      sky=aerialPerspective(d,uNight,sky,uNoise);
      if(uEnv>0.5){
        vec2 groundUV=d.xz/(.035+abs(d.y));
        vec2 land=texture2D(uNoise,groundUV*.081).rg;
        vec3 ground=mix(vec3(.195,.15,.108),vec3(.62,.503,.382),land.r*.61+land.g*.39);
        ground*=mix(vec3(1.),vec3(.145,.207,.314),uNight);
        sky=mix(ground,sky*1.34,smoothstep(-.024,.014,d.y));
        sky+=mix(vec3(.65,.683,.74),vec3(.078,.107,.19),uNight)*exp(-abs(d.y)*21.);
        sky+=vec3(5.7,4.97,3.8)*pow(mu,165.)*(1.-uNight);
        sky*=mix(.619,.54,uNight);
      }
      // Uncovered sky has zero coverage in the HDR buffer. Alpha blending
      // restores coverage through translucent smoke above the horizon.
      gl_FragColor=vec4(sky,uEnv);
      #include <colorspace_fragment>
    }`
  })
  const sky=new Mesh(new SphereGeometry(1800,40,24),skyMat)
  sky.renderOrder=1000
  sky.frustumCulled=false
  sky.onBeforeRender=(_,__,cam)=>{sky.matrixWorld.setPosition(cam.position)}
  const environment=environmentMaps(renderer,sky)
  scene.add(sky)
  const fog=scene.fog=new FogExp2(0xe8e6de,.00067)
  const dayFog=new Color(0xcbd2d6),nightFog=new Color(0x49516c)
  const white=new Color(0xffebcf),blue=new Color(0xabc9ff)
  const daySky=new Color(0xc5ddff),nightSky=new Color(0x7599ee)
  const dayGround=new Color(0xf1cdac),nightGround=new Color(0xb5a0a2)
  let oldSize=0
  const center=new Vector3()
  function update(pos:Vector3,n:number,orbit:boolean,railHeight:number) {
    night.value=n
    fog.color.copy(dayFog).lerp(nightFog,n)
    fog.density=.00048-.00007*n
    sun.color.copy(white).lerp(blue,n)
    sun.intensity=5.05-4.68*n
    workLight.position.set(6.35,railHeight+1.75,-7.6)
    workLight.intensity=126*n
    ambient.color.copy(daySky).lerp(nightSky,n)
    ambient.groundColor.copy(dayGround).lerp(nightGround,n)
    ambient.intensity=.58-.25*n
    scene.environment=environment(n)
    const far=orbit||Math.hypot(pos.x,pos.y-60,pos.z)>145
    const size=far?148:pos.y>18?32:52
    if(oldSize!==size){
      const texel=2*size/sun.shadow.mapSize.x
      sun.shadow.normalBias=.43*texel
      sun.shadow.bias=-.39*texel/(sun.shadow.camera.far-sun.shadow.camera.near)
      renderer.shadowMap.needsUpdate=true
      const c=sun.shadow.camera
      c.left=c.bottom=-size;c.top=c.right=size;c.updateProjectionMatrix()
      oldSize=size
    }
    if(far)center.set(0,53,-15)
    else if(center.distanceToSquared(pos)>6.25||renderer.shadowMap.needsUpdate){
      // Never move a cached shadow projection independently of its depth map.
      center.copy(pos).round()
      renderer.shadowMap.needsUpdate=true
    }
    sun.target.position.copy(center)
    sun.position.copy(center).addScaledVector(sunlight,335)
    sun.target.updateMatrixWorld()
  }
  update(new Vector3(),0,true,131)
  return {update,sun,night}
}
