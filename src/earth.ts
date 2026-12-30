import { MathUtils, Matrix3, Vector3 } from 'three'
import { DEG } from './recovery'
import type { trackAt } from './track'

// WGS84 in km. The spacecraft remains in local metres. Transform viewing
// rays to Earth-fixed axes so even very low grazing rays meet the same datum
// as the archived ellipsoid heights.
export const equator=6378.137, polar=equator*(1-1/298.257223563)
const e2=1-(polar/equator)**2
export const lightDirection=new Vector3()
export const spaceLight=new Vector3() // high altitude blend, direct sunlight, lit ground
export function earthPosition(point:ReturnType<typeof trackAt>,out:Vector3,rotation=0){
  const lat=point.lat*DEG,lon=point.lon*DEG+rotation
  const c=Math.cos(lat),s=Math.sin(lat)
  const n=equator/Math.sqrt(1-e2*s*s),h=point.alt*.001
  return out.set((n+h)*c*Math.cos(lon),(n+h)*c*Math.sin(lon),(n*(1-e2)+h)*s)
}
export function earthFrame(){
  const eye=new Vector3(),sun=new Vector3(),basis=new Matrix3(),localSun=new Vector3()
  const delta=new Vector3(),inverse=new Matrix3()
  function set(point:ReturnType<typeof trackAt>,t:number,relative:Vector3){
    const lat=point.lat*DEG,lon=point.lon*DEG
    const a=Math.cos(lon),b=Math.sin(lon),c=Math.cos(lat),s=Math.sin(lat)
    basis.set(-b,c*a,s*a, a,c*b,s*b, 0,s,-c)
    earthPosition(point,eye)
    eye.addScaledVector(delta.copy(relative).applyMatrix3(basis),.001)
    // NOAA fractional-year approximation for Flight 15's UTC epoch.
    const hour=22+47/60+36/3600+t/3600
    const y=2*Math.PI/365*(316+(hour-12)/24)
    const equation=229.18*(.000075+.001868*Math.cos(y)-.032077*Math.sin(y)-.014615*Math.cos(2*y)-.040849*Math.sin(2*y))
    const decl=.006918-.399912*Math.cos(y)+.070257*Math.sin(y)-.006758*Math.cos(2*y)+.000907*Math.sin(2*y)-.002697*Math.cos(3*y)+.00148*Math.sin(3*y)
    const sub=(180-hour*15-equation*.25)*DEG
    sun.set(Math.cos(decl)*Math.cos(sub),Math.cos(decl)*Math.sin(sub),Math.sin(decl))
    localSun.copy(sun).applyMatrix3(inverse.copy(basis).transpose())
    // The spacecraft stays illuminated long after the surface below turns
    // dark. Evaluate eclipse against the ellipsoid plus a thin tangent layer.
    const ex=eye.x/equator,ey=eye.y/equator,ez=eye.z/polar
    const sx=sun.x/equator,sy=sun.y/equator,sz=sun.z/polar
    const along=Math.max(0,-(ex*sx+ey*sy+ez*sz)/(sx*sx+sy*sy+sz*sz))
    const clearance=(Math.hypot(ex+along*sx,ey+along*sy,ez+along*sz)-1)*equator
    return along===0?1:MathUtils.smoothstep(clearance,0,32)
  }
  return {set,eye,sun,basis,localSun}
}

// Intersections, atmospheric path lengths and cloud heights are in km.
// The full-screen sky writes linear radiance; film.ts preserves its exposure.
export const planetShader=`
  uniform mat3 uBasis;
  uniform vec3 uEye,uSolar;
  uniform sampler2D uSurface,uCities;
  uniform float uMet,uSpace;
  const vec3 scaleZ=vec3(1.,1.,1.00336409);
  const float earthR=6378.137;
  vec2 geo(vec3 p){
    return .5+vec2(atan(p.y,p.x+1.e-10)*.15915494309,atan(p.z*1.0067395,length(p.xy))*.31830988618);
  }
  // Ray hit on a cloud shell, accounting for an observer below its summit.
  float layerAt(float b,float a,float c,float height){
    float delta=height*(2.*earthR+height)-c;
    float root=sqrt(max(0.,b*b+a*delta));
    return (delta>0.?-b+root:-b-root)/a;
  }
  vec3 starField(vec3 d){
    float rot=uMet*.00007292115;
    d.xy=mat2(cos(rot),sin(rot),-sin(rot),cos(rot))*d.xy;
    vec3 grid=d*375.;
    vec3 id=floor(grid);
    vec3 hash=fract(id*vec3(.1031,.103,.0973));
    hash+=dot(hash,hash.yzx+33.33);
    hash=fract((hash.xxy+hash.yzz)*hash.zyx);
    float k=fract(dot(hash,vec3(14.34,3.15,8.78)));
    float star=exp(-dot(fract(grid)-hash,fract(grid)-hash)*35.)*step(.9905,k);
    return star*mix(vec3(.21,.31,.47),vec3(.7,.62,.43),hash.z)*(.1+.9*pow(hash.x,6.));
  }
  // Elongated midlatitude fronts curl in opposite senses across the
  // equator. In the trades the same field breaks into rows of low cumulus.
  // Longitude spans four units. All texture phases meet at the dateline.
  vec3 cloudField(vec2 p,float lat,float marine,vec2 lightDir,bool shadow){
    float belt=smoothstep(.32,.63,abs(lat))*(1.-smoothstep(.81,.98,abs(lat)));
    // Large-scale weather advects in latitude bands. Do not apply the full
    // deformation gradient of a front to the much smaller cumulus cells.
    p+=vec2(.55,.16)+uMet*.000001*vec2(.54,-.12);
    vec2 synoptic=p+vec2(.026*sin(uMet*.000026)*(1.-2.*belt),0.);
    vec3 w=texture2D(uNoise,synoptic*vec2(.25,.5)).rgb-.5;
    float convergence=1.-smoothstep(.025,.235,abs(lat+.026+.31*w.g));
    vec2 q=synoptic+vec2(w.y*.053+w.x*.039,w.x*.059+w.z*.011);
    vec2 centre=fract(vec2(3.*q.x+q.y,3.6*q.y)-.13)-.5;
    float spin=belt*sign(lat)*(1.-smoothstep(0.,.235,dot(centre,centre)))*2.54;
    vec2 arc=mat2(cos(spin),-sin(spin),sin(spin),cos(spin))*centre-centre;
    q+=vec2((arc.x-arc.y/3.6)/3.,arc.y/3.6);
    vec3 base=texture2D(uNoise,q*vec2(1.,1.33)).rgb;
    vec2 gust=texture2D(uNoise,p*4.).rg-.5;
    vec2 r=mix(p,q,.067)+gust*.0054;
    float macro=.38*base.g+.21*base.b+.24*base.r+.17*w.x+.085;
    float moisture=.066*convergence+.047*belt+.027*marine-.033;
    float cell=texture2D(uNoise,r*13.).r;
    vec2 puff=vec2(49.*r.x+9.*r.y,73.*r.y-13.*r.x);
    vec3 cotton=texture2D(uNoise,puff).rgb;
    vec4 grain=texture2D(uNoise,r*237.);
    float bank=.51*macro+.26*cell+.15*cotton.r+.08*grain.r+moisture;
    float fine=shadow?0.:texture2D(uNoise,r*724.).b-.5;
    float depth=smoothstep(.461,.617,bank+.052*(grain.b-.5)+.038*fine+.014*(grain.a-.5));
    float cells=smoothstep(.49,.62,.43*cell+.35*cotton.r+.22*grain.r)*smoothstep(.34,.52,macro);
    float cover=min(1.,depth+(.22+.36*marine)*cells);
    if(shadow)return vec3(cover,0.,0.);
    // A second sample 1–2 km up-sun shades the sides of the cloud turrets.
    float lee=cotton.r-texture2D(uNoise,puff+.009*lightDir).r;
    float relief=.91+.37*(cotton.r-.5)+.26*(grain.b-.5)+.21*fine+.59*lee;
    return vec3(cover,relief,macro);
  }
  vec3 cloudsAt(vec3 hit,float marine,bool shadow){
    vec3 n=normalize(hit);
    vec3 east=normalize(vec3(-n.y,n.x,.000001));
    vec2 sun=vec2(dot(east,uSolar),dot(cross(n,east),uSolar));
    float cap=smoothstep(.74,.91,abs(n.z));
    vec3 low=vec3(0.);
    if(cap<1.)low=cloudField(geo(hit)*vec2(4.,2.),n.z,marine,sun,shadow);
    if(cap==0.)return low;
    vec3 high=cloudField(n.xy*.72+sign(n.z)*.23,n.z,marine,uSolar.xy,shadow);
    return mix(low,high,cap);
  }
  // Thin ice clouds ride a faster, higher wind. Their own shell gives them
  // parallax over the lower deck, especially near the limb.
  float cirrusAt(vec3 hit){
    // Use local meridians in the jet stream. A cylindrical projection
    // avoids compressing a whole cloud bank into a stripe near the equator.
    vec2 p=geo(hit)*vec2(6.,3.);
    p.x-=uMet*.0000027;
    vec2 jet=texture2D(uNoise,p).rg-.5;
    vec2 streak=vec2(5.*p.x+2.*p.y,2.*p.x+14.*p.y+.64*jet.x);
    vec2 edges=texture2D(uNoise,p*13.).rg-.5;
    float veil=texture2D(uNoise,streak+.061*edges).r+.16*edges.y;
    return smoothstep(.44,.72,veil)*smoothstep(-.09,.26,jet.y)*(1.-smoothstep(.88,.96,abs(normalize(hit).z)));
  }
  // Add subpixel-scale relief only as surface shading. The terrain height
  // readout is always sampled from the archived geographic grids.
  float ridges(vec2 uv){
    vec2 wind=texture2D(uNoise,uv*.25).rg-.5;
    // Both octaves complete whole repeats around 192 longitude units.
    vec2 q=mat2(130./192.,65./192.,-.23,1.15)*uv+wind*.046;
    vec3 h=texture2D(uNoise,q).rgb;
    vec3 l=texture2D(uNoise,3.4*q+wind*.013).rgb;
    float fold=h.r+.16*(h.b-.5)+.28*(l.r-.5);
    return 1.-abs(fold-.49)*2.;
  }
  vec3 groundAt(vec3 hit,vec3 d,out float marine,out vec3 lights){
    vec2 uv=geo(hit);
    vec3 n=normalize(hit*vec3(1.,1.,1.0067395));
    float mu=dot(n,uSolar);
    float light=smoothstep(-.081,.11,mu);
    // Ground albedo, coastline and night radiance share the same projection.
    vec2 detail=uv*vec2(192.,96.);
    float cap=smoothstep(.79,.95,abs(n.z));
    vec3 field=texture2D(uNoise,detail*.0625).rgb;
    vec3 patternField=texture2D(uNoise,detail).rgb;
    vec3 grit=texture2D(uNoise,detail*6.).rgb;
    if(cap>0.){
      vec3 ice=texture2D(uNoise,n.xy*12.).rgb;
      field=mix(field,ice,cap);
      patternField=mix(patternField,ice,cap);
      grit=mix(grit,ice,cap);
    }
    vec2 coast=uv+.00027*(patternField.rg-.5)+.00008*(grit.rb-.5);
    // Unwrap the longitude gradient so a dateline crossing cannot select
    // the entire planet's average albedo or light level for a single pixel.
    vec2 dx=dFdx(uv),dy=dFdy(uv);
    dx.x-=round(dx.x);dy.x-=round(dy.x);
    vec4 surface=textureGrad(uSurface,coast,dx,dy);
    float land=smoothstep(.32,.67,surface.a);
    float shelf=textureGrad(uSurface,uv,8.*dx,8.*dy).a;
    marine=1.-shelf;
    vec3 rock=pow(max(surface.rgb,vec3(.07)),vec3(2.04));
    rock=rock*vec3(.95,1.06,.89)+vec3(.026,.043,.032);
    rock*=.48+.48*field.r+.46*patternField.r+.28*grit.r+.11*grit.b;
    float nearDetail=(1.-cap)*(1.-smoothstep(1100.,4200.,length(uEye-hit)));
    if(nearDetail>.001&&land>.05){
      vec3 east=normalize(vec3(-n.y,n.x,.000001));
      vec2 sunDir=vec2(dot(east,uSolar),dot(cross(n,east),uSolar));
      vec2 landscape=detail;
      float ridge=ridges(landscape);
      float facing=clamp(7.5*(ridge-ridges(landscape+.0037*sunDir)),-.71,.88);
      float detailGain=1.+.51*facing+.46*(ridge-.8)+.24*(grit.b-.5);
      rock*=mix(1.,detailGain,nearDetail);
    }
    vec3 water=mix(vec3(.004,.022,.075),vec3(.011,.084,.162),field.r);
    water+=vec3(.013,.23,.21)*smoothstep(.035,.76,shelf)*(.39+field.g);
    float polarIce=smoothstep(.966,.993,abs(n.z)+.016*(field.r-.5));
    water=mix(water,vec3(.65,.8,.91)*(.5+.7*patternField.r),polarIce);
    float glint=max(0.,dot(reflect(d,n),uSolar));
    // Rough patches spread the same specular energy over a wider area.
    float calm=smoothstep(.26,.75,field.g*.61+patternField.r*.39);
    float flash=pow(glint,156.)*.47+pow(glint,28.)*.095+
      pow(glint,420.+730.*calm)*(.45+1.71*calm);
    flash*=1.-polarIce;
    water+=flash*mix(vec3(1.53,.66,.23),vec3(1.,.95,.86),smoothstep(.04,.41,mu))*(.69+.61*patternField.b);
    vec3 sunlight=mix(vec3(1.,.44,.22),vec3(.99,1.,1.04),smoothstep(.01,.36,mu));
    vec3 ground=mix(water,rock,land)*sunlight*light*(.28+.89*sqrt(max(mu,0.)));
    float urban=textureGrad(uCities,uv,dx,dy).r;
    float blocks=texture2D(uNoise,detail*1.625).a;
    float towns=pow(urban,1.24)*(.036+.21*patternField.g+1.68*pow(grit.b,4.)+2.*pow(blocks,8.));
    vec3 city=mix(vec3(1.,.46,.12),vec3(1.,.85,.64),smoothstep(.45,.93,patternField.b));
    lights=city*towns*(1.-smoothstep(-.23,-.042,mu))*(.4+.6*land)*1.7;
    ground+=vec3(.0018,.0038,.010)*(.85+.7*land)*(1.-light);
    return ground;
  }
  vec3 earthView(vec3 local){
    vec3 d=normalize(uBasis*local);
    vec3 o=uEye*scaleZ,v=d*scaleZ;
    float a=dot(v,v),b=dot(o,v),c=dot(o,o)-earthR*earthR;
    float tangent=max(0.,-b/a);
    float minH=length(o+tangent*v)-earthR;
    float eyeHeight=length(o)-earthR;
    float nearT=max(0.,layerAt(b,a,c,0.));
    vec3 hit=uEye+d*nearT;
    // Tangent height rather than pixel distance keeps the atmosphere thin
    // at globe scale and resolves its separate layers from low orbit.
    vec3 limbN=normalize(hit*vec3(1.,1.,1.0067395));
    float sunHeight=dot(limbN,uSolar);
    float sunRay=clamp(dot(d,uSolar),-1.,1.);
    float day=smoothstep(-.095,.10,sunHeight);
    float sunset=exp(-abs(sunHeight+.029)*14.);
    float forward=smoothstep(-.1,.98,sunRay);
    float gold=sunset*(.09+.91*forward);
    float width=max(.35,.58*fwidth(minH));
    // Solar angular radius is about 0.266 degrees. Using chord length keeps
    // the edge well conditioned when the viewing ray is almost parallel.
    float chord=length(d-uSolar);
    float penumbra=clamp(.55*fwidth(chord),.000045,.0025);
    vec3 space=vec3(0.);
    if(minH>=-width){
      float dark=1.-smoothstep(-.46,.04,dot(normalize(uEye),uSolar));
      space=vec3(.00006,.00013,.00032)+starField(d)*(.005+.64*dark);
      if(minH<135.){
        float z=max(minH,0.);
        vec3 haze=vec3(.05,.23,.61)*exp(-z/12.)+vec3(.36,.62,.82)*exp(-z/4.4);
        haze+=vec3(.005,.044,.24)*exp(-z/19.);
        vec3 glow=haze*(.006+day+.13*sunset);
        // Sunset through the troposphere is amber. Shorter wavelengths
        // reappear above the aerosol layer and fade through cobalt to black.
        float warm=1.-smoothstep(8.,24.,z);
        glow*=1.-warm*min(.96,gold*1.65);
        float low=exp(-abs(z-8.)/5.6);
        float middle=exp(-abs(z-18.)/5.9);
        float blue=exp(-abs(z-29.)/10.);
        float breaks=1.;
        if(gold>.04&&b<0.&&minH<16.){
          vec3 edge=uEye+d*layerAt(b,a,c,16.);
          float towers=texture2D(uNoise,geo(edge)*vec2(36.,18.)).r;
          breaks=mix(.53,1.,smoothstep(1.,6.,z-12.*(towers-.32)));
        }
        glow+=gold*(vec3(2.43,.65,.047)*low*breaks+
            vec3(.56,.36,.29)*middle+vec3(.019,.079,.291)*blue);
        // Sodium emissions near 87 km and atomic oxygen near 98 km, only
        // visible against the dark limb. Widen unresolved layers conservatively.
        float sodium=exp(-abs(z-87.)/max(4.3,width));
        float oxygen=exp(-abs(z-98.)/max(4.9,width));
        glow+=(vec3(.008,.0032,.0009)*sodium+vec3(.0015,.009,.004)*oxygen)*
          (1.-day)*smoothstep(94.,115.,eyeHeight)*min(1.,5./width);
        float optical=1./(1.+max(0.,b/earthR)*26.);
        space+=glow*optical*(1.-smoothstep(108.,135.,minH));
      }
      float sunDisc=1.-smoothstep(.00465-penumbra,.00465+penumbra,chord);
      float solarFade=b>0.?1.:smoothstep(-2.,19.,minH);
      vec3 sunRGB=mix(vec3(1.62,.47,.091),vec3(1.,.95,.86),smoothstep(5.,45.,minH));
      space+=sunRGB*(sunDisc*19.+.00012/(1.00013-sunRay)+.006*pow(max(sunRay,0.),9.))*solarFade;
    }
    if(b>=0.||minH>width)return space;
    float mu=sunHeight;
    float lit=smoothstep(-.105,.09,mu);
    float path=clamp(max(nearT/max(eyeHeight,1.),1./max(.095,-dot(limbN,d))),1.,80.);
    float marine;
    vec3 lights;
    vec3 col=groundAt(hit,d,marine,lights);
    float height=min(4.6,eyeHeight*.76);
    vec3 cloudHit=uEye+d*layerAt(b,a,c,height);
    vec3 vapor=cloudsAt(cloudHit,marine,false);
    vec3 top=uEye+d*layerAt(b,a,c,min(11.,eyeHeight*.94));
    float ice=cirrusAt(top)*(.38+.62*smoothstep(.36,.59,vapor.z));
    if(mu>-.025){
      // Intersect the solar ray with the same shell. Grazing light casts
      // long shadows without the singularity of a flat-plane projection.
      float bSun=dot(hit*scaleZ,uSolar*scaleZ);
      float reach=layerAt(bSun,dot(uSolar*scaleZ,uSolar*scaleZ),0.,height);
      float shade=cloudsAt(hit+uSolar*reach,marine,true).x;
      col*=1.-.67*shade*smoothstep(-.025,.095,mu);
    }
    float cloudSun=dot(normalize(cloudHit),uSolar);
    float highLight=smoothstep(-.102,.045,cloudSun);
    float direct=smoothstep(-.039,.058,cloudSun);
    vec3 beam=mix(vec3(1.36,.45,.101),vec3(.99,.98,.96),smoothstep(-.01,.22,cloudSun));
    vec3 cloud=mix(vec3(.008,.014,.028),vec3(.114,.171,.253),highLight);
    cloud+=beam*direct*(.22+.65*sqrt(max(0.,cloudSun)));
    col=mix(col,cloud*vapor.y,vapor.x);
    float highSun=dot(normalize(top),uSolar);
    vec3 silver=cloud+vec3(.45,.153,.035)*exp(-abs(highSun+.026)*41.);
    col=mix(col,silver,ice*.47);
    // City lights scatter into low cloud while the brightest cores disappear.
    col+=lights*(1.-.88*vapor.x)*(1.-.42*ice);
    float thick=(1.-exp(-.026*path*path))*.9;
    vec3 veil=mix(vec3(.002,.007,.018),vec3(.25,.47,.78),lit);
    veil+=vec3(.31,.128,.038)*sunset*(.23+gold);
    col=mix(col,veil,thick);
    col+=vec3(.007,.018,.048)*lit;
    return mix(col,space,smoothstep(-width,width,minH));
  }
`
