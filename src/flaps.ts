import { BufferGeometry, Float32BufferAttribute, Group, Matrix4, MeshStandardMaterial, Vector3 } from 'three'
import { DEG } from './recovery'
import { hullRadius, instances, Parts, PI, polar, yaw, type XYZ } from './shipParts'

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

export function makeFlaps(root:Group, material:MeshStandardMaterial, fittings:Parts, forward:boolean) {
  const base=forward?37.5:1.5, height=forward?9.4:14
  const radius=forward?4.94:4.64, slope=forward?.185:0
  const x=(y:number)=>.055-slope*y
  const blade=new Parts()
  blade.add(loft(forward?[
    [0,2.14,2.28,.024],[.082,1.21,2.35,.087],[.24,x(.24),2.37,.151],
    [.52,x(.52),2.38,.184],[3.54,x(3.54),2.364,.175],[3.79,x(3.79),2.286,.172],
    [7.34,x(7.34),-.146,.128],[9.16,x(9.16),-1.456,.088],[9.4,x(9.4),-1.62,.025],
  ]:[
    [0,3.59,3.69,.023],[.13,2.88,3.835,.101],[.64,.055,3.86,.214],
    [1.06,.055,3.86,.239],[7.68,.055,3.849,.228],[7.92,.055,3.768,.224],
    [13.62,.055,.548,.141],[13.92,.055,.281,.072],[14,.055,.171,.025],
  ]))

  // The bearing axis is tangent to the ogive, not parallel to the tank.
  // The fixed fairing bridges the changing distance to the pressure shell.
  const shaft=(y:number):XYZ=>[-slope*y,y,0]
  const axis=new Vector3(...shaft(1)).normalize()
  const r=forward?.213:.271
  const stations:Station[]=[]
  for(const t of [0,.022,.067,.19,.34,.5,.66,.81,.933,.978,1]) {
    const y=t*(height+1.18)-.59
    const inside=hullRadius(base+y)-radius-.064
    const taper=Math.min(1,Math.min(t,1-t)*15)
    const outside=inside+.069+taper*(-slope*y+.05-inside)
    stations.push([y,inside,outside,r*(.22+1.16*taper)])
  }
  const fairing=loft(stations)
  // Instance order fixes which local face carries the ceramic tiles through
  // the entire roll of each blade. Keep the port/starboard pairing intact.
  const pivot=[1,-1].map(s=>{
    const a=s*(forward?110:90)*DEG
    const matrix=yaw(a-PI/2,...polar(a,radius,base))
    fittings.at(matrix,()=>{
      fittings.add(fairing,0x797c7d)
      fittings.rod(0x393a3b,shaft(0),shaft(height),r,16)
      const sleeves=forward?5:7
      for(let i=0;i<sleeves;i++) {
        const y=.16+i*(height-.66)/(sleeves-1)
        fittings.rod(0x979899,shaft(y),shaft(y+.34),r+.042,16)
        for(const d of [0,.31])fittings.rod(0x595955,shaft(y+d),shaft(y+d+.034),r+.05,16)
      }
    })
    return matrix
  })
  const mesh=instances(root,blade.geometry(),material,pivot,forward?'Forward flaps · 140°':'Aft flaps · 180°')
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
