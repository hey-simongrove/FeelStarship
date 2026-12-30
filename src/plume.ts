import {
  AdditiveBlending, CylinderGeometry, InstancedMesh, Matrix4, Scene, ShaderMaterial,
  Sphere, Texture, Vector3,
} from 'three'
import { ignitionLevels, type Mission } from './flight'
import { boosterRings } from './raptors'
import { boosterGimbalPose } from './recovery'
import { smooth } from './terrain'

// Visual expansion proxy based on the square root of ambient pressure.
// Decouple the exhaust from the quick-catch demo's 1,500 m staging trigger.
export function plumeExpansion(height:number){
  return 1-Math.exp(-Math.max(0,height)/14600)
}

export const conePath = `
// The front-facing proxy gives the entry. Intersect the same ray with
// the conical wall and both end planes to bound the volume integral.
float pathLength(vec3 p, vec3 d) {
  float r = shape.x + shape.y*p.z;
  float k = shape.y * d.z;
  float a = dot(d.xy,d.xy) - k*k;
  float b = dot(p.xy,d.xy) - r*k;
  float c = min(0.,dot(p.xy,p.xy) - r*r);
  float cap = d.z >= 0. ? (shape.z-p.z)/max(1.e-5,d.z) : p.z/(-d.z);
  float disc = b*b-a*c;
  if (disc <= 0. || (a <= 0. && b <= 0.)) return cap;
  float root = sqrt(disc);
  float wall = b > 0. ? -c/(b+root) : (root-b)/max(a,1.e-7);
  return min(cap, wall);
}
`

// One draw call. Instance zero is the mixed exhaust downstream of the
// active rings. The other instances start at the individual nozzle lips.
export function createBoosterPlume(scene: Scene, fields: Texture) {
  const time={value:0}, expansion={value:0}, block4={value:0}, rings={value:new Vector3()}, wake={value:new Vector3()}
  const gimbal={value:new Matrix4()}
  const interfaceGLSL=`
    uniform float time, expansion, block4;
    varying vec3 entrance, ray;
    varying vec4 shape;
    varying float power;
  `
  const material=new ShaderMaterial({
    transparent:true, depthWrite:false, blending:AdditiveBlending,
    uniforms:{time,expansion,block4,rings,wake,gimbal,fields:{value:fields}},
    vertexShader:interfaceGLSL+`
      uniform vec3 rings, wake;
      uniform mat4 gimbal;
      void main(){
        float id=float(gl_InstanceID);
        bool mixed=id==0.;
        float phase=id*2.39996;
        power=mixed?wake.z:(id<=3.?rings.x:id<=13.?rings.y:rings.z);
        float lip=mixed?wake.x:instanceMatrix[0].x;
        float reach=mixed?wake.y:(2.+(20.+4.*block4)*sqrt(power));
        reach*=1.+.024*sin(phase+time*16.)+.012*sin(phase*7.+time*29.);
        float slope=mixed?.103+.34*expansion:.046+.108*expansion;
        shape=vec4(lip,slope,reach,phase);
        float z=(.5-position.y)*reach;
        entrance=vec3(position.xz*(lip+slope*z),z);
        vec3 jet=vec3(entrance.x,-z,entrance.y);
        if(id<=13.)jet=(gimbal*vec4(jet,1.)).xyz;
        vec3 local=instanceMatrix[3].xyz+jet;
        vec4 mv=modelViewMatrix*vec4(local,1.);
        vec3 sight=transpose(mat3(modelViewMatrix))*mv.xyz;
        if(id<=13.)sight=transpose(mat3(gimbal))*sight;
        ray=vec3(sight.x,sight.z,-sight.y);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:interfaceGLSL+`
      uniform sampler2D fields;
      ${conePath}
      void main(){
        vec3 d=normalize(ray);
        float span=pathLength(entrance,d);
        if(span<=.0001 || power<=.001) discard;
        // One chord sample per engine keeps overdraw low where all 33 jets
        // overlap. For axial views, weight the sample toward the bright lip.
        vec3 p=entrance+d*span*(.5-.28*d.z);
        float age=clamp(p.z/shape.z,0.,1.);
        float radius=shape.x+shape.y*p.z;
        vec2 uv=p.xy/radius;
        float path=min(1.7,span/radius);
        vec3 color;
        float density;
        if(shape.w>0.){
          float phase=shape.w;
          vec3 n=texture2D(fields,vec2(dot(uv,vec2(.34,.29))+phase,p.z*.061-time*1.9)).rgb-.5;
          float shock=p.z*(2.65-1.06*expansion)/(1.+.36*age)+.21*sin(time*15.+phase);
          float r=length(uv+(.02+.44*age)*n.gb);
          float width=.76+.13*cos(shock)+age*n.r*.57;
          float cell=pow(max(0.,cos(shock+3.14*r)),6.)*exp(-3.8*age);
          float hot=age+.15*r+.36*age*n.r;
          // The higher-pressure Raptor 4 has a brighter methane-blue lip
          // and a second train of travelling shock diamonds.
          cell+=block4*.64*pow(max(0.,cos(age*28.-time*12.)),6.)*exp(-2.9*age);
          cell*=1.-expansion;
          vec3 lip=mix(vec3(.054,.39,3.1),vec3(.56,1.52,3.35),block4);
          vec3 core=mix(lip,vec3(3.8,3.3,2.6)+block4,smoothstep(.04,.28,age));
          color=mix(core,mix(vec3(3.4,.51,.085),vec3(.97,.73,2.04),expansion),smoothstep(.24,.65,hot));
          color+=vec3(1.5,2.3,3.9)*cell;
          density=exp(-2.4*r*r/(width*width))*(1.-smoothstep(.69,.99,length(uv)));
          density*=(1.-smoothstep(.27,.95,hot))*(.66+.63*n.r+.28*cell)/(1.+.32*expansion*p.z);
        }else{
          // Stretch two independent, advected fields down the flow. Lateral
          // displacement and entrainment grow as the streams break up.
          vec2 st=vec2(dot(uv,vec2(.45,.26)),p.z*.012-time*.64);
          vec3 roll=texture2D(fields,st).rgb-.5;
          vec2 fine=texture2D(fields,vec2(dot(uv,vec2(-.71,1.05)),
                                p.z*.027-time*1.34)+roll.rg*.24).rg-.5;
          float noise=roll.r+.36*roll.g+.73*fine.r+.39*fine.g;
          float r=length(uv+age*(.67*roll.gb+.37*fine));
          float heat=age+r*.38-(.14+.38*age)*noise;
          vec3 white=vec3(6.1,5.1,4.4);
          vec3 orange=mix(vec3(5.1,.91,.065),vec3(1.71,.059,.019),smoothstep(.46,.93,heat));
          color=mix(white,orange,smoothstep(.14,.58,heat));
          // As the surrounding pressure drops, adjacent streams merge closer
          // to the bells. A diffuse shell replaces the dense amber wake.
          float mixing=smoothstep(.13,.91,expansion);
          float shell=r-.61+.09*noise;
          color=mix(color,mix(vec3(3.1,3.7,5.4),vec3(.77,.29,1.12),smoothstep(.02,.64,heat)),mixing);
          density=smoothstep(3.6,15.,p.z)*(1.-smoothstep(.58,.97,age));
          density*=exp(-2.83*r*r)*(1.-smoothstep(.65,.99,length(uv)));
          density*=(1.-smoothstep(.55,1.12,heat))*(.92+1.1*noise);
          density*=mix(1.,(.72+.52*exp(-51.*shell*shell))/(1.+2.5*age),mixing);
        }
        // Limit glare inside the flame trench, where the eye is close to
        // the jet axes and many long chords can coincide in a single pixel.
        float glare=smoothstep(.72,1.,abs(d.z))*(1.-smoothstep(10.,30.,length(ray)));
        gl_FragColor=vec4(color,(1.-.85*glare)*(1.-exp(-max(0.,density)*power*path)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const jets=new InstancedMesh(new CylinderGeometry(1,1,1,24,1,false),material,34)
  const matrix=new Matrix4()
  let index=1
  for(const [count,r,rim] of boosterRings){
    for(let i=0;i<count;i++){
      const a=i*Math.PI*2/count
      const lip=rim*.622/.65
      jets.setMatrixAt(index++,matrix.makeScale(lip,1,lip).setPosition(r*Math.sin(a),0,r*Math.cos(a)))
    }
  }
  jets.name='Super Heavy · Raptor exhaust'
  jets.boundingSphere=new Sphere(new Vector3(0,-63,0),86)
  jets.renderOrder=7
  jets.visible=false
  scene.add(jets)

  return (t:number,mission:Mission)=>{
    jets.visible=!mission.shipReturn&&mission.engines>0&&mission.thrust>0
    if(!jets.visible)return
    jets.position.copy(mission.position)
    jets.quaternion.copy(mission.attitude)
    jets.count=mission.engines+1
    boosterGimbalPose(mission.boosterGimbal,gimbal.value)
    time.value=mission.orbital?mission.clock:t
    expansion.value=plumeExpansion(mission.altitude)
    block4.value=mission.vehicle.id==='V4'?1:0
    const thrust=Math.min(1,mission.thrust/mission.vehicle.thrustMN)
    const active=33*thrust
    // During staggered ignition the innermost rings fill first. On descent
    // spread thrust over the active engines so the final three stay bright.
    if(mission.mode==='count')ignitionLevels(mission.clock,rings.value)
    else rings.value.setScalar(Math.min(1,active/mission.engines))
    const rim=1.44+1.3*smooth(3,6,active)+1.53*smooth(13,19,active)
    const burn=Math.sqrt(thrust)
    wake.value.set(rim,13+(69+12*block4.value)*burn*(1+.2*expansion.value),burn)
  }
}
