import { onLanguageChange } from './locale'
import { type Vehicle, V3 } from './vehicle'
import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, DoubleSide, Euler, Float32BufferAttribute, Group,
  Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, ShaderMaterial, Texture, TorusGeometry,
  Uint8BufferAttribute, Vector3, Vector4, type Material,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { buttonAtlas, createDisplays, operatorKeys, videoRect, splitVideo, type BunkerState } from './bunkerDisplays'

const halfPi=Math.PI/2
const pose=(x:number,y:number,z:number,rx=0,ry=0,rz=0)=>
  new Matrix4().makeRotationFromEuler(new Euler(rx,ry,rz,'YXZ')).setPosition(x,y,z)

const enum Finish { Alloy, Carbon, Leather, Acoustic, Rubber }

// Compose a station in its local frames and bake the transform once. The entire cabin
// uses a single opaque draw even for the small adjustment wheels and fasteners.
class Assembly {
  basis=new Matrix4()
  private surface=Finish.Alloy
  private finishes?:number[]
  private positions:number[]=[]
  private normals:number[]=[]
  private colors:number[]=[]
  private uv:number[]=[]
  private indices:number[]=[]
  private cube=new BoxGeometry()
  private shaft=new CylinderGeometry(1,1,1,16)
  private quad=new PlaneGeometry()
  private cache=new Map<string,BufferGeometry>()
  constructor(detailed=false){if(detailed)this.finishes=[]}
  private add(geo:BufferGeometry, matrix:Matrix4, tint:number|string) {
    const m=new Matrix4().multiplyMatrices(this.basis,matrix)
    const {position,normal,uv}=geo.attributes, base=this.positions.length/3
    const p=new Vector3(), c=new Color(tint)
    for(let i=0;i<position.count;i++){
      p.fromBufferAttribute(position,i).applyMatrix4(m)
      this.positions.push(p.x,p.y,p.z)
      p.fromBufferAttribute(normal,i).transformDirection(m)
      this.normals.push(p.x,p.y,p.z)
      this.colors.push(c.r,c.g,c.b)
      this.finishes?.push(this.surface)
      this.uv.push(uv.getX(i),uv.getY(i))
    }
    if(geo.index) {
      for(let i=0;i<geo.index.count;i++) this.indices.push(geo.index.getX(i)+base)
    } else {
      for(let i=0;i<position.count;i++) this.indices.push(i+base)
    }
  }
  box(x:number,y:number,z:number,w:number,h:number,d:number,color:number|string,r=0,rx=0,ry=0,rz=0) {
    const m=pose(x,y,z,rx,ry,rz)
    if(!r) return this.add(this.cube,m.scale(new Vector3(w,h,d)),color)
    const key=[w,h,d,r].join('/')
    if(!this.cache.has(key)) this.cache.set(key,new RoundedBoxGeometry(w,h,d,1,r))
    this.add(this.cache.get(key)!,m,color)
  }
  panel(finish:Finish,...args:Parameters<Assembly['box']>){
    this.surface=finish
    this.box(...args)
    this.surface=Finish.Alloy
  }
  cylinder(x:number,y:number,z:number,r:number,h:number,color:number|string,rx=0,rz=0) {
    this.add(this.shaft,pose(x,y,z,rx,0,rz).scale(new Vector3(r,h,r)),color)
  }
  ring(x:number,y:number,z:number,r:number,bore:number,color:number|string,rx=0,ry=0,arc=Math.PI*2) {
    const key=['T',r,bore,arc].join('/')
    if(!this.cache.has(key)) this.cache.set(key,new TorusGeometry(r,bore,7,32,arc))
    this.add(this.cache.get(key)!,pose(x,y,z,rx,ry),color)
  }
  face(x:number,y:number,z:number,w:number,h:number,rx=0,cell?:[number,number,number,number]) {
    this.add(this.quad,pose(x,y,z,rx).scale(new Vector3(w,h,1)),0xffffff)
    if(cell) {
      const [col,row,nx,ny]=cell
      for(let i=this.uv.length-8;i<this.uv.length;i+=2){
        this.uv[i]=(this.uv[i]+col)/nx
        this.uv[i+1]=(this.uv[i+1]+ny-row-1)/ny
      }
    }
  }
  // The panes share vertices at each bend. UVs store distance along the
  // curve to the lower and upper seals, in metres even over the roof.
  canopy(sections:number[][]){
    const arc=[0],angles:number[]=[]
    for(let i=1;i<sections.length;i++){
      const [z,y]=sections[i-1],dz=sections[i][0]-z,dy=sections[i][1]-y
      arc.push(arc[i-1]+Math.hypot(dy,dz))
      angles.push(Math.atan2(dz,dy))
    }
    sections.forEach(([z,y],i)=>{
      const angle=(angles[Math.max(i-1,0)]+angles[Math.min(i,angles.length-1)])*.5
      const start=this.positions.length/3
      for(const x of [-6.02,6.02]){
        this.positions.push(x,y,z)
        this.normals.push(0,-Math.sin(angle),Math.cos(angle))
        this.colors.push(1,1,1)
        this.uv.push(arc[i],arc[arc.length-1]-arc[i])
      }
      if(i)this.indices.push(start-2,start-1,start,start,start-1,start+1)
    })
  }
  build(parent:Group,material:Material) {
    const g=new BufferGeometry()
    g.setAttribute('position',new Float32BufferAttribute(this.positions,3))
    g.setAttribute('normal',new Float32BufferAttribute(this.normals,3))
    g.setAttribute('color',new Float32BufferAttribute(this.colors,3))
    g.setAttribute('uv',new Float32BufferAttribute(this.uv,2))
    if(this.finishes){
      g.setAttribute('finish',new Uint8BufferAttribute(this.finishes,1))
      this.finishes=[]
    }
    g.setIndex(this.indices)
    const mesh=new Mesh(g,material)
    parent.add(mesh)
    this.positions=[];this.normals=[];this.colors=[];this.indices=[];this.uv=[]
    this.cache.clear()
    return mesh
  }
}

// Window, ceiling strip and instrument reflections are evaluated analytically in the
// cabin's local frame. This keeps the secondary camera feeds free of extra lights.
function interiorFinish(fields:Texture,base:Vector3) {
  return new ShaderMaterial({
    vertexColors:true,
    toneMapped:false,
    uniforms:{night:{value:0},glow:{value:0},fields:{value:fields},base:{value:base}},
    vertexShader:`
      attribute float finish;
      varying float materialId;
      varying vec3 p, n, tint;
      varying vec2 faceUv;
      void main() {
        p=position;
        n=normal;
        faceUv=uv;
        tint=color;
        materialId=finish;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying float materialId;
      varying vec3 p, n, tint;
      varying vec2 faceUv;
      uniform float night,glow;
      uniform sampler2D fields; uniform vec3 base;
      float rim(vec2 q,vec2 size){
        vec2 d=abs(q)-size;
        return length(max(d,0.))+min(max(d.x,d.y),0.);
      }
      vec3 keyRing(vec2 q, float x, vec3 light) {
        float edge=abs(rim(q-vec2(x,.089),vec2(.104,.075)));
        return light*(.071*exp(-edge*98.)+.019*exp(-edge*29.));
      }
      // Fade the weave and acoustic perforations into their mean colour
      // when a pixel spans more than one repeat.
      float detail(vec2 footprint){
        return 1.-smoothstep(.34,.96,max(footprint.x,footprint.y));
      }
      void main() {
        vec3 V=normalize(cameraPosition-base-p);
        vec2 metalUv=p.xz+vec2(.272,-.867)*p.y;
        vec2 d=p.yz-vec2(.843,-3.045);
        float deckHeight=dot(d,vec2(.973666,.227978));
        vec2 desk=vec2(p.x,dot(d,vec2(-.227978,.973666)));
        vec2 q=vec2(mod(p.x+1.862,3.116)-1.558,desk.y);
        vec4 grain=texture2D(fields,metalUv*1.54);
        vec4 brush=texture2D(fields,metalUv*vec2(.11,4.3));
        vec4 dust=texture2D(fields,metalUv*.16);
        float scratches=smoothstep(.74,.89,brush.b)*smoothstep(.51,.81,grain.g);
        float variation=.80+.19*grain.a+.13*brush.b+.10*dust.r;
        float metal=smoothstep(.053,.28,tint.g);
        float polish=1.,micro=.023,textureLight=0.;
        vec2 panel=vec2(abs(n.x)>.7?p.z:p.x,p.y);
        vec2 weave=mat2(.707,-.707,.707,.707)*desk*172.;
        vec2 vents=panel*58.,studs=p.xz*33.;
        float fabricRes=detail(fwidth(weave));
        float ventRes=detail(fwidth(vents));
        float treadRes=detail(fwidth(studs));
        vec2 fineEdge=min(faceUv,1.-faceUv);
        float seam=min(fineEdge.x,fineEdge.y);
        float px=max(.0005,fwidth(seam));
        if(materialId>.5){
          metal=0.;
          scratches=0.;
          if(materialId<1.5){
            // Two-over, two-under diagonal carbon twill beneath clear resin.
            vec2 ij=floor(weave);
            float over=step(2.,mod(ij.x-ij.y,4.));
            float tow=sin(3.14159*fract(mix(weave.x,weave.y,over)));
            float sheen=mix(V.x-V.z,V.x+V.z,over);
            variation*=1.+fabricRes*(.23*(tow-.64)+.065*(over-.5));
            textureLight=.011*fabricRes*tow*sheen*sheen;
            polish=.69;
          }else if(materialId<2.5){
            // Matte upholstery with pressed seams and broken pore highlights.
            float welt=1.-smoothstep(.002,.004+px,abs(seam-.066));
            variation*=(.89+.2*grain.b+.09*grain.a)*(1.-.33*welt);
            micro=.105;
            polish=.24;
          }else if(materialId<3.5){
            vents.x+=.5*mod(floor(vents.y),2.);
            float hole=1.-smoothstep(.14,.29,length(fract(vents)-.5));
            variation*=.92-ventRes*(hole-.14)*.64*smoothstep(.012,.03,seam);
            polish=.19;
          }else{
            float tread=1.-smoothstep(.31,.39,length(fract(studs)-.5));
            variation*=.87+.17*treadRes*(tread-.4);
            polish=.18;
            micro=.08;
          }
        }
        vec3 N=normalize(n+micro*(grain.gba-.5)+.017*polish*(brush.agr-.5));
        vec3 R=reflect(-V,N);
        float facing=clamp(dot(N,V),0.,1.);
        float key=max(0.,dot(N,normalize(vec3(-.4,.58,-.8))));
        float sky=clamp(N.y*.46+.5,0.,1.);
        float grazing=pow(1.-facing,3.);
        vec3 lamp=mix(vec3(.69,.78,.94),vec3(.1,.17,.33),night)+glow*vec3(1.61,.47,.11);
        float window=exp(-.16*max(0.,p.z+3.4));
        vec3 lit=tint*(vec3(.12,.14,.16)+sky*vec3(.215,.24,.27)+lamp*key*window);
        float glint=smoothstep(.56,.99,-R.z)*smoothstep(-.2,.3,R.y);
        float strip=pow(max(0.,dot(R,normalize(vec3(.1,.93,.34)))),48.);
        float shine=.018+.14*grazing+.088*metal;
        vec3 spec=lamp*glint*shine + vec3(.79,.89,1.)*strip*shine*1.82;
        spec+=vec3(.124,.16,.19)*grazing*sky;
        float skyStrip=exp(-abs(R.y-.42)*15.)*smoothstep(.25,1.,-R.z);
        spec+=lamp*skyStrip*(.027+metal*.11);
        // Rounded edges catch a narrow, broken line of specular reflection.
        vec2 edgePx=fineEdge/max(fwidth(faceUv),vec2(.0001));
        float bevel=1.-smoothstep(.06,1.23,min(edgePx.x,edgePx.y));
        float curve=min(1.,length(fwidth(n))*.64);
        float wear=bevel*(.28+.72*grain.g)+curve*(.34+.66*brush.r);
        spec+=(vec3(.062,.071,.088)+lamp*.073)*wear*(.15+.85*sky+metal);
        spec+=vec3(.041,.038,.032)*scratches*sky;
        spec=spec*polish+textureLight*vec3(.78,.91,1.);
        // Inverse of the sloped desk transform. Contact shadows remain in place
        // when walking around the bank or looking along the deck at a grazing angle.
        float ao=.62+.38*smoothstep(.01,.85,p.y);
        ao*=.63+.37*smoothstep(0.,.42,min(7.65-abs(p.x),4.59-p.z));
        vec3 lights=vec3(0.);
        if(abs(deckHeight)<.2 && abs(q.y)<.45 && abs(p.x+.304)<4.65) {
          float deck=1.-smoothstep(.006,.043,deckHeight);
          float rail=abs(q.x);
          float center=rim(q-vec2(.232,.048),vec2(1.047,.205));
          float calculator=rim(q-vec2(-1.08,.038),vec2(.175,.184));
          float bank=rim(q-vec2(0.,-.269),vec2(1.445,.081));
          float shadow=min(center,min(calculator,bank));
          ao*=1.-.68*exp(-max(0.,shadow)*74.)*deck;
          ao*=1.-.45*exp(-abs(rail-1.46)*35.);
          ao*=1.-.55*smoothstep(.27,.434,-q.y);
          if(p.x< -1.86)ao*=1.-.39*exp(-max(0.,rim(q-vec2(1.06,.021),vec2(.188,.137)))*33.)*deck;
          lights=keyRing(q,-.161,vec3(1.,.355,.065))+keyRing(q,.081,vec3(.055,.46,1.))+
              keyRing(q,.323,vec3(.07,.84,.395))+keyRing(q,.572,vec3(1.,.162,.041))+
              keyRing(q,.814,vec3(.08,.67,.72))+keyRing(q,1.056,vec3(.55,.59,.28));
          if(abs(p.x+.304)>1.52)lights*=.31;
          // Diffuse spill from the display bank and a short reflected streak
          // on the deck rails beneath the monitors.
          float screenLight=exp(-max(0.,q.y+.3)*5.6);
          lights+=vec3(.008,.019,.024)*screenLight*sky;
          spec+=vec3(.037,.078,.092)*polish*screenLight*pow(max(0.,-R.z),5.);
          vec2 knob=vec2(mod(q.x+.045,.09)-.045,q.y+.269);
          float knurl=1.-smoothstep(.216,.225,rail);
          if(rail<.225 && q.y<-.18 && deckHeight>.059 && deckHeight<.112){
            float angle=atan(knob.y,knob.x+.00001);
            float tooth=.5+.5*cos(angle*27.);
            spec+=vec3(.086,.098,.111)*tooth*knurl*max(0.,N.z);
            lit*=.7+.30*tooth;
          }
          float halo=exp(-abs(length(knob)-.032)*143.)*knurl;
          lights+=halo*(q.x>.14?vec3(.32,.095,.018):vec3(.026,.12,.24));
          vec2 toggle=vec2(mod(rail-.343,.068)-.034,q.y+.299);
          if(rail>.34 && rail<.748)lights+=vec3(.085,.152,.224)*exp(-length(toggle)*97.);
          lights*=smoothstep(-.05,.012,deckHeight)*(1.-smoothstep(.094,.163,deckHeight));
          spec+=vec3(.024,.048,.06)*sky*exp(-abs(q.y+.283)*8.)*(.3+brush.g);
        }
        vec3 outColor=(lit+spec)*ao*variation+lights;
        gl_FragColor=vec4(outColor,1.);
        #include <colorspace_fragment>
      }`,
  })
}

function makeGlass(fields:Texture,base:Vector3,dome:boolean) {
  return new ShaderMaterial({
    side:DoubleSide,transparent:true,forceSinglePass:true,depthWrite:false,toneMapped:false,
    uniforms:{fields:{value:fields},base:{value:base},dome:{value:dome},night:{value:0}},
    vertexShader:`
      varying vec3 local,axis;
      varying vec2 arc;
      void main(){
        local=position;axis=normal;arc=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 local,axis;
      varying vec2 arc;
      uniform sampler2D fields; uniform vec3 base;
      uniform bool dome;
      uniform float night;
      // Ray intersections with the real ceiling luminaire grid and the
      // console deck give the laminated image parallax as the player walks.
      vec3 reflections(vec3 r){
        if(abs(r.y)<.065)return vec3(0.);
        float dist=((r.y>0.?4.031:.92)-local.y)/r.y;
        vec2 hit=local.xz+dist*r.xz;
        if(dist<0.||dist>12.||abs(hit.x)>7.5)return vec3(0.);
        if(r.y>0.){
          float row=(hit.y+(dome?.53:2.77))/(dome?1.49:2.06);
          if(row<-.4||row>3.4)return vec3(0.);
          float span=1.-smoothstep(2.26,2.51,abs(abs(hit.x)-3.45));
          float dy=abs(fract(row+.5)-.5);
          float bar=1.-smoothstep(.019,.061,dy);
          float echo=exp(-abs(dy-.077)*103.);
          return vec3(.78,.91,1.)*span*(.7*bar+.14*echo+.16*exp(-dy*10.));
        }
        if(abs(hit.x+.304)>4.6||abs(hit.y+3.045)>.55)return vec3(0.);
        vec2 desk=vec2(mod(hit.x+1.862,3.116)-1.558,hit.y+3.045);
        vec2 key=vec2((desk.x+.161)/.243,desk.y-.089);
        float outline=max(abs(fract(key.x+.5)-.5)*.243,abs(key.y)*1.32);
        float panel=step(-.5,key.x)*step(key.x,5.5);
        vec3 rgb=mix(vec3(.14,.73,.89),vec3(1.,.31,.055),1.-smoothstep(.35,.57,abs(key.x-3.)));
        float rail=exp(-abs(desk.y+.285)*28.)*(1.-smoothstep(.76,1.39,abs(desk.x)));
        return rgb*exp(-abs(outline-.094)*39.)*panel*.84+vec3(.16,.48,.65)*rail;
      }
      void main(){
        vec2 q=vec2(local.x,arc.x);
        vec3 V=normalize(cameraPosition-local-base);
        vec4 dust=texture2D(fields,q*.82);
        vec4 streak=texture2D(fields,q*vec2(.52,.063));
        vec3 N=normalize(axis+.0024*(streak.gbr-.5)+.00095*(dust.rgb-.5));
        float view=dot(N,V);
        vec3 R=reflect(-V,N);
        // Schlick reflectance of a laminated panel with refractive index 1.52.
        float f=.0426+.9574*pow(clamp(1.-abs(view),0.,1.),5.);
        float rail=dome?min(abs(q.x+3.82),min(abs(q.x+1.11),abs(q.x-2.53)))
          :min(min(abs(q.x+1.13),abs(q.x-1.93)),min(abs(q.x+3.06),min(abs(q.x+4.7),abs(q.x-4.25))));
        float border=min(min(rail,6.-abs(q.x))-(dome?.034:.053),min(arc.x,arc.y)-.06);
        vec2 cell=q*89.;
        cell.x+=.5*mod(floor(cell.y),2.);
        float dotSize=1.-smoothstep(.017,.076,border);
        float frit=1.-smoothstep(.19,.38,length(fract(cell)-.5));
        float pixels=max(fwidth(q.x),fwidth(q.y))*89.;
        frit=mix(frit,.245,smoothstep(.4,1.,pixels))*dotSize;
        float seal=1.-smoothstep(.003,.015,border);
        float edge=exp(-max(0.,border)*11.);
        float specks=smoothstep(.91,.995,dust.a)*smoothstep(.54,.7,streak.b);
        float film=(dome?.27:.095)*smoothstep(2.66,4.26,local.y);
        vec3 c=mix(vec3(.047,.081,.118),vec3(.008,.037,.039),film*3.5);
        c+=.02*(streak.r-.5)+vec3(.13,.115,.092)*specks;
        float alpha=.045+.48*f+film+edge*(.058+.071*dust.r)+specks*.085;
        if(view>0.){
          // Keep the sight line to the launch mount clear of reflected LEDs.
          float glare=mix(.08,1.,smoothstep(.027,.21,abs(V.x)));
          c+=reflections(R)*(.42+.58*night)*glare*(.17+.29*f);
          c+=vec3(.075,.14,.17)*exp(-abs(arc.y-.08)*11.);
        }else{
          vec3 sky=mix(vec3(.23,.39,.57),vec3(.022,.041,.079),night);
          c+=sky*smoothstep(-.12,.43,R.y)*(.32+.56*f);
          alpha+=.32;
        }
        float gasket=max(seal,.71*frit);
        gl_FragColor=vec4(mix(c,vec3(.008,.014,.018),gasket),mix(min(.95,alpha),.93,gasket));
        #include <colorspace_fragment>
      }`,
  })
}

// Thin anti-glare film on the OLED panels and clear moulded key tops.
// Reflect in station coordinates so turning the camera cannot rotate the
// lamp reflection. The live feeds and panel graphics share the same shader.
function displayCoating(map:Texture,fields:Texture,kind:'video'|'screen'|'cap'|'key',wide=false) {
  const face=new MeshBasicMaterial({map,toneMapped:kind==='video',vertexColors:kind==='cap',fog:false})
  const params=kind==='cap'?new Vector4(3,2,1.37,1):kind==='key'?new Vector4(8,4,.84,1)
    :new Vector4(1,1,wide&&kind==='screen'?32/9:16/9,0)
  face.onBeforeCompile=shader=>{
    shader.uniforms.filmFields={value:fields}
    shader.uniforms.filmParams={value:params}
    const directions='varying vec3 panelEye,panelNormal;\n'
    shader.vertexShader=directions+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      panelEye=cameraPosition-(modelMatrix*vec4(position,1.)).xyz;
      panelNormal=mat3(modelMatrix)*normal;
    `)
    shader.fragmentShader=directions+'uniform sampler2D filmFields; uniform vec4 filmParams;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec3 eye=normalize(panelEye),axis=normalize(panelNormal);
      vec3 r=reflect(-eye,axis);
      float rim=pow(clamp(1.-dot(axis,eye),0.,1.),3.);
      vec2 coords=vMapUv*filmParams.xy,faceUv=fract(coords);
      vec2 border=min(faceUv,1.-faceUv)*vec2(filmParams.z,1.);
      float edge=min(border.x,border.y);
      vec4 grain=texture2D(filmFields,coords*vec2(filmParams.z,1.)*.77);
      float strip=exp(-abs(r.y-.41+.051*r.x+.009*(grain.r-.5))*40.);
      float haze=exp(-abs(r.y-.39)*6.);
      vec3 led=vec3(.63,.82,1.);
      if(filmParams.w>.5){
        float roll=1.-smoothstep(.004,.052,edge);
        float crown=pow(max(0.,dot(r,normalize(vec3(-.26,.87,-.41)))),22.);
        diffuseColor.rgb*=.98-.15*roll+.051*(grain.b-.5);
        diffuseColor.rgb+=led*(.017*crown+.021*rim+roll*(.004+.032*faceUv.y));
      }else{
        // Resolve pixel rows only when close enough to avoid moiré.
        float rows=coords.y*288.;
        float scan=.018*cos(rows*6.283185)*(1.-smoothstep(.28,.66,fwidth(rows)));
        float edgeShade=1.-smoothstep(.001,.027,edge);
        diffuseColor.rgb*=vec3(.96,.984,1.)*(1.-.09*edgeShade+scan-.12*rim);
        diffuseColor.rgb+=led*(.0024*haze+.006*strip+.028*rim)*(.89+.21*grain.r);
      }
    `)
  }
  return face
}

function buildShell(ex:Assembly, cabin:Assembly, lights:Assembly, glass:Assembly, door:Assembly, dome:boolean) {
  const shell=0x9a968e, cement=0x68635c, steel=0x373d42, iron=0x252d35, trim=0x758390
  // Independent door leaf and a clear 2.4 m wide rear exit.
  ex.box(0,-.45,0,16.1,.9,10.2,cement,.035)
  // The roof stops at the glass tangent. No hidden ceiling behind the canopy.
  const roofFront=dome?-1.04:-5.2
  ex.box(0,4.46,(5.2+roofFront)/2,16.35,.39,5.2-roofFront,shell,.065)
  ex.box(0,3.48,4.9,16,1.66,.37,shell)
  ex.box(0,dome?.48:.28,-4.9,16,dome?.96:.56,.42,cement)
  if(!dome)ex.box(0,4.12,-4.56,16,.33,.81,steel)
  for(const k of [-1,1]) {
    ex.box(k*7.91,2.18,0,.3,4.36,10.2,shell)
    if(dome){
      ex.box(k*6.975,4.46,-3.09,2.04,.39,4.18,shell,.065)
      ex.box(k*6.08,2.605,-3.04,.16,3.37,4.08,iron)
      ex.box(k*8.33,1.83,.04,1.02,3.65,10.18,cement,.085)
    }
    ex.box(k*4.6,1.33,4.9,6.8,2.66,.37,shell)
    ex.box(k*6.9,2.23,-4.88,1.85,3.51,.38,shell)
    ex.box(k*6.91,2.19,-5.12,1.85,3.6,.42,cement,0,-.11)
    cabin.box(k*6.92,2.23,-4.55,1.85,4.34,.24,iron)
    cabin.box(k*6.028,2.23,-4.94,.141,4.34,1.08,iron)
    for(let j=0;j<4;j++){
      cabin.panel(Finish.Acoustic,k*(6.224+.435*j),2.27,-4.396,.419,3.98,.086,0x333d45,.025)
      for(let i=0;i<8;i++)cabin.box(k*(6.224+.435*j),3.32+.068*i,-4.345,.32,.024,.04,iron)
    }
    for(let i=0;i<6;i++){
      ex.box(k*(1.68+i*1.1),2.13,5.098,.012,4.24,.008,cement)
      ex.box(k*8.07,2.13,-4+i*1.62,.03,4.24,.03,cement)
    }
    // Rooftop HVAC
    ex.box(k*4.8,4.93,1.5,2.82,.65,2.15,steel,.03)
    ex.box(k*4.8,5.28,1.5,2.9,.09,2.18,trim)
    for(let i=0;i<9;i++) ex.box(k*4.8,4.69+.061*i,2.59,2.56,.033,.056,iron)
    for(const u of [-1,1]) {
      ex.cylinder(k*4.8+.68*u,5.32,1.5,.58,.06,iron)
      ex.cylinder(k*4.8+.68*u,5.37,1.5,.12,.06,steel)
    }
    ex.box(k*1.26,1.35,5.016,.14,2.72,.38,steel,.018)
    ex.box(k*1.26,1.35,4.78,.14,2.72,.38,steel,.018)
    for(let j=0;j<9;j++) ex.box(k*1.26,.15+j*.293,4.578,.111,.122,.03,0xe5a12d,0,0,0,-.34)
    for(const side of [-1,1]) {
      door.box(k*.97,1.3,.126*side,.085,2.49,.065,steel,.01)
      door.box(k*.87,1.25,.17*side,.049,.52,.078,trim,.018)
    }
  }
  ex.box(0,2.69,4.86,2.62,.14,.53,iron)
  ex.box(0,2.94,5.235,3.43,.16,1.01,steel,.018)
  ex.box(0,3.03,4.55,2.14,.11,.25,steel)
  lights.box(0,2.964,4.54,1.91,.022,.17,0xbddff8)
  door.box(0,1.31,0,2.39,2.62,.23,0x525b62,.03)
  for(const k of [-1,1]) {
    for(const y of [.18,.58,1.97,2.41]) door.box(0,y,.12*k,2.15,.088,.068,iron,.012)
    door.ring(0,1.3,k*.249,.236,.023,0xed9049)
    door.cylinder(0,1.3,k*.164,.043,.21,steel,halfPi)
    for(let i=0;i<3;i++)door.box(0,1.3,k*.244,.48,.022,.024,0xbc6a40,0,0,0,Math.PI*i/3)
  }

  // A tangential curved upper reveal allows an unobstructed view of the flight path.
  const sections=dome?Array.from({length:25},(_,i)=>{
    const a=halfPi*i/24
    return [roofFront-4.06*Math.cos(a),.96+3.305*Math.sin(a)]
  }):[[-4.79,.56],[-5.24,2.91],[-5.257,3.19],[-5.243,3.32],[-5.215,3.44],[-5.172,3.564],[-5.115,3.68],[-5.032,3.794],[-4.946,3.89],[-4.71,4.06],[-4.4,4.2],[-4.,4.265]]
  const mullions=dome?[-6,-3.82,-1.11,2.53,6]:[-6,-4.7,-3.06,-1.13,1.93,4.25,6]
  glass.canopy(sections)
  for(let i=1;i<sections.length;i++){
    const [a,b]=sections[i-1], [c,d]=sections[i]
    const z=(a+c)/2,y=(b+d)/2,len=Math.hypot(c-a,d-b), rx=Math.atan2(c-a,d-b)
    for(const x of mullions){
      if(dome){
        cabin.box(x,y,z,.069,len+.014,.087,iron,0,rx)
        cabin.box(x,y-.041*Math.sin(rx),z+.041*Math.cos(rx),.035,len+.008,.014,steel,0,rx)
        if(i%5===2){
          const h=y-.055*Math.sin(rx),v=z+.055*Math.cos(rx)
          cabin.cylinder(x,h,v,.008,.015,trim,halfPi+rx)
          cabin.cylinder(x,h-.008*Math.sin(rx),v+.008*Math.cos(rx),.004,.0015,iron,halfPi+rx)
        }
        continue
      }
      cabin.box(x,y,z,.106,len+.041,.165,iron,0,rx)
      cabin.box(x,y,z+.081,.077,len+.035,.019,0x54606a,0,rx)
      if(i===1)for(let j=0;j<5;j++){
        const v=(j+.5)/5
        cabin.cylinder(x,b+(d-b)*v,a+(c-a)*v+.096,.009,.014,silver,halfPi+rx)
      }
      for(const k of [-1,1])cabin.box(x+k*.054,y,z+.079,.013,len+.02,.024,0x12171b,0,rx)
    }
  }
  if(dome){
    for(const [y,z] of [[.98,-5.05],[4.21,-1.04]]){
      cabin.box(0,y,z,12.16,.14,.18,iron,.028)
      lights.box(0,y-.035,z+.09,11.85,.016,.022,0xaedaf8)
    }
  }else{
    for(const x of mullions) {
      cabin.box(x,3.874,-4.858,.169,.274,.201,iron,.016,.729)
      cabin.box(x,3.91,-4.697,.172,.094,.416,iron,.013,.145)
      cabin.box(x,3.926,-4.32,.169,.047,.414,iron,.008)
      cabin.box(x,.728,-4.744,.156,.212,.164,iron,.014,-.189)
      for(const k of [-1,1]){
        cabin.cylinder(x+k*.056,3.899,-4.247,.009,.018,trim)
        cabin.cylinder(x+k*.056,3.899,-4.391,.009,.018,trim)
      }
    }
    cabin.box(0,.575,-4.74,12.38,.16,.41,iron,.03)
    cabin.box(0,.658,-4.63,12.28,.023,.092,trim)
    cabin.box(0,4.093,-4.38,12.18,.29,.63,iron,.03)
    cabin.box(0,3.956,-4.536,12.18,.051,.894,iron)
    cabin.box(0,3.946,-4.188,12.12,.041,.103,0x384149,.008)
    cabin.box(0,4.136,-3.94,15.69,.213,.397,iron)
  }
  // Acoustic wall cladding, grilles, ducts and low level path lighting.
  for(const k of [-1,1]) {
    cabin.box(k*7.72,2.15,0,.079,4.3,9.64,iron)
    cabin.box(k*4.55,2.15,4.655,6.3,4.27,.082,0x434c56)
    for(let j=0;j<8;j++) {
      cabin.panel(Finish.Acoustic,k*7.65,2.21,-4.19+j*1.194,.092,3.8,1.155,0x424b53,.025)
      cabin.box(k*7.57,.39,-4.19+j*1.194,.12,.26,1.149,steel)
      lights.box(k*7.5,.42,-4.19+j*1.194,.016,.026,.81,0x869bac)
    }
    for(let j=0;j<6;j++) {
      const x=k*(1.95+j*1.034)
      cabin.panel(Finish.Acoustic,x,2.11,4.58,1.009,3.99,.082,0x364049,.018)
      for(let i=0;i<8;i++) cabin.box(x,3.28+.061*i,4.526,.8,.027,.026,iron)
    }
    for(let j=0;j<3;j++){
      const x=k*(.17+.177*j)
      cabin.cylinder(x,4.076,dome?1.86:.51,.07,dome?5.1:7.81,trim,halfPi)
    }
    for(let j=0;j<4;j++) {
      const z=dome?-.53+j*1.49:-2.77+j*2.06
      cabin.box(k*3.45,4.132,z,5.2,.16,.42,steel,.02)
      lights.box(k*3.45,4.031,z,4.86,.028,.16,0xd5e8f2)
    }
  }
  cabin.box(0,4.234,dome?1.82:.46,15.75,.05,dome?5.72:8.42,0x252d32)
  cabin.panel(Finish.Rubber,0,.002,0,15.58,.012,9.54,iron)
  for(let j=0;j<=15;j++) {
    cabin.box(0,.009,-4.5+j*.6,15.4,.005,.009,0x111518)
    cabin.box(-7.5+j, .009,0,.009,.005,9.31,0x111518)
  }
}

const charcoal=0x181e23, recess=0x0c1116, steel=0x404950, silver=0x8b969e

function chair(a:Assembly, x:number, z:number, angle:number) {
  a.basis=pose(x,0,z,0,angle)
  a.cylinder(0,.214,0,.056,.425,steel)
  for(let j=0;j<5;j++){
    const r=j*2*Math.PI/5
    a.box(.154*Math.sin(r),.092,.154*Math.cos(r),.047,.04,.31,steel,.009,0,r)
    a.cylinder(.3*Math.sin(r),.049,.3*Math.cos(r),.038,.068,recess)
  }
  a.box(0,.397,0,.55,.064,.514,steel,.032)
  a.panel(Finish.Leather,0,.456,0,.57,.123,.532,charcoal,.052)
  a.box(0,.815,.247,.54,.75,.121,steel,.053,.12)
  a.panel(Finish.Leather,0,.815,.201,.51,.725,.13,charcoal,.061,.12)
  for(let i=0;i<4;i++) a.box(0,.631+i*.103,.132+i*.012,.407,.008,.006,recess)
  for(const s of [-1,1]){
    a.box(s*.292,.52,.005,.052,.31,.055,silver,.012)
    a.panel(Finish.Leather,s*.295,.67,.004,.084,.052,.37,charcoal,.025)
    a.cylinder(s*.133,1.202,.283,.014,.203,steel)
  }
  a.panel(Finish.Leather,0,1.34,.269,.39,.186,.107,charcoal,.042)
}

function headset(a:Assembly) {
  a.ring(1.05,.085,.014,.133,.016,charcoal,-halfPi,0,Math.PI)
  a.ring(1.05,.086,.014,.148,.005,steel,-halfPi,0,Math.PI)
  for(const k of [-1,1]) {
    const x=1.05+k*.129
    a.cylinder(x,.08,.047,.078,.048,charcoal,0,halfPi)
    a.cylinder(x+.025*k,.08,.047,.061,.016,0x252b31,0,halfPi)
    a.ring(x-.025*k,.08,.047,.061,.019,recess,0,halfPi)
    a.ring(x+.036*k,.08,.047,.04,.0022,steel,0,halfPi)
    a.cylinder(x+.038*k,.08,.047,.012,.007,silver,0,halfPi)
    for(let j=-4;j<=4;j++){
      a.box(x+.034*k,.08+j*.007,.047,.002,.002,.051-.004*Math.abs(j),recess)
    }
    a.box(x,.113,-.029,.036,.039,.05,steel,.006)
    a.cylinder(x-k*.019,.118,-.022,.009,.006,silver,0,halfPi)
  }
  a.cylinder(.924,.044,.203,.006,.242,recess,halfPi)
  a.box(.922,.036,.298,.027,.052,.062,charcoal,.012)
}

function controls(a:Assembly,l:Assembly) {
  // Upper angled trim, fasteners, thumbwheels and toggle switches.
  a.box(0,.014,-.269,2.88,.04,.165,steel,.014)
  for(const x of [-1.123,-.548,0,.548,1.123]) {
    a.panel(Finish.Carbon,x,.037,-.269,.512,.015,.134,charcoal,.006)
    for(const k of [-1,1])for(const v of [-1,1]){
      a.cylinder(x+.236*k,.046,-.269+.046*v,.005,.006,silver)
      a.box(x+.236*k,.0493,-.269+.046*v,.007,.001,.001,recess,0,0,k*.59)
    }
  }
  for(let i=0;i<5;i++) {
    const x=-.181+.09*i
    a.cylinder(x,.054,-.269,.036,.018,recess)
    l.cylinder(x,.065,-.269,.032,.007,i===4?0xff9855:0x81d3ff)
    a.cylinder(x,.088,-.269,.028,.042,steel)
    a.cylinder(x,.111,-.269,.024,.005,silver)
    a.cylinder(x,.114,-.269,.023,.004,0x394248)
    a.box(x+.008,.117,-.277,.005,.002,.018,0xdeebf0)
    for(let tick=0;tick<13;tick++){
      const phi=(tick-6)*.386
      a.box(x+Math.sin(phi)*.041,.0454,-.269-Math.cos(phi)*.041,
        .0018,.001,tick%3===0?.008:.004,0x9ba5ad,0,0,-phi)
    }
  }
  for(const s of [-1,1]) {
    for(let i=0;i<6;i++){
      const x=s*(.377+i*.068)
      a.box(x,.049,-.299,.04,.014,.042,recess,.004)
      l.box(x,.0568,-.299,.027,.003,.027,(i+s)%3===0?0xff9955:0xafdfff)
      a.cylinder(x,.053,-.246,.016,.017,silver)
      a.cylinder(x,.069,-.239,.007,.032,steel,.34*s)
      a.cylinder(x,.085,-.233,.009,.014,silver,.34*s)
      a.cylinder(x,.093,-.233,.007,.006,charcoal,.34*s)
    }
    for(let j=0;j<14;j++){
      const x=s*(.924+j*.031)
      for(let i=0;i<3;i++) {
        const z=-.299+i*.032
        a.box(x,.047,z,.026,.014,.027,0x10191e)
        if((j*3+i)%7===0) l.box(x,.056,z,.016,.003,.016,0xbdeeff)
        else a.box(x,.056,z,.018,.003,.016,steel)
      }
    }
  }
  a.box(-1.08,.021,.038,.34,.047,.36,charcoal,.016)
  a.box(-1.08,.048,-.069,.265,.014,.045,recess)
  l.box(-1.08,.056,-.069,.219,.002,.024,0x5f9378)
  for(let i=0;i<5;i++)for(let j=0;j<5;j++){
    const x=-1.19+j*.055,z=-.011+.045*i
    a.box(x,.057,z,.042,.022,.032,i===4&&j===4?0xb86f44:steel,.004)
    a.box(x,.069,z,.016,.001,.004,0xa6c6ce)
  }
  for(let j=0;j<11;j++) {
    const x=1.339+j*.0095
    a.box(x,.006,.029,.005,.004,.276,recess)
  }
  a.box(.232,.014,.048,2.094,.033,.408,silver,.014)
  a.box(.232,.029,.048,2.08,.025,.391,recess,.012)
  a.box(-.536,.043,.051,.47,.014,.291,charcoal,.007)
  for(let j=0;j<3;j++) {
    const x=-.229+j*.27
    a.box(x+.079,.045,-.081,.248,.013,.043,charcoal)
    for(let i=0;i<17;i++){
      l.box(x-.027+i*.013,.052,-.081,.009,.002,.017,(i+j)%5===0?0xffbf78:0x68acbb)
    }
  }
  // Emergency throttle beside the protected ignition key.
  a.box(1.221,.069,.049,.042,.06,.261,steel,.009)
  a.box(1.221,.101,.049,.024,.006,.218,recess)
  a.cylinder(1.221,.137,.018,.012,.097,silver,.26)
  a.cylinder(1.221,.18,.031,.021,.086,charcoal,0,halfPi)
  a.cylinder(1.221,.18,.031,.015,.091,silver,0,halfPi)
}

export function createBunker(_textures:Record<string,Texture>,feeds:Texture[],vehicle:Vehicle=V3) {
  const dome=vehicle.id==='V4'
  const root=new Group(), inside=new Group(), leaf=new Group()
  root.name='PAD 02  /  Flight control'
  root.position.set(0,vehicle.bunkerY,vehicle.bunkerZ)
  root.add(inside,leaf)
  const body=new Assembly(), interior=new Assembly(true), light=new Assembly(), door=new Assembly(), glass=new Assembly()
  buildShell(body,interior,light,glass,door,dome)
  const concrete=new MeshStandardMaterial({vertexColors:true,metalness:.1,roughness:.84,roughnessMap:_textures.concrete})
  const exterior=body.build(root,concrete)
  exterior.castShadow=exterior.receiveShadow=true
  door.build(leaf,concrete)
  // The dark interior glass is retained as a silhouette when the operator leaves.
  const canopy=makeGlass(_textures.fields,root.position,dome)
  glass.build(root,canopy)

  const displays=createDisplays(dome), operator=operatorKeys()
  const mapBatches=new Map<Texture,Assembly>()
  function layer(tex:Texture, m:Matrix4) {
    if(!mapBatches.has(tex)) mapBatches.set(tex,new Assembly())
    const b=mapBatches.get(tex)!
    b.basis=m
    return b
  }
  const caps=new Assembly(),consoleFrame=new Group()
  inside.add(consoleFrame)
  const deckAngle=.23, launchHinge=new Group()
  const keyX=[-.161,.572,.081,.323,.814,1.056]
  const keyZ=.089
  for(let station=-1;station<=1;station++) {
    const x=-.304+station*3.116
    interior.basis=light.basis=pose(x,0,0)
    interior.box(0,.49,-3.397,2.92,.831,.382,charcoal,.032)
    interior.box(0,.087,-3.315,2.98,.174,.51,steel,.028)
    for(const side of [-1,1]) {
      interior.box(side*1.427,.407,-3.022,.14,.79,.653,steel,.03)
      interior.box(side*1.427,.113,-3.092,.157,.195,.76,charcoal,.024)
      for(let i=0;i<8;i++) interior.box(side*1.427,.278+i*.036,-2.684,.083,.015,.032,recess)
    }
    const seat=pose(x,.843,-3.045,deckAngle)
    interior.basis=light.basis=seat
    interior.box(0,-.072,0,3.049,.142,.818,steel,.035)
    interior.panel(Finish.Carbon,0,-.011,0,2.994,.031,.766,0x283037,.015)
    interior.panel(Finish.Leather,0,-.033,.371,3.014,.098,.09,charcoal,.033)
    interior.box(0,.006,.316,2.91,.006,.008,0x78828a)
    interior.box(0,-.036,.416,2.91,.006,.004,recess)
    for(const side of [-1,1]) {
      interior.box(side*1.492,-.007,0,.053,.091,.803,silver,.023)
      interior.box(side*1.467,-.011,-.18,.016,.064,.19,charcoal)
      interior.box(side*1.492,.038,.014,.015,.002,.618,steel)
      for(const z of [-.335,.349]){
        interior.cylinder(side*1.492,.037,z,.011,.004,recess)
        interior.cylinder(side*1.492,.039,z,.008,.003,silver)
        interior.box(side*1.492,.041,z,.011,.001,.002,charcoal,0,0,side*.69)
      }
    }
    controls(interior,light)
    // The headset belongs to the adjacent operator. Keep all six switches
    // on the active desk visible and directly reachable from the centre seat.
    if(station===-1) headset(interior)
    const keyFaces=layer(operator,seat)
    for(let row=0;row<4;row++)for(let col=0;col<8;col++){
      const u=-.536+(col-3.5)*.056,v=.052+(row-1.5)*.067
      interior.box(u,.055,v,.052,.017,.061,0x262e34,.003)
      keyFaces.face(u,.064,v,.048,.057,-halfPi,[col,row,8,4])
    }
    for(const [i,kx] of keyX.entries()) {
      interior.box(kx,.053,keyZ,.23,.031,.174,steel,.012)
      interior.box(kx,.07,keyZ,.226,.016,.17,recess,.008)
      if(station===0) {
        interior.box(kx,.079,keyZ,.214,.017,.156,0x1b242b,.006)
        caps.face(kx,.093,keyZ,.213,.155,-halfPi,[i%3,Math.floor(i/3),3,2])
      } else if(station!==-1||kx<.8) {
        // The side stations have passive level meters instead of duplicate
        // glowing launch keys that would look like interactive targets.
        interior.box(kx,.08,keyZ,.205,.008,.139,charcoal)
        for(let bar=0;bar<7;bar++){
          const bx=kx+(bar-3)*.023
          interior.box(bx,.085,keyZ,.014,.004,.088,recess)
          const fill=.014+.029*(1+Math.sin(bar*.96+i*2.1))
          light.box(bx,.088,keyZ+.044-fill*.5,.01,.003,fill,bar===6?0xe59f65:0x69a0ae)
        }
      }
    }
    if(station===0) {
      consoleFrame.applyMatrix4(seat)
      consoleFrame.add(launchHinge)
      launchHinge.position.set(keyX[1],.112,keyZ-.088)
      const guard=new Mesh(new RoundedBoxGeometry(.227,.015,.185,1,.006),
        new MeshStandardMaterial({color:0xff7933,transparent:true,opacity:.167,depthWrite:false,
          roughness:.18,metalness:.29,envMapIntensity:1.55}))
      guard.position.z=.088
      launchHinge.add(guard)
      const sides=new Assembly()
      for(const k of [-1,1]) {
        sides.box(.11*k,-.006,.09,.007,.023,.182,0xbe533a,.002)
        interior.cylinder(keyX[1]+.09*k,.109,keyZ-.088,.012,.051,silver,0,halfPi)
      }
      sides.box(0,0,.181,.222,.018,.009,0xac4d35,.003)
      sides.box(0,.007,.182,.068,.015,.017,0xbc6d41,.003)
      sides.build(launchHinge,new MeshStandardMaterial({vertexColors:true,metalness:.4,roughness:.28}))
    }
    for(let i=0;i<3;i++){
      const k=i-1, w=dome?.995:.986,h=w*9/(dome?32:16)
      const m=pose(x+1.003*k,dome?1.255:1.272,-3.526+.162*Math.abs(k),-.06,-k*.318)
      interior.basis=light.basis=m
      const bottom=-.5*h-.011
      interior.box(0,0,-.041,1.023,h+.045,.08,charcoal,.013)
      interior.box(0,.003,-.005,1.009,h+.026,.015,recess,.005)
      // Anodised lip, dark gasket and a vented crosspiece. Derive the
      // lower edge from the panel aspect so the V4 controls stay attached.
      interior.box(0,.5*h+.017,-.001,1.011,.004,.009,0x6c757d)
      interior.box(0,bottom,-.001,1.013,.015,.011,0x343c43,.003)
      interior.box(0,dome?-.217:-.264,-.11,.123,.273,.089,steel,.017)
      interior.box(0,-.363,-.075,.379,.052,.168,steel,.019)
      const ventTop=dome?-.16:-.277
      interior.box(0,(ventTop-.43)/2,-.124,1.006,.43+ventTop,.045,charcoal,.004)
      for(const sign of [-1,1]){
        interior.box(sign*.47,bottom,-.012,.053,.016,.032,steel,.004)
        interior.box(sign*.506,0,-.003,.004,h+.029,.011,steel)
        interior.cylinder(sign*.493,bottom,.004,.0032,.003,silver,halfPi)
        for(let j=0;j<14;j++){
          const u=sign*(.152+.022*j)
          interior.box(u,(ventTop-.407)/2,-.099,.013,.335+ventTop,.011,recess)
          interior.box(u-.006,(ventTop-.407)/2,-.093,.0016,.335+ventTop,.002,steel)
        }
        if(dome)interior.box(sign*.086,-.221,-.095,.012,.112,.021,steel)
      }
      light.box(.469,bottom,.005,.011,.003,.005,0x9affe7)
      for(let p=0;p<9;p++)interior.box(-.104+.026*p,bottom,.004,.016,.002,.002,0x646c72)
      // A single plane batch per source even though video is repeated across stations.
      const slot=station===0?i:(i+station+3)%3
      layer(displays.screens[slot],m).face(0,.003,.004,w,h)
      if(dome&&slot===2){
        splitVideo.forEach(({x:vx,y:vy,w:vw,h:vh},j)=>{
          layer(feeds[j],m).face(((vx+vw/2)/2048-.5)*w,.003+(.5-(vy+vh/2)/576)*h,.005,w*vw/2048,h*vh/576)
        })
      }else if(!dome&&slot!==1 && feeds[slot/2]) {
        const {x:vx,y:vy,w:vw,h:vh}=videoRect
        layer(feeds[slot/2],m).face(((vx+vw/2)/1024-.5)*w,.003+( .5-(vy+vh/2)/576)*h,.005,w*vw/1024,h*vh/576)
      }
    }
    if(station!==0) chair(interior,x,-2.064,.35*station)
  }
  for(const [texture,batch] of mapBatches) {
    const kind=texture===operator?'key':feeds.includes(texture)?'video':'screen'
    batch.build(inside,displayCoating(texture,_textures.fields,kind,dome))
  }
  // Keep the six touch targets in one draw. Each cap has four independent
  // vertices, and its two triangles retain their key index for picking.
  const faces=displayCoating(buttonAtlas(),_textures.fields,'cap')
  const buttons=caps.build(consoleFrame,faces)
  const {position,color}=buttons.geometry.attributes
  const unsubscribe=onLanguageChange(()=>{
    faces.map?.dispose()
    faces.map=buttonAtlas()
  })
  const finish=interiorFinish(_textures.fields,root.position)
  interior.build(inside,finish)
  light.build(inside,new MeshBasicMaterial({vertexColors:true,toneMapped:false,fog:false}))
  const spawn=new Vector3(dome?-.17:.19,1.7,-1.85).add(root.position)
  const target=new Vector3(dome?-.41:-1.92,dome?1.24:1.04,-8.84).add(root.position)
  const fov=80
  let last=-Infinity,open=0
  function update(s:BunkerState) {
    leaf.position.set(s.door*2.51,0,4.92)
    canopy.uniforms.night.value=s.night
    if(!inside.visible) return
    displays.update(s)
    const dt=Math.max(0,Math.min(.15,s.time-last))
    last=s.time
    const launch=s.pressed===1||s.t> -vehicle.countdown
    open+=((launch?1:0)-open)*(1-Math.exp(-dt*11))
    launchHinge.rotation.x=-open*1.77
    for(let i=0;i<keyX.length;i++){
      const active=i===0?s.wet>.25:i===1?launch:i===3?s.phase==='CATCH READY':i===4?s.canShip:i===5&&s.canLower
      const brightness=s.hover===i?1.95:active||s.pressed===i?1.39+.25*Math.sin(10*s.time):i>=3?.68:1
      for(let j=i*4;j<i*4+4;j++){
        position.setY(j,s.pressed===i?.088:.093)
        color.setXYZ(j,brightness,brightness,brightness)
      }
    }
    position.needsUpdate=color.needsUpdate=true
    finish.uniforms.night.value=s.night
    finish.uniforms.glow.value=Math.min(1,s.thrust/70)*Math.min(1,140/Math.max(1,s.altitude))*(.94+.06*Math.sin(s.time*89))
  }
  function setInterior(visible:boolean) {inside.visible=visible}
  return {root,buttons,keyCount:keyX.length,spawn,target,fov,update,setInterior,unsubscribe}
}
