import { CanvasTexture } from 'three'
import { seeded } from './textures'
import { sunDirection } from './environment'

export const cargo=Array.from({length:33},(_,i)=>({
  x:i<17?-66+15*(i%6):39+10*(i%4),
  z:i<17?-54+3.5*Math.floor(i/6):29+4.5*Math.floor((i-17)/4)
}))

const random=seeded(7385)
export const sheds=Array.from({length:46},(_,i)=>({
  x:-178-(i%10)*39-random()*5, z:-164-Math.floor(i/10)*24+random()*5,
  w:9+random()*15, d:6+random()*7, h:3.4+random()*3
}))

// Pack the apron (6 px/m) and the western service yard (2 px/m) into a
// single mipmapped mask. All marks follow world coordinates, including the
// footprints of the instanced buildings. No coplanar decals or depth bias.
export function yardTexture(){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=1024
  const ctx=canvas.getContext('2d')!
  ctx.fillStyle='black'
  ctx.fillRect(0,0,1024,1024)
  ctx.globalCompositeOperation='lighter'
  ctx.setTransform(6,0,0,6,512,384)
  // Red: graduated contact darkening, green: rubber and soot, blue: paint.
  function footing(x:number,z:number,w:number,d:number,r:number){
    ctx.fillStyle='rgb(32,0,0)'
    for(const u of [1,.64,.38,.19,.08,.025]){
      const margin=r*u
      ctx.fillRect(x-w/2-margin,z-d/2-margin,w+margin*2,d+margin*2)
    }
  }
  for(const sign of [-1,1]){
    for(const side of [-1,1]){
      footing(8.43*side,9*sign,3.46,3.06,1.5)
      footing(5.5*side,-18.5+5.5*sign,2.35,2.35,1.6)
      footing(54*side,39*sign,.44,.44,.65)
    }
    for(let i=0;i<=4;i++)footing(-28+1.95*sign,-38+i*5,.91,.96,.78)
    for(let i=4;i<=12;i++)footing(-94.5+i*66.5/12,-38+1.95*sign,.91,.96,.82)
    footing(0,7.33*sign,70,.51,.62)
  }
  footing(-28,-14,14.47,10.04,2.6)
  for(const {x,z} of cargo)footing(x,z,8.89,2.77,.84)

  // Dual wheel passes turn in from both gates, clear of the flame trench.
  const rng=seeded(642)
  ctx.strokeStyle='rgb(0,0,228)'
  ctx.setLineDash([1.35,.55])
  ctx.lineWidth=.2
  ctx.strokeRect(-36.2,-8.15,72.4,16.3)
  ctx.setLineDash([])
  for(const sign of [-1,1]){
    ctx.lineCap='round'
    for(let i=0;i<8;i++){
      const lane=(rng()-.5)*4.9
      for(const side of [-1,1]){
        const offset=lane+side*1.04
        ctx.beginPath()
        ctx.moveTo(29+offset,60*sign)
        ctx.bezierCurveTo(29+offset,39*sign,30+offset,29*sign,16,sign*(24-offset))
        if(sign>0){
          ctx.bezierCurveTo(2,24-offset,-24,23-offset,-34,19-offset)
          ctx.bezierCurveTo(-48-offset,14,-51-offset,-12,-38,-23)
        }else ctx.quadraticCurveTo(9,-20+offset,9+offset,-13)
        ctx.lineWidth=.87
        ctx.strokeStyle='rgb(0,12,0)'
        ctx.stroke()
        ctx.lineWidth=.24
        ctx.strokeStyle='rgb(0,85,0)'
        ctx.stroke()
      }
    }
    ctx.lineCap='butt'
    ctx.strokeStyle='rgb(0,0,228)'
    ctx.lineWidth=.2
    for(let i=0;i<7;i++){
      ctx.beginPath()
      ctx.moveTo(34.7*sign,-5.8+i*1.74)
      ctx.lineTo(36*sign,-4.5+i*1.74)
      ctx.stroke()
    }
  }

  ctx.fillStyle='rgb(0,0,184)'
  for(let i=0;i<=4;i++)ctx.fillRect(34+i*10,24,.19,3.2)

  // Residue collects below the service racks, at the mount feet and at the
  // wash drains. The irregular edges are baked once and filtered with distance.
  for(const [x,z,w,d] of [
    [-43,-38,16,2.7],[-28,-26,2.2,6.8],[-15,-14,4.8,1.9],[4,-23,2.1,3.1],
    [-8,11,4.3,2.2],[7,10,4,2.5],[9,-10,2.6,2.1],[33,-6,5.1,2.3],[-34,4,5,2.9]
  ]){
    for(let i=0;i<19;i++){
      const a=rng()*Math.PI*2,r=rng()**.61
      const cx=x+Math.cos(a)*r*w,cz=z+Math.sin(a)*r*d
      ctx.beginPath()
      ctx.ellipse(cx,cz,w*(.08+.34*rng()),d*(.11+.36*rng()),rng()-.5,0,Math.PI*2)
      ctx.fillStyle='rgb(13,28,0)'
      ctx.fill()
    }
  }

  // Recessed inspection covers along the service route and at cable turns.
  for(const [x,z] of [[-57,-34],[-42,-34],[-22,-29],[-9,-27],[15,-18],[19,16],[-19,16],[-41,12]]){
    ctx.lineWidth=.137
    ctx.strokeStyle='rgb(169,0,0)'
    ctx.strokeRect(x-.61,z-.61,1.22,1.22)
    ctx.fillStyle='rgb(64,5,0)'
    ctx.fillRect(x-.52,z-.52,1.04,1.04)
    for(const side of [-1,1])ctx.fillRect(x-.17,z+.34*side,.34,.1)
  }

  // The shops sit beyond the dynamic shadow frustum. Darken the ground at
  // the foundations and bake a separate daylight shadow from the roofline.
  ctx.setTransform(2,0,0,2,1192,1316)
  for(const {x,z,w,d,h} of sheds){
    footing(x,z,w,d,2.7)
    const l=x-w*.5,r=x+w*.5,b=z-d*.5,t=z+d*.5
    const dx=h*sunDirection.x/sunDirection.y, dz=h*sunDirection.z/sunDirection.y
    ctx.fillStyle='rgb(0,209,0)'
    ctx.beginPath()
    ctx.moveTo(l,t);ctx.lineTo(l-dx,t-dz);ctx.lineTo(l-dx,b-dz)
    ctx.lineTo(r-dx,b-dz);ctx.lineTo(r,b);ctx.lineTo(r,t)
    ctx.closePath();ctx.fill()
  }
  const texture=new CanvasTexture(canvas)
  texture.flipY=false
  texture.anisotropy=4
  return texture
}
