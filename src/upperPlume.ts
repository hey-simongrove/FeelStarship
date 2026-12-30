import {
  AdditiveBlending, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4,
  Quaternion, ShaderMaterial, Sphere, Texture, Vector3,
} from 'three'
import type { Mission } from './flight'
import { events } from './orbit'
import { conePath, plumeExpansion } from './plume'
import { gimbalEngines } from './recovery'
import { upperMounts } from './raptors'
import { smooth } from './terrain'
import { V3, type Vehicle } from './vehicle'

/** Exhaust volumes in upper-stage coordinates. The mesh bounds each exhaust jet;
 * its surface is never drawn as the visible edge of the flame. */
export function createUpperPlume(ship: Group, textures: Record<string, Texture>, vehicle:Vehicle=V3) {
  const clock = { value: 0 }, rarefaction = { value: 0 }, start = { value: 1 }
  const fading={value:-1}, ember={value:0}, impingement={value:0},gap={value:0}
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,side:DoubleSide,forceSinglePass:true,
    uniforms: { clock, rarefaction, start, fading, ember, impingement,gap,flowNoise: { value: textures.fields } },
    vertexShader: `
      uniform float clock, rarefaction, start, fading, ember, impingement, gap;
      varying float afterglow;
      varying vec3 entrance, ray;
      varying vec4 shape;
      void main(){
        float id = float(gl_InstanceID);
        bool vent=instanceMatrix[1].y<.5;
        float vacuum = step(2.5,id);
        afterglow = id==fading ? ember : 0.;
        float phase = id * 2.39996;
        float power = smoothstep(-.19, .8, start - .15 * vacuum);
        float throat = mix(${vehicle.id==='V4'?'.632':'.622'}, 1.122, vacuum);
        float lengthM = mix(29., 37., vacuum) * (1. + .63 * rarefaction)
                      * (.16 + .84 * power) * (1. + .021 * sin(phase + clock * 14.));
        if(afterglow>0.) lengthM *= .14 * afterglow;
        // The smaller SL bell leaves more expansion to take place outside it.
        float growth = (2.05 + .57 * vacuum + (21.-3.*vacuum)*rarefaction) * (.4 + .6 * power);
        if(afterglow>0.) growth *= .25;
        float slope = growth / lengthM;
        if(vent){
          phase=-1.-phase;
          throat=.73;
          slope=.34;
          lengthM=(16.+4.*sin(phase+clock*6.))*(.3+.7*impingement);
        }else lengthM=mix(lengthM,min(lengthM,gap),impingement);
        float z = (.5 - position.y) * lengthM;
        shape = vec4(throat, slope, lengthM, phase);

        // Axial coordinates (x, z, -y) keep the exit plane at depth zero.
        entrance = vec3(position.xz * (throat + slope*z), z);
        vec3 local = vec3(entrance.x, -z, entrance.y);
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(local, 1.);
        vec3 sight = transpose(mat3(modelViewMatrix*instanceMatrix)) * mv.xyz;
        ray = vec3(sight.x, sight.z, -sight.y);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float clock, rarefaction, impingement;
      varying float afterglow;
      uniform sampler2D flowNoise;
      varying vec3 entrance, ray;
      varying vec4 shape;

      ${conePath}

      void main() {
        // The engine-array camera can be inside several expanding jets.
        // Integrate the visible chord once, starting at the eye in that case.
        vec3 eye=entrance-ray;
        bool inside=eye.z>=0.&&eye.z<=shape.z&&length(eye.xy)<shape.x+shape.y*eye.z;
        if(inside==gl_FrontFacing)discard;
        vec3 entry=inside?eye:entrance;
        vec3 D = normalize(ray);
        float span = inside?length(ray):pathLength(entry,D);
        if(span <= .0001) discard;
        if(shape.w<0.){
          // Exhaust deflected by the tank dome escapes between the fork
          // joints. The fan expands and loses momentum as the gap opens.
          vec3 p=entry+D*span*.5;
          float age=p.z/shape.z;
          vec2 uv=p.xy/(shape.x+p.z*shape.y);
          vec3 n=texture2D(flowNoise,vec2(uv.x*.4+shape.w,p.z*.07-clock*2.)).rgb-.5;
          float r=length(uv+age*n.gb);
          float emission=exp(-2.9*r*r)*(1.-smoothstep(.14,.99,age+.42*n.r));
          vec3 color=mix(vec3(6.,4.6,3.4),vec3(1.7,.36,.26),smoothstep(.01,.71,age+.35*r));
          gl_FragColor=vec4(color,impingement*emission*min(1.,span*.74));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }
        float ds = span * .125;
        vec3 light = vec3(0.);
        float density = 0.;
        float phase = shape.w;
        float t = clock * (1. + .026 * sin(phase));
        float advect = t * 2.25 + phase;
        float shockRate = 1.95 / (shape.x * (1. + .52 * rarefaction));

        for(int i=0; i<8; ++i){
          // A shorter first interval resolves the lip in near-axial views.
          float u = (float(i)+.5)*.125;
          float bias = clamp(-D.z,-1.,1.)*.78;
          vec3 p = entry + D * (span*(u + bias*u*(1.-u)));
          float dx = ds * (1.+bias*(1.-2.*u));
          float age = clamp(p.z/shape.z,0.,1.);
          float radius = shape.x + shape.y*p.z;
          vec2 crossFlow = p.xy / radius;
          vec2 uv = vec2(dot(crossFlow,vec2(.28,.16)) + phase, .071*p.z-advect);
          vec3 roll = texture2D(flowNoise,uv).rgb - .5;
          vec2 fine = texture2D(flowNoise,vec2(dot(p.xy,vec2(-.29,.49)),
                            .245*p.z-advect*1.73)+roll.rg*.26).rg-.5;
          float noise = roll.r + .37*roll.b + .49*fine.r;
          float reach = age + (.04 + age*.42)*noise;
          vec2 axis = crossFlow + (.018+.42*age)*(roll.gb + fine*.35);
          float r = length(axis);
          float shock = shockRate*p.z/(1.+.39*age) + .22*sin(phase+clock*12.) + noise*.62;
          float cell = cos(shock)*(1.-rarefaction);
          float barrel = .68 + .11*cell*(1.-age) + noise*(.08+.32*age);
          float shear = r / max(.32,barrel);
          float core = exp(-2.8*shear*shear);
          float skirt = exp(-2.95*r*r) * (.39+.41*noise);
          float edge = 1.-smoothstep(.58,.985,length(crossFlow));
          float fade = (1.-smoothstep(.38,.99,reach))*(1.-smoothstep(.84,1.,age));
          float diamond = pow(max(0.,cos(shock+shear*2.92)),7.) * exp(-3.8*age)*(1.-rarefaction);

          // Cool methane at the lip, an incandescent shock train, then the
          // oxidized orange mixing layer and diffuse violet vacuum exhaust.
          vec3 lip = vec3(.38,1.02,3.78);
          vec3 hot = mix(lip,vec3(5.6,4.65,3.21),smoothstep(.008,.11,reach));
          vec3 ember = mix(vec3(3.17,.54,.054),vec3(1.27,.077,.011),smoothstep(.26,.81,reach));
          vec3 violet = mix(vec3(.78,1.29,2.92),vec3(.94,.47,1.18),smoothstep(.03,.69,reach));
          vec3 gas = mix(ember,violet,rarefaction);
          vec3 emission = mix(hot,gas,smoothstep(.08,.48,reach+.14*r+rarefaction*age));
          emission += vec3(3.4,3.6,4.1)*diamond;
          float mass = (core+skirt) * edge * fade * (1.+.53*noise) * dx/radius;
          // Rarefied gas spreads over a growing cross-section. Keep the
          // bright inner flow, then thin into a translucent, striated fan.
          float sheet=r-.66+.086*noise;
          mass*=mix(1.,(.82+.71*exp(-102.*sheet*sheet))/(1.+.25*p.z),rarefaction);
          mass *= exp(-1.45*age) * (1.+.33*diamond);
          density += mass;
          light += emission*mass;
        }

        if(density < .001) discard;
        gl_FragColor = vec4(light/density, .93*(1.-exp(-density*1.17)));
        if(inside)gl_FragColor.a*=.23;
        if(afterglow>0.) gl_FragColor *= vec4(1.3,.24,.035,afterglow);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })

  const jets = new InstancedMesh(new CylinderGeometry(1, 1, 1, 32, 1, false), material, vehicle.upperEngines)
  jets.name = 'Starship '+vehicle.id+' / sea level + RVac exhaust'
  const matrix = new Matrix4()
  const {sea,vacuum}=upperMounts(vehicle)
  sea.concat(vacuum).forEach((mount,i)=>jets.setMatrixAt(i,matrix.copyPosition(mount)))
  // Vertex expansion extends far beyond the unit cylinder's CPU-side bounds.
  jets.boundingSphere = new Sphere(new Vector3(0, -34, 0), 44)
  jets.visible = false
  jets.renderOrder = 7
  const vents=new InstancedMesh(jets.geometry,material,20)
  vents.name='Hot stage / deflected exhaust'
  const out=new Matrix4().makeRotationX(-Math.PI/2+.13)
  for(let i=0;i<vents.count;i++){
    const a=(i+.5)*Math.PI/10
    vents.setMatrixAt(i,matrix.makeRotationY(a).multiply(out).setPosition(3.75*Math.sin(a),0,3.75*Math.cos(a)))
  }
  vents.boundingSphere=new Sphere(new Vector3(),26)
  vents.visible=false
  vents.renderOrder=7
  ship.add(vents,jets)

  const inverse=new Quaternion()
  let ignition=0,previous=0,cutoff=-Infinity
  return function update(time:number,count:number,altitude:number,gimbal:number,mission?:Mission){
    if(mission?.orbital){
      // Use burn-relative time, including during pauses, reverse seeks and
      // skips that cross an entire burn between rendered frames.
      time=mission.clock
      const e=events
      ignition=time>=e.landing?e.landing:time>=e.deorbit?e.deorbit:time>=e.insertion?e.insertion:e.stage
      cutoff=time>=e.landing+17?e.landing+17:time>=e.landing+10?e.landing+10:-Infinity
      previous=0
    }else{
      if(time<cutoff||time<ignition||mission?.mode==='idle'){
        previous=ignition=0
        cutoff=-Infinity
      }
      if(count&&!previous)ignition=time
      if(count!==previous)cutoff=previous<=3&&previous===count+1?time:-Infinity
      previous=count
    }
    clock.value=time-ignition
    impingement.value=gap.value=0
    vents.visible=false
    ember.value=Math.max(0,1-(time-cutoff)/.2)
    fading.value=ember.value?count:-1
    jets.count=count+Number(ember.value>0)
    jets.visible=jets.count>0
    if(!jets.visible){start.value=rarefaction.value=0;return}
    gimbalEngines(jets,gimbal)
    start.value=Math.min(1,Math.max(0,time-ignition)/.28)
    rarefaction.value=plumeExpansion(altitude)
    if(mission?.mode==='flight'&&count===vehicle.upperEngines&&mission.stageTime<3){
      inverse.copy(mission.upperAttitude).invert()
      vents.position.set(0,vehicle.boosterHeight-2.32,0).applyQuaternion(mission.attitude)
        .add(mission.position).sub(mission.upper).applyQuaternion(inverse)
      vents.quaternion.copy(inverse).multiply(mission.attitude)
      const {x,y,z}=vents.position
      gap.value=Math.max(1,.94-y)
      impingement.value=smooth(0,.16,mission.stageTime)*(1-smooth(2,12,Math.hypot(x,z)))*(1-smooth(4,21,gap.value))
      vents.visible=impingement.value>.001
    }
  }
}
