import { DoubleSide, MeshStandardMaterial, Texture, type Vector3 } from 'three'
import { lightDirection, spaceLight } from './earth'
import type { Vehicle } from './vehicle'

type Surface = 'booster' | 'ship' | 'flap'
type SkinState = Record<'night'|'skinHeat'|'heatTrace'|'frost',{value:number}>&{siteOrigin:{value:Vector3}}

/** Brushed plate, HAZ welds and the leeward/thermal-protection boundary all
 * share a position in vehicle space. They stay on the vehicle during staging. */
export function steelSkin(kind:Surface,textures:Record<string,Texture>,vehicle:Vehicle,stamp:Texture,state:SkinState) {
  const flap = kind === 'flap'
  const v4 = vehicle.id === 'V4'
  const tank = v4 && !flap
  const material = new MeshStandardMaterial({
    color: 0xbfc5cb, roughness: .25, metalness: .94, envMapIntensity: v4?1.35:1.3,
    vertexColors: flap,
  })
  material.name = '304L / ' + kind
  material.customProgramCacheKey = () => '304L:' + vehicle.id + ':' + kind
  material.onBeforeCompile = shader => {
    shader.uniforms.uGrain = { value: textures.metal }
    shader.uniforms.uWear = { value: textures.fields }
    shader.uniforms.uGantry = { value: textures.gantry }
    shader.uniforms.uApron = { value: textures.apron }
    shader.uniforms.uSun = { value:lightDirection }
    shader.uniforms.uSpaceLight = { value:spaceLight }
    shader.uniforms.uStamp = {value:stamp}
    shader.uniforms.uNight = state.night
    shader.uniforms.uSiteOrigin = state.siteOrigin
    shader.uniforms.uSkinHeat = state.skinHeat
    shader.uniforms.uFrost = state.frost
    shader.uniforms.uFinish = { value:textures.finish }
    shader.uniforms.uHeatTrace = state.heatTrace
    shader.vertexShader = 'varying vec3 vSkin,vAxis; varying float vFace;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSkin = position;
        vAxis=normalMatrix*${flap?'mat3(instanceMatrix)*':''}vec3(0.,1.,0.);
        // Only the white blade stock is tiled. Tinted catch hardware is bare metal.
        vFace = ${flap ? 'step(.999,color.r)*normal.z*(gl_InstanceID==0?1.:-1.)' : 'normal.z'};`)
    shader.fragmentShader = `
      uniform sampler2D uGrain, uWear, uGantry, uStamp, uApron, uFinish;
      uniform vec3 uSun,uSiteOrigin,uSpaceLight;
      uniform float uNight,uSkinHeat,uFrost,uHeatTrace;
      varying vec3 vSkin,vAxis;
      varying float vFace;
      // Use whole repeats around the cylinder. Explicit gradients prevent
      // the rear meridian of atan() from selecting the coarsest mip level.
      const float perimeter=28.27433388;
      vec2 sheetUV,sheetDx,sheetDy;
      vec4 sheet(sampler2D source,float turns,float perMetre){
        vec2 rate=vec2(turns/perimeter,perMetre);
        return textureGrad(source,sheetUV*rate,sheetDx*rate,sheetDy*rate);
      }
      float plateHash(vec2 p) {
        vec3 q = fract(p.xyx*vec3(.1031,.11369,.13787));
        q += dot(q,q.yzx + 19.19);
        return fract((q.x+q.y)*q.z);
      }
      float weldLine(float d, float halfW, float footprint) {
        return (1.0-smoothstep(halfW*.42, halfW + footprint, d))
             * min(1., 1.65*halfW/max(.0001,footprint));
      }
    ` + shader.fragmentShader
      .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>
        #include <shadowmask_pars_fragment>`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        vec2 skinUV = ${flap ? 'vSkin.xy' : 'vec2(atan(vSkin.x,vSkin.z)*4.5,vSkin.y)'};
        sheetUV=skinUV;
        sheetDx=dFdx(skinUV);
        sheetDy=dFdy(skinUV);
        sheetDx.x-=perimeter*round(sheetDx.x/perimeter);
        sheetDy.x-=perimeter*round(sheetDy.x/perimeter);
        vec2 pixelSize=abs(sheetDx)+abs(sheetDy);
        float height = skinUV.y;
        float ringNo = floor(height*.5);
        float along = skinUV.x + mod(ringNo,2.) * 2.35619449;
        float across = (fract(along/4.71238898 + .5)-.5)*4.71238898;
        float ay=min(.55,pixelSize.y*.72),ax=min(.55,pixelSize.x*.72);
        vec2 mf=sheet(uGrain,5.,.05).rg-.5;
        vec3 stain=sheet(uWear,4.,.037).rgb-.5;
        vec3 fleck=sheet(uWear,19.,.48).rgb-.5;
        vec3 vertical=sheet(uWear,11.,.022).rgb-.5;
        vec4 tool=sheet(uFinish,12.,1.93);
        vec4 detail=sheet(uFinish,33.,1.08);
        float hairline=(tool.r-.5)+.61*(detail.r-.5);
        float scratch=tool.g*(.53+fleck.b)+detail.g*.28;
        float seamDistance = mod(height+1.,2.)-1.;
        // Successive weld pools overlap along the rolled edge. Resolve the
        // scallops only in macro shots, retaining the bead at longer range.
        float overlap=(1.-smoothstep(.002,.011,ax))*
          cos(426.*skinUV.x+abs(seamDistance)*113.+stain.g*4.);
        seamDistance+=.0011*overlap+.003*(detail.b-.5);
        float join = weldLine(abs(seamDistance),.012,ay);
        float splice = weldLine(abs(across),.0085,ax);
        float bodyPanel = plateHash(vec2(mod(floor(along/4.71238898),6.),ringNo));
        float stripe = plateHash(vec2(3.,ringNo));
        float latheMarks=sheet(uWear,1.,1.95).b-.5;
        float weldHeat=exp(-abs(seamDistance)*7.)*(1.+stain.g*.7+fleck.g*.34);
        float drainage=(tool.a-.5)*.83+vertical.b*.65+stain.r*.63;
        float runoff=smoothstep(.13,.39,drainage);
        float drip = max(0.,stain.b*.62+stain.g*.28+fleck.g*.10);
        float pitting = smoothstep(.14,.26,drip+fleck.r*.34);
        float weldSkirt = exp(-abs(seamDistance)*14.);
        float oxide = ${kind === 'booster' ? '1.-smoothstep(2.6,7.5,height)' : '0.'};
        float mottled = clamp(.97 + mf.y*1.5 + hairline*.27 + (bodyPanel-.5)*.082 + (stripe-.5)*.11
                     + stain.r*.24 + fleck.r*.11 - drip*.29 - pitting*.11,.64,1.2);
        float shoulder = weldLine(abs(abs(seamDistance)-.016),.0035,ay);
        float halo=abs(seamDistance)*(.94+fleck.r*.37+stain.b*.19);
        float temper=smoothstep(.006,.022,halo)*(1.-smoothstep(.032,.073,halo));
        temper*=1.-smoothstep(.024,.129,ay);
        vec2 stampUV=vec2((across-.18)/.58,(seamDistance-.17)/.145);
        float stampMask=step(.73,bodyPanel)*step(0.,min(stampUV.x,stampUV.y))*step(max(stampUV.x,stampUV.y),1.);
        diffuseColor.rgb*=1.-stampMask*(1.-texture2D(uStamp,stampUV).r)*(.65+.41*stain.b);
        diffuseColor.rgb *= mottled*(1.-.26*join-.27*splice-.105*weldSkirt+.15*shoulder);
        diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.69,.72,.91),vec3(.97,.768,.58),
          smoothstep(.014,.046,halo)+.14*fleck.b),temper*(.73+.37*stain.b));
        diffuseColor.rgb+=vec3(.078,.083,.094)*scratch;
        diffuseColor.rgb*=1.+.059*latheMarks+.065*fleck.g-.18*runoff;
        diffuseColor.rgb *= 1.-vec3(.035,.067,.115)*weldHeat;
        diffuseColor.rgb *= 1.-vec3(.21,.30,.38)*max(0.,.35+fleck.g+.8*stain.b)*weldSkirt;
        float rainbow=smoothstep(-.21,.23,.56*vertical.g+.37*stain.b+.46*drainage+.36*sin(height*3.1));
        vec3 scaleTint=mix(vec3(.29,.26,.394),vec3(.63,.407,.238),rainbow);
        diffuseColor.rgb*=mix(vec3(1.),scaleTint*(.83+.24*mottled),oxide);
        roughnessFactor = clamp(.165 + mf.x*.14 + .077*bodyPanel + .27*join + .13*splice
          + .115*oxide + .068*runoff + .088*weldHeat + .09*vertical.r + .03*latheMarks - .055*shoulder
          + .12*hairline + .136*scratch + .029*overlap*join,.145,.65);
        float tile=0., bevel=0., batch=.5, channel=0., dimple=0., snow=0., resolve=0.;
        float microRelief=.00012*hairline-.00022*scratch;
        float borderShade=0.;
        vec2 facet=vec2(0.);
        vec2 hexOffset = vec2(0.);
        ${kind === 'booster' ? '' : `
        // Nearest point in either of two staggered triangular lattices.
        vec2 lattice = vec2(1.,1.73205081);
        vec2 tileUV = skinUV/.28;
        vec2 h0 = mod(tileUV + lattice*.5,lattice) - lattice*.5;
        vec2 h1 = mod(tileUV,lattice)-lattice*.5;
        hexOffset = dot(h0,h0)<dot(h1,h1) ? h0 : h1;
        vec2 cell = tileUV-hexOffset;
        float side = cos(cell.x * (.28/4.5));
        float edge = .5-max(abs(hexOffset.x), dot(abs(hexOffset),vec2(.5,.8660254)));
        batch = plateHash(floor(cell*2.+.15));
        ${flap?'tile=step(.38,vFace);':`
        float limit=${v4? '-.19*step(abs(height-56.5),.46)-1.1*smoothstep(64.,69.35,height)':
          '.20-.35*smoothstep(38.,44.,height)-.92*smoothstep(46.,51.2,height)-.24*step(abs(height-39.55),.52)'};
        tile=step(limit,side);
        // Fold both staggered rows onto the sawtooth perimeter. Its outer
        // lip casts a very short contact shadow on the bare sheet below.
        if(abs(side-limit)<.11){
          float column=.5*floor(acos(clamp(limit,-1.,1.))*(9./.28));
          float row=abs(fract(tileUV.y/lattice.y-column+.5)-.5);
          float gap=(abs(tileUV.x)-column-clamp(1.-3.*row,0.,.5))*.28;
          borderShade=(1.-tile)*(1.-smoothstep(.001,.032+ax,abs(gap)))*
            (1.-smoothstep(.012,.069,ax));
        }`}
        // The chamfer normal belongs to the nearest of six edges. The
        // recessed grout uses a narrower profile, so it stays visible inside it.
        vec2 oblique=vec2(.5,.8660254);
        facet=sign(hexOffset)*(abs(hexOffset.x)>dot(abs(hexOffset),oblique)?vec2(1.,0.):oblique);
        float aa=max(.0001,dot(abs(facet),vec2(ax,ay))/.28);
        resolve=1.-smoothstep(.095,.55,aa);
        float lip=max(0.,edge+.0055*fleck.g);
        channel=weldLine(lip,.0107,aa);
        bevel=(1.-smoothstep(.008,.033+aa,lip))*min(1.,.034/aa)*resolve;
        vec4 glazeSample=sheet(uWear,71.,2.51);
        vec3 glaze=glazeSample.rgb-.5;
        float grit=glazeSample.a-.5;
        // Staining stays on the shield margins as the tiles cool.
        float boundary=${flap?'1.-smoothstep(.03,.16,abs(vSkin.z))':
          v4?'1.-smoothstep(.01,.108,abs(side))':'1.-smoothstep(.01,.108,abs(side-.2))'};
        float trace=uHeatTrace*smoothstep(.08,.60,.27+drainage*.39+stain.g*.32+glaze.r*.4);
        float ash=trace*(.16+.72*boundary+.12*bevel);
        float recess=boundary*tile*(1.-smoothstep(.005,.07,lip))*resolve;
        dimple=(.5-lip)*resolve;
        float chalk=smoothstep(.155,.41,stain.r*.81+glaze.r*.35+vertical.r*.27);
        vec3 ceramic=${v4?'vec3(.008,.0095,.012)*(1.+.10*(batch-.5)*resolve)':
          'mix(vec3(.009,.011,.014),vec3(.019,.022,.027),mix(.5,batch,resolve))'};
        ${v4?'ceramic+=vec3(.42,.44,.47)*step(.9975,batch)*resolve;':''}
        ceramic*=1.+.28*stain.r+.42*glaze.r+.17*glaze.b+.31*grit;
        ceramic+=vec3(.016,.014,.011)*(chalk+.15*bevel);
        ceramic+=vec3(.005,.006,.008)*dimple;
        ceramic*=1.-.83*channel-.16*recess;
        ceramic=mix(ceramic,vec3(.108,.081,.063),ash*.47);
        diffuseColor.rgb*=1.-ash*.57;
        microRelief=mix(microRelief,.00037*(detail.b-.5)+.00016*grit,tile);
        diffuseColor.rgb=mix(diffuseColor.rgb,ceramic,tile);
        roughnessFactor=mix(roughnessFactor+.12*ash,.625+.136*(batch-.5)*resolve+.093*glaze.r+.17*channel-.12*bevel,tile);`}
        ${tank?`
        // Condensate follows each tank's bulkheads. Break up the retreating
        // edge during ascent without moving the ice over the fixed welds.
        vec4 ice=sheet(uFinish,7.,.224);
        float crystals=detail.b-.5;
        float iceNoise=.34*stain.b+.65*vertical.r+.29*fleck.r+.48*(ice.b-.5)+.29*crystals;
        float iceY=height+iceNoise*(1.06+3.*(1.-uFrost))+.26*drainage;
        float coldTank=smoothstep(5.94,6.88,iceY)*
          ${kind==='booster'?'(1.-smoothstep(39.35,40.12,iceY)+smoothstep(41.88,42.67,iceY)*(1.-smoothstep(71.23,72.05,iceY)))':
            '(1.-smoothstep(43.16,44.07,iceY))'};
        // Frost thins over the weld crowns. Condensate gathers on their
        // lower lips and streaks down the plate, breaking up the ice front.
        float under=exp(-abs(seamDistance)*3.6)*step(seamDistance,0.);
        float traceIce=drainage+.47*(ice.a-.5)+.31*crystals;
        float runnels=smoothstep(.09,.46,traceIce)*(.38+.62*under);
        float dryWeld=max(.90*join,.47*splice)+.22*weldSkirt;
        float coverage=1.09-.31*runnels+.36*iceNoise+.11*crystals-.086*stripe;
        float retreat=smoothstep(.0,.78,uFrost+iceNoise*.67-.09*runnels);
        snow=coldTank*(1.-tile)*saturate(coverage-dryWeld)*retreat*smoothstep(.0,.12,uFrost);
        vec3 rime=mix(vec3(.54,.647,.736),vec3(.89,.932,.952),
          saturate(.71+.56*iceNoise-.39*runnels+.43*crystals));
        diffuseColor.rgb=mix(diffuseColor.rgb,rime*(1.-.22*weldHeat-.18*runnels),snow);
        roughnessFactor=mix(roughnessFactor,.782+.124*crystals-.19*runnels,snow);
        microRelief+=snow*(.00062*crystals+.00132*(ice.b-.5)-.00065*runnels);`:''}
        diffuseColor.rgb*=1.-.58*borderShade;
      `)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        ${tank?'metalnessFactor=mix(metalnessFactor,.08,snow);':''}
        metalnessFactor = mix(metalnessFactor,.06,tile);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        ${tank?'totalEmissiveRadiance+=diffuseColor.rgb*vec3(.049,.076,.112)*snow*uNight;':''}
        ${kind==='booster'?'':`
        float edgeHeat=${flap?'1.-smoothstep(.035,.164,abs(vSkin.z))':v4?'smoothstep(53.,70.,height)':'smoothstep(35.,52.,height)'};
        float ceramicHeat=tile*(.095+.14*batch+.16*bevel+.13*stain.r)*${flap?'.39':'1.'};
        totalEmissiveRadiance+=vec3(1.,.058*uSkinHeat,.009)*uSkinHeat*uSkinHeat*(ceramicHeat+1.18*edgeHeat);`}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 axis=normalize(vAxis);
        vec3 tangent = cross(axis,normal);
        vec3 top=cross(normal,tangent);
        // Gentle dishing between ring welds and tighter local shrinkage near
        // each bead distort the reflected horizon without moving the mesh.
        float wave1=sin(skinUV.x*(14./4.5)+height*.25+stain.b*.84)*.006+
                    sin(skinUV.x*(44./4.5)-height*.62)*.0022;
        float wave2=sin(height*3.14159+mf.y+skinUV.x/4.5+stain.b*.7)*(.009+.007*bodyPanel);
        vec2 ripple=vec2(wave1,wave2)+mf*.135+stain.gb*.025+fleck.rg*.014;
        ripple.y+=.006*latheMarks+sign(seamDistance)*weldHeat*(.036+.028*stain.g);
        ripple.x+=vertical.r*.008+.005*(stripe-.5);
        ripple.y+=sign(seamDistance)*(.08*weldSkirt+.27*join-.046*shoulder);
        ripple.x+=sign(across)*splice*.19+join*.041*overlap;
        vec2 tileSlope=facet*bevel*.55+vec2(batch-.5,.5-batch)*.032*resolve
                      +fleck.rb*.031+hexOffset*dimple*.061;
        ripple=mix(ripple*(1.-.78*snow),tileSlope,tile);
        // Convert the height field in metres to a view-space surface gradient.
        vec3 dx=-dFdx(vViewPosition),dy=-dFdy(vViewPosition);
        vec3 rx=cross(dy,normal),ry=cross(normal,dx);
        float area=dot(dx,rx);
        vec3 relief=sign(area)*(rx*dFdx(microRelief)+ry*dFdy(microRelief))/max(1.e-10,abs(area));
        normal=normalize(normal+tangent*ripple.x+top*ripple.y-relief/(1.+3.*length(relief)));`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        // Replace incident specular radiance before the BRDF, preserving the
        // Fresnel response, direct sun, shadowing and local engine lights.
        mat3 toWorld=transpose(mat3(viewMatrix));
        vec3 origin=cameraPosition-uSiteOrigin-toWorld*vViewPosition;
        float onSite=1.-smoothstep(145.,450.,length(origin-vec3(0.,65.,0.)));
        if(tile<.5){
          vec3 ray=toWorld*reflect(-geometryViewDir,normal);
          float blur=material.roughness*material.roughness;
          float elevation=smoothstep(-.12-blur,.12+blur,ray.y);
          vec3 ambient=radiance;
          #ifndef USE_ENVMAP
            // Devices without float render targets cannot prefilter a sky.
            // Keep the steel reflective using the sky and soil hemispheres.
            ambient=mix(vec3(.231,.183,.136),vec3(.32,.51,.77),elevation);
            ambient+=vec3(.42,.44,.48)*exp(-abs(ray.y)*14.);
            ambient*=mix(vec3(1.),vec3(.115,.177,.285),uNight);
          #endif
          // From LEO the reflected sky is black above the local limb. The
          // polished plates catch an extended blue/white source below it.
          if(uSpaceLight.x>0.){
            float dip=sqrt(max(0.,origin.y*.000000314));
            float limb=ray.y+dip;
            float earth=1.-smoothstep(-.06-blur,.06+blur,limb);
            vec3 light=vec3(.026,.047,.083)+uSpaceLight.z*vec3(.21,.38,.64);
            vec3 edge=vec3(.34,.65,.94)*exp(-15.*abs(limb))*(.22+uSpaceLight.z);
            ambient=mix(ambient,light*earth+edge,uSpaceLight.x);
          }
          // Intersect the yard and the front elevation in metres. A rough
          // plate integrates a wider footprint the farther the image lies.
          float groundT=max(0.,origin.y)/max(.0001,-ray.y);
          vec2 yard=(origin.xz+ray.xz*groundT)*vec2(1.,-1.)/384.;
          float groundMask=(1.-smoothstep(.37,.49,max(abs(yard.x),abs(yard.y))))*step(.0,-ray.y);
          if(groundMask>0.){
            float level=clamp(log2(1.+groundT*blur*1.25),.1,6.);
            vec3 concrete=textureLod(uApron,yard+.5,level).rgb;
            ambient=mix(ambient,concrete,groundMask*.81);
          }
          // Elongated solar reflection of the rolled finish. Both the sun
          // and this lobe follow the longitudinal axis through pitch and roll.
          vec3 longAxis=toWorld*axis;
          vec3 rFlat=ray-longAxis*dot(ray,longAxis);
          vec3 sFlat=uSun-longAxis*dot(uSun,longAxis);
          float lat=length(rFlat)*length(sFlat);
          float alignment=saturate(dot(sFlat,rFlat)/max(lat,.0001));
          float visibility=getShadowMask();
          float polish=1./(.59+9.*blur);
          float core=pow(alignment,155.*polish)*polish;
          float flank=pow(alignment,6.5);
          float arc=exp(-1.56*pow2(dot(ray-uSun,longAxis)))*smoothstep(.1,.6,lat);
          vec3 skyTint=mix(vec3(.96,.819,.651),vec3(.753,.902,1.04),elevation);
          vec3 incident=ambient*(.51+.24*visibility);
          incident+=skyTint*(1.46*flank+5.2*core)*arc*visibility*mix(1.-uNight,uSpaceLight.y,uSpaceLight.x);
          // Cool perimeter banks and the amber backwash from below the mount
          // recede as the vehicle leaves the complex.
          vec2 az=ray.xz/max(.001,length(ray.xz));
          float bank=pow(saturate(dot(az,vec2(.836,.548))),8.);
          float spill=pow(saturate(dot(az,vec2(-.391,.920))),44.);
          float base=1.-smoothstep(17.,99.,origin.y);
          vec3 flood=vec3(.35,.48,.733)*(.11+bank*.69+.42*spill);
          flood+=vec3(1.,.447,.162)*bank*(.31+2.29*base);
          incident+=flood*(1.-abs(ray.y)*.73)*onSite*uNight;
          float distanceM=(origin.z+13.25)/max(.0001,-ray.z);
          vec2 hit=(origin.xy+ray.xy*distanceM)/vec2(28.,${v4?'190.':'150.'})+vec2(.5,0.);
          float clipTower=step(0.,distanceM)*step(0.,-ray.z)*(1.-smoothstep(.44,.5,abs(hit.x-.5)))
                          *(1.-smoothstep(.48,.5,abs(hit.y-.5)));
          if(clipTower>0.){
            float lod=clamp(log2(1.+distanceM*blur*5.1),.1,5.4);
            vec4 truss=textureLod(uGantry,hit,lod);
            // Mip filtering on a transparent black clear gives premultiplied
            // coverage. Never multiply the reflected RGB by alpha twice.
            incident+=clipTower*(truss.rgb-incident*truss.a)*.9;
          }
          radiance=mix(incident*(1.-.12*runoff),ambient,snow*.93)*(1.-.45*borderShade);
        }else{
          // Work lights skim the tiles, leaving expansion joints in shade.
          vec3 nWorld=toWorld*normal;
          float rake=pow(saturate(dot(nWorld,vec3(.776,.11,.621))),4.);
          float rim=pow(1.-saturate(dot(normal,geometryViewDir)),3.);
          radiance+=vec3(.38,.50,.74)*(.24+rake+.25*rim)*onSite*uNight;
          radiance*=1.-.78*channel;
        }`)
  }
  return material
}

export function engineFinish(textures:Record<string,Texture>, night:{value:number},
  ignition: Record<'firing'|'heat'|'elapsed'|'upperBurn',{value:number}>, vehicle:Vehicle) {
  const v4=vehicle.id==='V4'
  const mat = new MeshStandardMaterial({
    vertexColors:true, metalness:v4?.91:.85, roughness:.31, side:DoubleSide, envMapIntensity:1.1,
  })
  mat.name='Raptor · nickel jacket, copper liner and machined steel'
  mat.customProgramCacheKey=()=>'raptor-alloy:'+vehicle.id
  mat.onBeforeCompile=shader=>{
    shader.uniforms.uWear={value:textures.fields}
    shader.uniforms.uBrushed={value:textures.metal}
    shader.uniforms.uFinish={value:textures.finish}
    shader.uniforms.uNight=night
    shader.uniforms.uIgnited=ignition.firing
    shader.uniforms.uHeat=ignition.heat
    shader.uniforms.uBurnTime=ignition.elapsed
    shader.uniforms.uUpperBurn=ignition.upperBurn
    const shared=`
      varying vec4 vMotor;
      varying vec3 vMotorAxis;
      varying vec2 vAzimuth;
      varying float vSerial;
      varying float vNozzle;
    `
    shader.vertexShader='attribute vec4 motor;\n'+shared+shader.vertexShader
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vMotor = motor;
        vSerial = float(gl_InstanceID) * .61803399;
        vNozzle = motor.w>=10. ? -1.-float(gl_InstanceID)-3.*step(20.,motor.w) : float(gl_InstanceID);
        vMotorAxis = normalize(normalMatrix*mat3(instanceMatrix)*vec3(0.,1.,0.));
        vAzimuth = (mat3(modelMatrix) * mat3(instanceMatrix) * vec3(motor.x,0.,motor.z)).xz;`)
    shader.fragmentShader=shared+`
      uniform float uNight, uIgnited, uHeat, uBurnTime, uUpperBurn;
      uniform sampler2D uWear, uBrushed, uFinish;
    `+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        float typeId = mod(vMotor.w+.001,10.);
        float isBore = 1.-step(.5,abs(typeId-2.));
        float isBell = step(.5,typeId) * (1.-step(2.5,typeId));
        float isLip = 1.-step(.5,abs(typeId-3.));
        float isBand = 1.-step(.5,abs(typeId-4.));
        float isHead = 1.-step(.5,abs(typeId-5.));
        float axial = vMotor.y;
        float phi = atan(vMotor.x,vMotor.z+1.e-7);
        float sector = phi * .159154943;
        vec2 wallUV = vec2(sector*2.+vSerial,axial*.72+.27*vSerial);
        vec3 patina = texture2D(uWear,wallUV).rgb-.5;
        vec3 grain = texture2D(uWear,wallUV*vec2(3.,5.3)).rgb-.5;
        vec2 brush = texture2D(uBrushed,wallUV*vec2(4.,1.)).rg-.5;
        float streak = clamp(.97+.34*patina.g+.24*grain.r+.15*patina.b+.97*brush.x,.68,1.34);
        vec2 heatUV=vec2(sector*6.-vSerial,axial*.87+.17*vSerial);
        vec3 soot=texture2D(uWear,heatUV).rgb-.5;
        float sootTrail=smoothstep(.56,.85,.41+soot.b*.49+patina.r*.46+soot.g*.3);
        float scorched=smoothstep(.27,.55,patina.b+grain.g*.37+soot.r*.37);
        // Angular anti-aliasing fades the narrow channels at a distance.
        float footprint = fwidth(phi);
        float closeUp=1.-smoothstep(.018,.061,footprint);
        // Bands are turned across the bell. The copper liner acquires
        // lengthwise streaks; pump castings use their own local coordinates.
        float bellHeight=mix(1.61,${v4?'2.44':'2.08'},step(20.,vMotor.w));
        float metres=axial*bellHeight;
        vec2 wrap=vec2(sector*8.+vSerial,metres*2.1);
        vec2 castingUV=vMotor.xz*vec2(3.4,1.28)+vec2(.32,1.76)*metres;
        vec4 temper=texture2D(uFinish,mix(castingUV,wrap,step(.5,typeId)));
        float turning=(temper.r-.5)*(.65+.35*isBand);
        float drawMarks=temper.a-.5;
        float cutting=temper.g*(.55+.45*grain.b);
        float pores=(temper.b-.5)*(1.-step(.5,typeId));
        float phase = phi*${v4?'180.':'156.'}+.18*sin(5.6*axial)+.08*patina.g;
        float resolve = 1.-smoothstep(.007,.048,footprint);
        float groove = pow(max(0.,cos(phase)),4.) * resolve;
        float jacketAO = 1.-.28*groove;
        float edgeTemp=metres+.068*patina.r+.057*patina.b+.019*grain.g+.028*drawMarks;
        float oxide=1.-smoothstep(.175,.40,edgeTemp);
        vec3 film=mix(vec3(.63,.375,.277),vec3(.40,.41,.698),smoothstep(.025,.102,edgeTemp));
        film=mix(film,vec3(.99,.607,.272),smoothstep(.118,.237,edgeTemp));
        diffuseColor.rgb*=streak*mix(vec3(1.),film,oxide*isBell*.87);
        diffuseColor.rgb *= mix(1.,jacketAO,isBell)*(1.-.28*sootTrail-.22*scorched);
        diffuseColor.rgb*=1.+.18*grain.g-.11*patina.b+soot.r*.175+.37*pores
          +.21*turning+.24*drawMarks+.28*cutting;
        roughnessFactor=clamp(.30 + .11*isBore + .09*grain.g + .12*patina.r
          +.072*turning+.18*pores+.18*cutting+.095*oxide*isBell
          +.09*groove*isBell-.13*isLip-.07*isBand,.13,.58);`)
      .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
        metalnessFactor=mix(metalnessFactor,.96,isLip);
        metalnessFactor=mix(metalnessFactor,.78,isBore);`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 transverse=cross(vMotorAxis,normal);
        float milling=sin(phase)*resolve*.139+.021*grain.b;
        normal=normalize(normal+transverse*(milling*isBell+.31*brush.x+.043*drawMarks)
          +grain.bgr*(.017+pores*.14)
          +vMotorAxis*(.015*patina.r+closeUp*(.061*turning+.046*cutting)));`)
      .replace('#include <opaque_fragment>',`
        // Long, mismatched reflections of pad openings and work lights.
        // Sleeve occlusion attenuates the environment all the way to the throat.
        vec2 az = vAzimuth / max(.00001,length(vAzimuth));
        float key = max(0.,dot(az,vec2(.857,.514)));
        float back = max(0.,dot(az,vec2(-.954,-.299)));
        float edge = max(0.,dot(az,vec2(-.14,.99)));
        float fill = .46*pow(key,6.)+.34*pow(back,18.)+.25*pow(edge,42.);
        float glint = 1.43*pow(key,74.)+.86*pow(back,130.)+.55*pow(edge,110.);
        vec3 daylight=mix(vec3(1.,.95,.86),vec3(.56,.69,.95),uNight);
        vec3 tungsten=mix(vec3(.93,.67,.44),vec3(1.,.41,.15),uNight);
        vec3 lightBank=daylight*(.095+fill+glint)+tungsten*.16*pow(back,4.);
        vec3 directGlow = max(vec3(0.), outgoingLight-vec3(1.3));
        vec3 direction=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
        float rimKey=pow(max(0.,dot(direction,normalize(vec3(.82,-.36,.44)))),35.);
        float streakKey=pow(abs(dot(normalize(direction.xz),vec2(.612,.791))),44.);
        float ceiling=.55+.45*smoothstep(-.04,.94,-direction.y);
        float neckShadow=mix(1.,.52,smoothstep(.75,1.82,axial));
        float oil=.7+.3*sin(phi*4.+axial*6.+21.*vSerial+3.*patina.r);
        vec3 spot=daylight*(.27+oil*.71)*(rimKey+streakKey*.61)+tungsten*.037;
        vec3 surface=outgoingLight*.56 + (.53*lightBank+spot)*diffuseColor.rgb;
        surface*=ceiling*neckShadow;
        surface+=max(vec3(0.),outgoingLight-vec3(.77))*.42;
        surface*=mix(1.,.66+.34*smoothstep(.64,.98,axial),isBell);
        surface=mix(surface,outgoingLight*.59+lightBank*(.87+.28*patina.g)
          +.096*tungsten,isLip);
        surface+=isBand*(lightBank*.21+spot*.5);
        surface*=1.-.23*sootTrail+.17*turning+.18*pores+.11*drawMarks;
        surface+=cutting*closeUp*(.024+.095*glint)*daylight;
        float cavity = exp(-2.19*axial)*(1.-smoothstep(.48,1.045,axial));
        float pass=metres*3.45+.24;
        float seam=(1.-smoothstep(.003,.012+fwidth(pass),abs(fract(pass)-.5)))*closeUp;
        float toolMarks=1.-.29*groove-.26*seam+.043*cos(phi*44.+grain.g)
          +.17*turning+.29*drawMarks-.27*sootTrail;
        vec3 heat=mix(vec3(.66,.64,.79),vec3(.94,.54,.28),smoothstep(.03,.26,edgeTemp));
        vec3 patinated = mix(heat,vec3(.25,.34,.43),smoothstep(.24,.57,edgeTemp));
        vec3 lining = ((.078+.09*fill+glint*.112)*patinated+outgoingLight*.119
            + vec3(.041,.064,.091)*pow(edge,6.)) * cavity*streak*toolMarks;
        lining += directGlow*.24*cavity;
        surface=mix(surface,lining,isBore);
        surface=mix(surface,vec3(.0018,.0015,.0014),isHead);
        float upper=vNozzle<0.?1.:0.;
        float activeJet=mix(step(vNozzle+.5,uIgnited),step(-vNozzle-.5,uUpperBurn),upper);
        float residualHeat=mix(uHeat,activeJet,upper);
        float flicker=.91+.084*sin(vSerial*18.+uBurnTime*114.);
        float incandescent=flicker*activeJet*(isHead+isBore)*(.42+axial*4.);
        surface+=incandescent*mix(vec3(.56,1.1,2.47),vec3(3.3,2.6,1.54),smoothstep(.0,.54,axial));
        surface+=residualHeat*vec3(.71,.138,.035)*(isLip+.57*isBell)*(.42+.58*streak);
        outgoingLight=surface;
        #include <opaque_fragment>`)
  }
  return mat
}
