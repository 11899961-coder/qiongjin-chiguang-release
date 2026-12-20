"use strict";

// Cached sector meshes share the game's depth pass, material atlas and road tests.
const districts=(()=>{
  const rand=n=>hash(n)%1;
  function workshop(origin,turn,red){
    const c=Math.cos(turn),s=Math.sin(turn),faces=[];
    const at=(x,y,z,u,v)=>({x:origin.x+x*c+z*s,y:origin.y+y,z:origin.z+z*c-x*s,plantU:u,plantV:v});
    const steel=red?"#38212e":"#50647e", light=red?"#ff3847":"#ffdda4", edge=red?"#b03948":"#a4b5bc";
    const face=(p,color,kind="metal",max=2000)=>faces.push([p,color,kind,max]);
    function beam(x,y,a,b,z,r,color,kind="metal",max=1400){
      const k=r/Math.hypot(a-x,b-y),i=k*(b-y),j=k*(a-x);
      face([at(x-i,y+j,z),at(a-i,b+j,z),at(a+i,b-j,z),at(x+i,y-j,z)],color,kind,max);
    }
    // Extrude a chamfered plan. Keep floors at a fixed pitch across inclined walls.
    function prism(x,y,z,w,d,h,cut,top,dx,tint,kind="facade",max=2000){
      const a=w*.5,b=d*.5,k=Math.min(cut,a*.82,b*.82);
      const plan=k?[[-a+k,-b],[a-k,-b],[a,-b+k],[a,b-k],[a-k,b],[-a+k,b],[-a,b-k],[-a,-b+k]]:
        [[-a,-b],[a,-b],[a,b],[-a,b]];
      let u=rand(y+z)*.6;
      const roof=[];
      for(let n=0;n<plan.length;n++){
        const [m,t]=plan[n],[q,l]=plan[(n+1)%plan.length];
        const v=u+Math.hypot(m-q,t-l)/55;
        const p=at(x+dx+m*top,y+h,z+t*top,u,h/55.68);
        face([at(x+m,y,z+t,u,0),at(x+q,y,z+l,v,0),at(x+dx+q*top,y+h,z+l*top,v,h/55.68),p],
          k && n%2 && kind==="facade"?steel:tint,kind,max);
        roof.push(p);u=v;
      }
      face(roof,kind==="light"?tint:steel,kind==="light"?kind:"metal",max);
    }
    return {at,faces,face,beam,prism,steel,light,edge};
  }
  function spire(p,n,red){
    const {faces,prism,beam,light,steel,edge}=workshop(p,p.h+(rand(n+32)-.5)*.48,red);
    const tall=169+rand(n*27)*155,hand=n%2?1:-1;
    const glow=red?"#ff394e":n%3===1?"#96f5ff":n%3===2?"#ffd69a":"#e5c5ff";
    const tint=red?"#ba4350":n%2?"#a3c2d6":"#d4cbdc";
    prism(0,-6,0,102,81,34,9,.9,0,steel,"limestone");
    for(const sign of [-1,1]){
      const h=tall*(sign===hand?1:.63+rand(n+1)*.17),x=sign*23,z=sign*8;
      const dx=hand*(red?13:6),z0=z-24;
      prism(x,26,z,46,48,h*.51,6,1,0,tint);
      prism(x,26+h*.51,z,47,49,4,6,1,0,steel,"metal");
      prism(x,30+h*.51,z,42,43,h*.49,5,.72,dx,tint);
      prism(x+dx,30+h,z,31,32,5,4,.95,0,edge,"metal");
      prism(x+dx,35+h,z,24,25,h*.086,4,.69,dx*.3,tint);
      prism(x+dx*1.3,35+h*1.086,z,17,18,1.1,3,1,0,glow,"light");
      prism(x+dx*1.3,36+h*1.086,z,2.5,2.5,h*.108,0,.23,0,steel,"metal");
      for(const k of [-1,1]){
        beam(x+k*15,26,x+k*15,26+h*.51,z0-.1,1.2,edge);
        beam(x+k*15,26,x+k*15,26+h*.5,z0-.18,.31,glow,"light");
      }
      // Inclined paired outriggers at the crown, interrupted by maintenance decks.
      for(let j=0;j<5;j++){
        const y=29+h*.1*j;
        beam(x+(j%2?14:-14),y,x+(j%2?-14:14),y+h*.1,z0-.25,.62,edge,"metal",1040);
        if(j%2===0)beam(x-16,y,x+16,y,z0-.45,.32,glow,"light",1000);
      }
    }
    const bridge=26+tall*.39;
    prism(0,bridge,0,46,21,11,0,1,0,edge);
    beam(-20,bridge,20,bridge,-10.6,.86,glow,"light");
    for(const k of [-1,1])beam(0,bridge,19*k,bridge-18,-10,1.5,steel);
    return {p,faces};
  }
  function arcade(station,n,side,red){
    const p=point(station,side*(red?33:26),0,0);
    if(!clearOfRoad(p,red?14:12))return null;
    const {at,faces,prism,beam,face,light,steel,edge}=workshop(p,p.h,red);
    const color=red?"#ff3549":n%2?"#94edff":"#f5b0d7";
    if(red){
      // Dislocated shaft: a visible, slanting fault exposes the load-bearing cage.
      const h=46+rand(n+side)*32,split=h*.55;
      prism(0,-9,0,15,18,split+9,2,1,0,"#b3444d");
      prism(0,split,0,15.6,18.4,1,2,1,0,light,"light");
      prism(side*2,split+5,0,14,17,h*.56,2,.88,side*3,"#b24a61");
      prism(side*5,h*1.11+5,0,13,16,1,2,1,0,light,"light");
      for(let k=-2;k<=2;k++){
        beam(k*2,split,side*2+k*2,split+7,-6,.19,edge,"metal",440);
        beam(k*2,split,side*2+k*2,split+6,-4,.09,light,"light",360);
      }
      for(let k=0;k<4;k++){
        const x=k%2?5:-5,y=2+k*(split-2)/4;
        beam(x,y,-x,y+(split-2)/4,-9.08,.36,edge);
        beam(x,y,-x,y+(split-2)/4,-9.15,.1,color,"light",340);
      }
      for(const k of [-1,1]){
        const a=at(k*6,0,-7),b=at(k*6+side*13,0,26);
        if(!clearOfRoad(b,2))continue;
        for(let j=0;j<7;j++){
          const wire=(i,d)=>({x:mix(a.x,b.x,i/7),z:mix(a.z,b.z,i/7),y:p.y+split-3-7*Math.sin(i/7*2.25)+d});
          face([wire(j,0),wire(j+1,0),wire(j+1,.12),wire(j,.12)],steel,"metal",260);
        }
      }
    } else {
      // Glass concourse, stepped parapet, recessed shops and a double cantilever canopy.
      const e=8+rand(n+side)*5;
      prism(0,-6,0,14,18,6.7,1,1,0,steel,"limestone");
      prism(0,.7,0,13,17,e,1,1,0,n%2?"#e2bfd0":"#a1c7e2");
      prism(0,e+.7,0,14.2,17.8,1.2,1,1,0,steel,"metal");
      prism(1.4*side,e+1.9,0,9,13,e*.78,1,1,0,"#b7bbce");
      prism(1.4*side,e*1.78+1.9,0,9.2,13.3,.32,1,1,0,color,"light");
      for(const k of [0,1]){
        const y=3.9+k*3.6;
        const span=(k?8.1:9.7)*-side;
        const quad=(x,a,b,z,r,tone,mat)=>face([at(x,a,-z),at(x,a,z),at(r,b,z),at(r,b,-z)],tone,mat,335);
        quad(span,y,y+.5,8.5,-side*6,steel,"metal");
        quad(span,y-.2,y,8.5,span,color,"light");
        for(let j=-7;j<=7;j+=3.5)beam(-side*6.55,y-1.48,span,y-.17,j,.09,edge,"metal",225);
      }
      for(const k of [-1,1]){
        beam(k*5.2,0,k*5.2,e+.6,-8.61,.24,steel);
        beam(k*5.2,2,k*5.2,e+.6,-8.66,.063,light,"light",300);
      }
    }
    return {p,faces};
  }
  function render(distance){
    if(!depthRenderer || simpleGraphics || track.chapterTwo)return;
    const red=track.index===8;
    const end=red?track.points.length-4:track.length-515;
    const bank=track.recastCity??=new Map();
    function draw(id,build,range,pad){
      if(!bank.has(id)){
        if(bank.size>=72)bank.delete(bank.keys().next().value);
        bank.set(id,build());
      }
      const mesh=bank.get(id);
      if(!mesh)return;
      const v=view(mesh.p);
      if(v.z< -pad || v.z>range || Math.abs(v.x)>(v.z+pad)*width/(2*focal)+pad)return;
      for(const [quad,tone,kind,max] of mesh.faces)if(v.z<=max)polygon(quad,tone,1,kind);
    }
    for(let i=Math.max(0,Math.floor((distance-510)/340));i*340+130<Math.min(distance+1520,end);i++){
      const station=i*340+130;
      draw("s"+i,()=>{
        const p=point(station,(rand(i+101)<.5?1:-1)*(160+rand(i)*130),0,0);
        p.y=landSurface-1;
        return clearOfRoad(p,82)?spire(p,i,red):null;
      },1580,103);
    }
    for(let i=Math.max(0,Math.floor((distance-100)/87));i*87+47<Math.min(distance+485,end);i++){
      const station=i*87+47+Math.floor(rand(i)*20);
      if(forkAt(track,station,100))continue;
      const side=(i%2?1:-1);
      draw("p"+i,()=>arcade(station,i,side,red),495,25);
    }
  }
  // Keep the original podium dimensions, but use beveled curtain walls at mid-rise scale.
  function glass(p,w,d,h,seed,tint,lamp){
    const c=Math.cos(p.h),s=Math.sin(p.h),half=w/2,deep=d/2;
    const k=Math.min(half,deep)*(.16+rand(seed)*.32);
    const plan=[[-half+k,-deep],[half-k,-deep],[half,-deep+k],[half,deep-k],[half-k,deep],[-half+k,deep],[-half,deep-k],[-half,-deep+k]];
    const broken=track.index===8;
    const rim=broken?"#733747":rand(seed+1)<.5?"#a2afa9":"#77889a";
    const lights=lamp || (broken?"#ff434f":seed%2?"#f5c681":"#8dd9f6");
    const floors=Math.round(h/3.48)/16;
    const local=(x,y,z,u,v)=>({x:p.x+x*c+z*s,y:p.y+y,z:p.z+z*c-x*s,plantU:u,plantV:v});
    const top=[];
    let u=rand(seed+61);
    for(let j=0;j<8;j++){
      const [x,z]=plan[j],[a,b]=plan[(j+1)%8],end=u+Math.hypot(a-x,b-z)/55;
      const A=local(x,h,z,u,floors);
      top.push(A);
      const dx=camera.x-p.x,dz=camera.z-p.z;
      if((b-z)*(dx*c-dz*s-x)-(a-x)*(dx*s+dz*c-z)>=-1){
        polygon([local(x,0,z,u,0),local(a,0,b,end,0),local(a,h,b,end,floors),A],j%2?rim:tint,1,"facade");
        if(j%2===1 && h>21){
          const slit=(t,y)=>local(mix(x,a,t)*1.006,y,mix(z,b,t)*1.006);
          polygon([slit(.45,5),slit(.55,5),slit(.55,h*.96),slit(.45,h*.96)],lights,1,"light");
        }
      }
      u=end;
    }
    polygon(top,rim,1,"metal");
  }
  // The rift reuses the intact facade UVs but pivots the broken floors about their fracture.
  function fault(anchor,scale,seed,amount){
    const c=Math.cos(anchor.h),s=Math.sin(anchor.h);
    const toWorld=(x,y,z,u,v)=>({x:anchor.x+scale*(x*c+z*s),z:anchor.z+scale*(z*c-x*s),
      y:anchor.y+scale*y,h:anchor.h,plantU:u,plantV:v});
    const eye=view(anchor),near=eye.z<470;
    const tangent=anchor.fallSide;
    const open=anchor.fallClear??=clearOfRoad(anchor,51*scale);
    const trim=landmarkPalette("#542d3e");
    for(const [x,z,nominal] of [[-6,-3,33],[4,1,24],[0,4,17]]){
      const h=nominal+rand(seed+x)*13+rand(seed*3+x+17)**3*22;
      const progress=easeFall(amount,x);
      const split=h*(.26+rand(seed+z)*.2),y=split*(1-.94*progress**2);
      const floor=toWorld(x,0,z);
      glazedTower(floor,scale*8,scale*8,y*scale,seed+x,"#bf3749");
      const lean=open ? .52+rand(seed+x+51)*.97 : Math.atan2(4,h-split);
      const angle=tangent*progress*lean;
      const a=Math.cos(angle),b=Math.sin(angle);
      const top=(m,k,n,u,v)=>toWorld(x+m*a+k*b,y+k*a-m*b-(h-split)*.36*progress**3,z+n,u,v);
      const rise=h-split;
      for(const side of [-1,1]){
        const uv=rise*scale/55,span=8*scale/55;
        polygon([top(-4,0,side*4,0,0),top(4,0,side*4,span,0),top(4,rise,side*4,span,uv),top(-4,rise,side*4,0,uv)],"#e33747",1,"facade");
        polygon([top(side*4,0,-4,0,0),top(side*4,0,4,span,0),top(side*4,rise,4,span,uv),top(side*4,rise,-4,0,uv)],"#ac3d58",1,"facade");
        if(!near)continue;
        const back=side*4.06;
        for(const u of [-3.83,3.65])polygon([top(u,0,back),top(u+.17,0,back),top(u+.17,rise,back),top(u,rise,back)],"#6b3243",1,"metal");
        for(let j=0;j<4;j++){
          const x0=j*2-4;
          polygon([top(x0,0,back),top(x0+2,0,back),top(x0+.8,-.5-rand(j+seed)*2.7,back)],j%2?"#ff483e":"#70212a",1,"light");
        }
      }
      polygon([top(-4,rise,-4),top(4,rise,-4),top(4,rise,4),top(-4,rise,4)],"#693944",1,"metal");
      if(near) for(let i=0;i<6;i++){
        const t=clamp(progress*1.38-.09*i,0,1);
        const chip=toWorld(x+(rand(i+seed)-.5)*(8+8*t),Math.max(.25,y-11*t*t+6*t),z-4-t*(2+rand(seed+i*3)*6));
        chip.h+=t*5+i;
        solid(chip,scale*(.48+rand(seed+i)*1.3),scale*.77,scale*.39,trim);
      }
    }
  }
  function easeFall(amount,x){return smoothMemory((amount-Math.abs(x)*.012)/.93);}

  function outpost(p,stage,seed,side){
    if(simpleGraphics || !depthRenderer || view(p).z>580)return;
    const {at,prism,faces,beam,steel,edge}=workshop(p,p.h,false);
    const gold="#f5bd78",cyan="#9beaff";
    if(stage<2){
      prism(0,-2,0,7,7,6,2,.80,0,"#736963","limestone");
      for(const y of [6,16,19.5])prism(0,y,0,4.9,4.9,.41,1.1,1,0,steel,"metal");
      for(const k of [-1,1])beam(k*2.8,3,k*1.45,19,-2,.29,edge);
      prism(0,19.9,0,4.7,4.7,.21,1,1,0,gold,"light");
    }else if(stage===2||stage===4){
      for(const side of [-1,1]){
        const top=stage===2?37+rand(seed+side)*25:26+rand(seed+side)*21;
        prism(5*side,-5,side*6,11,14,top,4,.4,side*2,stage===2?"#7981a7":"#76685e",stage===2?"crystal":"rock");
        beam(6*side,2,side*7,top*.74,side*6-7,.088,cyan,"light");
      }
    }else if(stage===3){
      // Rusted hopper doors, glazing, ribs and two bogies on the suspended car.
      prism(0,2.16,0,5.86,14.3,1.22,.45,1,0,"#662d28","metal");
      prism(0,6.79,0,5.86,14.3,.3,.45,.8,0,"#9d7662","metal");
      for(const sign of [-1,1]){
        for(const z of [-5,-3,-1,1,3,5]){
          const x=sign*2.85;
          faces.push([[at(x,4.1,z-.76),at(x,4.1,z+.76),at(x,5.94,z+.76),at(x,5.94,z-.76)],"#293443","metal",430]);
          beam(x,3.3,x,6.7,z-.9,.09,edge);
        }
        for(const z of [-5.1,5.1])prism(sign*1.7,1,z,1.3,3.6,1.3,0,1,0,"#222336","metal");
      }
    }else{
      prism(0,-21,0,16,20,18,4,.82,0,steel,"metal");
      prism(0,-3,0,18,22,2,4,1,0,edge,"metal");
      prism(0,-1,0,17,21,.56,3,1,0,cyan,"light");
      for(const sign of [-1,1]){
        beam(sign*6,1,sign*2.4,21,-6,.74,edge);
        beam(sign*6,1,sign*2.4,21,-7,.14,cyan,"light");
      }
      prism(0,4,0,6,7,27,2,.52,0,"#58709b");
      prism(0,31,0,3.6,3.8,3,1,1,0,gold,"light");
    }
    const distance=view(p).z;
    for(const [v,tone,kind,max] of faces)if(distance<max)polygon(v,tone,1,kind);
  }
  // Rock strata have a continuous foot below the valley floor, even on switchbacks.
  function ridge(p,seed,h,stage,ground){
    const c=Math.cos(p.h),s=Math.sin(p.h);
    const radius=36+rand(seed)*14;
    const corners=8,side=stage===2?"#73667c":stage===3?"#81504b":ground;
    let prior=null;
    for(const [f,k] of [[-.8,1],[.18,.83],[.67,.51],[.88,.26],[1,.05]]){
      const ring=[];
      for(let j=0;j<corners;j++){
        const angle=j*Math.PI*2/corners;
        const r=radius*k*(.72+rand(j+seed+f)*.26);
        const x=r*Math.cos(angle)+f*4,z=r*Math.sin(angle)*1.52;
        ring.push({x:p.x+x*c+z*s,y:p.y+h*f+4*rand(seed*7+j),z:p.z+z*c-x*s});
      }
      if(prior)for(let j=0;j<corners;j++){
        const next=(j+1)%corners;
        const color=stage===4&&f>.85?"#ddd8db":side;
        polygon([prior[j],prior[next],ring[next]],color,1,stage===4?"snow":"rock");
        polygon([prior[j],ring[next],ring[j]],color,1,stage===2 && j%3===0?"crystal":"rock");
      }
      prior=ring;
    }
    polygon(prior,side,1,"rock");
  }
  return {render,glass,fault,outpost,ridge};
})();
