import {
  AdditiveBlending, CylinderGeometry, DoubleSide, Group, InstancedMesh, Mesh, Quaternion,
  ShaderMaterial, Sphere, Texture, Vector3,
} from 'three'
import { conePath } from './plume'
import { createHull, lathe } from './shipParts'
import { V3, type Vehicle } from './vehicle'
import type { Mission } from './flight'

// Two thin emitting layers hug the ogive, with a third for separated flow
// on the lee side. The downstream volume follows the air in ship space.
export function createPlasma(ship:Group,fields:Texture,vehicle:Vehicle=V3){
  const {base,hullRadius}=createHull(vehicle)
  const v4=vehicle.id==='V4'
  const wind={value:new Vector3()},heat={value:0},clock={value:0}
  const uniforms={wind,heat,clock,fields:{value:fields}}
  const profile:[number,number][]=[[6.3,-10],[5.1,-3]]
  for(let y=0;y<Math.floor(base);y+=2)profile.push([4.5,y])
  for(let i=0;i<=40;i++){
    const y=vehicle.shipHeight-(vehicle.shipHeight-base)*(1-i/40)**2
    profile.push([hullRadius(y),y])
  }
  const common=`
    uniform vec3 wind;
    uniform float heat,clock;
    uniform sampler2D fields;
  `
  const sheath=new InstancedMesh(lathe(profile,80),new ShaderMaterial({
    uniforms,transparent:true,blending:AdditiveBlending,depthWrite:false,side:DoubleSide,forceSinglePass:true,
    vertexShader:common+`
      varying vec2 surface;
      varying float incidence,rim,layer;
      void main(){
        layer=float(gl_InstanceID);
        surface=vec2(uv.x,position.y);
        incidence=dot(normal,wind);
        float wake=max(0.,-position.y);
        float outer=step(1.5,layer);
        float lee=(1.-smoothstep(-.32,.18,incidence))*(1.-smoothstep(${v4?'22.,68.':'17.,50.'},position.y));
        float roll=texture2D(fields,vec2(uv.x*2.,position.y*.011+clock*.44)).r;
        vec3 p=position+normal*(.17+.13*heat+layer*(.19+.16*heat)+outer*lee*(.56+1.72*roll));
        p.xz-=wind.xz*wake*.65;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        rim=1.-abs(dot(normalize(normalMatrix*normal),normalize(mv.xyz)));
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:common+`
      varying vec2 surface;
      varying float incidence,rim,layer;
      void main(){
        float y=surface.y;
        float nose=smoothstep(${v4?'54.,70.':'36.,52.'},y);
        float front=smoothstep(-.16,.38,incidence);
        float tangent=pow(max(0.,rim),2.8);
        // Use integer repeats around the circumference to avoid a seam on
        // the belly. Long streaks shear past shorter, corrugated shock cells.
        vec2 st=vec2(surface.x*4.,y*.021+clock*.81);
        vec3 swirl=texture2D(fields,st+layer*.36).rgb-.5;
        vec2 shear=vec2(swirl.r*.22,swirl.g*.079)*(1.-.65*nose);
        vec3 ribs=texture2D(fields,st*vec2(3.,1.93)+shear+vec2(0.,clock*.23)).rgb-.5;
        vec2 grain=texture2D(fields,st*vec2(7.,4.1)+.14*ribs.rg+shear).rg-.5;
        float eddy=.81*swirl.r+.26*swirl.g+.72*ribs.r+.36*ribs.g+.41*grain.r+.23*grain.g;
        float streak=smoothstep(-.37,.46,eddy);
        float hot=clamp(.13+.43*front+.34*nose+.32*eddy,0.,1.);
        float aft=1.-smoothstep(-6.,17.,y+eddy*6.);
        vec3 gas=mix(vec3(.87,.006,.006),vec3(4.7,.52,.021),hot*hot);
        gas=mix(gas,vec3(1.68,.037,.46),aft*.86);
        vec3 shock=mix(vec3(3.8,.11,.28),vec3(8.2,2.15,.55),front);
        gas+=shock*(tangent*(.15+.61*streak)+.23*nose*nose);
        float energy=(.17+.79*front+.25*nose)*(.08+.9*streak+.38*tangent);
        // The outer, detached shock is thin on the windward side. Leave
        // cooler patches in the inner layer so tiles and flaps read through.
        energy*=mix(1.,.08+.20*tangent,min(1.,layer))*smoothstep(-9.,4.,y);
        if(layer>1.5){
          // Detached tongues of gas stream past the leeward flap edges.
          float stream=smoothstep(-.16,.51,eddy)*smoothstep(-9.,6.,y)*(1.-smoothstep(${v4?'43.,67.':'28.,49.'},y));
          energy=stream*(.11+.19*streak)*(1.-front)*(1.-.84*tangent);
          gas=mix(vec3(.89,.021,.57),vec3(1.45,.067,.056),smoothstep(3.,32.,y));
        }
        gl_FragColor=vec4(gas,heat*energy);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }),3)
  sheath.name='Starship · windward plasma and bow shock'
  sheath.boundingSphere=new Sphere(new Vector3(0,vehicle.shipHeight/2-5,0),vehicle.shipHeight/2+10)
  const volume=common+`
    varying vec3 entrance,ray;
    varying vec4 shape;
  `
  const wake=new Mesh(new CylinderGeometry(1,1,1,48),new ShaderMaterial({
    uniforms,transparent:true,blending:AdditiveBlending,depthWrite:false,side:DoubleSide,forceSinglePass:true,
    vertexShader:volume+`
      void main(){
        shape=vec4(8.,.41,48.+63.*heat,0.);
        float z=(.5-position.y)*shape.z;
        entrance=vec3(position.xz*(shape.x+shape.y*z),z);
        // Undo the same shear on the camera ray so that the integration
        // bounds are still those of an ordinary truncated cone.
        vec2 drift=wind.xz*.65;
        vec2 xy=entrance.xy-drift*(z-6.);
        vec4 mv=modelViewMatrix*vec4(xy.x,6.-z,xy.y,1.);
        vec3 sight=transpose(mat3(modelViewMatrix))*mv.xyz;
        ray=vec3(sight.xz-drift*sight.y,-sight.y);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:volume+`
      ${conePath}
      void main(){
        // A camera looking up the wake can sit inside its bounding cone.
        // In that case integrate from the eye to the back face.
        vec3 eye=entrance-ray;
        bool inside=eye.z>=0. && eye.z<=shape.z && length(eye.xy)<shape.x+shape.y*eye.z;
        if(inside==gl_FrontFacing)discard;
        vec3 d=normalize(ray);
        vec3 start=inside?eye:entrance;
        float span=inside?length(ray):pathLength(start,d);
        if(span<=.0001)discard;
        vec3 light=vec3(0.);
        float mass=0.;
        float ds=span*.1;
        float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
        for(int i=0;i<10;i++){
          vec3 p=start+d*((float(i)+.5+.24*jitter)*ds);
          float age=p.z/shape.z;
          float radius=5.15+.16*max(0.,p.z-5.);
          vec2 crossflow=p.xy/radius;
          vec2 uv=vec2(dot(crossflow,vec2(.22,.31)),p.z*.006-clock*.45);
          vec3 curl=texture2D(fields,uv).rgb-.5;
          vec2 fine=texture2D(fields,vec2(dot(crossflow,vec2(-.37,.81)),
                            p.z*.011-clock*.77)+curl.rg*.23).rg-.5;
          float noise=curl.r+.26*curl.g+.72*fine.r+.27*fine.g;
          float r=length(crossflow+(.09+.82*age)*(curl.gb+.51*fine));
          float gap=(r-.91)/(.15+.38*age);
          float shear=exp(-gap*gap);
          float core=exp(-2.1*r*r);
          float reach=age-(.06+age*.51)*noise;
          float fade=smoothstep(0.,10.,p.z)*(1.-smoothstep(.17,.98,reach))*(1.-smoothstep(.68,1.,age));
          float mixing=(.37*shear+.21*core)*max(.0,.58+noise*1.49);
          float density=mixing*fade*min(ds/radius,.8)*(1.-smoothstep(1.32,1.85,r));
          vec3 rose=mix(vec3(2.6,.07,.12),vec3(1.61,.052,.86),smoothstep(.01,.23,reach));
          vec3 gas=mix(rose,vec3(.24,.023,1.02),smoothstep(.12,.56,reach+.06*r));
          light+=gas*density;
          mass+=density;
        }
        if(mass<.001)discard;
        gl_FragColor=vec4(light/mass,heat*(1.-exp(-mass*1.5)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  wake.name='Starship · separated plasma wake'
  wake.geometry.boundingSphere=new Sphere(new Vector3(0,-50,0),112)
  sheath.renderOrder=wake.renderOrder=6
  sheath.visible=wake.visible=false
  ship.add(sheath,wake)
  const inverse=new Quaternion()
  return (mission:Mission)=>{
    heat.value=mission.heating
    sheath.visible=wake.visible=heat.value>.001
    if(!sheath.visible)return
    wind.value.copy(mission.upperVelocity).normalize().applyQuaternion(inverse.copy(mission.upperAttitude).invert())
    clock.value=mission.returnTime
  }
}
