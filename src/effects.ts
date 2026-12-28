import { AdditiveBlending, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, PointLight, Scene, ShaderMaterial, Texture, Vector3 } from 'three'
import { type Mission } from './flight'
import { purgePort } from './airframe'
import { seeded } from './textures'
import { sunDirection } from './environment'
import { BEARING_HEIGHT } from './recovery'
import { smooth, terrainHeight } from './terrain'
import { type LampHalo } from './tower'

export function launchEffects(scene: Scene, tex:Record<string,Texture>,towerLamps:readonly LampHalo[]){
  const time={value:0}, night={value:0}, glow={value:0}, burn={value:0}
  const flameMaterial=new ShaderMaterial({
    blending:AdditiveBlending,depthWrite:false,transparent:true,side:DoubleSide,forceSinglePass:true,
    uniforms:{time,alt:{value:0},burn,noiseMap:{value:tex.fields}},
    vertexShader:`varying vec2 st; varying vec3 N,V; varying float envelope;
      uniform float alt,time,burn;
      void main(){
        st=uv; st.y=1.-st.y;
        envelope=step(32.5,float(gl_InstanceID));
        vec3 p=position;
        float len=st.y;
        float phase=sin(float(gl_InstanceID)*1.33+time*13.);
        p.y=-len*(15.+10.*burn+phase*2.5)*mix(1.,2.7,envelope);
        p.xz*=1.+len*(alt*1.3+.145*sin(len*33.-time*13.+phase)+envelope*.55);
        p.xz+=len*len*vec2(sin(phase+time*7.+len*7.),cos(phase-len*6.))*.48;
        vec4 mv=modelViewMatrix*instanceMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        N=normalMatrix*normal; V=-mv.xyz;
      }`,
    fragmentShader:`varying vec2 st; varying vec3 N,V; varying float envelope;
    uniform float time,alt,burn; uniform sampler2D noiseMap;
    void main(){
      float y=st.y;
      float f=pow(abs(dot(normalize(N),normalize(V))),2.2);
      float turbulent=texture2D(noiseMap,vec2(st.x*.75,y*.77-time*1.32)).r+
              texture2D(noiseMap,vec2(st.x*2.,y*1.76-time*2.1)).g-.99;
      float diamonds=pow(max(0.,cos(y*28.-time*12.)),6.)*(1.-y);
      vec3 core=mix(vec3(.34,.68,1.6),vec3(4.5,4.2,3.65),smoothstep(.0,.21,y));
      vec3 tail=mix(vec3(1.85,.218,.022),vec3(.98,.046,.002),smoothstep(.39,.91,y));
      vec3 c=mix(core,tail,smoothstep(.14,.46,y+.24*turbulent));
      c=mix(c,vec3(.93,.55,1.),.44*alt);
      float a=f*(.064+.23*burn)*(1.-smoothstep(.36,.985,y+turbulent*.46))*(1.+turbulent*.59);
      a*=mix(1.,smoothstep(.02,.32,y)*1.27,envelope);
      gl_FragColor=vec4(c+diamonds*1.6,a*(1.-.4*y));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  })
  const jets=new InstancedMesh(new CylinderGeometry(.634,.895,1,24,8,true),flameMaterial,34)
  const mat=new Matrix4()
  let index=0
  for(const [count,r] of [[3,.85],[10,2.1],[20,3.7]])for(let i=0;i<count;i++){
    const angle=i*2*Math.PI/count
    const scale=(count===3?.59:count===20?.57:.644)/.65
    jets.setMatrixAt(index++,mat.makeScale(scale,1,scale).setPosition(r*Math.sin(angle),0,r*Math.cos(angle)))
  }
  jets.setMatrixAt(33,mat.makeScale(6.7,1,6.7))
  jets.frustumCulled=false
  jets.renderOrder=7
  scene.add(jets)
  const fireLight=new PointLight(0xff8a32,0,450,2)
  scene.add(fireLight)

  const COUNT=1600
  const seeds=seeded(1123)
  const seed=Array.from({length:COUNT},()=>[seeds(),seeds(),seeds(),seeds(),seeds()])
  const smokeGeo=new PlaneGeometry()
  const props=new InstancedBufferAttribute(new Float32Array(COUNT*4),4).setUsage(DynamicDrawUsage)
  smokeGeo.setAttribute('parameters',props)
  const smoke=new InstancedMesh(smokeGeo,new ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{sprite:{value:tex.smoke},sunDir:{value:sunDirection},night,glow},
    vertexShader:`attribute vec4 parameters;varying vec4 data;varying vec2 vUV;
      uniform vec3 sunDir; varying vec2 light;
      void main(){
        float a=parameters.x;
        vec3 p=instanceMatrix[3].xyz;
        vec4 q=viewMatrix*vec4(p,1.);
        q.xy+=position.xy*instanceMatrix[0][0];
        gl_Position=projectionMatrix*q;
        vUV=mat2(cos(a),-sin(a),sin(a),cos(a))*(uv-.5)+.5;
        data=vec4(parameters.yzw,uv.y);
        vec3 viewSun=mat3(viewMatrix)*sunDir;
        light.x=dot(uv-.5,viewSun.xy)+.34*viewSun.z;
        light.y=step(parameters.w,-.01);
      }`,
    fragmentShader:`uniform sampler2D sprite;uniform float night,glow;
      varying vec4 data;varying vec2 vUV,light;
      void main(){
        vec4 s=texture2D(sprite,vUV);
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
        #include <colorspace_fragment>
      }`
  }),COUNT)
  smoke.renderOrder=5
  smoke.instanceMatrix.setUsage(DynamicDrawUsage)
  smoke.frustumCulled=false
  scene.add(smoke)
  // Stratify the two outlet streams in time so no random gap can detach
  // the cloud from the lip. The rest of the pool is shared by spray and dust.
  const groundVents=104,perOutlet=112,ventCount=groundVents+2*perOutlet
  const outward=new Vector3(Math.sin(purgePort.azimuth),0,Math.cos(purgePort.azimuth))
  const nozzle=new Vector3(),direction=new Vector3()
  function vapour(t:number, mission:Mission,n:number){
    const mode=mission.mode
    const firing=mode==='flight'||mode==='count'
    const returning=mode==='return'||mode==='caught'
    const launchTime=mission.clock+2.5
    const spray=mission.wet>.01||(firing&&launchTime>0&&launchTime<26)||(returning&&mission.body.y<125&&mission.caughtTime<10)
    const size=spray?COUNT:ventCount
    direction.copy(outward).applyQuaternion(mission.orientation)
    let total=0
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
          // Both outlets are real mesh parts. Start the jet normal to the
          // shell before the crosswind carries it along the launch apron.
          const upper=i%2===0
          if(purge&&upper!==mission.shipReturn)continue
          const phase=(Math.floor((i-groundVents)/2)/perOutlet+t*(upper?.132:.114))%1
          age=phase*(.39+.61*phase)
          nozzle.copy(outward).multiplyScalar(purgePort.radius)
          nozzle.y=upper?purgePort.ship:purgePort.booster
          nozzle.applyQuaternion(mission.orientation).add(upper?mission.upper:mission.position)
          const jet=1-Math.exp(-12*age),wind=age*force*smooth(0,.17,age)
          const eddy=age*9+(upper?1:4)+t*.57
          nozzle.addScaledVector(direction,3.5*jet)
          x=nozzle.x+wind*(6+8*(d-.5)+2.6*Math.cos(eddy))
          y=nozzle.y+wind*(4.2*Math.sin(eddy*.68)+6.8*(e-.5)+age*10*b)-jet*.47
          z=nozzle.z+wind*((upper?26:34)+15*b+3*Math.sin(eddy))
          r=.48+jet*1.47+wind*(10+15*e)
          alpha=(1-age)**1.55*(supply?.55:.27+.11*n)*(.76+.38*c)
          dust=-1
        }else{
          age=(a+t*(.09+b*.053))%1
          x=(tank?-106:3.18)+(d-.5)*(1+age*11)+age*5
          y=(tank?2:4)+age*age*(b*14+1)+Math.sin(age*13+e*4)*age*5
          z=(tank?-42:3)+age*(19+23*b)*force+age*4*Math.sin(age*6+d*9)
          r=(1.35+age*(10+15*e))*(tank?.84:force)
          alpha=(1-age)**1.18*(tank?.48:supply?.93:.21+n*.94)
        }
        if(purge&&!tank)alpha*=(1-smooth(4,8,mission.caughtTime))*smooth(0,.15,mission.caughtTime)
      }else if(i<ventCount+196){
        if(!mission.water||mission.wet<.01)continue
        age=(a+t*(.81+b*.21))%1
        x=(c-.5)*48;y=-1+age*(4+5*e)-age*age*5
        z=(i%2?1:-1)*(6.5-age*6)
        r=2+age*5
        alpha=mission.wet*(1-age)*.56
      }else{
        if(returning){
          if(mission.body.y>125)continue
          age=(a+t*.18)%1
          alpha=(1-smooth(39,125,mission.body.y))*.45*(1-smooth(0,7,mission.caughtTime))
        }else{
          if(!firing||launchTime<=0)continue
          const life=10+e*7
          age=(a+launchTime/life)%1
          const born=launchTime-age*life
          if(born<0||born>10.5)continue
          alpha=(1-smooth(6.4,10.5,born))*.74
        }
        const distance=(1-Math.exp(-age*4.54))*(143+b*133)*(i%6===0?.35:1)
        const roll=age*9+e*5
        const w=Math.min(1,age*6)
        x=(i%2?1:-1)*(distance+Math.sin(roll)*w*11)
        z=(c-.5)*(8+85*w)+age*16
        y=-3+smooth(8,33,distance)*6+w*(3+Math.sin(roll*1.2)*6.4)+age**1.17*(8+d*68)
        r=(6+Math.sqrt(age)*(23+40*e))*1.29
        if(returning){x=x*.46+mission.body.x;z+=mission.body.z;r*=.72;y*=.58}
        alpha*=(1-smooth(.54,1,age))
        dust=d<.2?1:0
      }
      if(alpha<.006)continue
      const illumination=Math.exp(-.019*Math.sqrt(x*x+z*z+y*y))
      mat.makeScale(r,r,r).setPosition(x,y,z)
      smoke.setMatrixAt(total,mat)
      props.setXYZW(total++,a*6+age*(c-.5)*3,alpha,illumination,dust)
    }
    smoke.count=total
    smoke.instanceMatrix.needsUpdate=props.needsUpdate=true
  }

  // Keep the diffraction patterns on the actual lenses, even in close-ups.
  const lamps=[...towerLamps]
  for(const s of [-1,1]){
    lamps.push([54,terrainHeight(54,s*94)+5,s*93.6,26,0xe1f3ff])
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
  // Only its envelope is tessellated. Falloff is continuous at close range.
  const beamData='varying vec3 rayPoint,source,axis; varying float extent;'
  const beams=new InstancedMesh(new CylinderGeometry(.4,14,1,24,1,true),new ShaderMaterial({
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
  beams.frustumCulled=false
  const origin=new Vector3(),end=new Vector3()
  const orient=new Matrix4().makeRotationX(Math.PI/2),scale=new Vector3()
  function aimBeams(beamY:number){
    for(let i=0;i<4;i++){
      const sign=i%2?1:-1
      if(i<2){origin.set(54,terrainHeight(54,sign*94)+5,sign*93.6);end.set(-12,53,sign*32)}
      else {origin.set(sign*5.13,beamY-6.15,-9.73);end.set(sign*23,beamY-46,35)}
      mat.identity().lookAt(origin,end,upAxis).multiply(orient)
      mat.scale(scale.set(1,origin.distanceTo(end),1)).setPosition(origin.lerp(end,.5))
      beams.setMatrixAt(i,mat)
    }
    beams.instanceMatrix.needsUpdate=true
  }
  scene.add(beams)
  function update(t:number,mission:Mission,n:number){
    const f=mission.thrust/80.8
    const flicker=.85+.115*Math.sin(t*86)+.083*Math.sin(t*111)
    night.value=n;time.value=t;burn.value=Math.min(1,Math.sqrt(f)*1.35)
    glow.value=burn.value*flicker
    jets.visible=!mission.shipReturn&&mission.engines>0
    jets.count=mission.engines===33?34:mission.engines
    jets.position.copy(mission.position);jets.quaternion.copy(mission.attitude)
    flameMaterial.uniforms.alt.value=smooth(1450,6000,mission.altitude)
    fireLight.position.set(0,-9,0).applyQuaternion(mission.orientation).add(mission.body)
    fireLight.intensity=glow.value*(mission.shipReturn?90000:42000)+950*n*(mission.body.y<35?1:0)
    halos.visible=n>.001||f>0; beams.visible=n>.001
    if(beams.visible)aimBeams(mission.armsY-BEARING_HEIGHT)
    halos.setMatrixAt(0,mat.makeScale(87,100,87).setPosition(fireLight.position))
    halos.instanceMatrix.needsUpdate=true
    vapour(t,mission,n)
  }
  return update
}
const upAxis=new Vector3(0,1,0)
