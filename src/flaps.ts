import { BufferGeometry, Float32BufferAttribute, Group, Matrix4, MeshStandardMaterial, Vector3 } from 'three'
import { DEG } from './recovery'
import { createHull, type Hull, instances, Parts, PI, polar, yaw, type XYZ } from './shipParts'

type Station = [y:number, root:number, tip:number, halfThickness:number]

// Closed, rounded sections through the stainless skin. The leading edge
// thins towards the wing tip and the outermost seams follow the sweep.
function loft(rows:Station[]) {
  const face=[[0,0],[.013,.62],[.043,.88],[.13,.99],[.42,1],[.78,.94],[.92,.8],[.977,.56],[1,0]]
  const section=face.concat(face.slice(1,-1).reverse().map(([u,z])=>[u,-z]))
  const n=section.length, position:number[]=[], triangles:number[]=[]
  for(const [y,root,tip,r] of rows){
    for(const [u,z] of section)position.push(root+(tip-root)*u,y,r*z)
  }
  const last=n*(rows.length-1)
  for(let row=0;row<last;row+=n)for(let k=0;k<n;k++){
    const i=row+k, j=row+(k+1)%n
    triangles.push(i,j,i+n, i+n,j,j+n)
  }
  for(let i=1;i<n-1;i++)triangles.push(0,i+1,i, last,last+i,last+i+1)
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(position,3))
  g.setIndex(triangles)
  g.computeVertexNormals()
  return g
}

// The load path is part of the moving blade. At zero deflection the shoe
// sits flat on the pad and the lip drops outside the 6.27 m rail edge.
function catchShoe(blade:Parts){
  blade.box(0x4c5157,[.59,.064,0],[.86,.128,.30])
  blade.box(0xbac0c3,[.97,.214,0],[1.78,.19,.35])
  blade.box(0x858b90,[1.84,.047,0],[.245,.508,.36])
  blade.box(0x363b40,[1.72,-.064,0],[.048,.244,.30])
  blade.add(loft([[.25,.063,2.13,.19],[.43,.025,2.16,.211],[.71,-.04,1.45,.208],
    [1.38,-.17,.58,.194],[2.14,-.35,.04,.176]]),0x828990)
  for(const x of [.26,.56,.86,1.16,1.46,1.76]){
    blade.rod(0x45494d,[x,.37,-.218],[x,.37,.218],.064,16)
    blade.rod(0xc1c4c3,[x,.37,-.23],[x,.37,.23],.042,6)
  }
}

export function makeFlaps(root:Group, material:MeshStandardMaterial, fittings:Parts, forward:boolean, hull:Hull=createHull()) {
  const {vehicle,hullRadius}=hull
  const v4=vehicle.id==='V4'
  const base=forward?(v4?55:vehicle.shipPin):1.5, height=forward?(v4?10:9.4):(v4?16:14)
  const radius=forward?4.66:4.64, slope=forward?(v4?.176:.215):0
  const x=(y:number)=>.055-slope*y
  const blade=new Parts()
  const stock:Station[]=v4?(forward?[
    // Keep the lower fairing inside the rail gap until it clears the lugs.
    [0,.07,.14,.03],[.23,x(.23),.21,.088],[1.51,x(1.51),.218,.111],
    [1.65,x(1.65),2.37,.155],[1.82,x(1.82),2.44,.178],
    [2.62,x(2.62),2.29,.156],[3.02,x(3.02),2.13,.149],
    [6.7,x(6.7),.28,.117],[9.72,x(9.72),-1.39,.082],[10,x(10),-1.57,.028],
  ]:[
    [0,3.72,3.81,.026],[.17,2.73,3.94,.113],[.54,.055,3.96,.218],
    [1.14,.055,3.96,.241],[8.37,.055,3.95,.232],[8.64,.055,3.83,.219],
    [15.57,.055,.47,.146],[15.92,.055,.281,.087],[16,.055,.17,.025],
  ]):forward?[
    [.15,2.65,2.78,.03],[.23,.5,2.9,.10],[.35,x(.35),2.94,.15],
    [.6,x(.6),2.95,.184],[3.12,x(3.12),2.88,.175],[3.42,x(3.42),2.76,.172],
    [7.34,x(7.34),-.225,.128],[9.16,x(9.16),-1.74,.088],[9.4,x(9.4),-1.94,.025],
  ]:[
    [0,3.59,3.69,.023],[.13,2.88,3.835,.101],[.64,.055,3.86,.214],
    [1.06,.055,3.86,.239],[7.68,.055,3.849,.228],[7.92,.055,3.768,.224],
    [13.62,.055,.548,.141],[13.92,.055,.281,.072],[14,.055,.171,.025],
  ]
  blade.add(loft(stock))
  if(forward&&!v4)catchShoe(blade)
  // V4 carries the load on fixed lugs on the ±X meridians. They stay
  // directly over the rails as the swept-back forward blades fold.
  if(forward&&v4)for(const side of [-1,1]){
    const pin=vehicle.shipPin, root=hullRadius(pin)
    fittings.at(yaw(side*PI/2,side*root,pin,0),()=>{
      fittings.box(0x51545a,[0,.34,-.045],[.47,.84,.29])
      fittings.box(0xbfc5cb,[0,.075,.222],[.34,.15,.54])
      fittings.box(0x747981,[0,.19,.27],[.29,.115,.38])
      for(const sign of [-1,1]){
        fittings.rod(0x74797b,[sign*.113,.211,.352],[sign*.113,.683,-.035],.082,10)
        fittings.rod(0xc2b9b1,[sign*.21,.15,.356],[sign*.157,.15,.356],.048,6)
      }
    })
  }

  // The bearing axis is tangent to the ogive, not parallel to the tank.
  // The fixed fairing bridges the changing distance to the pressure shell.
  const shaft=(y:number):XYZ=>[-slope*y,y,0]
  const axis=new Vector3(...shaft(1)).normalize()
  const r=forward?.213:.271
  const stations:Station[]=[]
  for(const t of [0,.022,.067,.19,.34,.5,.66,.81,.933,.978,1]) {
    const y=forward?.12+t*(height+.47):t*(height+1.18)-.59
    const inside=hullRadius(base+y)-radius-.064
    const taper=Math.min(1,Math.min(t,1-t)*15)
    const outside=inside+.069+taper*(-slope*y+.05-inside)
    stations.push([y,inside,outside,r*(.22+1.16*taper)])
  }
  const fairing=loft(stations)
  // Instance order fixes which local face carries the ceramic tiles through
  // the entire roll of each blade. Keep the port/starboard pairing intact.
  const pivot=[1,-1].map(s=>{
    const a=s*(forward&&v4?110*DEG:PI/2)
    const matrix=yaw(a-PI/2,...polar(a,radius,base))
    fittings.at(matrix,()=>{
      fittings.add(fairing,0x797c7d)
      fittings.rod(0x393a3b,shaft(forward?.22:0),shaft(height),r,16)
      const sleeves=forward?5:7
      for(let i=0;i<sleeves;i++) {
        const start=forward?.39:.16
        const y=start+i*(height-start-.5)/(sleeves-1)
        fittings.rod(0x979899,shaft(y),shaft(y+.34),r+.042,16)
        for(const d of [0,.31])fittings.rod(0x595955,shaft(y+d),shaft(y+d+.034),r+.05,16)
      }
    })
    return matrix
  })
  const mesh=instances(root,blade.geometry(),material,pivot,forward?(v4?'Forward flaps · 140°':'Forward flaps & catch shoes'):'Aft flaps · 180°')
  const tmp=new Matrix4()
  const previous=[NaN,NaN]
  return (angles:number[])=>{
    let changed=false
    for(let i=0;i<pivot.length;i++){
      const angle=angles[(forward?0:2)+i]*DEG*(i?-1:1)
      if(previous[i]===angle)continue
      previous[i]=angle
      mesh.setMatrixAt(i,tmp.makeRotationAxis(axis,angle).premultiply(pivot[i]))
      changed=true
    }
    if(changed){
      mesh.instanceMatrix.needsUpdate=true
      mesh.computeBoundingSphere()
    }
  }
}
