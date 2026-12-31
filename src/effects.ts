import { AdditiveBlending, Color, CylinderGeometry, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, PointLight, Scene, ShaderMaterial, Texture, Vector3 } from 'three'
import type { Mission } from './flight'
import { V3, type Vehicle } from './vehicle'
import { createBoosterPlume } from './plume'
import { purgePort } from './airframe'
import { soundAt } from './atmosphere'
import { seeded } from './textures'
import { lightDirection, spaceLight } from './earth'
import { events } from './orbit'
import { bayHeight } from './payload'
import { BEARING_HEIGHT, DEG } from './recovery'
import { smooth, terrainHeight } from './terrain'
import { armPivot, type LampHalo } from './tower'

export function launchEffects(scene: Scene, tex:Record<string,Texture>,towerLamps:readonly LampHalo[],vehicle:Vehicle=V3){
  const night={value:0}, glow={value:0}
  const updateJets=createBoosterPlume(scene,tex.fields)
  const mat=new Matrix4()
  const fireLight=new PointLight(0xff8a32,0,450,2)
  const armLight=new PointLight(0xffe3bd,0,26,2)
  const workLight=new PointLight(0xe3efff,0,29,2)
  scene.add(fireLight,armLight,workLight)

  const COUNT=1800
  const seeds=seeded(1123)
  const seed=Array.from({length:COUNT},()=>[seeds(),seeds(),seeds(),seeds(),seeds()])
  const smokeGeo=new PlaneGeometry()
  const props=new InstancedBufferAttribute(new Float32Array(COUNT*4),4).setUsage(DynamicDrawUsage)
  smokeGeo.setAttribute('parameters',props)
  const smoke=new InstancedMesh(smokeGeo,new ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{sprite:{value:tex.smoke},sunDir:{value:lightDirection},night,glow},
    vertexShader:`attribute vec4 parameters;varying vec4 data;varying vec2 vUV;
      uniform vec3 sunDir; varying vec2 light;
      void main(){
        float a=parameters.x;
        vec3 p=instanceMatrix[3].xyz;
        vec4 q=modelViewMatrix*vec4(p,1.);
        q.xy+=position.xy*instanceMatrix[0][0];
        gl_Position=projectionMatrix*q;
        vUV=mat2(cos(a),-sin(a),sin(a),cos(a))*(uv-.5)+.5;
        data=vec4(parameters.yzw,uv.y);
        vec3 viewSun=mat3(viewMatrix)*sunDir;
        light.x=dot(uv-.5,viewSun.xy)+.34*viewSun.z;
        light.y=step(parameters.w,-.01);
        if(parameters.w>=2.){
          light.y=smoothstep(5.,85.,p.y);
          data.x*=smoothstep(0.,.32*instanceMatrix[0][0],-q.z);
        }
      }`,
    fragmentShader:`uniform sampler2D sprite;uniform float night,glow;
      varying vec4 data;varying vec2 vUV,light;
      void main(){
        vec4 s=texture2D(sprite,vUV);
        // Launch steam uses a separate density profile and receives cool
        // skylight in the folds, direct sun on the crowns and fire below.
        if(data.z>=2.){
          if(s.g<.007)discard;
          float lit=smoothstep(.04,.64,light.x+1.1*(data.w-.5)+s.b-.68+.23*light.y);
          // Match the floodlit volume in the monitors and on non-HDR devices.
          vec3 shadow=mix(vec3(.16,.27,.41),vec3(.18,.23,.31),night);
          vec3 crown=mix(vec3(1.36,1.32,1.27),vec3(.77,.82,.88),night);
          vec3 steam=mix(shadow,crown,lit)*s.b;
          steam=mix(steam,steam*vec3(.95,.74,.53),data.z-2.);
          steam+=vec3(1.9,.74,.19)*glow*data.y*(1.36-data.w);
          gl_FragColor=vec4(steam,s.g*data.x);
        }else{
          if(s.a<.007)discard;
          float shade=clamp(.84+light.x+.35*(data.w-.5),.21,1.53);
          vec3 sun=mix(vec3(1.,.984,.949),vec3(.46,.55,.7),night);
          sun=mix(sun,sun*vec3(.714,.535,.338),max(0.,data.z));
          vec3 c=sun*shade*pow(s.r,2.55);
          c+=night*vec3(.59,.49,.32)*data.y*s.r;
          c+=vec3(3.15,1.33,.29)*data.y*glow*(1.45-data.w);
          // Vapor crosses the work lights while the denser, ground-hugging
          // exhaust cloud receives most of its illumination from underneath.
          c+=light.y*s.r*mix(vec3(1.05,1.11,1.22),vec3(.88,.94,1.14),night)
            *(.39+shade*.66)*(1.-.25*s.a);
          gl_FragColor=vec4(c,s.a*data.x);
        }
        #include <colorspace_fragment>
      }`
  }),COUNT)
  smoke.renderOrder=5
  smoke.instanceMatrix.setUsage(DynamicDrawUsage)
  smoke.frustumCulled=false
  scene.add(smoke)
  // Stratify the two outlet streams in time so no random gap can detach
  // the cloud from the lip. The rest of the pool is shared by spray and dust.
  const groundVents=104,perOutlet=112
  const outward=new Vector3(Math.sin(purgePort.azimuth),0,Math.cos(purgePort.azimuth))
  const opposite=outward.clone();opposite.x*=-1
  const collar=new Vector3(),nozzle=new Vector3(),direction=new Vector3(),oppositeDirection=new Vector3()
  function vapour(t:number, mission:Mission,n:number){
    const mode=mission.mode
    const block4=mission.vehicle.id==='V4'
    const outlets=block4?4:2,ventCount=groundVents+outlets*perOutlet
    const firing=mode==='flight'||mode==='count'
    const returning=mode==='return'||mode==='caught'||mission.orbitalFlight&&mission.shipReturn
    const launchTime=mission.clock+2.5
    const spray=mission.wet>.01||(firing&&launchTime>0&&launchTime<26)||(returning&&mission.body.y<125&&mission.caughtTime<10)
    const sprayEnd=ventCount+(block4?224:196)
    const skirtEnd=sprayEnd+144,frontEnd=skirtEnd+240
    // In V4 the extra two gas streams and 80 eight-lobe steam banks
    // use the full 1,800 slots at ignition, still in a single draw.
    const size=!spray?ventCount:returning?(block4?COUNT:1600):firing&&launchTime>0?frontEnd+(block4?80:60)*8:sprayEnd
    const padLight=1-smooth(30,155,mission.altitude)
    direction.copy(outward).applyQuaternion(mission.orientation)
    oppositeDirection.copy(opposite).applyQuaternion(mission.orientation)
    let total=0,first=0
    for(let i=0;i<size;i++){
      const [a,b,c,d,e]=seed[i]
      let x=0,y=0,z=0,r=1,alpha=0,dust=0,age=0
      if(i<ventCount){
        const outlet=i>=groundVents
        const tank=!outlet&&i%2===0
        const purge=mode==='caught'
        const supply=mode==='count'||purge
        if(!tank&&((purge&&mission.caughtTime>8)||(!supply&&mode!=='idle')))continue
        const force=supply?1:.75
        if(outlet){
          // Anchor the jets to their moving stage. The V4 service arm
          // vents at the pad only, never on a returning booster.
          const port=(i-groundVents)%outlets
          const upper=port===0,top=port===2,sqd=port===3
          if(purge&&(sqd||upper!==mission.shipReturn))continue
          const phase=(Math.floor((i-groundVents)/outlets)/perOutlet+t*(upper?.132:top?.127:sqd?.163:.114))%1
          age=phase*(.39+.61*phase)
          const jet=1-Math.exp(-12*age),wind=age*force*smooth(0,.17,age)
          const eddy=age*9+(upper?1:4)+t*.57
          if(sqd)nozzle.set(-3.5*jet,108,-4.9)
          else {
            nozzle.copy(top?opposite:outward).multiplyScalar(purgePort.radius)
            nozzle.y=upper?purgePort.ship:top?purgePort.topV4:block4?purgePort.boosterV4:purgePort.booster
            nozzle.applyQuaternion(mission.orientation).add(upper?mission.upper:mission.position)
            nozzle.addScaledVector(top?oppositeDirection:direction,3.5*jet)
          }
          x=nozzle.x+wind*(6+8*(d-.5)+2.6*Math.cos(eddy))
          y=nozzle.y+wind*(4.2*Math.sin(eddy*.68)+6.8*(e-.5)+age*10*b)-jet*.47
          z=nozzle.z+wind*((upper?26:34)+15*b+3*Math.sin(eddy))
          r=.48+jet*1.47+wind*(10+15*e)
          alpha=(1-age)**1.55*(supply?.55:.27+.11*n)*(.76+.38*c)
          if(sqd)alpha*=.7
          dust=-1
        }else{
          age=(a+t*(.09+b*.053))%1
          x=(tank?(block4?-125:-106):3.18)+(d-.5)*(1+age*11)+age*5
          y=(tank?2:4)+age*age*(b*14+1)+Math.sin(age*13+e*4)*age*5
          z=(tank?(block4?-48:-42):3)+age*(19+23*b)*force+age*4*Math.sin(age*6+d*9)
          r=(1.35+age*(10+15*e))*(tank?.84:force)
          alpha=(1-age)**1.18*(tank?.48:supply?.93:.21+n*.94)
        }
        if(purge&&!tank)alpha*=(1-smooth(4,8,mission.caughtTime))*smooth(0,.15,mission.caughtTime)
      }else if(i<sprayEnd){
        if(!mission.water||mission.wet<.01)continue
        age=(a+t*(.81+b*.21))%1
        x=(c-.5)*(block4?64:48);y=-1+age*(4+5*e)-age*age*5
        z=(i%2?1:-1)*((block4?7:6.5)-age*6)
        r=2+age*5
        alpha=mission.wet*(1-age)*.56
      }else if(returning){
        if(mission.body.y>125)continue
        age=(a+t*.18)%1
        alpha=(1-smooth(39,125,mission.body.y))*.45*(1-smooth(0,7,mission.caughtTime))
        const distance=(1-Math.exp(-age*4.54))*(143+b*133)*(i%6===0?.35:1)
        const roll=age*9+e*5
        const w=Math.min(1,age*6)
        x=(i%2?1:-1)*(distance+Math.sin(roll)*w*11)
        z=(c-.5)*(8+85*w)+age*16
        y=-3+smooth(8,33,distance)*6+w*(3+Math.sin(roll*1.2)*6.4)+age**1.17*(8+d*68)
        r=(6+Math.sqrt(age)*(23+40*e))*1.29
        x=x*.46+mission.body.x;z+=mission.body.z;r*=.72;y*=.58
        alpha*=(1-smooth(.54,1,age))
        dust=d<.2?1:0
      }else{
        if(!firing||launchTime<=0)continue
        dust=2
        if(i<skirtEnd){
          // Steam curls up around the skirt. Stop feeding it as the jet
          // clears the deck, leaving the last eddies to rise on their own.
          const life=2.6+1.4*e
          age=((i-sprayEnd)/144+launchTime/life)%1
          const born=launchTime-age*life
          if(born<=0||born>5)continue
          // Steam vents preferentially along the two trench lips. Shear
          // the upper part downwind, breaking the ring into rising tongues.
          const angle=6.283*a+age*(b-.5)*2
          const surge=.5+.5*Math.cos(angle*3.0+born*.9)
          const radius=5+age*(9+19*c)+3*Math.sin(age*5)
          x=radius*Math.cos(angle)
          z=radius*Math.sin(angle)+age*age*15
          y=7+age*(18+26*d+30*surge)
          r=8+age*(13+16*b)
          alpha=(.17+.32*surge)*smooth(0,.055,age)*smooth(0,.8,born)*(1-smooth(2.5,5,born))*(1-smooth(.46,1,age))
        }else if(i<frontEnd){
          // A low, dusty front spreads radially beyond the trench.
          const life=7+e*5
          age=(a+launchTime/life)%1
          const born=launchTime-age*life
          if(born<=0||born>10.5)continue
          const distance=(1-Math.exp(-age*5))*(90+170*d)
          x=distance*Math.cos(b*6.283)
          z=distance*Math.sin(b*6.283)*.68+age*20
          y=3+Math.sqrt(age)*(4+25*c)
          r=13+Math.sqrt(age)*(44+37*e)
          alpha=.73*smooth(0,.035,age)*smooth(0,.55,born)*(1-smooth(5,10.5,born))*(1-smooth(.5,1,age))
          dust+=.94*(1-c)
        }else{
          // Each trench exit drives successive banks of rising steam.
          // Share a trajectory across lobes so their silhouettes roll together.
          const bank=Math.floor((i-frontEnd)/8)
          const [speed,height,offset,phase,scale]=seed[bank]
          const born=Math.floor(bank/2)*(block4?.24:.32)+phase*.19
          const seconds=launchTime-born
          if(seconds<=0)continue
          age=seconds/(12+4*scale)
          // Each V4 bank leaves the water-cooled trench at 75–105 m/s,
          // slowing as it entrains air until it has spread 200–340 m.
          const run=block4?200+140*speed:94+136*speed
          const spread=1-Math.exp(-seconds*(block4?(75+30*speed)/run:.49))
          const lift=(1-Math.exp(-seconds*.86))**2
          const roll=(2.1+1.4*c)*Math.log1p(.54*seconds)+a*6.283
          const width=spread*(20+17*scale)
          const side=bank%2?1:-1
          x=side*(spread*run+width*Math.cos(roll))
          z=spread*((offset-.38)*102+side*(block4?20:44))+width*(b-.5)*1.89+seconds*2.6
          y=4+lift*(28+81*height)+18*(1-Math.exp(-seconds*.21))+width*Math.sin(roll)*.73
          r=block4?6+spread*(31+31*d):10+spread*(31+48*d)+age*14
          alpha=.96*smooth(0,.52,seconds)*(1-smooth(4,9.6,born))*(1-smooth(.43,1,age))
        }
      }
      if(alpha<.006)continue
      const illumination=Math.exp(-.019*Math.sqrt(x*x+z*z+y*y))*(dust>=2?padLight:1)
      mat.makeScale(r,r,r).setPosition(x,y,z)
      if(dust<2)first++
      smoke.setMatrixAt(total,mat)
      props.setXYZW(total++,a*6+age*(c-.5)*3,alpha,illumination,dust)
    }
    // Moist coastal air can briefly condense behind the forward shoulders
    // and grid fins. Advect individual lobes aft through a thin expanding
    // shell. This is a humidity-dependent cue, separate from the Max Q time.
    if(mission.orbitalFlight&&!mission.separated&&mission.track.alt<14000){
      const mach=mission.track.speed/soundAt(mission.track.alt)
      const amount=smooth(.89,1.045,mach)*(1-smooth(1.08,1.36,mach))
      if(amount>0)for(let i=0;i<520;i++){
        const [a,b,c,d,e]=seed[i]
        const forward=i<354
        const phase=(a+mission.clock*(.95+b*.41))%1
        const arc=c*Math.PI*2
        const trail=phase*(forward?17:11)
        const radius=4.84+.59*trail+1.16*(e-.5)
        collar.set(Math.cos(arc)*radius,(forward?mission.vehicle.shipHeight-14:-13)-trail+d*1.63,Math.sin(arc)*radius)
          .applyQuaternion(mission.upperAttitude).add(mission.upper)
        const size=(2.38+phase*7.1)*(1+b*.4)
        const alpha=amount*(forward?.145:.071)*smooth(0,.16,phase)*(1-smooth(.27,1,phase))
        smoke.setMatrixAt(total,mat.makeScale(size,size,size).setPosition(collar))
        props.setXYZW(total++,arc+b+phase*.6,alpha,0,-1)
        first++
      }
    }
    smoke.count=total
    smoke.instanceMatrix.needsUpdate=props.needsUpdate=true
    if(total>first)return {smoke,first,elapsed:launchTime,power:glow.value*padLight,nozzleY:mission.position.y}
  }

  // Keep the diffraction patterns on the actual lenses, even in close-ups.
  const lamps=[...towerLamps]
  for(const s of [-1,1]){
    lamps.push([54,terrainHeight(54,s*94,vehicle)+5,s*93.6,26,0xe1f3ff])
    for(const x of [-54,54])lamps.push([x,9.82,s*39,9,0xffecc4])
  }
  for(let i=0;i<44;i++)lamps.push([-260-seeds()*1120,5,(seeds()-.5)*1540,6+seeds()*9,i%2?0xfcb46d:0xcceaff])
  const halos=new InstancedMesh(new PlaneGeometry(),new ShaderMaterial({
    transparent:true,depthWrite:false,blending:AdditiveBlending,uniforms:{night,glow},
    vertexShader:`varying vec2 p;varying vec3 c; varying float isFire;
    void main(){
      p=uv-.5;c=instanceColor;
      isFire=step(float(gl_InstanceID),.5);
      vec4 q=modelViewMatrix*vec4(instanceMatrix[3].xyz,1.);
      if(isFire>.5)c*=smoothstep(0.,24.,-q.z);
      q.xy+=position.xy*instanceMatrix[0][0];gl_Position=projectionMatrix*q;
    }`,
    fragmentShader:`varying vec2 p;varying vec3 c; varying float isFire;uniform float night,glow;
    void main(){
      float d=length(p);
      float pixel=max(.0001,fwidth(p.x));
      float h=exp(-d*9.)*.17+exp(-d*33.)*.89+exp(-d*127.)*6.;
      // Soft falloff all the way to the rim keeps the sprite's square
      // bounds invisible. A faint six-point diffraction pattern surrounds it.
      float spoke=abs(sin(3.*atan(p.y,p.x+.00001)+.21))*d;
      h+=exp(-spoke/(.0025+pixel*.9)-d*11.)*.41;
      h*=1.-smoothstep(.28,.496,d);
      gl_FragColor=vec4(c,mix(h*night*1.65,glow*exp(-d*11.8)*(1.-smoothstep(.28,.492,d)),isFire));
    }`
  }),lamps.length+1)
  const col=new Color()
  halos.setColorAt(0,col.setRGB(1.34,.42,.082))
  lamps.forEach(([x,y,z,r,c],i)=>{
    halos.setMatrixAt(i+1,mat.makeScale(r,r,r).setPosition(x,y,z))
    halos.setColorAt(i+1,col.set(c))
  })
  halos.frustumCulled=false
  halos.renderOrder=8
  scene.add(halos)
  // Evaluate distance from each view ray to the axis of the light cone.
  // Keep the caps: viewed from the bunker, rays enter through the wide
  // end before reaching the bright core. An open cone cuts a hole there.
  const beamData='varying vec3 rayPoint,source,axis; varying float extent;'
  const beams=new InstancedMesh(new CylinderGeometry(.4,14,1,24),new ShaderMaterial({
    blending:AdditiveBlending,transparent:true,depthWrite:false,uniforms:{night},
    vertexShader:beamData+`
    void main(){
      mat4 m=modelViewMatrix*instanceMatrix;
      source=(m*vec4(0.,.5,0.,1.)).xyz;
      extent=length(m[1].xyz);
      axis=-m[1].xyz/extent;
      rayPoint=(m*vec4(position,1.)).xyz;
      gl_Position=projectionMatrix*vec4(rayPoint,1.);
    }`,
    fragmentShader:beamData+`
    uniform float night;
    void main(){
      vec3 ray=normalize(rayPoint);
      float c=dot(ray,axis);
      float t=clamp((dot(source,ray)*c-dot(source,axis))/max(.0001,1.-c*c),0.,extent);
      float f=t/extent;
      vec3 toBeam=source+t*axis;
      float radius=mix(.4,14.,f);
      float d=length(cross(ray,toBeam))/radius;
      float glow=exp(-4.95*d*d)*(1.-smoothstep(.7,.99,d));
      float scatter=.36*pow(1.-f,1.87)*glow*smoothstep(0.,1.6,dot(toBeam,ray));
      gl_FragColor=vec4(.69,.845,1.,night*scatter);
    }`
  }),4)
  beams.name='Pad floodlight beams'
  beams.frustumCulled=false
  const origin=new Vector3(),end=new Vector3()
  const orient=new Matrix4().makeRotationX(Math.PI/2),scale=new Vector3()
  function aimBeams(beamY:number){
    for(let i=0;i<4;i++){
      const sign=i%2?1:-1
      if(i<2){origin.set(54,terrainHeight(54,sign*94,vehicle)+5,sign*93.6);end.set(-12,53,sign*32)}
      else {origin.set(sign*5.13,beamY-6.15,-9.73);end.set(sign*23,beamY-46,35)}
      mat.identity().lookAt(origin,end,upAxis).multiply(orient)
      mat.scale(scale.set(1,origin.distanceTo(end),1)).setPosition(origin.lerp(end,.5))
      beams.setMatrixAt(i,mat)
    }
    beams.instanceMatrix.needsUpdate=true
  }
  scene.add(beams)
  function update(t:number,mission:Mission,n:number){
    const block4=mission.vehicle.id==='V4'
    const upper=(block4||mission.orbital)&&mission.upperAscent
    const f=(upper?mission.upperThrust:mission.thrust)/mission.vehicle.thrustMN
    if(mission.orbitalFlight)t=mission.clock
    const flicker=block4?.72+.16*Math.sin(t*86)+.12*Math.sin(t*111):.85+.115*Math.sin(t*86)+.083*Math.sin(t*111)
    night.value=n
    glow.value=Math.min(1,Math.sqrt(f)*1.35)*flicker
    updateJets(t,mission)
    fireLight.position.set(0,-9,0).applyQuaternion(upper?mission.upperAttitude:mission.orientation).add(upper?mission.upper:mission.body)
    fireLight.distance=block4?520:450
    fireLight.color.setHex(upper&&!mission.shipReturn?0xaac5ff:block4?0xff8c30:0xff8a32)
    fireLight.intensity=glow.value*(mission.shipReturn?90000:upper?6800:block4?54000:42000)+950*n*(mission.body.y<35?1:0)
    // During eclipse a short-range inspection lamp lights the exit rollers
    // and the separating bus. Reuse the inactive exhaust light for this pass.
    if(mission.orbitalFlight&&t>=events.deploy-10&&t<events.deployed+10){
      fireLight.position.set(-1.76,bayHeight(vehicle.shipHeight)+1.76,-6.7)
        .applyQuaternion(mission.upperAttitude).add(mission.upper)
      fireLight.color.setHex(0xdbe9ff)
      fireLight.distance=24
      fireLight.intensity=36*(1-spaceLight.y)
    }
    // Illuminate the windward ceramic and the underside of the incoming
    // flaps from the front of the carriage, opposite the cool work light.
    workLight.position.set(6.35,mission.railY+1.75,-7.6)
    workLight.intensity=126*n
    const angle=mission.spread*.5*DEG
    armLight.position.set(-armPivot(mission.spread)-15.6*Math.sin(angle),mission.railY+1.4,-10.6+15.6*Math.cos(angle))
    armLight.intensity=mission.shipReturn?510*n*smooth(60,15,mission.pinGap)*(1-smooth(0,12,mission.sled)):0
    halos.visible=n>.001||f>0; beams.visible=n>.001
    if(beams.visible)aimBeams(mission.armsY-BEARING_HEIGHT)
    const size=mission.shipReturn?87:upper?14+23*Math.sqrt(f):29+58*Math.sqrt(f)
    halos.setMatrixAt(0,mat.makeScale(size,size,size).setPosition(fireLight.position))
    halos.instanceMatrix.needsUpdate=true
    return vapour(t,mission,n)
  }
  return update
}
const upAxis=new Vector3(0,1,0)
