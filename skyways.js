"use strict";
// Long elevated rail crossings in the upper city and processional gates below the keep.
function skywayScene(distance) {
  if(track.index===4){starObservatories(distance);starTransit(distance);}
  const city=track.index===4;
  const end=city?track.cloudClimb-215:Math.min(track.length-450,run?.core?.start??Infinity);
  if(distance>end+58 || run?.core?.fallAt!=null) return;
  const interval=city?582:872;
  const store=track.skywayCache??=new Map();
  for(let i=Math.max(0,Math.floor((distance-390)/interval));;i++) {
    const s=interval*i+(city?314:269)+Math.floor((hash(93*i+31)%1)*45);
    if(s>end || s>distance+(simpleGraphics?450:785))break;
    if(!store.has(i)) {
      if(store.size>9)store.delete(store.keys().next().value);
      const center=point(s,0,0,0);
      const angle=center.h+(city?(i%2?.68:-.64):0);
      const sn=Math.sin(angle),co=Math.cos(angle);
      const at=(x,y,z=0)=>({x:center.x+x*co+z*sn,z:center.z-x*sn+z*co,y:center.y+y,h:angle});
      const bad=!city&&(track.halls.some(v=>s>=v.start-22&&s<v.end+22)
        ||track.features.some(f=>f.kind==="jump"&&s>f.start-14&&s<f.lip+(f.big?360:48))
        ||Math.abs(point(s-12).h-point(s+12).h)>.31);
      // Bridge end towers reach below the deck, so all their footprints must
      // pass the same road and inbound climb checks as other structures.
      const skip=bad || (city && [-1,1].some(sign=>!clearOfRoad(at(sign*189,0),29))) || (forkAt(track,s,126))||
        [-1,1].some(sign=>!clearOfRoad(at(sign*(city?137:21),0),city?10:4.5));
      // The arch springs 12 m above the datum. Extend the posts below
      // a raised arch instead of lifting their bases away from the ground.
      const raised=skip || city ? 0 : crossingRise(center,angle,21,5,0,-4);
      const bridgeY=!skip && city ? crossingRise(center,angle,205,5,76+(i%4)*14,15) : 0;
      store.set(i,skip ? null : {center,at,raised,bridgeY});
    }
    const spot=store.get(i);
    if(!spot)continue;
    const {center,at,raised}=spot;
    const eye=view(center),pad=city?202:38;
    if(eye.z< -pad||Math.abs(eye.x)>(eye.z+pad)*width/(2*focal)+pad)continue;
    const near=!simpleGraphics&&eye.z<298;
    if(city) {
      const steel=["#62728d","#415173","#253a5b","#506480","#a3b6cd"];
      const rail=Array(5).fill(i%2?"#ffdcb4":"#90eaff");
      const y=spot.bridgeY;
      // The lower ribs of the transit bridge catch the golden-hour light.
      // The pylons lean in over their own deck, leaving the highway unobstructed.
      const arch=(q,r,z)=>at(Math.sin(q)*r,y-6.5+40*Math.cos(q),z);
      if(!simpleGraphics && i%3!==2){
        const count=near?20:12,span=1.4;
        for(let n=0;n<count;n++){
          const a=span*(2*n/count-1),b=span*(2*(n+1)/count-1);
          const p=arch(a,125,-5),q=arch(b,125,-5);
          const top=x=>({...x,y:x.y+2.3});
          polygon([p,q,top(q),top(p)],"#91a1b3",1,"metal");
          polygon([p,q,arch(b,125,5),arch(a,125,5)],"#394758",1,"metal");
          if(n%2===0)polygon([p,at(125*Math.sin(a)+.6,p.y,-5),at(125*Math.sin(a)+.6,y,-5),at(125*Math.sin(a),y,-5)],"#b7c5d6",1,"metal");
        }
      }
      solid(at(0,y),410,9,4,steel,-4,"metal");
      for(const side of [-1,1]){
        solid(at(0,y,side*4.55),410,.22,.56,rail,-1.1,"light");
        const p=at(137*side,y);
        solid(p,9,13,y+187,steel,-y-144,"metal");
        solid(p,11,14,1,rail,43,"light");
        for(let j=1;j<=(near?8:4);j++){
          const from=137*side,to=side*(137-j*(near?15:29));
          polygon([at(from,y+41,-4),at(from,y+42,-4),at(to+side*.8,y,-4),at(to,y,-4)],"#9baec8",1,"metal");
        }
        const wing=at(side*189,y);
        starTower(wing,38,29,60,131+i,"#a1aecd","#ffda90");
        starTower(at(side*189,y-191),38,29,191,184+i,"#6e80a8",null);
        solid(wing,43,34,5,steel,59,"metal");
      }
      const train=((sceneTime*34+i*87)%440)-220;
      for(let k=0;k<5;k++){
        const x=train-k*12.3;
        if(Math.abs(x)>174)continue;
        const p=at(x,y+.12,-1);
        solid(p,12,4,3.4,steel,0,"metal");
        solid(p,12.02,4.11,1.46,rail,1.21,"light");
        if(near)for(let n=-4;n<=4;n+=2)solid(at(x+n,y+1.33,-3.09),.2,.16,1.5,steel,0,"metal");
      }
      continue;
    }
    const stone=keepStone,gold=keepTrim;
    for(const side of [-1,1]) {
      const p=at(21*side,-4);
      solid(p,6.6,9,31+raised,stone,0,"limestone");
      for(const [level,w] of [[4,7.5],[6,7.1],[17,7.3],[28,7.6],[30,7.8]])
        solid(p,w,w+2,1,gold,level+(level>6?raised:0),"metal");
      castleRound(p,[[4.2,31+raised],[2.45,36+raised],[.08,41+raised]],keepSlate,8);
      if(near) {
        for(const x of [-2,2])solid(at(21*side+x,2,-4.56),.49,.4,23+raised,gold,0,"metal");
        const flag=(t,v)=>at(side*(21+v*1.55),24+raised-14*t-(v===0?2*t:0),-5.1-1.8*t*t*(1+.56*Math.sin(6*t+sceneTime*2+i)));
        for(let k=0;k<7;k++)for(const a of [-1,0]) {
          const t=k/7,u=(k+1)/7;
          polygon([flag(t,a),flag(t,a+1),flag(u,a+1),flag(u,a)],k===1||k===6?"#ffd688":a<0?"#462960":"#753976",1,"metal");
        }
      }
    }
    const arc=(angle,r,z)=>at(Math.cos(angle)*r,12+raised+Math.sin(angle)*r*.81,z);
    const n=near?24:12;
    for(let j=0;j<n;j++){
      const a=j*Math.PI/n,b=(j+1)*Math.PI/n;
      polygon([arc(a,18,-2),arc(a,21,-2),arc(b,21,-2),arc(b,18,-2)],stone[j%4],1,"limestone");
      polygon([arc(a,18,-2),arc(a,18,2),arc(b,18,2),arc(b,18,-2)],"#4b4553",1,"limestone");
      polygon([arc(a,18,-2.12),arc(a,18.42,-2.12),arc(b,18.42,-2.12),arc(b,18,-2.12)],"#ffdfa1",1,"light");
      if(near)polygon([arc(a,20,-2.1),arc(a,20.51,-2.1),arc(b,20.51,-2.1),arc(b,20,-2.1)],gold[j%4],1,"metal");
    }
    const rose=(k,r,z)=>at(Math.sin(k*Math.PI/10)*r,30.4+raised+Math.cos(k*Math.PI/10)*r,z);
    for(let j=0;j<20;j++){
      polygon([rose(j,4.3,-2.3),rose(j,5,-2.3),rose(j+1,5,-2.3),rose(j+1,4.3,-2.3)],gold[j%4],1,"metal");
      polygon([rose(0,0,-2.24),rose(j+.08,4.3,-2.24),rose(j+.92,4.3,-2.24)],j%2?"#a2d6ff":"#ffafc5",1,"light");
    }
  }
}

// The city uses the same depth and reflection batches as the road. Build
// each bay once in world space and stream a small moving set along the route.
const starBayStore=new WeakMap();
function starMesh(key,center,build) {
  let store=starBayStore.get(track);
  if(!store){store=new Map();starBayStore.set(track,store);}
  if(!store.has(key)){
    if(store.size>=58)store.delete(store.keys().next().value);
    const faces=[],at=(x,y,z=0,u,v)=>({x:center.x+x*c+z*s,z:center.z+z*c-x*s,y:center.y+y,plantU:u,plantV:v});
    const c=Math.cos(center.h),s=Math.sin(center.h);
    const put=(v,color,range=1300,material="metal")=>faces.push({v,color,range,material});
    const shine=(v,color,range)=>put(v,color,range,"light");
    build(at,put,shine);
    store.set(key,faces);
  }
  return store.get(key);
}
function starSubmit(faces,z){
  const dist=z*(resolutionLevel>=3 ? 1.52 : 1);
  for(let i=0;i<faces.length;i++) {
    const f=faces[i];
    if(dist<f.range)polygon(f.v,f.color,1,f.material);
  }
}
function starGallery(a,A){
  const origin=basePoint(a,0,0);
  const p=view(origin);
  if(p.z< -52 || p.z>1150 || Math.abs(p.x)>Math.max(p.z,0)*width/(2*focal)+68)return;
  if(p.z>500){starRib(a,A,false);return;}
  const groups=starMesh("vault"+a,origin,(at,put,shine)=>{
    const major=a%192===0,thickness=major?2.5:1.42;
    const H=A.height-7,E=A.edge,R=A.rise+7;
    const champagne="#dfb788",enamel="#dbe6ed",slate="#455772";
    const steps=major?10:8;
    for(const side of [-1,1]){
      const cool=side===-1,signal=cool?"#90efff":"#ffd497";
      const local=(x,y,z)=>at(x*side,y,z);
      const node=(t,w,z)=>local((E-w)*Math.cos(t),H+(R-w)*Math.sin(t),z);
      const depth=major?1.94:.9;
      for(let i=0;i<steps;i++) {
        const lo=Math.PI*.5*i/steps,hi=Math.PI*.5*(i+1)/steps;
        const edge=(q,r,z)=>[node(lo,q,z),node(hi,q,z),node(hi,r,z),node(lo,r,z)];
        put(edge(0,thickness,-depth),major?enamel:"#899db2");
        put([node(lo,thickness,-depth),node(hi,thickness,-depth),node(hi,thickness,depth),node(lo,thickness,depth)],slate);
        shine(edge(thickness*.57,thickness*.74,-depth-.032),signal,715);
        if(major)put(edge(.06,.43,-depth-.04),champagne,402);
      }
      const path=(t,l,d)=>local(E-l,H*t,d);
      const skin=(low,high,l,r,z)=>[path(low,l,z),path(high,l,z),path(high,r,z),path(low,r,z)];
      put(skin(0,1,0,thickness,-depth),enamel);
      put([path(0,thickness,-depth),path(1,thickness,-depth),path(1,thickness,depth),path(0,thickness,depth)],slate);
      shine(skin(.03,1,thickness*.57,thickness*.74,-depth-.034),signal,723);
      if(!major)continue;
      // Paired, tapering fins carry the roof load out to a wider footing.
      // Clamp them to the verge on the inside of a tight turn.
      const room=Math.max(0,E-18.2);
      const foot=Math.min(room,6.9);
      const spring=(t,o,z)=>local(E-2.4-foot*Math.pow(1-t,2.6)-o,H*t,z);
      for(let j=0;j<6;j++){
        const t=j/6,u=(j+1)/6;
        const shape=(x,y,depth)=>[spring(t,x,depth),spring(u,x,depth),spring(u,y,depth),spring(t,y,depth)];
        put(shape(0,1.35,-1.48),champagne,565);
        put([spring(t,1.35,-1.48),spring(u,1.35,-1.48),spring(u,1.35,1.48),spring(t,1.35,1.48)],"#8091a0",565);
        shine(shape(.59,.82,-1.52),"#fff5dd",321);
        if(foot>3&&j<4){
          put([spring(t,.02,-1.44),spring(t,-.65,-1.44),path(u,2.43,-1.44),path(u,2.36,-1.44)],"#93a9c4",322);
        }
      }
      const ledge=Math.max(16.38,E-3.95-foot);
      const plinth=(y0,y1,z0,z1)=>[local(ledge,y0,z0),local(ledge,y0,z1),local(ledge,y1,z1),local(ledge,y1,z0)];
      put(plinth(-.17,2.75,-4,4),slate,424);
      put([local(ledge,-.17,-4),local(E,-.17,-4),local(E,2.75,-4),local(ledge,2.75,-4)],"#8094af",424);
      put([local(ledge,2.75,-4),local(E,2.75,-4),local(E,2.75,4),local(ledge,2.75,4)],enamel,424);
      for(const y of [.22,2.46]){
        shine(plinth(y,y+.15,-4.04,4.04).map(v=>({...v,x:v.x-.024*side*Math.cos(origin.h),z:v.z+.024*side*Math.sin(origin.h)})),signal,216);
        shine([local(ledge,y,-4.03),local(E,y,-4.03),local(E,y+.15,-4.03),local(ledge,y+.15,-4.03)],signal,216);
      }
      for(let i=0;i<9;i++){
        const z=i*.68-3.25;
        const l=ledge-.048;
        put([local(l,.67,z),local(l,1.9,z+.39),local(l,1.9,z+.7),local(l,.67,z+.31)],"#25354b",130);
      }
    }
  });
  starSubmit(groups,Math.max(p.z,0));
}

// On the steep return to orbit, every socket follows the sampled ramp height.
function starServiceBay(a){
  const center=basePoint(a+8,0,0),eye=view(center);
  if(eye.z< -14||eye.z>440)return;
  const faces=starMesh("lift"+a,center,(_,put,shine)=>{
    const major=a%64===0;
    for(const sign of [-1,1]) {
      const at=(t,x,y)=>basePoint(a+t,x*sign,y);
      const face=(x,y,x1,y1,t=0,u=16)=>[at(t,x,y),at(u,x,y),at(u,x1,y1),at(t,x1,y1)];
      const lamp=sign<0?"#98ecff":"#ffca8e";
      put(face(18.15,9.15,14.2,12.85),"#8193ab");
      put(face(18.14,1.26,18.14,9.16),"#475c78",298);
      shine(face(16.47,10.66,16.25,10.89,.12,15.88),lamp,440);
      shine(face(17.9,1.6,17.9,1.84),lamp,286);
      put(face(18,3.14,18,7.9,1,15),"#182735",224);
      put([at(.12,17.93,2),at(2,17.93,2),at(12.1,17.93,9.17),at(10,17.93,9.17)],"#9eafc1",316);
      put(face(17.9,2,17.3,2.36),"#adbbce",186);
      for(let i=0;i<3;i++){
        const t=9.6+i*2;
        const chevron=(y)=>shine([at(t,17.6,y),at(t+.59,17.6,y),at(t+1.94,17.6,5),at(t+1.35,17.6,5)],major?"#fff1b7":lamp,178);
        chevron(3.5);chevron(6.5);
      }
      if(major) {
        const rail=(x,y,x1,y1)=>put([at(0,x,y),at(0,x1,y1),at(0,x1-.7,y1-.74),at(0,x-.82,y-.74)],"#ddd2be",372);
        rail(18.1,9.1,14.63,12.4);
        shine(face(16.96,2.2,16.96,8.27,0,.66),lamp,314);
        put(face(17.14,1.41,17.14,8.82,0,1.62),"#758fa9",314);
        shine(face(9.2,12.2,12.43,12.2,0,2.8),"#ffe7bd",313);
      }
    }
  });
  starSubmit(faces,eye.z);
}


// Astronomical stations sit in the gap between the lower and upper districts.
// Their glass drums, spires, observatories and ecliptic rings share one axis.
function starObservatories(distance) {
  if(simpleGraphics||track.chapterTwo||distance<0||distance>=track.cloudClimb)return;
  const map=track.observatoryPlots??=new Map();
  const interval=417;
  for(let i=Math.max(0,Math.floor((distance-360)/interval));;i++) {
    const s=interval*i+265;
    if(s>=track.cloudClimb-154 || s>distance+1180)break;
    if(!map.has(i)){
      let p=null;
      const side=i%2?-1:1;
      for(const shift of [0,55,-46,114]){
        const at=s+shift;
        if(forkAt(track,at,158))continue;
        const center=point(at,side*(91+18*(hash(i+31)%1)),0,0);
        if(!clearOfRoad(center,51))continue;
        p=center;break;
      }
      map.set(i,p);
    }
    const center=map.get(i);
    if(!center)continue;
    const eye=view(center);
    if(eye.z< -52 || eye.z>1290 || Math.abs(eye.x)>(eye.z+56)*width/(2*focal)+54)continue;
    const far=eye.z>582||resolutionLevel>=3;
    const faces=starMesh((far?"dome":"armillary")+i,center,(at,put,shine)=>{
      const lamp=i%2?"#ffd6ab":"#99eeff",gold="#e9c897",edge="#fff4cb",ivory="#e7e4dc";
      const tall=i%3!==1,sky=tall?72+(hash(i+29)%1)*28:34;
      const tiers=far?8:12,angle=Math.PI*2/tiers;
      const polar=(j,r,y,u,v)=>at(Math.sin(j*angle)*r,y,Math.cos(j*angle)*r,u,v);
      const tier=(h,r,y,d,t,material="metal",reach=1300)=>{
        const tex=material==="starGlass";
        const w=Math.max(2,Math.round(angle*(r+d)/3.4))/32,v=Math.round((y-h)/3.9)/16;
        for(let j=0;j<tiers;j++) {
          const n=j+1;
          put([polar(j,r,h,j*w,0),polar(n,r,h,n*w,0),polar(n,d,y,n*w,v),polar(j,d,y,j*w,v)],
            tex&&j%3===0?"#8298bb":t,reach,material);
        }
      };
      tier(-277,13,-38,20,"#6385b5","starGlass");
      tier(-38,20,-20,29,"#849bbb");
      tier(-20,29,-18,29,lamp,"light");
      tier(-18,29,-14,27,"#576f91");
      tier(-14,27,12,23,"#a7b3ce","starGlass");
      tier(12,23,16,19,ivory);
      tier(16,19,sky,12,"#88a5c4","starGlass");
      tier(sky,12,sky+6,22,"#917462");
      tier(sky+6,22,sky+7,22,edge,"light");
      tier(sky+7,22,sky+16,20,"#8c9abb","starGlass");
      tier(sky+16,20,sky+20,9,ivory);
      tier(sky+20,9,sky+33,5,"#b9cadd","starGlass");
      tier(sky+33,5,sky+(tall?107:65),.14,"#fbe5b1");
      if(!far)for(let j=0;j<tiers;j+=2){
        const blade=(a,b,h,d,y,r,ink,kind,reach)=>put([polar(a,d,h),polar(b,d,h),polar(b,r,y),polar(a,r,y)],ink,reach,kind);
        blade(j-.26,j+.26,-146,19,-18,29,ivory,"metal",721);
        blade(j-.22,j+.22,-18,29,16,21,"#e0c99d","metal",780);
        blade(j-.21,j+.21,16,21,sky+30,8,ivory,"metal",840);
        blade(j-.044,j+.044,-16,29.4,16,21.65,lamp,"light",648);
        blade(j-.072,j+.072,16,21.65,sky+26,8.92,lamp,"light",648);
        blade(j-.15,j+.15,sky+15,20.1,sky+42,4.9,gold,"metal",688);
      }
      // Tilted orbital instruments read in silhouette even when seen from
      // below. At altitude the horizon separates them from the lower deck.
      const ring=(t,r,offset)=>at(Math.sin(t)*r,sky+13+Math.cos(t)*r*.69+offset,Math.cos(t)*r*.72);
      const count=far?20:32;
      for(let j=0;j<count;j++){
        const t=2*Math.PI*j/count,u=2*Math.PI*(j+1)/count;
        const arc=(r,R,y)=>[ring(t,r,y),ring(u,r,y),ring(u,R,y),ring(t,R,y)];
        put(arc(42.1,45,0),gold,1024);
        shine(arc(45,45.63,0),edge,941);
        if(!far)shine(arc(38.4,38.78,0),lamp,719);
        if(!far&&j%4===0){
          put([polar((j+.5)*tiers/32,12,sky+13),ring(t,42,0),ring(u,42,0)],ivory,714);
          shine([ring(t,44,.45),ring(u,44,.45),ring((t+u)*.5,49,.45)],edge,589);
        }
      }
      if(!far)for(let i=0;i<4;i++){
        const a=Math.PI/2*i;
        const spindle=(d,dx,y)=>at(Math.sin(a)*d+Math.cos(a)*dx,y,Math.cos(a)*d-Math.sin(a)*dx);
        const foot=spindle(20,-1.3,-112),other=spindle(20,1.3,-112);
        const upper=spindle(37,-1.88,6),outer=spindle(37,1.88,6),tip=spindle(25,0,sky+18);
        put([foot,other,outer,upper],ivory,761);
        put([upper,outer,tip],gold,761);
        put([spindle(19,0,-125),spindle(34,0,4),upper],gold,693);
        put([spindle(34,0,4),tip,outer],ivory,699);
        shine([spindle(37.2,-.33,6),spindle(37.2,.33,6),spindle(25.4,0,sky+18)],edge,441);
      }
    });
    starSubmit(faces,Math.max(0,eye.z)*.88);
  }
}


// A suspended train follows its own alignment outside the western glazing.
// Rigid carriages are placed between two bogies instead of bending with the road.
function starTransit(distance) {
  if(track.rankedTurnScale||simpleGraphics||track.chapterTwo)return;
  const end=Math.floor((track.cloudClimb-192)/48)*48;
  const first=Math.max(48,Math.floor((distance-98)/48)*48);
  if(end<96)return;
  // Keep the alignment outside the gallery. Reduce the radius offset on the
  // inside of sharp bends, then parameterise by rail length for constant speed.
  if(!track.transit) {
    const n=end/4+1,span=new Float32Array(n),metres=new Float32Array(n);
    let previous=null;
    for(let i=0;i<n;i++){
      const s=i*4,delta=point(s-24,0,0,0).h-point(s+24,0,0,0).h;
      const fork=forkAt(track,s);
      const spread=fork?forkOffsetAt(fork,s):0;
      span[i]=42-12*smoothMemory((delta-.29)/.52)+spread*1.12;
      const p=point(s,-span[i],13,0);
      if(previous)metres[i]=metres[i-1]+Math.hypot(p.x-previous.x,p.z-previous.z);
      previous=p;
    }
    track.transit={span,metres};
  }
  const {span,metres}=track.transit;
  const at=(s,x,y)=>{
    const i=Math.floor(s/4),offset=mix(span[i],span[i+1]??span[i],s/4-i);
    return point(s,-offset-x,13+y,0);
  };
  const carriage=m=>{
    let lo=0,hi=end/4;
    while(hi-lo>1){const mid=(lo+hi)>>1;if(metres[mid]<m)lo=mid;else hi=mid;}
    return at(4*(lo+(m-metres[lo])/(metres[hi]-metres[lo])),0,0);
  };
  for(let a=first;a<Math.min(distance+640,end);a+=48){
    const o=at(a+24,0,0),eye=view(o);
    if(eye.z< -56||Math.abs(eye.x)>(eye.z+62)*width/(2*focal)+60)continue;
    const faces=starMesh("line"+a,o,(_,put,shine)=>{
      const steps=forkAt(track,a+24,30)?12:Math.abs(point(a,0,0,0).h-point(a+48,0,0,0).h)>.14 ? 6:3;
      const silver="#aabaca",steel="#4d6281";
      for(let i=0;i<steps;i++){
        const s=a+i*48/steps,t=a+(i+1)*48/steps;
        const band=(x,y,u,v)=>[at(s,x,y),at(t,x,y),at(t,u,v),at(s,u,v)];
        put(band(-1.96,0,-1.96,1.5),silver,723);
        put(band(-1.96,0,1.96,0),steel,724);
        put(band(-1.96,1.5,1.96,1.5),steel,724);
        shine(band(-2,.25,-2,.56),"#a3efff",597);
        put(band(-2,.7,-2,1.29),"#1b3653",276);
      }
      const edge=starProfile(a).edge,outside=span[a/4];
      const out=(x,y,z)=>point(a+z,-x,13+y,0);
      const arm=(x,y,r,h,w,ink)=> {
        put([out(x,y,-w),out(r,h,-w),out(r,h+1,-w),out(x,y+1,-w)],ink,482);
        put([out(x,y,-w),out(r,h,-w),out(r,h,w),out(x,y,w)],steel,482);
      };
      arm(edge,-4.8,outside-1.96,.24,1.21,silver);
      arm(edge,11,outside-.31,1.5,.44,silver);
      arm(edge,1.5,outside+2,1.5,.78,"#e1c097");
      if(a===48||a+48===end) {
        const s=a===48?48:end;
        const face=(x,y,z,h)=>[at(s,x,y),at(s,z,y),at(s,z,h),at(s,x,h)];
        put(face(-3,-160,3,6),"#6980a2",658);
        shine(face(-3,6,3,6.6),"#ffd997",598);
      }
    });
    starSubmit(faces,Math.max(0,eye.z));
  }
  const phase=(sceneTime*32)%516,station=metres[clamp(Math.floor(distance/4),0,end/4)];
  for(let lead=516*Math.ceil((station+phase-106)/516)-phase;lead<station+394;lead+=516){
    for(let i=0;i<5;i++){
      const a=lead+i*12.3,b=a+11.98;
      if(a<metres[12]||b>metres[end/4])continue;
      const front=carriage(a),rear=carriage(b),eye=view(front);
      if(eye.z< -20 || Math.abs(eye.x)>(eye.z+21)*width/(2*focal)+19)continue;
      const h=Math.atan2(rear.x-front.x,rear.z-front.z);
      const c=Math.cos(h),s=Math.sin(h);
      const car=(t,x,y)=>({x:mix(front.x,rear.x,t)+x*c,y:mix(front.y,rear.y,t)+y,z:mix(front.z,rear.z,t)-x*s});
      const side=(l,r,y,z,x=1.86)=>[car(l,x,y),car(r,x,y),car(r,x,z),car(l,x,z)];
      const ivory="#f2e7cd",teal="#275270",signal="#ffe5b7";
      const nose=i===0?.15:0;
      polygon(side(nose,1,-4.56,-.35),ivory,1,"metal");
      polygon(side(nose,1,-2.97,-1.13,1.87),teal,1,"metal");
      polygon(side(nose,1,-3.8,-3.52,1.88),"#88edff",1,"light");
      polygon([car(0,-1.86,-4.56),car(0,1.86,-4.56),car(1,1.86,-4.56),car(1,-1.86,-4.56)],"#445870",1,"metal");
      polygon([car(.23,-.8,-.58),car(.77,-.8,-.58),car(.77,-.8,.07),car(.23,-.8,.07)],teal,1,"metal");
      polygon(side(.23,.77,-.65,.08,.84),teal,1,"metal");
      if(eye.z<244)for(let k=0;k<5;k++) polygon(side(.188+k*.158,.307+k*.158,-2.57,-1.5,1.91),signal,1,"light");
      const windscreen=(x,y)=>car(nose*(y+4.56)/4.21,x,y);
      const panel=(x,z,y,t)=>[windscreen(x,y),windscreen(z,y),windscreen(z,t),windscreen(x,t)];
      polygon(panel(-1.86,1.86,-4.56,-.35),ivory,1,"metal");
      if(!i) {
        polygon([car(nose,1.86,-.35),car(0,1.86,-4.56),car(nose,1.86,-4.56)],ivory,1,"metal");
        const front=(x,z,y,t)=>panel(x,z,y,t).map(p=>({...p,x:p.x-.05*s,z:p.z-.05*c}));
        polygon(front(-1.7,1.7,-3,-.78),teal,1,"metal");
        for(const r of [-1,1])polygon(front(.42*r,1.64*r,-3.95,-3.54),signal,1,"light");
      }
    }
  }
}

