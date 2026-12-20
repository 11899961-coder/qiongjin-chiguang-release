"use strict";

// Shots are driven entirely by existing event clocks. The lens and camera may
// move, but never write to physics, gates, replay state or the audio playhead.
const passage=(()=>{
  // side, dolly reach, crane, azimuth, lens, tint, key height, drift of the arc
  const rigs=[
    [-1,22, 6.7,.36,1.06,"#ff88ba",1.03,.13],   // neon, silhouette against the wet street
    [ 1,35,15.7,.30,.92,"#ffdb96",1.45,.16],    // wind farm, horizon over the blades
    [-1,23, 8.7,.37,.83,"#79eeff",1.60,.05],    // down through the reef
    [ 1,29,11.8,.33,.91,"#bef5ff",1.10,.19],    // the ice wall
    [ 1,33,10.1,.32,.80,"#ffd5a1", .86,.11],    // lift out of the window light
    [-1,28, 7.9,.34,.79,"#ffe1b1", .92,.20],    // palace, low horizon
    [-1,32,10.2,.28,.84,"#ffbc87",1.23,.10],    // launch rails
    [ 1,30,12.6,.29,.89,"#dabaff",1.72,.06],    // dream
    [-1,20, 5.8,.46,.98,"#ff606a", .84,.21]
  ];
  const after=[
    [ 1,31,15,.31,.92,"#ffc889",1.3,.08],[-1,36,17,.26,.96,"#bdeec9",1.2,.15],
    [ 1,17, 7,.39,.83,"#c7beff",.91,.19],[-1,29,10,.3,.91,"#ffae6e",1.05,.12],
    [ 1,23,11,.38,1.03,"#b9e3ff",1.72,.15],[-1,25,9,.31,.84,"#8ce4ff",.79,.17],
    [ 1,26,12,.29,.8,"#e7baff",.98,.18]
  ];
  const quiet=window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const S=t=>smoothMemory(t);
  const tau=2*Math.PI, lerp=(a,b,t)=>a+(b-a)*t;
  const profile=course=>course.chapterTwo?after[course.stage]:rigs[course.index]||rigs[0];
  function choose(){
    if(!run || state==="menu" || run.memory || run.duel)return;
    const shot=run.transition;
    if(shot){
      const f=clamp(shot.time/shot.duration,0,1);
      if(shot.kind==="arrival"){
        const dest=nextTrack(track);
        return {kind:shot.wasDive?"surface":"cross",f,rig:profile(dest),id:dest.index};
      }
      if(shot.kind==="dive")return {kind:"dive",f,rig:rigs[2],id:2};
      if(shot.kind==="fortressIntro") {
        const t=shot.time-(shot.whiteExtension||0)-fortressRoadReveal;
        if(t>=0)return {kind:"return",f:clamp(t/3,0,1),rig:rigs[5],id:5};
      }
      if(shot.kind==="errorReveal")return {kind:"reveal",f,rig:rigs[8],id:8};
      if(shot.kind==="racePortal")return {kind:"portal",f,rig:profile(track),id:track.index};
      if(shot.kind==="chapterTwo"){
        const opening=shot.phase==="intro";
        // The global prologue uses the seven-second page boundaries as cuts.
        const slice=Math.floor(shot.time/7);
        return {kind:opening?"intro":"outro",f:opening?(shot.time-7*slice)/7:f,
          rig:profile(track),id:track.index,slice,more:opening && (slice+1)*7<shot.duration};
      }
      return;
    }
    if(run.cityLaunch>0)return {kind:"launch",f:1-run.cityLaunch/cityLaunchDuration,rig:rigs[0],id:0};
    if(run.dreamArrival>0)return {kind:"dream",f:1-run.dreamArrival/dreamFadeDuration,rig:rigs[7],id:7};
    if(run.countdown>0)return {kind:"grid",f:clamp(1-run.countdown/3,0,1),rig:profile(track),id:track.index};
  }
  function angleRig(shot,car,h){
    const {kind,f,rig,id}=shot;
    let [side,reach,high,yaw,glass,tint,low,slide]=rig;
    const eased=S(f),arch=Math.sin(Math.PI*eased),soft=quiet?.matches?.24:1;
    let d=reach,alt=high,arc=0,bank=0,pan=0,aim=.12,blend=1,cut=0;
    const base=run.cameraHeading;
    if(kind==="grid"){
      // Match on the tail lamps from a wheel-height dolly to a skyline crane.
      const split=.335;
      cut=1-S(Math.abs(f-split)/.076);
      if(f<split){
        const t=f/split;
        d=lerp(5.55,7.55,t);alt=low+.66*t;
        arc=side*(.89-.43*t);bank=-arc*.03;pan=-side*.097*(1-.61*t);
        aim=.04+.053*t;glass=1.02+.08*t;
      }else{
        const t=(f-split)/(1-split);
        blend=1-S(t);
        arc=-side*yaw*(.90-1.52*t);
        d*=1-.17*t;alt*=.84+.24*Math.sin(t*Math.PI);
        bank=-.022*side*Math.sin(t*Math.PI);pan=.065*side*(1-S(t));
      }
      if(quiet?.matches) {
        blend=.36*(1-eased);arc=pan=bank=cut=0;
        d=13;alt=5;glass=.92;
      }
      shot.gate=1-S((f-.65)/.35);
    }else if(kind==="launch" || kind==="dream" || kind==="reveal" || kind==="return"){
      blend=1-S((f-.19)/.81);
      arc=side*(yaw*(1-1.68*eased)+slide*arch);
      bank=-side*.042*arch;
      d*=.9+.34*arch;
      alt*=.72+.70*arch;
      if(kind==="launch"){d=33+9*arch;alt=13-9*eased;glass=.81+.045*eased;}
      if(kind==="dream"){alt=13-6*eased;d=23;arc=-.37+.28*eased}
      if(kind==="return"){d=6.5+23*arch;alt=1.15+6.35*arch;arc=-.76+.93*S(f*1.32);aim=.07+.08*arch;}
      if(kind==="reveal"){d=16+13*(1-eased);alt=10-8*eased;arc=.41-.68*eased;}
      shot.gate=blend;
    }else if(kind==="intro" || kind==="outro"){
      const p=kind==="intro"?f:1-f;
      const wave=Math.sin(f*Math.PI);
      if(shot.more){
        // Keep prologue paragraphs in motion without repeating the same take.
        const turn=(shot.slice%2?1:-1);
        arc=turn*lerp(.38,-.21,f);
        d=[28,13,17,38][shot.slice%4]*(1-.19*f);
        alt=[12.8,1.5,5.2,16.6][shot.slice%4]*(.88+.3*wave);
        pan=turn*.06*(1-2*f);glass+=.07*turn;bank=.015*wave*turn;
      }else{
        blend=1-S(p);
        d*=1+.26*wave;alt*=.93+.54*wave;
        arc=side*yaw*(1-1.85*p);
        bank=-side*.042*wave;
        if(kind==="outro"){d+=15*blend;alt+=13*blend;arc*=.65;}
      }
      shot.gate=shot.more?1:1-S((p-.82)/.18);
      cut=kind==="intro"?1-S(Math.min(f,shot.more?1-f:1)/.064):0;
    }else if(kind==="portal"){
      blend=arch;
      d=4.85;alt=1.12;arc=(f<.5?-1:1)*.23;
      glass=.67;aim=.09;bank=.054*side*arch;
      shot.gate=arch;
    }else if(kind==="dive" || kind==="surface"){
      const p=kind==="dive"?f*.68:.68+.32*f;
      blend=Math.sin(Math.PI*S(p));
      d=21+8*(1-S(p));alt=8+15*Math.sin(Math.PI*p);
      arc=-.42+.87*S(p);bank=.07*Math.sin(tau*p);
      if(kind==="surface")alt=lerp(alt,3.2,S(f));
      glass=.79+.03*arch;aim=.03+.12*S(p);
      shot.gate=blend;
    }else{
      // Skim the adjoining asphalt, then rise into the new horizon.
      blend=S(f/.36)*(1-S((f-.59)/.41));
      const swing=S((f-.13)/.68);
      d=lerp(6.25,reach,swing);
      alt=lerp(low,high,swing);
      arc=side*(yaw*(1.24-2.14*swing)+slide*arch);
      bank=side*(.037*Math.sin(tau*f)-.021*arch);
      glass=lerp(1.06,glass,swing);
      aim=.07+.096*swing;pan=-side*.08*(1-swing);
      if(id===4){alt=Math.min(10.5,alt);arc*=.72;}
      shot.gate=S(f/.19)*(1-S((f-.8)/.2));
    }
    shot.flash=cut;
    if(blend<=.00001)return h;
    const factor=soft*(mobileMode?.84:1);
    // Keep the entire camera path on the road side of guardrails, even if
    // the player crossed the gate while hugging the edge of the track.
    const dx=clamp(d*Math.sin(arc*factor),-12.2+run.lateral,12.2+run.lateral);
    const dolly=Math.max(3.65,d*Math.cos(arc*factor));
    const dist=Math.hypot(dx,dolly);
    const rigAngle=Math.atan2(dx,dolly);
    const currentPitch=Math.atan2(camera.pitchSin,camera.pitchCos);
    const currentRoll=Math.atan2(camera.rollSin,camera.rollCos);
    if(kind!=="grid" && kind!=="dive" && kind!=="surface" && kind!=="return"){
      const rear=point(Math.max(0,run.s-dolly));
      alt=Math.max(alt,rear.y-car.y+1.46);
    }
    if(kind==="grid" && f<.335 && !quiet?.matches) shot.focus=dist+1.75+8*S((f-.25)/.085);
    const field=height*glass*Math.min(1,width/(height*1.38));
    const tilt=Math.atan2(alt-.56,dist)-Math.atan(aim*height/Math.max(1,field));
    const heading=h+angleDelta(h,base+rigAngle+pan*factor)*blend;
    const pitch=lerp(currentPitch,tilt,blend);
    const roll=lerp(currentRoll,bank*factor,blend);
    focal=lerp(focal,field,blend);
    camera={x:lerp(camera.x,car.x-dolly*Math.sin(base)-dx*Math.cos(base),blend),
      y:lerp(camera.y,car.y+alt,blend),z:lerp(camera.z,car.z-dolly*Math.cos(base)+dx*Math.sin(base),blend),
      sin:Math.sin(heading),cos:Math.cos(heading),pitchSin:Math.sin(pitch),pitchCos:Math.cos(pitch),
      rollSin:Math.sin(roll),rollCos:Math.cos(roll)};
    // Interpolating two different lenses can displace the subject. Re-solve
    // the elevation at the blended distance instead of pitching around a chord.
    const forward=(car.x-camera.x)*camera.sin+(car.z-camera.z)*camera.cos;
    const locked=Math.atan2(camera.y-car.y-.56,forward)-Math.atan(aim*height/focal);
    const corrected=lerp(pitch,locked,Math.sin(Math.PI*blend));
    camera.pitchSin=Math.sin(corrected);camera.pitchCos=Math.cos(corrected);
    return heading;
  }
  // A small reusable light kernel, graded once for each destination.
  const stamps=new Map();
  function lamp(hue){
    if(stamps.has(hue))return stamps.get(hue);
    const stamp=document.createElement("canvas");
    stamp.width=stamp.height=160;
    const c=stamp.getContext("2d"),g=c.createRadialGradient(80,80,0,80,80,80);
    g.addColorStop(0,"#fffff3");g.addColorStop(.063,hue+"cf");g.addColorStop(.20,hue+"6e");
    g.addColorStop(.49,hue+"22");g.addColorStop(1,hue+"00");
    c.fillStyle=g;c.fillRect(0,0,160,160);
    stamps.set(hue,stamp);return stamp;
  }
  function beam(texture,x,y,a,b,strength) {
    ctx.globalAlpha=clamp(strength,0,1);
    ctx.drawImage(texture,x-a,y-b,a*2,b*2);
  }
  // Solar diffusion is drawn below the buildings and ribs so the scene can
  // fully occlude the disc. The volumetric part uses the GPU depth buffer.
  function skyLight(id,x,y,z,fade,shot,s){
    if(simpleGraphics||z<160||id===8||id===0||id===2||x<-height||x>width+height||y>height*.75)return;
    if(track.index===4 && s>track.cloudClimb-35)return;
    const rim=profile(track),stamp=lamp(rim[5]);
    const edge=track.index===4?S((track.cloudClimb-s-35)/150):1;
    const k=(1-fade*.88)*edge*(shot?1:.82);
    ctx.save();ctx.globalCompositeOperation="lighter";
    beam(stamp,x,y,.65*height,.55*height,.54*k);
    beam(stamp,x,y,.23*height,.23*height,.49*k);
    if(id===4||id===5||id===7){
      beam(stamp,x,y,.76*height,.009*height,k*.44);
      beam(stamp,x,y,.082*height,.082*height,k*.65);
    }
    ctx.restore();
  }
  // Deterministic track-space cohorts. Curves, camera and height all change
  // their projection. No emitter list grows during long races or a replay.
  const dust=Array.from({length:160},(_,i)=>[hash(21+i*37)%1,hash(73+i*101)%1,hash(i*223+10)%1,hash(151+i*17)%1]);
  function floaters(id,s,shot){
    if(simpleGraphics||quiet?.matches||!depthRenderer||run?.memory)return;
    if(id===4 && s>track.cloudClimb-84)return;
    if(id===8&&!shot)return;
    const rig=shot?.rig||profile(track);
    const cold=id===3,under=id===2,city=id===0;
    const size=shot?1.34:1;
    const count=(shot?144:cold||under?104:id===7?85:id===4?62:40)/(mobileMode?2:1);
    const tint=lamp(rig[5]),white=lamp("#d6ecff");
    ctx.save();
    ctx.globalCompositeOperation="lighter";
    // The height, colour and fall rate distinguish spindrift, spray, pollen
    // and light caught in the orbital windows.
    const h=point(s).h,sn=Math.sin(h),cs=Math.cos(h),origin=point(s);
    const clock=sceneTime;
    for(let i=0;i<count;i++){
      const [u,v,w,r]=dust[i];
      const cycle=(v+((s*.0125)%1)+.003*clock)%1;
      const z=68-cycle*80;
      const wave=Math.sin(clock*(.6+.33*u)+i);
      const lane=(u-.5)*41+.94*wave;
      const y=((w+clock*(under?.064:cold?-.066:city?-.14:.014)+200)%1)*17+.3;
      const p=view({x:origin.x+cs*lane+sn*z,y:origin.y+y,z:origin.z-sn*lane+cs*z});
      if(p.z<3.5||p.z>78)continue;
      const scale=focal/p.z,px=width*.5+scale*p.x,py=height*.55-scale*p.y;
      if(px<0||py<0||px>width||py>height||Math.abs(px-width*.5)<width*.115&&py>height*.57)continue;
      const base=S((p.z-3.5)/5)*S((76-p.z)/18)*S(cycle*7)*S((1-cycle)*7)*(.43+.32*r+.16*wave);
      const radius=Math.min(17,scale*(.044+r*.12))*size;
      if(radius<.66)continue;
      if(city) {
        ctx.globalAlpha=base*.42;ctx.fillStyle=i%2?"#9edaff":"#ffc7e0";
        ctx.fillRect(px,py,Math.max(.53,radius*.21),radius*1.6);
      }else if(cold){
        ctx.fillStyle="#ecfdff";ctx.globalAlpha=base*.72;
        ctx.fillRect(px,py,radius*.62,radius*.90);
      }else{
        beam(i%3?tint:white,px,py,radius,radius,base*(shot?.92:.66));
        if(r>.74 && radius>2.75){
          ctx.fillStyle="#fffcf6";ctx.globalAlpha=base*.78;
          ctx.fillRect(px-.62,py-.62,1.24,1.24);
        }
      }
    }
    ctx.restore();
  }
  function finish(shot){
    if(!shot)return;
    const {kind,rig,gate,flash,f,id}=shot;
    if(!(gate>.0001))return;
    ctx.save();
    const tint=rig[5],l=lamp(tint),side=rig[0];
    // Film gate has no new scene titles. It recedes before the first input.
    const margin=["launch","dream","portal"].includes(kind)?0:height*.086*gate;
    const veil=ctx.createLinearGradient(0,0,0,height);
    veil.addColorStop(0,"#070c20a0");veil.addColorStop(.31,"#08091600");veil.addColorStop(.65,"#05091a00");veil.addColorStop(1,"#050713bb");
    ctx.globalAlpha=gate;ctx.fillStyle=veil;ctx.fillRect(0,0,width,height);
    ctx.globalCompositeOperation="lighter";
    if(!quiet?.matches){
      const cx=width*(.5+side*(.77-1.55*S(f))),cy=height*(.34-.14*Math.sin(f*Math.PI));
      if(flash>.001){
        const x=width*(.5+side*.15);
        beam(l,x,height*.54,width*1.62,height*1.33,flash*.46);
        beam(l,x,height*.54,width*.97,height*.053,flash*.82);
      }
      if(kind==="portal" || kind==="dive" || kind==="surface"){
        const power=kind==="dive"?S((f-.68)/.32):kind==="surface"?1-S(f/.69):gate;
        beam(l,width*.5,height*.45,width*.92,height*.89,power*.57);
        if(!simpleGraphics)for(let i=0;i<72;i++){
          const [u,v,w,r]=dust[i];
          const a=u*tau,t=(v+f*.79)%1;
          const d=height*(.16+.97*t*t),dx=Math.cos(a),dy=Math.sin(a);
          const x=width*.5+dx*d,y=height*.46+dy*d*.65,size=(.012+.033*r)*height*t;
          beam(l,x,y,size,size,power*Math.sin(t*Math.PI)*.7);
        }
      }else if(kind==="cross"||kind==="return"||kind==="reveal"||kind==="dream"){
        beam(l,cx,cy,height*.69,height*.32,gate*.23);
        beam(l,cx,cy,height*1.16,height*.014,gate*.42);
      }
    }
    ctx.globalCompositeOperation="source-over";
    ctx.fillStyle="#030612";ctx.globalAlpha=1;
    ctx.fillRect(0,0,width,margin);ctx.fillRect(0,height-margin,width,margin);
    if(kind==="grid"){
      // Countdown remains readable without a gameplay overlay on the hero car.
      const unit=Math.min(height*.042,width*.044),mid=width*.5;
      const k=shot.f*3, y=height-Math.max(height*.051,margin*.5);
      ctx.textAlign="center";ctx.textBaseline="middle";ctx.globalAlpha=gate;
      ctx.fillStyle="#fff";ctx.font="600 "+Math.max(14,unit*.84)+"px system-ui";
      ctx.fillText(String(Math.max(1,3-Math.floor(k))),mid,y);
      for(const sign of [-1,1])for(let i=0;i<3;i++){
        const x=mid+sign*unit*(1.46+i*1.29);
        ctx.fillStyle="#687595";ctx.globalAlpha=.47*gate;
        ctx.fillRect(x-unit*.52,y,unit*1.04,1.45);
        ctx.fillStyle=tint;ctx.globalAlpha=gate;
        ctx.fillRect(x-sign*unit*.52,y,sign*unit*1.04*S(k-i),1.65);
      }
    }
    ctx.restore();
  }
  return {choose,angleRig,skyLight,floaters,finish};
})();
