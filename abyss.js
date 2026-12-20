"use strict";

// Only stations close to the player retain their masonry and vegetation.
function abyssPassScene(distance) {
  if(!depthRenderer || track.chapterTwo || run?.memory || (track.index!==2 && track.index!==7)) return;
  const sea=track.index===2, end=track.length-(sea?460:180);
  const cache=track.abyssPass ??= new Map();
  const tau=Math.PI*2;
  const visible=(p,r,limit)=>{
    const eye=view(p);
    return eye.z>-r && eye.z<limit && Math.abs(eye.x)<(eye.z+r)*width/(2*focal)+r;
  };
  const frame=(o,h)=>{
    const c=Math.cos(h),s=Math.sin(h);
    return (x,y,z=0)=>({x:o.x+x*c+z*s,y:o.y+y,z:o.z+z*c-x*s,h});
  };
  const ivory=["#ffe2bb","#8c799e","#a28eab","#ead5bc","#fff6e2"];
  const stone=["#7699a0","#3a646f","#436b77","#527d83","#90bbb5"];
  const metal=["#e6c988","#8e6155","#846964","#ba9584","#fff0b1"];
  const lit=sea?"#6fffe0":"#ffedbf";
  function build(s,side,small) {
    const seed=s*side,rand=i=>hash(seed+i*37)%1;
    const off=small ? 22.8+rand(81)*1.9 : 91+rand(7)*31;
    const center=point(s,off*side,0,0);
    if(!clearOfRoad(center,small?5:49))return null;
    if(forkAt(track,s,70))return null;
    const faces=[],blocks=[];
    const at=frame(center,center.h+side*(small?.45:.6));
    const face=(verts,tint,kind="metal",limit=900,alpha=1)=>faces.push({verts,tint,kind,limit,alpha});
    const box=(x,y,z,w,h,d,colors,kind="limestone",limit=900)=>blocks.push({p:at(x,y,z),w,h,d,colors,kind,limit});
    if(small) {
      const tint=rand(4)>.55?"#fa8c83":"#da708e";
      for(let k=0;k<5;k++) {
        const x=(k-2)*.55,y=2.3+rand(k)*4,z=rand(k+82)*2-1;
        const sway=(rand(k+21)-.5)*2;
        const tip=(t,b)=>at(x+t*sway+b+Math.sin(k+t*5)*.35,t*y-.35,z);
        for(let j=0;j<4;j++){
          const a=j/4,b=a+.25;
          face([tip(a,0),tip(b,0),tip(b,.41*(1-b)),tip(a,.41*(1-a))],
            k%2?"#4bb898":"#438996","terrain",153);
        }
      }
      for(let k=0;k<4;k++){
        const h=1.9+rand(k+92)*2.5,x=(k-1.5)*1.5;
        const sprig=(x0,y0,x1,y1,r,col)=>{
          face([at(x0-r,y0,-.9),at(x1-r*.45,y1,-1.03),at(x1+r*.45,y1,-1.03),at(x0+r,y0,-.9)],col,"light",200);
        };
        sprig(x,-1,x+.15,h,.16,tint);
        for(const sign of [-1,1]) {
          const branch=x+sign*(.42+rand(k+8)*.54);
          sprig(x+.08,h*.34,branch,h*.7,.11,tint);
          sprig(branch,h*.7,branch+sign*.08,h*.98,.09,"#ffb096");
          sprig(branch,h*.71,branch+sign*.39,h*.87,.076,tint);
        }
      }
      box(0,-4,0,6,4.5,3.6,stone,"rock",220);
    } else if(sea) {
      const spring=13+rand(91)*19;
      for(const sign of [-1,1]) {
        const x=sign*25;
        box(x,-47,0,11,47+spring,12,stone);
        for(const y of [1,spring-4,spring-.5]) {
          box(x,y,0,14,1.3,14,stone,"limestone",535);
          box(x,y+.94,0,14.1,.22,14.1,Array(5).fill(lit),"light",392);
        }
        for(const r of [-3,0,3])box(x+r,-8,-6.4,.8,spring+4,1.25,stone,"rock",405);
        box(x,spring,0,8,6+rand(3)*13,7,stone);
        for(let k=0;k<4;k++) box(x+sign*(7+k*3),-29,0,3,41+spring-k*4,6,stone,"rock",432);
      }
      const node=(i,r,z)=>at(Math.cos(i*Math.PI/18)*r,spring+Math.sin(i*Math.PI/18)*r,z);
      for(let i=0;i<18;i++) {
        const radius=i===8||i===9?30:27+rand(i)*1.2;
        const j=i+.98;
        face([node(i,19,-5),node(j,19,-5),node(j,radius,-5),node(i,radius,-5)],i%2?"#8ba4a3":"#72989d","limestone");
        face([node(i,19,5),node(j,19,5),node(j,19,-5),node(i,19,-5)],"#477484","rock");
        face([node(i,20,-5.07),node(j,20,-5.07),node(j,20.56,-5.07),node(i,20.56,-5.07)],lit,"light",650);
        face([node(i,radius,-5),node(j,radius,-5),node(j,radius,5),node(i,radius,5)],"#508889","rock",535);
      }
    } else {
      const radius=24+rand(6)*12;
      const origin=at(0,15+radius,0);
      box(0,-11,0,28,9,24,ivory);
      box(0,-3,0,31,1,27,metal,"metal");
      box(0,-2,0,25,6,22,ivory);
      for(const sign of [-1,1]){
        box(sign*9,4,0,4,13,9,ivory);
        box(sign*9,17,0,6,1.2,10,metal,"metal");
        for(let k=0;k<4;k++){
          const x=sign*(4+2.6*k),h=63+rand(k)*39;
          face([at(x,-4,-13),at(x+2,-4,-13),at(x+2,-h,-17),at(x-.7,-h,-17)],k%2?"#98deff":"#f5f0ff","light",485,.43);
        }
      }
      // Three differently inclined armillary bands surround the suspended star.
      for(let r=0;r<3;r++){
        const tilt=r===0?0:r===1?.83:-.76;
        const ring=(i,d,z=0)=>{
          const x=Math.cos(i*tau/44)*d,y=Math.sin(i*tau/44)*d*(r===0?1:.41);
          return at(x*Math.cos(tilt)-y*Math.sin(tilt),15+radius+x*Math.sin(tilt)+y*Math.cos(tilt),z+(r===0?0:Math.sin(i*tau/44)*d*.9));
        };
        const R=radius*(1-.09*r);
        for(let i=0;i<44;i++) {
          const j=i+1;
          face([ring(i,R),ring(j,R),ring(j,R-2),ring(i,R-2)],i%4?"#e9b473":"#fff1d2","metal",r===2?588:880);
          face([ring(i,R,-.06),ring(j,R,-.06),ring(j,R-.41,-.06),ring(i,R-.41,-.06)],lit,"light",590);
          if(!r && i%2===0)face([ring(i-.11,R+1),ring(i+.11,R+1),ring(i+.11,R-3.9),ring(i-.11,R-3.9)],lit,"light",502);
        }
      }
      for(let i=0;i<16;i++){
        const spire=t=>{
          const a=t*tau/16,r=t%4===0?15:t%2===0?7:3.3;
          return at(Math.cos(a)*r,origin.y-center.y+Math.sin(a)*r,0);
        };
        face([origin,spire(i),spire(i+1)],i%2?"#fffde7":"#ffbb8b","light");
      }
    }
    return {center,faces,blocks};
  }
  function cluster(s,side,small){
    const key=side*(2*s+Number(small)+1);
    if(!cache.has(key)){
      if(cache.size>=42)cache.delete(cache.keys().next().value);
      cache.set(key,build(s,side,small));
    }
    const group=cache.get(key);
    if(!group||!visible(group.center,small?8:60,small?226:870))return;
    const depth=view(group.center).z;
    for(const b of group.blocks)if(depth<b.limit)solid(b.p,b.w,b.d,b.h,b.colors,0,b.kind);
    for(const f of group.faces)if(depth<f.limit)polygon(f.verts,f.tint,f.alpha,f.kind);
    if(!sea)floatingIsland({...group.center,y:group.center.y-11},22,s);
  }
  if(!simpleGraphics && sea)for(let s=Math.max(40,Math.floor((distance-36)/40)*40);s<Math.min(distance+218,end);s+=40) {
    cluster(s,s%80?1:-1,true);
  }
  for(let s=Math.max(282,282+Math.floor((distance-510)/318)*318);s<Math.min(distance+832,end);s+=318) {
    if(!simpleGraphics || s%636===282)cluster(s,s%636===282?1:-1,false);
  }
  if(!sea || simpleGraphics)return;
  // A manta travels across the upper water column, clear of the driving corridor.
  for(let s=Math.max(255,255+Math.floor((distance-330)/418)*418);s<Math.min(distance+360,end);s+=418) {
    const phase=sceneTime*.16+s*.13, flap=sceneTime*1.68+s;
    const p=point(s,Math.sin(phase)*52,23+Math.cos(phase)*6,0);
    if(!visible(p,25,370))continue;
    const at=frame(p,p.h+Math.PI/2-.4*Math.sin(phase));
    for(const side of [-1,1]) {
      const wing=(i,t)=>{
        const f=i/9;
        const wave=(Math.sin(flap-2*f)*6+1.1)*f*f;
        return at(side*f*16,wave+(1-f)*Math.sin(t*Math.PI)*-1.7,(1-f)*(6-14*t)-3*f*f);
      };
      for(let i=0;i<9;i++)for(let j=0;j<3;j++){
        polygon([wing(i,j/3),wing(i+1,j/3),wing(i+1,(j+1)/3),wing(i,(j+1)/3)],
          j===1&&i<6?"#b8d9dc":j===0?"#356080":"#638e9d",1,"stone");
      }
      polygon([at(side*1.8,0,5),at(side*2.6,.32,8),at(side*3.1,0,4)],"#5b8a96",1,"stone");
    }
    polygon([at(-.38,0,-6),at(.38,0,-6),at(Math.sin(flap)*1.2,2,-25)],"#345367",1,"stone");
  }
}
