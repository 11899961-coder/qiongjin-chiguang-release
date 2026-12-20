"use strict";

// Each roadside cell owns its geometry. The camera and moving beacons are sampled separately.
function industrialPassScene(distance) {
  const fault=track.index===8;
  if(!depthRenderer || track.chapterTwo || (!fault && track.index!==6))return;
  const stop=fault ? track.points.length-2 : track.ascentStart-170;
  if(distance>stop)return;
  const cache=track.industrialCells??=new Map();
  const range=simpleGraphics?425:810;
  const first=Math.max(0,Math.floor((distance-160)/104));
  for(let n=first;n*104<Math.min(stop,distance+range);n++){
    const station=n*104+39;
    if(station>stop || forkAt(track,station,110))continue;
    for(const bank of [-1,1]){
      const key=bank*(n+1);
      if(!cache.has(key)){
        if(cache.size>=38)cache.delete(cache.keys().next().value);
        cache.set(key,industrialCell(station,n,bank,fault));
      }
      const cell=cache.get(key);
      if(!cell)continue;
      const p=view(cell.anchor);
      if(p.z<-86 || Math.abs(p.x)>(p.z+96)*width/(2*focal)+114)continue;
      const depth=Math.max(0,p.z)*(simpleGraphics?1.9:1);
      const blink=Math.sin(sceneTime*(fault?4.1:2.25)+n*1.42)>-.04;
      for(const [vertices,tone,material,limit,pulse] of cell.faces){
        if(depth>limit || (pulse && !blink))continue;
        polygon(vertices,tone,1,material);
      }
      if(cell.scan && depth<252){
        const h=cell.scan.high+(sceneTime*2.5+n*.56)%8;
        polygon(cell.scan.line(h,h+.14),"#ff9382",1,"light");
      }
    }
  }
}

function industrialCell(station,n,bank,fault) {
  const origin=point(station,0,0,0);
  const c=Math.cos(origin.h),s=Math.sin(origin.h);
  const at=(x,y,z=0)=>({x:origin.x+x*bank*c+z*s,z:origin.z-x*bank*s+z*c,y:origin.y+y});
  const cell={anchor:at(35,5),faces:[]};
  const face=(vertices,tone,kind="metal",limit=910,pulse=false)=>cell.faces.push([vertices,tone,kind,limit,pulse]);
  const steel=fault?"#542938":"#677689", dark=fault?"#241c2c":"#394a5d";
  const rust=fault?"#993d40":"#c4633e",lamp=fault?"#ff2b34":"#ffb664";
  const front=(x,y,w,h,z,tone,kind,limit,pulse)=>face(
    [at(x,y,z),at(x+w,y,z),at(x+w,y+h,z),at(x,y+h,z)],tone,kind,limit,pulse);
  const box=(x,y,z,w,h,l,color,limit=880)=>{
    const a=x-w*.5,b=x+w*.5,u=z-l*.5,v=z+l*.5;
    front(a,y,w,h,u,color,"metal",limit);
    face([at(a,y,u),at(a,y,v),at(a,y+h,v),at(a,y+h,u)],steel,"metal",limit);
    face([at(a,y+h,u),at(b,y+h,u),at(b,y+h,v),at(a,y+h,v)],color,"metal",limit);
    face([at(a,y,u),at(b,y,u),at(b,y,v),at(a,y,v)],dark,"metal",limit);
  };
  // Camera-facing lattice strips follow the true inclination of each strut.
  const beam=(a,b,r,tone,limit=880,kind="metal")=>{
    const dx=b[0]-a[0],dy=b[1]-a[1],scale=r/Math.max(.01,Math.hypot(dx,dy));
    const side=(p,j)=>at(p[0]-j*dy*scale,p[1]+j*dx*scale,p[2]);
    face([side(a,1),side(b,1),side(b,-1),side(a,-1)],tone,kind,limit);
  };
  if(!clearOfRoad(at(20.8,0),3.7))return null;
  const tall=10+(hash(n+bank*11)%1)*5;
  box(20.8,-5,0,.73,tall+5,.92,steel,410);
  box(20.8,-3,0,1.82,4.6,2.25,dark,285);
  beam([20.8,tall-3,0],[17.5,tall,0],.24,steel,390);
  beam([20.8,tall,0],[16.9,tall,0],.21,steel,390);
  front(16.98,tall-.54,2.9,.36,-.04,fault?"#ff463b":"#dcf6ff","light",360);
  front(20.53,1.7,.54,tall-5,-.49,lamp,"light",290);
  if(fault) {
    const y=5.3+(hash(30+n*17+bank)%1)*6.5;
    const line=(a,b,x=0,w=1)=>[at(18.2+x*12,a,2.1+x*7),at(18.2+(x+w)*12,a,2.1+(x+w)*7),
      at(18.2+(x+w)*12,b,2.1+(x+w)*7),at(18.2+x*12,b,2.1+x*7)];
    if(clearOfRoad(at(24.2,y,5),7.4)){
      box(26,-8,8,1.1,y+14,1.4,dark,480);
      face(line(y,y+8.45),"#190719","light",480);
      for(const h of [0,8.18])face(line(y+h,y+h+.24),lamp,"light",480);
      for(const x of [.01,.98])face(line(y,y+8.3,x,.01),"#cf364e","light",460);
      for(let k=0;k<9;k++){
        const start=.07+hash(k*5+n)%1*.22;
        const h=y+.62+k*.78;
        const span=.3+hash(k+bank*12)%1*.31;
        // Slightly offset the signal bars to avoid coincident surfaces.
        const bars=line(h,h+.28,start,span);
        for(const b of bars){b.x-=s*.11;b.z-=c*.11}
        face(bars,k%4?"#9f1427":"#ff565b","light",325,k%3===0);
      }
      cell.scan={high:y,line:(a,b)=>line(a,b,.06,.88).map(p=>({...p,x:p.x-s*.16,z:p.z-c*.16}))};
      for(let k=0;k<6;k++){
        front(19.96,2.1+k*.63,1.42,.26,-.56,k%2?"#ee3944":"#300714","light",170);
      }
    }
    if((n%4===2||n%4===1)&&clearOfRoad(at(46,0,23),25)){
      const roof=25+8*(hash(n*23+bank)%1);
      box(41,-25,23,5,roof+23,7,dark);
      box(48,roof-3,23,49,3,9,steel);
      front(23.6,roof-.56,48,.28,18.36,lamp,"light",680);
      const tip=bank<0?8:11;
      const h=roof-(bank<0?4:10);
      beam([24,roof-1,18.4],[tip,h,18.4],1.66,steel,760);
      beam([24,roof+.52,18.2],[tip,h+1.55,18.2],.2,lamp,720,"light");
      for(let k=0;k<7;k++){
        beam([tip+1,h+.35*k-1,18.12],[tip-2-(hash(k+n)%1)*3,h+.45*k-4,18.12],.12,rust,410);
      }
      for(let k=0;k<12;k++){
        const x=25+k*3.7;
        beam([x,roof,18.35],[x,roof+2.1,18.35],.1,steel,390);
      }
      beam([25,roof+2.1,18.35],[68,roof+2.1,18.35],.14,rust,510);
      front(tip-.28,h+1.4,.85,.85,18,"#ffb29a","light",720,true);
    }
  }else{
    const major=(n%4===2&&bank===-1)||(n%4===3&&bank===1);
    if(major && clearOfRoad(at(66,0,6),38)){
      // Parabolic communications dish with a slanted optical axis.
      const r=24+5*(hash(n+7)%1),base=25+12*(hash(n*9)%1);
      box(66,-25,6,11,base+24,13,steel);
      for(let k=0;k<4;k++)box(66,base-10+k*2,6,16-k,1,17-k,k===1?rust:dark);
      const rim=(i,t)=>{
        const a=i*Math.PI/12;
        const u=r*Math.sin(a)*t,v=r*Math.cos(a)*t,depth=t*t*r*.29;
        return at(66+u*.92+.39*depth,base+v*.85+depth*.52,6+u*.39+v*.48-.79*depth);
      };
      const center=at(66,base,6);
      const focus=at(66+.39*r,base+.52*r,6-.79*r);
      for(let i=0;i<24;i++){
        const a=rim(i,1),b=rim(i+1,1);
        const m=rim(i,.52),q=rim(i+1,.52);
        face([center,m,q],i%2?"#9ca8b9":"#abb7c5");
        face([m,a,b,q],["#c8cdd1","#e3ded3","#d7d7d4"][i%3]);
        face([a,b,rim(i+1,.96),rim(i,.96)],i%6===0?lamp:steel,i%6===0?"light":"metal",565);
        if(i%4===0)face([a,focus,{...a,x:a.x+.62,y:a.y+.38}],dark,"metal",660);
      }
      box(66+.39*r,base+.52*r-1,6-.79*r,3,3,3,rust);
      for(const j of [-1,1])beam([66+j*19,-12,3],[66+j*5,base-7,3],1.3,rust,520);
    }
    if(clearOfRoad(at(27,0,17),10)){
      // Parallel service lines tied into trussed pipe racks.
      for(const dx of [0,5]){
        box(23+dx,-12,17,1,24,2.4,rust,485);
        front(22.58+dx,12.2,.83,.74,16,"#ffd5a0","light",480,true);
      }
      for(let i=0;i<5;i++)beam([23+i%2*5,2*i,15.85],[28-i%2*5,2*i+2,15.85],.14,steel,345);
      box(25.5,10.3,17,7.6,1.1,4,dark,485);
      for(let i=0;i<3;i++){
        const x=23.6+i*1.75,y=12.4-i*.37;
        if(!clearOfRoad(at(x,y,4),6.5))continue;
        const dir=i===1?"#d6a466":"#b9c4ce";
        box(x,y,8,1.32,1.21,21,dir,435);
        front(x-.58,y-.1,1.18,1.48,-2.61,rust,"metal",385);
        box(x,-6,-2,1.15,y+6.3,1.2,dir,435);
        for(const band of [2.8,7.4])front(x-.66,band,1.32,.46,-2.66,dark,"metal",240);
      }
    }
  }
  return cell;
}
