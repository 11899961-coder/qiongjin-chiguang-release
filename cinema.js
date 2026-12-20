"use strict";

// All shots use the scene clock. Pausing, skipping and slow motion move effects and camera together.
const cinema=(()=>{
  const tau=Math.PI*2, ease=t=>smoothMemory(t), rand=i=>hash(i)%1;
  const quiet=window.matchMedia?.("(prefers-reduced-motion: reduce)");
  function aim(x,y,z,heading,pitch,roll){
    return {x,y,z,sin:Math.sin(heading),cos:Math.cos(heading),pitchSin:Math.sin(pitch),
      pitchCos:Math.cos(pitch),rollSin:Math.sin(roll),rollCos:Math.cos(roll)};
  }
  function orbit(center,angle,rise,radius,target,tilt,offset=0){
    const x=Math.sin(angle)*radius,z=Math.cos(angle)*radius;
    const heading=Math.atan2(-x,-z)+offset;
    camera=aim(center.x+x,center.y+rise,center.z+z,heading,Math.atan2(rise-target,radius),tilt);
    return heading;
  }
  function flare(x,y,r,strength,color){
    if(strength<.002)return;
    ctx.save();
    ctx.globalAlpha=clamp(strength,0,1);
    ctx.translate(x,y);ctx.scale(r,r);
    ctx.globalCompositeOperation="lighter";
    const g=ctx.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,"#fff5e7");g.addColorStop(.055,color+"bc");
    g.addColorStop(.24,color+"3e");g.addColorStop(1,color+"00");
    ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);
    ctx.scale(2.6,.017);ctx.fillRect(-1,-1,2,2);ctx.restore();
  }
  function gate(power){
    if(power<=.001)return;
    ctx.save();
    const edge=height*.076*power;
    const shade=ctx.createLinearGradient(0,0,0,height);
    shade.addColorStop(0,"#040712b0");shade.addColorStop(.3,"#04071200");
    shade.addColorStop(.63,"#0a102600");shade.addColorStop(1,"#090d2190");
    ctx.globalAlpha=power;ctx.fillStyle=shade;ctx.fillRect(0,0,width,height);
    ctx.fillStyle="#030710";ctx.fillRect(0,0,width,edge);ctx.fillRect(0,height-edge,width,edge);
    ctx.restore();
  }
  let vapor;
  function cloudSheet(){
    if(vapor)return vapor;
    vapor=document.createElement('canvas');
    vapor.width=1152;vapor.height=286;
    const p=vapor.getContext('2d');
    for(let row=0;row<3;row++){
      for(let i=0;i<224;i++){
        const x=rand(i*23+row)*1152,y=108+row*59+Math.sin(x*.016+row)*23+rand(i*113+9)*28;
        const r=25+rand(i*14+row+1)*62;
        const g=p.createRadialGradient(x,y-.26*r,0,x,y,r);
        const tint=row===2?"#727398":row===1?"#edccda":"#fce4d8";
        g.addColorStop(0,tint+"cd");g.addColorStop(.56,tint+"61");g.addColorStop(1,tint+"00");
        p.fillStyle=g;p.fillRect(x-r,y-r,2*r,2*r);
      }
    }
    return vapor;
  }
  function sky(h,t,opening){
    const g=ctx.createLinearGradient(0,0,0,height);
    g.addColorStop(0,opening?"#09142f":"#322a58");g.addColorStop(.48,"#846691");g.addColorStop(.64,"#ffc6af");g.addColorStop(1,"#879ccd");
    ctx.fillStyle=g;ctx.fillRect(0,0,width,height);
    if(!opening || t>3)paintFortressSky(h,.05,opening?ease((t-3)/1.82):.93,false);
    photographicSky(5,h,opening?.88:.93);
    ctx.save();
    // Two depths of fine backlit dust drift in opposite directions as the camera banks.
    ctx.fillStyle="#fff3df";
    const dots=simpleGraphics?46:178;
    for(let i=0;i<dots;i++){
      const layer=i%4?.14:.36;
      const u=(rand(i*93)+4-h*layer+t*.004*layer)%1;
      const v=(rand(i*29+4)+2-t*.009*layer)%1;
      const r=(.36+rand(i+6)*1.36)*(1.16-layer);
      ctx.globalAlpha=.32+.22*Math.sin(t*1.28+i);
      ctx.fillRect(u*width,v*height,r,r);
    }
    ctx.restore();
    paintHighClouds(h,.092);
    const bank=paintCloudBank(h,.97);
    const sun=view({x:camera.x-.42,y:camera.y+.33,z:camera.z+.7});
    if(sun.z>.08)flare(width*.5+focal*sun.x/sun.z,height*.55-focal*sun.y/sun.z,height*.54,opening?.23:.32,"#ffd8ad");
    if(bank)return;
    const cloud=cloudSheet();
    ctx.save();
    for(let i=0;i<3;i++){
      ctx.globalAlpha=.54+i*.12;
      const shift=(.48+.21*Math.sin(h+i)+.13*Math.sin(t*.045+i))*width;
      ctx.drawImage(cloud,-shift,height*(.38+.122*i),width*2,height*.48);
    }
    ctx.restore();
  }
  function opening(t,center){
    const zoom=ease(t/3),burst=Math.max(0,t-3),release=ease(burst/2.8);
    const sweep=quiet?.matches?.1:1;
    const a=-2.43-.47*sweep*zoom-.036*Math.sin(t*.19);
    const kick=burst>0?sweep*Math.sin(28*burst)*Math.exp(-3.2*burst):0;
    const h=orbit(center,a, mix(213,2,zoom)+28*release+kick*5,820-218*zoom+185*release,
      89-15*release,.007*kick,.12*(1-zoom));
    focal=Math.min(height*(.96-.09*release),width*.76);
    sky(h,t,true);
  }
  function openingFinish(t,center){
    const pos=view(center);
    const p=t-3;
    if(pos.z>0 && p>-.86){
      const x=width*.5+focal*pos.x/pos.z,y=height*.55-focal*(pos.y+26)/pos.z;
      flare(x,y,height*(p<0?.26:.88),p<0?.49*ease((p+.86)/.86):Math.exp(-2.3*p),"#96ceff");
    }
    gate(.96*ease(t/.4));
  }
  function aerial(t,center){
    const f=clamp((t-2)/(fortressRoadReveal-2),0,1),u=ease(f);
    const a=-3.79+(quiet?.matches?.47:1.56)*(.18*f+.82*u);
    const lift=303+179*Math.sin(Math.PI*f)-232*u;
    const h=orbit(center,a,lift,756-281*u,98+9*Math.sin(f*Math.PI),-.044*Math.sin(f*tau),(.5-u)*.12);
    focal=Math.min(height*(1.06-.15*Math.sin(f*Math.PI)),width*.76);
    sky(h,t,false);
    return h;
  }
  function link(t,restored){
    if(restored?(t<.24||t>=6.24):t<2)return;
    const age=t-(restored?.24:2);
    const fault=!restored && t>9;
    const on=ease(age/.74)*(restored?1-ease((t-5.57)/.67):1-ease((t-19.3)/2.5));
    const hue=restored?"#5cf4c3":fault?"#ff3955":"#7eacfd";
    ctx.save();ctx.translate(width*.5,height*.5);
    const r=Math.min(height*.65,width*.42);
    const g=ctx.createRadialGradient(0,0,r*.25,0,0,r);
    g.addColorStop(0,hue+"00");g.addColorStop(.64,hue+"16");g.addColorStop(1,hue+"00");
    ctx.globalAlpha=on;ctx.fillStyle=g;ctx.fillRect(-r,-r,r*2,r*2);
    ctx.strokeStyle=hue;ctx.lineWidth=1;
    for(let i=0;i<5;i++){
      const radius=r*(.54+.06*i),a=age*.15*(i%2?1:-1)+i;
      ctx.globalAlpha=on*(.14+i*.031);
      for(let j=0;j<8;j++){
        const phase=j*Math.PI/4+a+(fault?.065*Math.sin(t*12+j*3):0);
        ctx.beginPath();ctx.arc(0,0,radius,phase,phase+.23+rand(j+i*26)*.47);ctx.stroke();
      }
    }
    for(let i=0;i<94;i++){
      const angle=i*2.4+age*.033,rho=r*(.42+rand(43*i)*.54);
      ctx.globalAlpha=on*(.26+.23*Math.sin(i+age*1.9));ctx.fillStyle=hue;
      ctx.fillRect(Math.cos(angle)*rho,Math.sin(angle)*rho,i%8?1.1:4,1.4);
    }
    ctx.restore();
    if(restored)flare(width*.5,height*.52,height*1.3,ease((t-5.62)/.62),"#acfaff");
  }
  return {opening,openingFinish,aerial,link,gate};
})();
