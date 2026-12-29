import {
  BufferGeometry, Color, DataTexture, Float32BufferAttribute, Group, LinearMipmapLinearFilter,
  Matrix4, Mesh, MeshStandardMaterial, RepeatWrapping, Vector3,
} from 'three'
import { noise } from './textures'

const V=(x:number,y:number,z:number)=>new Vector3(x,y,z)
const tau=Math.PI*2
const sand=0x9a866b, canvas=0x827565, suede=0x6d614e, leather=0x49433c
const rubber=0x302e29, graphite=0x3a3937, stitch=0xb1a080, piping=0x29261f
const dark=0x1f1e1b
type Section=[x:number,y:number,z:number,halfWidth:number,halfDepth:number,tint:number]

function frame(pts:Vector3[],i:number) {
  const tangent=pts[Math.min(i+1,pts.length-1)].clone().sub(pts[Math.max(0,i-1)]).normalize()
  const x=V(1,0,0).addScaledVector(tangent,-tangent.x)
  if(x.lengthSq()<.0001)x.crossVectors(tangent,V(0,1,0))
  x.normalize()
  return {x,z:new Vector3().crossVectors(x,tangent).normalize()}
}

// Dimensions in millimetres. A moving frame follows each phalanx, so the pads,
// piping and shell all stay attached when the hand extends toward a control.
class GlovePattern {
  private pos:number[]=[]
  private color:number[]=[]
  private finish:number[]=[]
  private uv:number[]=[]
  private indices:number[]=[]
  loft(rows:Section[],sides=14,shape=.84,underside=false) {
    const pts=rows.map(([x,y,z])=>V(x,y,z))
    let length=0
    for(let i=0;i<rows.length;i++) {
      const [,,,width,depth,tint]=rows[i]
      const center=pts[i]
      const {x,z}=frame(pts,i)
      if(i)length+=pts[i-1].distanceTo(center)
      const base=new Color(tint)
      for(let j=0;j<=sides;j++){
        const a=tau*(j/sides-.25),u=Math.cos(a),v=Math.sin(a)
        const p=center.clone().addScaledVector(x,Math.sign(u)*Math.pow(Math.abs(u),shape)*width)
          .addScaledVector(z,Math.sign(v)*Math.pow(Math.abs(v),shape)*depth)
        const k=this.pos.length/3
        this.pos.push(p.x*.001,p.y*.001,p.z*.001)
        this.uv.push(j/sides*(rows[Math.floor(rows.length*.5)][3]+rows[Math.floor(rows.length*.5)][4])*Math.PI/58,length/58)
        const shade=(underside?(.57+.43*Math.max(0,v)):1)*(.92+.08*Math.cos(a*3.))
        this.color.push(base.r*shade,base.g*shade,base.b*shade)
        this.finish.push(tint===canvas||tint===sand?1:0,tint===rubber||tint===piping||tint===graphite?1:0)
        if(i && j){
          const before=k-sides-1
          this.indices.push(before-1,k-1,before,before,k-1,k)
        }
      }
    }
  }
  cord(points:Vector3[],width:number,color:number) {
    this.loft(points.map(p=>[p.x,p.y,p.z,width,width,color]),6,1)
  }
  sew(points:Vector3[], count:number, width=.61) {
    this.cord(points,width*1.45,piping)
    // A fixed stitch count is shared by both morph targets. Individual arcs dip
    // below the leather at the needle holes, with a high, sunlit thread crown.
    for(let j=0;j<count;j++){
      const thread:Section[]=[]
      for(const u of [0,.46,.88]){
        const t=(j+u)*(points.length-1)/count
        const i=Math.floor(t)
        const p=points[i].clone().lerp(points[i+1],t-i)
        const mid=u===.46
        thread.push([p.x,p.y,p.z+(mid?width*1.62:0),width,mid?width:.32,mid?stitch:canvas])
      }
      this.loft(thread,5)
    }
  }
  sideSeam(rows:Section[],hand:number,stitches:number) {
    const pts=rows.map(([x,y,z])=>V(x,y,z))
    const points=rows.map((r,i)=>{
      const {x,z}=frame(pts,i)
      return pts[i].clone().addScaledVector(x,hand*r[3]*.545).addScaledVector(z,r[4]*.887)
    })
    this.sew(points.slice(1,-2),stitches,.53)
  }
  pad(x:number,y:number,z:number,w:number,h:number,d:number,tint:number) {
    this.loft([
      [x,y-h*.5,z,w*.35,.1,tint],[x,y-h*.39,z,w*.48,d*.72,tint],
      [x,y-h*.16,z,w*.5,d,tint],[x,y+h*.25,z,w*.49,d,tint],
      [x,y+h*.43,z,w*.44,d*.66,tint],[x,y+h*.5,z,w*.34,.1,tint],
    ],12,.63)
  }
  geometry(){
    const g=new BufferGeometry()
    g.setAttribute('position',new Float32BufferAttribute(this.pos,3))
    g.setAttribute('color',new Float32BufferAttribute(this.color,3))
    g.setAttribute('fabricType',new Float32BufferAttribute(this.finish,2))
    g.setAttribute('uv',new Float32BufferAttribute(this.uv,2))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    return g
  }
}

function palm(a:GlovePattern) {
  // Field jacket, bound cuff, tightening strap and its keeper.
  a.loft([
    [1,-257,-13,69,61,suede],[0,-194,-9,63,53,canvas],[1,-138,-6,60,50,canvas],
    [0,-124,-5,58,51,suede],[-1,-112,-4,63,55,sand],[-3,-103,-3,62,54,canvas],
    [-2,-95,-1,56,48,suede],[1,-86,-1,59,51,sand],[0,-76,0,60,49,canvas],
    [1,-67,0,56,45,canvas],[0,-59,1,55,42,suede],[0,-45,0,51,40,sand],[0,-31,0,48,36,suede],
  ],22,.89,true)
  a.loft([
    [0,-70,0,54,43,leather],[0,-67,0,57,45,rubber],[0,-64,0,58,46,leather],
    [0,-60,0,58,45,canvas],[0,-55,0,57,44,sand],[0,-48,0,55,42,suede],
    [0,-44,0,54,42,leather],[0,-42,0,54,41,piping],[0,-18,0,49,37,rubber],
    [0,-14,0,52,38,suede],[0,-11,0,51,37,sand],[0,-8,0,49,35,leather],[0,5,0,45,33,suede],
  ],22,.79,true)
  a.loft([
    [0,-44,0,55,43,dark],[0,-42,0,56,44,rubber],[0,-40,0,56,44,leather],
    [0,-23,0,53,41,graphite],[0,-21,0,52,40,piping],[0,-18,0,50,37,dark],
  ],22,.73)
  a.pad(9,-31,41,43,22,4,leather)
  a.pad(20,-31,44,7,26,3,0x756d5d)
  a.pad(6,-31,44,5,5,2,0x9a8a76)
  a.sew([V(-48,-39,24),V(-33,-39,36.6),V(-16,-39,42.4),V(-4,-39,44.5)],11)
  a.sew([V(-47,-26,22),V(-32,-26,35.4),V(-15,-26,41.6),V(-4,-26,42.5)],11)
  a.cord([V(-19,-124,47),V(-18,-103,51),V(-15,-87,48),V(-14,-70,43),V(-13,-62,44)],1.15,piping)
  a.cord([V(-16,-124,48),V(-15,-103,52),V(-12,-87,49),V(-11,-70,44),V(-10,-62,45)],.73,stitch)
  // Tapered palm. The thumb web and index root overlap the gusset, leaving a
  // continuous silhouette on the far side of the hand.
  a.loft([
    [0,-10,0,46,34,suede],[0,0,0,45,32,canvas],[0,8,0,44,29,sand],
    [0,18,0,44,28,suede],[1,29,0,47,27,leather],[1,49,1,52,26,graphite],
    [0,69,2,53,24,leather],[0,81,1,52,22,leather],[0,91,0,48,19,graphite],
    [2,99,-1,39,12,rubber],[3,100,-2,35,2,dark],
  ],22,.74,true)
  a.pad(-2,48,23,84,58,6,graphite)
  a.pad(-1,72,22,93,38,9,piping)
  a.pad(-1,73,24,89,34,9,graphite)
  for(let j=0;j<4;j++){
    const x=-33+j*22,y=73+Math.sin(j*.9)*3
    a.pad(x,y,29,20,26,6,0x514c43)
    a.pad(x,y+1,32,16,22,4,leather)
    a.sew([V(x-8.2,y+4,31.8),V(x-8.3,y-4,32.1),V(x-6.8,y-9,32.4),
      V(x,y-10,32.9),V(x+6.8,y-9,32.4),V(x+8.3,y-4,32.1),V(x+8.2,y+4,31.8)],8,.52)
  }
  for(const s of [-1,1]){
    a.cord([V(19*s,12,26),V(28*s,22,24),V(39*s,39,23),V(45*s,62,19),V(44*s,79,17)],1.65,piping)
    a.sew([V(19*s,14,27),V(27*s,24,25),V(37*s,39,24),V(43*s,62,20),V(42*s,79,18)],16,.67)
  }
  a.sew([V(-38,51,27),V(-29,53,28.8),V(-12,54,29),V(7,54,29),
    V(25,53,28.7),V(37,51,27)],17,.67)
  a.sew([V(-27,18,24),V(-14,19,27),V(4,20,27.7),V(21,19,26.8),V(29,18,24)],12)
  for(let j=0;j<3;j++) {
    a.pad(-20+j*3.2,32+j*.8,29.5,1.8,7,1.05,0x998d78)
  }
  for(let j=-1;j<=1;j++){
    const x=j*17
    a.cord([V(x*.66,26,28),V(x*.84,39,29.2),V(x,57,29)],1,piping)
  }
  a.cord([V(-41,10,13),V(-31,10,23),V(-13,9,29),V(8,8,29),V(27,9,26),V(42,10,14)],1.25,rubber)
}

function pose(open:number) {
  const a=new GlovePattern()
  palm(a)
  for(let i=0;i<4;i++){
    const length=[73,90,97,91][i], r=[10.8,12.2,12.8,12.1][i]
    const base=V([-38,-13.2,12.6,37.5][i],[77,83,86,83][i],-1.6)
    const spread=[-.126,-.052,.018,.108][i]*(.74+.4*open)
    const samples:Section[]=[]
    const center=base.clone()
    let prev=0
    // First joint projects forward, middle and terminal joints wrap around the rail.
    const knots=[
      [0,1.06,1.15,leather],[.111,1.07,1.25,canvas],[.29,1,.99,suede],
      [.373,.94,.93,leather],[.39,.93,.94,piping],[.407,.96,.99,leather],
      [.438,.98,1.06,canvas],[.49,1,1.08,suede],[.525,.97,1,leather],
      [.57,.941,.995,canvas],[.674,.91,.93,sand],[.694,.88,.91,piping],
      [.714,.91,.91,suede],[.79,.91,.95,sand],[.878,.9,.94,canvas],
      [.933,.79,.81,leather],[.981,.51,.56,leather],[1,.07,.09,rubber],
    ]
    for(const [u,w,d,color] of knots){
      const v=(prev+u)*.5
      const angle=(.04+v*.4+(v>.43?.73:0)+(v>.7?.54:0)+.14*(3-i))*(1-open*.42)
      const l=(u-prev)*length
      center.addScaledVector(V(spread,Math.cos(angle),-Math.sin(angle)),l)
      samples.push([center.x,center.y,center.z,w*r,d*r,color])
      prev=u
    }
    a.loft(samples,12,.88,true)
    a.sideSeam(samples,1,13)
  }
  const thumb:Section[]=[
    [27,19,-6,16,12,leather],[39,29,-8,22,21,suede],[46,39,-12,23,22,canvas],
    [57,46,-18,20,19,canvas],[66,54,-23,17,16,suede],[71,61,-27,15.5,16,piping],
    [72,63,-27,16,16,sand],[76,69,-28,15.8,16,suede],[79,75,-29,15,15,leather],
    [80+open,78,-30,14,14,rubber],[81+open*2,81,-30,15,15,canvas],
    [83+open*4,89,-32,14,14.4,sand],[84+open*6,98,-35,13,13,suede],
    [84+open*8,104,-37,11,11,leather],[83+open*9,108,-39,7,8,leather],
    [82+open*9,110,-41,.4,.4,rubber],
  ]
  a.loft(thumb,14,.85,true)
  a.sideSeam(thumb,-1,16)
  return a.geometry()
}

function grainMap(){
  const n=256
  const pixels=new Uint8Array(n*n*4)
  let state=491
  const layer=(x:number,y:number,f:number)=>noise(x*f/n,y*f/n,f-1)
  for(let i=0;i<n*n;i++){
    const x=i%n,y=Math.floor(i/n)
    state=(Math.imul(state,1664525)+1013904223)>>>0
    const weave=Math.sin((x+y)*Math.PI*.25)*Math.cos((x-y)*Math.PI*.125)
    const random=(state>>>24)/255
    const stain=layer(x,y,8)*.64+layer(x,y,16)*.36
    const cracks=Math.max(0,1-7*Math.abs(layer(x,y,32)-.5))
    const mottling=layer(x,y,64)
    const grain=random*.25+weave*.05+mottling*.44+stain*.34-cracks*.21
    const worn=Math.min(1,Math.max(0,(stain*.74+.26*mottling-.47)*2.83))
    pixels[i*4]=Math.min(255,Math.max(0,grain*220+32))
    pixels[i*4+1]=166+57*random+29*cracks
    pixels[i*4+2]=worn*255
    pixels[i*4+3]=Math.round(127+weave*126)
  }
  const tex=new DataTexture(pixels,n,n)
  tex.wrapS=tex.wrapT=RepeatWrapping
  tex.generateMipmaps=true
  tex.minFilter=LinearMipmapLinearFilter
  tex.anisotropy=4
  tex.needsUpdate=true
  return tex
}

export function createGloves() {
  const root=new Group()
  root.name='First person / work gloves'
  const glove=pose(0),extension=pose(1)
  glove.morphAttributes.position=[extension.attributes.position]
  glove.morphAttributes.normal=[extension.attributes.normal]
  const fabric=grainMap()
  const dusk={value:0},indoor={value:0}
  const finish=new MeshStandardMaterial({
    vertexColors:true,map:fabric,bumpMap:fabric,bumpScale:.0022,roughnessMap:fabric,
    roughness:.89,metalness:.035,envMapIntensity:.52,
  })
  finish.onBeforeCompile=shader=>{
    shader.uniforms.uDusk=dusk
    shader.uniforms.uIndoor=indoor
    shader.vertexShader='attribute vec2 fabricType; varying vec2 fabricMix;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nfabricMix=fabricType;')
    shader.fragmentShader='uniform float uDusk,uIndoor;varying vec2 fabricMix;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      vec4 leather=texture2D(map,vMapUv);
      float cloth=fabricMix.x,grip=fabricMix.y;
      float polish=smoothstep(.03,.29,diffuseColor.g);
      float worn=leather.b*(.83-.51*polish)*(1.-grip*.73);
      diffuseColor.rgb*=(.48+.93*leather.r)*(1.+cloth*(leather.a-.5)*.59);
      diffuseColor.rgb+=vec3(.051,.034,.018)*worn;
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor-.18*worn-.084*(1.-polish)+.13*cloth-.14*grip,.34,.93);
    `).replace('#include <opaque_fragment>',`
      // Camera-relative bounce from the console below the hands. Preserve
      // knuckle and stitching relief even when the exterior is dark.
      float edge=pow(1.-saturate(dot(normal,normalize(vViewPosition))),3.);
      float screen=saturate(dot(normal,normalize(vec3(.12,.52,-.84))));
      vec3 spill=mix(vec3(.17,.205,.26),vec3(.42,.65,.87),uIndoor);
      outgoingLight+=diffuseColor.rgb*spill*(.27+.73*uDusk)*(.32+screen);
      outgoingLight+=vec3(.108,.097,.082)*edge*(.26+.74*cloth)*(1.-grip)*(.65+.5*leather.r);
      #include <opaque_fragment>
    `)
  }
  const hands=[new Mesh(glove,finish),new Mesh(glove,finish)]
  root.add(...hands)
  const basis=hands.map((_,i)=>{
    const axis=(i===0?V(.21,.49,-.87):V(-.23,.46,-.89)).normalize()
    const top=i===0?V(.26,.82,.53):V(-.16,.89,.45)
    const across=axis.clone().cross(top).normalize()
    return new Matrix4().makeBasis(across,axis,across.clone().cross(axis).normalize())
  })
  function update(time:number,walking:number,reach:number,fov:number,aspect:number,night=0,interior=false) {
    dusk.value=night
    indoor.value=Number(interior)
    // Keep both wrists near the bottom corners across zoom levels, and fit
    // the hands within the narrower horizontal field of portrait screens.
    const lens=Math.tan(fov*Math.PI/360)/Math.tan(35*Math.PI/180)
    const fit=Math.min(1,aspect/1.12)
    root.scale.set(.46*lens,.46*lens,.46)
    for(let i=0;i<2;i++){
      const hand=hands[i],s=i===0?1:-1
      const stride=Math.sin(time*9.2)*walking*s
      const lift=Math.sin(time*1.63+i)*.002+stride*.009
      const extend=(i===0?1:.52)*reach
      hand.scale.set((i===0?1:-1)*fit,fit,fit)
      hand.position.set(-s*aspect*.211,-.216-.042*fit+i*.012+lift,-.565+.16*fit+.009*stride)
      hand.position.x+=s*(extend*.044+.004*stride)*fit
      hand.position.y+=extend*.024
      hand.position.z-=extend*.042
      hand.quaternion.setFromRotationMatrix(basis[i])
      hand.rotateX(.043*stride-.11*extend)
      hand.rotateZ(.021*stride+.032*extend*s)
      hand.morphTargetInfluences![0]=Math.min(1,.045+.038*Math.sin(time*2.7+i)+.87*extend)
    }
  }
  update(0,0,0,70,16/9)
  return {root,update}
}
