import { CanvasTexture, CylinderGeometry, TorusGeometry, Vector3 } from 'three'
import { Metalwork, Surface } from './hardwareFinish'
import { V3, type Vehicle } from './vehicle'
import { lathe, Parts, PI, pose, TAU, yaw } from './shipParts'

const pale=0xbec3c4, cast=0x72797b, seal=0x282b30, ferric=0x43484b, zinc=0x939799, bronze=0x907052
// Surface tags survive the single material batch, including nested door leaves.
const hardwarePalette=new Map<number,Surface>([
  [seal,Surface.Seal],[0x17191b,Surface.Seal],[0x20242b,Surface.Seal],[0x282829,Surface.Seal],
  [0xf7b535,Surface.Paint],[0xd38d29,Surface.Paint],[0xe4ad52,Surface.Paint],
  [0x243a4c,Surface.Lens],[0x1b3447,Surface.Window],[0x8fe4cc,Surface.Guide],
  [0x282c32,Surface.Forge],[0x34373b,Surface.Forge],[0x646566,Surface.Forge],[0x56595a,Surface.Forge],
])
export class Hardware extends Metalwork {
  constructor(){super(hardwarePalette)}
}
const hex=new CylinderGeometry(1,1,1,6)
function studs(batch:Parts,count:number,x:number,y:number,z:number,radius:number,size:number,color=pale){
  for(let j=0;j<count;j++){
    const a=j*TAU/count
    batch.add(hex,color,pose([x+radius*Math.cos(a),y+radius*Math.sin(a),z],[PI/2,0,a]).scale(scale.set(size,size*.87,size)))
  }
}
const scale=new Vector3()

// Metres in the local frame of each stage, measured at the outer lip.
export const purgePort={azimuth:Math.atan2(3.18,3),radius:4.59,booster:29,ship:12.7,boosterV4:41,topV4:73}
function purgeOutlet(p:Parts,h:number,ceramic:boolean,azimuth=purgePort.azimuth){
  p.at(yaw(azimuth,0,h,0),()=>{
    const trim=ceramic?0x363433:0x9c9c93
    p.rod(0x17191b,[0,0,4.474],[0,0,4.514],.241,24)
    p.rod(0x0d1011,[0,0,4.512],[0,0,4.519],.146,24)
    const seat=pose([0,0,4.51],[PI/2,0,0])
    p.add(lathe([[.23,0],[.218,.026],[.156,.026],[.136,.075],[.119,.08],[.107,.076]],24),trim,seat)
    p.add(lathe([[.107,.077],[.084,.018],[.085,0]],24),0x474442,seat)
    studs(p,10,0,0,4.539,.189,.016,ceramic?cast:ferric)
    for(const y of [-.044,0,.044])p.box(0x5b5c5a,[0,y,4.545],[.177,.012,.039],[-.38,0,0])
  })
}

// Recessed pressure interfaces and purge points on the leeward panels.
function servicePort(p:Parts,x:number,h:number,r:number,large=false){
  const z=4.498
  p.rod(seal,[x,h,z-.035],[x,h,z+.011],r+.031,24)
  p.rod(cast,[x,h,z+.011],[x,h,z+.027],r+.017,24)
  p.rod(large?seal:zinc,[x,h,z+.027],[x,h,z+.052],r*.808,24)
  p.add(new TorusGeometry(r,.014,6,28),pale,pose([x,h,z+.031]))
  if(large){
    p.add(lathe([[r*.56,.051],[r*.56,.091],[r*.61,.098],[r*.61,.115],
      [r*.52,.123],[r*.42,.123],[r*.36,.105],[r*.339,.053]],24),cast,pose([x,h,z],[PI/2,0,0]))
    p.rod(0x111317,[x,h,z+.052],[x,h,z+.054],r*.36,24)
    // A dark sealing bead and three raised dogs sit inside the socket.
    p.add(new TorusGeometry(r*.42,.008,5,24),seal,pose([x,h,z+.114]))
    for(let i=0;i<3;i++){
      const a=i*TAU/3
      p.add(lathe([[r*.59,0],[r*.645,.008],[r*.645,.026],[r*.59,.032]],6,a,.54),pale,pose([x,h,z+.078],[PI/2,0,0]))
    }
  }else{
    p.box(ferric,[x-.048,h,z+.054],[.031,.099,.026])
    p.box(0x545352,[x+.048,h,z+.054],[.031,.099,.026])
  }
  studs(p,large?12:8,x,h,z+.055,r*.895,.017,ferric)
}
function trunk(p:Parts,a:number,h:number,L:number){
  p.at(yaw(a),()=>{
    for(const [x,r,c] of [[-.055,.032,cast],[.019,.026,pale],[.075,.014,bronze]]){
      p.rod(c,[x,h,4.547],[x,h+L,4.547],r)
      p.rod(c,[x,h,4.547],[x,h-.18,4.47],r)
      p.rod(c,[x,h+L,4.547],[x,h+L+.17,4.47],r)
      for(const y of [h,h+L]){
        p.rod(ferric,[x,y-.037,4.547],[x,y+.037,4.547],r+.01)
      }
    }
    const n=Math.ceil(L/1.46)
    for(let i=0;i<n;i++){
      const y=h+(i+.5)*L/n
      p.box(ferric,[0,y,4.514],[.248,.083,.049])
      p.box(zinc,[0,y,4.57],[.255,.048,.074])
      for(const x of [-.109,.109])p.rod(seal,[x,y,4.605],[x,y,4.628],.014,6)
      if(i%4===1){
        p.rod(ferric,[-.055,y+.111,4.547],[-.055,y+.257,4.547],.038)
        for(const dy of [.108,.207])p.rod(pale,[-.055,y+dy,4.547],[-.055,y+dy+.057,4.547],.047,6)
      }
    }
  })
}
export function boosterHardware(p:Parts,vehicle:Vehicle){
  const v4=vehicle.id==='V4'
  const stretch=vehicle.boosterHeight-V3.boosterHeight
  purgeOutlet(p,v4?purgePort.boosterV4:purgePort.booster,false)
  if(v4)purgeOutlet(p,purgePort.topV4,false,-purgePort.azimuth)
  // The circumferential steel stringers carry the hot-stage separation loads.
  for(const y of [67.65,68.23,71.94,72.225]){
    p.add(lathe([[4.488,y-.027],[4.57,y-.016],[4.57,y+.023],[4.50,y+.028]],128),y===68.23?ferric:zinc,yaw(0,0,stretch,0))
  }
  for(let sector=0;sector<20;sector++){
    const a=sector*TAU/20
    p.at(yaw(a,0,stretch,0),()=>{
      // A fishplate ties each fork into the band. Recess the threaded shank
      // and leave only the washer and the hexagonal head outside the plate.
      p.box(0x545654,[0,67.94,4.555],[.372,.516,.092])
      for(const s of [-1,1]){
        p.box(0x8b8983,[s*.185,67.961,4.583],[.033,.482,.065])
        for(const h of [67.81,68.035,68.364]){
          const z=h>68.2?4.613:4.599
          p.rod(seal,[s*.098,h,z],[s*.098,h,z+.013],.051,10)
          p.rod(pale,[s*.098,h,z+.011],[s*.098,h,z+.042],.034,6)
        }
      }
      p.box(cast,[0,68.375,4.362],[.625,.048,.42])
      p.box(ferric,[0,68.498,4.36],[.51,.132,.207])
      for(const s of [-1,1]){
        p.rod(0x777573,[s*.118,68.446,4.348],[s*.141,68.598,4.348],.134,12)
        p.rod(pale,[s*.141,68.58,4.348],[s*.146,68.613,4.348],.145,12)
        p.rod(cast,[s*.224,68.445,4.348],[s*.284,68.33,4.488],.061)
      }
    })
    p.at(yaw(a),()=>{
      // Quick release and instrumentation under the three parallel manifold bands.
      p.box(ferric,[0,3.43,4.622],[.178,.245,.037])
      p.rod(zinc,[0,3.432,4.626],[0,3.432,4.689],.071,12)
      p.rod(0x171a1e,[0,3.432,4.686],[0,3.432,4.693],.042,12)
      for(const s of [-1,1]) {
        p.rod(cast,[s*.08,3.6,4.53],[s*.21,3.88,4.541],.017)
        p.box(cast,[s*.202,4.1,4.541],[.033,.321,.052])
      }
      p.box(0x827564,[0,2.872,4.467],[.331,.082,.232])
    })
    p.at(yaw(a+PI/20,0,stretch,0),()=>{
      p.box(ferric,[0,71.948,4.386],[.682,.189,.245])
      p.box(zinc,[0,71.951,4.533],[.592,.142,.063])
      for(const s of [-1,1]){
        p.rod(pale,[s*.21,71.94,4.552],[s*.21,71.94,4.61],.041,6)
        p.rod(cast,[s*.217,71.758,4.337],[s*.196,71.948,4.347],.137,12)
        p.rod(pale,[s*.22,71.751,4.337],[s*.216,71.778,4.337],.144,12)
      }
    })
  }
  for(let i=0;!v4&&i<6;i++){
    const a=(i+.28)*TAU/6+PI/2
    p.at(yaw(a),()=>{
      for(const s of [-1,1]){
        p.rod(0x70706f,[s*.223,3.492,4.573],[s*.223,20.753,4.573],.048)
        for(let j=0;j<8;j++){
          const h=4.46+j*2
          p.box(0x727375,[s*.225,h,4.798],[.048,.039,.56])
          p.rod(ferric,[s*.211,h,4.7],[s*.26,h,4.7],.024,6)
        }
      }
    })
  }
  for(const a of [0,PI/2,-PI/2]){
    p.at(yaw(a,0,vehicle.boosterPin-V3.boosterPin,0),()=>{
      p.box(ferric,[0,60.28,4.53],[1.74,.939,.209])
      for(const s of [-1,1]){
        p.box(cast,[s*.686,60.145,4.62],[.148,.631,.208])
        for(let j=0;j<3;j++)p.rod(pale,[s*.685,59.92+j*.198,4.70],[s*.685,59.92+j*.198,4.74],.042,6)
        p.rod(ferric,[s*.776,60.48,4.63],[s*.949,60.48,4.63],.267,16)
        p.rod(pale,[s*.949,60.48,4.63],[s*.989,60.48,4.63],.194,16)
        p.rod(seal,[s*.982,60.48,4.63],[s*1.02,60.48,4.63],.127,8)
        // Recessed bearing, sacrificial bronze shim and wrench flats.
        p.rod(bronze,[s*.918,60.48,4.63],[s*.936,60.48,4.63],.275,24)
        p.rod(zinc,[s*1.014,60.48,4.63],[s*1.043,60.48,4.63],.091,6)
        p.rod(ferric,[s*1.042,60.48,4.63],[s*1.048,60.48,4.63],.046,6)
      }
      p.box(zinc,[0,60.786,4.585],[1.224,.114,.216])
    })
  }
  for(const s of [-1,1]){
    trunk(p,s*2.975,5.25,59.36+stretch)
    trunk(p,s*.593,6.2,14.58)
    p.at(yaw(s*2.13),()=>{
      for(const y of [5.55,21.28,38.42,59.45+stretch,66.53+stretch])servicePort(p,0,y,.148,y===38.42)
    })
  }
  for(const angle of [.54,-.54,1.55,-1.55,2.47,-2.47]){
    p.at(yaw(angle),()=>{
      for(let i=0;i<6;i++){
        const y=21.32+6*i
        p.box(ferric,[0,y,4.497],[.046,.053,.018])
        p.box(cast,[0,y+.054,4.502],[.083,.024,.02])
      }
    })
  }
}
export function shipHardware(p:Parts,vehicle:Vehicle){
  const v4=vehicle.id==='V4'
  const extension=vehicle.deckY-vehicle.boosterHeight-(V3.deckY-V3.boosterHeight)
  purgeOutlet(p,purgePort.ship,true)
  for(const s of [-1,1]){
    trunk(p,s*1.826,3.33,25.1+extension)
    trunk(p,s*2.466,4.9,24.18+extension)
    p.at(yaw(s*2.32),()=>{
      servicePort(p,0,33.69,.251)
      servicePort(p,0,29.48,.139)
      servicePort(p,0,12.36,.159,true)
      p.box(seal,[0,34.24,4.501],[.145,.12,.02])
      p.box(pale,[0,34.24,4.519],[.084,.047,.021])
    })
    p.at(yaw(s*2.87),()=>{
      servicePort(p,0,19.43,.21,true)
      servicePort(p,0,26.25,.12)
    })
    for(const y of v4?[21.56,22.24]:[14.64,15.32]){
      const x=s*.27
      p.add(new TorusGeometry(.171,.022,6,24),seal,pose([x,y,-4.88]))
      p.rod(0x282829,[x,y,-4.873],[x,y,-4.886],.13,20)
      studs(p,8,x,y,-4.888,.183,.018)
    }
  }
  for(let j=0;j<40;j++){
    p.at(yaw(TAU*j/40),()=>{
      p.box(0x6d6a65,[0,.161,4.51],[.122,.258,.053])
      for(const h of [.094,.231])p.rod(ferric,[0,h,4.52],[0,h,4.56],.024,6)
    })
  }
}

// Replace the flat annulus behind the upper bells with overlapping thermal
// panels and service runs. The channels pass between the fixed RVacs, leaving
// the centre clear for the three gimballed motors.
export function thrustDeck(p:Parts,vehicle:Vehicle) {
  const sectors=vehicle.upperEngines-3
  const gap=TAU/sectors
  const panel=lathe([[1.6,3.164],[1.67,3.128],[4.31,3.128],[4.42,3.166]],10,.008,gap/2-.016)
  for(let i=0;i<2*sectors;i++){
    p.add(panel,i%2?0x555559:0x49494e,yaw(i*gap/2))
  }
  for(const [r,y] of [[1.62,3.06],[1.79,2.99],[4.04,3.03],[4.30,2.96]]){
    p.ring(r>4?cast:zinc,y,r,.042,72)
  }
  for(let i=0;i<sectors;i++)p.at(yaw(i*gap),()=>{
    p.box(ferric,[0,3.04,2.99],[.48,.17,2.49])
    for(const sign of [-1,1]){
      p.box(cast,[.22*sign,2.94,2.99],[.053,.076,2.49])
      const x=sign*.093
      p.rod(sign>0?0x998166:pale,[x,2.89,1.82],[x,2.89,4.16],.048,10)
      p.rod(cast,[x,2.89,4.16],[x,2.66,4.29],.049)
      p.rod(cast,[x,2.66,4.29],[x,.57,4.29],.049)
      for(const y of [.58,1.34,2.36])p.box(zinc,[x,y,4.36],[.132,.054,.235])
    }
    for(const z of [1.98,2.73,3.47,4.02]){
      p.box(zinc,[0,2.852,z],[.398,.048,.082])
      for(const x of [-.16,.16])p.rod(seal,[x,2.807,z],[x,2.836,z],.026,6)
    }
  })
  for(const y of [.17,.48,1.53,2.47])p.ring(cast,y,4.43,.034,96)
  for(let i=0;i<36;i++)p.at(yaw(i*TAU/36),()=>{
    p.box(ferric,[0,1.69,4.425],[.092,2.85,.079])
    p.box(cast,[0,.32,4.399],[.225,.247,.085])
    for(const x of [-.059,.059])p.rod(zinc,[x,.32,4.328],[x,.32,4.36],.032,6)
  })
}

export function millStamp(vehicle:Vehicle){
  const cvs=document.createElement('canvas');cvs.width=512;cvs.height=128
  const c=cvs.getContext('2d')!
  c.fillStyle='#ffffff';c.fillRect(0,0,512,128);c.fillStyle='#17191a'
  c.font='bold 41px monospace'
  c.fillText(vehicle.id==='V4'?'304L   /  04':'304L   /  03',14,47)
  c.fillRect(14,59,303,3);c.fillRect(349,12,3,97)
  c.font='bold 28px monospace';c.fillText('TX  ·  PAD 2',14,99)
  for(let i=0;i<38;i++)if(Math.sin(i*107)>.09)c.fillRect(369+i*3,12,2,87)
  const t=new CanvasTexture(cvs);t.anisotropy=4
  return t
}
