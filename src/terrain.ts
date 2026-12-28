import { distantAir } from './environment'
import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, Scene, Texture } from 'three'
import { noise, seeded } from './textures'
import { cargo, sheds, yardTexture } from './yard'

export { cargo }

const sat=(x:number)=>Math.min(1,Math.max(0,x))
export function smooth(a:number,b:number,v:number){
  const t=sat((v-a)/(b-a))
  return t*t*(3-2*t)
}
function canal(x:number,z:number){
  return z-75-Math.sin(x*.011)*81-Math.sin(x*.024)*28
}
export function terrainHeight(x:number,z:number) {
  const r=Math.hypot(x,z)
  if(r<85) return 0
  const bunker=Math.hypot(x,z-260)
  if(bunker<11) return 6
  const farm=smooth(0,33,Math.max(Math.abs(x+113)-34,Math.abs(z+44)-34))
  const road=smooth(5,19,Math.abs(x-29))
  const sand=smooth(85,148,r)*farm
  const marsh=smooth(265,346,-x)*(1-smooth(15,72,Math.abs(canal(x,z))))
  const fbm=(noise(x*.004,z*.004)-.32)*10+(noise(x*.012,z*.012)-.5)*3.3+(noise(x*.034,z*.034)-.5)*1.46
  const drifts=1-Math.abs(noise(x*.007+3,z*.018)*2-1)
  const dune=(fbm+drifts*drifts*3.6-1.7)*(.36+smooth(250,640,x)*2.37+smooth(400,890,Math.abs(z))*.4)+.2
  const approach=(1-smooth(11,104,bunker))
  return sand*((Math.max(-.43,dune*road)*(1-marsh)-marsh*.58)*(1-approach)+6*approach)
}

// Nested grid around the apron. Cells shared by both axes include the four trench edges.
function groundGeometry(){
  // Preserve the planar extent of the trench without tessellating the entire
  // concrete slab into sub-metre triangles.
  const half:number[]=[7,35,60,75,80]
  for(let x=84;x<=4800;x+=x>=1200?120:x>=480?20:x>=180?6:3)half.push(x)
  const axis=[...half.map(x=>-x).reverse(),0,...half]
  const n=axis.length
  const positions:number[]=[], indices:number[]=[],uv:number[]=[]
  for(const [j,z] of axis.entries())for(const [i,x] of axis.entries()){
    positions.push(x,terrainHeight(x,z)-.016,z);uv.push(x/3.8,z/3.8)
    if(i*j===0 || (x>-35&&x<=35&&z>-7&&z<=7))continue
    const k=j*n+i
    indices.push(k-n-1,k-1,k,k-n-1,k,k-n)
  }
  const g=new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(positions,3))
  g.setAttribute('uv',new Float32BufferAttribute(uv,2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

export function makeTerrain(scene:Scene,tex:Record<string,Texture>,night:{value:number}){
  const yard=yardTexture()
  const m=new MeshStandardMaterial({roughness:.95,normalMap:tex.sand})
  m.normalScale.setScalar(.28)
  m.onBeforeCompile=shader=>{
    shader.uniforms.tFields={value:tex.fields};shader.uniforms.tWear={value:tex.concrete}
    shader.uniforms.night=night
    shader.uniforms.tYard={value:yard}
    shader.vertexShader='varying vec3 vGround;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vGround=position;')
    shader.fragmentShader=`varying vec3 vGround;
    uniform sampler2D tFields,tWear,tYard;
    uniform float night;
    ${distantAir}
    // Preserve projected coverage as tyre tracks and lane paint recede.
    float band(float width,float off){
      float px=max(.006,fwidth(off));
      return min(1.,2.*width/px)*(1.-smoothstep(max(0.,width-.5*px),width+.5*px,abs(off)));
    }
    `+shader.fragmentShader.replace('#include <color_fragment>',`
    vec2 q=vGround.xz;
    vec4 large=texture2D(tFields,q*.00097),middle=texture2D(tFields,q*.0039),small=texture2D(tFields,q*.0193);
    vec4 grit=texture2D(tFields,q*.124);
    vec4 grain=texture2D(tFields,q*.368);
    vec2 atlas=q.y< -132.?(q+vec2(596.,658.))*2.:q*6.+vec2(512.,384.);
    vec3 yard=texture2D(tYard,atlas/1024.).rgb;
    float r=length(q);
    float road=abs(q.x-29.);
    float apron=max(max(abs(q.x)-75.,abs(q.y)-60.),(abs(q.x)+abs(q.y)-129.)*.707);
    float farm=max(abs(q.x+113.)-33.,abs(q.y+44.)-32.);
    float plant=min(apron,farm);
    vec4 crinkle=texture2D(tFields,q*.041);
    vec2 wind=q+vec2(5.*middle.g+small.r,11.*middle.b+crinkle.r);
    float silt=texture2D(tFields,wind*vec2(.0014,.005)).g;
    float salt=large.g*.41+middle.r*.26+small.r*.21+grit.r*.14+.164*silt;
    float scrub=smoothstep(.565,.628,salt+.083*(grain.r-.5)+.055*(grit.b-.5));
    scrub*=smoothstep(2.,19.,plant+grit.g*4.)*smoothstep(6.,16.,road);
    float soilMix=smoothstep(.445,.59,salt);
    vec3 soil=mix(vec3(.588,.421,.288),vec3(.367,.247,.145),soilMix);
    vec3 brush=mix(vec3(.153,.11,.056),vec3(.046,.043,.023),small.g);
    brush*=.46+.57*grain.b+.48*grit.r;
    soil=mix(soil,brush,scrub);
    soil*=.35+.37*middle.b+.37*small.r+.37*grit.b+.245*crinkle.g;
    soil*=.84+.3*texture2D(tFields,wind*vec2(.009,.033)).b;
    // Silt, dark tidal mud and the shallow channel share a meandering bank.
    float fork=abs(q.y-75.-sin(q.x*.011)*81.-sin(q.x*.024)*28.+(middle.r-.5)*14.+(small.r-.5)*8.);
    float marsh=smoothstep(265.,346.,-q.x);
    float bank=fork+(crinkle.r-.5)*4.+(grit.b-.5)*1.35;
    float water=marsh*(1.-smoothstep(13.,15.,bank));
    float mud=marsh*(1.-smoothstep(16.,31.,bank));
    soil=mix(soil,vec3(.242,.188,.132)*(.6+.7*grit.g),mud);
    soil=mix(soil,vec3(.07,.108,.135)+vec3(.089,.061,.037)*middle.r,water);
    float inlet=abs(q.y+58.+sin(q.x*.014)*60.+52.*middle.r+13.*small.g+3.*crinkle.r);
    soil=mix(soil,vec3(.217,.204,.18)*(.7+.57*middle.r),smoothstep(165.,238.,-q.x)*(1.-smoothstep(2.,9.,inlet)));

    // The perimeter track detours around the tank farm. Access lanes continue
    // from the cross road into the spaces between the warehouse rows.
    float bypass=length(max(abs(q+vec2(113.,44.))-vec2(32.,31.),0.))-15.;
    float perimeter=r-109.-7.*sin(q.y*.033);
    float turn=max(0.,1.-abs(perimeter-bypass)/23.);
    float track=abs(min(perimeter,bypass)-5.75*turn*turn);
    float byway=q.y+110.-q.x*.07+sin(q.x*.012)*10.;
    float yardEdge=max(abs(q.x+356.)-199.,abs(q.y+210.)-62.);
    float aisle=max(abs(mod(q.x+180.,39.)-19.5),max(abs(q.x+356.)-195.,max(-q.y-269.,byway)));
    float lane=min(min(road,track),min(aisle,abs(byway)));
    vec3 gravel=vec3(.36,.277,.195)*(.56+grit.r*.46+crinkle.r*.35);
    soil=mix(soil,gravel,1.-smoothstep(-2.,2.,yardEdge+2.*grit.g));
    float edge=lane+.36*grit.g+.61*crinkle.r;
    soil=mix(soil,gravel*.75,1.-smoothstep(4.9,8.7,edge));
    soil=mix(soil,gravel*(.78+.35*grain.b),band(5.25,edge));
    float traffic=lane+sin(q.x*.035+q.y*.022)*.24+small.r*.21;
    soil*=1.-.22*(band(.145,traffic-2.75)+band(.19,traffic-1.35))-.14*band(.14,traffic-4.35);
    float buildings=1.-smoothstep(-2.,5.,yardEdge);
    soil*=(1.-buildings*yard.r*.83)*(1.-buildings*yard.g*mix(.72,.13,night));

    // Sealant sits below the two slightly rounded margins of each slab.
    // Filter the groove in metres so the grid never becomes a screen pattern.
    vec2 uv=q/5.34;
    vec2 joint=(fract(uv+.5)-.5)*5.34;
    vec2 pixel=max(fwidth(q),vec2(.001));
    vec2 seam=1.-smoothstep(vec2(.008),.021+pixel*.65,abs(joint));
    float grid=max(seam.x*min(1.,.076/pixel.x),seam.y*min(1.,.076/pixel.y));
    float wear=texture2D(tWear,q*.063).r;
    float panel=textureLod(tFields,(floor(uv)+.5)/512.,0.).a;
    float dirty=.44+.33*small.g+.17*middle.b+.22*grit.g+.18*panel;
    float pores=smoothstep(.46,.92,grain.a)*(.55+.45*grit.b);
    float scuff=yard.g*(.66+.34*grit.g);
    float soot=exp(-.009*pow(max(abs(q.y)-1.5,0.),2.))*(1.-smoothstep(34.,71.,abs(q.x)));
    float stain=smoothstep(.49,.73,.4*crinkle.b+.26*grit.g+.34*small.b);
    vec3 conc=vec3(.352,.311,.258)*dirty*wear;
    conc*=1.-(.23*band(1.1,plant+1.6)+.19*band(.08,plant+3.5));
    conc*=1.-.18*pores-.17*stain-.33*scuff;
    conc=mix(conc,vec3(.082,.07,.064),soot*(.21+.37*stain+.11*grit.b));
    float gate=smoothstep(5.3,6.5,road);
    float stripe=max(yard.b,band(.097,plant+4.2)*gate);
    float paint=.53+.33*grain.b-.26*scuff;
    conc=mix(conc,vec3(.79,.488,.096),stripe*paint);
    conc=mix(conc,vec3(.81,.79,.72),band(.079,road-4.6)*smoothstep(26.,32.,abs(q.y))*paint);
    conc*=1.-.57*grid;
    // Parallel drains catch wash water on either side of the mount. Blend
    // the grate down to its open area ratio before the slots become subpixel.
    float channelWidth=abs(q.y)-12.63;
    float span=1.-smoothstep(31.4,31.65,abs(q.x));
    if(q.y<0.)span*=smoothstep(8.4,8.52,abs(q.x))*smoothstep(-19.8,-19.6,q.x);
    float drain=span*band(.224,channelWidth);
    float slots=1.-smoothstep(.16,.27,abs(fract(q.x/.117)-.5));
    slots=mix(slots,.43,smoothstep(.018,.079,pixel.x))*band(.166,channelWidth);
    conc=mix(conc,mix(vec3(.145,.149,.146),vec3(.024,.022,.018),slots)*wear,drain);
    float ao=1.-.31*exp(-.04*pow(max(0.,max(abs(q.x)-9.,abs(q.y)-9.)),2.))
                -.31*exp(-.036*pow(max(0.,max(abs(q.x)-6.,abs(q.y+18.5)-6.)),2.));
    ao*=1.-.85*yard.r;
    float sandMask=smoothstep(-.04,.08,plant+(.52-grit.g)*.32);
    diffuseColor.rgb=mix(conc*ao,soil,sandMask);
    `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      float concreteRough=.84+.1*grit.b+.05*grain.r-.21*scuff-.11*stain+.085*grid;
      float sandRough=mix(.96-.17*mud,.18+.095*crinkle.g,water);
      roughnessFactor=clamp(mix(mix(concreteRough,.53,drain),sandRough,sandMask),.15,1.);
    `).replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
      metalnessFactor=.52*drain*(1.-slots);
    `).replace('#include <normal_fragment_maps>',`
      vec3 geometricNormal=normal;
      #include <normal_fragment_maps>
      float resolved=1.-smoothstep(.025,.074,fwidth(vNormalMapUv.y));
      vec3 soilNormal=normalize(mix(geometricNormal,normal,resolved));
      vec2 scrubSlope=(vec2(small.b,crinkle.b)-.5)*.36+(grit.rb-.5)*.49;
      float vegetation=scrub*smoothstep(5.6,8.4,lane)*(1.-buildings);
      soilNormal+=mat3(viewMatrix)*vec3(scrubSlope.x,0.,scrubSlope.y)*vegetation;
      vec3 flatWater=mat3(viewMatrix)*vec3(.034*(grit.r-.5),1.,.055*(grain.g-.5));
      soilNormal=mix(soilNormal,flatWater,water);
      vec2 lip=-sign(joint)*seam*(1.-smoothstep(vec2(.01),vec2(.04),pixel))*.22;
      vec2 gritSlope=(grain.gb-.5)*.086+(grit.ba-.5)*.048;
      vec3 slabNormal=tbn*vec3(lip+gritSlope,1.);
      normal=normalize(mix(slabNormal,soilNormal,sandMask));
    `).replace('#include <fog_fragment>',`#include <fog_fragment>
      if(r>2850.){
        vec3 direction=normalize(vGround-cameraPosition);
        vec3 haze=aerialPerspective(direction,night,horizonRadiance(direction,night),tFields);
        // Keep both HDR colour and coverage continuous across mixed MSAA
        // samples where the far edge of the ground meets the sky.
        gl_FragColor=mix(gl_FragColor,vec4(haze,0.),smoothstep(2850.,4440.,r));
      }
    `).replace('#include <emissivemap_fragment>',`
      float gantryGlow=exp(-.005*dot(q,q));
      float pools=exp(-.005*pow(length(vec2(abs(q.x)-54.,abs(q.y)-39.)),2.));
      float tankGlow=exp(-.001*pow(length(q-vec2(-109.,-56.)),2.));
      totalEmissiveRadiance+=night*diffuseColor.rgb*(vec3(2.65,.9,.15)*gantryGlow+
        vec3(.66,.62,.48)*pools+vec3(.62,.73,.85)*tankGlow);
    `)
  }
  const terrain=new Mesh(groundGeometry(),m)
  terrain.receiveShadow=true
  scene.add(terrain)
  const random=seeded(1524),ob=new Object3D(),col=new Color()
  const rock=new IcosahedronGeometry(1,0)
  const shrub=new BufferGeometry(),blades:number[]=[]
  for(let k=0;k<16;k++){
    const a=k*2.4,dx=Math.cos(a),dz=Math.sin(a),spread=.12+.45*random()
    const x=dx*.18,z=dz*.18
    blades.push(x-dz*.115,0,z+dx*.115,x+dx*spread,.31+random()*.36,z+dz*spread,x+dz*.115,0,z-dx*.115)
  }
  shrub.setAttribute('position',new Float32BufferAttribute(blades,3));shrub.computeVertexNormals()
  for (const [g,count] of [[rock,2500],[shrub,800]] as const) {
    const ins=new InstancedMesh(g,new MeshStandardMaterial({side:DoubleSide,roughness:1}),count)
    let i=0
    while(i<count){
      const theta=random()*Math.PI*2,r=96+random()**1.5*305
      const x=r*Math.sin(theta),z=r*Math.cos(theta)
      const farmDist=Math.hypot(Math.max(Math.abs(x+113)-32,0),Math.max(Math.abs(z+44)-31,0))
      const perimeter=r-109-7*Math.sin(z*.033)
      const turn=Math.max(0,1-Math.abs(perimeter-farmDist+15)/23)
      const loop=Math.min(perimeter,farmDist-15)-5.75*turn*turn
      if(farmDist<4||Math.abs(loop)<6||Math.abs(z+110-x*.07+Math.sin(x*.012)*10)<6||
         Math.abs(x-29)<7||Math.hypot(x,z-260)<12||x< -265&&Math.abs(canal(x,z))<18||
         Math.abs(x+356)<201&&Math.abs(z+210)<63)continue
      const s=(.11+random()**2*.94)*(g===rock?.63:1.24)
      ob.position.set(x,terrainHeight(x,z)-.025,z);ob.scale.set(s,s*(g===rock?.23+random()*.32:.9),s*.65)
      ob.rotation.y=theta*35;ob.updateMatrix();ins.setMatrixAt(i,ob.matrix)
      col.set(g===rock?0x8d745e:0x786241).multiplyScalar(.43+random())
      ins.setColorAt(i++,col)
    }
    ins.castShadow=ins.receiveShadow=true;scene.add(ins)
  }
  // Perimeter yards, cargo containers and security fencing.
  const blocks: [Matrix4,number,number][]=[]
  const poles:[Matrix4,number][]=[]
  function drum(x:number,y:number,z:number,r:number,len:number,color:number){
    ob.position.set(x,y,z);ob.scale.set(r,len,r);ob.rotation.set(0,0,0);ob.updateMatrix()
    poles.push([ob.matrix.clone(),color])
  }
  function box(x:number,y:number,z:number,w:number,h:number,d:number,color:number,rot=0,glow=0){
    ob.position.set(x,y,z);ob.scale.set(w,h,d);ob.rotation.set(0,rot,0);ob.updateMatrix()
    blocks.push([ob.matrix.clone(),color,glow])
  }
  // Recessed end doors sit inside the same envelope as the collision hull.
  const paint=[0xd4d1c1,0x984d32,0x6d7a86,0xb6afa3,0x424f5c,0xbec1bf]
  for(const [index,{x,z}] of cargo.entries()){
    const utility=index===4||index===13||index===20||index===29
    const c=utility?0xbcb9a8:paint[Math.floor(random()*paint.length)]
    const trim=col.setHex(c).multiplyScalar(.61).getHex()
    box(x,1.3,z,8.78,2.6,2.7,c)
    if(utility){
      // Ventilated power modules share the footprint of the ISO frames.
      for(const side of [-1,1]){
        box(x-2.34,1.4,z+1.354*side,3.21,1.78,.03,0x353837)
        for(let j=0;j<11;j++)box(x-2.34,.63+.154*j,z+1.38*side,3.15,.064,.04,0x6d7373)
        for(let j=0;j<3;j++){
          const dx=x+.09+j*1.56
          box(dx,1.28,z+1.36*side,1.49,2.21,.068,0xa9aaa2)
          box(dx+.56,1.21,z+1.4*side,.065,.28,.03,0x3a4040)
        }
      }
      for(const dx of [-2.93,-1.69]){
        drum(x+dx,2.66,z,.54,.17,0x5c5e5d)
        drum(x+dx,2.75,z,.47,.024,0x303535)
        for(let j=-3;j<=3;j++)box(x+dx+j*.115,2.78,z,.037,.035,.7,0x868983)
      }
    }else{
      for(let j=-10;j<=10;j++)box(x+j*.417,1.36,z,.155,2.54,2.79,c)
    }
    for(const s of [-1,1]){
      box(x,2.56,z+s*1.35,8.83,.135,.107,trim)
      box(x,.093,z+s*1.35,8.83,.18,.107,trim)
      box(x+s*4.387,1.3,z,.05,2.6,2.69,trim)
      for(const side of [-1,1]){
        box(x+s*4.414,1.3,z+side*.632,.036,2.32,1.19,c)
        box(x+s*4.436,1.3,z+side*1.316,.078,2.6,.145,trim)
        for(const rod of [.197,1.02])box(x+s*4.458,1.3,z+side*rod,.048,2.41,.043,0x989788)
        box(x+s*4.461,.97,z+side*.658,.042,.057,.795,0x4a4744)
      }
      box(x+s*4.453,1.84,z+.58,.036,.243,.46,0xc4bc97)
    }
  }
  for(const s of [-1,1]){
    for(const x of [-54,54]){
      const z=s*39
      drum(x,5.03,z,.084,10.1,0x606368)
      drum(x,.52,z,.255,1.03,0x918f88)
      box(x,9.71,z,2.17,.099,.127,0x55585a)
      box(x+.16,1.45,z,.27,.57,.36,0x83847d)
      for(const i of [-1,1]){
        box(x+i*.54,9.95,z,.91,.345,.48,0x3b4044)
        box(x+i*.54,9.829,z,.83,.186,.515,0xe7dece,0,5.5)
      }
    }
    const ground=terrainHeight(54,s*94)
    drum(54,ground+2.32,s*94,.1,4.64,0x474948)
    box(54,ground+4.91,s*94,1.66,.7,.58,0x434344)
    for(let j=0;j<4;j++)box(53.45+j*.36,ground+5,s*93.71,.271,.46,.191,0xe6ebd8,0,9)
    for(let j=-69;j<=69;j+=3){
      if(Math.abs(j-29)<6)continue
      box(j,.96,60*s,.073,1.94,.073,0x454445)
      if(j===21||j===36)box(j,.62,60*s,.193,1.22,.193,0xc69a4b)
      if(j!==21&&j<69)for(const h of [.21,1.36,1.79])box(j+1.5,h,60*s,3,.037,.037,0x494544)
    }
    for(let j=-54;j<=54;j+=3){
      box(75*s,1,j,.083,2,.083,0x494746)
      if(j<54)for(const h of [.21,1.36,1.79])box(75*s,h,j+1.5,.05,.044,3,0x594e46)
    }
    for(const side of [-1,1]){
      for(const h of [.21,1.36,1.79])box(72*side,h,57*s,8.49,.04,.04,0x494544,Math.PI/4*s*side)
      for(const n of [-1,1])box((72+n)*side,.97,(57-n)*s,.075,1.96,.075,0x484846)
    }
  }
  for(const [i,{x,z,w,d,h}] of sheds.entries()){
    const y=terrainHeight(x,z)
    box(x,y+h*.5-.8,z,w,h+1.6,d,i%5?0xa9a496:0x987c66)
    box(x,y+h+.12,z,w+.44,.3,d+.39,i%4?0xc4bfae:0x929489)
    box(x-w*.22,y+h+.59,z,2.72,.72,1.65,0x777970)
    box(x+w/2,y+1.62,z,.073,3.23,3.37,0x484843)
    box(x+w/2+.59,y+3.35,z,1.36,.13,3.77,0x737670)
    for(const side of [-1,1]){
      for(const bay of [-1,0,1]){
        const glow=random()>.77?1.7:0
        box(x+w*.249*bay,y+h*.65,z+side*d*.5,w*.214,h*.18,.09,glow?0xccac7b:0x475660,0,glow)
      }
      box(x+w*.335*side,y+h+.44,z,.21,1.3,.21,0x434343)
    }
  }
  // One material and draw call for the static yard. Only the floodlight
  // lenses and occupied workshop windows carry an emissive coefficient.
  const geometry=new BoxGeometry()
  const lamps=new InstancedBufferAttribute(new Float32Array(blocks.length),1)
  geometry.setAttribute('lampPower',lamps)
  const coating=new MeshStandardMaterial({metalness:.24,roughness:.62})
  coating.onBeforeCompile=shader=>{
    shader.uniforms.night=night
    shader.uniforms.tWear={value:tex.rust}
    shader.vertexShader='attribute float lampPower; varying vec4 yardPart;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
      yardPart=vec4((instanceMatrix*vec4(position,1.)).xyz,lampPower);`)
    shader.fragmentShader='uniform float night; uniform sampler2D tWear; varying vec4 yardPart;\n'+shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      vec3 local=yardPart.xyz;
      vec3 film=texture2D(tWear,vec2(local.x+local.z,local.y)*vec2(.17,.057)).rgb;
      float dirt=1.-smoothstep(.03,.47,local.y);
      diffuseColor.rgb*=.91+.16*film.g-.22*film.r-.38*dirt;
      totalEmissiveRadiance+=diffuseColor.rgb*night*yardPart.w;`)
  }
  const housing=new InstancedMesh(geometry,coating,blocks.length)
  blocks.forEach(([mx,c,power],i)=>{
    housing.setMatrixAt(i,mx);housing.setColorAt(i,col.setHex(c));lamps.setX(i,power)
  })
  housing.castShadow=housing.receiveShadow=true; scene.add(housing)
  const details=new InstancedMesh(new CylinderGeometry(1,1,1,14),new MeshStandardMaterial({metalness:.37,roughness:.54}),poles.length)
  poles.forEach(([mx,c],i)=>{details.setMatrixAt(i,mx);details.setColorAt(i,col.setHex(c))})
  details.castShadow=details.receiveShadow=true;scene.add(details)
}
