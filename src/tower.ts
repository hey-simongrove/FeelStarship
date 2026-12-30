import {
  BoxGeometry, BufferGeometry, Camera, CanvasTexture, Color, CubicBezierCurve3, CylinderGeometry,
  DynamicDrawUsage, Euler, ExtrudeGeometry, Float32BufferAttribute, Group,
  InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial,
  Path, Quaternion, Shape, Sphere, SphereGeometry, SRGBColorSpace, Texture, Vector3, Vector4,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

import { BEARING_HEIGHT, STAND } from './recovery'
import { launchSite, type LaunchSite } from './launchSite'
import { V3, type Vehicle } from './vehicle'

type Point = [number, number, number]
export type LampHalo = [x:number,y:number,z:number,size:number,colour:number]
type TextureSet = Record<string, Texture>
type TowerState = {
  time: number
  night: number
  height: number
  spread: number
  sled: number
  damper: number
  pusher: number
  stand: boolean
  bridge: number
  /** Maintenance gallery stow amount, 0 at full extension. */
  gallery?: number
  sqd: number
  clamps: number
  elevator: number
  wet: number
}
const TAU = Math.PI * 2, rad = Math.PI / 180
const steel = 0x58616a, graphite = 0x363e47, black = 0x21272d, zinc = 0x919da5
const light = 0xb4bdc1, rust = 0x7a6250, yellow = 0xe4a735, white = 0xe3e6e5
const concrete = 0x918b82
const Paint = 0, Metal = 1, Cement = 2, Wet = 3, Lamp = 4, Frost = 5, LED = 6, Rubber = 7
const WireRope = 8, Warning = 9, Chrome = 10
const hoseBlack = 0x1b2022, boltZinc = 0xb4b5a9, mill = 0x485059
const pivotX=5.72
export const armPivot=(spread:number)=>pivotX+2.65*spread/32
const workLights=[7.14,16.55,24.31]
const V = (p: Point) => new Vector3(...p)
const Y = new Vector3(0, 1, 0)
const qEuler = (x: number, y: number, z: number) =>
  new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'))

// Every moving subassembly gets one local transform. Only its range of the
// instance buffer is touched on a change of position.
class Frame {
  matrix = new Matrix4()
  changes: Array<() => void> = []
  pose(x: number, y: number, z: number, yaw = 0, pitch = 0, roll = 0) {
    this.matrix.makeRotationFromQuaternion(qEuler(pitch, yaw, roll)).setPosition(x, y, z)
    for (const apply of this.changes) apply()
    return this
  }
  telescope(x: number, y: number, z: number, sx: number, sz: number) {
    this.matrix.makeScale(sx,1,sz).setPosition(x,y,z)
    for(const apply of this.changes) apply()
  }
}

type Part = { transform: Matrix4; color: number; surface: number; frame?: Frame }
type Primitive = 'box' | 'tube' | 'drum' | 'dome' | 'grate' | 'nut' | 'gusset'
function blankParts(): Record<Primitive, Part[]> {
  return {box:[],tube:[],drum:[],dome:[],grate:[],nut:[],gusset:[]}
}
class Kit {
  constructor(readonly site:LaunchSite){}
  parts = blankParts()
  readonly lamps:LampHalo[]=[]
  frame?: Frame
  place(shape: Primitive, at: Point, size: Point, color: number, surface: number, q: Quaternion) {
    const mat = new Matrix4().compose(V(at), q, V(size))
    this.parts[shape].push({ transform: mat, color, surface, frame: this.frame })
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number, c = steel, m = Paint, pitch = 0, yaw = 0, roll = 0) {
    this.place('box', [x, y, z], [w,h,d], c, m, qEuler(pitch,yaw,roll))
  }
  grate(x: number, y: number, z: number, w: number, d: number) {
    this.place('grate', [x, y - .036, z], [w,.072,d], 0x88959c, Metal, new Quaternion())
  }
  drum(x: number, y: number, z: number, r: number, h: number, c = zinc, m = Metal, pitch = 0, roll = 0) {
    this.place('drum', [x, y, z], [r,h,r], c, m, qEuler(pitch,0,roll))
  }
  dome(x: number, y: number, z: number, rx: number, ry: number, rz: number, c = zinc, m = Metal) {
    this.place('dome', [x,y,z], [rx,ry,rz], c, m, new Quaternion())
  }
  span(a: Point, b: Point, w: number, d: number, color: number, surface = Paint, shape: Primitive = 'box') {
    const dir = V(b).sub(V(a)), length = dir.length()
    if (length < .0001) return
    const q = new Quaternion().setFromUnitVectors(Y, dir.normalize())
    this.place(shape, V(a).lerp(V(b), .5).toArray(), [w,length,d], color, surface, q)
  }
  tube(a: Point, b: Point, r: number, color = zinc, m = Metal) {
    this.span(a,b,r,r,color,m,m===Chrome?'drum':'tube')
  }
  // Right-angle gusset plate. Local origin is the inside corner, so a
  // positive/negative leg can be specified without mirroring mesh winding.
  gusset(at:Point, leg:Point, up:Point, thickness:number, color=steel) {
    const a=V(leg), b=V(up), size:Point=[a.length(),b.length(),thickness]
    a.normalize();b.normalize()
    const basis=new Matrix4().makeBasis(a,b,new Vector3().crossVectors(a,b))
    this.place('gusset',at,size,color,Paint,new Quaternion().setFromRotationMatrix(basis))
  }
  bolt(at:Point,normal:Point,r=.042,c=boltZinc) {
    const dir=V(normal).normalize()
    this.place('nut',V(at).addScaledVector(dir,r*.36).toArray(),[r,r*.86,r],c,Metal,
      new Quaternion().setFromUnitVectors(Y,dir))
  }
  // Turned split flange, gasket and a through-bolt circle on the outside face.
  flange(center:Point,axis:Point,r:number,count=6) {
    const u=V(axis).normalize(), q=new Quaternion().setFromUnitVectors(Y,u)
    const p=V(center)
    for(const side of [-1,1]){
      this.place('drum',p.clone().addScaledVector(u,r*.215*side).toArray(),
        [r*1.52,r*.36,r*1.52],side===1?zinc:steel,Metal,q)
    }
    this.place('tube',center,[r*1.48,r*.09,r*1.48],black,Rubber,q)
    for(let i=0;i<count;i++) {
      const a=TAU*i/count
      const tip=new Vector3(1.27*Math.sin(a),.395,1.27*Math.cos(a)).multiplyScalar(r).applyQuaternion(q).add(p)
      this.bolt(tip.toArray(),axis,r*.16)
    }
  }
  // A short flexible line has a crimped ferrule at each end. The spans
  // overlap slightly to hide seams at bends without a mesh per hose.
  hose(path:[Point,Point,Point,Point],r:number,n=9,c=hoseBlack) {
    const curve=new CubicBezierCurve3(V(path[0]),V(path[1]),V(path[2]),V(path[3]))
    const a=new Vector3(),b=new Vector3(),dir=new Vector3()
    curve.getPoint(0,a)
    for(let i=1;i<=n;i++) {
      curve.getPoint(i/n,b)
      dir.copy(b).sub(a).normalize()
      this.tube(a.clone().addScaledVector(dir,-r*.32).toArray(),b.clone().addScaledVector(dir,r*.32).toArray(),r,c,Rubber)
      if(i===1||i===n){
        const end=i===1?a:b
        if(i===n)dir.negate()
        const ferrule=end.clone().addScaledVector(dir,3.26*r)
        this.tube(end.toArray(),ferrule.toArray(),1.31*r,zinc)
        this.span(end.toArray(),end.clone().addScaledVector(dir,r*1.8).toArray(),r*1.65,r*1.65,boltZinc,Metal,'nut')
      }
      a.copy(b)
    }
  }
  rail(a: Point, b: Point, c = zinc, height = 1.1, rounded = false) {
    const n = Math.ceil(V(a).distanceTo(V(b)) / 1.9)
    for (let i = 0; i <= n; ++i) {
      const [x,y,z] = V(a).lerp(V(b),i/n).toArray()
      this.box(x,y+height/2,z,.05,height,.05,c,Metal)
    }
    for (const h of [height*.5,height]) {
      const p: Point = [a[0],a[1]+h,a[2]], q: Point = [b[0],b[1]+h,b[2]]
      if (rounded) this.tube(p,q,.035,c)
      else this.span(p,q,.052,.052,c,Metal)
    }
  }
  build(root: Group, surface: MeshStandardMaterial, grating: MeshStandardMaterial) {
    const {vehicle:{roofY},farmX,farmZ,farmWidth,farmDepth}=this.site
    const triangle=new Shape()
    triangle.moveTo(0,0);triangle.lineTo(1,0);triangle.lineTo(0,1);triangle.closePath()
    const round=new CylinderGeometry(1,1,1,24),distant=new CylinderGeometry(1,1,1,12)
    const geo: Record<Primitive,BufferGeometry> = {
      box: new BoxGeometry(), grate: new BoxGeometry(),
      tube: new CylinderGeometry(1,1,1,8,1,true),
      drum: mergeGeometries([round,distant]),
      dome: new SphereGeometry(1,28,10),
      nut: new CylinderGeometry(1,1,1,6),
      gusset: new ExtrudeGeometry(triangle,{depth:1,bevelEnabled:false}).translate(0,0,-.5),
    }
    for (const key of Object.keys(geo) as Primitive[]) {
      const all = this.parts[key]
      if (!all.length) continue
      const geometry = geo[key], param = new Float32Array(all.length)
      const mesh = new InstancedMesh(geometry, key === 'grate' ? grating : surface, all.length)
      mesh.name = 'Pad 2 / '+key
      mesh.receiveShadow = true
      mesh.castShadow = key !== 'grate' && key !== 'nut'
      if(key==='drum'){
        // Two index ranges share the same transforms, material and draw
        // call. Keep the larger profile when a tank or actuator is close.
        const position=new Vector3(),near=round.index!.count,far=distant.index!.count
        const profile=(camera:Camera)=>{
          const p=camera.getWorldPosition(position)
          p.x-=mesh.matrixWorld.elements[12]
          p.z-=mesh.matrixWorld.elements[14]
          const site=Math.hypot(Math.max(0,Math.abs(p.x)-14),Math.max(0,-p.y,p.y-roofY-5),Math.max(0,-p.z-26,p.z-24))
          const farm=Math.hypot(Math.max(0,Math.abs(p.x-farmX)-farmWidth/2),Math.max(0,-p.y,p.y-26),Math.max(0,Math.abs(p.z-farmZ)-farmDepth/2))
          if(Math.min(site,farm)>58*camera.projectionMatrix.elements[5])geometry.setDrawRange(near,far)
          else geometry.setDrawRange(0,near)
        }
        geometry.setDrawRange(0,near)
        mesh.onBeforeRender=(_renderer,_scene,camera)=>profile(camera)
        mesh.onBeforeShadow=(_renderer,_scene,camera)=>profile(camera)
      }
      // Skip subpixel fasteners in wide shots. Use the projected distance
      // for every camera so a long lens can still resolve the anchor bolts.
      if(key==='nut'){
        const count=mesh.count
        mesh.onBeforeRender=(_r,_s,camera)=>{
          const p=camera.position,z=p.z-mesh.matrixWorld.elements[14]
          const distance=Math.hypot(p.x-mesh.matrixWorld.elements[12],Math.max(0,-p.y,p.y-roofY-4),Math.max(0,-z-25,z-19))
          mesh.count=distance>44*camera.projectionMatrix.elements[5]?0:count
        }
        mesh.onAfterRender=()=>{mesh.count=count}
      }
      const animated = new Map<Frame, Part[]>()
      const fixed: Part[] = []
      for (const p of all) {
        if (!p.frame) fixed.push(p)
        else {
          if (!animated.has(p.frame)) animated.set(p.frame, [])
          animated.get(p.frame)!.push(p)
        }
      }
      let index = 0
      const section=key==='box'?16:key==='drum'||key==='tube'||key==='nut'?32:0
      function init(part: Part) {
        mesh.setColorAt(index, new Color(part.color))
        // Keep a stable mill-batch offset in the fractional part. It moves
        // with the individual member, including the telescoping assemblies.
        param[index] = part.surface+section+((index*137)%251)/640
        mesh.setMatrixAt(index++, part.transform)
      }
      fixed.forEach(init)
      for (const [frame,parts] of animated) {
        const start = index, scratch = new Matrix4()
        parts.forEach(init)
        const apply = () => {
          for (let j=0;j<parts.length;j++)
            mesh.setMatrixAt(start+j, scratch.multiplyMatrices(frame.matrix,parts[j].transform))
          mesh.instanceMatrix.addUpdateRange(start*16,parts.length*16)
          mesh.instanceMatrix.needsUpdate = true
        }
        frame.changes.push(apply)
        apply()
      }
      if (animated.size) {
        mesh.instanceMatrix.setUsage(DynamicDrawUsage)
        mesh.computeBoundingSphere()
        mesh.boundingSphere!.union(new Sphere(new Vector3(0,roofY/2,-4),roofY/2+17))
      }
      geometry.setAttribute('surfaceId',new InstancedBufferAttribute(param,1))
      root.add(mesh)
    }
    this.parts=blankParts()
  }
}

// Convert a height field in metres to a normal in the shaded surface's
// tangent plane. This also works on rotated steelwork and the circular bore.
const surfaceRelief=`
  vec3 withRelief(vec3 n,vec3 point,float h){
    vec3 dx=dFdx(point),dy=dFdy(point);
    vec3 tx=cross(dy,n),ty=cross(n,dx);
    vec3 slope=(tx*dFdx(h)+ty*dFdy(h))/max(1e-10,abs(dot(tx,dx)));
    return normalize(n-slope*min(1.,.82/max(.001,length(slope))));
  }
`

function materials(t: TextureSet,site:LaunchSite) {
  const night = {value:0}, wet = {value:0}
  const armPose={value:new Vector4()}
  const metal = new MeshStandardMaterial({roughness:.62,metalness:.36})
  metal.onBeforeCompile = s => {
    Object.assign(s.uniforms, {
      uNight: night, uWetness: wet, uOxide: {value:t.rust},
      uConcrete: {value:t.concrete}, uScorch: {value:t.scorch}, uArm:armPose,
      uBay:{value:site.bayHeight},uService:{value:site.sqdY},
    })
    const workVaryings='varying vec4 vWork; varying vec3 vMember, vEnvelope, vPanel;\n'
    s.vertexShader = 'attribute float surfaceId; '+workVaryings+s.vertexShader
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vEnvelope=.5*vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
        vMember=position*2.*vEnvelope;
        // Unroll the barrel in metres. Planar projections used to leave
        // four visible changes of direction around every tank and piston.
        vec3 face=abs(normal);
        bool cap=face.y>max(face.x,face.z);
        vec2 panel=cap?vMember.xz:(face.x>face.z?vMember.zy:vMember.xy);
        if(surfaceId>=32.&&!cap)panel.x=uv.x*12.5663706*vEnvelope.x;
        vPanel=vec3(panel,cap?1.:0.);
        vWork=vec4((instanceMatrix*vec4(position,1.)).xyz,surfaceId);`)
    s.fragmentShader = workVaryings+`
      uniform float uNight, uWetness, uBay, uService;
      uniform vec4 uArm;
      uniform sampler2D uOxide, uConcrete, uScorch;
      ${surfaceRelief}
      // Faded, band-limited line coverage. All dimensions are in metres.
      float joint(float d,float width,float aa){
        return (1.-smoothstep(.24*width,width+.5*aa,d))*min(1.,2.*width/max(.0001,aa));
      }
      float flood(vec3 delta,vec3 n,vec3 reflected,float gloss){
        float d2=dot(delta,delta);
        vec3 toLight=delta*inversesqrt(d2+.001);
        float glint=gloss*exp2(54.*(dot(toLight,reflected)-1.));
        return (.13+.87*max(0.,dot(toLight,n))+2.6*glint)*smoothstep(-.02,.82,toLight.y)
          *(1.-smoothstep(14.,49.,d2))/(1.+.47*d2);
      }
    `+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec3 p=vWork.xyz;
      int coating=int(mod(floor(vWork.w+0.5),16.));
      float batch=fract(vWork.w+.002)*2.5;
      bool horizontal=vPanel.z>.5;
      vec2 coords=vPanel.xy;
      vec2 footprint=max(fwidth(coords),vec2(.0001));
      float resolution=max(footprint.x,footprint.y);
      float closeUp=1.-smoothstep(.014,.105,resolution);
      vec2 uvWork=coords+batch*vec2(4.17,7.83);
      vec3 erosion=texture2D(uOxide,uvWork*vec2(.48,.069)).rgb;
      vec3 micro=texture2D(uOxide,uvWork*9.3).rgb;
      vec3 spangle=texture2D(uOxide,uvWork*1.55).rgb;
      // On a box one margin is zero, the next smallest is the distance
      // to the nearest arris in metres. Keep edge reflections subpixel-safe.
      vec3 margin=max(vec3(0.),vEnvelope-abs(vMember));
      float arris=max(min(margin.x,margin.y),min(max(margin.x,margin.y),margin.z));
      float pixel=max(fwidth(arris),.0001);
      float radius=clamp(min(vEnvelope.x,min(vEnvelope.y,vEnvelope.z))*.21,.0015,.015);
      float boxFace=step(15.5,vWork.w)-step(31.5,vWork.w);
      float bevel=boxFace*joint(arris,radius,pixel);
      float wear=bevel*closeUp*(.28+.71*smoothstep(.27,.59,spangle.b+.22*micro.r));
      float sleeve=max(0.,vEnvelope.y-abs(vMember.y));
      float jointZone=(1.-vPanel.z)*(1.-smoothstep(.012,.11,sleeve))*smoothstep(.1,.41,vEnvelope.y);
      float splash=uWetness*(1.-smoothstep(9.,14.,max(abs(p.x),abs(p.z))+.84*(erosion.b-.47)))
        *(1.-smoothstep(9.,20.,p.y+2.3*(spangle.b-.47)));
      float grain=texture2D(uConcrete,uvWork*.13).r;
      vec2 relative=abs(p.xz-vec2(0.,-18.5));
      float wall=max(relative.x,relative.y);
      float insideSteel=1.-smoothstep(4.75,6.13,wall);
      vec3 arm=vec3(abs(p.x)-uArm.x,p.y-uArm.y,p.z+10.6);
      arm.xz=mat2(uArm.w,uArm.z,-uArm.z,uArm.w)*arm.xz;
      float underArm=(1.-smoothstep(.56,1.85,abs(arm.x)))*smoothstep(-6.,-.6,arm.y)
        *(1.-smoothstep(-.53,.02,arm.y))*step(0.,arm.z)*step(arm.z,29.);
      float interiorOcclusion=(1.-.42*insideSteel-.32*underArm)*(1.-.23*jointZone);
      float damage=0.;
      float relief=0.,film=0.;
      float soot=(1.-smoothstep(4.65,8.69,length(p.xz)))*(1.-smoothstep(22.7,24.,p.y));
      if(coating==0){
        // Rust blooms first at the ends of members and at broken edges.
        // Keep the exposed primer wider than the dark oxide core.
        float weather=erosion.r+.31*spangle.r+.11*micro.r+.13*jointZone+.08*wear;
        float bloom=smoothstep(.16,.4,weather);
        damage=smoothstep(.26,.5,weather)*(.47+.32*(1.-smoothstep(0.,25.,p.y)));
        diffuseColor.rgb*=(.49+.28*grain+.45*erosion.b+.17*(batch-.5))*interiorOcclusion;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.184,.099,.049),.22*bloom);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.10,.036,.014),damage);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.33,.36,.38),wear*(.12+spangle.b*.62));
        diffuseColor.rgb*=1.-soot*(.14+.48*damage);
        relief=.00024*bloom-.00047*damage;
        film=.58*splash;
      }else if(coating==1){
        float mottling=smoothstep(.33,.57,micro.b);
        diffuseColor.rgb*=(.75+.45*erosion.b+.12*batch)*interiorOcclusion;
        diffuseColor.rgb*=1.+closeUp*(.32*(micro.g-.33)+.105*(mottling-.5)+.23*(spangle.b-.47));
        diffuseColor.rgb*=1.+wear*.27;
        damage=smoothstep(.26,.51,erosion.r+spangle.r*.24+.11*jointZone);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.137,.054,.026),.38*damage);
        film=.67*splash;
      }else if(coating==2){
        // Formwork impressions, patched tie holes and rain streaks below the
        // horizontal pour seams. Keep boards aligned across a concrete wall.
        vec2 form=vec2(coords.x,horizontal?coords.y:p.y)/vec2(1.22,2.44);
        vec2 seam=abs(fract(form+.5)-.5)*vec2(1.22,2.44);
        float line=max(joint(seam.x,.011,footprint.x),joint(seam.y,.018,footprint.y));
        float socket=length((fract(form*vec2(2.,3.))-.5)*vec2(.61,.813));
        float recess=joint(socket,.038,resolution)*(horizontal?0.:1.);
        float leak=smoothstep(.122,.41,erosion.r+spangle.r*.32);
        float grime=leak*(.176+.32*exp(-3.6*seam.y))+.16*(1.-smoothstep(.15,.88,p.y+.5*erosion.b));
        float tone=fract(dot(floor(form),vec2(.3819,.717))+batch);
        float pores=closeUp*smoothstep(.19,.36,micro.r)*smoothstep(.4,.68,spangle.b);
        diffuseColor.rgb*=max(.21,.055+grain*.98+.104*tone-.31*line-.51*recess-.23*pores)
          *(.54+.46*smoothstep(0.,3.8,p.y));
        diffuseColor.rgb*=1.-vec3(.77,.89,1.)*grime;
        relief=.0018*(grain-.86)-.003*line-.004*recess-.00038*pores;
        film=splash*smoothstep(.22,.57,.56*erosion.b+.38*spangle.b+.29*leak+.23*line);
      }else if(coating==3){
        // The deflector takes a concentrated jet at its apex, splitting
        // into two streaked deposits along the ramps. Avoid tiled burn rings.
        vec2 scorchUv=vec2(p.x*.49,p.z)/35.+.5;
        float ash=1.-texture2D(uScorch,clamp(scorchUv,.01,.99)).r;
        float carbon=smoothstep(.19,.82,ash+.38*(erosion.b-.47)+.19*spangle.r);
        damage=carbon*.56;
        diffuseColor.rgb*=(.92-.38*carbon+.16*grain)*(1.-.16*jointZone);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.069,.049,.042),.23*erosion.r);
        film=uWetness*(.81+.19*smoothstep(.25,.55,spangle.b));
        relief=.00057*(spangle.b-.47);
      }else if(coating==5){
        float chilled=1.-smoothstep(6.,16.,p.y+2.8*(erosion.b-.47)+spangle.r);
        float drip=smoothstep(.08,.42,erosion.r+.31*spangle.r);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.85,.88),.48*grain*chilled);
        diffuseColor.rgb*=1.-.11*drip-.15*jointZone-.27*(1.-smoothstep(.4,3.1,p.y));
        film=.38*(1.-chilled)*drip;
      }else if(coating==7){
        diffuseColor.rgb*=.84+.36*micro.b;
      }else if(coating==8){
        float pitch=vMember.y/.047-atan(vMember.z,vMember.x)/6.2831853;
        float strand=abs(fract(pitch)-.5);
        float winding=mix(smoothstep(0.,.35,strand),.65,smoothstep(.17,.77,fwidth(pitch)));
        diffuseColor.rgb*=mix(.42,1.,winding);
        relief=.0017*winding;
      }else if(coating==9){
        float pattern=(vMember.x+vMember.z-vMember.y)/.23;
        float fw=fwidth(pattern),aa=clamp(.56*fw,.001,.5);
        float stripe=mix(smoothstep(.25-aa,.25+aa,abs(fract(pattern)-.5)),.5,smoothstep(.4,1.,fw));
        float chip=smoothstep(.24,.45,micro.r+.42*spangle.r+.17*wear)*closeUp;
        vec3 paint=mix(vec3(.012,.015,.016),vec3(.74,.398,.056),stripe)*(.48+.61*grain);
        diffuseColor.rgb=mix(paint,vec3(.131,.144,.15),chip);
      }else if(coating==10){
        // Polished rams acquire a faint oil line where they pass a seal.
        float wipe=joint(abs(sleeve-.038),.012,footprint.y)*(1.-vPanel.z);
        damage=.56*wipe+.22*jointZone;
        diffuseColor.rgb*=vec3(.95,.98,1.)*(1.-.38*damage+.15*(micro.b-.47));
      }
      diffuseColor.rgb*=1.-film*(coating==2?.36:.24);
    `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      if(coating==0) roughnessFactor=.43+.17*grain+.117*(batch-.5)+.29*damage-.29*wear;
      else if(coating==1) roughnessFactor=.226+.18*erosion.g+.21*closeUp*(micro.g-.33)+.32*damage-.09*wear;
      else if(coating==2) roughnessFactor=.89+.12*(erosion.b-.47);
      else if(coating==3) roughnessFactor=.47+.38*damage;
      else if(coating==5) roughnessFactor=mix(.77,.4,smoothstep(0.,11.,p.y));
      else if(coating==7) roughnessFactor=.49;
      else if(coating==8) roughnessFactor=.38;
      else if(coating==10) roughnessFactor=.105+.14*micro.g+.04*batch+.18*damage;
      else roughnessFactor+=damage*.23-wear*.31;
      roughnessFactor=clamp(mix(roughnessFactor,.108+.09*spangle.b,film),.12,1.);
    `).replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
      if(coating==0) metalnessFactor=clamp(.19+.49*wear-.22*damage,.04,.75);
      else if(coating==1 || coating==3 || coating==8) metalnessFactor=.78-.48*damage;
      else if(coating==10) metalnessFactor=.91;
      else if(coating==2 || coating==5 || coating==7) metalnessFactor=.03;
      else metalnessFactor+=wear*.31-.25*damage;
    `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      float height=relief+closeUp*(micro.b-.47)*(coating==1?.00031:.000129);
      float rolled=-.46*radius*bevel*closeUp;
      if(coating!=4&&coating!=6)
        normal=withRelief(normal,-vViewPosition,height*(1.-.68*film)+rolled);
    `).replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      if(coating==4 || coating==6)
        totalEmissiveRadiance=diffuseColor.rgb*((coating==6?1.4:.1)+uNight*(coating==6?8.:13.));
      else if(uNight>.001){
        // Night work lights in the stairwell and amber illumination under the deck.
        float bay=1.-smoothstep(0.,4.,abs(mod(p.y+.5*uBay,uBay)-.5*uBay));
        float tower=(1.-smoothstep(4.5,9.5,length(relative)))*bay;
        float base=(1.-smoothstep(4.,17.,length(p.xz)))*(1.-smoothstep(16.,21.,p.y));
        float service=(1.-smoothstep(0.,3.5,abs(p.y-uService)))*(1.-smoothstep(4.,12.,length(relative)));
        vec3 n=inverseTransformDirection(normal,viewMatrix);
        vec3 reflected=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
        float gloss=1.-smoothstep(.09,.56,roughnessFactor);
        float stair=mod(-p.y-1.09+.5*uBay,uBay)-.5*uBay;
        vec3 toLamp=vec3(sign(p.x)*5.14-p.x,stair,-19.74-p.z);
        float stairPool=flood(toLamp,n,reflected,gloss);
        float reflectedBase=film*exp2(28.*(dot(reflected,normalize(vec3(0.,15.,0.)-p))-1.));
        n.x*=sign(p.x);
        reflected.x*=sign(p.x);
        n.xz=mat2(uArm.w,uArm.z,-uArm.z,uArm.w)*n.xz;
        reflected.xz=mat2(uArm.w,uArm.z,-uArm.z,uArm.w)*reflected.xz;
        float truss=0.;
        if(abs(arm.x)<7. && abs(arm.y)<9. && arm.z>0. && arm.z<32.){
          ${workLights.map(z=>`truss+=flood(vec3(0.,-1.15,${z})-arm,n,reflected,gloss);`).join('\n')}
        }
        totalEmissiveRadiance+=uNight*diffuseColor.rgb*
            (vec3(1.68,1.61,1.45)*tower+vec3(5.,4.46,3.49)*stairPool+
             vec3(3.1,1.27,.29)*base+vec3(6.,2.7,.56)*service+vec3(8.6,7.57,5.53)*truss);
        totalEmissiveRadiance+=vec3(.82,.37,.077)*uNight*reflectedBase;
      }
    `)
  }
  const grating = new MeshStandardMaterial({map:t.grate,roughness:.48,metalness:.67,alphaTest:.5})
  grating.onBeforeCompile = shader => {
    shader.uniforms.uOxide={value:t.rust}
    shader.uniforms.uNight=night
    const varying='varying vec4 vGrateRay; varying vec3 vGrateCoord;\n'
    shader.vertexShader = 'attribute float surfaceId; '+varying+shader.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
      vec3 beamX=instanceMatrix[0].xyz,beamZ=instanceMatrix[2].xyz;
      vec3 gratePosition=(instanceMatrix*vec4(position,1.)).xyz;
      vec3 eye=cameraPosition-modelMatrix[3].xyz-gratePosition;
      vGrateCoord=vec3(position.xz*vec2(length(beamX),length(beamZ))+fract(surfaceId)*17.,gratePosition.y);
      vMapUv=(position.xz+.5)*vec2(length(beamX),length(beamZ))/vec2(1.44,2.52);
      vGrateRay=vec4(dot(eye,normalize(beamX)),dot(eye,normalize(beamZ)),eye.y,abs(normal.y));`)
    // A grazing sightline through a slot hits the side of a steel bar. At
    // distance use a dark average instead of letting alpha-tested mip levels
    // erase entire stairs and catwalks underneath their handrails.
    shader.fragmentShader='uniform sampler2D uOxide; uniform float uNight;\n'+varying+shader.fragmentShader.replace('#include <map_fragment>',`
      vec2 grid=vMapUv*24.;
      vec2 pixelSpan=fwidth(grid);
      float distant=smoothstep(.24,1.,max(pixelSpan.x,pixelSpan.y));
      vec2 cell=fract(grid)-vec2(.596,.575);
      vec2 next=cell-vGrateRay.xy/max(abs(vGrateRay.z),.001)*vec2(.74,.21);
      vec2 sides=max(abs(next),abs(cell))-vec2(.404,.425);
      float face=texture2D(map,vMapUv).a;
      vec2 feather=clamp(.5*pixelSpan,.002,.32);
      vec2 bar=smoothstep(-feather,feather,sides);
      float solid=max(bar.x,bar.y);
      diffuseColor.a=mix(1.,mix(solid,1.,distant),vGrateRay.w);
      float daylight=clamp(abs(vGrateRay.z)/max(.001,length(vGrateRay.xyz)),0.,1.);
      vec3 oxide=texture2D(uOxide,vGrateCoord.xy*vec2(.94,.38)).rgb;
      float runoff=smoothstep(.15,.38,oxide.r)*(1.-.58*face);
      vec3 bars=mix(vec3(.103,.125,.135),vec3(.44,.49,.53),face);
      bars=mix(bars,vec3(.146,.073,.033),.59*runoff)*(.8+.42*oxide.b);
      diffuseColor.rgb*=mix(bars,vec3(.19,.221,.246)*(1.-.39*daylight),distant);
    `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      roughnessFactor=mix(.6-.32*face+.29*runoff,.5,distant);
    `).replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      totalEmissiveRadiance+=diffuseColor.rgb*vec3(.7,.63,.52)*uNight*smoothstep(4.,12.,vGrateCoord.z);
    `)
  }
  return {metal,grating,night,wet,armPose}
}

// One canvas atlas for all painted safety and station graphics.
function stencils(root: Group) {
  const canvas = document.createElement('canvas')
  canvas.width=1024; canvas.height=1024
  const ctx = canvas.getContext('2d')!
  const positions: number[] = [], uvs: number[] = [], indices: number[] = []
  const moving: number[] = []
  const atlas = new Map<string,number>()
  const add = (x:number,y:number,z:number,w:number,h:number,yaw:number,tag:string,bg='#333c44',fg='#dee4e3',cabin=false) => {
    const k = [tag,bg,fg].join('/')
    if (!atlas.has(k)) {
      const i=atlas.size
      atlas.set(k,i)
      ctx.save()
      ctx.translate(i%4*256,Math.floor(i/4)*96)
      ctx.fillStyle=bg;ctx.fillRect(0,0,256,96)
      ctx.fillStyle=fg;ctx.textAlign='center';ctx.textBaseline='middle'
      ctx.font='bold 65px sans-serif'
      ctx.fillText(tag,128,51,232)
      ctx.restore()
    }
    const i=atlas.get(k)!, u=i%4*256,v=Math.floor(i/4)*96
    const start = positions.length/3
    for (const [a,b] of [[0,0],[1,0],[1,1],[0,1]]) {
      if (cabin) moving.push(positions.length/3)
      positions.push(x+(a-.5)*w*Math.cos(yaw),y+(b-.5)*h,z-(a-.5)*w*Math.sin(yaw))
      uvs.push((u+3+250*a)/1024,1-(v+93-90*b)/1024)
    }
    indices.push(start,start+1,start+2,start,start+2,start+3)
  }
  function build() {
    const map = new CanvasTexture(canvas)
    map.colorSpace=SRGBColorSpace; map.anisotropy=4
    const geom = new BufferGeometry()
    geom.setAttribute('position',new Float32BufferAttribute(positions,3))
    geom.setAttribute('uv',new Float32BufferAttribute(uvs,2))
    geom.setIndex(indices)
    geom.computeVertexNormals()
    const markers = new Mesh(geom,new MeshStandardMaterial({map,roughness:.75}))
    markers.receiveShadow=true
    root.add(markers)
    return (floor:number) => {
      const attr=geom.getAttribute('position')
      for (const i of moving) attr.setY(i,positions[i*3+1]+floor)
      attr.needsUpdate=true
    }
  }
  return {add,build}
}
type Label = ReturnType<typeof stencils>['add']

function towerSteel(k:Kit, label:Label) {
  const z0=-18.5
  const {v4,bays,bayHeight:bay,sqdY,vehicle:{bridgeY,roofY}}=k.site
  const extension=roofY-V3.roofY, halfBay=bay/2
  const columnY=69.25+extension/2, columnLength=132.9+extension
  // Heavy corner members, splices and column shoes.
  for (const x of [-5.5,5.5]) for (const z of [z0-5.5,z0+5.5]) {
    k.box(x,1.18,z,2.35,2.36,2.35,concrete,Cement)
    k.box(x,2.58,z,1.95,.44,1.95,graphite)
    for(const dx of [-.79,.79])for(const dz of [-.79,.79]){
      k.box(x+dx,2.826,z+dz,.23,.052,.23,steel)
      k.bolt([x+dx,2.85,z+dz],[0,1,0],.081)
    }
    k.drum(x,columnY,z,.55,columnLength,0x868c90,Paint)
    for (let q=0;q<4;q++) {
      const a=q*TAU/4
      k.box(x+.535*Math.sin(a),columnY,z+.535*Math.cos(a),.47,columnLength,.067,0x92989d,Paint,0,a)
      k.box(x+.61*Math.sin(a),3.4,z+.61*Math.cos(a),.12,1.3,.55,steel,Paint,0,a)
    }
    for(let i=1;i<=bays;i++) {
      const y=bay*i
      for(const dy of [-.51,.51]) k.drum(x,y+dy,z,.593,.15,steel,Paint)
      k.box(x,y,z,1.16,.58,1.16,0x717a80)
    }
  }
  for (let side=0;side<4;side++) {
    const front=side===0
    k.frame = new Frame().pose(0,0,z0,side*TAU/4)
    const beam=(x1:number,y1:number,x2:number,y2:number,thick:number,c:number,z=5.49)=>{
      // Rolled I-section. The web sits in the truss plane, leaving a pair of
      // deep, shaded channels between the projecting flange edges.
      const dx=x2-x1,dy=y2-y1, inset=(thick+.047)*.5/Math.hypot(dx,dy)
      const depth=dy===0?.51:.306
      k.span([x1,y1,z],[x2,y2,z],thick,.092,c)
      for (const s of [-1,1]) {
        const x=dy*inset*s,y=-dx*inset*s
        k.span([x1+x,y1+y,z],[x2+x,y2+y,z],.068,depth,s>0?0x777f84:0x656f76)
      }
    }
    for(let i=0;i<bays;i++) {
      const y=i*bay
      if(!front) {
        const high=side===1&&i===bays-1 ? roofY-y-.52 : bay-.26
        const crossY=y+(high+.24)/2
        for(const s of [-1,1]) {
          // Leave an opening in the eastern cap truss for the L3 service arm.
          beam(s*5.05,y+.24,-s*5.05,y+high,.386,steel,5.5+.16*s)
          for(const dy of [1.9,13.2]) {
            if(dy>high)continue
            const xx=s*(5.05-(dy-.24)/(high-.24)*10.1)
            k.box(xx,y+dy,5.5+.16*s,.524,.16,.329,graphite,Paint,0,0,s*Math.atan2(10.1,high-.24))
          }
          k.gusset([s*5.07,y+.28,5.79],[-1.13*s,0,0],[0,1.46,0],.115,mill)
          k.gusset([s*5.07,y+high,5.79],[-1.13*s,0,0],[0,-1.46,0],.115,mill)
          for(const d of [.41,.74])k.bolt([s*4.8,y+d,5.85],[0,0,1],.063)
        }
        k.box(0,crossY,5.867,1.03,1.17,.12,steel)
        k.box(0,crossY,5.14,1.03,1.17,.116,mill)
        for (const x of [-.37,.37]) for (const dy of [-.39,.39])
          k.bolt([x,crossY+dy,5.926],[0,0,1],.065)
        beam(-5,y+bay,5,y+bay,.6,steel)
        k.box(0,crossY,5.065,10.65,.192,.145,graphite)
      } else {
        // Leave the front open at the lift, bridge and service decks.
        for(const s of [-1,1]) {
          k.box(s*4.77,y+halfBay,5.42,.32,bay,.45,steel)
          if(i>0 && (bridgeY<y||bridgeY>=y+bay)) {
            beam(s*4.95,y+.52,i===1?1.43*s:0,y+halfBay,.27,graphite)
            beam(s*4.95,y+bay-.5,0,y+halfBay,.27,graphite)
          }
        }
        if(i===1)beam(-1.43,y+halfBay,1.43,y+halfBay,.28,steel)
        // On V4 the tenth splice sits on the bridge threshold. Keep the
        // bearing below the grating rather than crossing the walking surface.
        const splice=y+bay-(y+bay===bridgeY?.35:0)
        beam(-5,splice,5,splice,.5,graphite)
        if(i===0) beam(-5,y+halfBay,5,y+halfBay,.42,steel)
      }
      for (const sideX of [-1,1]) {
        const x=sideX*4.7
        k.box(x,y+bay,5.8,.95,1.15,.08,steel)
        k.box(x,y+bay,5.86,.12,1.25,.16,0x8a9093)
        for (const dy of [bay-.38,bay+.38])
          k.box(sideX*4.39,y+dy,5.865,.109,.109,.082,light,Metal)
      }
    }
    // A narrow cable race, conductor clamps and service risers.
    if (side!==0) {
      // On the east wall use the aft column, clear of the L3 walkway.
      const edge=side===1?1:-1
      for (let i=0;i<4;i++) k.box((4.73-i*.15)*edge,columnY,6.06,.1,roofY,.085,i%2?steel:graphite)
      for(let i=0;i<roofY/3;i++) k.box(4.51*edge,3+i*3,6.14,.72,.081,.115,zinc,Metal)
    }
    for (const level of [3*bay,5*bay,sqdY,bridgeY,roofY]) {
      if(front) continue
      k.grate(0,level,6.4,13.7,1.25)
      k.box(0,level-.13,6.96,13.88,.26,.16,graphite)
      k.box(0,level-.101,5.806,13.7,.202,.139,steel)
      k.rail([level===roofY&&side===1?-3: -6.96,level,6.98],[6.96,level,6.98],zinc)
      if(side!==2 && !(level===roofY&&side===1)){
        const edge=side===1?-6.95:6.95
        k.rail([edge,level,5.804],[edge,level,6.98],zinc)
      }
      for (let i=-6;i<=6;i+=3)
        k.span([i,level-.2,6.94],[i,level-1.1,5.31],.13,.15,steel)
    }
    k.frame=undefined
  }
  for(const sign of [-1,1]) {
    // Twin front carriage tracks from base to crown.
    const x=sign*5.19
    k.box(x,69.42+extension/2,-12.32,.54,roofY+.12,.41,graphite)
    k.box(x,69.42+extension/2,-12.076,.29,roofY+.12,.12,light,Metal)
    for (let y=3.83;y<roofY+3;y+=3.32) k.box(x,y,-12.29,.85,.15,.46,steel)
    for (let i=0;i<3;i++) {
      k.tube([sign*(4.41+i*.18),4.5,-12.18],[sign*(4.41+i*.18),roofY+2.55,-12.18],.054,graphite,WireRope)
      k.drum(sign*(4.41+i*.18),roofY+2.3,-12.84,.74,.135,steel,Metal,0,Math.PI/2)
    }
  }
  // Pipe racks occupy the east side of the central void.
  for(let i=0;i<6;i++) {
    const x=4.22+(i%2)*.52,z=-15.27-Math.floor(i/2)*.67
    k.drum(x,(roofY-.52)/2,z,i<2?.21:.14,roofY-.52,i%3?steel:zinc)
    for(let l=0;l<bays;l++) k.tube([x,l*bay+3,z],[x,l*bay+3.24,z],.26,graphite)
  }
  // External insulated risers on the aft side of the eastern truss. The
  // guides only grip at each splice, leaving room for thermal expansion.
  for(let i=0;i<3;i++){
    const z=-22.62+i*.684,r=i===0?.154:i===1?.237:.196
    const top=roofY+3.03-i*.514
    k.drum(6.234,(10.42+top)*.5,z,r,top-10.42,i===0?graphite:i===1?0xa7acae:zinc)
    k.tube([6.24,top,z],[4.16,top,z],r,i===1?light:steel)
    k.box(4.2,top,z,.46,.576,.67,mill)
    for(let j=1;j<bays;j++){
      const y=j*bay
      k.tube([6.234,y-.342,z],[6.234,y+.308,z],r+.027,mill)
      k.tube([6.234,y+.316,z],[6.234,y+.4,z],r+.046,zinc)
      k.tube([6.234,y+7.068,z],[6.234,y+7.205,z],r+.018,steel)
      if(i===0){
        k.box(6.025,y,z+.684,1.247,.182,2.202,graphite)
        k.box(6.579,y,z+.684,.098,.333,2.26,steel)
        for(const dz of [-.961,.961])k.bolt([6.625,y,z+.684+dz],[1,0,0],.067)
      }
    }
  }
  for(let i=0;i<bays;i++) {
    const y=i*bay+4
    k.box(4.65,y,-15.94,1.36,.22,2,graphite)
    k.box(0,y+10.91,-18.56,10.55,.294,.216,steel)
    k.box(.25,y+10.67,-18.56,2.71,.194,.25,0xffefcc,Lamp)
    k.box(4.68,y+2.95,-16.73,.41,5.49,2.02,graphite)
    for(let j=0;j<6;j++)k.box(4.94,y+1.03+j*.41,-16.73,.135,.194,1.84,steel)
    for(const side of [-1,1]) {
      // The luminaires hang from the transom, including those between decks.
      k.box(side*4.93,y+10.86,-19.16,.19,.218,1.64,graphite)
      k.box(side*4.93,y+10.43,-19.74,.135,.878,.135,steel)
      k.box(side*4.85,y+9.38,-19.74,.28,1.31,1.34,black)
      k.box(side*4.95,y+9.41,-19.74,.21,.97,1.11,steel)
      k.box(side*4.95,y+9.91,-19.74,.34,.091,1.12,0xffeed1,Lamp)
      k.lamps.push([side*5.14,y+9.91,-19.74,5.6,0xffeed1])
    }
  }
  for(const x of [-6.1,6.1]) for (const z of [-24.6,-12.4]) {
    const s=Math.sign(x)
    k.box(x,71.9,z,1.02,.13,1.29,graphite)
    k.lamps.push([x+s*.28,72.326,z,16,0xe0eeff])
    k.span([x-s*.72,70.68,z],[x+s*.39,71.87,z],.135,.125,steel)
    for(const a of [-1,1]) {
      k.box(x,72.37,z+a*.35,.37,.88,.68,graphite,Paint,0,-s*a*.22,s*-.3)
      k.box(x+s*.173,72.326,z+a*.39,.085,.77,.56,0xf6f8ff,Lamp,0,-s*a*.22,s*-.3)
      k.box(x+s*.164,72.777,z+a*.39,.52,.062,.76,mill,Paint,0,-s*a*.22,s*-.3)
    }
  }
  // Lift the complete crown assembly without stretching the shield or sheaves.
  k.frame=new Frame().pose(0,extension,0)
  k.box(0,136,z0,13.37,.64,13.37,graphite,Paint,.065)
  k.box(0,136.39,z0,13.49,.185,13.47,0x74787a,Paint,.065)
  for(let i=-6;i<=6;i++) {
    k.box(i,136.51,z0,.095,.091,13.42,steel,Paint,.065)
    k.box(i,135.52,z0,.19,.35,13.25,steel,Paint,.065)
  }
  for(const s of [-1,1]) {
    k.box(0,134.21,z0+s*5.99,12.5,.39,.36,steel)
    const zDrum=z0+s*3.2
    k.tube([-6.07,134.78,zDrum],[6.07,134.78,zDrum],.202,zinc)
    for(let i=-3;i<3;i++) {
      k.span([2*i,134,z0+s*5.99],[2*i+2,135.93,z0+s*5.99],.18,.24,zinc)
      // Wire rope is wound continuously in local drum coordinates.
      const x=2*i+1
      k.drum(x,134.78,zDrum,.615,.89,steel,WireRope,0,Math.PI/2)
      for(const a of [-1,1]){
        k.drum(x+a*.49,134.78,zDrum,.77,.092,mill,Metal,0,Math.PI/2)
        k.drum(x+a*.576,134.78,zDrum,.34,.084,zinc,Metal,0,Math.PI/2)
      }
      k.box(x+.73,134.96,zDrum,.165,1.23,.78,mill)
      k.box(x+.73,134.357,zDrum,.253,.163,.89,zinc,Metal)
      k.box(x,135.445,z0+s*5.835,.15,.41,1.89,graphite)
      if(s===1){
        k.hose([[x,134.12,zDrum],[x,133.98,zDrum+1.24],[x,134.56,-13.03],[Math.sign(x)*4.53,134.56,-12.69]],.043)
      }
    }
    k.box(s*6.08,134.28,z0,.32,.37,12.4,steel)
    for(const x of [-3.87,3.87]) {
      k.box(x,134.6,z0+s*6.45,.99,.51,.41,graphite,Paint,s*.56)
      k.box(x,134.49,z0+s*6.625,.81,.36,.087,0xfff0d5,Lamp,s*.56)
      k.box(x,134.8,z0+s*6.56,1.04,.047,.56,steel,Paint,s*.41)
    }
    for(const x of [-5.9,5.9]) {
      k.drum(x,136.84,z0+s*5.91,.12,.76,graphite)
      k.dome(x,137.22,z0+s*5.91,.12,.18,.12,0xff321a,LED)
      k.lamps.push([x,137.32+extension,z0+s*5.91,4.8,0xff300a])
    }
  }
  k.drum(0,141.2,z0,.09,9.43,zinc)
  k.drum(0,138.2,z0,.25,3.8,steel)
  for(const x of [-4,4]) for(const z of [-4,4])
    k.tube([0,144.89,z0],[x,136.39,z0+z],.014,steel)
  k.dome(0,v4?145.82:145.93,z0,.15,.18,.15,0xff321a,LED)
  k.lamps.push([0,roofY+14,z0,5.1,0xff300a])
  k.frame=undefined

  for (const side of [-1,1]) {
    const x=side*6.14
    k.box(x,5.3,-18.5,.56,10.6,11.5,concrete,Cement)
    for(let i=-5;i<6;i++) k.box(x+side*.29,5.43,-18.5+i,.037,10.31,.035,steel)
    k.box(x+side*.1,8.62,-18.5,.55,2.3,7.3,graphite)
    for(let i=0;i<11;i++) k.box(x+side*.39,7.62+i*.2,-18.5,.14,.089,7.42,steel)
    label(x+side*.311,4.7,-18.4,3.24,1.7,side*Math.PI/2,'02','#737473','#dad9cc')
  }
  k.box(0,5.31,-24.4,11.97,10.62,.64,concrete,Cement)
  for (const x of [3.17,4.39]) {
    k.box(x,3.85,-12.96,1.1,7.7,.78,concrete,Cement)
    k.box(x,2.11,-12.54,.91,3.71,.14,0x62686b)
    for(let i=0;i<6;i++) k.box(x,.69+i*.13,-12.447,.78,.058,.032,graphite)
  }
  k.box(0,4.36,-12.45,10.5,.54,1.77,steel)
  k.box(0,4.01,-11.87,1.86,.095,.16,0xffe9bb,Lamp)
  label(0,4.34,-11.54,2.6,.43,0,v4?'OLIT  •  04':'OLIT  •  03')
}

function stairwell(k:Kit,label:Label) {
  const {stairY,stops,landings,flights,vehicle:{bridgeY,roofY}}=k.site
  for(let i=0;i<flights;i++) {
    const dir=i%2 ? -1 : 1
    const x=-2.6*dir,y=stairY(i),rise=stairY(i+1)-y,z=i%2 ? -20.2 : -22
    for(let j=0;j<17;j++) {
      const xx=x+(j+.5)*5.2/17*dir,yy=y+(j+1)*rise/17
      k.grate(xx,yy,z,.322,1.56)
      k.box(xx-dir*.142,yy-.039,z,.038,.081,1.59,j%17===16?yellow:zinc)
    }
    for(const offset of [-.808,.808]) {
      const zz=z+offset
      k.span([x,y-.116,zz],[-x,y+rise-.116,zz],.234,.09,graphite)
      k.rail([x,y+.06,zz],[-x,y+.06+rise,zz],zinc,1.08,true)
    }
    const end = dir*4.49,next=y+rise
    k.grate(dir*3.55,next,-21.1,1.9,3.59)
    for (const zz of [-22.87,-19.33]) {
      k.box(dir*3.55,next-.135,zz,1.92,.27,.102,steel)
      if(zz<-20 || !landings.includes(i+1))
        k.rail([-x,next,zz],[end,next,zz],zinc)
    }
    k.rail([end,next,-22.87],[end,next,-19.33])
    for(const xx of [-x,end]) k.box(xx,next-.133,-21.1,.12,.27,3.66,graphite)
    k.span([dir*4.92,next-1.17,-21.12],[dir*2.87,next-.2,-21.12],.145,.145,steel)
    k.box(end,next-.21,-21.1,.17,.14,1.01,0xfff0c9,Lamp)
  }
  // Doorways remain clear between the shaft, landings and the access arm.
  for(const [n,y] of stops.entries()){
    if (y>0) {
      k.grate(1.89,y,-15.87,7.68,6.74)
      k.grate(-3.83,y,-17.88,3.79,2.72)
      k.grate(-3.83,y,-13.04,3.79,1.08)
      k.grate(-5.32,y,-15.05,.8,2.97)
      k.box(.382,y-.185,-12.53,10.88,.37,.22,graphite)
      k.box(0,y-.185,-19.14,11.42,.37,.2,steel)
      for (const x of [-1.99,1.64,4.44])
        k.box(x,y-.194,-15.8,.218,.38,6.66,steel)
      for (const s of [-1,1]) {
        k.rail([s*5.68,y,y===roofY&&s>0?-15.5:-12.55],[s*5.68,y,-19.11],zinc,1.1,true)
        k.rail([s*(y===bridgeY||y===20?1.15:.01),y,-12.45],[s*5.68,y,-12.45],zinc,1.1,true)
      }
      k.rail([-2.51,y,-19.15],[2.51,y,-19.15],zinc)
      if(y===20){
        k.grate(0,y,-11.75,2.3,1.55)
        for(const s of [-1,1]){
          k.rail([s*1.12,y,-12.47],[s*1.12,y,-11.01],zinc,1.1,true)
          k.box(s*1.09,y-.13,-11.75,.13,.26,1.56,yellow)
        }
      }
      // Two intermediate access ramps connect the stepped landings to the lift.
      if (y===20 || y===bridgeY) {
        const landing=landings[n], y1=stairY(landing), x=landing%2?3.5:-3.5
        k.span([x,y1-.08,-19.36],[x,y-.08,-17.05],1.83,.16,steel)
      }
    }
    k.box(-2.15,y+1.02,-13.86,.26,2.04,.28,graphite)
    k.box(-2.15,y+1.49,-13.702,.43,.49,.085,steel)
    k.box(-2.15,y+1.26,-13.64,.168,.142,.081,0xffbb3c,LED)
    k.box(-1.98,y+1.26,-13.86,.078,.142,.168,0xffbb3c,LED)
    label(-2.15,y+1.59,-13.646,.392,.182,0,'L'+n)
    label(-1.997,y+1.59,-13.86,.28,.166,Math.PI/2,'L'+n)
    k.box(-3.52,y+3.29,-13.66,2.74,.45,.217,graphite)
    label(-3.52,y+3.29,-13.539,1.65,.364,0,'L'+n+'   '+y+' m')
    k.box(-3.52,y+3.023,-13.63,1.42,.054,.087,0xf9ecd3,LED)
  }
  const shaft=roofY+3.14
  for(const x of [-4.82,-2.18]) for (const z of [-16.32,-13.68]) {
    k.box(x,shaft/2,z,.122,shaft,.122,graphite)
    k.box(x+.06,shaft/2,z,.03,shaft,.079,light,Metal)
  }
  for(let i=0;i<Math.floor(shaft/3);i++){
    const y=i*3
    k.box(-4.8,y,-15,.11,.12,2.6,steel)
    k.box(-3.51,y,-16.3,2.64,.12,.11,steel)
    k.span([-4.8,y,-16.3],[-4.8,y+3,-13.7],.067,.067,steel)
    k.span([-4.8,y,-16.3],[-2.2,y+3,-16.3],.067,.067,steel)
  }
}

function elevator(k:Kit,label:Label) {
  const cabin = k.frame = new Frame().pose(-3.5,0,-15)
  k.box(0,-.078,0,2.42,.14,2.4,graphite)
  k.grate(0,0,0,2.39,2.39)
  k.box(0,2.761,0,2.4,.15,2.4,steel)
  k.box(0,2.65,0,1.1,.075,.3,0xffeed4,LED)
  for(const s of [-1,1]){
    k.box(s*1.138,.012,0,.116,.024,2.4,yellow)
    k.box(0,.012,s*1.138,2.4,.024,.116,yellow)
    for(const b of [-1,1]) k.box(s*1.15,1.36,b*1.15,.105,2.72,.105,steel)
    for(let i=-9;i<=9;i++){
      const d=i*.12
      if (s===1) {
        k.box(d,1.34,-1.139,.019,2.67,.023,zinc,Metal)
        k.box(-1.139,1.34,d,.023,2.67,.019,zinc,Metal)
      } else {
        k.box(0,d+1.33,-1.15,2.26,.022,.025,zinc,Metal)
        k.box(-1.15,d+1.33,0,.025,.022,2.26,zinc,Metal)
      }
    }
  }
  k.box(-1.09,1.12,0,.091,.087,2.27,yellow)
  k.box(0,1.12,-1.09,2.27,.087,.091,yellow)
  k.box(.8,1.4,-1.045,.361,.97,.22,graphite)
  for(let n=0;n<4;n++) {
    k.box(.8,1.1+n*.2,-.924,.235,.125,.032,0x81d2f6,LED)
    label(-2.7,1.1+n*.2,-15.901,.215,.105,0,'L'+n,'#15313c','#b9ebff',true)
  }
  k.box(0,2.14,-1.084,1.29,.273,.07,black)
  label(-3.5,2.14,-16.04,1.17,.225,0,k.site.v4?'OLIT-04   /   LIFT':'OLIT-03   /   LIFT','#222c33','#d4dbdf',true)
  k.dome(0,2.901,0,.16,.193,.16,0xffb329,LED)
  const gates: Frame[]=[]
  for(const s of [0,1]){
    const gate = k.frame = new Frame().pose(-3.5,0,-15,s*Math.PI/2)
    gates.push(gate)
    k.box(0,1.13,1.14,2.18,.11,.069,yellow)
    k.box(0,2.24,1.14,2.18,.106,.069,yellow)
    for(let j=-6;j<=6;j++) k.box(j*.168,1.12,1.14,.021,2.22,.039,steel)
    for(let j=0;j<8;j++) k.box(0,j*.27+.11,1.143,2.16,.027,.037,zinc,Metal)
  }
  k.frame=undefined
  return (y:number,open:number) => {
    cabin.pose(-3.5,y,-15)
    for(let i=0;i<2;i++) gates[i].pose(-3.5-2.19*open*(1-i),y,-15-2.19*open*i,i*Math.PI/2)
  }
}

// Bolted galvanized rail with socket feet, split clamps, upper tee pieces
// and a rolled lower kick plate. The frame's origin is the walking surface.
function serviceRail(k:Kit,x:number,z:number,endX:number,endZ:number,kick=steel) {
  const dx=endX-x,dz=endZ-z,len=Math.hypot(dx,dz)
  const count=Math.ceil(len/1.84),ux=dx/len,uz=dz/len
  for (let i=0;i<=count;i++){
    const a=x+dx*i/count,b=z+dz*i/count
    k.tube([a,0,b],[a,1.089,b],.036,0x9ca6ac)
    k.box(a,.018,b,.185,.036,.185,graphite)
    k.box(a,.044,b,.171,.024,.171,zinc,Metal)
    k.tube([a,.053,b],[a,.167,b],.054,mill)
    k.tube([a,.146,b],[a,.17,b],.057,zinc)
    k.tube([a,.17,b],[a,.18,b],.042,black,Rubber)
    for(const s of [-1,1])k.bolt([a+s*.062,.056,b+s*.062],[0,1,0],.016)
    for(const h of [.55,1.087]){
      k.tube([a,h-.074,b],[a,h+.008,b],.045,steel)
      const half=h>.8?.073:.063
      k.tube([a-ux*half,h,b-uz*half],[a+ux*half,h,b+uz*half],h>.8?.048:.04,zinc)
      k.bolt([a-uz*.042,h,b+ux*.042],[-uz,0,ux],.013,steel)
      if(i===0||i===count){
        const t=i===0?-1:1
        k.span([a+ux*half*t,h,b+uz*half*t],[a+ux*(half+.008)*t,h,b+uz*(half+.008)*t],
          .037,.037,graphite,Metal,'nut')
      }
    }
  }
  for(const h of [.55,1.087]){
    const r=h>.8?.041:.032
    k.span([x,h,z],[endX,h,endZ],r,r,0xb5bfc3,Metal,'drum')
  }
  k.span([x,.075,z],[endX,.075,endZ],dx===0?.032:.145,dx===0?.145:.032,kick)
  k.span([x,.144,z],[endX,.144,endZ],dx===0?.044:.012,dx===0?.012:.044,zinc,Metal)
}

// The maintenance gallery retracts above the carriage before launch. The
// outer platform is close enough to the eye that each load bar is modeled.
function gallery(k: Kit) {
  const level=k.site.vehicle.roofY, hubX=17.3, hubZ=-14.25, reach=24.65
  function guard(x:number,z:number,endX:number,endZ:number) {
    serviceRail(k,x,z,endX,endZ)
  }
  const link=k.frame=new Frame().pose(hubX,level,hubZ)
  k.grate(-4.575,0,0,11.45,2.3)
  for(const s of [-1,1]){
    k.box(-4.54,-.175,s*1.072,11.36,.35,.17,steel)
    k.span([-11.77,-4.7,s*1.05],[1.02,-.25,s*1.05],.24,.24,graphite)
    k.tube([-11.25,-2.03,s*1.05],[-.34,-.22,s*1.05],.09,zinc)
    for(let i=0;i<6;i++) {
      const x=-10.88+i*1.8, y=-4.4+i*.625
      k.span([x,-.31,s*1.05],[x,y,s*1.05],.18,.19,steel)
      k.span([x,y,s*1.05],[x+1.8,-.31,s*1.05],.14,.14,graphite)
    }
  }
  guard(-10.35,-1.15,1.15,-1.15)
  guard(-10.35,1.15,-1.15,1.15)
  guard(1.15,-1.15,1.15,1.15)
  const boom=k.frame=new Frame().pose(hubX,level,hubZ)
  k.grate(0,0,reach/2,2.28,reach-2.3)
  for(const s of [-1,1]){
    const x=s*1.077
    guard(1.15*s,1.15,1.15*s,reach-1.15)
    k.box(x,-.17,reach/2,.174,.33,reach-2.27,graphite)
    k.box(x,-1.31,reach/2,.139,.154,reach-2.27,steel)
    for(let i=0;i<14;i++) {
      const z=1.15+i*(reach-2.3)/14
      k.span([x,-.31,z],[x,-1.31,z+1.6],.12,.11,steel)
      k.box(x,-.79,z,.106,1,.129,zinc)
      k.box(0,-.17,z,2.21,.19,.126,graphite)
    }
    k.tube([x,-.27,1.17],[x,-.27,reach-1.09],.072,light)
  }
  const catwalk=k.frame=new Frame().pose(10.225,level,hubZ+reach)
  for(let i=0;i<=39;i++){
    const z=-1.14+i*(2.28/39)
    k.box(0,-.032,z,16.45,.064,.012,i%3===0?light:zinc,Metal)
  }
  for(let i=0;i<=137;i++) k.box(i*.12-8.22,-.013,0,.011,.026,2.293,light,Metal)
  for(const s of [-1,1]){
    const z=s*1.104
    k.box(0,-.214,z,16.45,.411,.124,graphite)
    k.box(0,-.396,z,16.45,.061,.231,zinc)
    k.box(0,-.047,z,16.45,.076,.194,steel)
    k.span([7.1,-1.28,z],[-8.135,-.36,z],.159,.17,steel)
    k.tube([7,-1.18,z],[.15,-.31,z],.081,light)
    guard(s*8.225,-1.15,s*8.225,1.15)
  }
  guard(-8.225,-1.15,5.925,-1.15)
  for(let i=-6;i<=6;i++) {
    k.box(i*1.24,-.15,0,.12,.173,2.28,graphite)
    k.box(i*1.24,-.036,0,.045,.076,2.28,steel)
    k.box(i*1.24,-.011,0,.016,.026,2.28,zinc,Metal)
    for(const s of [-1,1]) {
      const x=i*1.24
      k.box(x,.006,s*.968,.103,.014,.075,steel)
      k.bolt([x,.014,s*.968],[0,1,0],.021,zinc)
      k.box(x,-.191,s*1.184,.175,.35,.036,mill)
    }
    if(i%3===0) k.box(i*1.24,-.26,.005,.16,.061,1.38,0xffefda,Lamp)
  }
  guard(-8.225,1.15,8.225,1.15)
  k.frame=undefined
  return (stow:number) => {
    const extension=1-.88*stow,sx=1-.78*stow
    const x=5.6+(hubX-5.6)*sx
    link.telescope(x,level,hubZ,sx,1)
    boom.telescope(x,level,hubZ+1.15*(1-extension),sx,extension)
    catwalk.telescope(x-7.075*sx,level,hubZ+reach*extension+2.3*(1-extension),sx,1)
  }
}

// Fixed relative to the moving arm. Pipes on the inboard face are kept
// within the web where the arm passes the Starship's cylindrical section.
function armHardware(k:Kit, outside:number) {
  for(const s of [-1,1]) {
    const face=s*.79, axis:Point=[s,0,0]
    k.box(.682*s,-.24,14.69,.076,.124,29.53,mill)
    k.box(.665*s,-.655,14.65,.093,.075,29.44,zinc,Metal)
    for(let j=0;j<8;j++) {
      const z=3.38*j,low=-5.74+z*.054
      k.gusset([face,low+.048,z-.17],[0,0,1.08],[0,1.23,0],.071,mill)
      k.gusset([face,-.83,z-.19],[0,0,.83],[0,-.94,0],.071,steel)
      k.box(face,-.86,z,.082,.15,.75,zinc,Metal)
      k.box(.755*s,(low-.95)/2,z,.081,-low-.95,.477,mill)
      k.span([.744*s,-.876,z+3.25],[.744*s,low+.06,z],.061,.452,mill)
      k.span([.814*s,low+.11,z+.79],[.814*s,low+.935,z+.13],.05,.074,zinc,Metal)
      for(const d of [0,.27]) {
        k.bolt([.824*s,low+.225,z+d],axis,.056)
        k.bolt([.824*s,-1.088,z+d],axis,.048)
      }
      k.bolt([.824*s,low+.613,z],axis,.052)
      k.box(.408*s,-.021,z+1.64,.366,.067,.24,steel)
      k.bolt([.558*s,.016,z+1.64],[0,1,0],.04)
      k.box(.68*s,-.39,z+.81,.13,.215,.67,graphite)
      k.box(.748*s,-.385,z+.81,.015,.061,.57,j%3===0?0xde9d3b:0x9ca5a6)
      // Replaceable lower chord sleeves and bolted rail keepers, clear of
      // the wheel flange as the loaded saddle travels out along the arm.
      k.tube([s*.519,low+.016,z+.215],[s*.519,low+.033,z+.571],.23,mill)
      k.tube([s*.519,low+.03,z+.54],[s*.519,low+.035,z+.625],.239,zinc)
      for(const gap of [.317,3.056]){
        k.box(.499*s,.006,z+gap,.169,.064,.314,steel)
        k.bolt([.515*s,.038,z+gap],[0,1,0],.046)
      }
    }
    for(const z of [5.32,15.35,24.51]) {
      k.flange([.786*s,-.73,z],[0,0,1],.085)
      k.tube([.756*s,-.97,z-.13],[.756*s,-.97,z+.13],.069,steel)
    }
    // Twin push cylinders and hoses routed around the point of articulation.
    k.flange([.704*s,-7.86,3.85],[0,.693,.72],.24)
    k.tube([.812*s,-10.88,.71],[.812*s,-8.18,3.54],.031,light)
    for(let j=0;j<3;j++) {
      const x=s*(.8+.119*j)
      k.hose([[x,-2.23,.35],[x+s*1.07,-7.31,.92],
        [x+s*.67,-8.64,2.98],[x,-8.17,3.51]],.045,11)
      k.hose([[x,-1.14,1.3],[x+s*.91,-2.71,2.32],
        [x+s*.54,-3.82,3.92],[x,-.91,4.87]],j===2?.046:.033,9)
    }
    if(s===outside) {
      // Clipped rigid feed and return pipes, with visible couplings at the
      // service blocks. The flexible loops below can move with the joints.
      for(const h of [-.29,-.472]){
        k.tube([.818*s,h,.71],[.818*s,h,26.819],.061,h<-.4?zinc:steel)
        for(const z of [5.37,12.15,18.84,24.89]){
          k.tube([.818*s,h,z-.165],[.818*s,h,z+.165],.082,boltZinc)
          k.tube([.818*s,h,z-.034],[.818*s,h,z+.034],.087,mill)
        }
      }
      for(let j=0;j<16;j++){
        const z=.719+1.736*j
        k.box(.747*s,-.382,z,.184,.367,.093,mill)
        k.box(.892*s,-.382,z,.046,.399,.11,zinc,Metal)
        k.bolt([.913*s,-.382,z],axis,.032,steel)
      }
      for(const z of [5.37,12.15,18.84]) {
        for(let i=0;i<3;i++) {
          const x=(.89+i*.073)*s, dip=1.64+i*.21
          k.hose([[x,-.86,z],[x,-dip,z+1.45],[x,-dip,z+4.92],[x,-.86,z+6.05]],
            i===0?.044:.029,8,i===1?0x4f5559:hoseBlack)
        }
        k.box(.906*s,-.91,z,.49,.48,.31,mill)
        k.box(.906*s,-.91,z+6.05,.49,.48,.31,mill)
      }
    }
    k.gusset([.717*s,-.82,26.78],[0,0,1.57],[0,-1.39,0],.107,steel)
    k.gusset([.728*s,-4.15,26.76],[0,0,.72],[0,1.19,0],.084,mill)
    k.box(.694*s,-.34,28.55,.098,.34,1.64,yellow,Warning)
  }
  for(const z of workLights){
    k.box(0,-.904,z,1.83,.32,.68,black)
    k.box(0,-1.09,z,1.68,.065,.56,steel)
    for(const x of [-.39,.39])k.box(x,-1.131,z,.679,.033,.442,0xffedc8,Lamp)
    const s=outside
    k.box(1.01*s,-.854,z,.21,.307,.681,mill,Paint,0,0,-s*.35)
    k.box(1.115*s,-.889,z,.026,.197,.593,0xffbd53,Lamp,0,0,-s*.35)
    k.box(1.068*s,-.716,z,.321,.039,.747,steel,Paint,0,0,-s*.35)
  }
  k.flange([0,-.44,30.24],[0,0,1],.21,8)
  k.drum(0,-.44,30.597,.234,.123,mill,Metal,Math.PI/2)
  k.drum(0,-.44,31.191,.177,.123,zinc,Metal,Math.PI/2)
  k.span([0,-.44,31.18],[0,-.44,31.29],.159,.159,black,Paint,'drum')
}

function bridgeDeck(k:Kit) {
  // Individual serrated load bars catch sunlight and cast shadows below.
  for(let i=0;i<39;i++) k.box(-1.064+i*.056,-.033,4.045,.012,.066,8.09,
    i%3===0?0x98a1a3:0x838e95,Metal)
  for(let i=0;i<=76;i++) k.box(0,-.015,.106*i,2.18,.03,.012,light,Metal)
  for(let i=0;i<12;i++){
    const z=i*.73
    k.box(0,-.145,z,2.19,.16,.11,steel)
    k.box(0,-.023,z,2.16,.046,.042,mill)
    for(const s of [-1,1]) {
      k.box(.88*s,.003,z,.093,.012,.078,steel)
      k.bolt([.88*s,.009,z],[0,1,0],.018,zinc)
    }
  }
  for(const s of [-1,1]) {
    serviceRail(k,1.119*s,0,1.119*s,8.08,0xad8643)
    k.box(1.094*s,-.029,4.068,.203,.073,8.18,graphite)
    k.box(1.059*s,.011,4.065,.065,.013,8.13,0xba9248)
    k.tube([1.208*s,.089,.36],[1.208*s,.089,7.82],.029,hoseBlack,Rubber)
    for(const z of [.47,2.94,5.41,7.88]) {
      k.box(1.088*s,.21,z,.119,.174,.362,mill)
      k.box(1.019*s,.211,z,.028,.118,.313,black)
      k.box(.998*s,.21,z,.017,.062,.215,0xbad6ed,LED)
      for(const d of [-.127,.127])k.bolt([1.002*s,.212,z+d],[-s,0,0],.013)
    }
    k.box(1.083*s,.278,7.34,.083,.163,.88,yellow,Warning)
    k.tube([1.155*s,.142,6.71],[1.155*s,.53,6.71],.063,graphite)
    k.tube([1.155*s,.48,6.71],[1.155*s,.591,6.71],.064,0xffb743,LED)
    k.box(1.192*s,.28,1.89,.208,.325,.474,steel)
    k.hose([[1.208*s,.154,1.92],[1.407*s,-.812,2.23],
      [1.314*s,-.723,4.96],[1.211*s,.051,5.64]],.028)
  }
  k.box(0,-.028,8.11,2.21,.056,.28,zinc,Metal)
  k.box(0,.005,7.98,2.04,.011,.069,yellow,Warning)
}

function mechanisms(k: Kit) {
  const {sqdY,vehicle:{bridgeY,idleRail}}=k.site
  const beamHeight=idleRail-BEARING_HEIGHT
  // Rack-and-pinion carriage. The guide shoes and backs of the trusses travel together.
  const car = k.frame = new Frame().pose(0,beamHeight,-11.36)
  // Crew passage is a real opening in the carriage. Keep every brace
  // outside the bridge envelope (x ±1.2, local y −5 through −2.7).
  for(const dy of [-.8,-5.78,-12.1]){
    k.box(0,dy,0,12.84,.67,1.64,graphite)
    for(const a of [-1,1])k.box(0,dy+.327*a,0,12.96,.095,1.79,steel)
  }
  for (const s of [-1,1]){
    k.box(5.11*s,-6,0,1.87,13.1,1.81,graphite)
    k.box(5.11*s,-6,1.04,1.31,13.1,.32,steel)
    k.span([5.04*s,-11.52,0],[-4.98*s,-6.12,0],.53,.62,black)
    k.span([5.04*s,-5.5,0],[1.42*s,-1.11,0],.48,.52,mill)
    k.box(1.68*s,-3.28,0,.49,4.35,1.48,steel)
    k.box(1.68*s,-3.28,.78,.67,4.41,.11,graphite)
    k.box(1.68*s,-5.18,.77,.84,.61,.23,steel)
    k.gusset([1.95*s,-1.15,.76],[1.43*s,0,0],[0,-1.43,0],.136,mill)
    k.gusset([1.95*s,-5.44,.76],[1.39*s,0,0],[0,1.18,0],.136,mill)
    for(let i=0;i<8;i++)k.bolt([1.68*s,-1.62-i*.46,.84],[0,0,1],.052)
    for(const y of [-1.1,-4.4,-11.9]) {
      k.box(5.11*s,y,-.15,2.27,1.72,2.09,0x424b54)
      k.drum(5.11*s,y,.75,1.04,1.82,black,Paint)
      k.drum(5.11*s,y+.95,.75,.73,.16,zinc)
      k.drum(6.29*s,y,-.36,.61,.65,black,Metal,0,Math.PI/2)
      k.drum(6.62*s,y,-.36,.34,.093,steel,Metal,0,Math.PI/2)
      for(let i=0;i<8;i++){
        const a=TAU*i/8
        k.bolt([6.618*s,y+.463*Math.cos(a),-.36+.463*Math.sin(a)],[s,0,0],.072)
      }
      k.box(5.05*s,y+1.05,.81,.36,.31,1.65,graphite)
    }
    k.box(5.13*s,-7.8,1.187,1.316,3.64,.753,black)
    for(let i=0;i<12;i++) k.box(5.13*s,-9.285+i*.26,1.584,1.192,.122,.103,mill)
    k.box(5.13*s,-6.151,1.59,1.07,.16,.11,0xf7b243,Lamp)
    for(let i=0;i<4;i++){
      const x=s*(5.99+i*.153)
      k.hose([[x,-1.25,-.51],[x+s*.784,-2.21,-1.53],[x+s*.965,-5.54,.516],[x,-6.21,1.22]],.063,10)
    }
  }
  // Outboard guide extensions let the open arms pass the grid fins.
  for(const sign of [-1,1]){
    for(const y of [-.7,-5.6,-11.6]){
      k.box(6.9*sign,y,0,3.5,.76,1.25,graphite)
      k.box(6.9*sign,y+.34,0,3.58,.12,1.35,zinc,Metal)
    }
  }
  const pairs = [-1,1].map(s=>{
    const arm = k.frame = new Frame().pose(pivotX*s,beamHeight,-10.6)
    const c=0x363e47
    k.box(0,-.42,14.79,1.31,.57,29.76,black)
    k.box(0,-.077,14.77,1.05,.117,29.86,steel,Metal)
    for (const side of [-1,1]){
      const x=.61*side
      k.box(x,-.76,14.4,.19,.32,29.14,graphite)
      k.box(x*.59,.006,14.46,.234,.053,29.2,mill)
      k.box(x*.59,.082,14.46,.112,.101,29.2,steel,Metal)
      k.box(x*.59,.142,14.46,.17,.051,29.2,light,Chrome)
      k.tube([x*.85,-5.73,0],[x*.85,-4.27,27.1],.217,c,Paint)
      for(let j=0;j<8;j++){
        const z=j*3.38,low=-5.74+z*.054
        k.span([x,-.83,z],[x,low,z],.32,.39,c)
        k.span([x,-.79,z+3.31],[x,low,z],.277,.32,graphite)
        k.box(x,-.85,z,.29,.45,.66,steel)
        k.box(x,low+.14,z,.33,.59,.64,steel)
        k.box(x*1.33,-.91,z,.116,.174,.23,zinc,Metal)
      }
      k.span([x,-.63,27.02],[x,-4.26,27.02],.31,.31,c)
      k.span([x,-4.25,27.02],[x,-.59,29.02],.27,.27,graphite)
      k.span([x,-11.95,0],[x,-5.19,8.62],.52,.54,c)
      k.span([x,-9.45,.5],[x,-5.52,4.48],.38,.4,steel)
      k.tube([x*1.27,-11.09,.61],[x*1.27,-5.25,6.99],.135,light,Chrome)
      k.tube([x*1.14,-11.29,0],[x*1.14,-7.86,3.85],.247,black)
      k.tube([x*1.29,-.73,4.82],[x*1.29,-.73,25.79],.084,0x7a838d)
      k.tube([x*1.24,-.97,4.82],[x*1.24,-.97,25.79],.052,black)
      for(let i=0;i<12;i++) {
        k.box(x*1.27,-.82,4.83+1.89*i,.24,.456,.21,graphite)
        k.box(x*1.52,-.73,4.83+1.89*i,.076,.11,.11,zinc,Metal)
      }
    }
    for(let j=0;j<8;j++){
      const z=3.38*j
      k.span([-.62,-5.73+.054*z,z],[.62,-5.73+.054*z,z],.31,.29,graphite)
      k.tube([-.62,-.67,z],[.62,-.67,z+3.3],.082)
    }
    armHardware(k,s)
    k.tube([0,-.44,28.82],[0,-.44,30.64],.21,steel)
    k.tube([0,-.44,30.64],[0,-.44,31.25],.16,light)
    k.box(0,-.51,29.56,.88,.74,.17,0x9b7d46)
    const sled=k.frame=new Frame().pose(s*pivotX,beamHeight,0)
    k.box(-.16*s,.15,0,1.42,.36,2.85,steel)
    k.box(-.17*s,.38,0,1.47,.13,2.93,0x8b8980,Metal)
    for(const dz of [-.86,.86])for(const dx of [-.48,.32]){
      k.drum(dx*s,.67,dz,.18,.52,graphite)
      k.drum(dx*s,.485,dz,.224,.087,steel)
      k.drum(dx*s,.9,dz,.202,.086,mill)
      k.drum(dx*s,.959,dz,.173,.033,boltZinc)
    }
    for(const dz of [-1.17,1.17]) {
      k.drum(0,.18,dz,.274,1.52,graphite,Metal,0,Math.PI/2)
      k.flange([s*.782,.18,dz],[s,0,0],.142)
      k.drum(.887*s,.18,dz,.102,.11,black,Paint,0,Math.PI/2)
      k.box(-.06*s,.49,dz,.9,.14,.16,yellow)
    }
    k.box(.536*s,.497,0,.14,.12,2.19,mill)
    for(const z of [-.79,-.38,.38,.79]) {
      k.bolt([.531*s,.559,z],[0,1,0],.048)
      k.box(.19*s,.449,z,.23,.037,.16,zinc,Metal)
    }
    k.hose([[.613*s,.174,-.78],[1.01*s,.076,-.52],[1.083*s,.08,.26],[.612*s,.174,.75]],.034)
    const rail=k.frame=new Frame()
    for(const dz of [-.86,.86])for(const dx of [-.48,.32]){
      k.drum(dx*s,-.67,dz,.125,1.04,light,Chrome)
      k.drum(dx*s,-.267,dz,.17,.103,steel)
    }
    k.box(-.21*s,-.135,0,1.52,.17,2.52,steel)
    k.box(-.21*s,-.227,0,1.549,.035,2.56,mill)
    k.box(.491*s,-.111,-.78,.169,.174,.671,mill)
    k.box(.579*s,-.109,-.78,.034,.071,.504,0xbbe4ff,Lamp)
    for(let i=0;i<6;i++){
      const x=(-.874+i*.266)*s
      k.drum(x,-.137,-1.267,.054,.014,graphite,Metal,Math.PI/2)
      k.bolt([x,-.137,-1.274],[0,0,-1],.037)
    }
    for(const z of [-1.035,-.517,0,.517,1.035]){
      k.bolt([.146*s,-.01,z],[0,1,0],.045,mill)
      if(z>=0)k.bolt([.552*s,-.138,z],[s,0,0],.04)
    }
    // The inboard pad takes either a booster pin or the broader flap shoe.
    k.box(-.49*s,-.025,0,.96,.05,2.44,black,Rubber)
    k.box(.15*s,-.03,0,.42,.04,2.38,zinc,Metal)
    for(const dz of [-1.15,1.15])k.box(-.33*s,-.028,dz,.24,.06,.12,yellow)
    // The barrel and cradle ride the damped rail. Only the polished ram and
    // crosshead extend. Both journals and shoes have a 0.30 m contact width.
    const ramX=.414*s
    k.box(ramX,-.214,1.674,.298,.16,1.412,mill)
    k.gusset([ramX,-.285,1.034],[0,0,1.155],[0,-.285,0],.101,steel)
    k.drum(ramX,.003,1.929,.148,1.267,graphite,Paint,Math.PI/2)
    for(const z of [1.446,2.317]){
      k.box(ramX,-.122,z,.352,.174,.127,steel)
      k.drum(ramX,.003,z,.166,.107,zinc,Metal,Math.PI/2)
      k.bolt([ramX,.169,z],[0,1,0],.041)
    }
    k.drum(ramX,.003,1.304,.154,.074,steel,Metal,Math.PI/2)
    k.drum(ramX,.003,1.255,.115,.026,hoseBlack,Rubber,Math.PI/2)
    k.hose([[ramX+s*.128,.003,2.462],[s*.94,.052,2.26],[s*.88,-.29,1.18],[s*.543,-.136,.79]],.033)
    const pusher=k.frame=new Frame()
    k.tube([ramX,.003,0],[ramX,.003,1.139],.089,light,Chrome)
    k.box(-.212*s,.062,0,1.408,.112,.174,steel)
    k.drum(ramX,.033,0,.123,.22,mill)
    k.bolt([ramX,.143,0],[0,1,0],.061)
    k.box(-.77*s,.069,-.085,.29,.131,.051,yellow)
    return {arm,sled,rail,pusher,s}
  })

  // Portable cradle beyond the front edge of the mount for a solo return.
  const stand=k.frame=new Frame()
  for(let i=0;i<12;i++){
    const point=(j:number,y:number):Point=>[4.48*Math.sin(j*TAU/12),y,4.48*Math.cos(j*TAU/12)]
    k.span(point(i,0),point(i,STAND.y-.24),.42,.42,steel)
    k.span(point(i,.5),point(i+1,STAND.y-.55),.22,.22,graphite)
    k.span(point(i,STAND.y-.24),point(i+1,STAND.y-.24),.65,.48,steel)
    k.box(...point(i,STAND.y-.08),.45,.16,.45,yellow)
    k.box(...point(i,.2),1,.4,1,black)
  }
  const bridge=k.frame=new Frame().pose(0,bridgeY,-12.53)
  bridgeDeck(k)
  for(const s of [-1,1]) {
    k.box(1.11*s,-.195,4.18,.16,.39,8.38,steel)
    k.span([1.04*s,-2.26,0],[1.04*s,-.33,5.76],.2,.23,graphite)
    for(let i=0;i<13;i++){
      k.box(1.11*s,-.276,.38+i*.63,.19,.12,.23,zinc,Metal)
    }
  }

  const sqd=k.frame=new Frame().pose(4.48,sqdY,-12.51)
  k.drum(0,0,0,1.07,5.8,graphite,Paint)
  for(const y of [-2.33,1.78]){
    k.drum(0,y,0,1.174,.32,steel)
    k.drum(0,y+.256,0,1.132,.087,zinc)
  }
  const at=(i:number,dy:number,dx=0): Point=>[-.912*i+dx,dy,1.61*i]
  for(const dx of [-.88,.88]){
    for(const dy of [-1.5,1.26]) k.span(at(0,dy,dx),at(5,dy,dx),.23,.25,graphite)
    for (let i=0;i<5;i++) {
      k.span(at(i,-1.5,dx),at(i,1.26,dx),.205,.23,steel)
      k.span(at(i,-1.5,dx),at(i+1,1.26,dx),.2,.2,steel)
      k.span(at(i,1.318,dx),at(i+1,1.318,dx),.288,.09,zinc)
    }
    k.span(at(0,-2.546,dx*.7),at(2.918,-1.51,dx),.301,.236,mill)
    k.hose([at(.35,.704,dx),at(1.78,-.622,dx*1.63),
      at(2.85,-1.119,dx*1.55),at(4.83,.756,dx)],.102,10)
  }
  for (let i=-1;i<=1;i++){
    k.tube(at(0,.2,i*.58),at(5,.2,i*.58),.22,i===0?steel:light)
    for(const d of [1.32,3.92])
      k.flange(at(d,.2,i*.58),[-.912,0,1.61],.173)
  }
  for(let i=1;i<5;i++){
    k.span(at(i,-.14,-.927),at(i,-.14,.927),.217,.12,mill)
    k.span(at(i,1.24,-.913),at(i,1.24,.913),.148,.13,steel)
  }
  k.box(-4.51,-.03,7.92,2.14,2.95,.71,steel)
  k.box(-4.51,-.12,8.37,1.34,1.73,.42,black)
  k.frame=undefined
  return (state:TowerState, previous?:TowerState) => {
    const {height,spread,sled,damper,pusher}=state
    if(previous?.stand!==state.stand)stand.pose(0,state.stand?0:-20,STAND.z)
    // Height is measured at the unloaded bearing, not at the truss centre.
    const beamY=height-BEARING_HEIGHT
    if(previous?.height!==height)car.pose(0,beamY,-11.36)
    const armsMove=previous?.height!==height||previous?.spread!==spread
    if(armsMove||previous?.sled!==sled||previous.damper!==damper||previous.pusher!==pusher)for(const p of pairs) {
      const a=spread*.5*rad*p.s,x=armPivot(spread)*p.s,z=-10.6, distance=10.6+sled
      if(armsMove)p.arm.pose(x,beamY,z,a)
      const sx=x+Math.sin(a)*distance,sz=z+Math.cos(a)*distance
      p.sled.pose(sx,beamY,sz,a)
      p.rail.pose(sx,height-damper,sz,a)
      const offset=distance+1.128-.867*pusher
      p.pusher.pose(x+Math.sin(a)*offset,height-damper,z+Math.cos(a)*offset,a)
    }
    if(previous?.sqd!==state.sqd)sqd.pose(4.48,sqdY,-12.51,state.sqd*rad*113)
    if(previous?.bridge!==state.bridge)bridge.pose(0,bridgeY,-12.53,-state.bridge*rad*90)
  }
}

// Paired hold-down actuators. The lower clevis turns in a fixed pedestal.
// The rod end follows the rotating shoe, sliding inside the barrel as it opens.
function clampDrive(k:Kit, angle:number, x:number, z:number) {
  const sin=Math.sin(angle),cos=Math.cos(angle)
  const heelY=.344, heelZ=.555, pinY=1.731, pinZ=-.916
  const barrel=k.frame=new Frame()
  for(const s of [-1,1]){
    const dx=.467*s
    k.drum(dx,0,0,.157,.322,mill,Paint,0,Math.PI/2)
    k.bolt([dx+.161*s,0,0],[s,0,0],.086)
    k.drum(dx,.586,0,.148,.969,graphite,Paint)
    k.tube([dx,.16,0],[dx,.246,0],.165,steel,Metal)
    k.tube([dx,.791,0],[dx,.824,0],.155,zinc)
    k.drum(dx,1.044,0,.172,.119,mill)
    k.drum(dx,1.108,0,.143,.033,zinc)
    k.drum(dx,1.132,0,.116,.021,hoseBlack,Rubber)
    k.hose([[dx+.142*s,.236,0],[dx+.375*s,.299,.106],
      [dx+.332*s,.813,.119],[dx+.138*s,.927,0]],.029,6)
    k.tube([dx,.281,.155],[dx,.906,.155],.023,boltZinc)
    for(const h of [.284,.9]) k.box(dx,h,.154,.073,.081,.065,mill)
  }
  const rod=k.frame=new Frame()
  for(const s of [-1,1]){
    const dx=.467*s
    k.drum(dx,-.577,0,.103,1.15,light,Chrome)
    k.drum(dx,-.144,0,.124,.132,zinc)
    k.drum(dx,0,0,.151,.225,steel,Paint,0,Math.PI/2)
    k.bolt([dx+.109*s,0,0],[s,0,0],.088)
  }
  return (pitch:number)=>{
    const dy=pinY*Math.cos(pitch)-pinZ*Math.sin(pitch)
    const dz=pinY*Math.sin(pitch)+pinZ*Math.cos(pitch)
    const tilt=Math.atan2(dz-heelZ,dy-heelY)
    barrel.pose(x+sin*heelZ,20.61+heelY,z+cos*heelZ,angle,tilt)
    rod.pose(x+sin*dz,20.61+dy,z+cos*dz,angle,tilt)
  }
}

function pad(k:Kit, root: Group, t:TextureSet,label:Label,wet:{value:number}) {
  const deck = new Shape()
  deck.moveTo(-11,-11);deck.lineTo(11,-11);deck.lineTo(11,11);deck.lineTo(-11,11);deck.closePath()
  const hole=new Path()
  hole.absarc(0,0,4.8,0,TAU,true)
  deck.holes.push(hole)
  const tex=t.concrete.clone()
  tex.repeat.set(.12,.12);tex.needsUpdate=true
  const platform=new Mesh(new ExtrudeGeometry(deck,{depth:3.16,curveSegments:48,bevelEnabled:false}),
    new MeshStandardMaterial({color:0x756d63,map:tex,roughness:.67,metalness:.29}))
  // The torch-cut bore, clamp footprint and seams use the same coordinates
  // on both faces of the deck. Scorch extends farther on the exhaust side.
  platform.material.onBeforeCompile=shader=>{
    shader.uniforms.uStain={value:t.rust}
    shader.uniforms.uWetDeck=wet
    shader.vertexShader='varying vec3 vDeck;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      vDeck=position;`)
    shader.fragmentShader=surfaceRelief+'varying vec3 vDeck; uniform sampler2D uStain; uniform float uWetDeck;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float deckRadius=length(vDeck.xy);
      float topFace=step(3.,vDeck.z);
      vec2 panel=abs(fract(vDeck.xy/2.75+.5)-.5)*2.75;
      vec2 px=max(fwidth(vDeck.xy),vec2(.0001));
      vec2 joints=(1.-smoothstep(vec2(.004),.019+.44*px,panel))*min(vec2(1.),.031/px);
      float gap=max(joints.x,joints.y);
      vec3 stains=texture2D(uStain,vDeck.xy*.239).rgb;
      vec3 fine=texture2D(uStain,vDeck.xy*3.2).rgb;
      vec3 residue=texture2D(uStain,vDeck.xy*.071).rgb;
      float thermal=1.-smoothstep(5.,vDeck.z<.16?10.:7.5,deckRadius-1.42*(stains.b-.47)-residue.r);
      float bearing=atan(vDeck.x,vDeck.y);
      float angle=(fract(bearing*3.18309886+.5)-.5)*.31415927;
      vec2 seat=vec2(sin(angle),cos(angle))*deckRadius-vec2(0.,6.26);
      vec2 edge=max(abs(seat)-vec2(.72,.93),vec2(0.));
      float socketDistance=length(edge);
      float shadowBand=(1.-smoothstep(0.,.31,socketDistance))*topFace;
      float rustRing=(1.-smoothstep(.04,.53,socketDistance+.31*(fine.b-.47)))*topFace;
      float oxide=rustRing*smoothstep(.12,.36,stains.r+.39*fine.r+.32*residue.r);
      float chipped=1.-smoothstep(.044,.31,fine.r+stains.r*.82);
      float radialPx=max(fwidth(deckRadius),.0001);
      float paint=(1.-smoothstep(.029,.052+.35*radialPx,abs(deckRadius-7.672)))
        *min(1.,.101/radialPx)*chipped*topFace*smoothstep(.048,.062,abs(angle));
      float film=uWetDeck*(1.-smoothstep(6.25,8.96,deckRadius+1.73*(residue.b-.47)+.53*(fine.b-.47)));
      float puddle=film*(.49+.51*smoothstep(.33,.61,stains.b+.22*gap+.16*rustRing));
      diffuseColor.rgb*=1.+.34*(stains.b-.47)+.34*(fine.g-.33)-.27*stains.r+.27*(residue.b-.47);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.153,.059,.017),oxide*.81);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.49,.281,.065),paint*.87);
      diffuseColor.rgb*=(1.-.51*gap)*(1.-.64*thermal)*(1.-.58*shadowBand)*(1.-.38*film);
    `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      roughnessFactor=mix(.5+.24*stains.b+.17*thermal+.11*oxide-.15*paint,.123+.091*fine.b,puddle);
    `).replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
      metalnessFactor=mix(.39,.055,max(max(thermal,paint),oxide));
    `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      float h=.002*(stains.b-.47)+.00064*(fine.b-.47)-.005*gap+.0009*paint-.00076*oxide;
      normal=withRelief(normal,-vViewPosition,h*(1.-.76*puddle));
    `)
  }
  platform.rotation.x=-Math.PI/2
  platform.position.y=16.84
  platform.castShadow=platform.receiveShadow=true
  platform.name='OLM 2 / launch deck'
  root.add(platform)
  for(const s of [-1,1]){
    for(const x of [-7.93,0,7.93]){
      const x0=x*1.063, w=x===0?1.94:2.81
      if(x!==0) {
        // The rear access lane runs at z = -11.1, between OLM and OLIT.
        k.box(x0,.47,9*s,w+.65,.94,3.06,concrete,Cement)
        k.span([x0,.83,9*s],[x,16.58,8.42*s],w,2.37,concrete,Cement)
        for (const a of [-1,1]){
          k.span([x0+w*a*.437,.88,10.21*s],[x+w*a*.437,16.58,9.63*s],.13,.062,steel)
          k.tube([x0+w*a*.305,.87,10.27*s],[x+w*a*.305,16.27,9.69*s],.055,zinc)
          k.box(x0+w*.52*a,1.29,9.04*s,.171,.71,2.61,steel)
          for(const dz of [-1,1])k.bolt([x0+w*.52*a,.95,9*s+1.35*dz],[0,1,0],.132,rust)
        }
        const side=Math.sign(x)
        // Shielded vertical feeds on the outboard faces of the raked legs.
        // Derive every saddle from the same batter as the concrete column.
        const leg=(h:number,r:number,t:number):Point=>{
          const u=(h-.83)/15.75
          return [x0+(x-x0)*u+side*(.5*w+r),h,s*(9-.58*u+t)]
        }
        for(const t of [-.84,.84])
          k.span(leg(.93,.032,t),leg(15.12,.032,t),.092,.094,graphite)
        for(const [t,r] of [[-.26,.174],[.205,.111],[.546,.062]]){
          k.span(leg(.935,.236,t),leg(15.186,.236,t),r,r,t<0?steel:zinc,Metal,'tube')
          for(const h of [2.36,7.054,13.917])
            k.tube(leg(h-.082,.236,t),leg(h+.083,.236,t),r+.043,mill)
        }
        for(const h of [1.5,4.739,8.012,11.24,14.68]){
          k.box(...leg(h,.446,0),.112,.139,1.862,steel)
          for(const t of [-.84,.84]){
            k.box(...leg(h,.218,t),.457,.203,.145,graphite)
            k.bolt(leg(h,.5,t),[side,0,0],.056)
          }
        }
        k.box(...leg(14.91,.26,0),.665,.421,1.212,graphite)
        k.box(...leg(1.206,.216,0),.612,.506,1.373,mill)
        k.span([side*7.09,7.72,8.71*s],[side*.84,15.32,8.42*s],.85,1.18,mill)
        for(const dz of [-1,1])
          k.span([side*7.09,7.72,8.71*s+.57*dz],[side*.84,15.32,8.42*s+.57*dz],1.06,.092,steel)
      }
      k.box(x,15.93,8.42*s,w+.42,1.82,2.87,graphite)
      k.box(x,14.96,8.42*s,w+.66,.29,3.19,steel)
      k.box(x,15.16,7.15*s,1.95,.29,.39,0xffb142,Lamp)
      k.lamps.push([x,15.16,6.92*s,7,0xff9637])
    }
  }
  for(let q=0;q<4;q++){
    k.frame=new Frame().pose(0,0,0,q*TAU/4)
    for(const h of [16.83,19.92]) k.box(0,h,11.12,22.47,.22,.43,graphite)
    for(let i=-7;i<=7;i++){
      k.box(1.46*i,18.39,11.053,1.42,2.8,.13,i%3===0?0x92897d:0x878077,Cement)
      k.box(1.46*i+.71,18.39,11.127,.067,2.87,.19,steel)
      k.box(1.46*i,16.51,10.73,.218,.44,.79,steel)
      for(const h of [17.29,19.48])k.bolt([1.46*i+.71,h,11.224],[0,0,1],.062,steel)
    }
    k.box(0,16.12,10.51,21.85,.33,1.16,black)
    for(let i=0;i<3;i++) k.tube([-10.63,15.99-i*.323,10.44],[10.63,15.99-i*.323,10.44],.145,i?zinc:steel)
    for(let i=0;i<5;i++) {
      const x=i*4.85-9.7
      k.box(x,15.79,10.42,.25,1.69,.93,graphite)
      k.box(x,14.89,10.42,.27,.21,.98,steel)
      k.box(x,16.392,8.14,.144,.955,.11,mill)
      k.box(x,15.92,8.14,1.145,.158,.396,graphite)
      k.box(x,15.74,8.14,1.05,.24,.28,0xffbd63,Lamp)
      k.gusset([x,16.8,11.34],[0,-1.49,0],[0,0,-1.46],.105,mill)
      if(i%2===0) k.flange([x+.38,15.99,10.44],[1,0,0],.143)
    }
    for(const s of [-1,1]){
      k.box(7.16*s,16.884,11.21,2.18,.28,.14,mill)
      k.box(7.16*s,16.884,11.292,1.07,.14,.061,0xffdc83,Lamp)
      k.box(8.61*s,18.38,11.218,.37,2.45,.32,mill)
      k.box(8.61*s,19.38,11.412,.33,.294,.087,yellow,Warning)
      for(let i=0;i<3;i++) {
        const z=11.14+i*.099
        k.hose([[8.62*s,17.65,z],[8.61*s,15.90,z+.6],[7.34*s,15.71,z+.49],[6.67*s,16.69,z]],.041,8)
      }
      // Recessed service pits, with individually mounted grilles in the deck.
      k.box(6.812*s,20.017,9.21,1.86,.051,1.48,black)
      for(let i=0;i<10;i++)k.box(6.812*s,20.058,8.58+i*.139,1.83,.045,.077,steel)
      k.box(6.812*s,20.051,10.21,1.86,.044,.115,yellow,Warning)
    }
    if(q%2===0) {
      k.grate(0,14.66,11.34,21.83,1.17)
      for(const z of [10.797,11.894])k.box(0,14.552,z,21.889,.179,.109,graphite)
      for(const [l,r] of [[-10.92,-6.1],[-5.3,5.3],[6.1,10.92]]){
        k.rail([l,14.66,11.93],[r,14.66,11.93],zinc)
        k.box((l+r)*.5,14.728,11.915,r-l,.147,.035,steel)
      }
      for(let i=-5;i<=5;i++){
        const x=i*2.154
        k.box(x,14.496,11.335,.135,.164,1.234,steel)
        k.span([x,14.537,10.782],[x,16.393,10.467],.135,.136,graphite)
        k.span([x,14.584,11.866],[x,15.844,10.596],.127,.119,steel)
      }
      for(const s of [-1,1]) {
        k.rail([10.92*s,14.66,10.788],[10.92*s,14.66,11.93],zinc)
        for(const x of [5.3,6.1]) k.tube([s*x,.26,11.88],[s*x,15.71,11.88],.045,zinc)
        for(let i=0;i<43;i++) k.box(5.7*s,.32+i*.33,11.88,.85,.047,.062,zinc,Metal)
        k.box(5.7*s,14.39,11.63,1.62,.18,.72,steel)
        k.box(5.7*s,14.25,11.73,.91,.106,.22,0xffb344,Lamp)
        for(let i=0;i<5;i++){
          k.box(s*5.7,2.66+i*2.78,11.43,.15,.16,.96,graphite)
          k.span([s*5.7,2.66+i*2.78,11.13],[s*8.17,2.66+i*2.78,9.68],.19,.17,steel)
        }
      }
    }
    if(q===0)label(0,18.35,11.22,3.59,1.18,0,'OLM    02')
    k.frame=undefined
  }
  for(let i=0;i<80;i++) {
    const a=i*TAU/80, u=Math.sin(a),v=Math.cos(a)
    k.box(4.93*u,18.42,4.93*v,.405,3.19,.26,graphite,Wet,0,a)
    k.box(5.29*u,20.016,5.29*v,.433,.058,.98,steel,Wet,0,a)
    k.box(6.19*u,16.43,6.19*v,.416,.73,2.31,black,Wet,0,a)
    if(i%4===0)k.box(5.98*u,15.975,5.98*v,.56,.23,.42,0xff9f35,Lamp,0,a)
  }
  const claws:Array<(pitch:number)=>void>=[]
  for(let i=0;i<20;i++) {
    const a=i*TAU/20,x=6.26*Math.sin(a),z=6.26*Math.cos(a)
    k.box(x,20.33,z,1.3,.69,1.65,graphite,Paint,0,a)
    k.box(x,20.596,z,1.18,.402,1.12,steel,Paint,0,a)
    k.frame=new Frame().pose(x,20.61,z,a)
    k.box(0,-.546,0,1.44,.092,1.86,mill)
    k.box(0,-.29,.842,1.083,.446,.062,mill)
    k.box(0,-.289,.881,.731,.254,.028,black)
    for(let v=-1;v<=1;v++) k.box(0,-.289+.063*v,.901,.584,.034,.056,mill,Paint,.36)
    k.box(0,.061,.694,1.314,.091,.309,steel)
    k.drum(0,0,0,.244,1.408,steel,Metal,0,Math.PI/2)
    for(const d of [-1,1]){
      k.bolt([.454*d,-.289,.878],[0,0,1],.061,zinc)
      k.bolt([.604*d,.113,.723],[0,1,0],.048)
      k.box(.657*d,-.288,.218,.082,.534,.181,mill)
      k.box(.47*d,.197,.555,.235,.28,.269,steel)
      k.drum(.729*d,0,0,.198,.064,mill,Metal,0,Math.PI/2)
      k.bolt([.76*d,0,0],[d,0,0],.107,zinc)
      k.box(.634*d,-.49,.751,.157,.054,.151,graphite)
      k.bolt([.634*d,-.464,.751],[0,1,0],.055)
    }
    const drive=clampDrive(k,a,x,z)
    const claw=k.frame=new Frame()
    claws.push(pitch=>{
      claw.pose(x,20.61,z,a,pitch)
      drive(pitch)
    })
    k.span([0,0,0],[0,1.94,-1.48],.92,.822,black)
    k.box(0,1.93,-1.63,1.07,.36,.79,0x594a3d,Metal)
    k.box(0,1.748,-1.385,1.063,.219,.46,graphite)
    k.box(0,2.12,-1.65,.94,.051,.482,0x6d6a65,Metal)
    k.span([0,.472,.183],[0,1.812,-.838],.514,.068,mill)
    k.box(0,1.736,-.731,.505,.155,.048,yellow,Warning,-.651)
    for(const s of [-1,1]) {
      k.span([s*.271,.463,.164],[s*.271,1.819,-.869],.056,.108,steel)
      k.box(s*.424,1.767,-1.055,.21,.329,.322,mill,Paint,-.65)
      for(const f of [.17,.77]){
        const y=.472+1.34*f,z=.183-1.021*f
        k.bolt([s*.168,y+.02,z+.027],[0,.606,.795],.047,boltZinc)
      }
    }
    k.frame=undefined
  }
  return (progress:number) => claws.forEach(open=>open(progress*rad*119))
}

function trench(k:Kit) {
  const {trenchX:length,trenchZ:width,v4}=k.site
  const pairs=v4?19:17
  k.box(0,-8.24,0,2*(length-16),.48,2*width,0x36393b,Wet)
  for(const s of [-1,1]){
    k.box(0,-4,width*s,2*length,8,.25,0x544f48,Wet)
    k.box(0,.039,(width+.3)*s,2*length,.078,.63,0x69645c,Wet)
    k.box((length-7.9)*s,-4.17,0,17.95,.36,2*width-.01,0x4c4b48,Wet,0,0,s*Math.atan(.5))
    for(let i=-pairs;i<=pairs;i++) {
      const x=i*1.96
      k.box(x,-4,s*(width-.19),.17,8,.18,steel,Wet)
      k.box(x,.073,s*(width+.19),.47,.123,.35,yellow)
      k.box(x,-.25,s*(width-.28),.25,.25,.34,graphite,Wet)
      k.tube([x,-.2,s*(width-.21)],[x,-.35,s*(width-.53)],.077,zinc,Wet)
    }
    for (let i=0;i<3;i++) k.tube([5-length,-.76-i*.43,s*(width-.33)],[length-5,-.76-i*.43,s*(width-.33)],.18,zinc,Wet)
    // The apex splits the water and exhaust to opposite ends of the trench.
    const pipes=v4?112:56
    for (let i=0;i<pipes;i++) {
      const t=(i+.5)/pipes,x=8.68*t*s, y=-1.39-t*6.7032
      k.tube([x,y,.69-width],[x,y,width-.69],v4?.052:.104,0x535a5e,Wet)
    }
    for (let i=0;i<6;i++) {
      const z=i*2.22-5.55
      k.span([0,-1.67,z],[8.67*s,-8.24,z],.34,.28,graphite,Wet)
    }
    for(let i=0;i<20;i++) {
      const x=(i+.05)*.798+length-16
      k.box(x*s,(x-length)*.5+.01,0,.078,.041,2*width-.05,black,Wet,0,0,s*Math.atan(.5))
    }
  }
}

function tankFarm(k:Kit, label:Label) {
  const {v4,farmX,farmZ,farmWidth,farmDepth,verticalTanks,horizontalTanks}=k.site
  const extra=v4?1.88:0
  k.box(farmX,.059,farmZ,farmWidth,.14,farmDepth,0x948e86,Cement)
  for(const [i,{x,z}] of verticalTanks.entries()){
    k.drum(x,.28,z,3.88,.35,concrete,Cement)
    k.drum(x,1.57,z,2.37,2.34,steel)
    k.drum(x,12.75+extra/2,z,3,21+extra,white,Frost)
    k.dome(x,23.22+extra,z,3,.9,3,white,Frost)
    k.dome(x,2.27,z,3,.93,3,white,Frost)
    for(const y of [2.27,5.5,18.6+extra,23.16+extra]) k.drum(x,y,z,3.012,.065,0xbfc5c4,Frost)
    for(let j=0;j<8;j++) {
      const a=TAU*j/8
      k.box(x+2.6*Math.sin(a),1.48,z+2.6*Math.cos(a),.25,2.42,.32,zinc,Metal,0,a)
      k.box(x+2.6*Math.sin(a),.48,z+2.6*Math.cos(a),.52,.16,.59,steel,Paint,0,a)
    }
    k.drum(x,24.19+extra,z,.64,.39,zinc)
    k.drum(x,24.6+extra,z,.26,.65,steel)
    for(const s of [-1,1]){
      k.tube([x+.31*s,.54,z-3.14],[x+.31*s,24.87+extra,z-3.14],.044,zinc)
      k.tube([x+2.58,1.1,z+s*1.95],[x+2.58,23.68+extra,z+s*1.95],.086,light)
      k.tube([x+2.58,23.68+extra,z+s*1.95],[x+1.25,24.15+extra,z+s*1.1],.086,light)
    }
    for(let j=0;j<(v4?67:62);j++)k.box(x,j*.38+.84,z-3.14,.66,.035,.045,zinc,Metal)
    k.tube([x,.96,z],[x,.96,z+4.05],.21,light)
    k.tube([x,.96,z+4.05],[x,4.7,z+4.05],.21,light)
    k.tube([x,4.7,z+4.05],[x+3.83,4.7,z+4.05],.21,light)
    if(v4) k.tube([x+3.83,4.7,z+4.05],[x+3.83,4.7,z===-79?-63.95:-61],.21,light)
    label(x+3.02,17.12,z,1.68,.73,Math.PI/2,(i<verticalTanks.length-2?'LOX':'LN₂')+'-'+(i+1),'#e8eceb','#7e929b')
  }
  const halfShell=v4?12.64:11.65, outlet=halfShell+1.4, valve=outlet+2.09
  const hoopStep=v4?3.9:3.6
  for(const [i,{x,z}] of horizontalTanks.entries()){
    const frost=i%4===3
    k.box(x,.34,z,2*halfShell+4.7,.49,6.4,concrete,Cement)
    k.drum(x,4.41,z,2.5,2*halfShell,frost?white:0xa7b1b8,frost?Frost:Metal,0,Math.PI/2)
    for(const s of [-1,1]){
      const vx=x+valve*s
      k.dome(x+(halfShell+.01)*s,4.41,z,1.36,2.49,2.49,frost?white:0xa7b1b8,frost?Frost:Metal)
      k.drum(x+outlet*s,4.41,z,.87,.3,steel,Metal,0,Math.PI/2)
      k.tube([x+(outlet-.05)*s,4.41,z],[vx+.03*s,4.41,z],.28,light)
      k.tube([vx,4.41,z],[vx,2.21,z],.28,light)
      k.box(vx,2.2,z,.58,.74,.72,steel)
      k.drum(vx,2.77,z,.43,.12,0x983829,Paint)
      if(v4&&s>0)k.tube([vx,4.41,z],[-100.5,4.72,z],.18,light)
    }
    for(let j=-3;j<=3;j++){
      const dx=x+hoopStep*j
      k.drum(dx,4.41,z,2.514,.094,zinc,Metal,0,Math.PI/2)
      if(j%2!==0) {
        k.box(dx,1.38,z,.66,1.69,4.85,steel)
        k.box(dx,.67,z,1.31,.22,5.45,graphite)
        k.box(dx,2.39,z,.61,.89,4.03,steel)
        for(const s of [-1,1]) k.span([dx,1.04,z+s*2.2],[dx,3.71,z+s*2.38],.5,.25,graphite)
      }
    }
    const span=hoopStep*3+.2
    k.grate(x,7.12,z,span*2-.1,.9)
    k.rail([x-span,7.12,z-.46],[x+span,7.12,z-.46],zinc,.91)
    k.box(x,6.99,z+.44,2*span,.13,.13,zinc,Metal)
    for (let j=-3;j<=3;j++) k.box(x+hoopStep*j,6.92,z,.09,.31,1.34,steel)
  }

  // Each rack carries six independent insulated lines, with pairs of
  // couplings spaced at 6 m around the concrete stanchions.
  function rack(x:number,z:number,l:number,yaw:number,h:number) {
    k.frame=new Frame().pose(x,0,z,yaw)
    for(const s of [-1,1]) {
      k.box(l*.5,h,1.98*s,l,.31,.14,steel)
      k.box(l*.5,h-1.21,1.98*s,l,.21,.14,graphite)
    }
    const n=Math.ceil(l/6)
    for(let i=0;i<=n;i++){
      const d=i*l/n, prev=(i-1)*l/n
      for(const s of [-1,1]) {
        k.box(d,.37,1.95*s,.91,.76,.96,concrete,Cement)
        k.box(d,h/2,1.95*s,.24,h,.24,steel)
        k.box(d,h-.22,1.95*s,.47,.31,.38,graphite)
        if(i>0)k.span([prev,h-1.2,1.95*s],[d,h,1.95*s],.09,.091,zinc)
      }
      k.box(d,h,0,.21,.28,4.35,steel)
      k.box(d,h-1.21,0,.21,.28,4.35,steel)
      for(let j=0;j<6;j++) {
        const y=h+.42-(j%2)*1.21, zz=1.31*(Math.floor(j/2)-1)
        if(i===0) k.tube([0,y,zz],[l,y,zz],.24,light)
        k.tube([d-.095,y,zz],[d+.095,y,zz],.31,zinc)
      }
    }
    k.frame=undefined
  }
  const manifold=v4?-100.5:-94.5
  if(v4) {
    rack(-151,-61,50.5,0,4.3)
    rack(manifold,-79,65,-Math.PI/2,4.3)
  } else {
    rack(-130,-48.5,36,0,4.3)
    rack(manifold,-69,49,-Math.PI/2,4.3)
  }
  rack(manifold,-38,-28-manifold,0,4.3)
  rack(-28,-38,20,-Math.PI/2,4.3)
  rack(-21,-13,12,0,5.5)
  for(let i=0;i<5;i++){
    const z=v4?-76+14*i:-63+8.7*i,x=manifold+5.5
    k.drum(x,4.3,z,1.37,7.81,white,Frost)
    k.dome(x,8.18,z,1.36,.62,1.36,white,Frost)
    k.drum(x,1.01,z,1.49,.41,steel)
    k.tube([x,8.43,z],[x,9.65,z],.183,light)
    k.tube([x,9.65,z],[x-3,9.65,z],.183,light)
    k.tube([x-3,9.65,z],[x-3,4.3,z],.183,light)
    k.tube([x-3,4.3,z],[manifold,4.3,z],.183,light)
  }
  // Independent reinforced valve house.
  k.box(-28,3.32,-14,14,6.64,9.6,concrete,Cement)
  k.box(-28,6.77,-14,14.82,.45,10.37,0xa7a192,Cement)
  k.box(-28,.49,-14,14.47,.98,10.04,0x746f66,Cement)
  for(let i=0;i<6;i++){
    const x=-33.69+2.31*i
    k.box(x,3.22,-9.07,.43,6.44,.41,concrete,Cement)
    k.box(x,5.66,-9.08,1.34,.72,.41,graphite)
    for(let j=0;j<4;j++)k.box(x,5.42+j*.16,-8.85,1.31,.067,.056,steel)
    k.box(x,2.68,-9.15,1.9,3.39,.22,steel)
    k.box(x,4.62,-8.89,.79,.108,.14,0xffe7af,Lamp)
  }
  k.rail([-35,7,-9.02],[-21,7,-9.02],zinc)
  k.rail([-35,7,-18.98],[-21,7,-18.98],zinc)
  for(let i=0;i<3;i++) {
    k.box(-32.11+i*4,7.61,-13.98,2.47,1.21,3.71,steel)
    k.drum(-32.11+i*4,8.29,-13.98,.86,.16,graphite)
  }
  for (const s of [-1,1]){
    const x=farmX+(farmWidth/2-.3)*s
    k.box(x,.309,farmZ,.39,.621,farmDepth-.13,concrete,Cement)
    k.box(farmX,.309,farmZ+(farmDepth/2-.2)*s,farmWidth-.59,.621,.39,concrete,Cement)
    for (let i=0;i<5;i++){
      const z=farmZ-farmDepth/2+3+i*(farmDepth-6.4)/4
      k.drum(x,5.4,z,.122,10.8,zinc)
      k.box(x,10.88,z,.53,.33,1.55,graphite)
      k.box(x-.12*s,10.67,z,.51,.16,1.51,0xffecc4,Lamp)
      k.lamps.push([x-.4*s,10.62,z,8,0xffecc4])
    }
  }
}

export function createTower(textures:TextureSet,vehicle:Vehicle=V3) {
  const root=new Group()
  root.name='Starbase / launch complex 02 / '+vehicle.id
  const site=launchSite(vehicle)
  const k=new Kit(site), decals=stencils(root), mat=materials(textures,site)
  towerSteel(k,decals.add)
  stairwell(k,decals.add)
  const moveLift=elevator(k,decals.add)
  const stowGallery=gallery(k)
  const moveHardware=mechanisms(k)
  const release=pad(k,root,textures,decals.add,mat.wet)
  trench(k)
  tankFarm(k,decals.add)
  const moveLabels=decals.build()
  k.build(root,mat.metal,mat.grating)
  let previous:TowerState | undefined
  let opened=1
  function update(s:TowerState) {
    mat.night.value=s.night
    mat.wet.value=s.wet
    const changed=(key:keyof TowerState)=>!previous||s[key]!==previous[key]
    if(changed('height')||changed('spread')){
      const half=s.spread*.5*rad
      mat.armPose.value.set(armPivot(s.spread),s.height-BEARING_HEIGHT,Math.sin(half),Math.cos(half))
    }
    if(changed('clamps'))release(s.clamps)
    if(changed('bridge')||changed('gallery'))stowGallery(Math.max(s.gallery??0,s.bridge))
    moveHardware(s,previous)
    const dt=previous?Math.max(0,s.time-previous.time):0
    const moving=previous&&Math.abs(s.elevator-previous.elevator)>.0001
    const next=Math.min(1,Math.max(0,opened+(moving?-1:1)*dt*3.5))
    const liftChanged=changed('elevator')||opened!==next
    if(liftChanged)moveLift(s.elevator,next)
    if(changed('elevator'))moveLabels(s.elevator)
    // The carriage can still be travelling when the ship is well above
    // the launch site. Drive cached lighting from the actual mechanisms.
    const padChanged=changed('clamps')||changed('stand')||changed('wet')
    const moved=liftChanged||changed('height')||changed('spread')||changed('sled')||
      changed('damper')||changed('pusher')||changed('bridge')||changed('gallery')||
      changed('sqd')||changed('clamps')||changed('stand')
    opened=next
    previous=s
    return {moved,padChanged}
  }
  update({time:0,night:0,height:vehicle.idleRail,spread:0,sled:0,damper:0,pusher:0,stand:false,bridge:0,sqd:0,clamps:0,elevator:0,wet:0})
  return {root,update,lamps:k.lamps,wet:mat.wet}
}
