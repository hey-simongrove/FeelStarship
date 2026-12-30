import {
  BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, Group, InstancedMesh,
  LOD, Matrix4, MeshStandardMaterial, Texture, TubeGeometry, Vector2, Vector3,
} from 'three'
import { lathe, Parts, PI, polar, pose, TAU, yaw, type XYZ } from './shipParts'
import { boosterGimbalPose, gimbalEngines } from './recovery'
import { engineFinish } from './shipFinish'
import type { Vehicle } from './vehicle'

const soot = 0x28272a, dark = 0x393e43, grey = 0x72797d, steel = 0xa5a8a6
const chrome = 0xd9dcda, brass = 0xaf835c, copper = 0xa66646
const pump = 0, jacket = 1, liner = 2, lip = 3, clamp = 4, injector = 5
type Profile = [number,number][]

// Each engine carries its own axial coordinates and surface tag, including the
// two differently sized bells of the upper stage.
class Engine extends Parts {
  private regions: [number, number, number][] = []
  constructor(readonly vacuum:boolean, readonly segments:number, readonly v4:boolean) { super() }
  get detailed() { return this.segments>44 }
  get height() { return this.vacuum ? (this.v4?2.44:2.08) : 1.61 }
  get length() { return this.v4 ? (this.vacuum?3.2:3.15) : 3.1 }

  surface(type:number, color:number, section:Profile, n:number) {
    const from = this.count
    this.add(lathe(section, n), color)
    this.regions.push([from, this.count, type])
  }

  tube(color:number, radius:number, points:XYZ[], sides = 7) {
    const spline = new CatmullRomCurve3(points.map(p=>new Vector3(...p)))
    this.add(new TubeGeometry(spline, (points.length-1)*2, radius, sides, false),color)
  }

  finish() {
    const g = this.geometry(), p = g.getAttribute('position')
    const params = new Float32BufferAttribute(new Float32Array(this.count*4),4)
    for(let i=0;i<this.count;i++){
      params.setXYZW(i,p.getX(i),p.getY(i)/this.height,p.getZ(i),pump)
    }
    for(const [start,end,type] of this.regions){
      for(let i=start;i<end;i++) params.setW(i,type)
    }
    g.setAttribute('motor',params)
    return g
  }
}

function nozzle(b:Engine) {
  const R = b.vacuum ? 1.15 : .65, h = b.height
  const n = b.segments
  // Two distinct skins around a parabolic divergent section. Turning the
  // contour back into the throat keeps the bore open when viewed from below.
  const throat=b.v4?.115:.111
  const bore=(t:number)=>throat+(R-.028-throat)*(1-.24*t-.25*t*t-.51*t**4)
  const shell=(t:number)=>bore(t)+.018+.011*t
  const rows=b.detailed?[0,.08,.16,.25,.34,.43,.52,.60,.68,.75,.81,.86,.91,.95,.978,1]:
    n===44?[0,.12,.25,.36,.49,.61,.72,.81,.91,.965,1]:[0,.34,.6,.8,.932,1]
  const outer:Profile=rows.map(t=>[shell(t),t*h])
  const inner:Profile=rows.map(t=>[bore(t),t*h])
  inner.push([.110,h+.017],[.118,h+.074],[.125,h+.159])
  b.surface(jacket,0x939799,outer,n)
  b.surface(liner,0x827775,inner.reverse(),n)
  b.surface(injector,0x433e39,[[.001,h+.15],[.125,h+.15]],b.detailed?24:10)
  b.surface(lip,0xd6ccbd,b.detailed?[
    [R-.028,.023],[R-.028,.005],[R-.024,0],[R-.006,0],[R,.006],
    [R,.015],[R-.004,.019],[R-.004,.039],[R-.008,.043],[R-.021,.043],
  ]:n===44?[[R-.028,.005],[R-.022,0],[R-.005,0],[R,.009],[R,.035],[R-.018,.043]]:
    [[R-.028,0],[R,0],[R,.039],[R-.022,.042]],n)
  const bands=n>=44?[.104,.36,.565,.743,.898]:[.36,.743]
  for(const s of bands) {
    const y=s*h, w=(s===.565||s===.104)?.012:.022
    const lo=shell(s-w/h), hi=shell(s+w/h)
    const raised=s<.2?.009:.019
    b.surface(clamp,s===.104?0x9d856f:steel,b.detailed?[
      [lo-.004,y-w],[lo+raised-.004,y-w],[lo+raised,y-w+.004],
      [hi+raised,y+w-.004],[hi+raised-.004,y+w],[hi-.004,y+w],
    ]:[[lo,y-w],[lo+raised,y],[hi,y+w]],b.detailed?44:n===44?32:16)
  }
  if(!b.detailed) return

  // Split straps have a tangential bolt through both ears. Their locations
  // alternate, so the fasteners do not stack up along the same channel.
  for(const [s,a] of [[.36,.32],[.743,1.23],[.898,.51]]) {
    const r=shell(s), y=s*h
    for(const t of [a,a+PI]) b.at(yaw(t),()=>{
      for(const x of [-.033,.033])b.box(grey,[x,y,r+.035],[.026,.044,.063])
      b.rod(chrome,[-.062,y,r+.05],[.062,y,r+.05],.009,7)
      b.rod(brass,[.043,y,r+.05],[.059,y,r+.05],.016,6)
    })
  }
  // Two low-profile feed returns on the upper jacket.
  for(const a of [PI*.31,PI*1.31]) {
    const line:XYZ[]=[.57,.66,.76,.86,.94,.98].map(t=>polar(a,shell(t)+.027,t*h))
    line.push(polar(a,.175,h+.103))
    b.tube(steel,.019,line)
    for(const t of [.603,.795,.925]){
      b.rod(dark,polar(a,shell(t-.009)+.027,(t-.009)*h),polar(a,shell(t+.009)+.027,(t+.009)*h),.026)
    }
  }
}

function powerhead(b:Engine) {
  // The vacuum extension leaves less axial room for the powerhead under the
  // vehicle's thrust plate. Size the casting to meet the feed interfaces.
  const frame=new Matrix4().makeScale(1,(b.length-b.height)/1.49,1).setPosition(0,b.height,0)
  b.at(frame,()=>{
    // Split thrust lugs transfer load from the powerhead to the skirt plate.
    // The annular opening lets light past the cabling between the bells.
    if(b.segments>=44) {
      b.add(lathe([[.401,1.14],[.401,1.022],[.49,1.022],[.506,1.039],[.506,1.139]],24),grey)
      for(let i=0;i<4;i++)b.at(yaw(PI*(i+.5)/2),()=>{
        b.rod(steel,[0,.75,.176],[0,1.06,.461],.045,6)
        b.box(dark,[0,1.034,.453],[.167,.069,.125])
        if(b.detailed){
          for(const x of [-.058,.058])b.rod(chrome,[x,.976,.445],[x,1.014,.445],.02,6)
          b.rod(soot,[0,.915,.349],[0,.939,.374],.058)
        }
      })
      if(b.detailed) {
        for(let i=0;i<12;i++){
          const a=i*TAU/12
          b.rod(chrome,polar(a,.452,1.004),polar(a,.452,1.023),.015,6)
        }
      }
    }
    if(!b.detailed) {
      b.add(lathe([[.133,-.028],[.16,.16],[.196,.24],[.177,.72],[.241,.97],[.241,1.49]],12),grey)
      for(const s of [-1,1]){
        b.at(yaw(0,s*.314,.035*s,0),()=>{
          b.add(lathe([[.05,.12],[.137,.18],[.178,.32],[.151,.62],[.094,.71],[.094,1.28]],10),steel)
          b.rod(dark,[0,.33,0],[0,.402,0],.186,8)
          b.rod(grey,[0,.195,0],[-s*.135,.135,0],.063,7)
          if(b.segments===44) {
            b.rod(steel,[0,.25,-.112],[0,.25,-.194],.10,10)
            b.rod(brass,[0,.25,-.185],[0,.25,-.221],.044,6)
            b.rod(steel,[-s*.14,.27,-.15],[s*.051,1.12,-.33],.041)
            b.rod(dark,[s*.078,.239,-.071],[s*.217,.543,-.03],.033)
          }
        })
      }
      return
    }
    b.add(lathe([
      [.14,-.028],[.143,.028],[.171,.091],[.17,.18],[.182,.197],[.184,.374],[.152,.419],
      [.152,.59],[.218,.653],[.225,.715],[.21,.77],[.20,1.09],[.262,1.23],[.266,1.49],
    ],24),grey)
    for(const [y,r] of [[.079,.172],[.19,.202],[.399,.20],[.661,.239],[.77,.234]]){
      b.add(lathe([[r-.022,y-.021],[r,y-.018],[r,y+.012],[r-.017,y+.017]],20),y===.19?brass:steel)
    }
    for(let i=0;i<12;i++){
      const angle=i*TAU/12
      b.rod(chrome,polar(angle,.192,.164),polar(angle,.192,.209),.012,6)
      b.rod(dark,polar(angle,.217,.745),polar(angle,.217,.803),.015,6)
    }
    for(const s of [-1,1]){
      // Counterposed pump castings with stepped volutes, valve caps, unions
      // and a short crossover from the impeller to the central chamber.
      b.at(yaw(s*.16,s*.317,s*.064+.06,-s*.038),()=>{
        const r=s>0?.153:.139
        b.add(lathe([
          [.05,.08],[.099,.119],[r,.177],[r+.021,.216],[r+.024,.263],
          [r+.009,.312],[r,.35],[r,.479],[r-.01,.54],[.102,.606],
          [.111,.684],[.103,.728],[.084,.782],[.084,1.18],
        ],18),s>0?0x989fa5:0xa69a8f)
        for(const y of [.232,.346,.515,.696]) {
          const k=y===.696?.118:y===.232?r+.035:r+.01
          b.add(lathe([[k-.019,y-.015],[k,y-.012],[k,y+.012],[k-.019,y+.015]],16),y===.346?dark:chrome)
        }
        b.at(pose([0,.245,.084],[PI/2,0,0]),()=>{
          b.add(lathe([[.118,0],[.129,.06],[.123,.079],[.122,.088],[.097,.095],[.086,.116],[.041,.128],[.001,.128]],16),steel)
          b.rod(dark,[0,.125,0],[0,.133,0],.049,12)
          b.rod(brass,[0,.133,0],[0,.158,0],.032,6)
          for(let j=0;j<8;j++){
            b.rod(soot,polar(j*PI/4,.105,.085),polar(j*PI/4,.105,.103),.012,6)
          }
        })
        b.tube(grey,.061,[[0,.165,0],[0,.066,0],[-s*.053,.017,-.005],[-s*.138,.016,-.012],[-s*.219,.093,-.022]],10)
        b.tube(steel,.052,[[-s*.041,.445,-.066],[-s*.137,.446,-.139],[-s*.243,.488,-.13],[-s*.305,.648,-.073]],8)
        b.tube(copper,.019,[[s*.082,.177,.107],[s*.135,.263,.146],[s*.149,.411,.08],[s*.132,.617,.028],[s*.104,.68,0]],7)
        b.rod(dark,[0,.048,0],[0,.082,0],.077,12)
        b.rod(brass,[0,.554,0],[0,.579,0],r-.004,12)
        b.rod(steel,[s*.077,.464,0],[s*.221,.464,0],.056,10)
        b.rod(dark,[s*.197,.464,0],[s*.22,.464,0],.068,10)
        b.rod(brass,[s*.222,.464,0],[s*.246,.464,0],.04,6)
      })
      // Tied service lines, the mount clevis and a telescoping support.
      b.tube(steel,.047,[[s*.093,.155,-.085],[s*.17,.215,-.212],[s*.196,.331,-.24],[s*.179,.706,-.237],[s*.131,.839,-.09]],8)
      b.tube(dark,.029,[[s*.142,.34,.046],[s*.195,.54,.189],[s*.234,.67,.196],[s*.31,.736,.04]],6)
      b.box(dark,[s*.236,.906,.215],[.16,.24,.125])
      b.box(grey,[s*.236,.904,.285],[.135,.181,.035])
      b.rod(chrome,[s*.127,.252,.129],[s*.242,.844,.322],.032)
      b.rod(grey,[s*.17,.49,.205],[s*.276,1.035,.39],.062,10)
      b.rod(dark,[s*.169,.477,.199],[s*.178,.523,.215],.069,10)
      b.rod(steel,[s*.179,1.035,.39],[s*.366,1.035,.39],.055,10)
      b.rod(steel,[s*.217,.841,-.161],[s*.439,1.15,-.247],.061)
      b.box(grey,[s*.426,1.134,-.238],[.156,.061,.189])
    }
  })
}

function raptor(vacuum:boolean,segments:number,v4:boolean) {
  const b=new Engine(vacuum,segments,v4)
  nozzle(b)
  powerhead(b)
  return b.finish()
}

// Keep the fixed RVacs independent of the gimballed sea-level engines.
function tagUpper(g:BufferGeometry,base:number){
  const motor=g.getAttribute('motor')
  for(let i=0;i<motor.count;i++)motor.setW(i,motor.getW(i)+base)
  return g
}

function bank(material:MeshStandardMaterial, frames:Matrix4[], name:string) {
  const root=new LOD()
  const levels:InstancedMesh[]=[]
  root.name=name
  return {
    root,levels,
    add(geometry:BufferGeometry, distance:number){
      const mesh=new InstancedMesh(geometry,material,frames.length)
      frames.forEach((frame,i)=>mesh.setMatrixAt(i,frame))
      mesh.name=name+(distance>35?' · distant':distance?' · array':' · inspection')
      mesh.castShadow=mesh.receiveShadow=true
      levels.push(mesh)
      root.addLevel(mesh,distance,.075)
      mesh.visible=distance===0
    },
  }
}

// Engine count, pitch radius and bell rim radius, from the centre out.
export const boosterRings=[[3,.85,.59],[10,2.1,.644],[20,3.7,.57]] as const

// The order is the cutoff sequence used by the engine shader and plume.
// All mounts are stage-local at the lip, with the three gimballed SLs first.
export function upperMounts(vehicle:Vehicle) {
  const v4=vehicle.id==='V4', count=vehicle.upperEngines-3
  const ring=(n:number,r:number,y:number,offset:number)=>Array.from({length:n},(_,i)=>{
    const a=(i+offset)*TAU/n
    return yaw(a,...polar(a,r,y))
  })
  return {sea:ring(3,v4?.9:.89,.05,0),vacuum:ring(count,v4?3.15:2.87,.03,.5)}
}

export function engines(booster:Group,ship:Group,textures:Record<string,Texture>,night:{value:number},vehicle:Vehicle) {
  const v4=vehicle.id==='V4'
  const raptorName=v4?'Raptor 4':'Raptor 3'
  const firing={value:0},heat={value:0},elapsed={value:0},upperBurn={value:0}
  const material=engineFinish(textures,night,{firing,heat,elapsed,upperBurn},vehicle)
  const mounts:Matrix4[]=[]
  // A 3.70 m pitch circle leaves only 1.158 m between neighbouring outer
  // axes. Keep the plume axes fixed and preserve a gap between circular rims.
  for(const [count,r,rim] of boosterRings){
    for(let i=0;i<count;i++){
      const a=TAU*i/count
      mounts.push(yaw(a,...polar(a,r,0)).scale(new Vector3(rim/.65,1,rim/.65)))
    }
  }
  const cluster=bank(material,mounts,raptorName+' · 3 + 10 + 20')
  const {sea,vacuum}=upperMounts(vehicle)
  if(v4)for(const mount of sea)mount.scale(new Vector3(.66/.65,1,.66/.65))
  const upper=bank(material,sea,raptorName+' · sea level')
  const vac=bank(material,vacuum,'RVac')
  // The fixed trench feed looks at all 33 bells from 10.2 m below. Preserve
  // the machined lip there but skip the small hardware hidden behind it.
  for(const [segments,near,upperNear] of [[56,0,0],[44,9,14],[20,48,60]]){
    const sea=raptor(false,segments,v4)
    const vacuum=raptor(true,segments,v4)
    cluster.add(sea,near)
    upper.add(tagUpper(sea.clone(),10),upperNear)
    vac.add(tagUpper(vacuum,20),upperNear)
  }
  booster.add(cluster.root);ship.add(upper.root,vac.root)
  const tilt=new Matrix4(),centered=new Vector2(),previous=new Vector2()
  return (seconds:number,count:number,thrust:number,upperCount:number,gimbal:number,boosterGimbal=centered)=>{
    const dt=seconds-elapsed.value
    elapsed.value=seconds
    upperBurn.value=upperCount
    gimbalEngines(upper.root,gimbal)
    // Keep every LOD in sync while the returning booster crosses the camera
    // thresholds. The outer twenty engines are bolted to the thrust ring.
    if(v4&&!previous.equals(boosterGimbal)){
      previous.copy(boosterGimbal)
      for(let i=0;i<13;i++){
        const mount=mounts[i]
        boosterGimbalPose(boosterGimbal,tilt,mount.elements[12],mount.elements[14]).multiply(mount)
        for(const level of cluster.levels)level.setMatrixAt(i,tilt)
      }
      for(const level of cluster.levels)level.instanceMatrix.needsUpdate=true
    }
    firing.value=count
    const target=count?Math.min(1,thrust/(count*(v4?3:2.45))):0
    if(dt<0||dt>1)heat.value=target
    else heat.value+=(target-heat.value)*(1-Math.exp(-dt*(count?7:.42)))
  }
}
