import { onLanguageChange, t } from './locale'
import {
  BackSide, CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PlaneGeometry, PointLight, RingGeometry, SRGBColorSpace, Texture,
} from 'three'
import {
  hullRadius, lathe, lintel, mount, Parts, PI, polar, pose, shipSkin, sill, TAU, windowArc, yaw,
} from './shipParts'

const aluminium=0xacb6be, silver=0xd5dce0, steel=0x596673, dark=0x202934, rubber=0x0d131b
const yellow=0xefae31, white=0xe8edf1
const deck=[30.2,34.4,38.6]

// A single atlas keeps the four pressure and navigation displays in one batch.
function instruments() {
  const c=document.createElement('canvas')
  c.width=1024;c.height=640
  const g=c.getContext('2d')!
  const write=(s:string,x:number,y:number,size:number,color='#dfefff')=>{
    g.fillStyle=color;g.font='bold '+size+'px monospace';g.fillText(s,x,y)
  }
  for(let i=0;i<4;i++){
    g.save();g.translate((i%2)*512,Math.floor(i/2)*320)
    g.fillStyle='#07141f';g.fillRect(0,0,512,320)
    g.fillStyle='#162c3b';g.fillRect(0,0,512,40)
    write('SS  /  '+t(['生命保障','指挥','观测','系统'][i],['ECLSS','COMMAND','OBSERVATION','SYSTEMS'][i]),17,26,18,'#a4c8de')
    write(t('● 正常','● NOMINAL'),388,26,17,'#74f2dd')
    write(t(['01    气闸舱','02    居住舱','03    观景舱','星舰    V3'][i],['01    AIRLOCK','02    HABITAT','03    CUPOLA','SHIP    V3'][i]),18,95,43)
    g.lineWidth=1;g.strokeStyle='#254153'
    for(let j=0;j<7;j++){
      g.beginPath();g.moveTo(20,116+24*j);g.lineTo(292,116+24*j);g.stroke()
    }
    for(let j=0;j<=8;j++){
      g.beginPath();g.moveTo(20+j*34,116);g.lineTo(20+j*34,260);g.stroke()
    }
    for(let j=0;j<3;j++){
      g.beginPath()
      for(let k=0;k<272;k++) {
        const v=148+j*36+Math.sin(k*.043+j*3.3)*3+Math.sin(k*.11)*1.1+Math.sin(k*.23+1)*2
        if(!k) g.moveTo(20,v)
        else g.lineTo(20+k,v)
      }
      g.lineWidth=2;g.strokeStyle=['#6bdccb','#66a9ee','#ffb768'][j];g.stroke()
    }
    const values=[[t('舱压 / kPa','CABIN / kPa'),'101.3'],['O₂ / %','20.9'],[t('温度 / °C','TEMP / °C'),'21.0']]
    values.forEach(([k,v],j)=>{
      write(k,324,126+53*j,15,'#8daabf');write(v,322,154+53*j,28)
    })
    write(t('舱压稳定','PRESSURE STABLE'),20,296,16,'#7be8d2')
    write(t('V3  /  甲板 0','V3  /  DECK 0')+Math.min(3,i+1),333,296,16,'#7baac6')
    g.restore()
  }
  const tex=new CanvasTexture(c)
  tex.colorSpace=SRGBColorSpace;tex.anisotropy=4
  return tex
}

function pressureFrame(frame:Parts) {
  for(const y of [29.24,30.1,31.34,34.19,34.56,35.92,37.95,38.49,38.94,41.7,43.28,45.47]) {
    frame.ring(steel,y,hullRadius(y)-.23,.062)
    frame.ring(aluminium,y+.044,hullRadius(y)-.27,.022)
  }
  for(let i=0;i<24;i++) {
    const a=TAU*i/24
    const isDoor=Math.abs(a-PI)<.4
    const isWindow=Math.acos(Math.abs(Math.cos(a)))<windowArc
    const points=[29.29,31.48,34.15,36.5,sill,lintel,43.1,44.6,46.43]
    for(let j=0;j<points.length-1;j++){
      if((j===1&&isDoor)||(j===4&&isWindow))continue
      const y1=points[j],y2=points[j+1]
      frame.rod(steel,polar(a,hullRadius(y1)-.22,y1),polar(a,hullRadius(y2)-.22,y2),.067)
    }
  }
  for (const a of [1.20,-1.2,1.81,-1.81]) frame.at(yaw(a),()=>{
    for(let i=0;i<4;i++) {
      const x=i*.134-.199
      frame.rod([steel,aluminium,silver,0x99654f][i],[x,29.75,4.09],[x,40.4,4.09],.055)
      frame.rod(steel,[x,40.4,4.09],[x,44.38,3.08],.054)
    }
    for(let i=0;i<9;i++) frame.box(dark,[0,30+i*1.22,4.09],[.61,.083,.155])
  })
  frame.add(lathe([[.001,46.31],[hullRadius(46.31)-.22,46.31]],64),steel)
  frame.add(lathe([[.001,29.68],[4.27,29.68]],64),dark)
  frame.ring(steel,46.24,1.74,.20)
}

function catwalks(frame:Parts,grating:Parts,led:Parts){
  deck.forEach((y,i)=>{
    const floor=new RingGeometry(i===0?.001:1.2,hullRadius(y)-.22,80)
    floor.rotateX(-PI/2)
    const {position,uv}=floor.attributes
    for(let v=0;v<position.count;v++)uv.setXY(v,position.getX(v)/1.45,position.getZ(v)/1.45)
    grating.add(floor,0xb0bbc2,pose([0,y,0]))
    frame.ring(steel,y-.055,1.22,.069)
    frame.ring(yellow,y+.004,1.26,.024)
    frame.ring(steel,y-.086,3.04,.096)
    frame.ring(dark,y-.1,hullRadius(y)-.47,.124)
    for(let j=0;j<16;j++)frame.at(yaw(j*TAU/16),()=>{
      frame.box(steel,[0,y-.093,2.65],[.09,.165,2.84])
    })
    // A break in each guard rail faces the axial corridor and ramp.
    for(const s of [-1,1]) {
      const a=s*PI/2
      for(const end of [-.85,0,.85])frame.rod(aluminium,polar(a+end,1.28,y),polar(a+end,1.28,y+1.03),.038)
      for (const top of [.5,1.03]) for(let j=0;j<6;j++)
        frame.rod(top===.5?aluminium:yellow,polar(a-.85+j*1.7/6,1.28,y+top),polar(a-.85+(j+1)*1.7/6,1.28,y+top),.033)
    }
    for(let j=0;j<6;j++) {
      const a=(j+.5)*TAU/6, lampY=i<2?y+3.88:42.58
      const r=i<2?3.24:3.3
      frame.at(yaw(a),()=>{
        frame.box(dark,[0,lampY,r],[1.56,.125,.29])
        frame.box(steel,[0,lampY-.046,r],[1.42,.09,.241])
      })
      led.at(yaw(a),()=>{
        led.box(white,[0,lampY-.092,r],[1.335,.044,.185])
        led.box(0x8fcee9,[0,y+.2,i<2?4.14:4.025],[.42,.05,.051])
      })
    }
  })
  // The three-metre ramp links the bridge threshold to deck one.
  const slope=Math.atan(.5)
  frame.box(dark,[0,30.932,-2.96],[1.88,.11,3.50],[slope,0,0])
  for(let j=0;j<15;j++){
    const z=-4.415+j*.207,y=31.71-j*.1035
    frame.box(j===0||j===14?yellow:steel,[0,y,z],[1.87,.03,.085],[slope,0,0])
  }
  for(const s of [-1,1]) {
    frame.rod(yellow,[s*.9,31.7,-4.4],[s*.9,30.23,-1.44],.043)
    frame.rod(aluminium,[s*.919,32.51,-4.29],[s*.919,31.08,-1.47],.038)
    for(let j=0;j<3;j++) frame.rod(steel,[s*.918,31.65-j*.7,-4.29+j*1.4],[s*.918,32.51-j*.7,-4.29+j*1.4],.035)
    frame.rod(yellow,[-.79,30.14,s*.383],[-.79,39.81,s*.383],.044)
    for(const y of deck) frame.rod(steel,[-.79,y,s*.383],[-1.27,y,s*.383],.062)
  }
  for(let i=0;i<31;i++){
    const y=30.37+i*.28
    frame.rod(aluminium,[-.79,y,-.39],[-.79,y,.39],.034)
    frame.rod(steel,[-.79,y,-.26],[-.79,y,.26],.039)
  }
}

function equipment(frame:Parts,led:Parts,displays:Parts) {
  function display(slot:number,a:number,y:number,r:number,w:number,tilt=0) {
    const g=new PlaneGeometry(w,w*.625)
    const uv=g.attributes.uv
    for(let i=0;i<uv.count;i++)uv.setXY(i,(slot%2+uv.getX(i))*.5,(1-Math.floor(slot/2)+uv.getY(i))*.5)
    frame.at(yaw(a),()=>frame.box(rubber,[0,y,r],[w+.085,w*.625+.09,.126],[tilt,PI,0]))
    displays.at(yaw(a),()=>displays.add(g,white,pose([0,y+.065*Math.sin(-tilt),r-.066*Math.cos(tilt)],[tilt,PI,0])))
  }

  for(const side of [-1,1]) {
    // Equipment bays with latches, inset access panels and fly-away hardware.
    for(const [a,y] of [[.42,30.25],[2.34,30.25],[1.5,34.48],[2.55,34.48]]) {
      frame.at(yaw(side*a),()=>{
        frame.box(steel,[0,y+1.28,3.91],[1.04,2.48,.46])
        for(let j=0;j<3;j++){
          frame.box(aluminium,[0,y+.49+j*.793,3.65],[.955,.737,.081])
          frame.box(dark,[0,y+.694+j*.793,3.59],[.37,.075,.061])
          frame.box(steel,[0,y+.664+j*.793,3.561],[.297,.025,.039])
          frame.box(0x434c51,[.31,y+.316+j*.793,3.591],[.20,.13,.029])
        }
      })
      led.at(yaw(side*a),()=>led.box(0x8de5d2,[.31,y+1.1,3.561],[.134,.043,.019]))
    }

    // EVA suit racks on both sides of the lower deck.
    for(const a of [1.49,1.91]) frame.at(yaw(side*a),()=>{
      const y=30.25
      frame.box(dark,[0,y+1.2,4.03],[1.03,2.30,.20])
      frame.box(steel,[0,y+1.36,3.89],[.53,.79,.32])
      frame.ball(white,[0,y+1.287,3.70],[.34,.524,.235])
      frame.ball(white,[0,y+1.96,3.655],[.27,.284,.259])
      frame.ball(0x22374a,[0,y+1.98,3.52],[.248,.196,.163])
      frame.rod(dark,[0,y+1.65,3.67],[0,y+1.73,3.67],.212,16)
      frame.box(steel,[0,y+1.4,3.48],[.276,.184,.057])
      for(const s of [-1,1]) {
        frame.rod(white,[s*.27,y+1.54,3.7],[s*.42,y+.93,3.62],.105)
        frame.ball(dark,[s*.419,y+.92,3.62],[.11,.132,.098])
        frame.rod(white,[s*.148,y+1,3.66],[s*.186,y+.32,3.62],.147)
        frame.box(dark,[s*.187,y+.20,3.547],[.287,.231,.391])
      }
    })

    for(const a of [.31,.94,1.99]) {
      const y=34.42
      frame.at(yaw(side*a),()=>{
        frame.box(steel,[0,y+.53,3.81],[1.43,1.07,.58])
        frame.box(dark,[0,y+1.031,3.57],[1.51,.11,.96])
        frame.box(0x354251,[0,y+1.122,3.47],[.92,.106,.47],[-.19,0,0])
        for(let j=0;j<8;j++)frame.box(j===0?yellow:aluminium,[-.37+j*.104,y+1.193,3.42],[.077,.055,.105],[-.19,0,0])
        frame.rod(steel,[0,y,2.70],[0,y+.52,2.70],.105)
        frame.box(dark,[0,y+.52,2.71],[.66,.165,.68])
        frame.box(0x34434e,[0,y+.634,2.76],[.58,.102,.54])
        frame.box(steel,[0,y+1.06,2.39],[.61,1.06,.108],[-.14,0,0])
        frame.box(dark,[0,y+1.094,2.47],[.53,.94,.129],[-.14,0,0])
        frame.box(rubber,[0,y+1.596,2.37],[.44,.31,.194])
      })
      display(a===.31?1:3,side*a,y+1.77,3.712,1.23,-.12)
    }
    // Observation deck low console keeps the horizon unobstructed.
    frame.at(yaw(side*1.52),()=>{
      frame.box(steel,[0,39.062,3.68],[1.8,.911,.638])
      frame.box(dark,[0,39.58,3.454],[1.94,.152,.851],[-.2,0,0])
    })
    display(2,side*1.52,40.213,3.663,1.45,-.118)
    display(0,side*2.33,31.935,3.509,.92)
  }
}

export function createCabin(ship:Group,textures:Record<string,Texture>) {
  const cabin=new Group()
  cabin.name='V3 · three pressurized decks'
  ship.add(cabin)
  const frame=new Parts(),grating=new Parts(),led=new Parts(),displays=new Parts()
  pressureFrame(frame)
  catwalks(frame,grating,led)
  equipment(frame,led,displays)
  const liner=mount(cabin,new Mesh(shipSkin(.2),new MeshStandardMaterial({
    side:BackSide,color:0xa1adb7,roughness:.42,metalness:.65,normalMap:textures.metal,
  })),'Pressure vessel inner liner')
  liner.material.normalScale.setScalar(.23)
  mount(cabin,new Mesh(frame.geometry(),new MeshStandardMaterial({
    vertexColors:true,metalness:.46,roughness:.42,side:DoubleSide,
  })),'Cabin fittings and pressure ribs')
  mount(cabin,new Mesh(grating.geometry(),new MeshStandardMaterial({
    vertexColors:true,map:textures.grate,side:DoubleSide,roughness:.43,metalness:.62,alphaTest:.45,
  })),'Annular decks')
  const lamps=new MeshBasicMaterial({vertexColors:true})
  lamps.color.multiplyScalar(3.5)
  cabin.add(new Mesh(led.geometry(),lamps))
  const instrumentsMaterial=new MeshBasicMaterial({map:instruments(),toneMapped:false})
  onLanguageChange(()=>{
    instrumentsMaterial.map?.dispose()
    instrumentsMaterial.map=instruments()
  })
  cabin.add(new Mesh(displays.geometry(),instrumentsMaterial))
  for(const y of [33,39.7]){
    const light=new PointLight(0xe3f2ff,54,9.6)
    light.position.set(.21,y,0)
    cabin.add(light)
  }
  return (inside:boolean,hatchOpen:number)=>{ cabin.visible=inside||hatchOpen>.003 }
}
