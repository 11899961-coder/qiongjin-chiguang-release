"use strict";
// Static structures are kept in track space. Only the visible local groups enter
// the depth pass. The moving parts below are sampled separately from the mesh.
const dreamPalaces = (() => {
  const TAU=2*Math.PI, sides=[-1,1];
  const pearl="#e1dacc",shadow="#30384c",steel="#65758a",zinc="#afb5bd",brass="#c18f52";
  const vermilion="#c25733",ink="#283445",ochre="#e7ac57",ice="#b1eeff",sun="#ffdfa0";
  function frame(o,scale=1,h=o.h||0){
    const c=Math.cos(h)*scale,s=Math.sin(h)*scale;
    return (x,y,z=0)=>({x:o.x+x*c+z*s,y:o.y+y*scale,z:o.z+z*c-x*s,h});
  }
  function range(o,r,max){
    const p=view(o);
    if(p.z< -r || p.z>max || Math.abs(p.x)>(Math.max(0,p.z)+r)*width/(2*focal)+r)return 0;
    return Math.max(.01,p.z);
  }
  const models=new WeakMap();
  function draw(key,o,scale,r,max,build){
    const d=range(o,r,max);
    if(!d)return;
    let cache=models.get(track);
    if(!cache){cache=new Map();models.set(track,cache)}
    let mesh=cache.get(key);
    if(mesh===undefined){
      if(cache.size>=56)cache.delete(cache.keys().next().value);
      const faces=[],at=frame(o,scale);
      const face=(p,t,m="metal",lod=Infinity)=>faces.push([p,t,m,lod]);
      function block(x,y,z,w,h,l,t,side=steel,top=zinc,lod=Infinity,m="metal"){
        const a=x-w/2,b=x+w/2,u=z-l/2,v=z+l/2;
        const A=at(a,y,u),B=at(b,y,u),C=at(b,y,v),D=at(a,y,v);
        const E=at(a,y+h,u),F=at(b,y+h,u),G=at(b,y+h,v),H=at(a,y+h,v);
        face([A,B,F,E],t,m,lod);face([B,C,G,F],side,m,lod);
        face([C,D,H,G],t,m,lod);face([D,A,E,H],side,m,lod);
        face([E,F,G,H],top,m,lod);
      }
      // A strip is defined by axial height, radius, and the material below it.
      function lathe(x,z,profile,n=10,lod=Infinity){
        let last;
        for(const [y,r,t,m] of profile){
          const row=[];
          for(let i=0;i<n;i++)row.push(at(x+Math.sin(TAU*i/n)*r,y,z+Math.cos(TAU*i/n)*r));
          if(last)for(let i=0;i<n;i++){
            const j=(i+1)%n;
            face(r===0?[last[i],last[j],row[j]]:[last[i],last[j],row[j],row[i]],t,m,lod);
          }
          last=row;
        }
      }
      function spar(a,b,r,t,lod=Infinity,m="metal"){
        const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
        const length=Math.hypot(dx,dy,dz)||1,run=Math.hypot(dx,dz);
        const u=run>1e-4?dz/run:1,v=run>1e-4?-dx/run:0;
        const k=r*scale;
        const offset=(p,i,j)=>({x:p.x+k*(i*u+j*dy*v/length),z:p.z+k*(i*v-j*dy*u/length),y:p.y+k*j*(dz*u-dx*v)/length});
        const A=offset(a,1,0),B=offset(b,1,0),C=offset(b,0,1),D=offset(a,0,1),E=offset(a,-1,0),F=offset(b,-1,0);
        face([A,B,C,D],t,m,lod);face([D,C,F,E],t,m,lod);face([A,E,F,B],t,m,lod);
      }
      mesh=build({at,face,block,lathe,spar})===false?null:faces;
      cache.set(key,mesh);
    }
    if(!mesh)return;
    const depth=d*(simpleGraphics?2.7:1);
    for(const [vertices,tint,kind,limit] of mesh)if(depth<limit)polygon(vertices,tint,1,kind);
  }

  // Twin auxiliary stages, a flared interstage and an articulated access tower.
  function launchPad(key,p,k,variant) {
    draw(key,p,k,25*k,1450,({at,face,block,lathe,spar})=>{
      if(!clearOfRoad(p,24*k))return false;
      const hull=variant?pearl:"#ede4d6",stripe=variant?vermilion:ink;
      block(0,-20,0,38,22,27,steel,shadow,zinc);
      block(-4,2,0,21,2.3,19,ink,steel,steel);
      const n=simpleGraphics?9:14;
      lathe(-4,0,[[4,5],[7,5,shadow],[8.1,4.1,brass],[11,4.1,ink],[33,4.1,hull],[35,4.14,stripe],
        [37,4.14,shadow],[38.2,4,hull],[46,4,hull],[47,4,stripe],[49,4.55,zinc],[55,4.55,hull],
        [58.8,3.9,hull],[62,2.5,hull],[64,.95,hull],[64.5,0,steel]],n);
      for(const sign of sides){
        const x=-4+sign*6.2;
        lathe(x,0,[[4,2.3],[6.4,1.6,shadow],[7.5,2.12,steel],[10,2.12,stripe],[26.5,2.12,hull],
          [28,2.14,stripe],[30,2.1,hull],[32,1.74,hull],[35,.22,hull],[35.3,0,ochre]],8,925);
        for(const y of [11,25])block(-4+sign*4.2,y,0,2,1,2,steel,shadow,steel,560);
        for(const z of [-1.4,1.4]){
          const tip=at(x+sign*3.66,7,z);
          face([at(x,6.8,z),tip,at(x+sign*1.55,13,z)],z<0?stripe:steel,"metal",520);
        }
      }
      for(let i=0;i<10;i++){
        const v=TAU*i/10;
        const a=(r,h)=>at(-4+r*Math.sin(v),h,r*Math.cos(v));
        spar(a(4.1,10),a(4.1,32),i%3?.085:.21,zinc,420);
        if(i%2===0)spar(a(4.1,41),a(4.1,44),.19,stripe,485);
      }
      for(const dx of [7,14])for(const z of [-4.2,4.2]){
        block(dx,2,z,.9,58,.9,vermilion,shadow,steel);
        block(dx,59.6,z,.95,.84,.95,sun,sun,sun,960,"light");
      }
      block(10.6,2,1,2.7,56,3.1,zinc,steel,shadow);
      for(let j=0;j<8;j++){
        const y=2+j*7;
        block(10.5,y,0,9.7,.72,10.1,j%2?zinc:steel,shadow,steel);
        for(const z of [-4.2,4.2]){
          spar(at(j%2?7:14,y,z),at(j%2?14:7,y+7,z),.42,vermilion,880);
          spar(at(7,y,-z),at(7,y+7,z),.22,steel,410);
        }
        if(j===2||j===5||j===6){
          block(3.7,y,.2,7.7,1.2,3.1,pearl,steel,zinc);
          spar(at(1,y,-1.2),at(7,y-3,-1.2),.33,steel,720);
          spar(at(.05,y+1.5,-1.5),at(7,y+1.5,-1.5),.13,ochre,425);
        }
        for(const x of [7,14])block(x,y+.85,-4.7,1.5,.18,.48,sun,sun,sun,585,"light");
      }
      block(5,57,0,23,1.1,4,vermilion,shadow,zinc);
      spar(at(12,65,0),at(-6,58,0),.21,steel,961);
      spar(at(12,57,0),at(12,66,0),.37,vermilion);
      block(12,65.95,0,.89,.85,.88,"#ff5644","#ff5644",sun,1340,"light");
      for(const z of [-10,10])for(const x of [-15,4,16]){
        block(x,2,z,.55,4,.55,steel,shadow,zinc,440);
        block(x,6,z,1.44,.62,.6,ice,ice,ice,440,"light");
      }
    });
  }
  launchFacility=function(sight){
    launchPad("first-stage",sight(47,68,-1),1.12,1);
  };
  spaceportDistricts=function(distance){
    if(distance>track.ascentStart-90)return;
    for(let i=Math.max(0,Math.floor((distance-440)/340));i*340<distance+1400;i++){
      const s=335+i*340+72*(hash(i+549)%1);
      if(s>=track.ascentStart-220)break;
      const side=i%2?-1:1;
      const p=point(s,side*(114+97*(hash(i+371)%1)),0,0);
      p.y=landSurface;
      p.h+=(hash(i+117)%1-.5)*.83;
      launchPad("lift-"+i,p,1.8+.85*(hash(435+i)%1),i%2);
      const hangar=point(s+103,-side*(89+56*(hash(i+373)%1)),0,0);
      hangar.y=landSurface;
      draw("hangar-"+i,hangar,1,51,850,({at,face,block,spar})=>{
        if(!clearOfRoad(hangar,47))return false;
        block(0,-4,0,66,38,46,"#939eaa","#607380",steel);
        block(0,33,0,69,2,48,steel,ink,zinc);
        for(const x of [-19,0,19]){
          block(x,7,-23,15,19,.96,shadow,ink,steel,565);
          block(x,25.5,-23.7,15,.42,.34,sun,sun,sun,680,"light");
          for(let j=0;j<6;j++)spar(at(x-7,9+j*2.2,-23.6),at(x+7,9+j*2.2,-23.6),.22,steel,440);
        }
        const roof=(i,z)=>at(34*Math.cos(i*Math.PI/12),34+13*Math.sin(i*Math.PI/12),z);
        for(let j=0;j<12;j++){
          face([roof(j,-24),roof(j+1,-24),roof(j+1,24),roof(j,24)],j%2?steel:"#8895ac");
          face([at(0,34,-24),roof(j,-24),roof(j+1,-24)],"#a7b6bf");
          for(const z of [-24,-9,9,24])spar(roof(j,z),roof(j+1,z),.56,shadow,490);
        }
        for(let j=-3;j<=3;j++){
          const z=j*7;
          block(side*33,19,z,.86,10,5.8,"#223646",j%3?"#496579":ice,zinc,605);
        }
      });
    }
  };
  const climbFixtures=launchTrackside;
  launchTrackside=function(s){
    if(s>=track.ascentStart || track.chapterTwo)return climbFixtures(s);
    for(const side of sides){
      if(!run?.memory)strip(s,s+4,side*14.45-.1,side*14.45+.1,ice,.05);
      const marker=point(s,side*19.55);
      if(clearOfRoad(marker,1.3)){
        solid(marker,.62,.6,2.7,keepSlate,-.75,"metal");
        solid(marker,.81,.82,.24,landmarkPalette("#ffcd70"),1.89,"light");
      }
      if((s+(side<0?48:0))%96 || s>=track.ascentStart-75)continue;
      const tank=terrainPoint(s,side*38);
      draw("fuel-"+s+":"+side,tank,1,14,306,({at,lathe,block,spar})=>{
        if(!clearOfRoad(tank,12))return false;
        block(0,-11,0,16,12,15,steel,shadow,zinc);
        lathe(0,0,[[1,5.9],[2,6.3,ink],[3,6.3,steel],[5,6.3,pearl],[5.7,6.32,vermilion],[9,6.3,pearl],
          [10.6,5.7,zinc],[12.1,4.1,zinc],[12.9,1.4,pearl],[13,0,pearl]],12);
        block(0,12.77,0,2.48,1,2.48,steel,ink,ochre);
        for(const x of [-2.8,2.8]){
          spar(at(x,1,-6),at(x,8.77,-6),.38,brass,190);
          spar(at(x,8.77,-6),at(x,8.77,-5),.4,zinc,190);
        }
        for(let i=0;i<12;i++){
          const f=i*TAU/12,ring=(n,h)=>at(6.5*Math.sin(n),h,6.5*Math.cos(n));
          spar(ring(f,9),ring(f,10.42),.078,ochre,136);
          spar(ring(f,10.42),ring(f+TAU/12,10.42),.08,ochre,162);
        }
      });
    }
  };

  // The half astrolabe follows the keep in both the descent and the city replay.
  // A reveal is continuous, so keep only the current ring geometry, not one mesh per frame.
  const oldKeep=cloudKeep;
  cloudKeep=function(reveal=1,center=fortressCenter()){
    oldKeep(reveal,center);
    const o={x:center.x,z:center.z-(1-reveal)*360,y:center.y+(1-reveal)*700,h:0};
    if(!depthRenderer || !range(o,364,1890))return;
    const at=frame(o);
    const rim=(t,r,z)=>at(Math.cos(t)*r,12+Math.sin(t)*r,26+z+Math.sin(t)*62);
    const n=simpleGraphics?32:64;
    for(let j=0;j<n;j++){
      const f=j*Math.PI/n,g=(j+1)*Math.PI/n;
      const a=rim(f,294,-6),b=rim(g,294,-6),c=rim(g,278,-6),d=rim(f,278,-6);
      polygon([a,b,c,d],j%4?brass:"#e3bd7f",1,"metal");
      polygon([a,b,rim(g,294,6),rim(f,294,6)],"#574968",1,"metal");
      polygon([d,c,rim(g,278,6),rim(f,278,6)],"#af7d54",1,"metal");
      polygon([rim(f+.002,281,-6.4),rim(g-.002,281,-6.4),rim(g-.002,284,-6.4),rim(f+.002,284,-6.4)],sun,1,"light");
      polygon([rim(f,269,4),rim(g,269,4),rim(g,271,4),rim(f,271,4)],ice,1,"light");
      if(j%4===2){
        polygon([rim(f-.015,295,-7),rim(f+.015,295,-7),rim(f+.009,267,-7),rim(f-.009,267,-7)],zinc,1,"metal");
        polygon([rim(f-.024,294,-6),rim(f+.024,294,-6),rim(f,j%8===2?319:307,-1)],brass,1,"metal");
      }
      if(simpleGraphics || !j || j%16!==0)continue;
      const jewel=(a,r,z)=>rim(f+a/290,r,z);
      polygon([jewel(-16,285,-10),jewel(0,324,-10),jewel(0,259,-10)],"#a27244",1,"metal");
      polygon([jewel(16,285,-10),jewel(0,324,-10),jewel(0,259,-10)],"#ebc67c",1,"metal");
      polygon([jewel(-7,286,-11),jewel(0,306,-11),jewel(7,286,-11),jewel(0,270,-11)],ice,1,"light");
    }
    for(const side of sides) {
      const pier=at(side*284,-12,26);
      castleRound(pier,[[14,0],[11,29],[18,31],[18,35],[14,38],[11,55],[0,81]],keepTrim,8);
      solid(pier,30,29,2,landmarkPalette(sun),27,"light");
    }
  };
  const interior=fortressArchitecture;
  fortressArchitecture=function(s){
    if(track.chapterTwo || track.halls.some(h=>s>=h.start&&s<=h.end) || !depthRenderer)return interior(s);
    if(run?.core && s>=run.core.start-7)return;
    for(const side of sides) {
      if(s%288===(side<0?72:216) && !simpleGraphics)fortressIslandGroup(s,side);
      if(s%48===0){
        const lantern=point(s,side*17.54);
        if(clearOfRoad(lantern,1.04)){
          solid(lantern,.86,.97,1.16,keepStone,-.24);
          solid(lantern,.46,.6,.51,keepTrim,.92,"metal");
          solid(lantern,.58,.66,.46,landmarkPalette(side>0?sun:ice),1.43,"light");
          castleRound(lantern,[[.64,1.89],[0,2.48]],keepSlate,6);
        }
      }
    }
  };

  // Lacquered domes on isolated belvederes, joined by raised arched galleries.
  // Their gilded ribs catch the aurora without a second translucent render pass.
  function observatory(m,x,y,z,r,h,near,seed){
    const {at,lathe,face,spar}=m,lit=seed%2?"#f8d3a4":"#bfecff";
    const seam=h+y;
    const sky="#516794",stone="#e2cdbd";
    lathe(x,z,[[y,r*1.22],[y+h*.11,r*1.22,steel],[y+h*.17,r,stone,"limestone"],
      [seam,r,"#636580","limestone"],[seam+r*.11,r*1.17,brass],[seam+r*.24,r*1.17,stone],
      [seam+r*.29,r*1.09,lit,"light"],[seam+r*.52,r,sky],[seam+r*.89,r*.79,sky],
      [seam+r*1.17,r*.46,sky],[seam+r*1.3,r*.11,brass],[seam+r*2.23,0,brass]],near?12:8);
    const pointOn=(angle,radius,t)=>at(x+Math.sin(angle)*r*radius,seam+t,z+Math.cos(angle)*r*radius);
    const n=near?12:8;
    for(let j=0;j<n;j++){
      const f=j*TAU/n,g=f+Math.PI/n;
      const slot=(a,t)=>pointOn(g+a,.996,t*h);
      face([slot(-.086,-.77),slot(.086,-.77),slot(.086,-.28),slot(0,-.11),slot(-.086,-.28)],lit,"light",720);
      if(!near || j%2)continue;
      spar(pointOn(f,1.08,.28*r),pointOn(f,.83,.93*r),r*.034,brass,398);
      spar(pointOn(f,.83,.93*r),pointOn(f,.09,1.35*r),r*.034,brass,398);
      spar(pointOn(f,1.06,-.88*h),pointOn(f,1.06,.1*r),r*.08,stone,361,"limestone");
    }
  }
  const previousLandmark=detailedLandmark;
  detailedLandmark=function(anchor,index,scale,seed){
    if(index!==7 || !depthRenderer)return previousLandmark(anchor,index,scale,seed);
    floatingIsland(anchor,16*scale,seed);
    draw("dream-"+seed,anchor,scale,17*scale,1550,m=>{
      observatory(m,0,-1,0,5.88,13+9*(hash(seed)%1),scale<1.8,seed);
      for(const side of sides){
        observatory(m,side*9.6,-.9,side*2.1,2.86,6+4*(hash(side*seed)%1),false,seed+1);
      }
    });
  };
  return function dreamPalaces(distance){
    if(run?.memory || track.chapterTwo || track.index!==7 || !depthRenderer)return;
    for(let i=Math.max(0,Math.floor((distance-190)/112));i*112<Math.min(distance+475,track.length-145);i++){
      const s=112*i+76;
      if(forkAt(track,s,54))continue;
      const side=i%2?-1:1;
      const o=point(s,side*(31.8+3.2*(hash(i+36)%1)),-2,0);
      draw("gallery-"+i,o,1,18,485,m=>{
        if(!clearOfRoad(o,15.1))return false;
        const {at,block,lathe,spar,face}=m;
        const rise=12+10*(hash(i+431)%1);
        lathe(0,0,[[-14,.04],[-6,5,shadow],[-2,9.7,steel],[0,9.7,pearl,"limestone"],[.33,9.74,sun,"light"],[.67,0,pearl]],10);
        observatory(m,0,.58,0,4.84,rise,true,i);
        block(-side*8,.05,0,9,1.01,5.4,pearl,steel,brass);
        for(const z of [-2.25,2.25]){
          spar(at(-side*5,2,z),at(-side*12,2,z),.13,sun,210,"light");
          for(let j=6;j<=12;j+=2)spar(at(-side*j,1,z),at(-side*j,2.1,z),.14,pearl,165);
        }
        const wing=(t,dy,z)=>at(side*(4.8+3.3*t),.87+rise*t*t+dy,z*13*(1-t*.59));
        for(const z of sides)for(let j=0;j<8;j++){
          const u=j/8,v=(j+1)/8;
          face([wing(u,-3,z),wing(v,-3,z),wing(v,0,z),wing(u,0,z)],j%2?pearl:zinc,"limestone",345);
          spar(wing(u,0,z),wing(v,0,z),.12,sun,300,"light");
          if(j%2===0)spar(wing(u,0,z),at(0,rise*.63,0),.14,brass,187);
        }
      });
    }
  };
})();
