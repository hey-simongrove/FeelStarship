import { DataTexture, LinearFilter, LinearMipmapLinearFilter, ClampToEdgeWrapping, RepeatWrapping, Texture } from 'three'

export function seeded(seed: number) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
}
const ease = (x: number) => x*x*(3-2*x)
const table = Float32Array.from({ length: 65536 }, seeded(1228))
export function noise(x: number, y: number, mask=255) {
  const i=Math.floor(x), j=Math.floor(y), u=ease(x-i), v=ease(y-j)
  const l=i&mask, r=(i+1)&mask, a=(j&mask)<<8, b=((j+1)&mask)<<8
  return (table[l+a]*(1-u)+table[r+a]*u)*(1-v)+(table[l+b]*(1-u)+table[r+b]*u)*v
}

export function createTextures(): Record<string,Texture> {
  const rand=seeded(1229)
  const n=512, count=n*n, mats:Record<string,Texture>={}
  function bake(key:string, draw:(x:number,y:number,i:number,d:Uint8ClampedArray)=>void) {
    // These are four independent fields. A canvas premultiplies them by
    // alpha, corrupting noise and normal samples near transparent texels.
    const data=new Uint8ClampedArray(4*count)
    for (let y=0;y<n;y++) for(let x=0;x<n;x++){
      const i=((n-1-y)*n+x)*4
      data[i+3]=255
      draw(x,y,i,data)
    }
    const t=new DataTexture(new Uint8Array(data.buffer),n,n)
    t.minFilter=LinearMipmapLinearFilter
    t.magFilter=LinearFilter
    t.generateMipmaps=t.needsUpdate=true
    t.wrapS=t.wrapT=key==='smoke'?ClampToEdgeWrapping:RepeatWrapping
    t.anisotropy=key==='smoke'?1:8
    mats[key]=t
  }
  function normal(key:string, field:(x:number,y:number)=>number){
    const h=new Float32Array(count)
    for(let i=0;i<count;i++) h[i]=field(i%512,i>>9)
    const f=(x:number,y:number)=>h[(y&511)*512+(x&511)]
    bake(key,(x,y,i,d)=>{
      const dx=f(x-1,y)-f(x+1,y),dy=f(x,y+1)-f(x,y-1)
      const a=127/Math.sqrt(dx*dx+dy*dy+1)
      d[i]=128+dx*a; d[i+1]=128+dy*a; d[i+2]=128+a
    })
  }
  const p=(x:number,y:number,k:number)=>noise(x*k/512,y*k/512,k-1)
  const fb=(x:number,y:number)=>p(x,y,8)*.46+p(x,y,16)*.27+p(x,y,32)*.15+p(x,y,64)*.08+p(x,y,128)*.04
  normal('metal',(x,y)=>p(x,y,4)*.5+p(x,y,16)*.28+p(x,y*.0625,128)*.022+rand()*.012)
  normal('sand',(x,y)=>Math.sin(y*Math.PI/16+p(x,y,8)*2)*.55+rand()*.11+fb(x,y)*.5)
  bake('concrete',(x,y,i,d)=>{
    const c=163+83*fb(x,y)+32*rand()
    d[i]=d[i+1]=d[i+2]=c
  })
  bake('rust',(x,y,i,d)=>{
    const t=fb(x,y)
    d[i]=Math.max(0,t*.77+p(x,y/4,32)*.23-.52)*475
    d[i+1]=(t+rand()*.3)*130; d[i+2]=t*240
  })
  bake('grate',(x,y,i,d)=>{
    const a=(x*24)%512, b=(y*24)%512
    d[i]=d[i+1]=d[i+2]=a<28||b<25?255:193
    d[i+3]=a<98||b<77?255:0
  })
  bake('scorch',(x,y,i,d)=>{
    d[i]=d[i+1]=d[i+2]=Math.hypot(x-256,y-256)*.77+fb(x,y)*130-36
  })
  bake('smoke',(x,y,i,d)=>{
    const u=x/256-1,v=y/256-1,r=Math.sqrt(u*u+v*v), f=fb(x,y)
    const a=Math.max(0,1-r*r)
    const c=145+f*115-v*36
    // Keep the soft vent in R/A and pack a denser, scalloped steam puff in G/B.
    const edge=.69-r+(f-.5)*.68
    d[i]=c
    d[i+1]=255*ease(Math.min(1,Math.max(0,edge*5.5+.35)))*Math.min(1,a*4)
    d[i+2]=255*(.68+.48*(f-.5)+.18*Math.exp(-Math.abs(edge-.12)*7))
    d[i+3]=Math.min(1,Math.max(0,(1-r*1.48+(f-.5)*1.8)*2.5))*a*a*255
  })
  bake('fields',(x,y,i,d)=>{
    d[i]=fb(x,y)*255
    d[i+1]=p(x,y,8)*255
    d[i+2]=p(x,y,32)*255
    d[i+3]=rand()*255
  })
  return mats
}
