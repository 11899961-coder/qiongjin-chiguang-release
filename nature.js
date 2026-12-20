"use strict";

// Static landscape details are stored in track coordinates. Only cabins move.
function wildPassScene(distance) {
  if(!depthRenderer || track.chapterTwo || (track.index!==1 && track.index!==3))return;
  const ice=track.index===3;
  const end=track.length-(ice?400:545);
  const cache=track.passObjects ??=new Map();
  const visible=(p,r)=>{
    const v=view(p);
    return v.z>-r && Math.abs(v.x)<Math.max(0,v.z+r)*width/(2*focal)+r;
  };
  const scenic=(s,extent)=>s<end && !(forkAt(track,s,extent));
  function geometry(key,build){
    if(!cache.has(key)){
      if(cache.size>=78)cache.delete(cache.keys().next().value);
      const faces=[];
      const panel=(p,color,mat="metal",reach=770)=>faces.push({p,color,mat,reach});
      const box=(base,w,l,height,tint,reach=770,mat="metal")=>{
        const sn=Math.sin(base.h),cs=Math.cos(base.h);
        const at=(x,z,y)=>({x:base.x+x*cs+z*sn,y:base.y+y,z:base.z+z*cs-x*sn});
        const a=at(-w/2,-l/2,0),b=at(w/2,-l/2,0),c=at(w/2,l/2,0),d=at(-w/2,l/2,0);
        const up=p=>({...p,y:p.y+height});
        panel([a,b,up(b),up(a)],tint,mat,reach);
        panel([b,c,up(c),up(b)],tint,mat,reach);
        panel([c,d,up(d),up(c)],tint,mat,reach);
        panel([d,a,up(a),up(d)],tint,mat,reach);
        panel([up(a),up(b),up(c),up(d)],tint,mat,reach);
      };
      build(panel,box);
      cache.set(key,faces);
    }
    const span=Math.abs(distance-Math.abs(key));
    for(const f of cache.get(key))if(span<f.reach)polygon(f.p,f.color,1,f.mat);
  }
  // Timber rail follows the embankment even through changes of gradient.
  if(!simpleGraphics)for(let s=Math.max(0,Math.floor((distance-28)/16)*16);s<distance+172;s+=16){
    if(!scenic(s,35) || canyonAt(track,s,22,6))continue;
    for(const side of [-1,1]){
      const center=terrainPoint(s+8,side*19.34);
      if(!visible(center,13))continue;
      geometry(side*(s+1),(face,box)=>{
        const at=(d,x,h)=>{const p=terrainPoint(s+d,side*x);p.y+=h;return p;};
        if(!clearOfRoad(center,1.7))return;
        if(ice){
          const root=at(0,19.62,-.28);
          box(root,.37,.42,2.49,"#e25d1d",172);
          box(at(0,19.62,1.15),.395,.44,.47,"#273a52",170);
          box(at(0,19.62,1.91),.405,.45,.18,"#ffefa9",170,"light");
          if(s%48===0) {
            const marker=at(0,19.62,2.21);
            box(marker,.078,.078,3.47,"#434c56",156);
            face([at(0,19.62,5.63),at(0,20.95,5.5),at(0,21.92,4.95),at(0,19.62,4.69)],"#f8661c","metal",156);
          }
          // Sheets of windblown ice accumulated against the survey fence.
          for(let i=0;i<7;i++){
            const d=i*2.2,lift=.56+1.6*(hash(s*57+i*15+side*84)%1);
            const bank=21+(hash(s+i*15)%1)*3;
            const q=at(d,bank,-.6),r=at(d+2.6,bank,-.6),t=at(d,bank+3.4,lift),u=at(d+2.1,bank+4,lift*.65);
            face([q,r,u,t],"#b8d3e4","crystal",145);
            face([t,u,at(d+2,bank+7,-.4),at(d,bank+7,-.4)],"#fafbff","snow",145);
            face([q,t,at(d,bank+7,-.4)],"#849ec7","crystal",145);
          }
          if((s/16)%4!==3)for(let j=0;j<2;j++){
            const y=.57+j*.68;
            face([at(0,19.64,y),at(8,19.64,y-.19),at(8,19.64,y-.13),at(0,19.64,y+.06)],"#4e5561","metal",126);
            face([at(8,19.64,y-.19),at(16,19.64,y),at(16,19.64,y+.06),at(8,19.64,y-.13)],"#4e5561","metal",126);
          }
          return;
        }
        if((hash(Math.floor(s/80)*19+side*3)%1)<.18)return;
        for(let j=0;j<4;j++){
          const d=4*j,rough=hash(s*17+side*41+j)%1;
          const a=at(d,19.4,-.25),b=at(d+4,19.4,-.25);
          if(!clearOfRoad(a,.44)||!clearOfRoad(b,.44))continue;
          box(a,.23,.22,1.69+.12*rough,"#785538",138,"stone");
          for(const h of [.53,1.12])face([at(d,19.29,h),at(d+4,19.29,h),at(d+4,19.29,h+.16),at(d,19.29,h+.16)],
            h>.7?"#a58158":"#7c5738","stone",138);
          if(rough>.31&&window.racingSurfaces?.grass){
            const height=.74+rough*.76;
            const tip=(u,v)=>({...at(d+4*u,18.75+rough*.18,height*v-.11),plantU:u,plantV:v});
            face([tip(0,0),tip(1,0),tip(1,1),tip(0,1)],"#ffc477","grass",105);
          }
        }
      });
    }
  }
  // A railway viaduct across the valley and a high alpine cableway.
  const period=ice?747:1056;
  for(let i=Math.max(0,Math.floor((distance-490)/period));i*period+294<distance+740;i++){
    const station=294+i*period+Math.floor((hash(i*87)%1)*74);
    if(!scenic(station,180))continue;
    const origin=point(station,0,0,0);
    const direction=origin.h+(i%2?-.27:.23);
    const c=Math.cos(direction),sn=Math.sin(direction);
    const at=(x,y,z=0)=>({x:origin.x+c*x+sn*z,y:origin.y+y,z:origin.z-sn*x+c*z,h:direction});
    const span=ice?66:53;
    if(!visible(origin,180)||!clearOfRoad(at(-span,0),10)||!clearOfRoad(at(span,0),10))continue;
    const key=station+.5;
    // A cabin hangs up to 10.23 m below the tower tops. The rail
    // viaduct's outer arches also hang 25 m below its central deck.
    const heights=track.passHeights ??=new Map();
    let high=heights.get(station);
    if(high===undefined){
      high=crossingRise(origin,direction,span+4,9,ice?37:29+(i%3)*5,ice?19:10);
      if(!ice)for(const sign of [-1,1]){
        if(!clearOfRoad(at(sign*span*2.68,0),10))continue;
        high=crossingRise(at(sign*span*1.84,0),direction,span*.84,6,high,35);
      }
      heights.set(station,high);
    }
    geometry(key,(face,box)=>{
      if(ice){
        const steel="#536a7b";
        for(const side of [-1,1]){
          const x=side*span;
          box(at(x,-52),8,8,56,"#75838a",746,"stone");
          box(at(x,4),3.7,4.2,high-4,steel);
          box(at(x,high-1),6,17,1.8,"#566377");
          box(at(x,high+1),2.4,9,1.57,"#fb6122");
          for(const z of [-6,6]){
            box(at(x,high,z),3,1.42,1.35,"#2a3746");
            face([at(x,high-8),at(x,high-6),at(x,high,z),at(x,high-1,z)],steel);
          }
          box(at(x,high+2.61),1,1,.6,"#ff794c",420,"light");
          const sx=side*(span-14);
          if(clearOfRoad(at(sx,0),14)){
            box(at(sx,-45),18,17,54,"#67747f",580,"rock");
            box(at(sx,9),18,17,6,"#b3c6cd",580);
            box(at(sx,12),18.18,17.18,2.62,"#467692",580,"facade");
            box(at(sx,15),19,18,1.4,"#ef5d26",580);
            box(at(sx,16.4),19.4,18.4,.64,"#cfedff",580,"snow");
            box(at(sx,17),.4,.4,9,steel,410);
            for(let n=0;n<5;n++)box(at(sx-7+n*3.5,9,-8.63),.28,.35,6,steel,260);
          }
        }
        for(const z of [-6,6])for(let j=0;j<18;j++){
          const line=(t,dy)=>at((t*2-1)*span,high+1.36-25*t*(1-t)+dy,z);
          face([line(j/18,0),line((j+1)/18,0),line((j+1)/18,.16),line(j/18,.16)],"#2b3745");
        }
      }else{
        const deck="#605d54",rock="#968978",stone="#c5ad8b";
        for(const sign of [-1,1]){
          const x=sign*span;
          box(at(x,-52),8,10,high+52,rock,755,"limestone");
          box(at(x,high-5),9.4,11,2,stone,590,"limestone");
          const edge=x*2.68;
          if(!clearOfRoad(at(edge,0),10))continue;
          box(at(edge,-52),8,10,high+52,rock,755,"limestone");
          box(at((x+edge)/2,high),Math.abs(edge-x),10,2,deck);
          for(const z of [-4.55,4.55]){
            const a=(t,lift)=>at(x+(edge-x)*t,high-25+Math.sin(Math.PI*t)*22+lift,z);
            for(let j=0;j<13;j++){
              const t=j/13,n=(j+1)/13;
              face([a(t,0),a(n,0),a(n,2.4),a(t,2.4)],stone,"limestone");
              if(j%2===1)face([a(t,1),a(t+.018,1),at(x+(edge-x)*(t+.018),high,z),at(x+(edge-x)*t,high,z)],rock,"limestone",540);
            }
          }
        }
        box(at(0,high),span*2+8,10,2.1,deck);
        for(const z of [-4.75,4.75]){
          const arc=(t,lift)=>at((2*t-1)*span,high+20*Math.sin(Math.PI*t)+lift,z);
          for(let j=0;j<20;j++){
            const t=j/20,n=(j+1)/20;
            face([arc(t,0),arc(n,0),arc(n,1.15),arc(t,1.15)],"#633934");
            if(j>0)face([arc(t,0),arc(t+.003,0),at((2*t-1)*span+.318,high,z),at((2*t-1)*span,high,z)],"#816555",550);
          }
          box(at(0,high+2.09,z),span*2,.26,.66,"#8a4a34",420);
        }
      }
    });
    if(!ice||simpleGraphics||view(origin).z>430)continue;
    for(const lane of [-1,1]){
      const t=.5+.47*Math.sin(sceneTime*.12+station*.035)*lane;
      const x=(t*2-1)*span,y=high+1.36-25*t*(1-t),z=lane*6;
      const cabin=(w,l,h,up,color)=>solid(at(x,y+up,z),w,l,h,Array(5).fill(color),0,"metal");
      cabin(.16,.16,2.38,-2.36,"#445666");
      cabin(4.62,3.3,.37,-2.62,"#f68032");
      cabin(4.2,3,2.14,-4.7,"#255072");
      cabin(4.23,3.11,.78,-5.34,"#d6511a");
    }
  }
}
