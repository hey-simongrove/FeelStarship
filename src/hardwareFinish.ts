import {
  BoxGeometry, type BufferGeometry, CylinderGeometry, type Matrix4, type MeshStandardMaterial,
  type Texture, Uint8BufferAttribute,
} from 'three'
import { Parts } from './shipParts'

export enum Surface { Steel, Seal, Paint, Fabric, Lens, Guide, Window, Forge }

// Preserve the source primitive and finish across batching. Box faces have
// four cut edges, shafts only two. Never polish a cylinder's UV seam.
export class Metalwork extends Parts {
  private tags:number[]=[]
  constructor(private palette:ReadonlyMap<number,Surface>){super()}
  override add(g:BufferGeometry,color=0xffffff,matrix?:Matrix4){
    super.add(g,color,matrix)
    const nested=g.getAttribute('stock')
    const shape=g instanceof BoxGeometry?1:g instanceof CylinderGeometry?2:0
    const finish=this.palette.get(color)??Surface.Steel
    for(let i=0;i<g.attributes.position.count;i++){
      if(nested)this.tags.push(nested.getX(i),nested.getY(i))
      else this.tags.push(shape,finish)
    }
  }
  override geometry(){
    const geometry=super.geometry()
    geometry.setAttribute('stock',new Uint8BufferAttribute(this.tags,2))
    return geometry
  }
}

const surfaceVaryings=`
  varying vec3 stockP,stockAxis;
  varying vec4 stockFace;
`

export function machinedAlloy(m:MeshStandardMaterial,fields:Texture,night:{value:number},cabin=false) {
  m.customProgramCacheKey=()=>cabin?'cabin-metalwork':'airframe-metalwork'
  m.onBeforeCompile=shader=>{
    shader.uniforms.tCast={value:fields}
    shader.uniforms.uDusk=night
    shader.vertexShader='attribute vec2 stock;\n'+surfaceVaryings+shader.vertexShader
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        stockP=position;
        stockAxis=vec3(.86,0.,-.51);
        stockFace=vec4(uv,stock);
        #ifdef USE_INSTANCING
          // Instance translation breaks repetition without sliding the finish
          // when a grid fin turns about its bearing.
          stockP+=instanceMatrix[3].xyz;
          stockAxis=mat3(instanceMatrix)*stockAxis;
        #endif
        stockAxis=normalize(normalMatrix*stockAxis);`)
    shader.fragmentShader=surfaceVaryings+'uniform sampler2D tCast; uniform float uDusk;\n'+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        vec2 face=stockFace.xy;
        float style=floor(stockFace.w+.5);
        bool shaft=stockFace.z>1.5;
        bool forged=style==${Surface.Forge}.;
        bool fabric=style==${Surface.Fabric}.;
        bool painted=style==${Surface.Paint}.;
        bool optical=style==${Surface.Lens}.||style==${Surface.Window}.;
        float polish=smoothstep(.045,.54,diffuseColor.g);
        // Estimate the world width of a pixel and fade subpixel scuffs.
        float pitch=max(1.e-5,.62*length(fwidth(stockP)));
        vec2 clearance=min(face,1.-face)/max(fwidth(face),vec2(1.e-6));
        float inset=(shaft?clearance.y:min(clearance.x,clearance.y))*pitch;
        float edge=stockFace.z>.5?(1.-smoothstep(.0006,.003+pitch,inset))*min(1.,.004/pitch):0.;
        vec2 coatingUV=vec2(stockP.x-.68*stockP.z,stockP.y+.23*stockP.z+.19*stockP.x);
        vec4 tooth=texture2D(tCast,coatingUV*2.72)-.5;
        vec4 grain=texture2D(tCast,coatingUV*vec2(.41,5.7))-.5;
        // Narrow circumferential tool marks at the ends of machined collars.
        float turn=shaft?1.-smoothstep(.003,.064,inset):0.;
        float wipe=edge*smoothstep(-.45,.23,tooth.g+.37*tooth.r);
        float nick=smoothstep(.19,.34,grain.b*.61+tooth.g*.7)*edge;
        float finishR=mix(.49,.23,polish)+.09*grain.b;
        float finishM=mix(.51,.87,polish);
        if(forged){
          finishR=.59+.16*tooth.r;
          finishM=.57;
          diffuseColor.rgb*=1.+.21*tooth.r;
        }
        if(painted||fabric||style==${Surface.Seal}.){
          finishM=fabric?.015:.074;
          finishR=painted?.39:fabric?.78:.68;
          turn=0.;
          wipe*=painted?.19:0.;
          nick*=painted?1.:0.;
        }
        if(optical){
          finishM=.39;
          finishR=.115;
        }
        float burnish=clamp(.65*wipe+.63*nick+.37*turn,0.,1.);
        diffuseColor.rgb*=1.+.091*tooth.r+.049*grain.r;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.54,.58,.6),nick*.59+wipe*.16);
        roughnessFactor=clamp(mix(finishR,.18,burnish),.1,.86);`)
      .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
        metalnessFactor=mix(finishM,.91,burnish);`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        // Slopes in the local tangent plane stay fixed on a moving vehicle.
        vec3 back=cross(normal,stockAxis);
        vec3 across=cross(back,normal);
        float relief=optical?.001:forged?.051:fabric?.063:.019;
        normal=normalize(normal+relief*(across*tooth.a+back*(grain.b+tooth.r*.56)));`)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        ${cabin?`
        // The floor and shell occlude most of the sky. Approximate the
        // overhead strip lighting on white suits and painted rails.
        totalEmissiveRadiance+=diffuseColor.rgb*vec3(.047,.055,.068)*(1.-finishM);`:`
        if(style==${Surface.Guide}.)totalEmissiveRadiance+=vec3(.41,1.52,1.16)*(.47+uDusk);
        if(style==${Surface.Window}.){
          // Closed exterior panes share this batch while the cabin sleeps.
          float footing=1.-smoothstep(.03,.34,face.y);
          float ceiling=smoothstep(.73,.99,face.y);
          float transom=.75+.25*cos(37.6991*face.x);
          totalEmissiveRadiance+=vec3(.27,.56,.78)*uDusk*transom*(.075+.16*footing+.34*ceiling);
        }`}`)
  }
}
