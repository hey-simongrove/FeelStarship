import { onLanguageChange } from './locale'
import { COUNTDOWN_SECONDS } from './flight'
import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, DoubleSide, Euler, Float32BufferAttribute, Group,
  Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, ShaderMaterial, Texture, TorusGeometry,
  Vector3, type Material,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { buttonFace, createDisplays, keyColors, operatorKeys, videoRect, type BunkerState } from './bunkerDisplays'

const halfPi=Math.PI/2
const pose=(x:number,y:number,z:number,rx=0,ry=0,rz=0)=>
  new Matrix4().makeRotationFromEuler(new Euler(rx,ry,rz,'YXZ')).setPosition(x,y,z)

// Compose a station in its local frames and bake the transform once. The entire cabin
// uses a single opaque draw even for the small adjustment wheels and fasteners.
class Assembly {
  basis=new Matrix4()
  private positions:number[]=[]
  private normals:number[]=[]
  private colors:number[]=[]
  private uv:number[]=[]
  private indices:number[]=[]
  private cube=new BoxGeometry()
  private shaft=new CylinderGeometry(1,1,1,16)
  private quad=new PlaneGeometry()
  private cache=new Map<string,BufferGeometry>()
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
  build(parent:Group,material:Material) {
    const g=new BufferGeometry()
    g.setAttribute('position',new Float32BufferAttribute(this.positions,3))
    g.setAttribute('normal',new Float32BufferAttribute(this.normals,3))
    g.setAttribute('color',new Float32BufferAttribute(this.colors,3))
    g.setAttribute('uv',new Float32BufferAttribute(this.uv,2))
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
function interiorFinish(fields:Texture) {
  return new ShaderMaterial({
    vertexColors:true,
    toneMapped:false,
    uniforms:{night:{value:0},glow:{value:0},fields:{value:fields}},
    vertexShader:`
      varying vec3 p, n, tint;
      varying vec2 faceUv;
      void main() {
        p=position;
        n=normal;
        faceUv=uv;
        tint=color;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec3 p, n, tint;
      varying vec2 faceUv;
      uniform float night,glow;
      uniform sampler2D fields;
      float rim(vec2 q,vec2 size){
        vec2 d=abs(q)-size;
        return length(max(d,0.))+min(max(d.x,d.y),0.);
      }
      vec3 keyRing(vec2 q, float x, vec3 light) {
        float edge=abs(rim(q-vec2(x,.089),vec2(.104,.075)));
        return light*(.071*exp(-edge*98.)+.019*exp(-edge*29.));
      }
      void main() {
        vec3 V=normalize(cameraPosition-vec3(0,6,260)-p);
        vec2 metalUv=p.xz+vec2(.272,-.867)*p.y;
        vec4 grain=texture2D(fields,metalUv*1.54);
        vec4 brush=texture2D(fields,metalUv*vec2(.19,2.8));
        vec4 dust=texture2D(fields,metalUv*.16);
        float scratches=smoothstep(.66,.8,brush.b)*smoothstep(.46,.77,grain.g);
        float variation=.76+.24*grain.a+.12*brush.b+.13*dust.r;
        vec3 N=normalize(n+.017*(grain.gba-.5)+.012*(brush.agr-.5));
        vec3 R=reflect(-V,N);
        float facing=clamp(dot(N,V),0.,1.);
        float key=max(0.,dot(N,normalize(vec3(-.4,.58,-.8))));
        float sky=clamp(N.y*.46+.5,0.,1.);
        float grazing=pow(1.-facing,3.);
        float metal=smoothstep(.053,.28,tint.g);
        vec3 lamp=mix(vec3(.69,.78,.94),vec3(.1,.17,.33),night)+glow*vec3(1.61,.47,.11);
        vec3 lit=tint*(vec3(.09,.105,.124)+sky*vec3(.148,.18,.21)+lamp*key);
        float glint=smoothstep(.56,.99,-R.z)*smoothstep(-.2,.3,R.y);
        float strip=pow(max(0.,dot(R,normalize(vec3(.1,.93,.34)))),48.);
        float shine=.015+.17*grazing+.09*metal;
        vec3 spec=lamp*glint*shine + vec3(.79,.89,1.)*strip*shine*1.82;
        spec+=vec3(.124,.16,.19)*grazing*sky;
        float skyStrip=exp(-abs(R.y-.42)*15.)*smoothstep(.25,1.,-R.z);
        spec+=lamp*skyStrip*(.027+metal*.11);
        // Rounded edges catch a narrow, broken line of specular reflection.
        vec2 edgePx=min(faceUv,1.-faceUv)/max(fwidth(faceUv),vec2(.0001));
        float bevel=1.-smoothstep(.06,1.23,min(edgePx.x,edgePx.y));
        float curve=min(1.,length(fwidth(n))*.64);
        float wear=bevel*(.28+.72*grain.g)+curve*(.34+.66*brush.r);
        spec+=(vec3(.074,.087,.1)+lamp*.093)*wear*(.15+.85*sky+metal);
        spec+=vec3(.041,.038,.032)*scratches*sky;
        // Inverse of the sloped desk transform. Contact shadows remain in place
        // when walking around the bank or looking along the deck at a grazing angle.
        vec2 d=p.yz-vec2(.843,-3.045);
        float deckHeight=dot(d,vec2(.973666,.227978));
        vec2 q=vec2(mod(p.x+1.862,3.116)-1.558,dot(d,vec2(-.227978,.973666)));
        float ao=.62+.38*smoothstep(.01,.85,p.y);
        vec3 lights=vec3(0.);
        if(abs(deckHeight)<.2 && abs(q.y)<.45 && abs(p.x+.304)<4.65) {
          float deck=1.-smoothstep(.006,.043,deckHeight);
          float rail=abs(q.x);
          float center=rim(q-vec2(-.013,.048),vec2(.804,.205));
          float calculator=rim(q-vec2(-1.08,.038),vec2(.175,.184));
          float bank=rim(q-vec2(0.,-.269),vec2(1.445,.081));
          float shadow=min(center,min(calculator,bank));
          ao*=1.-.68*exp(-max(0.,shadow)*74.)*deck;
          ao*=1.-.45*exp(-abs(rail-1.46)*35.);
          ao*=1.-.55*smoothstep(.27,.434,-q.y);
          ao*=1.-.39*exp(-max(0.,rim(q-vec2(1.06,.021),vec2(.188,.137)))*33.)*deck;
          lights=keyRing(q,-.161,vec3(1.,.355,.065))+keyRing(q,.081,vec3(.055,.46,1.))+
              keyRing(q,.323,vec3(.07,.84,.395))+keyRing(q,.572,vec3(1.,.162,.041));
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

function makeGlass(fields:Texture) {
  return new ShaderMaterial({
    side:DoubleSide,transparent:true,depthWrite:false,toneMapped:false,
    uniforms:{fields:{value:fields}},
    vertexShader:`
      varying vec3 local;
      void main(){
        local=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 local;
      uniform sampler2D fields;
      void main(){
        vec2 q=local.xy;
        vec3 V=normalize(cameraPosition-local-vec3(0,6,260));
        float f=pow(1.-abs(V.z),2.);
        float edge=1.-smoothstep(.0,.31,min(6.-abs(q.x),q.y-.58));
        float rail=min(abs(q.x+1.13),abs(q.x-1.93));
        rail=min(rail,min(abs(q.x+3.06),abs(q.x+4.7)));
        float seal=exp(-rail*13.);
        vec4 dust=texture2D(fields,q*.81);
        vec4 streak=texture2D(fields,q*vec2(.67,.085));
        vec2 st=q-vec2(.61,-.18)*V.xy+vec2(0.,.084*pow(max(0.,q.y-2.8),2.));
        float clear=1.-smoothstep(.31,1.33,abs(st.x-.18));
        float strip=abs(st.y-3.11-.083*cos(st.x));
        float span=1.-smoothstep(.46,.65,abs(mod(st.x+.8,2.25)-1.125));
        float led=((1.-smoothstep(.005,.028,strip))+.21*exp(-strip*16.))*span;
        float echo=(1.-smoothstep(.0,.011,abs(strip-.052)))*span;
        float ghost=1.-smoothstep(.002,.028,abs(st.y-2.49+.065*sin(st.x)));
        ghost*=1.-smoothstep(.27,.38,abs(mod(st.x+.5,1.64)-.82));
        float reflection=(led*.75+echo*.25+ghost*.38)*(1.-.81*clear);
        float specks=smoothstep(.94,.994,dust.a)*smoothstep(.54,.69,streak.b);
        float grime=seal*(.62+.43*dust.r)+edge*.73;
        vec3 c=vec3(.043,.077,.111)+reflection*vec3(.46,.54,.63)+ghost*vec3(.32,.13,.043);
        c+=.027*(streak.r-.5)+vec3(.13,.115,.092)*specks;
        float alpha=.077+f*.14+grime*.18+reflection*.18+specks*.108+.033*(streak.g-.5);
        gl_FragColor=vec4(c,alpha);
        #include <colorspace_fragment>
      }`,
  })
}

function displayCoating(map:Texture,live:boolean) {
  const face=new MeshBasicMaterial({map,toneMapped:live,fog:false})
  face.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 glassView;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      glassView=reflect(normalize(mvPosition.xyz),normalize(normalMatrix*normal));
    `)
    shader.fragmentShader='varying vec3 glassView;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec3 r=normalize(glassView);
      vec2 border=min(vMapUv,1.-vMapUv)*vec2(1.78,1.);
      float edge=1.-smoothstep(.0,.063,min(border.x,border.y));
      float scan=.021*cos(vMapUv.y*1810.)*(1.-smoothstep(.0012,.0029,fwidth(vMapUv.y)));
      float strip=exp(-abs(r.y-.44+.052*r.x)*21.);
      float rim=pow(1.-abs(r.z),2.);
      diffuseColor.rgb*=vec3(.84,.875,.9)*(.98-.17*edge+scan);
      diffuseColor.rgb+=vec3(.061,.089,.118)*(.26*rim+.068*strip);
    `)
  }
  return face
}

function buildShell(ex:Assembly, cabin:Assembly, lights:Assembly, glass:Assembly, door:Assembly) {
  const shell=0x9a968e, cement=0x68635c, steel=0x373d42, iron=0x252d35, trim=0x758390
  // Independent door leaf and a clear 2.4 m wide rear exit.
  ex.box(0,-.45,0,16.1,.9,10.2,cement,.035)
  ex.box(0,4.46,0,16.35,.39,10.4,shell,.065)
  ex.box(0,3.48,4.9,16,1.66,.37,shell)
  ex.box(0,.28,-4.9,16,.56,.42,cement)
  ex.box(0,4.12,-4.56,16,.33,.81,steel)
  for(const k of [-1,1]) {
    ex.box(k*7.91,2.18,0,.3,4.36,10.2,shell)
    ex.box(k*4.6,1.33,4.9,6.8,2.66,.37,shell)
    ex.box(k*6.9,2.23,-4.88,1.85,3.51,.38,shell)
    ex.box(k*6.91,2.19,-5.12,1.85,3.6,.42,cement,0,-.11)
    cabin.box(k*6.92,2.23,-4.55,1.85,4.34,.24,iron)
    cabin.box(k*6.028,2.23,-4.94,.141,4.34,1.08,iron)
    for(let j=0;j<4;j++){
      cabin.box(k*(6.224+.435*j),2.27,-4.396,.419,3.98,.086,0x333d45,.025)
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
  const sections=[[-4.79,.56],[-5.24,2.91],[-5.257,3.19],[-5.243,3.32],[-5.215,3.44],[-5.172,3.564],[-5.115,3.68],[-5.032,3.794],[-4.946,3.89],[-4.71,4.06],[-4.4,4.2],[-4.,4.265]]
  const mullions=[-6,-4.7,-3.06,-1.13,1.93,4.25,6]
  for(let i=1;i<sections.length;i++){
    const [a,b]=sections[i-1], [c,d]=sections[i]
    const z=(a+c)/2,y=(b+d)/2,len=Math.hypot(c-a,d-b), rx=Math.atan2(c-a,d-b)
    glass.face(0,y,z,12.04,len,rx)
    for(const x of mullions){
      cabin.box(x,y,z,.106,len+.041,.165,iron,0,rx)
      cabin.box(x,y,z+.081,.077,len+.035,.019,0x54606a,0,rx)
      if(i===1)for(let j=0;j<5;j++){
        const v=(j+.5)/5
        cabin.cylinder(x,b+(d-b)*v,a+(c-a)*v+.096,.009,.014,silver,halfPi+rx)
      }
      for(const k of [-1,1])cabin.box(x+k*.054,y,z+.079,.013,len+.02,.024,0x12171b,0,rx)
    }
  }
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
  // Acoustic wall cladding, grilles, ducts and low level path lighting.
  for(const k of [-1,1]) {
    cabin.box(k*7.72,2.15,0,.079,4.3,9.64,iron)
    cabin.box(k*4.55,2.15,4.655,6.3,4.27,.082,0x434c56)
    for(let j=0;j<8;j++) {
      cabin.box(k*7.65,2.21,-4.19+j*1.194,.092,3.8,1.155,0x424b53,.025)
      cabin.box(k*7.57,.39,-4.19+j*1.194,.12,.26,1.149,steel)
      lights.box(k*7.5,.42,-4.19+j*1.194,.016,.026,.81,0x869bac)
    }
    for(let j=0;j<6;j++) {
      const x=k*(1.95+j*1.034)
      cabin.box(x,2.11,4.58,1.009,3.99,.082,0x364049,.018)
      for(let i=0;i<8;i++) cabin.box(x,3.28+.061*i,4.526,.8,.027,.026,iron)
    }
    for(let j=0;j<3;j++){
      const x=k*(.17+.177*j)
      cabin.cylinder(x,4.076,.51,.07,7.81,trim,halfPi)
    }
    for(let j=0;j<4;j++) {
      const z=-2.77+j*2.06
      cabin.box(k*3.45,4.132,z,5.2,.16,.42,steel,.02)
      lights.box(k*3.45,4.031,z,4.86,.028,.16,0xd5e8f2)
    }
  }
  cabin.box(0,4.234,.46,15.75,.05,8.42,0x252d32)
  cabin.box(0,.002,0,15.58,.012,9.54,iron)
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
  a.box(0,.456,0,.57,.123,.532,charcoal,.052)
  a.box(0,.815,.247,.54,.75,.121,steel,.053,.12)
  a.box(0,.815,.201,.51,.725,.13,charcoal,.061,.12)
  for(let i=0;i<4;i++) a.box(0,.631+i*.103,.132+i*.012,.407,.008,.006,recess)
  for(const s of [-1,1]){
    a.box(s*.292,.52,.005,.052,.31,.055,silver,.012)
    a.box(s*.295,.67,.004,.084,.052,.37,charcoal,.025)
    a.cylinder(s*.133,1.202,.283,.014,.203,steel)
  }
  a.box(0,1.34,.269,.39,.186,.107,charcoal,.042)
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
    a.box(x,.037,-.269,.512,.015,.134,charcoal,.006)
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

export function createBunker(_textures:Record<string,Texture>,feeds:Texture[]) {
  const root=new Group(), inside=new Group(), leaf=new Group()
  root.name='PAD 02  /  Flight control'
  root.position.set(0,6,260)
  root.add(inside,leaf)
  const body=new Assembly(), interior=new Assembly(), light=new Assembly(), door=new Assembly(), glass=new Assembly()
  buildShell(body,interior,light,glass,door)
  const concrete=new MeshStandardMaterial({vertexColors:true,metalness:.1,roughness:.84,roughnessMap:_textures.concrete})
  const exterior=body.build(root,concrete)
  exterior.castShadow=exterior.receiveShadow=true
  door.build(leaf,concrete)
  // The dark interior glass is retained as a silhouette when the operator leaves.
  glass.build(root,makeGlass(_textures.fields))

  const displays=createDisplays(), operator=operatorKeys()
  const mapBatches=new Map<Texture,Assembly>()
  function layer(tex:Texture, m:Matrix4) {
    if(!mapBatches.has(tex)) mapBatches.set(tex,new Assembly())
    const b=mapBatches.get(tex)!
    b.basis=m
    return b
  }
  const buttons:Mesh<PlaneGeometry,MeshBasicMaterial>[]=[]
  const origin:number[]=[]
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
    interior.box(0,-.011,0,2.994,.031,.766,0x232a30,.015)
    interior.box(0,-.033,.371,3.014,.098,.09,charcoal,.033)
    for(const side of [-1,1]) {
      interior.box(side*1.492,-.007,0,.053,.091,.803,silver,.023)
      interior.box(side*1.467,-.011,-.18,.016,.064,.19,charcoal)
    }
    controls(interior,light)
    if(station===0) headset(interior)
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
        const keyFrame=new Group()
        keyFrame.applyMatrix4(seat)
        inside.add(keyFrame)
        const cap=new Mesh(new PlaneGeometry(.213,.155),
          new MeshBasicMaterial({map:buttonFace(i),toneMapped:false,fog:false}))
        cap.name=['DELUGE','IGNITION','CAM CYCLE','BOOSTER CATCH','SHIP CATCH','LOWER / RESTACK'][i]
        cap.position.set(kx,.093,keyZ)
        cap.rotation.x=-halfPi
        keyFrame.add(cap)
        onLanguageChange(()=>{
          cap.material.map?.dispose()
          cap.material.map=buttonFace(i)
        })
        buttons.push(cap)
        origin.push(cap.position.y)
      } else {
        light.box(kx,.08,keyZ,.205,.008,.139,keyColors[i])
        interior.box(kx,.085,keyZ,.189,.007,.121,charcoal)
        light.box(kx,.09,keyZ,.121,.003,.022,keyColors[i])
      }
    }
    if(station===0) {
      const coverMount=new Group()
      coverMount.applyMatrix4(seat)
      inside.add(coverMount)
      coverMount.add(launchHinge)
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
      const k=i-1, w=.986,h=w*9/16
      const m=pose(x+1.003*k,1.272,-3.526+.162*Math.abs(k),-.06,-k*.318)
      interior.basis=light.basis=m
      interior.box(0,0,-.041,1.023,h+.045,.08,charcoal,.013)
      interior.box(0,.003,-.005,1.009,h+.026,.015,recess,.005)
      interior.box(0,-.264,-.11,.123,.273,.089,steel,.017)
      interior.box(0,-.363,-.075,.379,.052,.168,steel,.019)
      interior.box(0,-.352,-.124,1.006,.161,.045,charcoal,.004)
      for(const sign of [-1,1]){
        interior.box(sign*.47,-.285,-.012,.053,.019,.032,steel,.004)
        for(let j=0;j<12;j++){
          interior.box(sign*(.162+.024*j),-.346,-.099,.015,.059,.011,recess)
        }
      }
      light.box(.469,-.288,.005,.011,.003,.005,0x9affe7)
      for(let p=0;p<14;p++)interior.box(-.208+.032*p,-.288,.004,.021,.003,.004,0x33373a)
      // A single plane batch per source even though video is repeated across stations.
      const slot=station===0?i:(i+station+3)%3
      layer(displays.screens[slot],m).face(0,.003,.004,w,h)
      if(slot!==1 && feeds[slot/2]) {
        const {x:vx,y:vy,w:vw,h:vh}=videoRect
        layer(feeds[slot/2],m).face(((vx+vw/2)/1024-.5)*w,.003+( .5-(vy+vh/2)/576)*h,.005,w*vw/1024,h*vh/576)
      }
    }
    if(station!==0) chair(interior,x,-2.064,.35*station)
  }
  for(const [texture,batch] of mapBatches) {
    const live=feeds.includes(texture)
    batch.build(inside,texture===operator?new MeshBasicMaterial({map:texture,toneMapped:false,fog:false}):displayCoating(texture,live))
  }
  const finish=interiorFinish(_textures.fields)
  interior.build(inside,finish)
  light.build(inside,new MeshBasicMaterial({vertexColors:true,toneMapped:false,fog:false}))
  const spawn=new Vector3(.19,7.7,258.15)
  const target=new Vector3(-1.92,7.04,251.16)
  const fov=80
  let last=-Infinity,open=0
  function update(s:BunkerState) {
    leaf.position.set(s.door*2.51,0,4.92)
    if(!inside.visible) return
    displays.update(s)
    const dt=Math.max(0,Math.min(.15,s.time-last))
    last=s.time
    const launch=s.pressed===1||s.t> -COUNTDOWN_SECONDS
    open+=((launch?1:0)-open)*(1-Math.exp(-dt*11))
    launchHinge.rotation.x=-open*1.77
    buttons.forEach((key,i)=>{
      key.position.y=origin[i]-(s.pressed===i?.005:0)
      const active=i===0?s.wet>.25:i===1?launch:i===3?s.phase==='CATCH READY':i===4?s.canShip:i===5&&s.canLower
      const brightness=active||s.pressed===i?1.39+.25*Math.sin(10*s.time):i>=3?.68:1
      key.material.color.setScalar(brightness)
    })
    finish.uniforms.night.value=s.night
    finish.uniforms.glow.value=Math.min(1,s.thrust/70)*Math.min(1,140/Math.max(1,s.altitude))*(.94+.06*Math.sin(s.time*89))
  }
  function setInterior(visible:boolean) {inside.visible=visible}
  return {root,buttons,spawn,target,fov,update,setInterior}
}
