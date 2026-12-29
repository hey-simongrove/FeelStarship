import { DoubleSide, MeshStandardMaterial, Texture } from 'three'
import { sunDirection } from './environment'

type Surface = 'booster' | 'ship' | 'flap'

/** Brushed plate, HAZ welds and the leeward/thermal-protection boundary all
 * share a position in vehicle space. They stay on the vehicle during staging. */
export function steelSkin(kind: Surface, grain: Texture, wear: Texture, night: { value: number }, gantry: Texture,
  stamp: Texture, apron: Texture, skinHeat:{value:number}) {
  const flap = kind === 'flap'
  const material = new MeshStandardMaterial({
    color: 0xbfc5cb, roughness: .25, metalness: .94, envMapIntensity: 1.3,
    vertexColors: flap,
  })
  material.name = '304L / ' + kind
  material.customProgramCacheKey = () => '304L:' + kind
  material.onBeforeCompile = shader => {
    shader.uniforms.uGrain = { value: grain }
    shader.uniforms.uWear = { value: wear }
    shader.uniforms.uGantry = { value: gantry }
    shader.uniforms.uApron = { value: apron }
    shader.uniforms.uSun = { value: sunDirection }
    shader.uniforms.uStamp = {value:stamp}
    shader.uniforms.uNight = night
    shader.uniforms.uSkinHeat = skinHeat
    shader.vertexShader = 'varying vec3 vSkin; varying float vFace;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSkin = position;
        // Only the white blade stock is tiled. Tinted catch hardware is bare metal.
        vFace = ${flap ? 'step(.999,color.r)*normal.z*(gl_InstanceID==0?1.:-1.)' : 'normal.z'};`)
    shader.fragmentShader = `
      uniform mat3 normalMatrix; uniform sampler2D uGrain, uWear, uGantry, uStamp, uApron;
      uniform vec3 uSun;
      uniform float uNight,uSkinHeat;
      varying vec3 vSkin;
      varying float vFace;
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
        float height = skinUV.y;
        float ringNo = floor(height*.5);
        float along = skinUV.x + mod(ringNo,2.) * 2.35619449;
        float across = (fract(along/4.71238898 + .5)-.5)*4.71238898;
        float ay = min(.55, fwidth(height)*.72);
        float ax = min(.55, fwidth(skinUV.x)*.72);
        float seamDistance = mod(height+1.,2.)-1.;
        // Successive weld pools overlap along the rolled edge. Resolve the
        // scallops only in macro shots, retaining the bead at longer range.
        float overlap = (1.-smoothstep(.002,.011,ax))*cos(426.*skinUV.x+abs(seamDistance)*113.);
        seamDistance += .0011*overlap;
        float join = weldLine(abs(seamDistance),.012,ay);
        float splice = weldLine(abs(across),.0085,ax);
        float bodyPanel = plateHash(vec2(mod(floor(along/4.71238898),6.),ringNo));
        float stripe = plateHash(vec2(3.,ringNo));
        vec2 mf = texture2D(uGrain,skinUV * vec2(.16,.05)).rg-.5;
        vec2 scratch = texture2D(uGrain,skinUV * vec2(.82,.45)).rg-.5;
        vec3 stain = texture2D(uWear,skinUV * vec2(.128,.031)).rgb-.5;
        vec3 fleck = texture2D(uWear,skinUV * vec2(.67,.48)).rgb-.5;
        vec3 vertical = texture2D(uWear,skinUV*vec2(.376,.022)).rgb-.5;
        float latheMarks=texture2D(uWear,skinUV*vec2(.044,1.95)).b-.5;
        float weldHeat=exp(-abs(seamDistance)*7.)*(1.+stain.g*.7+fleck.g*.34);
        float runoff=smoothstep(.17,.42,vertical.b+stain.r*.71+fleck.g*.27);
        float drip = max(0.,stain.b*.62+stain.g*.28+fleck.g*.10);
        float pitting = smoothstep(.14,.26,drip+fleck.r*.34);
        float weldSkirt = exp(-abs(seamDistance)*14.);
        float oxide = ${kind === 'booster' ? '1.-smoothstep(2.6,7.5,height)' : '0.'};
        float mottled = clamp(.97 + mf.y*1.5 + scratch.x*1.65 + (bodyPanel-.5)*.091 + (stripe-.5)*.084
                     + stain.r*.24 + fleck.r*.11 - drip*.29 - pitting*.11,.64,1.2);
        float shoulder = weldLine(abs(abs(seamDistance)-.016),.0035,ay);
        float temper = smoothstep(.006,.025,abs(seamDistance))*(1.-smoothstep(.027,.076,abs(seamDistance)));
        vec2 stampUV=vec2((across-.18)/.58,(seamDistance-.17)/.145);
        float stampMask=step(.73,bodyPanel)*step(0.,min(stampUV.x,stampUV.y))*step(max(stampUV.x,stampUV.y),1.);
        diffuseColor.rgb*=1.-stampMask*(1.-texture2D(uStamp,stampUV).r)*(.65+.41*stain.b);
        diffuseColor.rgb *= mottled*(1.-.26*join-.27*splice-.105*weldSkirt+.15*shoulder);
        diffuseColor.rgb *= 1.-mix(vec3(.15,.135,.043),vec3(.021,.116,.21),.5+stain.g)*temper;
        diffuseColor.rgb *= 1.+.15*latheMarks+.065*fleck.g-.17*runoff;
        diffuseColor.rgb *= 1.-vec3(.035,.067,.115)*weldHeat;
        diffuseColor.rgb *= 1.-vec3(.21,.30,.38)*max(0.,.35+fleck.g+.8*stain.b)*weldSkirt;
        diffuseColor.rgb *= mix(vec3(1.),mix(vec3(.32,.24,.28),vec3(.56,.38,.25),mottled*.5),oxide);
        roughnessFactor = clamp(.165 + mf.x*.14 + .077*bodyPanel + .27*join + .13*splice
          + .115*oxide + .068*runoff + .088*weldHeat + .09*vertical.r + .036*latheMarks - .055*shoulder,.145,.64);
        float tile = 0., bevel = 0., batch = .5;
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
        tile = ${flap ? 'step(.38,vFace)' :
          'step(.20 - .35*smoothstep(38.,44.,height) - .92*smoothstep(46.,51.2,height) - .24*step(abs(height-39.55),.52),side)'};
        // The chamfer normal belongs to the nearest of six edges. The
        // recessed grout uses a narrower profile, so it stays visible inside it.
        vec2 oblique=vec2(.5,.8660254);
        facet=sign(hexOffset)*(abs(hexOffset.x)>dot(abs(hexOffset),oblique)?vec2(1.,0.):oblique);
        float aa=max(.0001,dot(abs(facet),vec2(ax,ay))/.28);
        float resolve=1.-smoothstep(.095,.55,aa);
        float lip=max(0.,edge+.0055*fleck.g);
        float channel=weldLine(lip,.0095,aa);
        bevel=(1.-smoothstep(.008,.033+aa,lip))*min(1.,.034/aa)*resolve;
        vec3 glaze=texture2D(uWear,skinUV*2.51).rgb-.5;
        float grit=texture2D(uWear,skinUV*1.64).a-.5;
        float chalk=smoothstep(.155,.41,stain.r*.81+glaze.r*.35+vertical.r*.27);
        vec3 ceramic=mix(vec3(.009,.011,.014),vec3(.019,.022,.027),mix(.5,batch,resolve));
        ceramic*=1.+.28*stain.r+.42*glaze.r+.17*glaze.b+.31*grit;
        ceramic+=vec3(.016,.014,.011)*(chalk+.15*bevel);
        ceramic*=1.-.90*channel;
        diffuseColor.rgb=mix(diffuseColor.rgb,ceramic,tile);
        roughnessFactor=mix(roughnessFactor,.59+.13*batch+.11*glaze.r+.14*channel,tile);`}
      `)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor,.06,tile);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        ${kind==='booster'?'':`
        float edgeHeat=${flap?'1.-smoothstep(.035,.164,abs(vSkin.z))':'smoothstep(35.,52.,height)'};
        float ceramicHeat=tile*(.095+.14*batch+.16*bevel+.13*stain.r)*${flap?'.39':'1.'};
        totalEmissiveRadiance+=vec3(1.,.058*uSkinHeat,.009)*uSkinHeat*uSkinHeat*(ceramicHeat+1.18*edgeHeat);`}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 axis = normalize(normalMatrix*vec3(0.,1.,0.));
        vec3 tangent = cross(axis,normal);
        vec3 top=cross(normal,tangent);
        // Gentle dishing between ring welds and tighter local shrinkage near
        // each bead distort the reflected horizon without moving the mesh.
        float wave1 = sin(skinUV.x*3.2+height*.25)*.005 + sin(skinUV.x*9.7-height*.62)*.0018;
        float wave2 = sin(height*3.14159 + mf.y + skinUV.x*.19)*.008;
        vec2 ripple = vec2(wave1,wave2) + mf*.135 + scratch*.03 + stain.gb*.021 + fleck.rg*.009;
        ripple.y+=.006*latheMarks+sign(seamDistance)*weldHeat*(.036+.028*stain.g);
        ripple.x+=vertical.r*.008+.005*(stripe-.5);
        ripple.y+=sign(seamDistance)*(.08*weldSkirt+.27*join-.046*shoulder);
        ripple.x+=sign(across)*splice*.19+join*.041*overlap;
        vec2 tileSlope=facet*bevel*.56+vec2(batch-.5,.5-batch)*.029+fleck.rb*.027;
        ripple=mix(ripple,tileSlope,tile);
        normal=normalize(normal+tangent*ripple.x+top*ripple.y);`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        // Replace incident specular radiance before the BRDF, preserving the
        // Fresnel response, direct sun, shadowing and local engine lights.
        if(tile<.5){
          mat3 toWorld=transpose(mat3(viewMatrix));
          vec3 origin=cameraPosition-toWorld*vViewPosition;
          vec3 ray=toWorld*reflect(-geometryViewDir,normal);
          float blur=material.roughness*material.roughness;
          float elevation=smoothstep(-.12-blur,.12+blur,ray.y);
          float onSite=1.-smoothstep(145.,450.,length(origin-vec3(0.,65.,0.)));
          vec3 ambient=radiance;
          #ifndef USE_ENVMAP
            // Devices without float render targets cannot prefilter a sky.
            // Keep the steel reflective using the sky and soil hemispheres.
            ambient=mix(vec3(.231,.183,.136),vec3(.32,.51,.77),elevation);
            ambient+=vec3(.42,.44,.48)*exp(-abs(ray.y)*14.);
            ambient*=mix(vec3(1.),vec3(.115,.177,.285),uNight);
          #endif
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
          incident+=skyTint*(1.46*flank+5.2*core)*arc*visibility*(1.-uNight);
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
          vec2 hit=(origin.xy+ray.xy*distanceM)/vec2(28.,150.)+vec2(.5,0.);
          float clipTower=step(0.,distanceM)*step(0.,-ray.z)*(1.-smoothstep(.44,.5,abs(hit.x-.5)))
                          *(1.-smoothstep(.48,.5,abs(hit.y-.5)));
          if(clipTower>0.){
            float lod=clamp(log2(1.+distanceM*blur*5.1),.1,5.4);
            vec4 truss=textureLod(uGantry,hit,lod);
            // Mip filtering on a transparent black clear gives premultiplied
            // coverage. Never multiply the reflected RGB by alpha twice.
            incident+=clipTower*(truss.rgb-incident*truss.a)*.9;
          }
          radiance=incident*(1.-.16*runoff);
        }`)
  }
  return material
}

export function engineFinish(textures:Record<string,Texture>, night:{value:number},
  ignition: Record<'firing'|'heat'|'elapsed'|'upperBurn',{value:number}>) {
  const mat = new MeshStandardMaterial({
    vertexColors:true, metalness:.85, roughness:.31, side:DoubleSide, envMapIntensity:1.1,
  })
  mat.name='Raptor · nickel jacket, copper liner and machined steel'
  mat.customProgramCacheKey=()=>'raptor-alloy'
  mat.onBeforeCompile=shader=>{
    shader.uniforms.uWear={value:textures.fields}
    shader.uniforms.uBrushed={value:textures.metal}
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
        vMotorAxis = normalize(normalMatrix*vec3(0.,1.,0.));
        vAzimuth = (mat3(modelMatrix) * mat3(instanceMatrix) * vec3(motor.x,0.,motor.z)).xz;`)
    shader.fragmentShader=shared+`
      uniform float uNight, uIgnited, uHeat, uBurnTime, uUpperBurn;
      uniform sampler2D uWear, uBrushed;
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
        vec2 heatUV=vec2(sector*5.6-vSerial,axial*.87+.17*vSerial);
        vec3 soot=texture2D(uWear,heatUV).rgb-.5;
        float sootTrail=smoothstep(.56,.85,.41+soot.b*.49+patina.r*.46+soot.g*.3);
        float scorched=smoothstep(.27,.55,patina.b+grain.g*.37+soot.r*.37);
        // Angular anti-aliasing fades the narrow channels at a distance.
        float footprint = fwidth(phi);
        float phase = phi*156.+.51*sin(5.6*axial)+.08*patina.g;
        float resolve = 1.-smoothstep(.007,.048,footprint);
        float groove = pow(max(0.,cos(phase)),4.) * resolve;
        float jacketAO = 1.-.16*groove;
        float edgeTemp = axial+.042*patina.r+.039*patina.b+.023*grain.g;
        float oxide = 1.-smoothstep(.09,.44,edgeTemp);
        vec3 film = mix(vec3(.55,.48,.75),vec3(1.,.64,.34),smoothstep(.015,.145,edgeTemp));
        diffuseColor.rgb *= streak * mix(vec3(1.),film,oxide*isBell*.71);
        diffuseColor.rgb *= mix(1.,jacketAO,isBell)*(1.-.28*sootTrail-.22*scorched);
        diffuseColor.rgb*=1.+.18*grain.g-.11*patina.b+soot.r*.175;
        roughnessFactor=clamp(.30 + .11*isBore + .09*grain.g + .12*patina.r
          + .09*groove*isBell - .13*isLip - .07*isBand, .13, .58);`)
      .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
        metalnessFactor=mix(metalnessFactor,.96,isLip);
        metalnessFactor=mix(metalnessFactor,.78,isBore);`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 transverse=cross(vMotorAxis,normal);
        float milling = sin(phase)*resolve*.105 + .021*grain.b;
        normal=normalize(normal+transverse*(milling*isBell+.31*brush.x)+grain.bgr*.017
                          + vMotorAxis*.015*patina.r);`)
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
        surface+=isBand*(lightBank*.17+spot*.42);
        surface*=1.-.23*sootTrail;
        float cavity = exp(-2.19*axial)*(1.-smoothstep(.48,1.045,axial));
        float seam = 1.-smoothstep(.002,.008+fwidth(axial),abs(fract(axial*4.9+.24)-.5));
        float toolMarks = 1.-.24*groove-.22*seam + .03*cos(phi*44.+grain.g);
        vec3 heat = mix(vec3(.69,.67,.72),vec3(.85,.57,.35),smoothstep(.03,.26,edgeTemp));
        vec3 patinated = mix(heat,vec3(.25,.34,.43),smoothstep(.24,.57,edgeTemp));
        vec3 lining = ((.065+.08*fill+glint*.082)*patinated+outgoingLight*.119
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
