import {
  CanvasTexture, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial,
  Vector3, type Material,
} from 'three'
import { Hardware } from './airframe'
import { events } from './orbit'
import { Parts, lathe, mount, PI, polar, TAU, type Hull } from './shipParts'
import { smooth } from './terrain'

// Flight 15 reported a window and a payload count, not individual separation
// times. Interpolate identical conveyor cycles and let the last bus clear at
// the end of the window. These are render parameters, not flight telemetry.
export const satelliteCount=26
const travel=9
const cadence=(events.deployed-events.deploy-travel)/(satelliteCount-1)
export const releaseTime=(index:number)=>events.deploy+index*cadence
export const daylightRelease=releaseTime(17)-1
export const bayHeight=(hullHeight:number)=>hullHeight-21
const pitch=.395
const radius=4.5
const slotAngle=20*TAU/128
const halfHeight=.47

export function payloadState(time:number){
  const age=time-events.deploy
  const count=Math.min(satelliteCount,Math.max(0,1+Math.floor((age-travel)/cadence)))
  const opening=smooth(-8,0,age)*(1-smooth(1,9,time-events.deployed))
  const cycle=Math.max(0,Math.min(satelliteCount-1,Math.floor(age/cadence)))
  const next=cycle+(age>=0?1:0)
  return {count,opening,cycle,next:next<satelliteCount?releaseTime(next):null}
}

// A launch bay has a real opening along the leeward barrel. Reuse the flight
// skin shader, including the windward tiles, but omit all observation windows.
export function cargoSkin(hull:Hull){
  const y=bayHeight(hull.vehicle.shipHeight)
  const lo=y-halfHeight,hi=y+halfHeight
  const skin=new Parts()
  skin.add(lathe([[radius,0],[radius,lo]],128))
  skin.add(lathe([[radius,lo],[radius,hi]],88,PI+slotAngle,TAU-2*slotAngle))
  skin.add(lathe([[radius,hi],[radius,hull.base]],128))
  skin.add(hull.ogive(hull.base,hull.vehicle.shipHeight,0,86))
  return skin.geometry()
}

function satellite(){
  const body=new Parts()
  const rail=0xc7c9c8,titanium=0x888e90,dark=0x171d26,foil=0xc18a47
  body.box(dark,[0,0,0],[6.93,.188,3.42])
  for(const s of [-1,1]){
    body.box(rail,[0,0,s*1.72],[6.98,.221,.033])
    body.box(titanium,[s*3.48,0,0],[.04,.22,3.47])
    for(let i=0;i<25;i++){
      body.box(i%4===0?foil:dark,[(i-12)*.27,0,s*1.744],[.182,.105,.025])
    }
    for(let j=0;j<5;j++){
      body.rod(rail,[s*3.24,.124,j*.64-1.36],[s*3.47,.124,j*.64-1.36],.047)
    }
  }
  // Dielectric phased-array faces, a reflective service spine, antenna
  // hinges and local connector harnesses. The folded arrays lie above them.
  for(let i=0;i<8;i++)for(let j=0;j<4;j++){
    const x=(i-3.5)*.85,z=(j-1.5)*.84
    body.box((i+j)%2?0xe7e5d9:0xcccfcf,[x,-.101,z],[.83,.028,.82])
    body.box([0xb5b9b7,0xbac1c7,0x989e9d,0xb9bfbe][(i+j*3)%4],[x,.099,z],[.824,.022,.81])
    if(i===3||i===4){
      const side=i===3?1:-1
      body.box(dark,[x+side*.124,.118,z],[.45,.024,.568])
      body.box(j%3?rail:foil,[x+side*.124,.139,z],[.397,.023,.513])
      body.box(0x353e4b,[x+side*.124,.154,z],[.304,.011,.077])
      for(let k=0;k<4;k++)body.rod(k===0?foil:titanium,[x+side*(.26-k*.029),.157,z+.22],[x+side*(.26-k*.029),.157,z+.09],.008,5)
    }
  }
  body.box(0x333943,[0,.118,0],[.093,.044,3.43])
  for(const x of [-.054,.054])body.rod(foil,[x,.14,-1.7],[x,.14,1.7],.009,5)
  const panel=new Parts()
  panel.box(0x889192,[0,0,0],[2.8,.017,3.28])
  for(let i=0;i<8;i++)for(let j=0;j<5;j++){
    panel.box([0x19365d,0x182f57,0x233760][(i+j*2)%3],[(i-3.5)*.344,0,(j-2)*.646],[.337,.022,.638])
  }
  for(const s of [-1,1]){
    panel.box(foil,[0,0,1.62*s],[2.78,.026,.018])
    panel.rod(rail,[s*1.4,0,-1.61],[s*1.4,0,1.61],.016)
  }
  return {body:body.geometry(),panel:panel.geometry()}
}

// Sample the entire animation from mission time. Time acceleration, pause,
// rewinding a replay or viewing the second pad cannot drop or duplicate a bus.
export function releasePose(age:number){
  const speed=1.04
  const span=Math.max(0,age-3)
  const free=Math.max(0,age-travel)
  // Linearized radial drift and along-track deflection in the nearby
  // orbital frame. Start free flight at the conveyor's exit speed.
  const n=TAU/5380
  const radial=Math.min(travel-3,span)+Math.sin(free*n)/n
  const z=age<3?-speed/6*Math.max(0,age)**2:-speed*(radial+1.5)
  return {
    z,along:-2*speed*(1-Math.cos(free*n))/n,
    bank:.23*Math.sin(free*.067),unfold:smooth(15,56,age),
  }
}

export function createPayload(ship:Group,hull:Hull,finish:Material,metal:Material){
  const cargo=new Group()
  cargo.name='Orbital cargo configuration'
  ship.add(cargo)
  const barrel=mount(cargo,new Mesh(cargoSkin(hull),finish),'Cargo barrel and shield')
  const y=bayHeight(hull.vehicle.shipHeight)
  const frame=new Hardware()
  const graphite=0x222831,rail=0xaaaeb4,seal=0x10131b
  for(const s of [-1,1]){
    const h=y+s*halfHeight,a=PI+slotAngle*s
    frame.add(lathe([[4.34,h],[4.53,h],[4.53,h+s*.09],[4.49,h+s*.116]],42,PI-slotAngle-.051,2*slotAngle+.102),rail)
    frame.add(lathe([[4.501,h+s*.121],[4.51,h+s*.148]],42,PI-slotAngle,slotAngle*2),graphite)
    // Join both curved lips to the flat magazine. Even at grazing angles
    // the camera must see the tunnel ceiling or floor, never the far sky.
    frame.add(lathe([[2.05,h],[4.49,h]],40,PI-slotAngle,2*slotAngle),graphite)
    frame.add(lathe([[4.22,h],[4.26,h-s*.034],[4.30,h]],40,PI-slotAngle,2*slotAngle),rail)
    frame.rod(rail,polar(a,4.5,y-.58),polar(a,4.5,y+.58),.075)
    frame.rod(seal,polar(a,4.43,y-.5),polar(a,4.43,y+.53),.066)
    for(let i=0;i<=36;i++){
      const angle=PI+(i/18-1)*slotAngle
      frame.rod(graphite,polar(angle,4.53,h+s*.056),polar(angle,4.565,h+s*.056),.024,6)
    }
    // Guide rails and a dark enclosure inside the opening.
    frame.box(graphite,[s*3.6,y,0],[.13,1.46,4.57])
    frame.box(rail,[s*3.55,y-.178,-.36],[.15,.07,4.36])
    for(let j=0;j<14;j++){
      const z=-2.16+j*.31
      frame.rod(rail,[s*3.49,y-.06,z],[s*3.49,y-.22,z],.061,10)
    }
    frame.box(seal,[0,y+.57*s,0],[7.3,.06,4.8])
  }
  frame.box(graphite,[0,y,2.22],[7.32,1.52,.12])
  mount(cargo,new Mesh(frame.geometry(),metal),'Reinforced payload opening and rollers')
  const door=mount(cargo,new Mesh(lathe([[4.487,-halfHeight],[4.487,halfHeight]],40,PI-slotAngle,slotAngle*2),
    new MeshStandardMaterial({color:0xaeb4ba,metalness:.72,roughness:.34,side:DoubleSide})),'Inboard sliding door')
  door.position.y=y
  // Identification panel beside the dispenser on the uninsulated skin.
  const canvas=document.createElement('canvas')
  canvas.width=256;canvas.height=84
  const ctx=canvas.getContext('2d')!
  ctx.fillStyle='#151f30';ctx.fillRect(0,0,256,84)
  ctx.font='bold 73px monospace';ctx.fillStyle='#e3e6eb'
  ctx.fillText(hull.vehicle.id==='V3'?'S42':'V4',45,66)
  const id=new CanvasTexture(canvas)
  id.center.set(.5,.5);id.rotation=PI;id.anisotropy=4
  const plate=mount(cargo,new Mesh(lathe([[4.515,y-1.22],[4.515,y-.69]],16,PI-.19,.38),
    new MeshStandardMaterial({map:id,roughness:.54})),'Mission identification')
  plate.castShadow=false

  const moving=new Group()
  cargo.add(moving)
  moving.position.y=y
  const g=satellite()
  const material=new MeshStandardMaterial({vertexColors:true,metalness:.44,roughness:.31})
  const cells=new MeshStandardMaterial({vertexColors:true,metalness:.59,roughness:.19})
  cells.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 gridUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n gridUV=position.xz;')
    shader.fragmentShader='varying vec2 gridUV;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 st=gridUV*vec2(46.51,15.48);
      vec2 px=fwidth(st);
      vec2 metal=1.-smoothstep(vec2(.025),vec2(.035)+.65*px,abs(fract(st+.5)-.5));
      metal*=min(vec2(1.),.085/max(vec2(.001),px));
      diffuseColor.rgb+=vec3(.43,.52,.64)*max(metal.x,metal.y);`)
  }
  const buses=mount(moving,new InstancedMesh(g.body,material,7),'Starlink V3 / dispenser and released spacecraft')
  const wings=mount(moving,new InstancedMesh(g.panel,cells,7*8),'Starlink V3 / folding photovoltaic arrays')
  // The population and its bounds change by hundreds of metres between seeks.
  buses.frustumCulled=wings.frustumCulled=false
  const bus=new Matrix4(),hinge=new Matrix4(),strip=new Matrix4(),pivot=new Vector3()
  function update(active:boolean,time:number){
    cargo.visible=active
    if(!active)return
    const {opening,cycle}=payloadState(time)
    const inset=1-.039*smooth(0,.21,opening)
    door.scale.set(inset,1,inset)
    door.position.y=y+1.06*smooth(.18,1,opening)
    moving.visible=opening>0||time>=events.deploy&&time<events.deployed+450
    if(!moving.visible)return
    buses.count=wings.count=0
    for(let i=Math.max(0,cycle-4);i<Math.min(cycle+2,satelliteCount);i++){
      const age=time-releaseTime(i)
      if(age>450)continue
      const {z,along,unfold,bank}=releasePose(age)
      const layer=age<0?pitch*(1-smooth(10,13,age+cadence)):0
      bus.makeRotationY(bank).multiply(strip.makeRotationX(-.74*unfold)).setPosition(0,along+layer,z)
      buses.setMatrixAt(buses.count++,bus)
      // Four rigid leaves per wing, linked at their ends. Compact stacked
      // leaves peel apart only after the whole satellite clears the guide.
      for(const sign of [-1,1]){
        pivot.set(sign*3.46,.127,0)
        for(let j=0;j<4;j++){
          const a=(j%2?.012:PI-.012)*(1-unfold)
          const dx=1.4*Math.cos(a)*sign,dy=1.4*Math.sin(a)
          hinge.makeRotationZ(sign*a).setPosition(pivot.x+dx,pivot.y+dy,0)
          wings.setMatrixAt(wings.count++,strip.multiplyMatrices(bus,hinge))
          pivot.x+=dx*2;pivot.y+=dy*2
        }
      }
    }
    buses.instanceMatrix.needsUpdate=wings.instanceMatrix.needsUpdate=true
  }
  update(false,0)
  return {update,cargo,barrel}
}
