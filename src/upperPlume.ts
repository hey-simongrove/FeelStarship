import {
  AdditiveBlending, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, DoubleSide,
  ShaderMaterial, Sphere, Texture, Vector3,
} from 'three'
import { gimbalEngines } from './recovery'
import { PI, TAU, polar, lathe } from './shipParts'

/** Six volumes in upper-stage coordinates. The mesh bounds each exhaust jet;
 * its surface is never drawn as the visible edge of the flame. */
export function createUpperPlume(ship: Group, textures: Record<string, Texture>) {
  const clock = { value: 0 }, rarefaction = { value: 0 }, start = { value: 1 }
  const fading={value:-1}, ember={value:0}
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { clock, rarefaction, start, fading, ember, flowNoise: { value: textures.fields } },
    vertexShader: `
      uniform float clock, rarefaction, start, fading, ember;
      varying float afterglow;
      varying vec3 entrance, ray;
      varying vec4 shape;
      void main(){
        float id = float(gl_InstanceID);
        float vacuum = step(2.5,id);
        afterglow = id==fading ? ember : 0.;
        float phase = id * 2.39996;
        float power = smoothstep(-.19, .8, start - .15 * vacuum);
        float throat = mix(.622, 1.122, vacuum);
        float lengthM = mix(29., 37., vacuum) * (1. + .46 * rarefaction)
                      * (.16 + .84 * power) * (1. + .021 * sin(phase + clock * 14.));
        if(afterglow>0.) lengthM *= .14 * afterglow;
        float growth = (2.05 + .57 * vacuum + 6.8 * rarefaction) * (.4 + .6 * power);
        if(afterglow>0.) growth *= .25;
        float z = (.5 - position.y) * lengthM;
        float slope = growth / lengthM;
        shape = vec4(throat, slope, lengthM, phase);

        // Axial coordinates (x, z, -y) keep the exit plane at depth zero.
        entrance = vec3(position.xz * (throat + slope*z), z);
        vec3 local = vec3(entrance.x, -z, entrance.y);
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(local, 1.);
        vec3 sight = transpose(mat3(modelViewMatrix)) * mv.xyz;
        ray = vec3(sight.x, sight.z, -sight.y);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float clock, rarefaction;
      varying float afterglow;
      uniform sampler2D flowNoise;
      varying vec3 entrance, ray;
      varying vec4 shape;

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

      void main() {
        vec3 D = normalize(ray);
        float span = pathLength(entrance, D);
        if(span <= .0001) discard;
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
          vec3 p = entrance + D * (span*(u + bias*u*(1.-u)));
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
          float cell = cos(shock);
          float barrel = .68 + .11*cell*(1.-age) + noise*(.08+.32*age);
          float shear = r / max(.32,barrel);
          float core = exp(-2.8*shear*shear);
          float skirt = exp(-2.95*r*r) * (.39+.41*noise);
          float edge = 1.-smoothstep(.58,.985,length(crossFlow));
          float fade = (1.-smoothstep(.38,.99,reach))*(1.-smoothstep(.84,1.,age));
          float diamond = pow(max(0.,cos(shock+shear*2.92)),7.) * exp(-3.8*age);

          // Cool methane at the lip, an incandescent shock train, then the
          // oxidized orange mixing layer and diffuse violet vacuum exhaust.
          vec3 lip = vec3(.38,1.02,3.78);
          vec3 hot = mix(lip,vec3(5.6,4.65,3.21),smoothstep(.008,.11,reach));
          vec3 ember = mix(vec3(3.17,.54,.054),vec3(1.27,.077,.011),smoothstep(.26,.81,reach));
          vec3 violet = mix(vec3(.56,.82,2.57),vec3(.69,.21,1.14),smoothstep(.07,.73,reach));
          vec3 gas = mix(ember,violet,rarefaction*(.45+.55*smoothstep(.12,.44,reach)));
          vec3 emission = mix(hot,gas,smoothstep(.11,.50,reach+.14*r));
          emission += vec3(3.4,3.6,4.1)*diamond;
          float mass = (core+skirt) * edge * fade * (1.+.53*noise) * dx/radius;
          mass *= exp(-1.45*age) * (1.+.33*diamond);
          density += mass;
          light += emission*mass;
        }

        if(density < .001) discard;
        gl_FragColor = vec4(light/density, .93*(1.-exp(-density*1.17)));
        if(afterglow>0.) gl_FragColor *= vec4(1.3,.24,.035,afterglow);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })

  const jets = new InstancedMesh(new CylinderGeometry(1, 1, 1, 32, 1, false), material, 6)
  jets.name = 'Starship · Raptor 3 / RVac exhaust'
  const matrix = new Matrix4()
  for (let i = 0; i < 3; i++) {
    const a = i * TAU / 3
    // Match the repeated SL + RVac assembly in raptors.ts, down to the lip offsets.
    jets.setMatrixAt(i, matrix.makeTranslation(...polar(a, .89, .05)))
    jets.setMatrixAt(i+3, matrix.makeTranslation(...polar(a + PI/3, 2.87, .03)))
  }
  // Vertex expansion extends far beyond the unit cylinder's CPU-side bounds.
  jets.boundingSphere = new Sphere(new Vector3(0, -27, 0), 34)
  jets.visible = false
  jets.renderOrder = 7
  ship.add(jets)

  const heating={value:0}
  const plasma=new Mesh(lathe([[14,-46],[9,-12],[6,0],[5.2,35],[4.5,42],[2.6,49],[.1,52.6]],64),
    new ShaderMaterial({
      uniforms:{clock,heating,flow:{value:textures.fields}},transparent:true,depthWrite:false,
      side:DoubleSide,forceSinglePass:true,blending:AdditiveBlending,
      vertexShader:`
        varying vec3 local;
        varying float rim;
        void main(){
          local=position;
          vec4 mv=modelViewMatrix*vec4(position,1.);
          rim=pow(1.-abs(dot(normalize(normalMatrix*normal),normalize(mv.xyz))),1.7);
          gl_Position=projectionMatrix*mv;
        }`,
      fragmentShader:`
        uniform sampler2D flow;
        uniform float clock,heating;
        varying vec3 local;
        varying float rim;
        void main(){
          vec2 st=vec2(atan(local.x,local.z)*1.6,local.y*.032+clock*2.1);
          float streak=texture2D(flow,st).r+.52*texture2D(flow,st*2.7).g;
          float belly=smoothstep(-3.,3.,local.z);
          float strength=smoothstep(-46.,8.,local.y)*(.2+.8*belly)*(.35+rim);
          vec3 fire=mix(vec3(.73,.06,1.2),vec3(3.5,.54,.035),smoothstep(-18.,37.,local.y+12.*streak));
          gl_FragColor=vec4(fire,heating*strength*smoothstep(.26,1.14,streak));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }))
  plasma.name='Windward plasma sheath'
  ship.add(plasma)
  let ignition=0,previous=0,cutoff=-1
  return function update(time:number,count:number,altitude:number,gimbal:number,entry:number){
    clock.value=time
    heating.value=entry
    plasma.visible=entry>0
    if(count&&!previous)ignition=time
    if(count!==previous){
      cutoff=previous<=3&&previous===count+1?time:-1
      previous=count
    }
    ember.value=Math.max(0,1-(time-cutoff)/.2)
    fading.value=ember.value?count:-1
    jets.count=count+Number(ember.value>0)
    jets.visible=jets.count>0
    if(!jets.visible)return
    gimbalEngines(jets,gimbal)
    start.value=Math.min(1,Math.max(0,time-ignition)/.28)
    rarefaction.value=1-Math.exp(-Math.max(0,altitude-1300)/7600)
  }
}
