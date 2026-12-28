import {boosterHardware,shipHardware,machinedAlloy,millStamp} from "./airframe"
import {
  CylinderGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Group, Matrix4, Mesh,
  MeshStandardMaterial, Path, Shape, Texture, TorusGeometry, Vector3,
} from 'three'
import {
  doorR, doorY, hullRadius, instances, lathe, lintel, mount, ogive, Parts, PI, polar, pose,
  shipSkin, sill, TAU, windowArc, yaw,
} from './shipParts'
import { steelSkin } from './shipFinish'
import { PIN } from './recovery'
import { makeFlaps } from './flaps'
import { engines } from './raptors'
import { createCabin } from './shipCabin'

const shadow = 0x30373e, alloy = 0x949ba0, silver = 0xc4c8c9, graphite = 0x20242b
const metal = new MeshStandardMaterial({ vertexColors: true, metalness: .73, roughness: .34, side: DoubleSide })

function extrude(points: [number, number][], depth: number, bevel: number) {
  const s = new Shape()
  points.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y))
  s.closePath()
  return new ExtrudeGeometry(s, {
    bevelEnabled: bevel > 0, depth, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2,
  }).translate(0, 0, -depth / 2)
}

function gridFin() {
  const f = new Parts()
  // Local +Z points out from the tank. A single rolled rim with a radiused
  // inside corner leaves the cells open all the way through the fin.
  const span=4.60, width=3.8, rim=.126, bevel=.024
  function outline(path:Path, inset:number) {
    const x=width/2-inset, z=span-inset, r=.201-inset
    path.moveTo(-x+r,inset).lineTo(x-r,inset).quadraticCurveTo(x,inset,x,inset+r)
    path.lineTo(x,z-r).quadraticCurveTo(x,z,x-r,z)
    path.lineTo(-x+r,z).quadraticCurveTo(-x,z,-x,z-r)
    path.lineTo(-x,inset+r).quadraticCurveTo(-x,inset,-x+r,inset)
  }
  const frame=new Shape(), cut=new Path()
  outline(frame,bevel)
  outline(cut,rim-bevel)
  frame.holes.push(cut)
  const depth=.45-2*bevel
  f.add(new ExtrudeGeometry(frame,{depth,bevelThickness:bevel,bevelSize:bevel,
    bevelSegments:2,curveSegments:4}).translate(0,0,-depth/2).rotateX(PI/2),0x646566)

  // Blunt the knife edges on the diagonal webs. Their narrow shoulders pick
  // up grazing light independently of the darker, recessed cell walls.
  const web=extrude([[-.009,-.2],[.009,-.2],[.023,-.16],[.023,.16],
    [.009,.2],[-.009,.2],[-.023,.16],[-.023,-.16]],1,0)
  const w=width/2-rim, d=span-2*rim
  for(const dir of [-1,1]) for(let i=-11;i<=11;i++) {
    const k=i*.36
    const z1=Math.max(-d/2,-w-k), z2=Math.min(d/2,w-k)
    if(z1>=z2) continue
    const mid=(z1+z2)/2
    f.add(web,i%4===0?0x777472:0x56595a,yaw(dir*PI/4,dir*(mid+k),0,mid+span/2)
      .scale(new Vector3(1,1,Math.SQRT2*(z2-z1)+.044)))
  }
  // Folded ribs at the hinge and scarf plates across the rim splices.
  const rib=extrude([[.45,.036],[1.731,.036],[1.731,.26],[.86,.62],[.51,.55]],.036,.009)
  for(const side of [-1,1]) {
    const mirror=side<0?PI:0
    for(const y of [-.194,.194])f.add(rib,0x66696b,pose([0,y,0],[side*PI/2,0,mirror]))
    f.rod(0x353941,[side*.42,0,.1],[side*1.032,0,.1],.268,20)
    f.rod(0x919598,[side*.582,0,.1],[side*.817,0,.1],.286,20)
    for(const x of [.56,.84,.988]){
      f.rod(0xb2aea4,[side*(x-.013),0,.1],[side*(x+.013),0,.1],.281,20)
    }
    for(const x of [.723,1.02,1.48]) {
      f.rod(shadow,[side*x,.204,.26],[side*x,.224,.26],.062,12)
      f.rod(silver,[side*x,.222,.26],[side*x,.253,.26],.043,6)
    }
    for(const z of [.46,2.3,4.14]){
      const x=side*width/2
      f.box(0x414345,[x,0,z],[.025,.357,.278])
      f.box(0x868584,[x+side*.014,0,z],[.015,.331,.246])
      for(const y of [-.098,.098])for(const dz of [-.066,.066])
        f.rod(shadow,[x,y,z+dz],[x+side*.04,y,z+dz],.025,6)
    }
    for(const y of [-.192,.192])
      f.box(0x94918b,[side*1.896,y,span/2],[.013,.021,span-.42])
    f.box(0x94918b,[0,side*.192,span-.004],[width-.42,.021,.013])
  }
  return f.geometry()
}

// The raised collars are part of the shared tube profile. Positions along Y
// are fractions of the distance between the two attachment points.
function separationStrut() {
  const p=new Parts()
  p.add(lathe([[.09,-.413],[.09,.413]],12),0x8a8985)
  for(const end of [-1,1]) {
    p.at(pose([0,0,0],[end<0?0:PI,0,0]),()=>{
      p.add(lathe([[.117,-.5],[.117,-.448],[.099,-.416]],12),0x615f5c)
      p.add(lathe([[.099,-.416],[.099,-.41],[.09,-.408]],12),0xbab2a3)
    })
  }
  return p.geometry()
}

function assembleBooster(root: Group, finish: MeshStandardMaterial) {
  const shell = lathe([[4.48,2.75],[4.5,2.80],[4.5,68.24],[4.48,68.3]],128)
  mount(root,new Mesh(shell,finish),'Super Heavy / 304L tank barrel')
  const parts = new Parts()
  boosterHardware(parts)
  parts.add(lathe([[.01,2.76],[4.48,2.76]],80),0x282629)
  const cap:[number,number][]=[[4.48,68.26],[4.28,68.48],[3.7,68.73],[2.8,68.98],[1.8,69.1],[.58,69.19]]
  // Overlapping gores on the heat shield above the methane dome.
  for(let i=0;i<20;i++){
    const a=i*TAU/20
    parts.add(lathe(cap,6,a,TAU/20),[0xaaa9a3,0xb3b2aa,0xa3a6a6,0xafada6][i%4])
    for(let j=1;j<cap.length;j++)
      parts.rod(0x706e68,polar(a,...cap[j-1]),polar(a,...cap[j]),.018,6)
  }
  parts.add(lathe([[.595,69.181],[.578,69.206],[.514,69.23],[.001,69.237]],40),0x797977)
  for(const [r,y] of [cap[2],cap[4]]) parts.ring(0xaaa49b,y,r,.022,120)
  parts.add(lathe([[4.38,72.3],[4.5,72.3],[4.5,71.94],[4.38,71.94],[4.38,72.3]],96),alloy)
  parts.add(lathe([[4.48,67.68],[4.54,67.72],[4.54,68.2],[4.48,68.25]],96),shadow)
  for(let i=0;i<80;i++) parts.at(yaw(i*TAU/80),()=>{
    parts.box(0x858786,[0,67.92,4.54],[.107,.65,.077])
  })
  for (const y of [2.81,3.18,4,4.1,4.2,19.98,38,59.8,68.23,72.21]) {
    parts.ring(y===3.18?shadow:alloy, y, 4.497, y>=4&&y<4.3?.025:.047,96)
  }
  // The cable raceway faces the launch tower.
  parts.box(alloy,[0,35,-4.61],[.65,65,.26])
  parts.box(silver,[0,35,-4.78],[.43,65,.13])
  for(const x of [-.29,.29]) parts.rod(shadow,[x,3,-4.72],[x,67.5,-4.72],.042)
  for(let i=0;i<32;i++) parts.box(0x606870,[0,4+i*2,-4.77],[.638,.051,.17])

  const chine=extrude([[4.43,3.11],[5.23,3.93],[5.23,19.64],[4.46,21.1]],.38,.047)
  for(let i=0;i<6;i++) parts.at(yaw((i+.28)*TAU/6),()=>{
    parts.add(chine,0x9c9c99)
    parts.box(0x666667,[5.24,11.81,0],[.062,15.62,.16])
    for(let j=0;j<4;j++) parts.box(alloy,[4.95,5+4*j,0],[.63,.061,.49])
  })
  for (const a of [1.18,-1.18]) parts.at(yaw(a),()=>{
    parts.rod(0x8d9394,[0,4,4.53],[0,65.4,4.53],.071)
    for(let i=0;i<15;i++) parts.box(0x626669,[0,6+i*4,4.54],[.25,.099,.18])
  })

  // The stage ring contains exactly twenty fork joints and forty open diagonals.
  const braces: Matrix4[] = []
  const up = new Vector3(0,1,0)
  for(let i=0;i<20;i++) {
    const a=i*TAU/20
    parts.at(yaw(a),()=>{
      parts.box(shadow,[0,68.31,4.36],[.64,.35,.32])
      parts.box(alloy,[0,68.35,4.57],[.41,.31,.09])
      parts.box(0x6e716e,[0,3.43,4.54],[.22,.34,.15])
      parts.box(shadow,[0,3.61,4.55],[.16,.08,.16])
      parts.box(0x3a3837,[0,2.81,4.42],[.29,.24,.26])
    })
    for(const s of [-1,1]) {
      const low=new Vector3(...polar(a+s*.027,4.35,68.4))
      const high=new Vector3(...polar(a+s*(PI/20-.045),4.35,72.02))
      const direction=high.clone().sub(low)
      const matrix=new Matrix4().makeScale(1,direction.length(),1)
      const rotation=new Matrix4().makeRotationAxis(up.clone().cross(direction).normalize(),up.angleTo(direction))
      braces.push(rotation.multiply(matrix).setPosition(low.lerp(high,.5)))
    }
  }
  instances(root,separationStrut(),metal,braces,'Hot stage / 40 struts')

  const angles=[PI/2,-PI/2,0]
  for(const a of angles) parts.at(yaw(a),()=>{
    parts.box(0x43484a,[0,60.37,4.50],[1.55,.70,.38])
    parts.rod(alloy,[-.8,60.48,4.63],[.8,60.48,4.63],.205,14)
    if(a!==0) {
      parts.box(silver,[0,PIN.booster+.083,4.76],[.3,.166,.55])
      parts.box(0x62666a,[0,PIN.booster+.025,4.90],[.33,.05,.30])
    }
  })
  mount(root,new Mesh(parts.geometry(),metal),'Chines, raceway and catch pins')
  const frames=angles.map(a=>yaw(a,...polar(a,4.55,60.5)))
  const fins=instances(root,gridFin(),metal,frames,'T-pattern grid fins')
  const tmp = new Matrix4()
  return (t:number,amount:number) => {
    frames.forEach((m,i)=>fins.setMatrixAt(i,tmp.makeRotationX(amount*(.24*Math.sin(t*1.72+i*2)-.12)).premultiply(m)))
    fins.instanceMatrix.needsUpdate=true
  }
}

function shipDetails(root:Group,detail:Parts) {
  shipHardware(detail)
  detail.add(lathe([[.001,3.19],[4.42,3.19],[4.48,.02]],80),shadow)
  for(const h of [.06,.37])detail.ring(alloy,h,hullRadius(h),.034,96)
  // The pressure-shell beads run underneath the windward insulation.
  for(const h of [1.4,2.1,28.98,36.54,38.99,41.66]){
    const a=h>38?1.87:1.54
    detail.add(new TorusGeometry(hullRadius(h),.022,6,72,TAU-2*a),alloy,pose([0,h,0],[-PI/2,0,a-PI/2]))
  }
  // Keep the entire 300 mm journal tangent to the damped bearing surface.
  // The larger root fillet ends before the inboard edge of the catch rail.
  const saddle=extrude([[-.29,-.222],[-.21,-.321],[.21,-.321],[.29,-.222],
    [.29,.222],[.21,.321],[-.21,.321],[-.29,.222]],.313,.021)
  for(const a of [-PI/2,PI/2])detail.at(yaw(a,0,PIN.ship+.15,0),()=>{
    const axis=pose([0,0,0],[PI/2,0,0])
    detail.add(saddle,0x535451,pose([0,0,4.4]))
    detail.add(lathe([[.291,4.568],[.291,4.598],[.279,4.613],[.19,4.613]],36),0x92918b,axis)
    detail.add(lathe([[.196,4.61],[.196,4.645],[.181,4.661],[.162,4.665]],36),0x3b3937,axis)
    for(let j=0;j<8;j++) {
      const x=.24*Math.sin(TAU*j/8), y=.24*Math.cos(TAU*j/8)
      detail.rod(shadow,[x,y,4.611],[x,y,4.621],.039,12)
      detail.rod(silver,[x,y,4.62],[x,y,4.643],.028,6)
    }
    detail.add(lathe([[.173,4.659],[.159,4.679],[.15,4.701],[.15,4.977],[.145,4.982]],40),silver,axis)
    detail.add(lathe([[.142,4.978],[.15,4.987],[.15,5.053],[.14,5.068],
      [.103,5.068],[.092,5.061],[.092,5.043]],40),0x767775,axis)
    detail.rod(graphite,[0,0,5.041],[0,0,5.05],.094,24)
    detail.rod(alloy,[0,0,5.048],[0,0,5.077],.067,6)
    detail.rod(shadow,[0,0,5.075],[0,0,5.079],.031,6)
  })
  for(const a of [-1.89,1.89]) detail.at(yaw(a),()=>{
    const s=Math.sign(a)
    for(const [x,r,c] of [[s*.078,.082,alloy],[-s*.088,.04,shadow]]){
      detail.rod(c,[x,4.42,4.557],[x,35.82,4.557],r,12)
      for(const [y,dir] of [[4.42,-1],[35.82,1]]){
        detail.rod(c,[x,y,4.557],[x,y+dir*.223,4.45],r,12)
        detail.rod(0x5c5e60,[x,y-.06,4.557],[x,y+.06,4.557],r+.018,12)
      }
    }
    for(let k=0;k<16;k++) {
      const y=5+k*2
      detail.box(shadow,[0,y,4.511],[.41,.098,.065])
      detail.box(0x858786,[0,y,4.584],[.42,.056,.135])
      for(const x of [-.182,.182])detail.rod(shadow,[x,y,4.648],[x,y,4.671],.02,6)
    }
  })
  detail.box(alloy,[0,15.08,-4.543],[1.18,1.76,.26])
  for(const x of [-.27,.27]) for(const y of [14.64,15.32]) {
    detail.rod(graphite,[x,y,-4.61],[x,y,-4.82],.21,16)
    detail.rod(alloy,[x,y,-4.8],[x,y,-4.88],.15,16)
  }
  for(const a of [2.52,-2.52]) detail.at(yaw(a),()=>{
    detail.rod(0x606063,[0,5.2,4.5],[0,29.2,4.5],.086)
    detail.box(0xabb1b2,[0,17.17,4.574],[.218,23.86,.096])
    for(const s of [-1,1])detail.box(0x727576,[s*.111,17.17,4.55],[.026,23.86,.137],[0,-s*.174,0])
    for(let i=0;i<7;i++){
      const y=5.56+3.84*i
      detail.box(0x474a4e,[0,y,4.624],[.257,.084,.029])
      detail.box(alloy,[0,y,4.641],[.239,.052,.014])
      for(const x of [-.091,.091])detail.rod(graphite,[x,y,4.644],[x,y,4.668],.015,6)
    }
    for (const y of [5,29.4,35.19,37.49]) {
      detail.rod(0x757879,[0,y,4.45],[0,y,4.536],.228,24)
      detail.add(new TorusGeometry(.229,.026,6,24),shadow,pose([0,y,4.536]))
    }
  })

  // Mullions follow the curvature of the upper ogive. Window frames are
  // separate from the glazing so they can receive shadows from the tower.
  const glass=new Parts()
  const edge:[number,number][]=Array.from({length:7},(_,i)=>{
    const y=sill+(lintel-sill)*i/6
    return [hullRadius(y),y]
  })
  const strip=extrude([...edge,...edge.slice().reverse().map(([r,y]):[number,number]=>[r-.076,y])],.086,.012)
  for(const a of [0,PI]) {
    glass.add(ogive(sill,lintel,.084,12,a-windowArc,windowArc*2))
    for(let i=-3;i<=3;i++) {
      const t=a+windowArc*i/3
      // The recessed gasket, retaining strip and its screw heads follow the
      // same curve as the glazing, including the centre of the arch.
      detail.rod(graphite,polar(t,hullRadius(sill)-.105,sill),polar(t,hullRadius(lintel)-.105,lintel),.116,10)
      detail.add(strip,alloy,yaw(t-PI/2))
      for(const f of [.067,.36,.64,.933]){
        const y=sill+(lintel-sill)*f
        detail.rod(shadow,polar(t,hullRadius(y)+.01,y),polar(t,hullRadius(y)+.03,y),.017,6)
      }
    }
    for (const y of [sill,lintel]) {
      const r=hullRadius(y), sign=y===sill?1:-1
      detail.add(lathe([[r-.2,y-.066],[r+.021,y-.066],[r+.021,y+.066],[r-.2,y+.066]],48,a-windowArc,windowArc*2),shadow)
      detail.add(lathe([[r-.105,y+sign*.097],[r-.036,y+sign*.09],[r-.019,y+sign*.061]],48,a-windowArc,windowArc*2),graphite)
      detail.add(lathe([[r+.02,y-.033],[r+.032,y-.024],[r+.032,y+.024],[r+.02,y+.033]],48,a-windowArc,windowArc*2),alloy)
    }
  }
  const windows=mount(root,new Mesh(glass.geometry(),new MeshStandardMaterial({
    color:0x264456,metalness:.58,roughness:.16,transparent:true,opacity:.77,
    side:DoubleSide,depthWrite:false,forceSinglePass:true,
  })),'Observation gallery glazing')
  windows.castShadow=false

  // A cylindrical collar joins the inner and outer pressure shells.
  const collar=new CylinderGeometry(doorR-.02,doorR-.02,.51,64,1,true)
  detail.add(collar,0x727a82,pose([0,doorY,-4.33],[PI/2,0,0]))
  for(const z of [-4.57,-4.10]){
    detail.add(new TorusGeometry(doorR+.01,.075,8,64),shadow,pose([0,doorY,z]))
    for(let i=0;i<32;i++){
      const a=TAU*i/32
      const x=(doorR+.06)*Math.cos(a),y=doorY+(doorR+.06)*Math.sin(a)
      detail.rod(alloy,[x,y,z-.057],[x,y,z+.057],.031,6)
      if(i%2===0)detail.add(new TorusGeometry(doorR-.014,.048,6,5,TAU/32),0xf7b535,pose([0,doorY,z],[0,0,a]))
    }
  }
  const frameCount=detail.indexCount,doorStart=detail.count
  const leaf=new Parts()
  leaf.add(new CylinderGeometry(doorR-.035,doorR-.035,.087,48,1,false,0,PI),0x8e969a,pose([0,0,0],[PI/2,0,0]))
  leaf.box(shadow,[.036,0,0],[.066,2.26,.125])
  for(const z of [-.081,.081]) {
    leaf.box(0x363b40,[.49,0,z],[.57,.37,.11])
    leaf.box(0xd38d29,[.49,0,z*1.7],[.51,.16,.025])
    leaf.rod(silver,[.26,-.26,z*1.95],[.26,.26,z*1.95],.04)
  }
  const half=leaf.geometry()
  detail.add(half,0xffffff,pose([0,doorY,-4.365]))
  detail.add(half,0xffffff,pose([0,doorY,-4.365],[0,0,PI]))
  const doorCount=detail.indexCount
  // When the cabin is unloaded, dark reflective glazing closes off the
  // viewport in this same batch. Inside, use the real transparent panes.
  detail.add(windows.geometry,0x1b3447)
  const fittings=detail.geometry()
  mount(root,new Mesh(fittings,metal),'Ship feedlines, airlock and viewport frames')
  const position=fittings.getAttribute('position') as Float32BufferAttribute
  const leafPos=half.getAttribute('position')
  return (progress:number, inside:boolean)=>{
    // Guide both halves along the curved wall. Only upload the vertices
    // in the moving assembly, leaving all fixed fittings untouched.
    for(let i=0;i<leafPos.count;i++) {
      const r=4.365-leafPos.getZ(i)
      const a=Math.asin(leafPos.getX(i)/r)+progress*.30
      const x=r*Math.sin(a), y=leafPos.getY(i), z=-r*Math.cos(a)
      position.setXYZ(doorStart+i,x,doorY+y,z)
      position.setXYZ(doorStart+leafPos.count+i,-x,doorY-y,z)
    }
    position.addUpdateRange(doorStart*3,leafPos.count*6)
    position.needsUpdate=true
    windows.visible=inside||progress>.003
    fittings.setDrawRange(0,progress>=.999 ? frameCount : windows.visible ? doorCount : Infinity)
    windows.material.opacity=inside?.115:.77
  }
}

export function createShip(textures:Record<string,Texture>) {
  const booster=new Group(),ship=new Group()
  booster.name='Super Heavy V3'
  ship.name='Starship V3'
  const night={ value:0 }
  machinedAlloy(metal,textures.fields)
  const stamp=millStamp()
  const skin=(kind:'booster'|'ship'|'flap')=>steelSkin(kind,textures.metal,textures.fields,night,textures.gantry,stamp,textures.apron)
  const finControl=assembleBooster(booster,skin('booster'))
  mount(ship,new Mesh(shipSkin(),skin('ship')),'Starship V3 / steel and ceramic shield')
  const flapSkin=skin('flap')
  const fittings=new Parts()
  const aft=makeFlaps(ship,flapSkin,fittings,false)
  const fore=makeFlaps(ship,flapSkin,fittings,true)
  const updateEngines=engines(booster,ship,textures,night)
  const hatch=shipDetails(ship,fittings)
  const cabin=createCabin(ship,textures)
  let prevFin=-1,prevHatch=-1,prevInside=false
  function update(time:number,hatchOpen:number,finDeflect:number,inside:boolean,nightAmount=0,flaps=[0,0,0,0]) {
    night.value=nightAmount
    if (finDeflect!==prevFin || finDeflect!==0) finControl(time,finDeflect)
    prevFin=finDeflect
    aft(flaps)
    fore(flaps)
    if(prevHatch!==hatchOpen || prevInside!==inside) {
      hatch(hatchOpen,inside)
      cabin(inside,hatchOpen)
      prevHatch=hatchOpen
      prevInside=inside
    }
  }
  update(0,0,0,false)
  return {booster,ship,update,updateEngines}
}
