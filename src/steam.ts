import {
  Box3, Data3DTexture, LinearFilter, Matrix4, RepeatWrapping, ShaderMaterial, Vector3,
  type InstancedMesh,
} from 'three'
import { lightDirection } from './earth'
import { sunDirection } from './environment'
import { seeded } from './textures'

export interface SteamSource {
  smoke:InstancedMesh
  first:number
  elapsed:number
  power:number
  nozzleY:number
}

// The midday sun follows the original cell diagonal. During replay the
// incoming light can cross several horizontal cells per vertical step.
const nx=144,ny=60,nz=104,row=nx*4,plane=ny*row
const cell=sunDirection.clone().multiplyScalar(5/sunDirection.x)
const extent=cell.clone().multiply(new Vector3(nx,ny,nz))
const origin=new Vector3(-extent.x/2,-10,-extent.z/2+19)

export const steamBounds=new Box3(origin,origin.clone().add(extent))

function volume(data:Uint8Array,x:number,y:number,z:number){
  const t=new Data3DTexture(data,x,y,z)
  t.magFilter=t.minFilter=LinearFilter
  t.needsUpdate=true
  return t
}

// Seamless turbulence, shared by all the ejecta. RGB displaces the bulk
// flow. Alpha holds smaller eddies that erode the edges at two more scales.
function turbulence(){
  const n=64,rand=seeded(1249)
  const data=new Uint8Array(4*n*n*n)
  for(const period of [4,8,16]){
    const grid=Float32Array.from({length:period**3},rand)
    const mask=period-1
    const base=new Uint16Array(n),blend=new Float32Array(n)
    for(let i=0;i<n;i++){
      base[i]=i*period/n
      const f=i*period/n-base[i]
      blend[i]=f*f*(3-2*f)
    }
    const channel=Math.log2(period)-2
    let index=channel
    for(let k=0;k<n;k++)for(let j=0;j<n;j++){
      const z=base[k]*period*period,w=((base[k]+1)&mask)*period*period
      const y=base[j]*period,v=((base[j]+1)&mask)*period
      const b=blend[j],c=blend[k]
      for(let i=0;i<n;i++,index+=4){
        const x=base[i],u=(x+1)&mask,a=blend[i]
        const lo=(grid[z+y+x]*(1-a)+grid[z+y+u]*a)*(1-b)+(grid[z+v+x]*(1-a)+grid[z+v+u]*a)*b
        const hi=(grid[w+y+x]*(1-a)+grid[w+y+u]*a)*(1-b)+(grid[w+v+x]*(1-a)+grid[w+v+u]*a)*b
        data[index]=255*(lo*(1-c)+hi*c)
      }
    }
  }
  // Squared distance to the nearest jittered cell centre gives convex
  // cauliflower lobes. Neighbouring tiles wrap seamlessly at all six faces.
  const distances=new Float32Array(n**3).fill(1)
  const size=8
  for(let z=0;z<n;z+=size)for(let y=0;y<n;y+=size)for(let x=0;x<n;x+=size){
    const u=rand()-.5,v=rand()-.5,w=rand()-.5
    for(let k=-12;k<=12;k++)for(let j=-12;j<=12;j++){
      const d=(k/size-w)**2+(j/size-v)**2
      if(d>=1)continue
      const offset=((z+k)&(n-1))*n*n+((y+j)&(n-1))*n
      for(let i=-12;i<=12;i++){
        const index=offset+((x+i)&(n-1))
        distances[index]=Math.min(distances[index],d+(i/size-u)**2)
      }
    }
  }
  for(let i=0;i<distances.length;i++)data[i*4+3]=255*(1-distances[i])
  const texture=volume(data,n,n,n)
  texture.wrapS=texture.wrapT=texture.wrapR=RepeatWrapping
  return texture
}

export class SteamField {
  readonly data=new Uint8Array(nx*ny*nz*4)
  readonly texture=volume(this.data,nx,ny,nz)
  readonly min=new Vector3()
  readonly max=new Vector3()

  update({smoke,first}:SteamSource){
    const p=smoke.geometry.getAttribute('parameters'),m=smoke.instanceMatrix.array
    const field=this.data
    field.fill(0)
    let x0=nx,y0=ny,z0=nz,x1=0,y1=0,z1=0
    for(let i=first;i<smoke.count;i++){
      const k=i*16
      const radius=m[k]*.61,weight=p.getY(i)*164,dust=p.getW(i)-2
      const x=(m[k+12]-origin.x)/cell.x-.5
      const y=(m[k+13]-origin.y)/cell.y-.5
      const z=(m[k+14]-origin.z)/cell.z-.5
      const rx=radius/cell.x,ry=radius/cell.y,rz=radius/cell.z
      const left=Math.max(1,Math.ceil(x-rx)),right=Math.min(nx-2,Math.floor(x+rx))
      const top=Math.min(ny-2,Math.floor(y+ry)),bottom=Math.max(0,Math.ceil(y-ry))
      const near=Math.max(1,Math.ceil(z-rz)),far=Math.min(nz-2,Math.floor(z+rz))
      x0=Math.min(x0,left);x1=Math.max(x1,right)
      y0=Math.min(y0,bottom);y1=Math.max(y1,top)
      z0=Math.min(z0,near);z1=Math.max(z1,far)
      // Compact, continuous kernels merge into a single participating medium.
      // Accumulate dust separately so a clear white cap can rise out of it.
      for(let l=near;l<=far;l++){
        const f=1-((l-z)/rz)**2
        for(let j=bottom;j<=top;j++){
          const g=f-((j-y)/ry)**2
          if(g<=0)continue
          const span=Math.sqrt(g)*rx
          const start=Math.ceil(x-span),end=Math.min(right,Math.floor(x+span))
          let offset=l*plane+j*row+Math.max(left,start)*4
          for(let h=Math.max(left,start);h<=end;h++,offset+=4){
            const a=g-((h-x)/rx)**2
            if(a<=0)continue
            const mass=weight*a*a
            field[offset]=Math.min(255,field[offset]+mass+.5)
            if(dust>0)field[offset+3]=Math.min(255,field[offset+3]+mass*dust+.5)
          }
        }
      }
    }
    const direction=lightDirection.lengthSq()?lightDirection:sunDirection
    const rise=Math.max(.1,direction.y)
    const sx=cell.y*direction.x/(cell.x*rise),sz=cell.y*direction.z/(cell.z*rise)
    const extinction=.13*cell.y/(rise*cell.length())
    // A constant shear per layer avoids accumulating rounding error on
    // shallow solar rays while keeping the two light sweeps in one pass.
    for(let y=y1;y>=y0;y--){
      const dx=Math.round((y+1)*sx)-Math.round(y*sx)
      const dz=Math.round((y+1)*sz)-Math.round(y*sz)
      for(let z=z1;z>=z0;z--){
        let k=z*plane+y*row+x0*4
        for(let x=x0;x<=x1;x++,k+=4){
          const above=k+row,sun=above+dz*plane+4*dx
          const lit=x+dx>=0&&x+dx<nx&&z+dz>=0&&z+dz<nz
          field[k+1]=Math.min(255,(lit?field[sun+1]+field[sun]*extinction:0)+field[k]*extinction+.5)
          field[k+2]=Math.min(255,field[above+2]+(field[above]+field[k])*.045+.5)
        }
      }
    }
    this.min.set(x0-2,y0-2,z0-2).multiply(cell).add(origin)
    this.max.set(x1+3,y1+3,z1+3).multiply(cell).add(origin)
    this.texture.needsUpdate=true
  }
}

// Integrate from the eye to the first piece of solid hardware. The RGB
// result is premultiplied so the same transmittance attenuates the launch
// mount, plume and sky. Light is accumulated before bloom and tone mapping.
const march=`
uniform highp sampler3D medium,eddies;
uniform vec3 sun,minimum,maximum,origin,extent;
uniform mat4 eye;
uniform float elapsed,power,nozzleY,night;

void main(){
  vec4 scene=texture2D(frame,st);
  vec3 ray=vec3((st*2.-1.+principal)*lens,-1.);
  vec3 dir=mat3(eye)*normalize(ray),cam=eye[3].xyz;
  vec3 inv=mix(vec3(-1.),vec3(1.),step(vec3(0.),dir))/max(abs(dir),vec3(1.e-6));
  vec3 a=(minimum-cam)*inv,b=(maximum-cam)*inv;
  vec3 lo=min(a,b),hi=max(a,b);
  float start=max(0.,max(lo.x,max(lo.y,lo.z)));
  float end=min(viewZ(st)*length(ray),min(hi.x,min(hi.y,hi.z)));
  if(start>=end){gl_FragColor=vec4(0.);return;}

  // The glowing jet is additive and does not write depth. For rays hitting
  // its core, stop at the exhaust axis instead of absorbing light behind it.
  float axial=-dot(cam.xz,dir.xz)/max(.0001,dot(dir.xz,dir.xz));
  vec3 nearest=cam+dir*axial;
  float plume=1.-smoothstep(5.,12.,length(nearest.xz));
  plume*=smoothstep(1.,3.,scene.r)*smoothstep(-2.,4.,nozzleY-nearest.y);
  end=mix(end,min(end,max(start,axial)),plume);
  float phase=pow(max(0.,dot(dir,sun)),6.);
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float t=start;
  vec3 scatter=vec3(0.);
  float tr=1.;
  for(int i=0;i<112;i++){
    if(t>=end||tr<.008)break;
    // Skip empty air and shorten the steps through close, dense folds.
    vec3 pos=cam+dir*t;
    vec3 uv=(pos-origin)/extent;
    vec4 cloud=textureLod(medium,uv,0.);
    float stepSize=min(end-t,max((end-t)/float(112-i),clamp(.72+.0032*t,.72,2.2)));
    if(cloud.r<.001){
      t+=max(stepSize,5.);
      continue;
    }
    pos+=dir*(stepSize*(.18+.64*jitter));
    float dist=length(pos.xz);
    float local=1.-smoothstep(22.,77.,dist);
    // Advect the noise with the radial surge, buoyancy and crosswind.
    vec3 flow=pos;
    flow.xz-=pos.xz/(dist+74.)*(24.*(1.-exp(-elapsed*.79)));
    flow.y-=elapsed*6.+min(elapsed,4.)*local*2.+dist*.10;
    flow.z-=elapsed*2.6;
    vec4 swirl=textureLod(eddies,flow*.009,0.)-.5;
    vec3 warp=swirl.rgb*vec3(15.,11.,8.);
    vec3 advected=flow+warp*.48+vec3(0.,elapsed*1.7,0.);
    vec4 detail=textureLod(eddies,advected*.025,0.)-.5;
    vec4 fine=textureLod(eddies,(advected+detail.rgb*2.)*.073,0.)-.5;
    uv=(pos+warp*(1.-.68*local)+detail.rgb*3.2-origin)/extent;
    cloud=textureLod(medium,uv,0.);
    float noise=(swirl.a-.21)*.55+(detail.a-.21)*.48+(fine.a-.21)*.29+
      dot(detail.rgb,vec3(.34,.15,.08))+dot(fine.rgb,vec3(.18,.095,.055));
    float density=max(0.,cloud.r*(1.+noise*1.83)-.115+.34*noise);
    density*=smoothstep(.005,.07,cloud.r);
    // The rising hull parts the cloud and draws a thin ragged veil along
    // the steel. Keep the denser steam outside that boundary layer.
    float hull=smoothstep(nozzleY-5.,nozzleY+4.,pos.y);
    density*=mix(1.,smoothstep(4.6,11.5+noise*4.,dist),hull);
    density*=smoothstep(.4,3.3,t);
    if(density>.001){
      float dust=clamp(cloud.a/max(.02,cloud.r),0.,1.);
      float sky=exp(-4.*cloud.b);
      float beam=exp(-11.*cloud.g);
      float rim=clamp(1.-cloud.r+.55*noise,0.,1.);
      // Local relief within a grid cell. Compare the eroded surface
      // against the same cellular field a short way towards the sun.
      vec4 litEdge=textureLod(eddies,(advected+sun*1.8)*.025,0.)-.5;
      float fold=clamp((detail.a-litEdge.a)*1.8+.4*(detail.r-litEdge.r),-.55,.55);
      beam*=(.6+rim*.84)*(1.+fold);
      sky*=.84+fold*.68;
      float forward=phase*(1.-exp(-density*11.));
      vec3 indirect=mix(vec3(.044,.086,.14),vec3(.27,.41,.60),sky);
      vec3 direct=vec3(3.38,3.16,2.96)*beam*(1.+.68*forward);
      // At night the pad floodlights also reach the sides of the cloud.
      // Wrap their white spill around the lobes, leaving cool occluded folds.
      vec3 flood=mix(vec3(.10,.13,.18),vec3(.75,.81,.91),sky);
      flood+=vec3(1.12,1.15,1.19)*(beam+.16*rim*(1.+fold));
      // The dusty front and the trench sit beneath the lit crowns.
      flood*=(1.-.65*dust)*(1.-.72*local);
      vec3 color=mix(indirect+direct,flood,night);
      color*=mix(vec3(1.),vec3(.99,.68,.44),dust);
      float dy=max(0.,pos.y-max(nozzleY-10.,3.));
      float fire=power*exp(-.038*length(vec2(dist,dy)));
      color+=vec3(2.7,.85,.15)*fire*(.72+.48*rim+fold*.5);
      float alpha=1.-exp(-density*stepSize*.43);
      scatter+=tr*alpha*color;
      tr*=1.-alpha;
    }
    t+=stepSize;
  }
  gl_FragColor=vec4(scatter,1.-tr);
}`

export function createSteamPass(vertexShader:string,reconstruct:string,uniforms:Record<string,{value:unknown}>){
  const field=new SteamField()
  const material=new ShaderMaterial({
    vertexShader,fragmentShader:reconstruct+march,depthTest:false,depthWrite:false,
    uniforms:{...uniforms,medium:{value:field.texture},eddies:{value:turbulence()},
      minimum:{value:field.min},maximum:{value:field.max},origin:{value:origin},extent:{value:extent},
      sun:{value:lightDirection},eye:{value:new Matrix4()},elapsed:{value:0},power:{value:0},nozzleY:{value:0},night:{value:0}},
  })
  return (source:SteamSource,eye:Matrix4,night:number)=>{
    field.update(source)
    const u=material.uniforms
    u.eye.value=eye
    u.night.value=night
    u.elapsed.value=source.elapsed
    u.power.value=source.power
    u.nozzleY.value=source.nozzleY
    return material
  }
}
