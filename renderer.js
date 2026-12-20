"use strict";

function createDepthRenderer() {
  const T=window.THREE;
  if(!T) throw new Error("Three.js 未加载");
  const renderer=new T.WebGLRenderer({alpha:true,antialias:false});
  const compact=!!window.raceDisplay?.compact;
  if(compact && renderer.debug){
    renderer.debug.onShaderError=(gl,program,vertex,fragment)=>{
      console.error(gl.getProgramInfoLog(program),gl.getShaderInfoLog(vertex),gl.getShaderInfoLog(fragment));
      window.raceDisplay.fail(true);
    };
  }
  const hdr=!window.raceDisplay?.safe && (renderer.capabilities.isWebGL2 ?
    renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float") :
    renderer.extensions.has("EXT_color_buffer_half_float") && renderer.extensions.has("OES_texture_half_float_linear"));
  const targetType=hdr ? T.HalfFloatType : T.UnsignedByteType;
  renderer.setClearColor(0,0);
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.04;
  const scene=new T.Scene();
  scene.fog=new T.FogExp2(0xa3a6c3,.0022);
  const camera=new T.PerspectiveCamera();
  const ambient=new T.HemisphereLight(0xd7e1f2,0x82798b,1.23);
  const sun=new T.DirectionalLight(0xffdfbd,2.45);
  const rim=new T.DirectionalLight(0x9fdaff,.48);
  sun.position.set(-.7,1,.42);
  rim.position.set(.8,.44,-.9);
  scene.add(ambient,sun,rim,sun.target);
  sun.castShadow=true;
  sun.shadow.mapSize.setScalar(compact?768:1536);
  Object.assign(sun.shadow.camera,{left:-78,right:78,top:78,bottom:-78,near:2,far:295});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias=.115;
  sun.shadow.bias=-.00017;

  const studio=document.createElement("canvas");
  studio.width=512;
  studio.height=256;
  const studioPaint=studio.getContext("2d");
  const gradient=studioPaint.createLinearGradient(0,0,0,256);
  gradient.addColorStop(0,"#263d5b");
  gradient.addColorStop(.32,"#a8bccf");
  gradient.addColorStop(.46,"#fff5d8");
  gradient.addColorStop(.53,"#68707d");
  gradient.addColorStop(.68,"#393e47");
  gradient.addColorStop(1,"#161820");
  studioPaint.fillStyle=gradient;
  studioPaint.fillRect(0,0,512,256);
  // Narrow light sources give curved paint and polished metal distinct highlight bands.
  for(let i=0;i<64;i++) {
    const h=13+Math.sin(i*1.47)*10+22*Math.sin(i*.22)**2;
    studioPaint.fillStyle=i%3 ? "#172334" : "#374455";
    studioPaint.fillRect(i*8,136-h,8,10+h);
    studioPaint.fillStyle=i%4 ? "#a5c2d6" : "#ffdaa5";
    studioPaint.fillRect(i*8,136-h,1.5,h*.71);
  }
  for(const [x,y,w,h,color] of [[40,48,85,5,"#fff6da"],[12,95,110,4,"#f9d2ad"],
    [265,66,126,8,"#d3f2ff"],[318,138,126,3,"#859fc6"],[150,110,20,55,"#f6fcff"]]) {
    studioPaint.fillStyle=color;
    studioPaint.fillRect(x,y,w,h);
  }
  const panorama=new T.CanvasTexture(studio);
  panorama.colorSpace=T.SRGBColorSpace;
  panorama.mapping=T.EquirectangularReflectionMapping;
  // PMREM itself renders to half-float targets. Avoid it on unsupported GPUs.
  function restoreStudio(){
    const pmrem=new T.PMREMGenerator(renderer);
    scene.environment=pmrem.fromEquirectangular(panorama).texture;
    panorama.dispose();
    pmrem.dispose();
  }
  if(hdr){
    restoreStudio();
    renderer.domElement.addEventListener("webglcontextrestored",restoreStudio);
  }

  const vehicle=new T.Group();
  vehicle.matrixAutoUpdate=false;
  scene.add(vehicle);
  // A pigmented aluminium base beneath a dielectric clear coat. The cockpit
  // and body read the same local sky as the architecture, rotated with yaw.
  const lacquer=new T.MeshPhysicalMaterial({color:0xff690c,metalness:.61,roughness:.295,
    clearcoat:.92,clearcoatRoughness:.119,envMapIntensity:.68});
  const boostPaint=lacquer.clone();
  const boostColors=new Uint8Array(32*4);
  for(let i=0;i<32;i++){
    const t=i/31;
    boostColors.set([Math.round(26+224*t),Math.round(127-92*t),231,255],i*4);
  }
  const boostGradient=new T.DataTexture(boostColors,32,1);
  boostGradient.magFilter=boostGradient.minFilter=T.LinearFilter;
  boostGradient.needsUpdate=true;
  boostPaint.side=T.DoubleSide;
  boostPaint.color.set(0xd78f67);
  boostPaint.emissive.set(0xffffff);
  boostPaint.emissiveMap=boostGradient;
  boostPaint.emissiveIntensity=.38;
  const canopy=new T.MeshPhysicalMaterial({color:0x08121b,metalness:.085,roughness:.103,
    clearcoat:.79,clearcoatRoughness:.092,envMapIntensity:.57});
  const paintSky={value:new T.Color()},paintLamps={value:new T.Color()};
  function finishCoat(coat,glazing=false) {
    coat.customProgramCacheKey=()=>glazing?"smoked-glass":"mica-coat";
    coat.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{paintSky,paintLamps,coatKey:reflectedSun,coatSun:reflectedTint,
        districtImage:skylineAtlas,bodyToWorld:glassWorld,bodyLocation:glassLayers});
      // Positions are baked into one local frame when the parts are merged.
      shader.vertexShader="varying vec3 coach;\n"+shader.vertexShader.replace("#include <begin_vertex>",
        "#include <begin_vertex>\ncoach=position;");
      shader.fragmentShader=`
        varying vec3 coach;
        uniform vec3 paintSky,paintLamps,coatKey,coatSun;
        uniform sampler2D districtImage;
        uniform mat3 bodyToWorld;
        uniform vec4 bodyLocation;
      `+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>",`
        vec3 eyeDir=normalize(vViewPosition);
        vec3 gleam=reflect(-eyeDir,normal);
        vec3 hemi=bodyToWorld*gleam;
        float edge=1.-clamp(abs(dot(normal,eyeDir)),0.,1.);
        float fres=edge*edge*edge;
        float sky=smoothstep(-.18,.73,hemi.y);
        vec3 wash=mix(paintLamps*.21,paintSky,sky);
        vec3 basePaint=diffuseColor.rgb;
        vec3 highlight=wash;
        #ifdef USE_SHADOWMAP
          // Sample a prefiltered skyline, wrapping only horizontally. No extra
          // scene render or live cubemap is needed for the car.
          vec2 uvCoat=vec2(.5+atan(hemi.x,hemi.z)*.15915494,clamp((.82-hemi.y)/1.20,.066,.934));
          vec3 block=texture2D(districtImage,vec2(uvCoat.x,1.-.125*(bodyLocation.x+uvCoat.y)),.45).rgb;
          if(bodyLocation.z>.001)
            block=mix(block,texture2D(districtImage,vec2(uvCoat.x,1.-.125*(bodyLocation.y+uvCoat.y)),.45).rgb,bodyLocation.z);
          highlight=mix(block*1.45,paintSky*.82,smoothstep(.55,.87,hemi.y))*smoothstep(-.42,-.07,hemi.y);
        #endif
        float key=max(0.,dot(gleam,coatKey));
        float sunPin=key*key; sunPin*=sunPin;sunPin*=sunPin;sunPin*=sunPin;sunPin*=sunPin;
        float horizon=abs(hemi.y-.093);
        float glint=1.-smoothstep(.003,.054+min(fwidth(horizon),.13),horizon);
        ${glazing ? `
          outgoingLight*=vec3(.39,.51,.65);
          outgoingLight+=highlight*vec3(.37,.54,.64)*(.51+1.17*fres);
          outgoingLight+=wash*(.071*glint+.088*fres);
          // Subtle coated glass at grazing angles, no time-dependent colour.
          outgoingLight+=vec3(.012,.032,.057)*sky*edge*(1.-.66*edge);
        ` : `
          // Retain warm pigment on the face. Only the top dielectric layer
          // catches the white strip sources as they cross the shoulder.
          float skySide=smoothstep(-.45,.61,normal.y);
          vec3 metalTint=mix(.34+.66*basePaint,vec3(1.),smoothstep(.0,.85,edge));
          outgoingLight*=mix(vec3(.83,.85,.95),vec3(1.06),skySide)*mix(vec3(1.),metalTint,.53);
          outgoingLight+=basePaint*(.15+.084*skySide);
          float micaFlop=4.*edge*(1.-edge);
          outgoingLight+=basePaint*coatSun*micaFlop*(.038+.118*skySide);
          outgoingLight+=(highlight*(.146+.60*fres)+wash*(.10*glint+.18*fres))*metalTint;
        `}
        // Keep a sharp shoulder where sky meets the local skyline and
        // attenuate subpixel glints before the reflection leaves the car.
        float polish=1.-smoothstep(.042,.28,fwidth(hemi.y));
        outgoingLight+=coatSun*sunPin*sunPin*(.23+.47*fres)*(.65+.35*polish);
        outgoingLight+=paintSky*glint*polish*(.018+.136*edge);
        // Filter panel gaps and heating filaments at their actual screen-space
        // width so they fade out on distant rivals instead of sparkling.
        vec3 cp=vec3(abs(coach.x),coach.yz);
        vec3 footprint=max(fwidth(cp),vec3(.001));
        ${glazing ? `
          float rearPane=step(.60,cp.z)*step(cp.z,1.368)*step(cp.x,.574-.17*(cp.z-.60));
          float fil=abs(fract((cp.z+.17*cp.x*cp.x)*14.)-.5);
          float res=1.-smoothstep(.008,.035,footprint.z);
          float filament=1.-smoothstep(.005,.034+min(.16,footprint.z*5.),fil);
          outgoingLight+=vec3(.067,.042,.020)*rearPane*res*filament;
          float fringe=1.-smoothstep(.008,.034,abs(cp.z-1.35));
          outgoingLight*=1.-.62*fringe;
        ` : `
          float door=step(.82,cp.x)*smoothstep(.292,.415,cp.y)*(1.-smoothstep(.711,.762,cp.y));
          float gap=min(abs(cp.z+.763+.323*(cp.y-.53)),abs(cp.z-.414-.38*(cp.y-.5)));
          float hinge=1.-smoothstep(.0025,.006+footprint.z*.68,gap);
          float hood=step(.473,cp.y)*smoothstep(-2.15,-1.93,cp.z)*(1.-smoothstep(-1.12,-1.,cp.z));
          float seam=abs(cp.x-.578-.148*(cp.z+1.5));
          float parting=1.-smoothstep(.002,.005+footprint.x*.58,seam);
          outgoingLight*=1.-.71*max(door*hinge*(1.-smoothstep(.009,.044,footprint.z)),
            hood*parting*(1.-smoothstep(.009,.044,footprint.x)));
          // Under the rear bridge and along the sills only diffuse bounce survives.
          float deck=smoothstep(1.34,1.93,cp.z)*(1.-smoothstep(2.02,2.3,cp.z));
          outgoingLight*=mix(.70,1.,smoothstep(.24,.62,cp.y))*(1.-.23*deck*(1.-step(.99,cp.y)));
        `}
        #include <opaque_fragment>`);
    };
  }
  finishCoat(lacquer);
  finishCoat(boostPaint);
  finishCoat(canopy,true);
  const rubber=new T.MeshStandardMaterial({color:0x17191d,roughness:.87});
  const carbon=new T.MeshStandardMaterial({color:0x232830,metalness:.32,roughness:.388});
  carbon.onBeforeCompile=shader=>{
    shader.vertexShader="varying vec2 weave;\n"+shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\nweave=vec2(position.x+position.z,position.x-position.z+position.y)*130.;");
    shader.fragmentShader="varying vec2 weave;\n"+shader.fragmentShader.replace("#include <roughnessmap_fragment>",`
      #include <roughnessmap_fragment>
      vec2 pitch=fwidth(weave);
      float resolve=1.-smoothstep(.16,.72,max(pitch.x,pitch.y));
      float twill=step(1.5,mod(floor(weave.x)+floor(weave.y),4.))-.5;
      diffuseColor.rgb*=1.+.71*twill*resolve;
      roughnessFactor+=.19*twill*resolve;`);
  };
  const chrome=new T.MeshStandardMaterial({color:0xc4c6c9,metalness:.94,roughness:.194});
  const tailLight=new T.MeshBasicMaterial({color:new T.Color(5.95,.017,.004)});
  const grille=new T.MeshStandardMaterial({color:0x0b0e15,metalness:.38,roughness:.61,side:T.DoubleSide});
  const headLight=new T.MeshBasicMaterial({color:new T.Color(.66,1.27,1.70)});
  function carPart(geometry,material,x=0,y=0,z=0) {
    const mesh=new T.Mesh(geometry,material);
    mesh.castShadow=!material.isMeshBasicMaterial;
    mesh.receiveShadow=!material.isMeshBasicMaterial;
    mesh.position.set(x,y,z);
    vehicle.add(mesh);
    return mesh;
  }
  // Sweep thin panels along matched curves. The lateral UV also carries the nitro gradient.
  function ribbon(material,lo,hi) {
    const vertices=[],uv=[],faces=[];
    for(let i=0;i<lo.length;i++){
      for(const p of [lo[i],hi[i]]){
        vertices.push(...p);
        uv.push(.5+p[0]/2.4,.5);
      }
      const j=i*2;
      if(i)faces.push(j-2,j,j-1,j-1,j,j+1);
    }
    const g=new T.BufferGeometry();
    g.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
    g.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
    g.setIndex(faces);
    g.computeVertexNormals();
    material.side=T.DoubleSide;
    return carPart(g,material);
  }
  // Only cooling apertures carry the extra UV range. A staggered alloy
  // screen recedes into a dark cavity at speed without adding lots of holes.
  function intake(lo,hi,axis=0) {
    const panel=ribbon(grille,lo,hi);
    const attr=panel.geometry.attributes.uv;
    for(let i=0;i<lo.length;i++) {
      attr.setXY(2*i,lo[i][axis],4+lo[i][1]);
      attr.setXY(2*i+1,hi[i][axis],4+hi[i][1]);
    }
  }
  grille.onBeforeCompile=shader=>{
    shader.vertexShader="varying vec2 inlet;\n"+shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\ninlet=uv;");
    shader.fragmentShader="varying vec2 inlet;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",`
      vec2 tile=inlet*vec2(28.,34.);
      vec2 fp=fwidth(tile);
      vec2 ring=fract(tile+vec2(.5*mod(floor(tile.y),2.),0.))-.5;
      float w=max(fp.x,fp.y);
      float face=smoothstep(.265,.463,length(ring));
      float meshLight=mix(.38,face*(1.+.84*ring.y),1.-smoothstep(.24,.86,w));
      if(inlet.y>2.) outgoingLight=outgoingLight*(.34+meshLight)+meshLight*vec3(.026,.034,.043);
      #include <opaque_fragment>`);
  };
  function shell(rows,material) {
    const vertices=[];
    const uvs=[];
    const indices=[];
    const sides=56;
    for(const [z,width,low,high] of rows) {
      for(let side=0;side<sides;side++) {
        const angle=side/sides*Math.PI*2;
        const curve=(n)=>Math.sign(n)*Math.abs(n)**.52;
        const x=width*curve(Math.cos(angle));
        const haunch=Math.exp(-((Math.abs(z)-1.39)**2)/.33)*Math.exp(-((Math.abs(x)-.85)**2)/.044);
        const y=(high+low)/2+(high-low)/2*curve(Math.sin(angle))+.179*haunch*Math.max(0,Math.sin(angle));
        vertices.push(x,y,z);
        uvs.push(.5+x/2.2,.5);
      }
    }
    for(let row=0;row<rows.length-1;row++) for(let side=0;side<sides;side++) {
      const a=row*sides+side,b=row*sides+(side+1)%sides,c=a+sides,d=b+sides;
      indices.push(a,b,c,b,d,c);
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
    geometry.setAttribute("uv",new T.Float32BufferAttribute(uvs,2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    material.side=T.DoubleSide;
    return carPart(geometry,material);
  }
  const bodyShell=shell([[-2.3,.07,.33,.38],[-2.28,.71,.29,.49],[-2.10,.96,.21,.61],
    [-1.78,1.07,.20,.69],[-1.41,1.11,.19,.75],[-1.14,1.09,.20,.73],[-.83,1.025,.21,.7],
    [-.35,.986,.2,.71],[.04,.96,.19,.735],[.53,1.025,.2,.74],[.86,1.092,.21,.76],
    [1.15,1.135,.21,.774],[1.42,1.14,.22,.783],[1.70,1.12,.23,.795],[1.97,1.068,.245,.806],
    [2.11,.99,.26,.795],[2.17,.945,.29,.74],[2.2,.81,.34,.69],[2.22,.10,.38,.54]],lacquer);
  // Cross sections along the longitudinal axis, with radiused shoulders.
  // The same horizontal UV as the body keeps nitro highlights continuous.
  function pod(mat,sections,roundness=.68,sides=16) {
    const points=[],uv=[],tri=[];
    const curve=t=>Math.sign(t)*Math.pow(Math.abs(t),roundness);
    for(const [z,cx,cy,rx,ry] of sections) {
      for(let j=0;j<sides;j++) {
        const a=j*2*Math.PI/sides, x=cx+rx*curve(Math.cos(a)), k=points.length/3;
        points.push(x,cy+ry*curve(Math.sin(a)),z);uv.push(.5+x/2.4,.5);
        if(k>=sides) {
          const l=j===sides-1?k-sides+1:k+1;
          tri.push(k-sides,l-sides,k,l-sides,l,k);
        }
      }
    }
    const n=points.length/3;
    for(let j=1;j<sides-1;j++)tri.push(0,j+1,j,n-sides,n-sides+j,n-sides+j+1);
    const g=new T.BufferGeometry();
    g.setAttribute("position",new T.Float32BufferAttribute(points,3));
    g.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
    g.setIndex(tri);g.computeVertexNormals();
    return carPart(g,mat);
  }
  function brace(mat,start,end,w,depth=w) {
    const a=new T.Vector3(...start), b=new T.Vector3(...end);
    const part=carPart(new T.BoxGeometry(w,depth,a.distanceTo(b)),mat);
    part.position.lerpVectors(a,b,.5);
    part.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),b.sub(a).normalize());
    return part;
  }
  // Low continuous glasshouse, with a flush roof spine and two flying
  // buttresses enclosing the cooling channels on the engine cover.
  pod(canopy,[[-1.12,0,.742,.528,.028],[-1.025,0,.765,.696,.059],
    [-.831,0,.824,.75,.156],[-.55,0,.904,.746,.274],[-.33,0,.982,.709,.302],
    [-.18,0,1.02,.69,.291],[.12,0,1.026,.683,.296],[.44,0,1.014,.699,.28],
    [.77,0,.953,.685,.256],[1.05,0,.903,.643,.195],[1.33,0,.853,.54,.131],
    [1.495,0,.819,.425,.074]],.63,36);
  pod(carbon,[[-.35,0,1.273,.351,.019],[-.186,0,1.291,.539,.035],[.136,0,1.301,.552,.037],
    [.44,0,1.265,.531,.045],[.59,0,1.236,.451,.023]],.63,24);
  pod(tailLight,[[.591,0,1.246,.214,.016],[.616,0,1.241,.199,.011]],.45,10);
  pod(grille,[[1.16,0,.88,.41,.052],[1.52,0,.88,.517,.054],[1.83,0,.84,.562,.061],[2.05,0,.824,.538,.04]],.54);
  for(let i=0;i<6;i++){
    const z=1.4+i*.106,y=.963-.016*i;
    const slot=carPart(new T.BoxGeometry(.894+i*.024,.022,.068),carbon,0,y,z);
    slot.rotation.x=.32;
    // Folded edge along the back of each engine-cover louvre.
    brace(chrome,[-.431-i*.012,y+.005,z+.034],[.431+i*.012,y+.005,z+.034],.009,.007);
  }
  for(const side of [-1,1]) {
    const pair=(mat,sections,e=.68,n=16)=>pod(mat,sections.map(([z,x,y,w,h])=>[z,side*x,y,w,h]),e,n);
    pair(lacquer,[[-1.12,.628,.757,.045,.026],[-.81,.69,.887,.045,.04],[-.48,.653,1.09,.04,.054],
      [-.18,.596,1.219,.038,.046],[.18,.586,1.243,.038,.042],[.473,.615,1.185,.063,.081],
      [.76,.691,1.082,.095,.135],[1.25,.784,.947,.135,.144],[1.56,.804,.907,.112,.087],
      [1.89,.825,.865,.112,.043]],.65,12);
    pair(carbon,[[.62,.59,1.091,.034,.01],[.93,.611,1.015,.07,.041],[1.51,.587,.882,.135,.053],
      [1.94,.596,.859,.108,.024]],.61,10);
    pair(lacquer,[[-.92,.769,.709,.092,.024],[-.63,.818,.724,.134,.043],[.11,.817,.735,.135,.063],
      [.544,.842,.752,.161,.072],[.926,.88,.81,.173,.093],[1.31,.873,.847,.151,.092]],.66,12);
    pair(lacquer,[[.61,.969,.755,.05,.074],[1.14,.973,.834,.163,.102],[1.53,.973,.814,.185,.164],
      [1.89,.944,.781,.178,.14],[2.144,.889,.758,.159,.093]],.74,18);
    brace(carbon,[side*.792,.776,-.659],[side*1.067,.936,-.536],.042,.034);
    pair(grille,[[-.68,1.1,.959,.044,.024],[-.554,1.126,.964,.132,.057],[-.447,1.126,.966,.119,.046]],.63,12);
    pair(lacquer,[[-.652,1.111,.972,.063,.027],[-.534,1.127,.99,.133,.036],[-.458,1.12,.999,.112,.018]],.68,12);
    pair(chrome,[[-.449,1.126,.965,.106,.032],[-.443,1.126,.967,.1,.031]],.68,10);
    const sill=[[-.89,.717,.725],[-.29,.691,.791],[.127,.692,.795],[.542,.73,.833],[.841,.772,.918]];
    const edge=(dx,dy)=>sill.map(([z,x,y])=>[side*(x+dx),y+dy,z]);
    ribbon(grille,edge(-.018,-.012),edge(.047,.006));
    ribbon(lacquer,edge(.047,.006),edge(.213,-.082));
    brace(carbon,[side*.664,1.191,.371],[side*.707,.78,.251],.033,.037);
    brace(headLight,[side*.072,.946,1.583],[side*.379,.946,1.583],.017,.012);
    // Window seals track the A-pillars and the flying buttresses.
    const seal=[[-1.011,.67,.803],[-.831,.674,.925],[-.55,.626,1.112],[-.33,.578,1.219],[-.18,.54,1.269]];
    const wind=(dx,dy)=>seal.map(([z,x,y])=>[side*(x+dx),y+dy,z]);
    ribbon(grille,wind(-.022,.003),wind(.022,.006));
    ribbon(chrome,wind(.016,.006),wind(.023,.009));
    brace(grille,[side*.465,.962,1.432],[side*.526,.877,1.918],.031,.04);
    brace(chrome,[side*.478,.957,1.458],[side*.537,.877,1.919],.009,.011);
    // Sculpted door blades curl into side intakes under the rear haunch.
    const cuts=[[-1.067,1.062,.315,.354],[-.714,1.022,.269,.337],[-.105,.988,.258,.386],
      [.296,1.013,.257,.50],[.61,1.074,.31,.646],[.837,1.115,.532,.683],[.905,1.105,.637,.674]];
    const blade=(t,dx,dy=0)=>cuts.map(([z,x,lo,hi])=>[side*(x+dx),lo+t*(hi-lo)+dy,z]);
    intake(blade(0,.01),blade(1,.006),2);
    ribbon(lacquer,blade(.028,.022),blade(.223,.028));
    ribbon(carbon,blade(.223,.028),blade(.29,.006));
    ribbon(lacquer,blade(1,.006),blade(1,-.075,.084));
    for(let n=0;n<3;n++){
      const dz=n*.063;
      brace(carbon,[side*(1.055+n*.009),.354,.42+dz],[side*(1.095+n*.01),.575,.58+dz],.024);
    }
    const skirt=(dx,y)=>[[-1.115,1.104],[-.783,1.061],[-.07,1.041],[.617,1.109],[1.085,1.134]].map(([z,x])=>[side*(x+dx),y,z]);
    ribbon(carbon,skirt(-.186,.223),skirt(0,.207));
    ribbon(grille,skirt(0,.207),skirt(0,.142));
    ribbon(lacquer,skirt(0,.142),skirt(.004,.159));
    brace(chrome,[side*1.003,.632,.22],[side*1.027,.633,.364],.021,.017);
    // Sidewall, machined rotor, swept split spokes, center lock and lip.
    for(const z of [-1.4,1.42]){
      const archEdge=(r,x)=>Array.from({length:19},(_,j)=>{
        const t=j*Math.PI/18;
        return [side*(x-.039*Math.cos(t)**2),.338+r*Math.sin(t),z+r*Math.cos(t)];
      });
      ribbon(grille,archEdge(.347,1.152),archEdge(.363,1.161));
      ribbon(lacquer,archEdge(.363,1.161),archEdge(.397,1.125));
      ribbon(lacquer,archEdge(.397,1.125),archEdge(.402,1.012));
      const disc=(mat,x,r,d,n=32)=>{
        const disk=carPart(new T.CylinderGeometry(r,r,d,n),mat,side*x,.34,z);
        disk.rotation.z=Math.PI/2;
      };
      const rim=(mat,x,r,d,n=32)=>{
        const ring=carPart(new T.TorusGeometry(r,d,5,n),mat,side*x,.34,z);
        ring.rotation.y=Math.PI/2;
      };
      disc(rubber,.978,.34,.294);
      rim(rubber,1.107,.307,.032);
      disc(grille,1.122,.259,.042);
      rim(carbon,1.145,.241,.017);
      rim(chrome,1.156,.248,.006);
      disc(carbon,1.144,.186,.009,24);
      rim(chrome,1.15,.171,.005,24);
      carPart(new T.BoxGeometry(.018,.151,.067),lacquer,side*1.155,.325,z-.149);
      const wheelPoint=(x,r,a)=>[side*x,.34+r*Math.cos(a),z+r*Math.sin(a)];
      for(let n=0;n<5;n++){
        const a=n*Math.PI*.4;
        const root=wheelPoint(1.181,.047,a-.13), mid=wheelPoint(1.176,.131,a+.129);
        brace(chrome,root,mid,.03,.037);
        for(const split of [-1,1])brace(chrome,mid,wheelPoint(1.161,.239,a+.19+split*.193),.018,.018);
        brace(grille,wheelPoint(1.151,.092,a+.519),wheelPoint(1.152,.151,a+.647),.009);
      }
      disc(chrome,1.18,.061,.018,12);
      disc(grille,1.191,.041,.012,12);
      disc(lacquer,1.199,.028,.01,8);
      // Five hex lock pins and a second bead seat, shared between all liveries.
      for(let j=0;j<5;j++){
        const a=j*1.256637+.31;
        const pin=carPart(new T.CylinderGeometry(.008,.008,.011,6,1,true),chrome,...wheelPoint(1.192,.047,a));
        pin.rotation.z=Math.PI/2;
      }
      rim(rubber,1.137,.302,.003,24);
    }
    // Recessed light pockets and two swept light blades on each front wing.
    const lens=[[.344,.546,-2.252],[.52,.584,-2.236],[.743,.633,-2.165],[.93,.67,-2.019],[1.017,.682,-1.813]];
    const brow=(dy,dz)=>lens.map(([x,y,z])=>[side*x,y+dy,z+dz]);
    ribbon(grille,brow(-.116,.009),brow(.032,0));
    ribbon(canopy,brow(.032,0),brow(.061,.124));
    ribbon(lacquer,brow(.061,.124),brow(.038,.252));
    ribbon(headLight,brow(.002,-.006),brow(.024,-.005));
    ribbon(headLight,brow(-.056,-.005).slice(1),brow(-.039,-.005).slice(1));
    ribbon(chrome,brow(-.11,-.005),brow(-.1,-.006));
    for(let j=0;j<3;j++){
      const x=.401+.063*j,y=.53+.014*j,z=-2.25+.006*j;
      brace(chrome,[side*(x-.018),y-.041,z],[side*(x+.019),y,z-.003],.019,.025);
      brace(headLight,[side*(x-.013),y-.032,z-.015],[side*(x+.014),y-.004,z-.018],.011);
    }
    // Three intake bays split by painted, swept buttresses. Each carbon vane
    // follows the curved intake lip and stops within the black recess.
    const nose=[[0,.137,-2.404],[.331,.139,-2.391],[.489,.158,-2.375],[.612,.173,-2.362],
      [.798,.17,-2.32],[.971,.182,-2.235],[1.05,.192,-2.123],[1.087,.194,-1.911]];
    const chin=(dy,dz)=>nose.map(([x,y,z])=>[side*x,y+dy,z+dz]);
    intake(chin(.02,.022),chin(.263,.04));
    ribbon(lacquer,chin(.263,.04),chin(.316,.064));
    ribbon(lacquer,chin(.316,.064),chin(.388,.186));
    ribbon(carbon,chin(-.009,-.022),chin(.034,-.029));
    ribbon(carbon,chin(.034,-.029),chin(.035,.144));
    ribbon(lacquer,chin(.036,-.011).slice(3),chin(.053,.008).slice(3));
    for(let n=0;n<3;n++) {
      const h=.069+n*.065;
      ribbon(carbon,chin(h,.006).slice(0,3),chin(h+.013,.009).slice(0,3));
      ribbon(carbon,chin(h,-.009).slice(4,7),chin(h+.014,-.001).slice(4,7));
    }
    ribbon(lacquer,brow(-.116,.009),brow(-.174,.148));
    const pier=[[.477,.185,-2.393],[.573,.325,-2.371],[.615,.448,-2.325],[.727,.516,-2.212]];
    const strake=(dx,dz)=>pier.map(([x,y,z])=>[side*(x+dx),y,z+dz]);
    ribbon(lacquer,strake(0,0),strake(.075,.011));
    ribbon(carbon,strake(.075,.011),strake(.146,.113));
    ribbon(lacquer,chin(.036,-.021).slice(6),chin(.334,-.008).slice(6));
    ribbon(lacquer,chin(.334,-.008).slice(6),brow(-.095,.026).slice(-2));
    brace(chrome,[0,.447,-2.347],[side*.083,.481,-2.288],.013,.014);
    pair(grille,[[-1.896,.328,.668,.053,.014],[-1.539,.365,.754,.113,.014],
      [-1.269,.402,.771,.127,.02],[-1.196,.423,.745,.096,.012]],.54,8);
    for(let i=0;i<3;i++){
      const vent=carPart(new T.BoxGeometry(.195,.019,.064),carbon,side*(.36+i*.018),.773+i*.012,-1.546+i*.114);
      vent.rotation.x=.26;
    }
  }

  // The rear fascia is built from linked sections so the lenses follow the
  // shoulders. Lower cooling tunnels sit behind the two pairs of outlets.
  const rear=[[0,.729,2.267],[.215,.726,2.267],[.42,.698,2.262],[.716,.71,2.249],
    [.926,.765,2.2],[1.055,.777,2.108],[1.115,.748,1.96],[1.118,.707,1.79]];
  const airfoil=[[0,1.111,1.987],[.29,1.103,1.961],[.66,1.113,1.944],
    [.931,1.146,1.991],[1.064,1.19,2.066]];
  for(const side of [-1,1]){
    const contour=(points,h,d)=>points.map(([x,y,z])=>[side*x,y+h,z+d]);
    const arc=(h,d)=>contour(rear,h,d);
    ribbon(lacquer,arc(.101,-.26),arc(.153,-.119));
    ribbon(lacquer,arc(.153,-.119),arc(.157,-.052));
    ribbon(lacquer,arc(.157,-.052),arc(.041,.015));
    ribbon(grille,arc(.041,.015),arc(-.10,.024));
    ribbon(tailLight,arc(.002,.026),arc(.037,.025));
    ribbon(chrome,arc(.04,.02),arc(.05,.02));
    ribbon(carbon,arc(.056,.013),arc(.075,.003));
    ribbon(grille,arc(.114,-.021),arc(.12,-.024));
    // Two deep sockets flank a recessed centre running light.
    ribbon(carbon,arc(-.1,.033),arc(-.082,.037));
    ribbon(tailLight,arc(-.054,.039).slice(0,3),arc(-.043,.039).slice(0,3));
    // Four scimitar blades return toward the centre, leaving black reveals.
    const sample=(t,h,d)=>{
      const k=Math.floor(t),a=rear[k],b=rear[k+1],f=t-k;
      return [side*(a[0]+(b[0]-a[0])*f),a[1]+(b[1]-a[1])*f+h,a[2]+(b[2]-a[2])*f+d];
    };
    for(let n=0;n<4;n++){
      const l=1.93+.9*n;
      ribbon(tailLight,[sample(l,-.079,.037),sample(l+.51,-.079,.037),sample(l+.86,-.012,.031)],
        [sample(l+.15,-.044,.037),sample(l+.47,-.04,.037),sample(l+.83,.003,.031)]);
    }
    const lower=[[0,.602,2.278],[.207,.59,2.283],[.423,.538,2.283],[.72,.493,2.281],
      [.938,.508,2.241],[1.023,.51,2.174],[1.091,.494,2.04],[1.104,.486,1.874]];
    const tunnel=[[0,.16,2.281],[.22,.149,2.29],[.439,.134,2.29],[.701,.148,2.274],
      [.96,.151,2.261],[1.04,.19,2.202],[1.106,.249,2.04],[1.115,.274,1.881]];
    const band=(h,d)=>contour(lower,h,d),base=(h,d)=>contour(tunnel,h,d);
    ribbon(lacquer,arc(-.106,.025),band(-.015,.022));
    ribbon(lacquer,band(-.015,.022),band(-.048,-.022));
    intake(band(-.045,-.019),base(.019,-.007));
    ribbon(carbon,base(.022,-.011),base(.008,.058));
    ribbon(grille,base(.008,.058),base(-.049,.035));
    ribbon(lacquer,base(-.049,.035),base(-.035,.042));
    for(let k=0;k<3;k++){
      const x=.118+k*.164;
      const fin=(dx,y,z)=>[side*(x+dx),y,z];
      ribbon(carbon,[fin(0,.087,2.),fin(0,.083,2.39),fin(0,.248,2.36)],
        [fin(.021,.087,2.),fin(.021,.083,2.39),fin(.021,.248,2.36)]);
      ribbon(grille,[fin(.02,.087,2.),fin(.02,.083,2.39)],[fin(.02,.235,2.13),fin(.02,.248,2.36)]);
    }
    for(let n=0;n<6;n++){
      const x=.57+n*.082,z=2.267-.095*(n/5)**2;
      brace(carbon,[side*x,.39,z],[side*(x+.061),.455,z-.012],.025,.019);
    }
    for(const x of [.665,.895]){
      const rim=(r,w,z,material)=>{
        const hoop=carPart(new T.TorusGeometry(r,w,5,20),material,side*x,.29,z);
        hoop.scale.x=1.036;
      };
      const pipe=carPart(new T.CylinderGeometry(.096,.112,.18,20,1,true),chrome,side*x,.29,2.24);
      pipe.rotation.x=Math.PI/2;
      rim(.094,.014,2.33,chrome);
      rim(.075,.009,2.328,carbon);
      const liner=carPart(new T.CylinderGeometry(.067,.056,.043,20,1,true),carbon,side*x,.29,2.311);
      liner.rotation.x=Math.PI/2;
      rim(.065,.003,2.334,chrome);
      carPart(new T.CircleGeometry(.06,20),grille,side*x,.29,2.289);
    }
    // Low swept bridge with reversed pylons and a slotted endplate.
    const foil=(h,d)=>contour(airfoil,h,d);
    ribbon(carbon,foil(0,-.241),foil(.035,-.151));
    ribbon(carbon,foil(.035,-.151),foil(.057,.059));
    ribbon(carbon,foil(.057,.059),foil(.021,.057));
    ribbon(carbon,foil(.021,.057),foil(0,-.241));
    ribbon(lacquer,foil(.038,.062).slice(2),foil(.067,.061).slice(2));
    const tab=carPart(new T.BoxGeometry(.036,.124,.299),carbon,side*1.052,1.167,1.974);
    tab.rotation.x=-.16;
    ribbon(chrome,foil(.042,.063).slice(0,3),foil(.048,.064).slice(0,3));
    brace(carbon,[side*.471,.877,1.718],[side*.569,1.11,1.94],.019,.112);
    brace(chrome,[side*.49,.899,1.946],[side*.593,1.101,1.998],.012);
    // Small return surfaces terminate the diffuser above each pair of pipes.
    ribbon(carbon,band(-.014,.027).slice(2,6),band(-.039,.04).slice(2,6));
    ribbon(chrome,band(-.036,.041).slice(2,6),band(-.045,.041).slice(2,6));
    for(let k=0;k<2;k++) {
      const x=side*(.355+.103*k);
      brace(carbon,[x,.148,2.343],[x,.312,2.309],.022,.052);
    }
    brace(carbon,[side*.481,.833,1.715],[side*.606,1.144,1.967],.063,.081);
    brace(grille,[side*.481,.833,1.904],[side*.606,1.144,1.967],.063,.059);
    brace(chrome,[0,.43,2.335],[side*.154,.48,2.326],.021,.017);
    brace(chrome,[side*.058,.429,2.336],[side*.103,.45,2.336],.012);
  }
  pod(carbon,[[2.261,0,.427,.441,.141],[2.316,0,.413,.353,.124],[2.319,0,.416,.288,.102]],.56,14);
  carPart(new T.BoxGeometry(.237,.034,.02),tailLight,0,.213,2.341);
  carPart(new T.BoxGeometry(.149,.016,.028),headLight,0,1.14,2.053);
  // The fairings, fenders and mirrors inherit the same paint swap as the main shell.
  const groups=new Map();
  for(const part of vehicle.children) {
    if(!groups.has(part.material)) groups.set(part.material,[]);
    groups.get(part.material).push(part);
  }
  for(const [material,parts] of groups) {
    if(parts.length<2) continue;
    const merged=new T.BufferGeometry();
    const count=parts.reduce((n,m)=>n+m.geometry.attributes.position.count,0);
    const total=parts.reduce((n,m)=>n+(m.geometry.index || m.geometry.attributes.position).count,0);
    const indices=count>65535 ? new Uint32Array(total) : new Uint16Array(total);
    for(const [key,size] of [["position",3],["normal",3],["uv",2]]){
      merged.setAttribute(key,new T.BufferAttribute(new Float32Array(count*size),size));
    }
    let offset=0,cursor=0;
    for(const part of parts) {
      part.updateMatrix();
      const g=part.geometry;
      g.applyMatrix4(part.matrix);
      const idx=g.index;
      const length=(idx||g.attributes.position).count;
      for(let i=0;i<length;i++)indices[cursor++]=offset+(idx?idx.array[i]:i);
      for(const key of ["position","normal","uv"]){
        const attr=merged.attributes[key];
        attr.array.set(g.attributes[key].array,offset*attr.itemSize);
      }
      offset+=g.attributes.position.count;
      vehicle.remove(part);
      g.dispose();
    }
    merged.setIndex(new T.BufferAttribute(indices,1));
    if(material===lacquer) {
      bodyShell.geometry=merged;
      vehicle.add(bodyShell);
    } else carPart(merged,material);
  }
  groups.clear();

  // Both rear wheels share one transparent draw. The sheet is periodic so
  // differently seeded eddies can travel through the same density field.
  function vaporNoise() {
    const n=128,data=new Uint8Array(n*n*4);
    let seed=13487;
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const smooth=t=>t*t*(3-2*t);
    for(let c=0;c<3;c++){
      const density=new Float32Array(n*n);
      for(let cells=4,weight=.46;cells<=128;cells*=2,weight*=.56){
        const g=Float32Array.from({length:cells*cells},random);
        for(let y=0;y<n;y++){
          const v=y*cells/n,j=v|0,a=j*cells,b=((j+1)%cells)*cells,t=smooth(v-j);
          for(let x=0;x<n;x++){
            const u=x*cells/n,i=u|0,k=(i+1)%cells,s=smooth(u-i);
            density[y*n+x]+=weight*((g[a+i]*(1-s)+g[a+k]*s)*(1-t)+(g[b+i]*(1-s)+g[b+k]*s)*t);
          }
        }
      }
      for(let i=0;i<density.length;i++)data[i*4+c]=Math.min(255,density[i]*255);
    }
    const noise=new T.DataTexture(data,n,n);
    noise.wrapS=noise.wrapT=T.RepeatWrapping;
    noise.minFilter=noise.magFilter=T.LinearFilter;
    noise.needsUpdate=true;
    return noise;
  }
  const fogSlots=96,plumeGeometry=new T.BufferGeometry();
  const plumePosition=new T.BufferAttribute(new Float32Array(fogSlots*12),3).setUsage(T.DynamicDrawUsage);
  const plumeInfo=new T.BufferAttribute(new Float32Array(fogSlots*16),4).setUsage(T.DynamicDrawUsage);
  const smokeUv=[],smokeIndices=[];
  for(let i=0;i<fogSlots;i++){
    const j=i*4;
    smokeUv.push(-1,-1,1,-1,1,1,-1,1);
    smokeIndices.push(j,j+1,j+2,j,j+2,j+3);
  }
  plumeGeometry.setIndex(smokeIndices);
  plumeGeometry.setAttribute("position",plumePosition);
  plumeGeometry.setAttribute("uv",new T.Float32BufferAttribute(smokeUv,2));
  plumeGeometry.setAttribute("puff",plumeInfo);
  const plumeMaterial=new T.ShaderMaterial({
    uniforms:{turbulence:{value:vaporNoise()}},
    vertexShader:`
      attribute vec4 puff;
      varying vec4 params;
      varying vec2 coord;
      void main(){
        params=puff;
        coord=uv;
        gl_Position=projectionMatrix*vec4(position,1.);
      }
    `,
    fragmentShader:`
      varying vec2 coord;
      varying vec4 params;
      uniform sampler2D turbulence;
      void main(){
        vec2 p=coord;
        float seed=params.x, age=params.y, side=params.w;
        vec2 flow=vec2(seed,seed*2.79)+vec2(side*.29,-.59)*age;
        vec2 warp=texture2D(turbulence,p*.31+flow).rg-.5;
        vec2 q=p+.72*warp*(1.-dot(p,p)*.42);
        vec3 n=texture2D(turbulence,q*.52+flow.yx+vec2(.17,age*.33)).rgb;
        float edge=1.-smoothstep(.43,1.,dot(p,p));
        float density=(1.-dot(q,q))*.66+(n.r-.5)*.87+(n.b-.5)*.43;
        float coverage=edge*smoothstep(-.07,.87,density)*smoothstep(-.86,-.36,p.y);
        float luminance=.48+.31*smoothstep(-.66,.46,q.y)+.26*(n.g-.5);
        gl_FragColor=vec4(vec3(luminance),params.z*coverage);
      }
    `,
    transparent:true,depthTest:true,depthWrite:false
  });
  const plume=new T.Mesh(plumeGeometry,plumeMaterial);
  plume.frustumCulled=false;
  plume.renderOrder=4;
  plume.visible=false;
  scene.add(plume);
  let plumeCount=0,plumeReady=false;


  // One indexed pass for falling droplets, beads on the glazed gallery and
  // the thin fan of water behind each tyre. All particles test scene depth.
  const rainGeometry=new T.BufferGeometry(),rainCount=5632;
  {
    const seed=[],groups=[],corners=[],idx=[];
    let h=81752;
    const rnd=()=>((h=(Math.imul(h,1664525)+1013904223)>>>0)/4294967296);
    for(let i=0;i<rainCount;i++){
      const k=i*4,a=i<36?((i%2)+rnd())*.50:rnd(),b=i<36?((i*.5)%18)/18:rnd(),c=rnd();
      const group=i<36?-2:i<288?-1:i%32;
      for(let j=0;j<4;j++){seed.push(a,b,c);groups.push(group);}
      corners.push(-1,-1,1,-1,1,1,-1,1);
      idx.push(k,k+1,k+2,k,k+2,k+3);
    }
    rainGeometry.setIndex(idx);
    rainGeometry.setAttribute('position',new T.Float32BufferAttribute(seed,3));
    rainGeometry.setAttribute('dropGroup',new T.Float32BufferAttribute(groups,1));
    rainGeometry.setAttribute('uv',new T.Float32BufferAttribute(corners,2));
  }
  const rainUniforms={
    panes:{value:new Float32Array(132)},edges:{value:new Float32Array(132)},
    gust:{value:new T.Vector2()},clock:{value:0},paneOffset:{value:0},strength:{value:0},glazed:{value:false},
    viewport:{value:new T.Vector2()},eye:{value:new T.Vector3()},wind:{value:new T.Vector3()},
    east:{value:new T.Vector3()},upAxis:{value:new T.Vector3()},north:{value:new T.Vector3()},
    axle:{value:new T.Vector3()},outAxis:{value:new T.Vector3()},travel:{value:new T.Vector3()},
    speed:{value:0},spray:{value:0}
  };
  const rainMaterial=new T.ShaderMaterial({
    uniforms:rainUniforms,transparent:true,depthTest:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:`
      attribute float dropGroup;
      uniform vec4 panes[33],edges[33];
      uniform bool glazed;
      uniform float clock,paneOffset,strength,speed,spray;
      uniform vec2 viewport,gust;
      uniform vec3 eye,wind,east,upAxis,north,axle,outAxis,travel;
      varying vec4 tint;
      varying vec2 corner;
      varying float mist;
      void main(){
        corner=uv;
        vec3 seed=position.xyz;
        float group=dropGroup;
        float alt=fract(dot(seed,vec3(10.26,4.712,1.913)));
        float side=seed.x<.5?-1.:1.;
        float alpha=strength;
        float scale=max(1.,viewport.y/760.);
        float halfWidth=scale*(.60+.45*alt);
        float lengthCap=.024*viewport.y;
        vec3 p,offset;
        vec3 color=mix(vec3(.55,.80,1.1),vec3(1.05,.76,.94),alt);
        mist=0.;
        if(group<0.){
          if(glazed||spray<.012){gl_Position=vec4(2.,2.,2.,1.);return;}
          mist=group< -1.?1.:0.;
          float t=fract(seed.y+clock*(mist>.5?4.1:3.8+seed.z*3.2));
          float d=t*(mist>.5?3.41:2.35+1.83*alt);
          float arc=t*(1.-t);
          float rise=(.24+1.94*seed.z)*arc;
          p=axle+side*outAxis*(.99+d*(.026+.22*fract(seed.x*2.)))-travel*d+upAxis*rise;
          alpha*=spray*smoothstep(0.,.23,t)*(1.-smoothstep(.34,1.,t));
          color=mix(vec3(.78,.36,.42),vec3(.55,.65,.78),smoothstep(.08,.49,t));
          if(mist>.5){
            float radius=.16+.69*t;
            p+=radius*vec3(uv.x,uv.y*.63,0.);
            tint=vec4(color,alpha*.047);
            gl_Position=projectionMatrix*vec4(p,1.);
            return;
          }
          offset=(-travel+outAxis*side*.19+upAxis*(.21-.48*t))*(.05+.11*alt);
          alpha*=.17+.15*seed.z;
          halfWidth*=.90;
          lengthCap*=.55;
        }else{

          // The small drops are slower and shorter. The largest pick up
          // long, defocused glints only when passing close to the camera.
          float mass=alt*alt;
          float fall=4.1+3.82*alt;
          float exposure=.038+.026*mass;
          vec3 velocity;
          if(glazed){
            // Corresponding points on the same four-metre subdivisions as the
            // drawn glass. Keep both the drops and the runoff *outside* even
            // where a bend pinches the arch or the last sections turn opaque.
            int i=int(mod(group-paneOffset,32.));
            float u=fract(2.*seed.x);
            vec4 base=mix(panes[i],panes[i+1],u);
            vec4 edge=mix(edges[i],edges[i+1],u);
            bool bead=seed.z<.23;
            float run=seed.y*8.7;
            float flow=.36+.27*alt;
            float pulse=sin(run+clock*1.51);
            float rate=bead?flow+.2416*cos(run+clock*1.51):fall;
            float drop=bead?flow*clock+.16*pulse:rate*clock;
            float y=fract(seed.y-drop/39.)*39.;
            float progress=smoothstep(0.,1.4,y)*(1.-smoothstep(32.,39.,y));
            float clearance=bead?.09:1.02+11.*seed.z*seed.z;
            p=base.xyz+side*(edge.xyz+normalize(edge.xyz)*clearance)+upAxis*(1.42+y);
            alpha*=progress*min(panes[i].w,panes[i+1].w);
            alpha*=smoothstep(0.,3.,float(i)+u)*(1.-smoothstep(23.,32.,float(i)+u));
            // A slight rake from the car travelling along the outside rain.
            // Runoff clinging to the pane tracks straight down the glass.
            float lean=bead?0.:.27*gust.x+speed*(.009+.008*seed.z);
            velocity=-upAxis*rate-travel*lean;
            lengthCap*=1.37;
            color=side<0.?vec3(.65,.92,1.24):vec3(1.42,1.10,.82);
            color=mix(color,vec3(1.26,1.4,1.6),.38*mass);
            if(bead){
              // A thin outer track of runoff, stationary relative to the glass.
              alpha*=1.-smoothstep(edge.w-3.6,edge.w-1.55,y);
              exposure=.69+seed.z*1.79;
              halfWidth*=2.27;
              alpha*=.60+.18*mass;
            }else{
              exposure*=4.66;
              halfWidth*=1.63;
              alpha*=.40+.32*mass;
            }
            alpha*=1.-smoothstep(51.,98.,-p.z);
          }else{
            // Three overlapping world-space cells. Different cutoffs keep the
            // long, faint background streaks continuous across bends and jumps.
            bool nearField=group<6.;
            bool farField=group>25.;
            vec3 extent=nearField?vec3(21.,14.,21.):farField?vec3(80.,39.,80.):vec3(44.,24.,44.);
            vec3 q=mod(seed*extent+wind-vec3(0.,fall*clock,0.)-eye,extent)-.5*extent;
            p=east*q.x+north*q.z+upAxis*q.y;
            vec3 range=abs(q)/extent;
            alpha*=1.-smoothstep(.33,.5,max(max(range.x,range.y),range.z));
            float depth=-p.z;
            float nearLens=1.-smoothstep(2.,9.,depth);
            // Speed gives rain a gentle outward rake. Cap the secondary motion
            // so the rain still falls downward at racing speed.
            // A little wind shear with height; distant drops catch the sun
            // for longer, while foreground drops streak with the car.
            float gustScale=.72+.48*seed.y;
            velocity=gustScale*(east*gust.x+north*gust.y)-upAxis*fall;
            velocity-=travel*speed*(.036+.052*mass);
            float shoulder=smoothstep(.12,.92,abs(p.x)/max(1.,depth));
            vec3 neon=mix(vec3(.46,.74,1.18),vec3(1.25,.67,.87),smoothstep(-4.,4.,p.x));
            color=mix(vec3(.75,.87,1.02),neon,.14+shoulder*.44);
            alpha*=smoothstep(1.6,4.6,depth);
            alpha*=(.22+.29*mass)*(.82+.37*seed.y)*(1.-.32*nearLens);
            halfWidth*=1.22+.91*nearLens;
            if(farField){alpha*=.78;halfWidth*=.91;exposure*=1.52;}
            if(nearField){alpha*=.76;halfWidth*=1.10;}
            lengthCap*=.81+.51*mass;
          }
          offset=velocity*exposure;
        }
        vec4 clip=projectionMatrix*vec4(p,1.);
        if(alpha<.003 || clip.w<1.2 || any(greaterThan(abs(clip.xy),vec2(clip.w*1.12)))){
          gl_Position=vec4(2.,2.,2.,1.);
          return;
        }
        vec4 last=projectionMatrix*vec4(p-offset,1.);
        vec2 delta=.25*viewport*(clip.xy/clip.w-last.xy/last.w);
        float magnitude=length(delta);
        vec2 tangent=magnitude>.001?delta/magnitude:vec2(0.,-1.);
        vec2 normal=vec2(tangent.y,-tangent.x);
        vec2 pixel=tangent*uv.y*clamp(magnitude,scale*2.5,lengthCap)+normal*uv.x*halfWidth;
        clip.xy+=2.*clip.w*pixel/viewport;
        gl_Position=clip;
        tint=vec4(color,alpha);
      }
    `,
    fragmentShader:`
      varying vec4 tint;
      varying vec2 corner;
      varying float mist;
      void main(){
        float mask;
        if(mist>.5){
          mask=max(0.,1.-dot(corner,corner));
          mask*=mask;
        }else{
          mask=(1.-smoothstep(.05,1.,abs(corner.x)))*(1.-smoothstep(.09,1.,abs(corner.y+.10)));
        }
        gl_FragColor=vec4(tint.rgb,tint.a*mask);
      }
    `
  });
  rainMaterial.forceSinglePass=true;
  const shower=new T.Mesh(rainGeometry,rainMaterial);
  shower.frustumCulled=false;
  shower.renderOrder=5;
  shower.visible=false;
  scene.add(shower);
  function updateDrizzle(d,w,h){
    shower.visible=!!d;
    if(!d)return;
    const u=rainUniforms;
    u.clock.value=d.clock;
    u.strength.value=d.amount;
    u.glazed.value=d.glazed;
    u.viewport.value.set(w,h);
    u.eye.value.copy(d.eye);
    u.paneOffset.value=d.first;
    u.panes.value=d.centres;
    u.edges.value=d.edges;
    u.speed.value=d.speed;
    u.spray.value=d.spray;
    const t=d.clock;
    // Integrate the same gust that orients the streaks. Particles live in
    // world space so looking around never swings the rain like a curtain.
    u.wind.value.set(1.42*t+2.2*Math.sin(.53*t),0,.54*t-1.06*Math.sin(.81*t));
    u.gust.value.set(1.42+1.166*Math.cos(.53*t),.54-.8586*Math.cos(.81*t));
    const axis=(u,p)=>u.value.set(p.x,p.y,-p.z);
    axis(u.east,d.right);axis(u.upAxis,d.up);axis(u.north,d.north);
    axis(u.outAxis,d.out);axis(u.travel,d.path);axis(u.axle,d.axle);
    // The glass gallery sees only a thin exterior volume on either side.
    rainGeometry.setDrawRange(0,6*(d.low?1920:d.glazed?4896:rainCount));
  }

  const frameTarget=new T.WebGLRenderTarget(1,1,{samples:0,type:targetType});
  const depthSupported=renderer.capabilities.isWebGL2 || renderer.extensions.has("WEBGL_depth_texture");
  if(depthSupported) frameTarget.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType);
  let vehicleTarget=null;
  const composite=new T.Scene();
  const screen=new T.OrthographicCamera(-1,1,1,-1,0,2);
  screen.position.z=1;
  const bloomTarget=new T.WebGLRenderTarget(1,1,{type:targetType,depthBuffer:false});
  const haloTarget=new T.WebGLRenderTarget(1,1,{type:targetType,depthBuffer:false});
  const bloomScene=new T.Scene();
  const bloomMaterial=new T.ShaderMaterial({
    defines:depthSupported ? {CONTACT_SHADING:1} : {},
    uniforms:{frame:{value:frameTarget.texture},pixel:{value:new T.Vector2()},
      zBuffer:{value:frameTarget.depthTexture},focalPx:{value:1}},
    vertexShader:`
      varying vec2 screenUv;
      void main() { screenUv=uv; gl_Position=vec4(position.xy,0.,1.); }
    `,
    fragmentShader:`
      uniform sampler2D frame;
      uniform vec2 pixel;
      varying vec2 screenUv;
      #ifdef CONTACT_SHADING
      uniform sampler2D zBuffer;
      uniform float focalPx;
      float viewDepth(vec2 at) {
        return 1.0003125/max(1.0003125-texture2D(zBuffer,at).r,.0003125);
      }
      float crease(vec2 at,vec2 axis,float depth,float radius) {
        // Opposing rays cancel a continuous plane, including tilted surfaces.
        // Saturate the blocker slope before the range falloff to preserve
        // shallow mouldings while rejecting distant silhouettes.
        vec2 slope=vec2(depth-viewDepth(at+axis),depth-viewDepth(at-axis))/radius;
        vec2 w=1.-smoothstep(vec2(1.35),vec2(3.9),abs(slope));
        vec2 angle=slope*inversesqrt(vec2(.41)+slope*slope);
        return clamp(dot(w,angle)-.072,0.,1.);
      }
      float contact(vec2 at) {
        float depth=viewDepth(at);
        if(depth>210.) return 1.;
        float radius=clamp(depth*16./focalPx,.32,2.45);
        vec2 r=pixel*clamp(radius*focalPx/depth,3.,24.);
        float occ=crease(at,r*vec2(.26,.08),depth,radius*.28)
          +crease(at,r*vec2(-.08,.26),depth,radius*.28)
          +crease(at,r*vec2(.92,-.37),depth,radius)
          +crease(at,r*vec2(.37,.92),depth,radius);
        if(depth<80.) {
          float support=crease(at,r*vec2(.65,.41),depth,radius*.76)
            +crease(at,r*vec2(-.41,.65),depth,radius*.76);
          occ+=support*.86*(1.-smoothstep(32.,80.,depth));
        }
        return 1.-min(.67,occ*.26)*(1.-smoothstep(76.,205.,depth));
      }
      #endif
      vec3 highlight(vec2 at) {
        vec4 c=texture2D(frame,at);
        float brightness=dot(c.rgb,vec3(.2126,.7152,.0722));
        float peak=max(max(c.r,c.g),c.b);
        // Preserve a deep chromatic halo around signs and brake lamps
        // without making the snow or daylight concrete emit their own light.
        float dye=clamp(peak-brightness,.0,.52);
        float shoulder=smoothstep(.39-.38*dye,1.15-.55*dye,mix(brightness,peak,.62));
        shoulder*=.91+.81*dye;
        return c.rgb*(shoulder*c.a/(1.+.23*peak));
      }
      void main() {
        vec2 uv=screenUv;
        // Integrate neighbouring texels before spreading the glow. Tiny lights no
        // longer appear as a sparse ring of taps on a dark skyline.
        vec2 r=pixel*1.35;
        vec3 bloom=4.*highlight(uv);
        bloom+=2.*(highlight(uv+r*vec2(1.,0.))+highlight(uv-r*vec2(1.,0.)));
        bloom+=2.*(highlight(uv+r*vec2(0.,1.))+highlight(uv-r*vec2(0.,1.)));
        bloom+=highlight(uv+r)+highlight(uv-r);
        bloom+=highlight(uv+vec2(-r.x,r.y))+highlight(uv+vec2(r.x,-r.y));
        float visibility=1.;
        #ifdef CONTACT_SHADING
        visibility=contact(uv);
        #endif
        gl_FragColor=vec4(bloom/16.,visibility);
      }
    `,depthTest:false,depthWrite:false
  });
  // The wide lens lobe runs at 1/36 of full frame area. No full-size extra target.
  const viewSpan={value:new T.Vector2()};
  const haloMaterial=new T.ShaderMaterial({
    defines:depthSupported ? {SHAFT_DEPTH:1} : {},
    uniforms:{viewSpan,hasVolume:{value:false},caster:{value:null},toLight:{value:sun.shadow.matrix},
      bright:{value:bloomTarget.texture},spread:{value:new T.Vector2()},
      beam:{value:new T.Vector4()},scatter:{value:new T.Vector3()},depthMap:{value:frameTarget.depthTexture}},
    vertexShader:bloomMaterial.vertexShader,depthWrite:false,depthTest:false,
    fragmentShader:`
      varying vec2 screenUv;
      uniform sampler2D bright;
      uniform vec2 spread;
      uniform vec4 beam;
      uniform vec3 scatter;
      #ifdef SHAFT_DEPTH
      uniform sampler2D depthMap;
      uniform sampler2D caster;
      uniform mat4 toLight;
      uniform vec2 viewSpan;
      uniform bool hasVolume;
      // Average sunlight along a real view ray, stopped by its first surface.
      // The shadow camera is orthographic; the entire march needs just one
      // matrix-vector product. Use the spare channel of the small halo image.
      #include <packing>
      float airColumn(){
        if(!hasVolume)return .5;
        float z=texture2D(depthMap,screenUv).r;
        float endAt=min(110.,1.0003125/max(.0003125,1.0003125-z));
        if(endAt<10.)return .5;
        vec3 ray=vec3((screenUv-vec2(.5,.45))*viewSpan,-1.);
        vec3 start=toLight[3].xyz;
        vec3 stride=(toLight*vec4(ray,0.)).xyz*(endAt/14.);
        vec3 p=start+stride*.5;
        float sum=0.;
        for(int i=0;i<14;i++){
          float d=unpackRGBAToDepth(texture2D(caster,p.xy));
          float light=smoothstep(-.003,.002,d-p.z);
          vec3 extent=abs(p-.5);
          float cover=1.-smoothstep(.42,.498,max(max(extent.x,extent.y),extent.z));
          sum+=mix(.5,light,cover);
          p+=stride;
        }
        return sum/14.;
      }

      // Integrate light through openings in the actual depth buffer. Mask the
      // near field so the car and close bridge ribs stay dark against the sun.
      float airAt(vec2 uv) {
        float z=texture2D(depthMap,uv).r;
        return smoothstep(.973,.9999,z);
      }
      vec3 atmosphere(){
        if(beam.z<=.001)return vec3(0.);
        vec2 delta=beam.xy-screenUv;
        float r2=dot(delta*vec2(beam.w*beam.w,1.),delta);
        if(r2>.94)return vec3(0.);
        float pass=0.;
        float mist=airAt(screenUv);
        vec2 stepUV=delta*.055;
        vec2 p=screenUv+stepUV*.35;
        // Short range integration, bounded away from the screen border.
        for(int i=0;i<11;i++){
          float openAir=airAt(clamp(p,.002,.998));
          pass+=openAir*(1.-float(i)*.034);
          p+=stepUV;
        }
        pass=pass*.1095;
        float cone=(.046+.954*mist)*pass*(.31+.69*pass);
        float penumbra=smoothstep(.19,.95,pass)*mist;
        float rim=(1.-smoothstep(.16,.94,r2))/(1.+13.*r2);
        float core=.89/(1.+673.*r2);
        float forward=core+.52/(1.+45.*r2)+.51*rim;
        forward*=.48+.91*penumbra;
        return scatter*(beam.z*cone*forward);
      }
      #endif
      vec3 pair(vec2 dir) {
        vec2 d=dir*spread;
        return texture2D(bright,screenUv+d).rgb+texture2D(bright,screenUv-d).rgb;
      }
      void main(){
        vec3 core=texture2D(bright,screenUv).rgb*4.;
        core+=3.*(pair(vec2(.8,.3))+pair(vec2(-.3,.8)));
        core+=2.*(pair(vec2(1.32,-.95))+pair(vec2(.95,1.32)));
        core+=pair(vec2(2.65,.42))+pair(vec2(.42,-2.65));
        core+=pair(vec2(4.4,.0));
        vec3 halo=core/30.;
        // Low energy anamorphic diffusion confined to bright sources.
        halo+=vec3(.046,.059,.072)*pair(vec2(6.4,0.))+
              vec3(.019,.026,.039)*pair(vec2(12.4,0.));
        float solar=.5;
        #ifdef SHAFT_DEPTH
        solar=airColumn();
        halo+=atmosphere()*(.23+1.16*solar);
        #endif
        gl_FragColor=vec4(halo,solar);
      }
    `
  });
  const post=new T.ShaderMaterial({
    defines:depthSupported ? {LENS_DEPTH:1} : {},
    uniforms:{
      viewSpan,airTint:{value:new T.Vector4()},inscatter:{value:new T.Vector4()},streetMist:{value:new T.Vector3()},
      sunRay:{value:new T.Vector3()},upFromRoad:{value:new T.Vector4()},
      focus:{value:0},sceneDepth:{value:frameTarget.depthTexture},
      frame:{value:frameTarget.texture},bloomFrame:{value:bloomTarget.texture},vehicleFrame:{value:frameTarget.texture},protectVehicle:{value:false},pixel:{value:new T.Vector2()},glow:{value:.30},heartbeat:{value:0},distortionTime:{value:0},
      shadowTint:{value:new T.Vector3()},lightTint:{value:new T.Vector3()},
      lensHalo:{value:haloTarget.texture},detailGain:{value:.41}
    },
    vertexShader:`
      varying vec2 screenUv;
      void main() { screenUv=uv; gl_Position=vec4(position.xy,0.,1.); }
    `,
    fragmentShader:`
      uniform sampler2D frame;
      uniform sampler2D bloomFrame;
      uniform sampler2D lensHalo;
      #ifdef LENS_DEPTH
      uniform sampler2D sceneDepth;
      uniform float focus;

      // Accumulate sky and sunlight separately. The primary buffer is
      // premultiplied over a separate panorama, so sky pixels must stay clear.
      uniform vec4 upFromRoad;
      uniform vec4 airTint;
      uniform vec4 inscatter;
      uniform vec3 streetMist;
      uniform vec3 sunRay;
      uniform vec2 viewSpan;
      vec3 aerialLight(vec3 radiance,vec2 uv,float distanceZ,float openSun){
        vec3 ray=vec3((uv-vec2(.5,.45))*viewSpan,-1.);
        float norm2=dot(ray,ray);
        float range=distanceZ*sqrt(norm2);
        float y=upFromRoad.w+distanceZ*dot(ray,upFromRoad.xyz);
        // A thin band of humid air in the street and a broader high layer.
        float low=1.-smoothstep(3.,56.+.033*range,y);
        float undercurrent=1.-smoothstep(2.,18.+.016*range,y);
        float suspended=undercurrent*smoothstep(36.,181.,range);
        float layer=range*(.48+.52*low);
        float curtain=smoothstep(21.,122.,layer);
        float air=airTint.a*(.083*curtain+.245*smoothstep(76.,399.,layer)
                              +.151*smoothstep(270.,920.,range));
        // A shallow layer of suspended dust collects under elevated roads.
        // It follows world height and sunlight, never the screen centre.
        float floorMist=(1.-smoothstep(-14.,6.,y))*smoothstep(36.,164.,range);
        air+=airTint.a*(.063*floorMist+.086*suspended);
        float cosTheta=clamp(dot(ray,sunRay)*inversesqrt(norm2),0.,1.);
        float mieForward=1./(1.+20.*(1.-cosTheta));
        float phase=mieForward*(.68+.44*mieForward);
        float sunlit=smoothstep(.075,.96,openSun);
        float sunlight=sunlit*(.25+.75*sunlit);
        float dust=smoothstep(12.,79.,range)*(.42+.58*low);
        // High air is bluer, suspended dust near the horizon catches the sun.
        vec3 skylight=airTint.rgb*mix(vec3(.46,.71,1.13),vec3(1.03,1.02,.99),low);
        skylight=mix(skylight,streetMist,suspended*.57);
        skylight+=inscatter.rgb*phase*sunlight*(.13+.32*low);
        // Stronger local shafts for unoccluded sun and a softer secondary
        // lobe over the road. Only the first 110 m are in the shadow atlas.
        float shaftShape=(.043+1.29*phase)*(.036+.964*sunlight);
        float secondLobe=(.051+.42*mieForward)*sunlight*(.27+.73*undercurrent);
        vec3 shaft=inscatter.rgb*inscatter.a*dust*(shaftShape+secondLobe);
        float brightness=dot(radiance,vec3(.21,.72,.07));
        // Retain luminous signs and edge lights in the distance.
        // Spectral transmission along the view ray. Cooler sky fill
        // replaces more of the blue channel through long columns of air.
        float opticalLoad=air*(1.-.65*smoothstep(.26,1.11,brightness));
        vec3 transmitted=radiance*(1.-opticalLoad*vec3(.95,1.,1.105));
        return transmitted+skylight*air+shaft*(1.+.30*floorMist);
      }

      #endif
      uniform float detailGain;
      uniform sampler2D vehicleFrame;
      uniform bool protectVehicle;
      uniform vec2 pixel;
      uniform float glow;
      uniform float heartbeat;
      uniform float distortionTime;
      uniform vec3 shadowTint;
      uniform vec3 lightTint;
      varying vec2 screenUv;
      void main() {
        vec2 uv=screenUv;
        if(heartbeat>0.) {
          vec2 offset=uv-.5;
          uv-=offset*heartbeat*(.031+.11*dot(offset,offset));
          float envelope=smoothstep(.035,.27,length(offset));
          uv.x+=sin(uv.y*26.+distortionTime*13.)*heartbeat*.008*envelope;
          uv.y+=sin(uv.x*18.-distortionTime*9.)*heartbeat*.005*envelope;
        }
        vec4 base=texture2D(frame,uv);
        vec3 bloom=vec3(0.);
        #ifndef SIMPLE_GRAPHICS
        vec4 east=texture2D(frame,uv+vec2(pixel.x,0.));
        vec4 west=texture2D(frame,uv-vec2(pixel.x,0.));
        vec4 north=texture2D(frame,uv+vec2(0.,pixel.y));
        vec4 south=texture2D(frame,uv-vec2(0.,pixel.y));
        vec4 horizontal=(east+west)*.5,vertical=(north+south)*.5;
        // Detect oblique contours in HDR. Protect accurate axis-aligned edges
        // and fine sub-pixel surface detail from uniform low pass filtering.
        const vec4 luma=vec4(.24,.61,.15,.22);
        vec2 slope=abs(vec2(dot(east-west,luma),dot(north-south,luma)));
        float major=max(slope.x,slope.y),minor=min(slope.x,slope.y);
        float diagonal=smoothstep(.035,.25,minor)/(1.+max(0.,major-2.*minor));
        vec4 tangent=slope.x>slope.y?vertical:horizontal;
        vec4 localAverage=(horizontal+vertical)*.5;
        float solidSurface=smoothstep(.94,1.,min(base.a,localAverage.a));
        float lobe=abs(dot(base-localAverage,luma));
        vec3 detail=base.rgb-localAverage.rgb;
        vec3 bound=min(min(base.rgb,localAverage.rgb)*.42,vec3(.09));
        detail=clamp(detail,-bound,bound);
        // Resolve bright one-pixel diagonals without ringing on wire silhouettes.
        float sparkle=smoothstep(.28,1.3,lobe)*smoothstep(.07,.36,minor);
        base=mix(base,mix(tangent,localAverage,.34),diagonal*.46+.081*sparkle);
        // Restrict enhancement to mid-contrast surfaces. Tiny isolated
        // glints and matte sky silhouettes stay filtered at racing speeds.
        float clarity=detailGain*(1.-smoothstep(.044,.223,major+lobe))*
          smoothstep(.002,.016,abs(dot(base.rgb,luma.rgb)));
        base.rgb+=detail*solidSurface*clarity;
        #ifdef LENS_DEPTH
        float zScene=texture2D(sceneDepth,uv).r;
        float zView=1.0003125/max(.0003125,1.0003125-zScene);
        if(focus>0.){
          float invDepth=1.-zScene;
          float coc=smoothstep(.03,.82,1.-focus*invDepth);
          if(coc>.015){
            vec2 d=vec2(pixel.x/pixel.y,1.)*(.0033*coc);
            vec4 ring=texture2D(frame,uv+vec2(.87,.5)*d)+texture2D(frame,uv-vec2(.87,.5)*d)
                     +texture2D(frame,uv+vec2(.87,-.5)*d)+texture2D(frame,uv-vec2(.87,-.5)*d)
                     +texture2D(frame,uv+vec2(0.,1.)*d)+texture2D(frame,uv-vec2(0.,1.)*d);
            base=mix(base,(ring+localAverage*2.)*.125,.94*coc);
          }
        }
        #endif
        vec4 lighting=texture2D(bloomFrame,uv);
        // Only diffuse energy is occluded. Preserve lighting and reflections
        // that actually face the eye, particularly moving tail lamps.
        float spec=max(base.r,max(base.g,base.b));
        float indirect=(1.-lighting.a)*(1.-smoothstep(.36,1.12,spec));
        base.rgb*=1.-indirect*vec3(.98,.91,.78);
        vec4 wide=texture2D(lensHalo,uv);
        #ifdef LENS_DEPTH
        if(zView>11. && airTint.a>.0 && base.a>.003){
          vec3 surface=base.rgb/max(.002,base.a);
          base.rgb=aerialLight(surface,uv,zView,wide.a)*base.a;
        }
        #endif
        // Preserve the core of small emissive sources without
        // spreading a white veil across every sunlit surface.
        bloom=(.295*lighting.rgb+vec3(1.045,1.06,1.09)*wide.rgb)*glow;
        #endif
        if(protectVehicle) {
          vec4 car=texture2D(vehicleFrame,screenUv);
          base=car+base*(1.-car.a);
          bloom*=1.-car.a;
        }
        float flareEnergy=length(bloom);
        float alpha=max(base.a,flareEnergy/(.83+flareEnergy));
        vec3 source=base.rgb/max(base.a,.001);
        float luminance=dot(source,vec3(.2126,.7152,.0722));
        vec3 chroma=mix(shadowTint,lightTint,smoothstep(.05,.78,luminance));
        // Keep light colours in the highlights, with a soft toe for ambient shade.
        vec3 graded=source*mix(vec3(1.),chroma,.75);
        float curve=smoothstep(.025,.31,luminance);
        // Gentle film shoulder with cooler half-tones and preserved deep blacks.
        graded*=.746+.522*curve;
        // Compress just the high-luminance shoulder, keeping the colour of
        // the reflected sky on the hood and the edge of sunlit ice.
        float excess=max(luminance-.47,0.);
        graded*=1.-.485*excess/(excess+.78);
        graded*=mix(vec3(.863,1.027,1.125),vec3(1.062,1.018,.96),smoothstep(.025,.49,luminance));
        graded+=shadowTint*.00325*(1.-smoothstep(.029,.22,luminance));
        float energy=dot(graded,vec3(.2126,.7152,.0722));
        float peak=max(max(graded.r,graded.g),graded.b);
        // Retain the original saturation of strong light sources.
        float chromatic=(peak-min(graded.r,min(graded.g,graded.b)))/(peak+.034);
        // Roll off the saturation of hot speculars. Keep saturated
        // emissive signs and tail lights separated from neutral glints.
        float neutral=1.-smoothstep(.32,.87,chromatic);
        float specularKnee=smoothstep(.51,2.28,peak);
        graded=mix(vec3(energy),graded,1.001+.058*chromatic-(.12+.29*neutral)*specularKnee);
        float aspect=length((screenUv-.5)*vec2(.83,1.));
        vec3 color=graded*base.a*(1.-.205*smoothstep(.26,.74,aspect))+bloom;
        gl_FragColor=vec4(clamp(color/max(alpha,.001),0.,3.),alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb*=alpha;
      }
    `,depthTest:false,depthWrite:false
  });
  const screenQuad=new T.Mesh(new T.PlaneGeometry(2,2),post);
  screenQuad.frustumCulled=false;
  composite.add(screenQuad);
  // Windshield micro-lenses share the finished scene's HDR targets. They cover
  // only the droplets' footprints, without a second full-frame distortion pass.
  function makeWindscreen(){
    const capacity=480;
    const geo=new T.InstancedBufferGeometry();
    geo.index=screenQuad.geometry.index;
    geo.setAttribute("position",screenQuad.geometry.attributes.position);
    const spots=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
    const optics=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
    geo.setAttribute("spot",spots);
    geo.setAttribute("optics",optics);
    const glass=new T.ShaderMaterial({
      uniforms:{frame:{value:frameTarget.texture},halo:{value:haloTarget.texture},
        unit:{value:new T.Vector2()},useHalo:{value:true}},
      vertexShader:`
        attribute vec4 spot;
        attribute vec4 optics;
        uniform vec2 unit;
        varying vec2 pane,local;
        varying vec4 lens;
        void main(){
          local=position.xy*1.27;
          vec2 delta=local*vec2(spot.z,spot.z*spot.w);
          delta.x+=delta.y*optics.w;
          pane=spot.xy+delta*unit;
          lens=vec4(optics.xyz,spot.z);
          gl_Position=vec4(pane*2.-1.,0.,1.);
        }
      `,
      fragmentShader:`
        uniform sampler2D frame,halo;
        uniform vec2 unit;
        uniform bool useHalo;
        varying vec2 pane,local;
        varying vec4 lens;
        vec3 glassRay(vec2 uv){
          vec4 sampleLight=texture2D(frame,clamp(uv,.001,.999));
          // The transparent part of this target is the canvas-drawn night sky.
          vec3 sky=mix(vec3(.082,.061,.145),vec3(.018,.042,.105),smoothstep(.52,.98,uv.y));
          return sampleLight.rgb+(1.-sampleLight.a)*sky;
        }
        void main(){
          vec2 q=local;
          // Surface tension gives a pinned drop an uneven foot. Its leading
          // edge rounds out while the trailing edge narrows as it rolls.
          q.x*=1.+q.y*lens.z;
          q.x+=lens.y*(q.y*q.y-.31)*.11;
          q.y+=lens.y*(q.x*q.x-.22)*.085;
          float r=length(q);
          float fw=clamp(.75*fwidth(r),.05,.48);
          float edge=1.-smoothstep(.91-fw,1.01+fw,r);
          if(edge<.004)discard;
          vec3 n=normalize(vec3(q,sqrt(max(.08,1.12-dot(q,q)))));
          vec2 ray=pane-n.xy*unit*(14.+lens.w*2.45);
          vec3 inside=glassRay(ray);
          vec3 fromSky=glassRay(pane+vec2(0.,.053)+n.xy*unit*9.);
          vec3 lit=inside*.68+fromSky*.17;
          if(useHalo) lit+=texture2D(halo,ray).rgb*.36;
          // Inverted, demagnified scenery, thin dark contact ring and a
          // crescent from the light concentrated on the far edge.
          float rim=smoothstep(.52,.98,r);
          float baseArc=1.-smoothstep(.022,.15+fw*.62,abs(r-.74));
          float shine=baseArc*smoothstep(.13,.76,-q.y+q.x*.18);
          float rimLight=rim*smoothstep(.08,.93,q.y-.5*q.x);
          vec2 d=(q-vec2(-.26+lens.y*.18,.48))*vec2(.73,1.);
          float bead=1.-smoothstep(.018,.20+fw*.55,length(d));
          vec3 lamp=mix(vec3(.50,.78,1.06),vec3(1.22,.82,.67),.5+.5*lens.y);
          lit*=1.-.84*smoothstep(.46,.86,r);
          lit+=lamp*(.32*shine+.18*rimLight+.82*bead)+shine*min(fromSky,vec3(1.4));
          float opacity=clamp(.48+.39*rim+.28*shine+.53*bead,0.,1.);
          gl_FragColor=vec4(lit,edge*opacity*lens.x);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent:true,depthTest:false,depthWrite:false
    });
    const beads=new T.Mesh(geo,glass);
    beads.frustumCulled=false;
    beads.renderOrder=2;
    beads.visible=false;
    composite.add(beads);
    const slots=Array.from({length:capacity},()=>({life:0}));
    const cells=new Array(128*48);
    const clamp01=x=>Math.max(0,Math.min(1,x));
    let seed=17321,lastTime=-1,lastWidth=0,flow=0,used=0,spawn=0;
    function random(){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;
      return seed/4294967296;
    }
    function add(x,y,r,life,age,trail){
      if(used===capacity)return;
      const a=slots[used++];
      a.x=x;a.y=y;a.r=r;a.life=life;a.age=age;
      a.vx=a.vy=0;
      a.anchor=.74+.81*random();
      a.slant=random()*2-1;
      a.trail=trail;
      a.wake=0;
    }
    function impact(w,initial){
      // Capillary beads and larger drops arrive in small, uneven clusters.
      const x=random()*w,y=random()*900;
      const size=random();
      const r=1.28+8.25*size**3.8;
      const life=1.55+random()*4.2;
      const age=initial ? life*random() : 0;
      add(x,y,r,life,age,false);
      if(size>.77 && random()<.7){
        const side=random()>.5?1:-1;
        add(x+side*r*1.58,y+(random()-.5)*r*3,r*(.16+random()*.26),life*.65,age*.59,false);
      }
    }
    function update(d,clock,pw,ph,steer){
      if(!d){
        beads.visible=false;
        lastTime=-1;
        return;
      }
      const w=900*pw/ph;
      const low=d.low;
      const dt=lastTime<0?0:Math.min(.055,Math.max(0,clock-lastTime));
      const speed=clamp01(d.speed/96);
      const density=(low?112:234)*Math.min(1.55,w/1530);
      if(lastTime<0 || clock<lastTime || Math.abs(w-lastWidth)>24){
        used=0;spawn=0;flow=speed;
        for(let i=0;i<density;i++)impact(w,true);
      }
      lastTime=clock;lastWidth=w;
      flow+=(speed-flow)*(1-Math.exp(-dt*3.4));
      spawn+=dt*density*(.29+.20*flow)*d.amount;
      for(;spawn>=1;spawn--)impact(w,false);
      cells.fill(null);
      let n=0;
      for(let i=used-1;i>=0;i--){
        const a=slots[i];
        a.age+=dt;
        if(a.age>=a.life || a.x<-26 || a.x>w+26 || a.y<-30 || a.y>930){
          slots[i]=slots[--used];slots[used]=a;
          continue;
        }
        const side=a.x/w-.5;
        // Surface tension holds small beads in place. Larger ones start to
        // run once gravity or slipstream drag overcomes that threshold.
        const slide=clamp01((a.r*(.90+.56*flow)-5.55*a.anchor)*.29);
        const drag=slide*slide;
        const pull=1-Math.exp(-dt*7.3);
        const gust=.22*Math.sin(a.age*4.8+a.slant*8);
        a.vx+=(drag*((side*2.05-steer*.30+gust)*flow*194+a.slant*10)-a.vx)*pull;
        a.vy+=(drag*(flow*flow*288-68+a.slant*18)-a.vy)*pull;
        a.x+=a.vx*dt;a.y+=a.vy*dt;
        const motion=Math.abs(a.vx)+Math.abs(a.vy);
        if(motion>65 && !a.trail){
          a.wake+=motion*dt;
          if(a.wake>16){
            add(a.x-a.vx*.09,a.y-a.vy*.09,1.21+random()*1.55,.46+.53*random(),.06,true);
            a.r*=.966;a.wake=0;
          }
        }
        // Local coalescence, constant work per bead at every resolution.
        const cell=Math.floor(a.x/22)+128*Math.floor(a.y/22);
        if(cell>=0 && cell<cells.length && !a.trail){
          const b=cells[cell];
          if(b){
            if((a.x-b.x)**2+(a.y-b.y)**2<.79*(a.r+b.r)**2){
              b.r=Math.min(10.7,Math.cbrt(a.r**3+b.r**3));
              b.life=Math.max(b.life,b.age+.75);
              a.life=0;
              continue;
            }
          }
          cells[cell]=a;
        }
        // Keep the racing line, vehicle and vanishing point readable.
        const guard=side*side*9.6+((a.y-373)/350)**2;
        const open=clamp01((guard-.17)*1.13);
        const reveal=clamp01(a.age/.115)*clamp01((a.life-a.age)/.40);
        const alpha=(.045+.955*open)*reveal*d.amount*clamp01(d.arrival*1.52-.52*a.anchor/1.55);
        if(alpha<.045)continue;
        const radius=a.r*(.47+.53*open)*(.77+.23*reveal);
        const stretch=1+.08*a.anchor+Math.min(.87,motion*.0033);
        spots.setXYZW(n,a.x/w,a.y/900,radius,stretch);
        optics.setXYZW(n,alpha,a.slant,Math.max(-.16,Math.min(.16,-a.vy*.0013)),Math.max(-.6,Math.min(.6,a.vx*.0024))*Math.sign(a.vy)+a.slant*.06);
        n++;
      }
      geo.instanceCount=n;
      beads.visible=n>0;
      glass.uniforms.unit.value.set(1/w,1/900);
      glass.uniforms.useHalo.value=renderer.shadowMap.enabled;
      if(n){
        spots.clearUpdateRanges();spots.addUpdateRange(0,n*4);spots.needsUpdate=true;
        optics.clearUpdateRanges();optics.addUpdateRange(0,n*4);optics.needsUpdate=true;
      }
    }
    return update;
  }
  const updateGlass=makeWindscreen();

  const bloomQuad=new T.Mesh(screenQuad.geometry,bloomMaterial);
  bloomQuad.frustumCulled=false;
  bloomScene.add(bloomQuad);

  function texture(kind) {
    const tile=document.createElement("canvas");
    tile.width=tile.height=256;
    const paint=tile.getContext("2d");
    let seed=19073+kind.length*10297;
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const pixels=paint.createImageData(256,256);
    const base={asphalt:182,stone:216,terrain:210,metal:228}[kind];
    for(let y=0;y<256;y++) for(let x=0;x<256;x++) {
      const i=(y*256+x)*4;
      const bands=(Math.sin(x*.0245+y*.0491)+Math.sin(y*.0736-x*.0491)*.45
        +Math.cos(x*.1227+y*.0982)*.23)*.62;
      const grain=base+(random()-.5)*(kind==="metal" ? 13 : kind==="asphalt" ? 82 : 47)+bands*(kind==="terrain" ? 24 : 7);
      pixels.data.set([grain,grain,grain,255],i);
    }
    paint.putImageData(pixels,0,0);
    if(kind==="asphalt") {
      for(let i=0;i<2700;i++) {
        paint.fillStyle=i%4===0 ? "#ffffff55" : "#1c213134";
        paint.fillRect(random()*256,random()*256,1+random()*3,1+random()*2);
      }
    }
    if(kind==="stone" || kind==="metal") {
      const row=kind==="stone" ? 64 : 128;
      for(let y=0;y<256;y+=row) {
        paint.fillStyle="#30344460";
        paint.fillRect(0,y,256,2);
        paint.fillStyle="#ffffff55";
        paint.fillRect(0,y+2,256,1);
        for(let x=(y/row%2)*64;x<256;x+=128) {
          paint.fillStyle="#30344460";
          paint.fillRect(x,y,2,row);
        }
      }
    }
    const map=new T.CanvasTexture(tile);
    map.colorSpace=T.SRGBColorSpace;
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
    return map;
  }

  function facadeTexture() {
    // Bake rooms by suite so the same ceiling, blinds and work surfaces
    // continue behind several panes. Reflections belong to the outer glass.
    const tile=document.createElement("canvas");
    tile.width=tile.height=1024;
    const ctx=tile.getContext("2d");
    let seed=1729;
    const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const rect=(fill,x,y,w,h)=>{
      ctx.fillStyle=fill;
      ctx.fillRect(x,y,w,h);
    };
    const ramp=(y,h,stops)=>{
      const g=ctx.createLinearGradient(0,y,0,y+h);
      for(const [t,color] of stops)g.addColorStop(t,color);
      return g;
    };
    const lamps=[
      ["#78584a","#fbd7a2","#c3906b","#665047","#fff2cf"],
      ["#606068","#ebddc3","#a99889","#504954","#fffbe6"],
      ["#41506a","#b4d5e7","#7394ad","#364458","#e3f6ff"]
    ];
    const dark=["#101b2a","#334554","#253647","#142233","#455968"];
    rect("#101a24",0,0,1024,1024);
    for(let level=0;level<16;level++) {
      const y=level*64;
      const hue=Math.floor(rnd()*3);
      const activity=.13+rnd()*.42;
      for(let col=0;col<32;) {
        const n=Math.min(32-col,2+Math.floor(rnd()*5));
        const x=col*32,w=n*32;
        const occupied=rnd()<activity;
        const [ceiling,wall,desk,base,light]=occupied ? lamps[rnd()<.8?hue:Math.floor(rnd()*3)] : dark;
        const horizon=9+Math.floor(rnd()*9);
        rect(ramp(y,48,[[0,ceiling],[horizon/48,wall],[.62,desk],[1,base]]),x,y,w,48);
        // Light washes, soffits and recessed doorways live in the suite,
        // independent of the outer metal frame in the glass shader.
        const wash=ctx.createLinearGradient(x,0,x+w,0);
        const mid=.3+((col*13+level*7)%17)*.025;
        wash.addColorStop(0,"#071324a1");
        wash.addColorStop(mid,occupied?"#ffeed435":"#9bd7ff1f");
        wash.addColorStop(1,"#0713249b");
        rect(wash,x,y,w,48);
        rect("#0a142257",x,y+horizon,w,1);
        if(occupied){
          rect("#342c37b5",x+5,y+horizon,9,27);
          rect("#17172abf",x+6,y+horizon+1,6,25);
          rect("#ffebc581",x+13,y+horizon,1,26);
          rect("#b19068aa",x+w-17,y+horizon+4,10,9);
          rect("#222d47bf",x+w-16,y+horizon+5,8,7);
          rect("#edf8ffa1",x+5,y+horizon-2,w-10,1);
          if((level+col)%3===0){
            for(let k=0;k<4;k++)rect("#221e2a94",x+w-20+k*3,y+32-k%2*4,2,9);
          }
        }
        // Service floors and occasional drawn drapes interrupt long runs.
        if(!occupied && (col+level*5)%7===1){
          rect("#0a17273d",x,y,w,48);
          for(let j=3;j<w;j+=5)rect("#93b7c823",x+j,y+1,2,45);
        }
        // Deep returns and a partly glazed rear partition.
        rect("#111c2a7a",x,y,7,48);
        rect("#09162642",x+w-5,y,5,48);
        const partition=x+Math.floor(w*(.18+.52*rnd()));
        rect("#13203033",partition,y+horizon,x+w-partition,48-horizon);
        rect("#10192288",partition,y+horizon,2,48-horizon);
        rect("#ecfaff25",partition+2,y+horizon,1,48-horizon);
        for(let p=x+9;p<x+w-18;p+=37) {
          rect(occupied?"#ffdc8c41":"#b9e6ff10",p-3,y+4,24,6);
          rect(light,p,y+6,18,2);
          rect("#0714243b",p+7,y+10,1,horizon-10);
        }
        const table=y+32+Math.floor(5*rnd());
        if(rnd()<.69) {
          rect("#1321338a",x+5,table,w-10,2);
          for(let p=x+11;p<x+w-17;p+=24+Math.floor(rnd()*11)) {
            const pattern=(p*37+level*71)%13;
            if(pattern>3) {
              const monitor=7+pattern%5;
              rect("#101b2da6",p,table-7,monitor,5);
              rect("#141f30b3",p+3,table-2,2,3);
              if(!(pattern%3))rect("#a1dcff88",p+1,table-6,monitor-2,3);
            }
            if(pattern!==6) {
              rect("#101826b0",p+9,table-3-pattern%4,6,9+pattern%4);
              rect("#101826a3",p+11,table+6,2,5);
            }
          }
        }
        if(rnd()<.36) {
          const drop=5+Math.floor(11*rnd())*3;
          rect(occupied?"#534d499c":"#233140ba",x,y,w,drop);
          for(let j=4;j<drop;j+=3)rect("#f2f4e632",x,y+j,w,1);
          rect("#0b1725a3",x,y+drop,w,1);
        }
        rect(ramp(y,48,[[0,"#09152398"],[.21,"#09152300"],[.62,"#09152300"],[1,"#091523a3"]]),x,y,w,48);
        if(!occupied)rect("rgba(141,174,200,"+rnd()*.16+")",x,y,w,48);
        col+=n;
      }
      // Opaque spandrels, gasket, and a narrow bevel on the sill. Align
      // with the shader's flipped V: the clear aperture is .25 to .969.
      rect("#0c1521",0,y,1024,2);
      rect("#091421",0,y+48,1024,16);
      rect("#77909a",0,y+51,1024,1);
      rect("#172433",0,y+52,1024,2);
      rect("#030819",0,y+62,1024,2);
      rect(ramp(y+54,8,[[0,"#182330"],[1,"#334451"]]),0,y+54,1024,8);
      for(let x=0;x<1024;x+=32) {
        rect("#0d1722",x,y,2,64);
        rect("#0d1722",x+31,y,1,64);
        rect(x%128?"#334552":"#52626c",x,y,1,64);
        rect("#0813208f",x+2,y+2,1,46);
        if(x%128===0) {
          rect("#091624",x,y,3,64);
          rect("#708998",x+1,y,1,64);
          rect("#0b152a60",x+3,y,2,48);
        }
      }
    }
    const map=new T.CanvasTexture(tile);
    map.colorSpace=T.SRGBColorSpace;
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
    return map;
  }
  function roadRoughness() {
    const tile=document.createElement("canvas");
    tile.width=tile.height=128;
    const paint=tile.getContext("2d");
    const surface=paint.createImageData(128,128);
    let seed=53019;
    const noise=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)-.5;
    const layers=[4,8,16,32].map(size=>{
      const field=Float32Array.from({length:size*size},noise);
      const sample=(x,y)=>field[(y%size)*size+x%size];
      return (x,y)=>{
        const u=x*size/128,v=y*size/128;
        const i=Math.floor(u),j=Math.floor(v);
        const a=T.MathUtils.smoothstep(u-i,0,1),b=T.MathUtils.smoothstep(v-j,0,1);
        return T.MathUtils.lerp(T.MathUtils.lerp(sample(i,j),sample(i+1,j),a),
          T.MathUtils.lerp(sample(i,j+1),sample(i+1,j+1),a),b);
      };
    });
    for(let y=0;y<128;y++) for(let x=0;x<128;x++) {
      const value=186+layers[0](x,y)*48+layers[1](x,y)*30+layers[2](x,y)*24+layers[3](x,y)*16+noise()*34;
      surface.data.set([value,value,value,255],(y*128+x)*4);
    }
    paint.putImageData(surface,0,0);
    const map=new T.CanvasTexture(tile);
    map.wrapS=map.wrapT=T.RepeatWrapping;
    return map;
  }
  const asphaltRoughness=roadRoughness();
  const textures={},surfaceNormals={},surfaceRoughness={};
  const loader=new T.TextureLoader();
  function surfaceMap(url,normal=false) {
    const tile=loader.load(url);
    if(!normal) tile.colorSpace=T.SRGBColorSpace;
    tile.wrapS=tile.wrapT=T.RepeatWrapping;
    tile.anisotropy=Math.min(normal ? 2 : 4,renderer.capabilities.getMaxAnisotropy());
    return tile;
  }
  const weatherTile={value:surfaceMap("data:image/webp;base64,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",true)};
  for(const [kind,asset] of Object.entries(window.racingSurfaces || {})) {
    // The old tree atlas is retained for older builds, never decoded here.
    if(kind==="crown")continue;
    textures[kind]=surfaceMap(asset.diffuse);
    if(asset.normal) surfaceNormals[kind]=surfaceMap(asset.normal,true);
    if(asset.roughness) surfaceRoughness[kind]=surfaceMap(asset.roughness,true);
  }
  for(const kind of ["asphalt","stone","terrain","metal"]) textures[kind]??=texture(kind);
  const surfaceMeters={asphalt:4.3,terrain:23,verge:5,stone:5.65,limestone:5.45,rock:13,snow:17,facade:55,metal:6.1};
  textures.crystal=textures.snow;
  surfaceNormals.crystal=surfaceNormals.snow;
  surfaceRoughness.crystal=surfaceRoughness.snow;
  surfaceMeters.crystal=12.8;
  textures.facade=facadeTexture();
  // One offline cylindrical probe per environment. A single mipmapped
  // atlas keeps the transition in the same batch, including file:// builds.
  const skylineAtlas={value:loader.load(window.facadeProbes)};
  skylineAtlas.value.wrapS=T.RepeatWrapping;
  skylineAtlas.value.colorSpace=T.SRGBColorSpace;
  const glassWorld={value:new T.Matrix3()};
  const glassLayers={value:new T.Vector4()};
  const glassLight={value:new T.Vector3()};
  function updateCurtainWall(eye,index,next,fade) {
    // Vertices arrive in camera coordinates, with Three's -Z forward.
    // Undo roll, pitch and heading for a fixed horizon even while drifting.
    if(eye){
      const {cos:x,sin:z,pitchCos:c,pitchSin:s,rollCos:b,rollSin:r}=eye;
      glassWorld.value.set(
        x*b-z*s*r, x*r+z*s*b, -z*c,
        -c*r, c*b, s,
        -z*b-x*s*r, -z*r+x*s*b, -x*c);
    }else glassWorld.value.set(1,0,0,0,1,0,0,0,-1);
    const a=index===8?7:index<=6?index:5;
    const b=next===8?7:next<=6?next:a;
    glassLayers.value.set(a,b,a===b?0:fade,index===8?1:0);
    glassLight.value.set(index===0?1.69:index===4?1.22:index===8?1.29:.89,
      index===4?1.40:index===0?1.84:index===8?1.94:.87,index===0?.023:index===4?.018:.009);
  }

  const batches=new Map();
  let deckAlpha=1;
  // Fade the *original* mapped surfaces. Routing asphalt into the generic
  // unlit transparency batch would lose all reflections on the first frame.
  const retiring=new Map();
  function fadeBatch(kind,base){
    const material=base.material.clone();
    material.onBeforeCompile=base.material.onBeforeCompile;
    material.customProgramCacheKey=base.material.customProgramCacheKey;
    material.transparent=true;
    material.forceSinglePass=true;
    // A dissolving deck must not punch a hard-edged hole in the sky,
    // rain or glass canopy via the shared depth buffer.
    material.depthWrite=false;
    const geometry=new T.BufferGeometry();
    const mesh=new T.Mesh(geometry,material);
    mesh.frustumCulled=false;
    mesh.renderOrder=2.5;
    mesh.receiveShadow=base.mesh.receiveShadow;
    scene.add(mesh);
    const batch={geometry,material,mesh,unlit:base.unlit,fields:base.fields,count:0,capacity:0};
    retiring.set(kind,batch);
    return batch;
  }
  const palette=new Map();
  function rgba(hex) {
    const cached=palette.get(hex);
    if(cached)return cached;
    if(palette.size>=8192)palette.clear();
    const color=new T.Color(hex.slice(0,7));
    const entry=[color.r,color.g,color.b,hex.length===9 ? parseInt(hex.slice(7),16)/255 : 1];
    palette.set(hex,entry);
    return entry;
  }

  const nitroMapTint={value:0};
  const underpass={value:new T.Vector4()};
  const roadGlow={value:new T.Color()};
  const skyReflection={value:new T.Color()};
  const wetness={value:0};
  // Amount of surface water, time in simulation seconds, and direct light
  // reflected by the surface, all independent of the resolution scale.
  const filmWater={value:new T.Vector2()}, reflectedSun={value:new T.Vector3()};
  const reflectedTint={value:new T.Color()}, bounceTint=new T.Color();
  const windowEnd={value:0};
  const citySheen={value:0};
  const paving={value:surfaceMap(window.trackSurfaceMap,true)};
  // The racing surface is almost parallel to the line of sight. Give only its
  // two colour layers extra anisotropy; keep the side scenery at the old cost.
  paving.value.anisotropy=textures.asphalt.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  const district={value:0};
  const waterTime={value:-1},waterRays={value:surfaceMap(window.waterRays,true)};
  const mirrorTarget=new T.WebGLRenderTarget(1,1);
  const reflectedView=new T.PerspectiveCamera();
  reflectedView.matrixAutoUpdate=false;
  reflectedView.layers.set(2);
  const mirrorPlane={value:new T.Vector4()};
  const reflection={value:mirrorTarget.texture},reflectionWeight={value:0};
  const reflectorMaterials=new Map();
  const mirrorPass=[];
  function registerReflector(mesh) {
    const source=mesh.material;
    const key=source.map || null;
    if(!reflectorMaterials.has(key)) {
      const proxy=new T.MeshBasicMaterial({map:key,vertexColors:true,side:T.DoubleSide,alphaTest:source.alphaTest});
      proxy.onBeforeCompile=shader=>{
        shader.uniforms.mirrorPlane=mirrorPlane;
        shader.vertexShader="uniform vec4 mirrorPlane; varying float belowRoad;\n"+shader.vertexShader;
        shader.vertexShader=shader.vertexShader.replace("#include <project_vertex>",
          "#include <project_vertex>\nbelowRoad=dot(mirrorPlane,mvPosition);");
        shader.fragmentShader="varying float belowRoad;\n"+shader.fragmentShader;
        shader.fragmentShader=shader.fragmentShader.replace("#include <clipping_planes_fragment>",
          "if(belowRoad>.075) discard;");
      };
      reflectorMaterials.set(key,proxy);
    }
    mesh.layers.enable(2);
    mirrorPass.push({mesh,source,proxy:reflectorMaterials.get(key)});
  }
  function reflectRoad(plane,pw,ph,orbital) {
    const {x,y,z,w}=mirrorPlane.value.copy(plane);
    // Reflect the camera in the tangent plane below the car, including road grade.
    reflectedView.matrix.set(1-2*x*x,-2*x*y,-2*x*z,-2*x*w,
      -2*y*x,1-2*y*y,-2*y*z,-2*y*w,-2*z*x,-2*z*y,1-2*z*z,-2*z*w,0,0,0,1);
    reflectedView.matrixWorldNeedsUpdate=true;
    reflectedView.projectionMatrix.copy(camera.projectionMatrix);
    reflectedView.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    const scale=orbital ? Math.min(.24,392/pw,230/ph) : Math.min(.33,560/pw,330/ph);
    mirrorTarget.setSize(Math.max(1,Math.round(pw*scale)),Math.max(1,Math.round(ph*scale)));
    const shadowUpdate=renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate=false;
    for(const entry of mirrorPass) entry.mesh.material=entry.proxy;
    try {
      renderer.setRenderTarget(mirrorTarget);
      renderer.render(scene,reflectedView);
    } finally {
      for(const entry of mirrorPass) entry.mesh.material=entry.source;
      renderer.shadowMap.autoUpdate=shadowUpdate;
    }
  }
  // Vehicle axes share the view-space frame of the road mesh. Projecting
  // fragments into this frame keeps contact and light aligned through a drift.
  const carPose={value:vehicle.matrix},groundLoad={value:0};
  const coolRim=new T.Color(0xcee8ff);

  // A single opaque sheet for all of the castle's glass and woven standards.
  // Lead came, tesserae and embroidery are drawn only on first use.
  function palaceAtlas(){
    const sheet=document.createElement("canvas");
    sheet.width=2048;sheet.height=1024;
    const g=sheet.getContext("2d");
    const ink="#17162e",gold="#edbc65",cream="#fff0bd",tau=2*Math.PI;
    const glass=[
      ["#132854","#379cc9","#99f5ff","#ffe7ab","#f4a35c"],
      ["#262052","#6258c4","#8bdcff","#ffd7ec","#e775bc"],
      ["#521b4c","#c53b6a","#ff995f","#fff3aa","#ffcc61"],
      ["#400f32","#ad234a","#ff5744","#ffd483","#ff956c"]
    ];
    const paint=(color,line=ink,w=0)=>{
      if(color){g.fillStyle=color;g.fill()}
      if(w){g.strokeStyle=line;g.lineWidth=w;g.stroke()}
    };
    const disk=(x,y,r,c,l,w)=>{g.beginPath();g.arc(x,y,r,0,tau);paint(c,l,w)};
    function star(x,y,r,n,c,thick=.35){
      g.beginPath();
      for(let j=0;j<2*n;j++){
        const a=j*Math.PI/n,p=j%2?r*thick:r;
        g.lineTo(x+Math.sin(a)*p,y+Math.cos(a)*p);
      }
      g.closePath();paint(c);
    }
    function rose(x,y,r,p){
      g.save();g.translate(x,y);g.scale(r/180,r/180);
      disk(0,0,179,ink,gold,3);
      disk(0,0,168,p[0],p[3],4);
      for(let j=0;j<16;j++){
        g.beginPath();g.moveTo(0,-38);
        g.bezierCurveTo(-6,-68,-45,-111,0,-145);
        g.bezierCurveTo(45,-111,6,-68,0,-38);
        paint(p[1+j%2],gold,2.1);
        g.beginPath();g.moveTo(0,-56);g.lineTo(11,-99);g.lineTo(0,-126);
        g.lineTo(-11,-99);g.closePath();paint(j%2?p[4]:p[3],ink,2.4);
        disk(0,-155,6,p[3],gold,1.9);
        disk(28,-140,8,p[2],ink,2);
        g.rotate(tau/16);
      }
      disk(0,0,61,p[0],gold,5);
      star(0,0,57,8,p[4],.47);star(0,0,52,4,cream,.23);
      disk(0,0,14,p[2],ink,4);disk(0,0,8,cream);
      g.restore();
    }
    const arch=(x,y,w,h)=>{
      g.beginPath();g.moveTo(x-w,y+h);g.lineTo(x-w,y+w*1.5);
      g.quadraticCurveTo(x-w,y+w*.6,x,y);
      g.quadraticCurveTo(x+w,y+w*.6,x+w,y+w*1.5);
      g.lineTo(x+w,y+h);g.closePath();
    };
    g.fillStyle=ink;g.fillRect(0,0,sheet.width,sheet.height);
    for(let i=0;i<4;i++){
      const p=glass[i];
      rose(192+i*384,192,187,p);
      g.save();g.translate(i*256,384);
      arch(128,10,121,618);paint(p[0],gold,6);
      arch(128,25,110,591);paint(p[1],p[3],5);
      g.save();g.clip();
      for(let row=0;row<21;row++)for(let col=-1;col<8;col++){
        const x=col*40+(row%2)*20,y=row*32;
        g.beginPath();g.moveTo(x,y-32);g.lineTo(x-20,y);g.lineTo(x,y+32);g.lineTo(x+20,y);g.closePath();
        paint(p[1+((row*53+col*23+row*col)%5+5)%3],ink,3);
      }
      g.restore();
      for(const dx of [-66,0,66]){
        const x=128+dx,top=dx?248:207;
        arch(x,top,30,614-top);paint(p[0],gold,4);
        arch(x,top+14,21,592-top);paint(p[dx?2:4],ink,3);
        for(let j=0;j<5;j++){
          const y=top+59+j*62;
          star(x,y,21,4,p[0],.53);star(x,y,14,4,p[3]);
          g.fillStyle=ink;g.fillRect(x-24,y+28,48,4);
        }
      }
      rose(128,158,74,p);star(128,72,24,4,cream);
      g.restore();
    }
    for(let j=0;j<2;j++){
      g.save();g.translate(1024+j*256,384);
      const velvet=g.createLinearGradient(0,0,256,0);
      [0,.12,.26,.51,.71,.88,1].forEach((t,i)=>velvet.addColorStop(t,
        (j?["#530e2b","#ac1d39","#690e2d","#bf2944","#7a1233","#d5374f","#580d2a"]:
           ["#20143b","#613b9b","#351f68","#8053ad","#381968","#602e8b","#271644"])[i]));
      g.fillStyle=velvet;g.fillRect(0,0,256,640);
      for(const x of [14,27,229,242]){
        g.fillStyle=gold;g.fillRect(x,0,x===14||x===242?6:2,551);
      }
      for(let k=0;k<3;k++){
        g.beginPath();g.moveTo(0,461+k*21);g.lineTo(128,558+k*21);g.lineTo(256,461+k*21);
        paint(null,gold,k===1?9:3);
      }
      for(const y of [66,105,148,443,483])star(128,y,y===148?19:9,4,cream);
      disk(128,288,71,null,gold,5);disk(128,288,61,null,gold,2);
      star(128,288,94,8,gold,.38);star(128,288,118,4,cream,.12);
      disk(128,288,21,ink,gold,4);star(128,288,18,4,cream);
      for(let n=0;n<4;n++)for(const dir of [-1,1]){
        g.beginPath();g.moveTo(128+dir*(38+n*8),379-n*4);
        g.quadraticCurveTo(128+dir*(72+n*9),355-n*5,128+dir*(83+n*6),312-n*10);
        paint(null,gold,4);
      }
      g.restore();
    }
    // Paired carved doors and a dark lancet with a gilded sunburst.
    for(let j=0;j<2;j++){
      g.save();g.translate(1536+j*256,384);
      arch(128,10,122,629);paint("#6a5561",gold,7);
      arch(128,24,110,615);paint(ink,cream,3);g.save();g.clip();
      if(!j){
        const oak=g.createLinearGradient(0,0,0,640);
        oak.addColorStop(0,"#160d26");oak.addColorStop(.5,"#6a352f");oak.addColorStop(1,"#331728");
        g.fillStyle=oak;g.fillRect(0,0,256,640);
        for(let x=22;x<248;x+=13){
          g.fillStyle="#1b0c20";g.fillRect(x,0,3,640);
          g.fillStyle="#98633a";g.fillRect(x+3,0,2,640);
        }
        for(const x of [20,121,132,231]){
          g.fillStyle=gold;g.fillRect(x,0,4,640);
        }
        for(const y of [212,251,449,572,618]){
          g.fillStyle=ink;g.fillRect(0,y,256,23);
          g.fillStyle=gold;g.fillRect(0,y+3,256,2);
          for(let x=34;x<240;x+=26)disk(x,y+12,3,cream);
        }
        for(const x of [78,178]){
          star(x,357,41,4,gold,.35);disk(x,374,19,ink,cream,4);disk(x,358,8,gold);
        }
        rose(128,144,52,glass[2]);
      }else{
        arch(128,39,96,601);paint("#351f40","#e6aa55",7);
        for(const x of [54,74,182,202]){
          g.fillStyle=gold;g.fillRect(x,176,3,463);
        }
        for(const y of [163,525])star(128,y,42,8,gold,.33);
        for(const y of [231,465,562,609])disk(128,y,6,cream);
        rose(128,347,91,glass[2]);
        star(128,347,117,4,cream,.09);
      }
      g.restore();g.restore();
    }
    const tex=new T.CanvasTexture(sheet);
    tex.colorSpace=T.SRGBColorSpace;
    tex.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
    return tex;
  }

  function batchFor(kind,transparent) {
    const key=transparent ? "transparent" : kind;
    const signage=kind==="districtSign", stained=kind==="palaceGlass";
    if(stained && !textures.palaceGlass) textures.palaceGlass=palaceAtlas();
    if(signage&&!textures.districtSign) {
      const sheet=new T.CanvasTexture(neonCommercialAtlas());
      sheet.colorSpace=T.SRGBColorSpace;
      sheet.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
      textures.districtSign=sheet;
      // The same texture is shared by every shop. Refresh it only on a language change.
      document.addEventListener("race-language",()=>{
        sheet.image=neonCommercialAtlas();
        sheet.needsUpdate=true;
      });
    }
    const map=kind==="starGlass" ? textures.facade : kind==="showDeck" ? textures.metal : textures[kind]||null;
    const shell=!transparent && (kind==="metal" || kind==="limestone" || kind==="stone");
    const curtain=kind==="facade" || kind==="starGlass";
    const foliage=kind==="grass" || kind==="harvest";
    const unlit=transparent || kind==="light";
    const material=signage || stained ? new T.MeshBasicMaterial({map,side:T.DoubleSide,vertexColors:true}) : unlit
      ? new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent,depthWrite:!transparent})
      : new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,map,
        roughnessMap:kind==="asphalt" ? asphaltRoughness :
          renderer.shadowMap.enabled ? surfaceRoughness[kind] ?? null : null,
        normalMap:renderer.shadowMap.enabled ? surfaceNormals[kind] ?? null : null,
        normalScale:new T.Vector2().setScalar(({asphalt:.45,stone:.37,limestone:.41,terrain:.81,metal:.175,snow:.66,crystal:.36})[kind] ?? .9),
        envMapIntensity:kind==="crystal" ? .59 : kind==="metal" ? .54 : curtain ? .18 : .091,
        roughness:kind==="crystal" ? .58 : kind==="metal" ? .49 : kind==="asphalt" ? .9 : curtain ? .38 : shell ? .84 : 1,
        metalness:kind==="metal" ? .63 : curtain ? .08 : 0});
    if(foliage) material.alphaTest=.32;
    material.customProgramCacheKey=()=>key;
    material.onBeforeCompile=shader=>{
      if(stained) shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>",
        "outgoingLight*=1.32;\n#include <opaque_fragment>");
      if(signage) shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>",
        "outgoingLight*=vMapUv.x<.5?1.91:1.45;\n#include <opaque_fragment>");
      if(kind==="asphalt" && !unlit) {
        Object.assign(shader.uniforms,{paving,district,waterTime,waterRays,underpass});
        shader.fragmentShader="uniform sampler2D paving, waterRays; uniform float district, waterTime; uniform vec4 underpass;\n"+shader.fragmentShader;
        Object.assign(shader.uniforms,{reflection,reflectionWeight,mirrorPlane,framePixel:post.uniforms.pixel});
        shader.fragmentShader="uniform sampler2D reflection; uniform float reflectionWeight; uniform vec4 mirrorPlane; uniform vec2 framePixel;\n"+shader.fragmentShader;
        Object.assign(shader.uniforms,{filmWater,reflectedSun,reflectedTint,roadGlow,skyReflection,wetness,carPose,groundLoad,windowEnd,citySheen,jetState});
        shader.fragmentShader="uniform vec2 filmWater; uniform vec3 reflectedSun,reflectedTint,roadGlow, skyReflection; uniform mat4 carPose; uniform vec4 jetState; uniform float groundLoad, wetness, windowEnd, citySheen;\n"+shader.fragmentShader;
        shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>",`
          #include <map_fragment>
          #ifdef USE_NORMALMAP
          vec2 microUv=mat2(.83,.56,-.56,.83)*vMapUv*2.84;
          float grain=texture2D(map,microUv).r;
          float aggregate=texture2D(map,vMapUv*.32+vec2(.72,.52)).r;
          float aggregateMix=clamp(.18+grain*1.57+aggregate*.94,.55,1.92);
          diffuseColor.rgb*=aggregateMix;
          float binder=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
          diffuseColor.rgb=mix(vec3(binder),diffuseColor.rgb,.68);
          #endif`);
        shader.uniforms.asphaltGrain={value:surfaceRoughness.asphalt || asphaltRoughness};
        shader.fragmentShader="uniform sampler2D asphaltGrain;\n"+shader.fragmentShader;
        shader.fragmentShader=shader.fragmentShader.replace("#include <roughnessmap_fragment>",`
          vec2 street=vMapUv*4.3;
          vec3 surface=texture2D(paving,street/vec2(30.,48.)+vec2(.5,0.)).rgb;
          float pool=smoothstep(.24,.73,surface.b);
          #include <roughnessmap_fragment>
          #ifdef USE_NORMALMAP
          float stoneRough=texture2D(asphaltGrain,vMapUv).g;
          // Tar fills the valleys before the crowns of the aggregate. Wet
          // pockets stay smooth; the stones sticking out remain rough.
          roughnessFactor+=.52*(stoneRough-.70)+.17*(.32-grain)-wetness*(.025+.185*pool);
          #endif
          roughnessFactor=clamp(roughnessFactor,.78-.38*wetness,.97);`);
        shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>",`
          float rainFilm=filmWater.x;
          float openWater=0.;
          vec2 capillary=vec2(0.);
          // Static pools live in road metres. Two incommensurate scales break
          // repetition across paving sections, even on very long straights.
          if(rainFilm>.001){
            vec2 basin=street*mat2(.023,.008,-.012,.043);
            float level=texture2D(paving,basin+vec2(.185,.732)).b;
            float silt=texture2D(roughnessMap,basin.yx*vec2(4.71,3.9)).g;
            float depthField=pool*.48+level*.71+.54*(silt-.70);
            openWater=smoothstep(.46,.73,depthField)*rainFilm;
            pool=mix(pool,openWater,rainFilm*.73);
            #ifdef USE_NORMALMAP
            // Local ringlets only in nearby pools; taper below pixel footprint.
            if(vViewPosition.z<34. && openWater>.03){
              vec2 q=street*1.63;
              vec3 seed=fract(floor(q).xyx*vec3(.1031,.11369,.13787));
              seed+=dot(seed,seed.yzx+19.19);
              vec3 drop=fract((seed.xxy+seed.yzz)*seed.zyx);
              vec2 radius=fract(q)-.5-(drop.xy-.5)*.34;
              float cycle=filmWater.y*(1.2+drop.x*1.32)+drop.z;
              float phase=fract(cycle);
              // Each impact lands in a new part of this cell. The secondary
              // wave loses energy and dies out before the next one appears.
              radius+=.072*sin(floor(cycle)*vec2(2.39,3.53)+drop.xy*6.28);
              float d=length(radius);
              float band=1.-smoothstep(.009,.071,abs(d-.247*phase));
              band+=.47*(1.-smoothstep(.008,.043,abs(d-.163*phase)))*phase;
              capillary=radius*(band*(1.-phase)*smoothstep(.36,.86,openWater)*(1.-smoothstep(14.,34.,vViewPosition.z)));
            }
            #endif
          }
          float grazing=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
          float sheen=(.038+.962*grazing*grazing)*wetness;
          float grit=texture2D(roughnessMap,vRoughnessMapUv*vec2(.42,.17)).g;
          float patches=mix(smoothstep(.54,.91,grit),pool,.67);
          patches=mix(patches,.15*patches+.85*openWater,rainFilm*.73);
          float shoulder=abs(vMapUv.x*4.3);
          float wheel=abs(mod(shoulder+2.,4.)-2.);
          float paintWidth=min(.48,fwidth(street.x));
          float wear=(1.-smoothstep(.056,.48+paintWidth,abs(wheel-.87)))*
            (1.-smoothstep(.20,.47,paintWidth));
          float contact=1.-smoothstep(13.15,14.20,shoulder);
          float trackMark=texture2D(roughnessMap,vRoughnessMapUv*vec2(1.63,.097)).g;
          float dust=smoothstep(10.8,13.6,shoulder+(trackMark-.72)*2.);
          // Separate rubber-polished wheel paths from matte stone shoulders.
          // Broad shifts remain in road coordinates when fine detail mips out.
          float localDetail=1.-smoothstep(12.,56.,vViewPosition.z);
          float pressed=smoothstep(.41,.94,.98-grit+.51*patches+.26*wear);
          float seal=clamp((surface.r-.48)*2.+(grit-.72)*1.75,-.64,.65);
          float enamel=clamp(.81+.28*pressed+.12*wear+.22*openWater+
            localDetail*(.11*seal+.22*(trackMark-.72)),.53,1.33);
          // Patchy water film breaks the long, uniform mirror down the lane.
          float runoff=clamp(.58+.52*pool+.15*pressed+.14*openWater,.58,1.18);
          sheen*=enamel*runoff;
          float shoulderOcclusion=smoothstep(8.8,14.35,shoulder)*.24+
            smoothstep(12.36,13.98,shoulder)*(.145+.093*localDetail);
          float rut=wear*(.43+smoothstep(.47,.94,trackMark))*(.41+.59*localDetail);
          outgoingLight*=1.-.165*rut;
          // Gently roughen dry patches. Smooth films stay mirror-like.
          sheen*=mix(.81,1.04,smoothstep(.06,.73,openWater+.46*pool));
          outgoingLight*=mix(.60,1.,contact)*(1.-wear*.18)*(1.+(grit-.72)*.88+(trackMark-.72)*.61);
          outgoingLight*=clamp(2.13*surface.r,.38,1.57)*(1.-.39*wetness*pool);
          #ifdef USE_NORMALMAP
          // Tarmac gets rolled in adjacent strips. Damp aggregate darkens at
          // the joints, then fades to the mean before the seams alias.
          float edgeDistance=abs(fract((street.x+.023*(grain-.32))/4.+.5)-.5)*4.;
          float joint=(1.-smoothstep(.006,.037,edgeDistance))*(1.-smoothstep(8.,46.,vViewPosition.z));
          float gravel=smoothstep(.17,.67,grain)*smoothstep(.49,.8,grit);
          outgoingLight*=1.-joint*(.16+.29*pool);
          outgoingLight+=vec3(.013,.015,.017)*gravel*(1.-wetness*.7);
          #endif
          outgoingLight+=vec3(.029,.021,.014)*dust*grit*(1.-wetness);
          vec3 paint=abs(street.x)>12.61?vec3(.77,.47,.14):vec3(.73,.8,.85);
          // Absorption in wet asphalt preserves the value separation of the lane paint.
          outgoingLight*=1.-.14*rainFilm-.24*openWater;
          float litPaint=.171+min(.47,2.*outgoingLight.g);
          outgoingLight=mix(outgoingLight,paint*litPaint,surface.g*clamp(.89+(.5-grit)*.4,.59,.94));
          if(waterTime>=0.){
            vec2 wave=street*.051;
            float ripple=texture2D(waterRays,wave+waterTime*vec2(.012,.017)).r;
            ripple+=texture2D(waterRays,vec2(-wave.y,wave.x)*.86+waterTime*vec2(-.014,.021)).r;
            outgoingLight+=vec3(.045,.175,.20)*ripple*(.32+.74*pool);
          }
          float spill=smoothstep(7.,14.8,shoulder);
          float lamp=fract(vMapUv.y*4.3/24.);
          #ifdef USE_NORMALMAP
          // Saturated light reflected from the guide strips, broken by
          // the same troughs that hold surface water. Fades past 90m.
          float vergeReturn=smoothstep(10.1,14.4,shoulder)*(1.-smoothstep(28.,90.,vViewPosition.z));
          outgoingLight+=roadGlow*vergeReturn*sheen*(.036+.35*patches+.092*pressed);
          #endif
          float streak=1.-smoothstep(.0,.42,abs(lamp-.5));
          vec3 sky=mix(skyReflection,vec3(.47,.55,.67),.23+.084*citySheen);
          outgoingLight+=sheen*(.063+.82*patches+.20*wear)*
            (sky*.23+roadGlow*spill*spill*(.185+streak*.93));
          // The broad solar highlight follows the real view and the changing
          // grade. Use existing direct illumination to respect bridge shadows.
          vec3 specRay=reflect(-normalize(vViewPosition),normal);
          float alignment=max(0.,dot(specRay,reflectedSun));
          float lobe=alignment*alignment;
          lobe*=lobe; lobe*=lobe; lobe*=lobe; lobe*=lobe;
          float litRoad=clamp(dot(reflectedLight.directDiffuse,vec3(3.6)),.0,1.);
          outgoingLight+=reflectedTint*litRoad*lobe*sheen*
            (.096+.24*patches+.40*openWater*lobe*lobe*lobe);
          outgoingLight+=sky*length(capillary)*.86;
          #ifdef USE_NORMALMAP
          if(reflectionWeight>.0) {
            float heightError=abs(dot(mirrorPlane,vec4(-vViewPosition,1.)));
            vec2 screen=gl_FragCoord.xy*framePixel;
            float puddle=smoothstep(.21,.88,patches+.09*wear+.04*openWater);
            float broken=localDetail*(.83-.68*openWater);
            // Dry chip tips break mirrored neon into short vertical slivers.
            float chips=clamp(.52*(stoneRough-.67)+.68*(grain-.32),-.34,.42);
            vec2 scatter=vec2(normal.x*.027,(grit-.72)*.154)*(1.-.84*puddle);
            scatter.y+=chips*.021*broken;
            scatter+=capillary*vec2(.052,.137);
            vec2 spread=vec2(.0021,.020)*(1.-.80*puddle);
            vec4 image=texture2D(reflection,screen+scatter)*.54;
            image+=texture2D(reflection,screen+scatter*.52+spread)*.23;
            image+=texture2D(reflection,screen+scatter*.73-spread)*.23;
            float strength=reflectionWeight*(1.-smoothstep(.10,1.39,heightError))*
              (1.-smoothstep(48.,135.,vViewPosition.z))*(.53+.47*spill);
            // Replace diffuse light where the reflected geometry occludes sky.
            // Keep a sharp centre and broaden the bright end of a reflected lamp.
            float fres=strength*sheen*(.23+1.91*puddle+.14*wear+.15*rainFilm);
            fres*=1.+broken*(.62*chips+.22*seal);
            outgoingLight*=1.-min(.69,fres*.58)*image.a;
            float reflectedWhite=min(image.r,min(image.g,image.b));
            vec3 chromaBounce=max(image.rgb-vec3(reflectedWhite),vec3(0.));
            outgoingLight+=fres*(image.rgb*(.81+.27*image.rgb)+.26*chromaBounce*district);
          } else if(citySheen>.0) {
            float ray=vMapUv.y*.173+sign(vMapUv.x)*(.24+shoulder*.092)+.26*normal.x;
            float pane=1.-smoothstep(.03,.28,abs(fract(ray*2.)-.5));
            float glint=smoothstep(.57,.97,trackMark)*(.25+pane)*spill;
            outgoingLight+=citySheen*sheen*glint*mix(vec3(.26,.52,.94),vec3(1.,.64,.28),smoothstep(.1,.9,streak));
          }
          #endif
          if(district>.01){
            float side=smoothstep(-2.,2.,street.x);
            float rail=street.y*.052+street.x*.035+normal.x*.22;
            vec3 neon=mix(vec3(.035,.49,.95),vec3(.99,.12,.32),side);
            float band=1.-smoothstep(.03,.46,abs(fract(rail)-.5));
            float bleed=pow(shoulder/15.,2.)*(.032+.44*pool)*(.18+band);
            outgoingLight+=neon*district*bleed*(.42+.58*grit);
            // Water films carry the coloured kerb light into the wheel paths.
            float returnPool=smoothstep(.31,.82,pool+.136*wear);
            float returnLight=(.017+.13*band*band)*returnPool*(.15+.85*spill);
            outgoingLight+=neon*returnLight*district*sheen;
          }
          if(windowEnd>0.) {
            vec2 road=vMapUv*4.3;
            float daylight=smoothstep(160.,305.,road.y)*smoothstep(24.,184.,windowEnd-road.y);
            float bay=abs(fract((road.y+road.x*.35+1.)/12.)-.5);
            float lightBand=1.-smoothstep(.27,.50,bay);
            float spread=smoothstep(-13.,9.,road.x);
            outgoingLight+=vec3(1.,.51,.24)*daylight*spread*(.017+.146*lightBand)*(.57+patches);
          }
          #ifdef USE_NORMALMAP
          // Aggregate sparkle, tar repairs and brushed-in wheel ruts. Analytic
          // attenuation keeps the small relief stable through high-speed bends.
          float nearRoad=localDetail;
          float pebble=smoothstep(.78,.93,trackMark)*smoothstep(.51,.84,grit);
          float laneGlint=smoothstep(.52,.93,normal.y)*smoothstep(.20,.82,pool)*sheen;
          float rolled=(trackMark-.68)*.77+(grit-.7)*.59;
          outgoingLight*=1.+nearRoad*clamp(rolled,-.21,.27);
          outgoingLight+=skyReflection*(laneGlint*(.036+.18*pebble)*nearRoad);
          if(windowEnd>0.) {
            float sunWindow=smoothstep(14.,86.,street.y)*smoothstep(36.,193.,windowEnd-street.y);
            float projection=abs(fract((street.y+.48*street.x)/36.+.38)-.5);
            float slat=(1.-smoothstep(.02,.047,projection))+.37*(1.-smoothstep(.002,.014,abs(projection-.073)));
            float dispersion=smoothstep(-13.,6.,street.x);
            outgoingLight*=1.-.23*slat*sunWindow;
            outgoingLight+=vec3(.99,.35,.135)*(.047+.17*pool)*dispersion*sunWindow*(1.-slat);
            outgoingLight+=vec3(.08,.19,.43)*(.044+.083*pool)*(1.-dispersion)*sunWindow;
          }
          #endif
          // Gentle highlight shoulder for sunrise on snow and glass. Keep
          // specular colour while recovering the asphalt relief under it.
          float roadLuma=dot(outgoingLight,vec3(.2126,.7152,.0722));
          float peak=max(0.,roadLuma-.26);
          outgoingLight*=1.-peak/(1.01+peak)*.88;
          outgoingLight*=1.-shoulderOcclusion;
          if(underpass.w>0.){
            float here=street.y+.15*street.x;
            float entrance=min(here-underpass.x,underpass.y-here);
            float beams=here-underpass.z;
            float slit=smoothstep(1.1,5.2,abs(street.x+1.2));
            float gallery=min(beams,64.-beams);
            float shade=max(.64*smoothstep(-5.,7.,entrance),
                (.30+.23*slit)*smoothstep(-7.,5.,gallery));
            shade*=underpass.w;
            outgoingLight*=vec3(1.)-vec3(.96,.81,.64)*shade;
            outgoingLight+=vec3(.009,.038,.054)*spill*shade;
          }
          #ifdef USE_NORMALMAP
          float aggregateEdge=clamp((grain-.32)*.98+(surface.r-.48)*.75+
            (stoneRough-.68)*.65,-.35,.37);
          outgoingLight*=1.+localDetail*aggregateEdge*(.77-.43*openWater);
          #endif
          // The shader receives the same vehicle basis used by the meshes,
          // so all four patches and both lamps follow the actual body yaw.
          if(groundLoad>.001) {
            vec3 relative=-vViewPosition-carPose[3].xyz;
            vec2 aim=vec2(dot(relative,carPose[0].xyz),-dot(relative,carPose[2].xyz));
            float load=clamp(groundLoad*1.515,0.,1.);
            if(abs(aim.x)<4. && abs(aim.y)<12.){
              // A rounded penumbra beneath the sill, with a tighter footprint
              // at each tyre. The contact shadow lifts first during a jump.
              vec2 body=max(abs(aim)-vec2(.70,1.91),0.);
              float radius2=dot(body,body);
              float wide=1.-smoothstep(.015,1.97,radius2);
              float tight=1.-smoothstep(.014,.42,radius2);
              vec2 tire=(abs(aim)-vec2(.99,1.41))*vec2(2.46,1.77);
              float tireMask=1.-smoothstep(.005,1.,dot(tire,tire));
              float bite=load*load;
              outgoingLight*=(1.-.38*load*wide)*(1.-.62*bite*tight)*(1.-.72*bite*tireMask);
              // Damp roads mirror the two lights into the wheel paths.
              // Surface relief fragments their highlights instead of a flat glow.
              float aft=max(0.,-aim.y-2.);
              // Lamps start at the bumper. At grazing incidence their
              // reflection stretches back toward the viewer, even mid-drift.
              float lampRay=aim.x-.74*aft*carPose[0].z;
              float spread=abs(lampRay)+(.16+.04*aft)*(trackMark-.72);
              float breakup=clamp(.64+.25*seal+2.3*(grit-.72),.22,1.16);
              float ribbon=abs(spread-.81);
              // Keep the red centre strip reflected between the outer lamps.
              ribbon=min(ribbon,.32*spread+.23);
              float halo=exp(-aft*.89-3.42*ribbon);
              float strip=exp(-aft*(1.-.52*wetness)-7.2*ribbon)*breakup;
              float poolLight=.45*patches+.55*openWater;
              float tail=halo*(.044+.19*wetness)+strip*(.017+.31*wetness+.29*poolLight*wetness);
              tail*=smoothstep(.0,.66,wetness)*.55+.45;
              tail*=smoothstep(1.74,2.47,-aim.y)*(1.-smoothstep(7.,11.,aft));
              tail*=clamp(.98+.78*seal+1.97*(trackMark-.72),.25,1.56);
              outgoingLight+=vec3(1.,.033,.009)*tail*load*1.22;
              // Reuse the tyre contact and wetness terms for both exhausts.
              if(jetState.z>0. && aft<jetState.y+1. && aim.y< -2.){
                float dz=max(0.,aft-.33);
                float dx=abs(aim.x-dz*jetState.w)-.78;
                float spot=exp2(-dx*dx*(4.3-.5*dz));
                float spill=spot*load*jetState.z*breakup*(.18+.31*wetness);
                spill*=smoothstep(0.,.46,aft)*(1.-smoothstep(.45*jetState.y,jetState.y+.62,dz));
                outgoingLight+=mix(vec3(.08,.43,1.6),vec3(1.39,.32,.032),smoothstep(.29,1.27,dz))*spill;
              }
            }
            // Both lobes track the steering axis, merging on the far tarmac.
            if(aim.y>1.75 && aim.y<37.){
              float ramp=smoothstep(1.75,5.,aim.y)*(1.-smoothstep(8.,37.,aim.y));
              float aperture=.48+.159*aim.y;
              float delta=(abs(aim.x)-.78-.024*aim.y)/aperture;
              float cone=ramp/(1.+delta*delta*1.42);
              float hot=cone*cone*(1.-smoothstep(8.,23.,aim.y));
              float lights=.07+.93*district;
              outgoingLight+=groundLoad*lights*vec3(.122,.176,.25)*(cone+.63*hot)*(.94+.31*seal);
            }
          }
          #include <opaque_fragment>`);
      }
      if(!unlit && ["metal","rock","stone","limestone","snow","crystal","terrain","verge"].includes(kind)) {
        // A single linear, mipmapped tile. Red: mineral clouds. Green: folded
        // strata, also read vertically for water runs. Blue: fractured seams.
        // Use the same world-space UVs as the existing material through bends.
        shader.uniforms.weatherTile=weatherTile;
        shader.fragmentShader="uniform sampler2D weatherTile;\n"+shader.fragmentShader;
        const metal=kind==="metal",ice=kind==="crystal",snow=kind==="snow";
        const meadow=kind==="terrain" || kind==="verge";
        const bed=kind==="rock" || kind==="limestone";
        const domain=metal ? "vMapUv.yx*vec2(.54,1.28)" : meadow ? "vMapUv*vec2(.45,.56)" :
          ice ? "vMapUv*vec2(.65,.35)" : "vMapUv*vec2(.53,.48)";
        shader.fragmentShader=shader.fragmentShader.replace("#include <roughnessmap_fragment>",`
          #include <roughnessmap_fragment>
          #ifdef USE_ROUGHNESSMAP
          vec3 veins=texture2D(weatherTile,${domain}).rgb;
          float field=veins.r-.5, foldLine=veins.g-.5;
          float seam=veins.b;
          ${meadow ? `
            // Large soil and grass patches carry through the distance mips.
            diffuseColor.rgb*=mix(vec3(.657,.632,.509),vec3(1.44,1.36,1.10),veins.r);
            diffuseColor.rgb*=1.+.27*foldLine-.172*seam;
            roughnessFactor=clamp(roughnessFactor+.075+.18*field,.73,1.);
          ` : ice ? `
            roughnessFactor=clamp(roughnessFactor+.43*field+.21*seam,.29,.78);
          ` : `
            vec2 rotated=mat2(.8,-.6,.6,.8)*vMapUv;
            float grain=texture2D(map,rotated*2.71).g;
            float recess=1.-smoothstep(.09,.62,grain);
            ${metal ? `
              // Satin alloy with a comparatively clean brushed face. The broad
              // mill marks affect gloss more than pigment, even in the shade.
              float anodised=clamp(.37-.67*field-.27*foldLine+.22*recess,0.,1.);
              diffuseColor.rgb*=mix(vec3(1.16,1.14,1.10),vec3(.91,.94,.99),anodised);
              diffuseColor.rgb*=.974+.071*grain+.053*foldLine;
              // Brushed faces pick up narrower glints than oxidised recesses.
              float rolledSurface=clamp(.58+.72*field-.33*recess,0.,1.);
              roughnessFactor=clamp(.282+.334*roughnessFactor+.196*anodised+
                .055*seam-.094*rolledSurface,.272,.79);
            ` : shell ? `
              // Keep mortar and the slab's intrinsic variation. Coarse cracked
              // rock and high-frequency erosion are reserved for natural cliffs.
              float jointDepth=1.-smoothstep(.13,.57,sampledDiffuseColor.g);
              float mineral=.252*field+.145*foldLine+.073*(grain-.62)-.121*jointDepth;
              diffuseColor.rgb*=vec3(1.09,1.078,1.052)+mineral-.038*seam;
              roughnessFactor=clamp(.46+.31*roughnessFactor+.098*jointDepth-.07*field,.59,.86);
            ` : snow ? `
              float pocket=clamp(.30-.59*field-.62*foldLine+.2*seam,0.,1.);
              diffuseColor.rgb*=mix(vec3(1.08,1.06,1.01),vec3(.445,.706,1.01),pocket);
              diffuseColor.rgb*=.90+.21*grain;
              roughnessFactor=clamp(roughnessFactor+.21+.2*field,.58,1.);
            ` : `
              float basin=clamp(.27-.49*field-.68*foldLine+.15*recess,0.,1.);
              diffuseColor.rgb*=mix(vec3(1.17,1.10,1.02),vec3(.59,.63,.69),basin);
              diffuseColor.rgb*=clamp(.84+.35*grain+.28*foldLine-${bed?".37":".19"}*seam,.48,1.36);
              roughnessFactor=clamp(roughnessFactor+.23+.26*basin,.68,1.);
            `}
          `}
          #endif`);
        if(ice)shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>",`
          float iceRim=1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
          #ifdef USE_ROUGHNESSMAP
          // Buried cracks appear behind the fractured upper surface, with
          // the offset limited at grazing angles to keep distant ice stable.
          vec3 behind=texture2D(weatherTile,vMapUv*vec2(.573,.835)+.019*normal.xy).rgb;
          float depth=clamp(.45+.49*field+.28*foldLine+.26*(behind.r-.5),0.,1.);
          float frost=smoothstep(.37,.86,depth+.19*seam);
          outgoingLight*=mix(vec3(.14,.55,.86),vec3(1.26,1.20,1.09),frost);
          outgoingLight+=vec3(.16,.42,.53)*(.28*behind.b+.72*seam)*smoothstep(.17,.70,behind.r+.24*foldLine)*(.84+.38*iceRim);
          float buried=clamp(.53+.78*(behind.g-.5)-.69*field,0.,1.);
          float strata=smoothstep(.27,.77,buried+.34*behind.b);
          float translucent=smoothstep(.29,.94,dot(sunVector,-normalize(vViewPosition)));
          float milky=clamp(.17+behind.b*.57+.42*strata,0.,1.);
          outgoingLight+=vec3(.008,.095,.157)*depth*(.47+.87*strata);
          outgoingLight+=vec3(.116,.474,.535)*translucent*milky*(.105+.79*iceRim);
          outgoingLight*=mix(vec3(.731,.936,1.08),vec3(1.158,1.09,1.03),frost);
          #endif
          outgoingLight+=vec3(.082,.33,.49)*(.045+iceRim*iceRim*.51);
          #include <opaque_fragment>`);
      }
      if(curtain && !unlit) {
        Object.assign(shader.uniforms,{skylineAtlas,glassWorld,glassLayers,glassLight,reflectedSun,reflectedTint,skyReflection});
        shader.fragmentShader=`
          uniform sampler2D skylineAtlas;
          uniform mat3 glassWorld;
          uniform vec4 glassLayers;
          uniform vec3 glassLight,reflectedSun,reflectedTint,skyReflection;
          vec3 sampleDistrict(vec2 tc,vec2 dx,vec2 dy,float row) {
            vec2 st=vec2(tc.x,1.-(row+tc.y)*.125);
            #if __VERSION__ >= 300
              return textureGrad(skylineAtlas,st,dx,dy).rgb;
            #else
              return texture2D(skylineAtlas,st).rgb;
            #endif
          }
        `+shader.fragmentShader;
        // Stagger groups of suites every sixteen floors without moving the
        // mullions. Keep derivatives continuous across the atlas wrap.
        shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>",`
          vec2 floorUV=vMapUv;
          #if __VERSION__ >= 300
            floorUV.x+=floor(floorUV.y)*(13./32.);
            vec4 sampledDiffuseColor=textureGrad(map,floorUV,dFdx(vMapUv),dFdy(vMapUv));
            diffuseColor*=sampledDiffuseColor;
          #else
            #include <map_fragment>
          #endif`);
        shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>",`
          vec3 eyeRay=normalize(vViewPosition);
          vec3 faceNormal=glassWorld*normal;
          vec3 arriving=glassWorld*(-eyeRay);
          vec3 reflected=reflect(-eyeRay,normal);
          vec3 skylineRay=glassWorld*reflected;
          float facing=clamp(abs(dot(normal,eyeRay)),0.,1.);
          vec2 bay=floorUV*vec2(32.,16.);
          vec2 uvInPane=fract(bay);
          vec2 footprint=fwidth(vMapUv)*vec2(32.,16.);
          float sharp=1.-smoothstep(.10,.49,max(footprint.x,footprint.y));
          // The view through each pane is continuous. Slightly different
          // pane alignments break the reflection at real mullions only.
          vec2 cell=floor(bay);
          vec3 noise=fract(cell.xyx*vec3(.1031,.11369,.13787));
          noise+=dot(noise,noise.yzx+19.19);
          vec2 offset=fract((noise.xx+noise.yz)*noise.zy)-.5;
          vec2 env=vec2(.5+atan(skylineRay.x,skylineRay.z)*.159154943,
                        clamp((.82-skylineRay.y)/1.20,.034,.966));
          vec2 dx=dFdx(env),dy=dFdy(env);
          // Unwrap the azimuth seam before computing the mip footprint.
          dx.x-=floor(dx.x+.5);
          dy.x-=floor(dy.x+.5);
          dx.y*=-.125;dy.y*=-.125;
          vec2 pane=uvInPane-.5;
          vec2 misalignment=offset*.76+pane*(.52-.55*dot(pane,pane));
          env+=misalignment*vec2(.00145,.009)*sharp;
          vec3 localSky=sampleDistrict(env,dx,dy,glassLayers.x);
          if(glassLayers.z>.001)
            localSky=mix(localSky,sampleDistrict(env,dx,dy,glassLayers.y),glassLayers.z);
          float high=smoothstep(.67,.98,skylineRay.y);
          float low=smoothstep(-.54,-.16,skylineRay.y);
          localSky=mix(localSky,.29*skyReflection,high);
          localSky=mix(.055*skyReflection,localSky,low);
          // Coated glass retains some colour at normal incidence and
          // becomes increasingly reflective toward a grazing angle.
          float grazing=1.-facing;
          float slope=grazing*grazing;
          float fresnel=.227+.32*slope+.438*slope*slope*grazing;
          float reveal=1.-smoothstep(.17,.65,max(footprint.x,footprint.y));
          vec3 tint=mix(vec3(.69,.91,1.03),vColor.rgb,.44);
          tint=mix(tint,vColor.rgb,glassLayers.w*.83);
          float alignment=max(dot(reflected,reflectedSun),0.);
          vec3 glint=reflectedTint*(.53*pow(alignment,64.)+2.8*pow(alignment,630.));
          float upLight=smoothstep(-.085,.54,skylineRay.y);
          vec3 reflectedGlass=localSky*glassLight.x*(.92+sharp*offset.x*.15+.26*upLight)+glint;
          reflectedGlass+=skyReflection*(.053+.11*upLight)*(.74+.35*facing);
          reflectedGlass*=mix(tint,vec3(1.),fresnel*.76);
          // Preserve the footprint-filtered room lights on distant towers.
          vec3 interior=sampledDiffuseColor.rgb;
          float aperture=.75,frameLine=0.,recess=1.;
          float gasket=0.,header=0.,fin=0.;
          float facingSun=clamp(dot(normal,reflectedSun),0.,1.);
          // A slightly inset glass unit inside a continuous extruded frame.
          // Derivatives come from the unwrapped coordinates, never fract().
          vec2 fw=max(footprint*.57,vec2(.008));
          vec2 seamDistance=min(uvInPane,1.-uvInPane);
          vec2 seat=1.-smoothstep(vec2(.012,.013),vec2(.053,.036)+fw,seamDistance);
          gasket=max(seat.x,seat.y)*reveal;
          header=(1.-smoothstep(.013,.036+fw.y,abs(uvInPane.y-.207)))*reveal;
          vec2 pier=abs(fract(vec2(bay.x*.25,vMapUv.y*2.)+.5)-.5)*vec2(4.,8.);
          fin=(1.-smoothstep(.018,.090+fw.x,pier.x))*reveal;
          #ifdef USE_SHADOWMAP
          vec2 widthPx=max(footprint*.60,vec2(.009));
          vec2 start=smoothstep(vec2(.060,.25)-widthPx,vec2(.060,.25)+widthPx,uvInPane);
          vec2 end=1.-smoothstep(vec2(.969)-widthPx,vec2(.969)+widthPx,uvInPane);
          float clearPane=start.x*start.y*end.x*end.y;
          aperture=mix(aperture,clearPane,sharp);
          // The inner office slides behind the fixed outer lattice.
          float side=dot(arriving,vec3(-faceNormal.z,0.,faceNormal.x));
          vec2 back=uvInPane+vec2(.255*side,.18*arriving.y)/(.51+facing);
          // Squared metal reveals cast a penumbra along the lit side.
          float flank=dot(glassWorld*reflectedSun,vec3(-faceNormal.z,0.,faceNormal.x));
          float pocket=mix(uvInPane.x,1.-uvInPane.x,step(0.,flank));
          float jamb=smoothstep(.04,.145+.14*abs(flank),pocket);
          float lintel=1.-smoothstep(.76,.981,uvInPane.y);
          reflectedGlass*=1.-sharp*(1.-jamb*lintel)*(.23+.29*facingSun);
          vec2 roomUV=(cell+clamp(back,vec2(.11,.29),vec2(.91,.942)))/vec2(32.,16.);
          #if __VERSION__ >= 300
            vec3 rear=textureGrad(map,roomUV,dFdx(vMapUv),dFdy(vMapUv)).rgb;
          #else
            vec3 rear=texture2D(map,roomUV).rgb;
          #endif
          vec2 roomEdge=min(back-vec2(.04,.216),vec2(.99)-back);
          float returnLight=smoothstep(-.015,.08,min(roomEdge.x,roomEdge.y));
          recess=mix(1.,(.38+.62*returnLight)*(.71+.29*jamb*lintel),sharp*clearPane);
          // Room-level detail stays behind the glass. All fine features
          // use the pane footprint to avoid moiré on a distant tower.
          float interiorLod=sharp*clearPane*(1.-smoothstep(.039,.149,footprint.x+footprint.y));
          float valance=smoothstep(.81,.92,back.y)*(1.-smoothstep(.925,.972,back.y));
          float paneDivider=1.-smoothstep(.016,.043+widthPx.x,abs(back.x-.51-.48*offset.x));
          float revealShadow=.22*paneDivider*smoothstep(-.14,.10,offset.y);
          vec3 ceiling=mix(vec3(1.27,.91,.59),vec3(.76,1.04,1.32),smoothstep(-.24,.38,offset.x));
          rear*=vec3(1.)+interiorLod*(ceiling*valance*.79-vec3(revealShadow));
          interior=mix(interior,rear,sharp*clearPane*.93);
          vec2 edges=abs(uvInPane-vec2(.032,.178));
          vec2 line=1.-smoothstep(vec2(.0),vec2(.027,.018)+widthPx,edges);
          frameLine=sharp*max(line.x,line.y);
          #endif
          // Preserve radiance of subpixel windows after the room atlas has
          // been filtered. Otherwise a block loses its lights in the distance.
          float occupied=smoothstep(mix(.023,.071,sharp),mix(.14,.345,sharp),max(interior.r,interior.g));
          vec3 through=interior*(.30+occupied*glassLight.y*(1.+.38*(1.-sharp)))*recess;
          through*=mix(tint,vColor.rgb,.48)*vec3(1.21,1.04,.94);
          // Retain warm indoor lighting through the cool exterior coating.
          vec3 warmReturn=interior*vec3(1.39,.92,.52)*glassLight.y*recess;
          float warmRoom=smoothstep(-.094,.159,interior.r-.84*interior.b);
          float warmPane=occupied*(1.-glassLayers.w)*(.21+.53*warmRoom);
          through=mix(through,warmReturn*vec3(1.20,.958,.90),warmPane);
          through*=mix(vec3(.811,.964,1.15),vec3(1.),warmRoom);
          reflectedGlass*=1.09+.34*upLight;
          // Indexed blind heights and a soft falloff below each lintel.
          float shade=sharp*aperture*(1.-smoothstep(.06,.42,uvInPane.y-.31*offset.y));
          through*=(1.+sharp*offset.y*.36)*(1.-.62*shade);
          vec3 paneLight=mix(through,reflectedGlass,fresnel);
          paneLight+=tint*glassLight.z*(.45+.55*upLight)*(.62+.38*facing);
          // The brushed cap catches the sky, while the gasket beneath it
          // remains dark. Larger fins break up the repeating window grid.
          vec3 trim=mix(tint,vec3(.83,.881,.905),.22*(1.-glassLayers.w));
          vec3 spandrel=.33*outgoingLight+.105*reflectedGlass+.014*trim;
          spandrel*=1.-.40*sharp*(1.-smoothstep(.036,.225,uvInPane.y));
          float bevel=.46+.42*abs(faceNormal.x)+.38*facingSun;
          vec3 cap=trim*(.035+.096*bevel)+.095*reflectedGlass+.067*glint;
          vec3 unit=mix(spandrel,paneLight,aperture);
          unit*=1.-.69*gasket;
          unit=mix(unit,cap*(.49+bevel*.38),fin*.72);
          unit+=cap*(frameLine*.86+header*.66);
          float paneFoot=smoothstep(.044,.79,skylineRay.y);
          vec3 bronze=vec3(.078,.034,.012)*facingSun;
          unit+=reflectedTint*bronze*upLight*(.39+.61*aperture);
          outgoingLight=unit*mix(vec3(.73,.865,1.047),vec3(1.16,1.14,1.04),
            max(paneFoot,.86*occupied)*(1.-glassLayers.w)+glassLayers.w*.47);
          #include <opaque_fragment>`);
      }
      if(foliage && !unlit) {
        shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>",`
          float canopy=smoothstep(.0,.63,vMapUv.y);
          float lightWrap=smoothstep(.18,.83,vMapUv.y+.14*abs(vMapUv.x-.5));
          outgoingLight=outgoingLight*(.56+.52*canopy)+diffuseColor.rgb*(.03+.34*lightWrap);
          outgoingLight*=mix(vec3(.76,.85,.98),vec3(1.08,1.02,.85),lightWrap);
          outgoingLight=mix(outgoingLight,vec3(dot(outgoingLight,vec3(.25,.62,.13))),.24);
          #include <opaque_fragment>`);
      }
      if((kind==="terrain" || kind==="verge") && !unlit) {
        shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>",`
          #include <map_fragment>
          #ifdef USE_NORMALMAP
          vec2 patchUv=mat2(.62,.785,-.785,.62)*vMapUv;
          vec3 undergrowth=texture2D(map,patchUv*.37).rgb;
          diffuseColor.rgb*=clamp(.51+undergrowth*1.09,vec3(.58),vec3(1.44));
          #endif`);
      }
      if(!unlit && ["metal","snow","crystal","limestone","stone","rock"].includes(kind)) {
        shader.uniforms.archWorld=glassWorld;
        shader.fragmentShader="uniform mat3 archWorld;\n"+shader.fragmentShader;
        shader.uniforms.horizonTint=skyReflection;
        shader.uniforms.keyTint=reflectedTint;
        shader.uniforms.sunVector=reflectedSun;
        shader.fragmentShader="uniform vec3 horizonTint,keyTint,sunVector;\n"+shader.fragmentShader;
        const polished=kind==="metal" ? ".23" : kind==="crystal" ? ".20" : kind==="snow" ? ".085" : shell ? ".012" : ".039";
        shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>",`
          vec3 toEye=normalize(vViewPosition);
          float skim=1.-abs(dot(normal,toEye));
          vec3 glintDir=reflect(-toEye,normal);
          float strip=1.-smoothstep(.0,.31,abs(${shell?"(archWorld*glintDir).y":"glintDir.y"}-.11));
          float edgeGlint=max(0.,dot(glintDir,sunVector));
          edgeGlint*=edgeGlint; edgeGlint*=edgeGlint; edgeGlint*=edgeGlint;
          vec3 surround=horizonTint*(.25+.71*strip)+keyTint*edgeGlint*edgeGlint*.78;
          outgoingLight+=surround*${polished}*(.072+.93*skim*skim)*(1.-.67*roughnessFactor);
          #include <opaque_fragment>`);
      }
      if(shell){
        shader.fragmentShader=shader.fragmentShader.replace("#include <normal_fragment_maps>",`
          #include <normal_fragment_maps>
          #ifdef USE_NORMALMAP
          float lodBlend=smoothstep(26.,143.,vViewPosition.z);
          normal=normalize(mix(normal,nonPerturbedNormal,lodBlend*.80));
          roughnessFactor=mix(roughnessFactor,max(.55,roughnessFactor),lodBlend);
          #endif`);
        shader.vertexShader="attribute vec2 panelCoord;\nvarying vec2 panel;\n"+shader.vertexShader;
        shader.vertexShader=shader.vertexShader.replace("#include <begin_vertex>",
          "#include <begin_vertex>\npanel=panelCoord;");
        shader.fragmentShader="varying vec2 panel;\n"+shader.fragmentShader;
        // Resolve a thin lit arris and the darker shoulder behind it. Scale the
        // bevel with distance and fade it where the panel is too small.
        shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>",`
          vec3 skyNormal=archWorld*normal;
          float daylight=smoothstep(-.32,.91,skyNormal.y);
          float softSun=max(0.,dot(sunVector,normal));
          vec3 reflectionDir=archWorld*glintDir;
          ${kind==="metal" ? `
            // Soft reflection of the skyline on brushed plates. Adjacent
            // plates have a shared horizon, including on banked corners.
            float bandLight=1.-smoothstep(.018,.196,abs(reflectionDir.y-.08));
            vec3 anodic=mix(horizonTint,keyTint,.24+.24*softSun);
            vec3 alloy=mix(sqrt(max(diffuseColor.rgb,vec3(.0))),vec3(1.),.15);
            outgoingLight+=anodic*alloy*(.027+.139*bandLight+.089*daylight)*(.58+.74*skim);
          ` : `
            // Porous stone picks up soft bounce, without a white grazing rim.
            outgoingLight+=diffuseColor.rgb*horizonTint*(.061+.168*daylight);
          `}
          #ifdef USE_SHADOWMAP
          vec2 dxPanel=dFdx(panel),dyPanel=dFdy(panel);
          vec2 filterWidth=abs(dxPanel)+abs(dyPanel);
          vec2 dist=min(panel,1.-panel)/max(filterWidth,vec2(.0001));
          float which=step(dist.y,dist.x);
          vec2 axis=mix(vec2(1.,0.),vec2(0.,1.),which);
          float slope=dot(filterWidth,axis);
          vec2 bevel=vec2(dot(dxPanel,axis),dot(dyPanel,axis))*
            (dot(panel,axis)-.5)*2./max(slope,.0001);
          float px=mix(dist.x,dist.y,which);
          float radius=clamp(28./max(vViewPosition.z,1.),.45,2.25);
          float approach=(1.-smoothstep(62.,224.,vViewPosition.z))*(1.-smoothstep(.11,.52,slope));
          float edge=1.-smoothstep(.0,radius*1.2+.6,px);
          float fold=(1.-smoothstep(.0,radius*2.8+1.,px))-edge;
          vec3 aligned=normalize(normal+vec3(bevel,0.)*.89);
          float sunlit=clamp(dot(sunVector,aligned),0.,1.);
          float glimmer=clamp(dot(reflect(-toEye,aligned),sunVector),0.,1.);
          glimmer*=glimmer;glimmer*=glimmer;glimmer*=glimmer;
          float upper=smoothstep(-.48,.86,aligned.y);
          // Separate light falling on a wall from cool reflected light
          // on its underside. Keep window, signage and vehicle colours intact.
          float skylight=smoothstep(-.71,.36,skyNormal.y);
          float exposure=clamp(dot(normal,sunVector),0.,1.);
          float revealLight=.62*skylight+.38*exposure;
          outgoingLight*=mix(vec3(.635,.717,.84),vec3(1.272,1.238,1.167),revealLight);
          // A broad, dim return from the lower edge of recessed pieces.
          float well=smoothstep(.38,1.,panel.y)*(1.-smoothstep(.05,.96,skylight));
          outgoingLight*=1.-.24*well*approach;
          // Soft contact shadows along joints in large wall panels.
          float inset=1.-smoothstep(0.,min(15.,radius*5.),px);
          float room=1.-smoothstep(.042,.24,slope);
          outgoingLight*=1.-approach*room*inset*(.197+.149*(1.-skylight));
          float strength=${kind==="metal"?".83":".19"};
          outgoingLight*=1.+approach*(edge*(sunlit*.36-.112)-fold*.24);
          outgoingLight+=approach*edge*strength*
            ((.003+.40*glimmer+.031*sunlit*sunlit)*keyTint+(.005+.067*upper)*horizonTint);
          #endif
          #include <opaque_fragment>`);
      }
      if(kind==="showDeck"){
        // A stationary car on a calibrated platform. Bake the underbody,
        // contact at each wheel and lamp spill into this floor material only.
        shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>",`
          vec2 q=vMapUv*5.2;
          vec2 load=abs(q)-vec2(.965,1.41);
          vec2 shell=max(abs(q)-vec2(.76,1.67),vec2(0.));
          float ao=1.-smoothstep(.0,.78,length(shell));
          float tyre=1.-smoothstep(.06,.50,length(load*vec2(1.16,.71)));
          float atLight=abs(abs(q.x)-.73);
          float tail=smoothstep(1.73,2.26,-q.y)*exp(-max(0.,-q.y-2.19)*2.27);
          float head=smoothstep(1.54,2.33,q.y)*exp(-max(0.,q.y-2.24)*1.26);
          float polished=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.);
          outgoingLight*=1.-.89*ao;
          outgoingLight*=1.-.97*tyre;
          outgoingLight+=vec3(.5,.013,.009)*tail*(.092+.30*polished)*exp(-3.8*atLight);
          outgoingLight+=vec3(.37,.62,.99)*head*(.074+.21*polished)*exp(-3.3*atLight);
          #include <opaque_fragment>`);
      }
      if(!unlit && kind!=="asphalt") {
        shader.uniforms.nitroMapTint=nitroMapTint;
        shader.fragmentShader="uniform float nitroMapTint;\n"+shader.fragmentShader;
        shader.fragmentShader=shader.fragmentShader.replace("#include <tonemapping_fragment>",
          "gl_FragColor.rgb=mix(gl_FragColor.rgb,gl_FragColor.rgb*vec3(.28,.43,.85)+vec3(.008,.018,.055),nitroMapTint);\n#include <tonemapping_fragment>");
      }
      shader.fragmentShader=shader.fragmentShader.replace("#include <fog_fragment>",
        T.ShaderChunk.fog_fragment.replace("mix( gl_FragColor.rgb, fogColor, fogFactor )",
          "mix( gl_FragColor.rgb, fogColor, fogFactor * 0.71 )"));
    };
    const geometry=new T.BufferGeometry();
    const mesh=new T.Mesh(geometry,material);
    mesh.frustumCulled=false;
    mesh.renderOrder=transparent ? 2 : 0;
    mesh.castShadow=!transparent && ["stone","metal","limestone","rock","facade","crystal"].includes(kind);
    mesh.receiveShadow=!transparent && kind!=="light";
    if(!transparent && ["light","facade","starGlass","metal","limestone","stone","crystal","districtSign","palaceGlass"].includes(kind)) registerReflector(mesh);
    scene.add(mesh);
    const fields=unlit ? unlitAttributes : shell ? shellAttributes : litAttributes;
    const batch={geometry,material,mesh,unlit,fields,count:0,capacity:0};
    batches.set(key,batch);
    return batch;
  }

  const unlitAttributes=[["position",3],["color",4]];
  const litAttributes=[...unlitAttributes,["uv",2],["normal",3]];
  // Two bytes per corner identify the perimeter of an architectural panel.
  // The shared diagonal of the two triangles has no edge of its own.
  const shellAttributes=[...litAttributes,["panelCoord",2]];
  const quadEdges=new Uint8Array([0,0,255,0,255,255,0,0,255,255,0,255]);
  function reserveVertices(batch,required) {
    if(required<=batch.capacity) return;
    const capacity=Math.max(4096,2**Math.ceil(Math.log2(required)));
    const attributes=batch.fields;
    const previous=batch.geometry.attributes;
    const replacements={};
    for(const [name,size] of attributes) {
      const packed=name==="panelCoord";
      const values=packed ? new Uint8Array(capacity*size) : new Float32Array(capacity*size);
      if(previous[name] && batch.count) values.set(previous[name].array.subarray(0,batch.count*size));
      replacements[name]=new T.BufferAttribute(values,size,packed).setUsage(T.DynamicDrawUsage);
    }
    batch.geometry.dispose();
    for(const [name,attribute] of Object.entries(replacements)) batch.geometry.setAttribute(name,attribute);
    batch.capacity=capacity;
  }

  function submit(batch) {
    batch.mesh.visible=batch.count>0;
    batch.geometry.setDrawRange(0,batch.count);
    if(batch.count) for(const [name,size] of batch.fields) {
      if(name==="panelCoord" && !renderer.shadowMap.enabled)continue;
      const attribute=batch.geometry.attributes[name];
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0,batch.count*size);
      attribute.needsUpdate=true;
    }
    batch.count=0;
  }

  const rivalVehicles=new Map();
  // Shared geometry and instance buffers keep a full roadside cluster to one draw.
  const props=new Map();
  const propBasis=new T.Matrix4();
  // A single reusable material for wood and leaves. Small sprays of paired
  // leaves are cut out of the surfaces of closed, irregular crown volumes.
  // The white swatch in the corner supplies opaque bark at the same cost.
  const leafColor=new T.Color();
  let groveMaterial;
  function makeLeafCover(){
    const tex=document.createElement("canvas");
    tex.width=tex.height=384;
    const ctx=tex.getContext("2d");
    let state=327;
    const rnd=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
    for(let i=0;i<296;i++){
      const x=rnd()*384,y=rnd()*384;
      const phi=rnd()*6.283,r=6+rnd()*17;
      const cast=.58+rnd()*.36;
      for(let n=0;n<14;n++){
        const angle=phi+2.37*n;
        const d=r*Math.sqrt(rnd());
        const radius=2.35+rnd()*3.65;
        const e=Math.min(255,Math.round(256*(cast+rnd()*.24-.16)));
        ctx.fillStyle="rgb("+e+","+e+","+Math.floor(e*.93)+")";
        ctx.beginPath();
        ctx.ellipse(x+d*Math.cos(angle),y+d*Math.sin(angle),radius,radius*.52,angle+1,0,Math.PI*2);
        ctx.fill();
      }
    }
    ctx.fillStyle="#ffffff";ctx.fillRect(0,0,34,34);
    const map=new T.CanvasTexture(tex);
    map.colorSpace=T.NoColorSpace;
    const mat=new T.MeshLambertMaterial({vertexColors:true,map,alphaTest:.31,side:T.DoubleSide});
    mat.onBeforeCompile=shader=>{
      shader.uniforms.nitroMapTint=nitroMapTint;
      shader.uniforms.leafSun=reflectedSun;
      shader.uniforms.leafKey=reflectedTint;
      shader.fragmentShader="uniform vec3 leafSun,leafKey; uniform float nitroMapTint;\n"+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace("#include <alphatest_fragment>",`
        // Perforate silhouettes on near crowns while retaining coverage far away.
        float incidence=abs(dot(normalize(vNormal),normalize(vViewPosition)));
        float fine=smoothstep(.004,.043,fwidth(vMapUv.x)+fwidth(vMapUv.y));
        float edge=(1.-smoothstep(.02,.6,incidence))*(1.-fine);
        if(diffuseColor.a < alphaTest+edge*.68)discard;
      `).replace("#include <opaque_fragment>",`
        // The thinnest outer leaves transmit warm backlight.
        float rim=1.-abs(dot(normal,normalize(vViewPosition)));
        float transmission=max(.0,dot(-normalize(vViewPosition),leafSun));
        float tips=smoothstep(.09,.72,max(vMapUv.x,vMapUv.y));
        float wrap=clamp(.44+.53*normal.y+.27*rim,0.,1.);
        outgoingLight*=mix(vec3(.488,.642,.857),vec3(1.29,1.25,1.051),wrap);
        outgoingLight+=leafKey*vec3(.092,.113,.032)*(rim*rim*transmission*wrap*tips);
        outgoingLight+=diffuseColor.rgb*(.17+.31*rim*rim+
          leafKey*vec3(3.71,2.43,.794)*transmission*transmission*tips*(.185+1.23*rim));
        outgoingLight=mix(outgoingLight,outgoingLight*vec3(.28,.43,.85)+vec3(.008,.018,.055),nitroMapTint);
        #include <opaque_fragment>`);
    };
    return mat;
  }
  function makeGrove(key,lod,shrub){
    // All levels share the original branch attachment points and outer
    // dimensions. Only ring tessellation and the number of twigs change.
    const positions=[],normals=[],uv=[],colors=[],indices=[];
    const tau=Math.PI*2;
    const rand=id=>.5+.5*Math.sin(id*83.171+Math.sin(id*32.51)*189.17);
    const vec=(x,y,z)=>new T.Vector3(x,y,z);
    const tint=new T.Color();
    function vertex(p,n,u,v,bright){
      const idx=positions.length/3;
      positions.push(p.x,p.y,p.z);
      normals.push(n.x,n.y,n.z);uv.push(u,v);
      colors.push(tint.r*bright,tint.g*bright,tint.b*bright);
      return idx;
    }
    function stitch(a,b,sides){
      for(let j=0;j<sides;j++){
        const next=(j+1)%sides;
        indices.push(a+j,b+j,b+next,a+j,b+next,a+next);
      }
    }
    function limb(a,b,thick,thin,sides){
      const axis=b.clone().sub(a).normalize();
      const side=vec(1,0,0).cross(axis).normalize();
      const front=axis.clone().cross(side);
      const first=positions.length/3;
      tint.setHex(0x554637);
      for(let i=0;i<2;i++)for(let j=0;j<sides;j++){
        const angle=-tau*j/sides;
        const n=side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(front,Math.sin(angle));
        const p=(i?b:a).clone().addScaledVector(n,i?thin:thick);
        vertex(p,n,.044,.956,.70+.32*rand(j+41));
      }
      stitch(first,first+sides,sides);
    }
    function clump(p,rise,width,id,fringe=false){
      const sides=fringe?4:lod===2?7:lod===1?5:4;
      const layers=fringe?1:lod===2?3:lod===1?2:1;
      const sy=shrub?1.38:1;
      tint.setHex([0x668553,0x537a48,0x71914d,0x72894a,0x6c9161][id%5]);
      const rot=rand(id)*tau,stretch=.74+.41*rand(id+57);
      const peak=.62+.64*p.y;
      const bottom=vertex(vec(p.x,p.y-sy*rise,p.z),vec(0,-1,0),.56,.15,peak*.43);
      let previous=0;
      for(let layer=0;layer<layers;layer++){
        const start=positions.length/3;
        const latitude=(layer+1)/(layers+1)*Math.PI;
        const y=-Math.cos(latitude);
        for(let j=0;j<sides;j++){
          const a=rot+tau*(j+.31*layer)/sides;
          const px=Math.cos(a),pz=Math.sin(a);
          const q=rand(92*id+23*j+layer);
          const r=width*Math.sin(latitude)*(.81+.42*q);
          const n=vec(px,y*1.42+.28,pz).normalize();
          const vertexPos=vec(p.x+r*px,p.y+rise*sy*(y+.37*(q-.5)),p.z+r*pz*stretch);
          vertex(vertexPos,n,.5,.5,peak*(.74+.38*y+.32*q));
        }
        if(layer)stitch(previous,start,sides);
        else for(let j=0;j<sides;j++)indices.push(bottom,start+j,start+(j+1)%sides);
        previous=start;
      }
      const top=vertex(vec(p.x+.135*width,p.y+rise*sy,p.z),vec(0,1,0),.43,.92,peak*1.4);
      for(let j=0;j<sides;j++)indices.push(top,previous+(j+1)%sides,previous+j);
    }
    const fork=vec(.012,shrub?.10:.287,-.015);
    const high=vec(-.018,shrub?.39:.54,.021);
    limb(vec(0,-.078,0),fork,.024,.018,lod===2?7:4);
    limb(fork,high,.019,.010,lod===2?5:3);
    for(let i=0;i<11;i++){
      const a=i*2.4+.5*rand(i+81);
      const spread=.31-.021*i+.064*(rand(i+22)-.5);
      const c=Math.cos(a),s=Math.sin(a);
      const y=(shrub?.316:.61)+i*(shrub?.037:.023)+.13*(rand(i+21)-.5);
      const end=vec(c*spread,y,s*spread);
      const joint=vec(.53*c*spread,y-(shrub?.19:.165),.53*s*spread);
      const radius=.145+.065*rand(i+19);
      const rise=.1+.061*rand(i+31);
      const start=i<5?fork:high;
      if(!lod)limb(start,end,.013,.003,3);
      else{
        limb(start,joint,.010,.006,3);
        limb(joint,end,.007,.003,3);
      }
      const size=lod===2?1:1.12;
      clump(end,rise*size,radius*size,i);
      if(lod===2)for(let j=0;j<9;j++){
        const t=a+j*0.698+.28*rand(i*37+j);
        const u=rand(i*9+j+30)*1.68-.83;
        const len=Math.sqrt(1-u*u)*(.76+.21*rand(i*9+j+171));
        const e=vec(end.x+radius*Math.cos(t)*len,end.y+rise*u,end.z+radius*Math.sin(t)*len);
        if(!j)limb(joint,e,.005,.0018,3);
        clump(e,rise*.39,radius*.35,30+i*9+j,true);
        for(let k=0;k<4;k++){
          const angle=t+k*1.57;
          const d=radius*.344;
          const dx=d*Math.cos(angle),dz=d*Math.sin(angle);
          const dy=rise*.62*(rand(k*411+j*17+i)-.46);
          const n=vec(dx,dy+.03,dz).normalize();
          const first=vertex(e,n,.5,.5,.61);
          vertex(vec(e.x+dx-.53*dz,e.y+dy-d*.46,e.z+dz+.53*dx),n,.5,.5,1.12);
          vertex(vec(e.x+dx+.53*dz,e.y+dy+d*.46,e.z+dz-.53*dx),n,.5,.5,1.28);
          indices.push(first,first+1,first+2);
        }
      }
    }
    const geometry=new T.BufferGeometry();
    for(const [attr,data,size] of [["position",positions,3],["normal",normals,3],["uv",uv,2],["color",colors,3]])
      geometry.setAttribute(attr,new T.Float32BufferAttribute(data,size));
    geometry.setIndex(indices);
    // Randomly rotate independent leaf patches to keep the texture scale
    // even all around the crown, including tips and undersides.
    const surface=geometry.toNonIndexed();
    const coords=surface.attributes.uv;
    for(let j=0;j<coords.count;j+=3){
      if(coords.getX(j)<.1)continue;
      const angle=rand(j+32)*tau,r=.322+rand(j+84)*.137;
      for(let k=0;k<3;k++){
        const t=angle+tau*k/3;
        coords.setXY(j+k,.5+r*Math.cos(t),.5+r*Math.sin(t));
      }
    }
    groveMaterial??=makeLeafCover();
    const mesh=new T.InstancedMesh(surface,groveMaterial,lod===0?1024:336);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.setColorAt(0,leafColor);
    mesh.instanceColor.setUsage(T.DynamicDrawUsage);
    mesh.count=0;
    mesh.frustumCulled=false;
    mesh.castShadow=lod>0;
    mesh.receiveShadow=true;
    props.set(key,mesh);
    scene.add(mesh);
    return mesh;
  }
  function makeProp(kind) {
    const position=[],normal=[],uv=[],color=[];
    const add=(shape,tint,x,y,z,rx=0,ry=0,rz=0)=>{
      const g=shape.index ? shape.toNonIndexed() : shape;
      const c=new T.Color(tint);
      g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z);
      const a=g.attributes;
      position.push(...a.position.array);
      normal.push(...a.normal.array);
      uv.push(...a.uv.array);
      for(let i=0;i<a.position.count;i++) color.push(c.r,c.g,c.b);
      if(g!==shape) g.dispose();
      shape.dispose();
    };
    const box=(x,y,z,w,h,d,c,tilt=0)=>add(new T.BoxGeometry(w,h,d),c,x,y,z,0,0,tilt);
    const cylinder=(x,y,z,r,h,c)=>add(new T.CylinderGeometry(r,r,h,12),c,x,y,z);
    const basalt=kind==="reef", ice=kind==="ice", machine=kind==="plant";
    if(basalt || ice) {
      for(let k=0;k<8;k++) {
        const phi=k*2.4,r=k===0?1.4:1/(1+k*.18);
        const rock=new T.DodecahedronGeometry(1);
        const {position:p}=rock.attributes;
        for(let j=0;j<p.count;j++) {
          const x=p.getX(j),y=p.getY(j),z=p.getZ(j);
          const factor=1+.18*Math.sin(x*19+y*6+z*9+k*7);
          p.setXYZ(j,(x*factor+.14*y)*r,y*r*factor*(ice ? 1.84 : .86),z*r*factor*.88);
        }
        rock.computeVertexNormals();
        add(rock,ice ? [0xa9c9df,0xe5f1fb,0x7197b8][k%3] : [0x406575,0x425f66,0x467e7b][k%3],
          k ? Math.cos(phi)*1.36 : 0,.05,k ? Math.sin(phi)*1.43 : 0,0,phi,.13*Math.sin(phi));
      }
      if(basalt) for(let j=-2;j<=2;j++) {
        const lean=j*.41;
        const tint=j%2 ? 0xfa8076 : 0xe5ac91;
        add(new T.CylinderGeometry(.054,.16,1.67,6),tint,Math.sin(lean)*.82,1.54-.14*Math.abs(j),j*.17,0,0,-lean);
        for(const sign of [-1,1]) {
          const a=lean+sign*.62;
          add(new T.CylinderGeometry(.017,.071,.85,5),tint,
            Math.sin(lean)*.99+Math.sin(a)*.4,1.76+Math.cos(a)*.35-.15*Math.abs(j),j*.17,0,0,-a);
        }
      }
    } else if(machine) {
      box(0,-.34,0,3.8,2.35,5.9,0x626775);
      for(const z of [-1.31,1.31]) {
        cylinder(0,2.95,z,1.17,4.36,0xd1d1cd);
        add(new T.SphereGeometry(1.16,12,6,0,Math.PI*2,0,Math.PI/2),0xa3aab2,0,5.1,z);
        for(const y of [1.1,2.05,4.55,5.09]) cylinder(0,y,z,1.23,.14,y===4.55 ? 0xff8a39 : 0x4f647c);
      }
      for(const side of [-1,1]) {
        cylinder(side*1.32,3,0,.15,4.45,0x576676);
        box(side*1.32,5.1,0,.28,.2,2.7,0x8297a7);
      }
    } else {
      const trim=kind==="fracture" ? 0xa42536 : kind==="dream" ? 0xf0bade : 0x95caea;
      const steel=kind==="fracture" ? 0x341f2d : 0x576b86;
      box(0,.06,0,.7,.48,.94,steel);
      box(0,.87,0,.34,1.35,.44,steel);
      for(const y of [.45,1.36]) box(0,y,0,.41,.098,.53,trim);
      box(0,1.68,0,.67,.23,.72,steel);
      box(0,1.93,0,.43,.32,.53,trim);
      box(0,2.15,0,.62,.12,.66,steel);
      for(const x of [-.2,.2]) box(x,.9,0,.064,.75,.22,trim);
    }
    const g=new T.BufferGeometry();
    for(const [name,values,n] of [["position",position,3],["normal",normal,3],["uv",uv,2],["color",color,3]]) {
      g.setAttribute(name,new T.Float32BufferAttribute(values,n));
    }
    const map=ice ? textures.snow : basalt ? textures.rock : textures.metal;
    const mineral=ice ? "snow" : basalt ? "rock" : "metal";
    const mat=new T.MeshStandardMaterial({vertexColors:true,map,roughnessMap:surfaceRoughness[mineral],
      normalMap:surfaceNormals[mineral],normalScale:new T.Vector2(.48,.48),
      roughness:ice ? .71 : basalt ? 1 : .89,metalness:ice || basalt ? 0 : .46,envMapIntensity:ice ? .33 : .25});
    const mesh=new T.InstancedMesh(g,mat,96);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.count=0;
    mesh.frustumCulled=false;
    mesh.castShadow=mesh.receiveShadow=true;
    registerReflector(mesh);
    scene.add(mesh);
    props.set(kind,mesh);
    return mesh;
  }
  const vector=new T.Vector3();
  const rightAxis=new T.Vector3(), upAxis=new T.Vector3(), backAxis=new T.Vector3();


  // Two closed cylinders, one draw call. The shader integrates the light
  // through each column in vehicle space, including the view down its axis.
  const jetGeometry=new T.BufferGeometry();
  const jetPositions=[],jetIndices=[],jetSides=[];
  const jetSegments=16;
  for(const side of [-1,1]) {
    const first=jetSides.length;
    for(let ring=0;ring<2;ring++) {
      for(let i=0;i<jetSegments;i++) {
        const angle=2*Math.PI*i/jetSegments;
        jetPositions.push(.58*Math.cos(angle),.58*Math.sin(angle),ring);
        jetSides.push(side);
      }
    }
    for(let i=0;i<jetSegments;i++){
      const a=first+i,b=first+(i+1)%jetSegments;
      jetIndices.push(a,b,b+jetSegments,a,b+jetSegments,a+jetSegments);
      if(i>0 && i<jetSegments-1)
        jetIndices.push(first,b,a,first+jetSegments,a+jetSegments,b+jetSegments);
    }
  }
  jetGeometry.setIndex(jetIndices);
  jetGeometry.setAttribute("position",new T.Float32BufferAttribute(jetPositions,3));
  jetGeometry.setAttribute("bank",new T.Float32BufferAttribute(jetSides,1));
  const jetState={value:new T.Vector4()};
  const jetMaterial=new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,premultipliedAlpha:true,depthWrite:false,
    uniforms:{pulse:jetState,eddies:plumeMaterial.uniforms.turbulence},
    vertexShader:`
      uniform vec4 pulse;
      attribute float bank;
      varying vec3 entry, direction;
      varying float side;
      void main(){
        side=bank;
        entry=vec3(position.xy,position.z*pulse.y);
        vec2 shear=vec2(pulse.w+.012*bank,.035);
        vec3 local=entry+vec3(.78*bank,.29,2.33);
        local.xy+=shear*entry.z;
        vec4 eye=modelViewMatrix*vec4(local,1.);
        direction=eye.xyz*normalMatrix;
        direction.xy-=shear*direction.z;
        gl_Position=projectionMatrix*eye;
      }
    `,
    fragmentShader:`
      varying vec3 entry, direction;
      varying float side;
      uniform vec4 pulse;
      uniform sampler2D eddies;
      void main(){
        float t=pulse.x, span=pulse.y;
        vec3 v=normalize(direction);
        float a=max(dot(v.xy,v.xy),.00001),b=dot(entry.xy,v.xy);
        float c=dot(entry.xy,entry.xy)-.58*.58;
        float wall=(sqrt(max(0.,b*b-a*c))-b)/a;
        float cap=(v.z>0.?span-entry.z:entry.z)/max(.00001,abs(v.z));
        float stepLen=max(0.,min(wall,cap))*.1;
        vec3 p=entry+v*(stepLen*.5);
        vec3 light=vec3(0.);
        float seed=side*.311;
        // Noise travels out of the pipes. Thin fast tongues ride a slower
        // moving envelope, keeping a round body and an irregular burning edge.
        for(int i=0;i<10;i++){
          float z=p.z,u=z/span;
          float openFlow=smoothstep(.13,.72,z);
          vec2 q=vec2(p.x+seed+.27*p.y,z*.217-t*2.92+seed);
          vec3 swirl=texture2D(eddies,q).rgb-.5;
          vec3 wisps=texture2D(eddies,vec2(2.58*p.x-.8*p.y+seed,.412*z-t*4.6)+swirl.rb*.23).rgb-.5;
          vec2 axis=p.xy-openFlow*(.18*swirl.xy+.074*wisps.zy);
          axis.x=abs(axis.x)-.115*(1.-openFlow);
          // Pressure cells narrow the core near each nozzle and lose
          // definition downstream as entrained air breaks up the flow.
          float cell=.5+.5*cos(z*(11.6-.46*z)-swirl.g*1.84+seed);
          float cooling=u*(.64+.36*u);
          float pinch=(cell-.5)*(1.-cooling);
          float radius=.093+openFlow*(.215+.059*pinch+.24*swirl.b+.135*wisps.r);
          radius+=.11*max(0.,pulse.z-1.)*openFlow;
          float r=length(axis)/max(.06,radius);
          float front=u+.46*swirl.r+.46*wisps.b+.058*sin(35.*p.x+seed+11.*t);
          float fade=1.-smoothstep(.68,1.,front+.11*r*r);
          // Cool outer tongues move with the shear layer. White-hot
          // gas is concentrated along the centre of each blue jet.
          float roll=wisps.r-.37*wisps.g;
          float skin=1.-smoothstep(.67,1.26,r-.22*roll*openFlow);
          float radial=r*r;
          float hot=exp2(-radial*(3.28+1.15*pinch));
          float heat=hot*(.87+.82*pinch+.39*swirl.g);
          float rim=smoothstep(.28,.96,r);
          float oxidized=smoothstep(.29,.99,u+.28*r+.23*roll);
          vec3 amber=mix(vec3(3.29,.66,.019),vec3(2.1,.052,.004),oxidized);
          vec3 flame=mix(vec3(.033,.77,5.2),amber,smoothstep(.47,1.15,z+.26*swirl.y+.11*roll));
          vec3 core=mix(vec3(.78,2.04,6.48),vec3(3.72,2.18,.53),openFlow);
          // Pale compression diamonds stay near the nozzle as hot gas flows out.
          core+=vec3(.65,1.43,2.62)*hot*(1.-cooling)*cell*cell;
          float filament=smoothstep(-.24,.18,swirl.g+1.2*roll+.18*wisps.g);
          float lace=1.+rim*openFlow*(.64*filament-.33);
          vec3 emission=flame*skin*(.35+1.04*filament)*lace+core*heat*(.46+1.24*filament);
          emission+=vec3(1.56,.09,.006)*exp2(-radial*1.34)*openFlow*(1.+.66*roll);
          light+=emission*fade*(1.-smoothstep(.88,1.,u));
          p+=v*stepLen;
        }
        gl_FragColor=vec4(light*(stepLen*.48*pulse.z),0.);
      }
    `
  });
  const jets=new T.Mesh(jetGeometry,jetMaterial);
  jets.matrixAutoUpdate=false;
  jets.frustumCulled=false;
  jets.visible=false;
  jets.renderOrder=3;
  scene.add(jets);
  function exhaustJets(age,length,power,slip) {
    jets.visible=vehicle.visible && power>0;
    if(!jets.visible) return;
    jets.matrix.copy(vehicle.matrix);
    jets.matrixWorldNeedsUpdate=true;
    jetState.value.set(age,length,power,slip);
  }

  function placeVehicle(model,origin,right,up,back) {
    const axis=(target,p)=>target.set(p.x-origin.x,p.y-origin.y,origin.z-p.z);
    model.matrix.makeBasis(axis(rightAxis,right),axis(upAxis,up),axis(backAxis,back));
    model.matrix.setPosition(vector.set(origin.x,origin.y,-origin.z));
    model.matrixWorldNeedsUpdate=true;
  }

  const airLight=[
    [.085,.23,.54],[1.23,.706,.283],[.032,.61,1.03],[.626,.859,1.24],
    [1.17,.594,.45],[.92,.589,.532],[1.13,.58,.251],[.65,.49,1.09],[.24,.012,.022],
    [.41,.49,.65],[.88,.61,.39]
  ];
  const courseLighting=[
    [0x86b2ff,0x82bdff,.93],[0xbee0ff,0xffcd96,4.19],
    [0x48b3e6,0x8efaff,2.91],[0xa6c9fe,0xe2f6ff,3.76],
    [0x92baff,0xffb987,3.74],[0xa8ceff,0xffcb9e,3.97],
    [0xb9d5f8,0xffb883,3.96],[0xbc99ea,0xffadcd,2.18],[0x976c86,0xff273b,1.97],
    [0x879eca,0xc2a7c2,.83],[0xd4c6bf,0xffdda6,2.12]
  ];
  const grades=[
    [[.81,1.002,1.18],[1.119,1.02,.933],.322],
    [[.845,1.032,1.22],[1.132,1.039,.852],.204],
    [[.91,1.09,1.15],[.96,1.10,1.13],.19],
    [[.796,1.028,1.231],[1.103,1.032,.96],.212],
    [[.99,.98,1.16],[1.02,1.06,1.13],.28],
    [[.97,1.04,1.15],[1.08,1.04,1.01],.27],
    [[1.02,.99,1.11],[1.10,1.02,.96],.24],
    [[1.05,1.00,1.17],[1.12,1.01,1.08],.36],
    [[1.14,.78,.82],[1.20,.86,.86],.20],
    [[.94,1.01,1.12],[1.09,1.02,.97],.27],[[1.03,1.01,1.09],[1.12,1.03,.94],.24]
  ];

  // Sky fill in linear light, density, and direct scattering strength.
  // Route transitions interpolate light before the film response.
  // Scattering coefficients for the lowest layer of air, in linear light.
  const mistHue=[
    [.062,.118,.356],[.43,.244,.094],[.0,.152,.234],[.085,.27,.51],
    [.246,.138,.27],[.293,.201,.394],[.504,.207,.118],[.19,.116,.32],
    [.21,.005,.018],[.156,.12,.28],[.22,.13,.095]
  ];
  const airProfiles=[
    [.024,.068,.214,1.24,.104], [.112,.211,.334,.87,.198],
    [.005,.14,.26,1.40,.126], [.159,.309,.58,.89,.198],
    [.11,.162,.345,.82,.119], [.148,.224,.409,.83,.163],
    [.132,.177,.254,.89,.156], [.178,.118,.357,1.01,.133],
    [.113,.008,.021,1.18,.039], [.092,.162,.24,.88,.11],
    [.21,.229,.287,.9,.15]
  ];
  const lightSide=new T.Vector3(),lightUp=new T.Vector3(),fixedPoint=new T.Vector3();
  function anchorSun(eye,direction){
    const centre=sun.target.position.set(0,-3,-51);
    const axis=sun.shadow.camera.up;
    if(eye){
      const {pitchSin:s,pitchCos:c,rollSin:r,rollCos:b}=eye;
      axis.set(-r*c,b*c,s);
      // Anchor the shadow texel grid to the world instead of allowing it
      // to slide across the road every time the chase camera moves.
      const x=eye.z*eye.sin-eye.x*eye.cos;
      const z=eye.x*eye.sin+eye.z*eye.cos;
      const y=-c*eye.y-s*z;
      fixedPoint.set(b*x-r*y,b*y+r*x,c*z-s*eye.y).sub(centre);
      lightSide.crossVectors(axis,direction).normalize();
      lightUp.crossVectors(direction,lightSide);
      const pitch=156/sun.shadow.mapSize.x;
      const dx=fixedPoint.dot(lightSide),dy=fixedPoint.dot(lightUp);
      centre.addScaledVector(lightSide,dx-Math.round(dx/pitch)*pitch)
        .addScaledVector(lightUp,dy-Math.round(dy/pitch)*pitch);
    }else axis.set(0,1,0);
    sun.position.copy(centre).addScaledVector(direction,137);
  }
  const sunDirection=new T.Vector3();

  // Three replaces its resource caches on restore. Retire the previous
  // geometry listeners before any course change resizes a dynamic batch.
  renderer.domElement.addEventListener("webglcontextlost",()=>{
    const released=new Set();
    for(const root of [scene,composite,bloomScene])root.traverse(node=>{
      if(node.geometry && !released.has(node.geometry)){
        node.geometry.dispose();
        released.add(node.geometry);
      }
      if(node.isInstancedMesh)node.dispose();
    });
    for(const target of [frameTarget,bloomTarget,haloTarget,mirrorTarget,vehicleTarget,sun.shadow.map])target?.dispose();
  });
  return {
    tree(origin,right,up,back,span,tall,tint,lod,seed){
      const shrub=tall<4;
      const key=(shrub?"shrub":"elm")+lod;
      const mesh=props.get(key)||makeGrove(key,lod,shrub);
      if(mesh.count>=mesh.instanceMatrix.count)return;
      const axis=(out,p,length)=>out.set(p.x-origin.x,p.y-origin.y,origin.z-p.z).multiplyScalar(length);
      propBasis.makeBasis(axis(rightAxis,right,span),axis(upAxis,up,tall),axis(backAxis,back,span*(.74+.26*seed)));
      propBasis.setPosition(origin.x,origin.y,-origin.z);
      mesh.setMatrixAt(mesh.count,propBasis);
      const [r,g,b]=rgba(tint);
      leafColor.setRGB(.32+.78*r,.23+.85*g,.24+.72*b);
      mesh.setColorAt(mesh.count++,leafColor);
    },
    surface:renderer.domElement,
    setSimpleGraphics(enabled) {
      if(renderer.shadowMap.enabled===!enabled) return;
      renderer.shadowMap.enabled=!enabled;
      for(const [kind,batch] of [...batches,...retiring]) {
        if(!surfaceNormals[kind] && !surfaceRoughness[kind]) continue;
        batch.material.normalMap=enabled ? null : surfaceNormals[kind] ?? null;
        if(kind!=="asphalt") batch.material.roughnessMap=enabled ? null : surfaceRoughness[kind] ?? null;
        batch.material.needsUpdate=true;
      }
      if(enabled) post.defines.SIMPLE_GRAPHICS=1;
      else delete post.defines.SIMPLE_GRAPHICS;
      post.needsUpdate=true;
    },
    exhaustJets,
    setVehicleVisible(visible) { vehicle.visible=visible; },
    tireSmoke(p,w,h,seed,age,opacity,side) {
      if(plumeCount>=fogSlots || p.z<=1 || opacity<.004) return;
      const j=plumeCount++*4;
      for(let k=0;k<4;k++){
        plumePosition.setXYZ(j+k,p.x+(k===1 || k===2?w:-w),p.y+(k<2?-h:h),-p.z);
        plumeInfo.setXYZW(j+k,seed,age,opacity,side);
      }
    },
    roadsideProp(kind,origin,right,up,back,scale,stretch) {
      const mesh=props.get(kind) || makeProp(kind);
      if(mesh.count>=mesh.instanceMatrix.count) return;
      const axis=(out,p,length)=>out.set(p.x-origin.x,p.y-origin.y,origin.z-p.z).multiplyScalar(length);
      propBasis.makeBasis(axis(rightAxis,right,scale),axis(upAxis,up,scale*stretch),axis(backAxis,back,scale));
      propBasis.setPosition(origin.x,origin.y,-origin.z);
      mesh.setMatrixAt(mesh.count++,propBasis);
    },
    vehicle(origin,right,up,back,boosting=false) {
      bodyShell.material=boosting ? boostPaint : lacquer;
      placeVehicle(vehicle,origin,right,up,back);
    },
    rivalVehicle(origin,right,up,back,color) {
      let model=rivalVehicles.get(color);
      if(!model) {
        model=vehicle.clone();
        const bodyPaint=lacquer.clone();
        finishCoat(bodyPaint);
        bodyPaint.color.set(color);
        model.traverse(part=>{
          if(part.material===lacquer || part.material===boostPaint) part.material=bodyPaint;
        });
        scene.add(model);
        rivalVehicles.set(color,model);
      }
      model.visible=true;
      placeVehicle(model,origin,right,up,back);
    },
    // Warm one shader per approach frame, ahead of the actual split.
    // Draw ranges remain empty until a real dissolve uses the batch.
    prepareDeck(){
      if(retiring.size>=4)return;
      for(const kind of ["asphalt","metal","light","stone"]){
        if(retiring.has(kind))continue;
        const base=batches.get(kind);
        if(!base)continue;
        const batch=fadeBatch(kind,base);
        reserveVertices(batch,1);
        batch.warm=true;
        break;
      }
    },
    setDeckOpacity(value){deckAlpha=value;},
    polygon(projected,shade,opacity,world,kind="stone",normals) {
      if(projected.length<3)return;
      const tint=rgba(shade);
      const r=tint[0],g=tint[1],b=tint[2],coverage=tint[3]*opacity;
      const alpha=coverage*deckAlpha;
      let batch=batches.get(coverage<1?"transparent":kind) || batchFor(kind,coverage<1);
      if(deckAlpha<1 && coverage>=1)batch=retiring.get(kind)||fadeBatch(kind,batch);
      const count=batch.count, end=count+(projected.length-2)*3;
      if(end>batch.capacity)reserveVertices(batch,end);
      const attributes=batch.geometry.attributes;
      const positions=attributes.position.array;
      const colors=attributes.color.array;
      // Light strips and translucent layers consume only position and colour.
      // Skip the world projection, UV basis and normal path entirely for them.
      if(batch.unlit){
        let p=count*3,c=count*4;
        for(let i=1;i<projected.length-1;i++){
          const u=projected[0],v=projected[i],w=projected[i+1];
          positions[p++]=u.x;positions[p++]=u.y;positions[p++]=-u.z;
          positions[p++]=v.x;positions[p++]=v.y;positions[p++]=-v.z;
          positions[p++]=w.x;positions[p++]=w.y;positions[p++]=-w.z;
          for(let k=0;k<3;k++){
            colors[c++]=r;colors[c++]=g;colors[c++]=b;colors[c++]=alpha;
          }
        }
        batch.count=end;
        return;
      }
      const uv=attributes.uv.array;
      const shellUV=attributes.panelCoord?.array;
      if(shellUV && renderer.shadowMap.enabled){
        const first=batch.count*2;
        if(projected.length===4 && !normals)shellUV.set(quadEdges,first);
        else shellUV.fill(128,first,first+6*(projected.length-2));
      }
      const outputNormals=attributes.normal.array;
      const dx=world[1].x-world[0].x, dz=world[1].z-world[0].z;
      const dy=world[1].y-world[0].y;
      const ex=world[2].x-world[0].x,ey=world[2].y-world[0].y,ez=world[2].z-world[0].z;
      const absX=Math.abs(dy*ez-dz*ey),absY=Math.abs(dz*ex-dx*ez),absZ=Math.abs(dx*ey-dy*ex);
      const vertical=absY<Math.max(absX,absZ);
      const useWorldZ=vertical && absX>absZ;
      const tileSize=surfaceMeters[kind] ?? 5.2;
      batch.count=end;
      let cursor=count;
      for(let i=1;i<projected.length-1;i++) {
        let nx=0,ny=0,nz=0;
        if(!normals) {
          const first=projected[0], middle=projected[i], last=projected[i+1];
          const ax=middle.x-first.x,ay=middle.y-first.y,az=first.z-middle.z;
          const bx=last.x-first.x,by=last.y-first.y,bz=first.z-last.z;
          nx=ay*bz-az*by;ny=az*bx-ax*bz;nz=ax*by-ay*bx;
          const length=Math.sqrt(nx*nx+ny*ny+nz*nz)||1;
          nx/=length;ny/=length;nz/=length;
        }
        for(let corner=0;corner<3;corner++) {
          const index=corner===0 ? 0 : i+corner-1;
          const p=projected[index];
          const vertex=cursor++;
          const position=vertex*3, color=vertex*4;
          positions[position]=p.x;positions[position+1]=p.y;positions[position+2]=-p.z;
          colors[color]=r;colors[color+1]=g;colors[color+2]=b;colors[color+3]=alpha;
          const normal=normals?.[index];
          outputNormals[position]=normal ? -normal.x : nx;
          outputNormals[position+1]=normal ? -normal.y : ny;
          outputNormals[position+2]=normal ? normal.z : nz;
          // Triangle fans reuse their first and previous rim vertices.
          // Keep distinct per-face normals while reusing the exact UV samples.
          if(i>1 && corner<2){
            const source=(corner===0?count:vertex-2)*2;
            uv[vertex*2]=uv[source];uv[vertex*2+1]=uv[source+1];
            continue;
          }
          const v=world[index];
          uv[vertex*2]=v.plantU ?? (v.lane ?? (useWorldZ ? v.z : v.x))/tileSize;
          uv[vertex*2+1]=v.plantV ?? (v.station ?? (vertical ? v.y : v.z))/tileSize;
        }
      }
    },
    draw(context,pixelWidth,pixelHeight,width,height,focal,theme,lightDirection,heartbeat=0,distortionTime=0) {
      updateDrizzle(theme.drizzle,pixelWidth,pixelHeight);
      nitroMapTint.value=theme.nitroTint ?? 0;
      groundLoad.value=vehicle.visible ? theme.carShade ?? 0 : 0;
      post.uniforms.focus.value=theme.focus || 0;
      post.uniforms.heartbeat.value=heartbeat;
      post.uniforms.distortionTime.value=distortionTime;
      if(frameTarget.width!==pixelWidth || frameTarget.height!==pixelHeight) {
        renderer.setSize(pixelWidth,pixelHeight,false);
        frameTarget.setSize(pixelWidth,pixelHeight);
        // Limit only the soft-light pyramid at Retina sizes, leaving the
        // vehicle, lane texture, edge resolve and depth at full resolution.
        const glowStep=Math.max(3,Math.sqrt(pixelWidth*pixelHeight/295000));
        bloomTarget.setSize(Math.max(1,Math.ceil(pixelWidth/glowStep)),Math.max(1,Math.ceil(pixelHeight/glowStep)));
        haloTarget.setSize(Math.max(1,Math.ceil(pixelWidth/(2*glowStep))),Math.max(1,Math.ceil(pixelHeight/(2*glowStep))));
        post.uniforms.pixel.value.set(1/pixelWidth,1/pixelHeight);
        bloomMaterial.uniforms.pixel.value.copy(post.uniforms.pixel.value);
        haloMaterial.uniforms.spread.value.set(1/pixelWidth,1/pixelHeight)
          .multiplyScalar(Math.max(4.2,pixelHeight*.0046));
      }
      post.uniforms.detailGain.value=.58+.21*Math.max(0,1.-pixelWidth/(width*2));
      camera.projectionMatrix.set(2*focal/width,0,0,0,0,2*focal/height,.10,0,
        0,0,-1.000625,-2.000625,0,0,-1,0);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      bloomMaterial.uniforms.focalPx.value=focal*pixelWidth/width;
      scene.fog.color.set(theme.horizon);
      const visualIndex=theme.visualIndex ?? theme.index;
      windowEnd.value=visualIndex===4 ? theme.cloudClimb || 0 : 0;
      citySheen.value=visualIndex===0 ? 1 : visualIndex===4 ? .68 : 0;
      const roof=theme.lowRoad;
      if(roof)underpass.value.set(roof.begin,roof.end,roof.shelter,roof.weight);
      else underpass.value.w=0;
      roadGlow.value.set(theme.edge);
      skyReflection.value.set(theme.horizon);
      district.value=visualIndex===0 ? 1-(theme.hazeMix||0) : visualIndex===8?.52:0;
      waterTime.value=visualIndex===2 ? distortionTime : -1;
      filmWater.value.set(theme.wetTarmac||0,theme.sceneTime||0);
      const surfaceFinish=[.68,.19,.72,.80,.49,.41,.23,.58,.49,.43,.24];
      const dry=theme.index===0 ? .39 : theme.index===4 ? .61 : surfaceFinish[visualIndex]??.32;
      wetness.value=dry+((surfaceFinish[theme.hazeTarget]??dry)-dry)*(theme.hazeMix||0)+filmWater.value.x*.51;
      scene.fog.density=theme.fogDensity ?? [.00092,.00091,.00189,.00101,.00050,.00078,.00088,.00084,.00124,.00073,.00081][visualIndex];
      const aerial=[0x273a67,0xddaf83,0x116990,0x9cc4e5,0xb398d5,0xd5aebe,0xd49878,0xbb8edc,0x411124][visualIndex];
      if(aerial!==undefined) scene.fog.color.lerp(coolRim.setHex(aerial),.60*(1-(theme.hazeMix||0)));
      coolRim.setHex(0xcee8ff);
      const lighting=courseLighting[visualIndex];
      const nextLighting=courseLighting[theme.hazeTarget]||lighting;
      const lightMix=theme.hazeMix||0;
      ambient.color.set(lighting[0]).lerp(paintSky.value.set(nextLighting[0]),lightMix);
      sun.color.set(lighting[1]).lerp(paintLamps.value.set(nextLighting[1]),lightMix);
      const errorWorld=theme.index===8;
      const fill=theme.index===7 ? 1.24 : visualIndex===1 ? 1.04 : errorWorld ? 1.18 : 1.09;
      const daylight=visualIndex===1||visualIndex===3||visualIndex===6;
      if(!errorWorld){
        ambient.color.lerp(coolRim,daylight?.19:.12);
        sun.color.lerp(paintLamps.value.setHex(0xffefd6),daylight?.22:.10);
      }
      const sunPower=lighting[2]+(nextLighting[2]-lighting[2])*lightMix;
      sun.intensity=sunPower*([1.19,1.39,1.28,1.21,1.13,1.34,1.35,1.20,.96][visualIndex] ?? .87);
      ambient.intensity=errorWorld ? fill : (fill+sunPower*.03)*(daylight?.77:visualIndex===4?.78:.86);
      // A low, coloured bounce ties the chassis, terrain and underside of
      // structures to the same material as the ground below them.
      const groundBounce=[0x475c8f,0x877d61,0x175579,0x98c9fa,0x787395,0x7785a7,0x90705c,0x76729c,0x803548];
      ambient.groundColor.set(groundBounce[visualIndex]??0x847f88)
        .lerp(bounceTint.set(groundBounce[theme.hazeTarget]??0x847f88),lightMix);
      if(daylight) ambient.color.lerp(coolRim,.16);
      if(visualIndex===4) sun.color.lerp(bounceTint.setHex(0xffd2ac),.18);
      rim.color.set(visualIndex===0?"#ff88b2":theme.edge).lerp(coolRim,visualIndex===0?.25:.70);
      rim.intensity=errorWorld ? .43 : visualIndex===2 ? .65 : visualIndex===0?.73:.39;
      paintSky.value.copy(ambient.color).lerp(coolRim,.24);
      paintLamps.value.copy(rim.color).lerp(sun.color,.34);
      const direction=sunDirection.set(lightDirection.x,lightDirection.y,-lightDirection.z).normalize();
      // One sun, in the same view space as the terrain, glass and backdrop.
      const lens=haloMaterial.uniforms;
      const depth=Math.max(.07,-direction.z);
      const lx=.5+direction.x*focal/(width*depth),ly=.45+direction.y*focal/(height*depth);
      const screenFalloff=Math.max(0,Math.min(1,Math.min(lx+.19,1.19-lx,ly+.28,1.43-ly)*4.5));
      const skyLight=airLight[visualIndex] || airLight[0],incoming=airLight[theme.hazeTarget]||skyLight;
      lens.scatter.value.set(skyLight[0]+(incoming[0]-skyLight[0])*lightMix,
        skyLight[1]+(incoming[1]-skyLight[1])*lightMix,skyLight[2]+(incoming[2]-skyLight[2])*lightMix);
      const openness=visualIndex===4 && !theme.chapterTwo && theme.cloudClimb!=null ?
        Math.min(1,Math.max(0,(theme.cloudClimb-(theme.carStation||0)-35)/165)):1;
      const energy=direction.z<-.07 && theme.beam!==false ?
        screenFalloff*openness*(theme.shotPower||1):0;
      lens.beam.value.set(lx,ly,energy,width/height);
      rim.position.set(.77+.34*direction.x,.57,-.84+.20*direction.z);
      rim.intensity*=visualIndex===4?1.91:visualIndex===5?1.80:visualIndex===8?1.32:1.57;
      skyReflection.value.lerp(sun.color,.105*openness).lerp(ambient.color,.19);
      reflectedSun.value.copy(direction);
      reflectedTint.value.copy(sun.color).multiplyScalar(Math.min(1,sun.intensity*.32)*openness);

      const eye=theme.eye,film=post.uniforms;
      updateCurtainWall(eye||theme.glassEye,visualIndex,theme.hazeTarget,lightMix);
      const tint=airProfiles[visualIndex]||airProfiles[0],dest=airProfiles[theme.hazeTarget]||tint;
      const haze=mistHue[visualIndex]||mistHue[0],through=mistHue[theme.hazeTarget]||haze;
      film.streetMist.value.set(haze[0]+(through[0]-haze[0])*lightMix,
        haze[1]+(through[1]-haze[1])*lightMix,haze[2]+(through[2]-haze[2])*lightMix);
      const density=tint[3]+(dest[3]-tint[3])*lightMix;
      const strength=tint[4]+(dest[4]-tint[4])*lightMix;
      const exposure=eye ? Math.min(1,Math.max(.26,1.12-Math.abs(theme.eyeHeight)*.004)) : 0;
      lens.viewSpan.value.set(width/focal,height/focal);
      film.sunRay.value.copy(direction);
      if(eye)film.upFromRoad.value.set(-eye.pitchCos*eye.rollSin,eye.pitchCos*eye.rollCos,eye.pitchSin,theme.eyeHeight);
      film.airTint.value.set(tint[0]+(dest[0]-tint[0])*lightMix,tint[1]+(dest[1]-tint[1])*lightMix,
        tint[2]+(dest[2]-tint[2])*lightMix,exposure*density*(.13+.87*openness));
      const scatter=lens.scatter.value;
      film.inscatter.value.set(scatter.x,scatter.y,scatter.z,strength*exposure*openness);
      lens.hasVolume.value=!!(eye && theme.beam && exposure>.4 && openness>.02);
      anchorSun(eye,direction);
      for(const batch of batches.values()) submit(batch);
      for(const batch of retiring.values()){
        submit(batch);
        if(batch.warm){batch.mesh.visible=true;batch.warm=false;}
      }
      // Submit an empty batch at startup to warm the program before the first turn.
      plume.visible=!plumeReady || plumeCount>0;
      plumeReady=true;
      if(plume.visible) {
        plumeGeometry.setDrawRange(0,plumeCount*6);
      }
      if(plumeCount) {
        for(const attr of [plumePosition,plumeInfo]){
          attr.clearUpdateRanges();
          attr.addUpdateRange(0,plumeCount*4*attr.itemSize);
          attr.needsUpdate=true;
        }
        plumeCount=0;
      }
      for(const mesh of props.values()) {
        mesh.visible=mesh.count>0;
        if(mesh.visible) {
          for(const attr of [mesh.instanceMatrix,mesh.instanceColor]){
            if(!attr)continue;
            attr.clearUpdateRanges();
            attr.addUpdateRange(0,mesh.count*attr.itemSize);
            attr.needsUpdate=true;
          }
        }
      }
      const current=grades[visualIndex];
      const target=grades[theme.hazeTarget]||current;
      const blend=theme.hazeMix||0;
      for(const [uniform,key] of [["shadowTint",0],["lightTint",1]]) {
        const [r,g,b]=current[key].map((value,channel)=>value+(target[key][channel]-value)*blend);
        post.uniforms[uniform].value.set(r,g,b);
      }
      const glow=current[2]+(target[2]-current[2])*blend;
      post.uniforms.glow.value=glow*(visualIndex===0 ? 1.20 : errorWorld ? 1.01 : visualIndex===7 ? 1.16 : 1.04);
      const protectVehicle=heartbeat>0 && vehicle.visible;
      post.uniforms.protectVehicle.value=protectVehicle;
      if(protectVehicle) {
        if(!vehicleTarget) {
          vehicleTarget=new T.WebGLRenderTarget(pixelWidth,pixelHeight,{type:targetType});
          post.uniforms.vehicleFrame.value=vehicleTarget.texture;
          ambient.layers.enable(1);
          sun.layers.enable(1);
          rim.layers.enable(1);
        }
        if(vehicleTarget.width!==pixelWidth || vehicleTarget.height!==pixelHeight) {
          vehicleTarget.setSize(pixelWidth,pixelHeight);
        }
        vehicle.traverse(part=>part.layers.set(1));
      }
      reflectionWeight.value=theme.roadPlane && renderer.shadowMap.enabled ?
        ([1.01,.55,.84,.98,1.05,1.01,.73,.86,.80][visualIndex] ?? .67)*theme.mirrorStrength : 0;
      if(reflectionWeight.value>.001) reflectRoad(theme.roadPlane,pixelWidth,pixelHeight,visualIndex===4 && !theme.chapterTwo);
      renderer.setRenderTarget(frameTarget);
      renderer.render(scene,camera);
      if(protectVehicle) {
        camera.layers.set(1);
        const updateShadows=renderer.shadowMap.autoUpdate;
        renderer.shadowMap.autoUpdate=false;
        renderer.setRenderTarget(vehicleTarget);
        renderer.render(scene,camera);
        renderer.shadowMap.autoUpdate=updateShadows;
        camera.layers.set(0);
        vehicle.traverse(part=>part.layers.set(0));
      }
      jets.visible=false;
      jetState.value.z=0;
      for(const rival of rivalVehicles.values()) rival.visible=false;
      for(const mesh of props.values()) mesh.count=0;
      if(renderer.shadowMap.enabled) {
        renderer.setRenderTarget(bloomTarget);
        renderer.render(bloomScene,screen);
        lens.caster.value=sun.shadow.map?.texture || null;
        if(!lens.caster.value) lens.hasVolume.value=false;
        bloomQuad.material=haloMaterial;
        renderer.setRenderTarget(haloTarget);
        renderer.render(bloomScene,screen);
        bloomQuad.material=bloomMaterial;
      }
      renderer.setRenderTarget(null);
      updateGlass(theme.windshield,theme.sceneTime,pixelWidth,pixelHeight,theme.glassTurn);
      renderer.render(composite,screen);
      context.drawImage(renderer.domElement,0,0,width,height);
      if(document.body.dataset.renderer!=="three") document.body.dataset.renderer="three";
    }
  };
}
