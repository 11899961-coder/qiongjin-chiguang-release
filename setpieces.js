"use strict";

// Roadside landmarks. All scene points are cached in track space, then fed to
// the renderer's normal material batches so that they cast and receive shadows.
const setPieces=(()=>{
  const TAU=Math.PI*2, rand=n=>hash(n)%1;
  const caches=new WeakMap();
  const night="#1e2939",iron="#435464",alloy="#8e9ba2",zinc="#c6c9bd",
    ochre="#bb8147",sand="#d4c1a0",gold="#ffe7ab",ice="#b9f5ff";
  const sides=[-1,1];
  function model(o,side,turn=0) {
    const c=Math.cos(o.h+turn*side),s=Math.sin(o.h+turn*side);
    // x is positive outwards from the road.
    const at=(x,y,z=0)=>({x:o.x+side*x*c+z*s,y:o.y+y,z:o.z-side*x*s+z*c});
    const faces=[],lights=[];
    const face=(v,tint,kind="metal",limit=600)=>faces.push([v,tint,kind,limit]);
    function block(x,y,z,w,h,l,color,kind="metal",limit=480){
      const u=x-w/2,v=x+w/2,a=z-l/2,b=z+l/2;
      const foot=[at(u,y,a),at(v,y,a),at(v,y,b),at(u,y,b)];
      const top=foot.map(p=>({x:p.x,y:p.y+h,z:p.z}));
      for(let j=0;j<4;j++){
        const k=(j+1)%4;
        face([foot[j],foot[k],top[k],top[j]],color,kind,limit);
      }
      face(top,color,kind,limit);
      if(y>2.5)face(foot,color,kind,limit);
    }
    // Fold each strut around its long axis. One narrow flange catches a
    // highlight even if the camera looks directly along the main web.
    function truss(a,b,r,color,limit=255,kind="metal"){
      const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,d=Math.hypot(dx,dy,dz);
      const horiz=Math.hypot(dx,dz),q=horiz>.0001?r/horiz:0;
      if(d<.0001)return;
      const x=q?dz*q:r,z=-dx*q;
      const tip=(p,t)=>({x:p.x+t*x,y:p.y,z:p.z+t*z});
      const edge=p=>({x:p.x-dy*z/d,y:p.y+(dx*z-dz*x)/d,z:p.z+dy*x/d});
      face([tip(a,-1),tip(b,-1),tip(b,1),tip(a,1)],color,kind,limit);
      if(kind!=="light")face([tip(a,1),tip(b,1),edge(b),edge(a)],color,kind,Math.min(limit*.81,135));
    }
    function turntable(x,z,n,levels,limit=430) {
      let prev;
      for(const [h,r,color,kind] of levels){
        const ring=Array.from({length:n},(_,i)=>at(x+r*Math.sin(TAU*i/n),h,z+r*Math.cos(TAU*i/n)));
        if(prev)for(let i=0;i<n;i++){
          const j=(i+1)%n;
          face(r?[prev[i],prev[j],ring[j],ring[i]]:[prev[i],prev[j],ring[i]],color,kind,limit);
        }
        prev=ring;
      }
    }
    function rim(center,n,r,w,color,limit=390,kind="metal",from=0,to=TAU) {
      for(let i=0;i<n;i++){
        const u=from+(to-from)*i/n,v=from+(to-from)*(i+1)/n;
        face([center(u,r),center(v,r),center(v,r-w),center(u,r-w)],color,kind,limit);
      }
    }
    function beacon(x,y,z,r,color,phase){
      lights.push([at(x-r,y-r,z),at(x+r,y-r,z),at(x+r,y+r,z),at(x-r,y+r,z),color,phase]);
    }
    return {at,faces,lights,face,block,truss,turntable,rim,beacon,o};
  }
  function concourse(m,k){
    const {at,face,block,truss,rim,beacon}=m;
    const neon=[ice,"#ff9583","#fff591","#9ffde0"][k%4];
    // A tiled entrance plinth, illuminated route medallion and louvred canopy.
    block(.3,-1.6,0,3.84,2,8.7,iron,"limestone");
    block(.4,.39,.3,2.7,3.37,7.4,night);
    block(.25,3.62,0,4.2,.38,8.35,zinc);
    block(.25,3.35,0,4.13,.25,8.25,iron);
    face([at(-1.87,3.63,-4.19),at(2.36,3.63,-4.19),at(2.36,3.93,-4.19),at(-1.87,3.93,-4.19)],neon,"light");
    for(let j=0;j<6;j++){
      const z=-3.33+j*1.19;
      face([at(-.98,.56,z),at(-.98,.56,z+1.06),at(-.98,3.28,z+1.06),at(-.98,3.28,z)],j%3?"#36586c":"#7e665c","facade",172);
      truss(at(-1.04,.44,z),at(-1.04,3.52,z),.064,zinc,180);
      truss(at(-1.81,3.14,z),at(-.98,2.91,z),.035,gold,135,"light");
      truss(at(-1.7,4.12,z),at(1.75,4.26,z+.16),.085,iron,169);
    }
    for(let i=0;i<4;i++){
      const x=-1.33+i*.8;
      face([at(x,.55,-3.42),at(x+.5,.55,-3.42),at(x+.5,3.12,-3.42),at(x,3.12,-3.42)],i%2?neon:"#f6b880","light",180);
    }
    block(.03,.4,-3.72,.41,7.56,.42,alloy);
    const dial=(t,r,z=-4.01)=>at(.03+Math.cos(t)*r,7.2+Math.sin(t)*r,z);
    rim(dial,16,1.52,1.52,"#17253b");
    rim((t,r)=>dial(t,r,-4.05),16,1.45,.16,neon,355,"light");
    for(const sign of sides){
      truss(at(.03,6.49,-4.1),at(.03+sign*.89,7.54,-4.1),.105,neon,270,"light");
      truss(at(.03+sign*.76,7.57,-4.1),at(.03+sign*.76,6.49,-4.1),.097,neon,260,"light");
      truss(at(.03+sign*1.35,4.03,-3.76),at(.03,5.21,-3.76),.09,iron,230);
    }
    beacon(.03,8.76,-4.16,.09,"#ff5439",k);
  }
  function smallFarm(m,k){
    const {at,face,block,truss}=m;
    const paint=k%2?"#ac4834":"#577972";
    if(track.index===1 && !track.chapterTwo){
      // Plank seams, a ridge beam, roof vents and sliding barn doors.
      truss(at(0,7.84,-4.61),at(0,7.84,4.61),.12,zinc,208);
      for(let i=-3;i<=3;i++)for(const side of sides)
        truss(at(0,7.84,i*1.25),at(3.6*side,4.65,i*1.25),.043,"#686466",120);
      block(0,7.45,1.9,1.05,1.21,1.2,"#924d36","stone",260);
      block(0,8.61,1.9,1.35,.21,1.5,iron,"metal",260);
      for(const side of sides){
        truss(at(side*.59,5.36,-4.11),at(side*.59,6.38,-4.11),.06,sand,156);
        for(const z of [-3.7,3.7])truss(at(3.13*side,.48,z),at(3.13*side,5,z),.096,sand,193);
      }
      block(0,5.4,-4.05,1.1,.87,.06,"#ffd58f","light",167);
    }
    block(0,-4,0,6.5,4.7,8.5,"#837a69","limestone");
    block(0,.65,0,6.1,4.5,8,paint,"stone");
    for(const sign of sides){
      face([at(sign*3.6,4.6,-4.55),at(sign*3.6,4.6,4.55),at(0,7.81,4.55),at(0,7.81,-4.55)],"#424042");
      face([at(-3.05,5.14,sign*4),at(3.05,5.14,sign*4),at(0,7.8,sign*4)],paint,"stone");
      truss(at(sign*3.6,4.58,-4.56),at(0,7.86,-4.56),.17,sand);
      truss(at(sign*2.99,.69,-4.05),at(sign*2.99,5.1,-4.05),.11,sand);
      truss(at(sign*1.96,.8,-4.12),at(-sign*1.96,4.34,-4.12),.084,sand,180);
    }
    face([at(-2,.78,-4.02),at(2,.78,-4.02),at(2,4.4,-4.02),at(-2,4.4,-4.02)],"#493733","stone");
    for(const y of [.88,4.41,5.01])truss(at(-3,y,-4.08),at(3,y,-4.08),.092,sand);
    for(let j=0;j<5;j++){
      const z=-3.6+j*1.5;
      face([at(-3.09,2,z),at(-3.09,2,z+1.16),at(-3.09,3.75,z+1.16),at(-3.09,3.75,z)],j%2?"#815a38":"#e0bc78","metal",184);
      truss(at(-3.19,2,z),at(-3.19,4,z),.07,zinc,143);
    }
  }
  // Small grain elevators and round bales alternate with the existing
  // barns. Keep the inner verge low and protect every landing apron.
  function harvestFarms(distance,end){
    const cache=track.granaries??=new Map();
    const limit=Math.min(distance+352,end-213);
    for(let n=Math.max(0,Math.floor((distance-84)/114));n*114<limit;n++){
      if(!cache.has(n)){
        if(cache.size>=16)cache.delete(cache.keys().next().value);
        cache.set(n,null);
        const seed=n*113+29,sign=rand(seed)>.5?1:-1;
        const silo=n%3===0;
        const radius=silo?4.6:3.8;
        for(const shift of [0,19,-17]){
          const s=114*n+53+shift;
          if(forkAt(track,s,38)||canyonAt(track,s,50,38)||itinerary(track,s))continue;
          if(Math.abs(point(s-9).h-point(s+9).h)>.21)continue;
          const off=38+6*rand(seed+67+shift),o=meadowFoot(s,sign,off);
          if(!clearOfRoad(o,radius+4)||nearSceneryPlot(o,radius,true))continue;
          const m=model(o,sign,.11);
          const {truss,turntable,at,face,block}=m;
          if(silo){
            for(const dir of sides){
              const z=dir*2.13,h=dir<0 ? 11.4+rand(seed+8)*4:9.8;
              const tin=n%2?"#b6c9c9":"#e5d5b4";
              turntable(0,z,10,[[-3.6,1.97],[1,1.97,"#83766a","limestone"],[1.3,1.8,iron],
                [h-.64,1.8,tin],[h,1.84,"#a44f37"],[h+1.63,.36,"#536a77"],[h+1.7,0,zinc]]);
              for(let j=2;j<h-1;j+=2.2)turntable(0,z,10,[[j,1.816],[j+.08,1.816,iron]],146);
              block(0,h+1.6,z,.51,.66,.51,zinc,"metal",257);
              truss(at(-1.86,1,z),at(-1.86,h,z),.082,alloy,203);
            }
            block(0,-1.8,0,1.6,17.6,1.52,"#995646","stone",389);
            truss(at(0,15.74),at(0,11.43,2.13),.18,alloy,298);
          }else{
            for(let j=-1;j<=1;j++){
              const z=j*2.12,atRoll=(a,x)=>at(x,.58+.98*Math.sin(a),z+.98*Math.cos(a));
              for(let k=0;k<10;k++){
                const a=k*TAU/10,b=(k+1)*TAU/10;
                face([atRoll(a,-1.12),atRoll(b,-1.12),atRoll(b,1.12),atRoll(a,1.12)],
                  k%2?"#e6b853":"#c79244","verge",181);
                for(const d of sides)face([atRoll(a,d*1.12),atRoll(b,d*1.12),at(d*1.12,.58,z)],"#eac77d","verge",181);
              }
            }
          }
          cache.set(n,m);
          break;
        }
      }
      const m=cache.get(n);
      if(!m)continue;
      const p=view(m.o);
      if(p.z< -12 || Math.abs(p.x)>(p.z+14)*width/(2*focal)+13)continue;
      for(const [v,t,mat,range] of m.faces)if(p.z<range)polygon(v,t,1,mat);
    }
  }
  function shell(m,k){
    const {at,face,turntable,truss,rim}=m;
    const glow=k%2?"#75eee3":"#e4c3fa";
    const lip=(t,r)=>at(Math.sin(t)*r,1+Math.cos(t)*r,2.5-.056*r*r+.18*Math.cos(12*t));
    turntable(0,0,9,[[-4,2.9],[1.6,3.1,"#386374","rock"],[2,.06,"#749a99","rock"]]);
    for(let i=0;i<14;i++){
      const a=-1.45+i*2.9/14,b=a+2.9/14;
      const r=4.5+.34*Math.cos(a*7);
      face([lip(a,.21),lip(b,.21),lip(b,r),lip(a,r)],i%2?"#508b95":"#629d9b","crystal",285);
      truss(lip(a,.48),lip(a,r),.06,"#9fcaba",210);
      truss(lip(a,r),lip(b,r),.038,glow,159,"light");
    }
    turntable(0,-.7,9,[[1.83,.08],[2.25,.88,"#5c8f9b","crystal"],[2.99,1.12,"#bde9ec","crystal"],
      [3.67,.81,"#feedd5","crystal"],[4.02,0,glow,"light"]],245);
    const orbit=(a,r)=>at(Math.sin(a)*r,2.95+.25*r*Math.cos(a),-.7+Math.cos(a)*r);
    rim(orbit,15,1.94,.075,glow,188,"light");
  }
  function station(m,k){
    const {at,block,truss,face,beacon}=m;
    const paint=k%2?"#d76523":"#ab3e38";
    block(0,-6,0,6.5,7,7.6,"#5e6774","limestone");
    for(const sign of sides){
      for(const z of [-2.95,2.95])block(sign*2.49,.87,z,.47,3.22,.56,iron);
      truss(at(sign*2.49,.92,-3),at(sign*-2.49,3.03,-3),.123,alloy);
    }
    block(0,2.92,0,6.61,.6,7.24,night);
    block(0,3.49,0,6.5,4.66,7.05,paint);
    block(0,5.28,0,6.64,1.74,7.22,"#243744");
    block(0,7.74,0,7.19,.62,7.85,"#d5dbda","snow");
    for(let i=-2;i<=2;i++){
      const x=i*1.25;
      face([at(x-.52,5.46,-3.63),at(x+.52,5.46,-3.63),at(x+.52,6.88,-3.63),at(x-.52,6.88,-3.63)],i===-1?gold:"#5b8398",i===-1?"light":"metal");
      truss(at(-3.36,5.47,x),at(-3.36,6.94,x),.075,alloy);
    }
    block(1.8,8,0,.19,8,.18,iron);
    for(let i=0;i<3;i++)truss(at(.19+i*.24,12+i*1.23,0),at(3.42-i*.24,12+i*1.23,0),.089,zinc);
    truss(at(1.8,13,0),at(-2,8.3,2),.039,alloy);
    beacon(1.8,16,0,.16,"#ff7043",k);
  }
  function marker(m,k){
    const {at,face,block}=m;
    block(0,-.24,0,1.1,1.18,1.34,iron);
    block(0,.94,0,.9,1.71,1.08,alloy);
    const light=k%2?gold:ice;
    for(let j=0;j<=2;j++){
      const y=1.31+j*.34;
      face([at(-.42,y,-.553),at(.42,y,-.553),at(.42,y+.18,-.553),at(-.42,y+.18,-.553)],light,"light",155);
    }
    if(k%3!==1){
      const hoist=4.7+rand(k+31)*2.5;
      block(.21,2.65,0,.34,hoist-2.65,.53,night);
      block(.02,hoist-.06,0,.83,.16,.68,zinc);
      face([at(.08,2.78,-.27),at(.22,2.78,-.27),at(.22,hoist,-.27),at(.08,hoist,-.27)],light,"light");
      for(const y of [hoist-.75,hoist-.43]){
        face([at(-.43,y,-.3),at(-.31,y,-.3),at(.05,y+.22,-.3),at(.05,y+.36,-.3)],light,"light");
      }
    }
  }
  function star(m,k){
    const {truss,turntable,face,rim}=m;
    const at=(x,y,z)=>m.at(x*.66,3.46+(y-3.46)*.66,z*.66);
    const glow=k%2?"#fad2ff":"#a9fcff";
    turntable(0,0,8,[[-3.4,1.6],[1,1.65,iron],[1.48,1.3,ochre],[3,.91,zinc,"limestone"],[3.31,1.66,ochre],[3.8,.05,night]]);
    const dial=(t,r)=>at(Math.sin(t)*r,7.1+Math.cos(t)*r,0);
    rim(dial,16,3.63,.29,ochre);
    rim((t,r)=>at(Math.sin(t)*r,7.1+Math.cos(t)*r,-.088),16,3.49,.063,gold,217,"light");
    for(let i=0;i<8;i++){
      const a=i*TAU/8;
      const d=i%2?1.48:2.85;
      const tip=dial(a,d);
      const left=dial(a-.34,.84),right=dial(a+.34,.84);
      face([at(0,7.1,-.4),tip,left],glow,"light",285);
      face([at(0,7.1,-.4),tip,right],sand);
      truss(dial(a,3.9),dial(a,4.27),.093,sand);
    }
    for(const side of sides)truss(m.at(side*.9,2.2),dial(Math.PI+side*.82,3.54),.15,zinc);
  }
  function antenna(m,k){
    const {at,face,block,truss,turntable,rim,beacon}=m;
    const red="#cb6040";
    const lean=.46+.39*rand(k*31),a=Math.sin(lean),b=Math.cos(lean);
    block(0,-17,0,16.4,19,16,iron,"limestone");
    turntable(0,0,10,[[1.6,7.72],[4.6,7.62,"#8d9595"],[5,7.3,red],[6,5.89,zinc],
      [10,4.35,iron],[11,4.88,ochre],[12,4.85,zinc],[13,2.7,night],[17,2.6,zinc]]);
    const foc=(u,v,t)=>at(u,17+v*a+t*b,v*b-t*a);
    const dish=(t,r,offset=0)=>foc(Math.cos(t)*r,Math.sin(t)*r,.031*r*r+offset);
    for(let j=0;j<16;j++){
      const u=TAU*j/16,v=u+TAU/16;
      const tint=j%4===0?"#a4afb2":j%2?"#efdfc7":"#d6d7cf";
      face([dish(u,0),dish(u,5.2),dish(v,5.2)],tint);
      face([dish(u,5.2),dish(u,10.2),dish(v,10.2),dish(v,5.2)],tint);
      face([dish(u,10.2),dish(v,10.2),dish(v,10.2,-.37),dish(u,10.2,-.37)],iron);
      truss(dish(u,.74,-.31),dish(u,10.2,-.31),.103,iron,288);
      if(j%4===0)truss(dish(u,8.4),foc(0,0,9.53),.13,iron,450);
    }
    rim((u,r)=>dish(u,r,.088),16,10.19,.31,red,435);
    truss(foc(.005,0,8.65),foc(0,0,10.2),.73,red,413);
    for(const side of sides)truss(at(side*4.62,7,0),at(side*1.54,17,0),.7,red,400);
    for(let i=-3;i<=3;i++)truss(at(-7.82,1.89,2*i),at(-7.82,3.4,2*i),.093,ochre,210);
    truss(at(-7.83,3.41,-6),at(-7.83,3.41,6),.093,ochre,210);
    const lamp=foc(0,0,10.39);
    beacon(0,lamp.y-m.o.y,-10.39*a,.28,"#ff5d35",k*7);
  }
  function astrolabe(m,k){
    const {at,rim,truss,turntable,face}=m;
    const glow=k%2?"#ffd098":"#ffc7ec";
    turntable(0,0,10,[[-8,3.2],[.5,3.46,"#776483","limestone"],[.82,3.8,sand],[1.18,3.8,ochre],[1.45,2.42,zinc],[3,1.62,"#785a88"],[4,1.24,sand],[4.88,.46,ochre]]);
    const r=6.5,h=r+4.6;
    const meridian=(t,u,z=0)=>at(u*Math.sin(t),h+u*Math.cos(t),z);
    rim(meridian,28,r,.43,ochre);
    rim((t,u)=>meridian(t,u,-.05),28,r-.12,.084,gold,255,"light");
    for(const dir of sides){
      const circle=(t,u)=>at(u*Math.sin(t),h+Math.cos(t)*u*.67*dir,Math.cos(t)*u*.74);
      rim(circle,20,5.82,.25,dir>0?sand:glow,290,dir>0?"metal":"light");
    }
    for(let i=0;i<12;i++){
      const u=TAU*i/12;
      face([meridian(u-.045,r-.4),meridian(u+.045,r-.4),meridian(u,r-(i%3?.86:1.57))],gold,"light",198);
    }
    turntable(0,0,8,[[h-1.76,.02],[h-1.13,1.47,"#746db2","crystal"],[h,1.81,"#bba6e9","crystal"],[h+1.18,1.41,glow,"light"],[h+1.75,0,"#fff7e4","light"]],323);
    for(const dir of sides)truss(at(dir*1.33,1.8),meridian(Math.PI+dir*.57,r-.13),.21,sand);
  }
  function obelisk(m,k){
    const {at,block,truss,face,beacon}=m;
    const red="#ff2c43",coal="#200f1b";
    block(0,-6,0,7,7,7,"#3e2030");
    const top=19+rand(k)*9;
    for(const dir of sides){
      const p=(t,x=0,z=-1.8)=>at(dir*(.62+t*2.16+x),1+t*top,z);
      for(let j=0;j<4;j++){
        const u=j*.25,v=u+.234;
        face([p(u),p(u,1.58),p(v,1.44),p(v)],coal);
        face([p(u),p(v),p(v,0,1.88),p(u,0,1.88)],"#6b1329");
        face([p(u,1.58),p(v,1.44),p(v,1.44,1.88),p(u,1.58,1.88)],"#552337");
        face([p(v),p(v,1.44),p(v,1.44,1.88),p(v,0,1.88)],red,"light",326);
        truss(p(u,.12,-1.84),p(v,.12,-1.84),.104,red,425,"light");
      }
      const h=1+.66*top;
      truss(at(dir*1.78,h,-1.92),at(0,h+4,-1.92),.21,red,412,"light");
      truss(at(dir*1.78,h,-1.92),at(0,h-4,-1.92),.21,red,412,"light");
      face([at(dir*1.13,h,-1.93),at(0,h+2,-1.93),at(0,h-2,-1.93)],dir<0?"#a40723":"#ff5c4e","light",365);
      beacon(dir*3.15,top+.67,-1.82,.17,"#ff7984",k*.81+dir);
    }
  }


  // A second, independently spaced layer. Store anchors and surfaces in world
  // space. Only a few moving cloth / bell vertices need updating during play.
  const reliefs=new WeakMap();
  // Front-facing strips remain legible when the mounting arm points across a street.
  function line(m,a,b,r,color,limit=190,material="metal"){
    const scale=r/(Math.hypot(a[0]-b[0],a[1]-b[1])||1);
    const u=(a[1]-b[1])*scale,v=(b[0]-a[0])*scale;
    const p=(k,sign)=>m.at(k[0]+sign*u,k[1]+sign*v,k[2]);
    m.face([p(a,-1),p(b,-1),p(b,1),p(a,1)],color,material,limit);
  }
  function streetMarket(m,k){
    const {at,face,truss,block}=m;
    const h=6+rand(k)*4, lintel=k%4===1;
    const color=["#ff745e","#f778a1","#f08738","#79bef7","#ffc368"][k%5];
    const steel="#30354b", light="#fff4c6";
    block(1,-.6,0,.25,h+.72,.36,steel);
    block(1,-.4,0,.66,1.4,.74,iron,"limestone",125);
    for(const y of [h,h-.58]){
      line(m,[-1.55,y,0],[1.2,y,0],.095,steel,295);
      line(m,[1,y-.75,0],[.19,y,0],.073,ochre,165);
    }
    if(lintel){
      // An enamel blade with a folded metal hood and narrow illuminated edge.
      block(0,1.7,0,1.68,h-2.42,.4,steel);
      face([at(-.78,1.78,-.22),at(.77,1.78,-.22),at(.77,h-.82,-.22),at(-.78,h-.82,-.22)],color,"light",266);
      for(let j=0;j<4;j++){
        const v=2.2+j*(h-3.4)/4;
        line(m,[-.45,v,-.24],[.43,v+(j%2?.44:0),-.24],.091,night,143,"light");
        line(m,[-.43,v+.32,-.24],[.37,v+.14,-.24],.052,night,143,"light");
      }
      for(let j=0;j<2;j++)line(m,[.8,2+j*2,-.2],[1.23,2+j*2,-.2],.11,iron);
      return;
    }
    // Pairs of ribbed paper lanterns with unequal drops, caps and tassels.
    for(let j=0;j<2;j++){
      const x=-.96+j*1.18,y=h-2.06-rand(k+j*81)*1.51;
      const r=.51-.06*j;
      truss(at(x,y+.83),at(x,h),.035,sand,220);
      const p=(a,b)=>at(x+a*r,y+b,0);
      const rows=[[-1,.61],[-.77,.93],[.28,1],[.77,.9],[.97,.56]];
      for(let i=1;i<rows.length;i++){
        const [u,a]=rows[i-1],[v,b]=rows[i];
        face([p(-a,u),p(a,u),p(b,v),p(-b,v)],i===2?color:i===3?light:"#b64751","light",270);
        face([p(a,u),at(x,y+u,-a*r),at(x,y+v,-b*r),p(b,v)],color,"light",155);
      }
      face([at(x-r,y-.66,-.01),p(-.3,-.72),p(-.3,.71),at(x-r,y+.68,-.01)],light,"light",174);
      for(let n=-3;n<=3;n++)line(m,[x-.89*r,y+.21*n,-.03],[x+.89*r,y+.21*n,-.03],.018,"#902643",103,"light");
      line(m,[x,y-1,-.01],[x,y-1.39,-.03],.065,color,145,"light");
    }
    if(k%3!==0)return;
    for(let i=0;i<3;i++){
      block(-.78,-.44,i*1.24-1.2,.25,1.48,.25,steel,"metal",133);
      block(-.78,.88,i*1.24-1.2,.26,.07,.26,light,"light",110);
    }
  }
  function orchard(m,k){
    const {at,face,truss}=m;
    if(track.index===1 && !track.chapterTwo){
      const tall=8.8+rand(k*4)*7.6,span=4.3+rand(k+7)*1.8;
      const colour=k%6===0?"#ffbd6e":k%4===1?"#ede699":"#b7d497";
      const root=at(0,-.4),shrub=at(-.7,-.32,-2.1);
      m.trees=[[root,span,tall,colour],[shrub,3.3,2.58,"#f1d585"]];
      for(let i=0;i<5;i++){
        const a=i*2.4,z=1.4*Math.sin(a);
        truss(at(0,.75,z*.06),at(Math.cos(a)*.78,2.7+rand(k+i),z),.109,"#766045",112,"stone");
      }
      return;
    }
    const sun=k%4===1, autumn=k%6===0;
    const hues=autumn?["#a96422","#d88c30","#edde62","#845b28"]:sun?
      ["#607035","#97a644","#c3bc6b","#738041"]:["#446641","#92a858","#ccbf6a","#7f9947"];
    const count=1+(k%3===0?1:0);
    for(let j=0;j<count;j++){
      const shift=j*2.4,z=j*2.76,h=8+rand(k*4+j)*12;
      const r=1.14+rand(k*5+j)*.83,sway=h*(rand(k-39+j)-.5)*.13;
      const p=(t,a,n)=>at(shift+Math.cos(a)*n+sway*t,t*h,z+Math.sin(a)*n);
      truss(at(shift,-3,z),p(.48,0,0),.25,"#6c5036",282,"stone");
      let prev;
      for(const [t,w] of [[.11,.15],[.27,.83],[.51,1],[.75,.69],[.94,.27],[1,0]]){
        const ring=Array.from({length:5},(_,i)=>p(t+.033*rand(k+i+t),i*TAU/5,r*w*(.72+.5*rand(k*31+t+i))));
        if(prev)for(let i=0;i<5;i++){
          const n=(i+1)%5;
          face([prev[i],prev[n],ring[n],ring[i]],hues[t<.45?0:t>.85?2:i%2?3:1],"terrain",392);
        }
        prev=ring;
      }
      for(let i=0;i<13;i++){
        const a=i*2.4,t=.2+i*.054,w=(1-Math.abs(t-.49)*1.36)*r;
        const tip=p(t+.13,a,w*1.3);
        face([p(t,a-.73,.34*w),p(t-.05,a-.16,w*1.17),tip,p(t+.01,a+.62,w*.62)],hues[i%4],"terrain",164);
        face([tip,p(t,a+.47,w*.9),p(t+.17,a+.49,w*.56)],hues[(i+2)%4],"terrain",122);
      }
    }
    for(let i=0;i<11;i++){
      const x=-1.4+rand(k*24+i),z=-3+i*.52,y=rand(k+i*81)*1.3+.17;
      face([at(x-.28,-.6,z),at(x+.17,-.6,z),at(x+.3,y,z+.15)],hues[i%3],"terrain",97);
      const p=(a,b)=>at(x+.29+a,y+b,z+.16);
      face([p(-.135,0),p(0,-.12),p(.13,0),p(0,.18)],i%4?"#fed386":"#eee0cb","stone",92);
    }
  }
  function reservoir(m,k){
    const {at,block,truss,turntable,face}=m;
    const h=10+rand(k)*6, red=k%3?"#ac5236":"#2d7582";
    turntable(0,0,9,[[-6,4.15],[.57,4.36,"#7f7862","rock"],[.7,0,sand]]);
    for(let i=0;i<5;i++){
      const p=(n,y)=>at(Math.cos(n*TAU/5)*(3.4-y*.066),y,Math.sin(n*TAU/5)*(3.4-y*.066));
      truss(p(i,.4),p(i,h+2),.39,iron,446);
      truss(p(i,.6),p(i+1,h),.111,ochre,252);
      truss(p(i+1,.6),p(i,h),.111,iron,252);
    }
    turntable(0,0,10,[[h-1,.66],[h+1.35,4.36,iron],[h+1.68,4.66,alloy],[h+3.6,4.45,red],
      [h+4.1,4.46,zinc],[h+6.12,4.45,red],[h+6.44,4.78,iron],[h+8.68,.57,"#635750"],[h+9.7,0,ochre]],497);
    for(let n=-1;n<=1;n+=2)truss(at(-4.79,.1,n*.45),at(-4.79,h+7,n*.45),.05,zinc,180);
    for(let i=1;i<h+7;i++)truss(at(-4.79,i,-.46),at(-4.79,i,.46),.052,zinc,135);
    for(const y of [h+1.2,h+3.71,h+6.03])truss(at(-4.79,y,0),at(-3,y,0),.089,iron,210);
    block(-4,-1,0,2.55,1.55,2.46,"#8b806d","rock");
    for(let i=0;i<5;i++){
      const x=i*1.4-2.8;
      face([at(x-.53,h+2,-4.6),at(x+.53,h+2,-4.6),at(x+.53,h+3.21,-4.6),at(x-.53,h+3.21,-4.6)],"#dbb781","metal",118);
    }
  }
  function moonBell(m,k){
    // A jellyfish under the light shafts. Animate a single shared profile;
    // the scalloped bell, radial ribs and trailing filaments breathe together.
    const {at,face,turntable}=m;
    const h=8+rand(k*9)*8,r=2.34+rand(k+14)*1.62;
    const pearl=k%2?"#caf4ff":"#e5b7ff",cyan=k%2?"#37cfda":"#8d74e4";
    const nodes=[];
    function node(a,b,d,t=0){
      const p=at(a,h+b,d);nodes.push([p,p.x,p.y,p.z,t]);return p;
    }
    for(let j=0;j<12;j++){
      const u=TAU*j/12,v=u+TAU/12,w=j%2?.15:0;
      const p=(a,t,y)=>node(r*Math.cos(a)*t,(y+w)*r,Math.sin(a)*r*t);
      const a=p(u,1,0),b=p(v,1,.15-w*2),c=p(u,.76,.56),d=p(v,.76,.56-w);
      face([a,b,d,c],j%2?cyan:"#5190bc","crystal",368);
      face([c,d,node(0,.91*r,0)],j%3===0?pearl:"#a4daed","crystal",370);
      face([a,b,p(v,1.02,.21-w*2),p(u,1.02,.06)],pearl,"light",340);
      if(j%2===1)continue;
      const path=(t,x)=>node(Math.cos(u)*r*(.66-.24*t)+x,-r*t*2.06,Math.sin(u)*r*.58,t);
      for(let i=0;i<5;i++){
        const a=i*.2,b=a+.2;
        face([path(a,-.068),path(a,.068),path(b,.068),path(b,-.068)],i%3?cyan:pearl,"light",232);
      }
    }
    const waves=new Float32Array(6);
    m.move=time=>{
      const phase=time*.93+k*3,dy=1.45*Math.sin(phase),dx=.67*Math.cos(phase*.71);
      waves[0]=dx;
      for(let n=1;n<=5;n++)waves[n]=dx+.82*Math.sin(phase*1.71-n*.96)*n*.2;
      for(const [p,x,y,z,t] of nodes){p.y=y+dy;p.x=x+waves[Math.round(t*5)];}
    };
    turntable(0,0,6,[[-3,2.4],[.37,2.06,"#367783","rock"],[.95,0,"#699eaa","rock"]],146);
  }
  function glacierGarden(m,k){
    const {at,face}=m;
    const cold=track.chapterTwo && track.stage===2;
    const shades=cold?["#69569a","#8daeeb","#9677bb","#513879","#494890"]:["#98d1ef","#498eac","#80aaba","#447ba5","#367295"];
    for(let n=0;n<4;n++){
      const x=rand(k+n+92)*2.5-.5,z=rand(k+n+7)*4-2;
      const h=n===0?7+rand(k*3)*10:1.1+rand(k*n)*4.5;
      const r=.66+rand(k+9*n)*.88,a=.61+rand(k*13+n)*1.6;
      const ring=(i,t,d)=>at(x+Math.cos(i*TAU/5)*r*d+a*t,h*t,z+Math.sin(i*TAU/5)*r*d-.66*t);
      const tip=ring(0,1,0);
      for(let j=0;j<5;j++){
        const top=i=>ring(i,.51+rand(k*n+i%5)*.27,.83);
        const a=top(j),b=top(j+1);
        face([ring(j,-2.6/h,1.1),ring(j+1,-2.6/h,1.1),b,a],shades[(j+n)%5],"crystal",n?162:350);
        face([a,b,tip],j%3===1?"#e6f5fe":shades[j],"crystal",n?166:350);
        if(j%2===1)face([top(j),ring(j+.08,.57,.92),tip],cold?"#b6acff":ice,"light",168);
      }
    }
    if(cold||k%3===1)return;
    const h=3.73+rand(k)*2.05;
    m.truss(at(-1.68,-2,-1.2),at(-1.68,h,-1.2),.062,zinc,203);
    for(let j=0;j<4;j++){
      const t=j*.25,v=t+.25;
      const f=(a,b)=>at(-1.68+a*1.71,h-.18-b*(1-.74*a)-.51*a*a,-1.2-.45*Math.sin(5*a));
      face([f(t,0),f(v,0),f(v,1),f(t,1)],j===1?"#ffdfaa":"#ef512e","stone",211);
    }
  }
  function gildedChapel(m,k){
    // Narrow pointed windows sit inside a recessed stone arch. Two mouldings
    // and the rose tracery share the same local profile.
    const {at,block,face,truss,turntable,rim}=m;
    const dream=track.index===7, steel=dream?"#8c709c":"#64698a";
    const hue=dream?["#ffafd5","#e8a7ff","#b3deff"]:["#91ccff","#bfbdff","#ffe3ad"];
    const tint=hue[k%3], h=9+rand(k)*7;
    turntable(0,0,8,[[-2,2.33],[.86,2.43,steel,"limestone"],[1.17,2.51,ochre],[1.52,1.88,sand,"limestone"],[2.4,1.88,steel,"limestone"],[2.64,2.16,ochre],[2.73,0,zinc]],334);
    const y=h-3.35;
    for(const d of sides){
      block(d*1.56,2.6,0,.55,y-1.96,1.66,zinc,"limestone",332);
      block(d*1.56,y-.11,0,.84,.43,1.91,ochre,"metal",271);
      line(m,[d*1.56,2.78,-.89],[d*1.56,y,-.89],.102,gold,216,"light");
      const arch=(t,w,z)=>at(d*(1.46*(1-t*t)+w),y+3.29*t,z);
      for(let i=0;i<5;i++){
        const t=i/5,v=(i+1)/5;
        face([arch(t,-.15,-.89),arch(t,.43,-.89),arch(v,.43,-.89),arch(v,-.15,-.89)],i%2?zinc:sand,"limestone",309);
        face([arch(t,-.15,-.89),arch(t,-.15,.91),arch(v,-.15,.91),arch(v,-.15,-.89)],steel,"limestone",258);
        face([arch(t,.04,-.94),arch(t,.16,-.94),arch(v,.16,-.94),arch(v,.04,-.94)],gold,"light",258);
      }
      const p=(x,n)=>at(d*x,2.65+(y-2.65)*n,-.36);
      face([p(.11,0),p(1.18,0),p(1.18,.66),p(.16,1)],steel,"metal",313);
      face([p(.24,.23),p(.94,.14),p(.78,.64),p(.27,.94)],tint,"light",294);
      line(m,[d*.69,2.75,-.44],[d*.42,y-.51,-.44],.08,ochre,215);
    }
    const med=(a,r)=>at(Math.cos(a)*r,y+.95+Math.sin(a)*r,-.29);
    rim(med,12,1.15,.126,ochre,235);
    for(let j=0;j<8;j++)face([med(0,0),med(TAU*j/8,.96),med(TAU*(j+.48)/8,.51)],hue[j%3],"light",241);
    line(m,[0,h-.22,0],[0,h+1.72,0],.093,ochre,228);
    face([at(0,h+.72),at(.41,h+1.32),at(0,h+2.27),at(-.41,h+1.32)],tint,"light",301);
    if(!dream)return;
    // Petal-shaped coloured-glass wings fan out beyond the stained glass.
    for(let i=0;i<4;i++){
      const u=i/4;
      const p=(a,b)=>at(1.8+a*(1.68+u*3.53),2.9+a*h*(1.15-u)+b,-.24+.94*u);
      face([p(0,0),p(.5,-.49),p(1,0),p(.58,.72)],hue[i%3],"crystal",264);
      m.truss(p(0,0),p(1,0),.073,gold,211,"light");
    }
  }
  function manifold(m,k){
    const {at,block,face,truss,turntable,beacon}=m;
    const warning=track.chapterTwo&&track.stage>=5?ice:"#ffac63";
    const shell=k%2?"#a6b0a9":"#d1caba",h=7+rand(k)*13;
    block(0,-4,0,6.1,4.65,6.34,iron,"limestone");
    turntable(.46,.3,8,[[.57,2.34],[1.54,2.43,night],[1.86,2.53,ochre],[h*.76,2.38,shell],
      [h*.8,2.42,"#a94f3a"],[h,2.38,shell],[h+.9,1.78,alloy],[h+1.3,.42,iron],[h+1.8,.42,alloy],[h+2,0,ochre]],390);
    const lead=k%2?"#af4435":"#d99d4b";
    for(let j=0;j<3;j++){
      const x=-1.86+.39*j,y=h+1.74+j*.34;
      line(m,[x,.58,-2.5],[x,y,-2.5],.151,j===0?lead:iron,250);
      line(m,[x,y,-2.5],[.46,y,-2.5],.124,alloy,248);
      truss(at(.46,y,-2.5),at(.46,h+1.74,.22),.097,alloy,203);
    }
    for(const sign of sides)truss(at(-2.4,.4,sign*.43),at(-2.4,h+1.1,sign*.43),.086,ochre,201);
    for(let n=1;n<h+1;n++)truss(at(-2.41,n,-.43),at(-2.41,n,.43),.055,ochre,129);
    for(let n=0;n<5;n++){
      const x=-2.71+n;
      face([at(x,.11,-3.19),at(x+.48,.11,-3.19),at(x+.95,.59,-3.19),at(x+.46,.59,-3.19)],warning,"light",132);
    }
    beacon(.48,h+2.69,-2.5,.2,"#ff692f",k);
  }
  function fragments(m,k){
    const {at,face,truss,block,beacon}=m;
    const fault=track.index===8;
    const dark=fault?"#2c1121":"#34394b",ash=fault?"#6b3547":"#746c63";
    const pulse=fault?"#ff3652":track.stage>=5?"#82f7ff":"#f9c084";
    const height=7+rand(k+57)*12;
    block(.2,-2,0,4.19,3.6,5.3,dark);
    for(let j=0;j<3;j++){
      const x=1.26*(j-1),h=height*(j===1?1:.58+rand(k*4+j)*.21);
      const lean=rand(k+j+7)*1.76;
      const p=(t,u=0,z=-1.1)=>at(x+.9*u+t*lean,t*h+1.4,z+j*.37);
      for(let i=0;i<=3;i++){
        const a=i*.25,b=a+.237;
        face([p(a),p(a,1),p(b,1),p(b)],j%2?dark:ash,"metal",315);
        face([p(a),p(a,0,1),p(b,0,1),p(b)],dark,"metal",315);
        face([p(b),p(b,1),p(b,1,1),p(b,0,1)],ash,"metal",169);
        face([p(b-.027,0,-1.14),p(b-.027,1,-1.14),p(b,1,-1.14),p(b,0,-1.14)],pulse,"light",291);
        if(i%2===0)truss(p(a,0,-1.18),p(b,1,-1.18),.064,pulse,189,"light");
      }
      for(let i=0;i<5;i++){
        const t=1+.62*rand(k+i+j*19),v=rand(k*37+i);
        face([p(t,v),p(t+.13,v-.28),p(t+.03,v+.51)],i%3===0?pulse:ash,i%3===0?"light":"metal",252);
      }
      beacon(x+lean+.04,h+1.41,-1.21+j*.37,.16,pulse,k+j);
    }
  }
  // step, lateral offset, footprint, facing, model
  const detailPlan=[
    [19,18.28,2.07,.09,streetMarket],
    [23,21.14,4.92,.14,orchard],
    [43,22.58,5.48,.25,moonBell],
    [19,21.88,5.5,.08,glacierGarden],
    null,
    null,
    [39,22.26,4.64,.44,manifold],
    [36,23.24,7.55,.71,gildedChapel],
    [27,20.39,4.45,.43,fragments]
  ];
  const second=[1,1,3,6,3,6,8];
  function details(distance,id,end){
    const [period,offset,radius,tilt,build]=detailPlan[id];
    if(id===3 && !track.chapterTwo || track.chapterTwo && (track.stage===3||track.stage===4))tramway(distance,end);
    let cache=reliefs.get(track);
    if(!cache){cache=new Map();reliefs.set(track,cache);}
    const reduced=resolutionLevel>=3;
    const limit=Math.min(end,distance+(reduced?183:304));
    const near=Math.max(0,Math.floor((distance-78)/period));
    for(let n=near;n*period<limit;n++){
      if(!cache.has(n)){
        if(cache.size>=30)cache.delete(cache.keys().next().value);
        cache.set(n,null);
        const k=n*71+id*19;
        const sign=(n+(rand(k+81)<.18?1:0))%2?1:-1;
        const s=period*(n+.25+rand(k+18)*.48);
        if(s>end||forkAt(track,s,80))continue;
        if(id===5&&track.halls.some(a=>s>a.start-10&&s<a.end+10))continue;
        if(!track.chapterTwo && (id===6||id===8)&&Math.abs((s-39+52)%104-52)<12)continue;
        if(id===0&&Math.abs((s+(sign>0?12:25)+15)%30-15)<3.5)continue;
        if(id===1&&!track.chapterTwo&&Math.abs((s-62+64.5)%129-64.5)<11)continue;
        if(track.chapterTwo&&Math.abs((s+37)%83-41)<16)continue;
        const farm=id===1&&n%6===2;
        const wreck=track.chapterTwo&&track.stage<2&&n%4===1;
        const buildHere=farm?reservoir:wreck?fragments:build;
        const off=farm?29.6:wreck?24.9:offset+rand(k-1)*(id===0||id===5?.29:1.25);
        const p=terrainPoint(s,sign*off);
        const r=farm?6:radius;
        if(!clearOfRoad(p,r))continue;
        if(!track.chapterTwo&&id<4&&id!==0&&nearSceneryPlot(p,id===3?.6:r*.74,true))continue;
        const mesh=model(p,sign,tilt+rand(k+62)*.13);
        buildHere(mesh,k);
        cache.set(n,mesh);
      }
      const m=cache.get(n);
      if(!m)continue;
      const e=view(m.o),d=Math.max(0,e.z);
      if(e.z< -12||Math.abs(e.x)>(d+13)*width/(2*focal)+12)continue;
      const depth=d*(reduced?1.99:1.22);
      if(m.move)m.move(sceneTime);
      if(m.trees)for(const [p,w,h,c] of m.trees)if(h>4||d<128)placeTree(p,w,h,c);
      for(const [v,t,kind,lod] of m.faces)if(depth<lod)polygon(v,t,1,kind);
      for(const [a,b,c,f,t,phase] of m.lights)if(depth<216&&Math.sin(sceneTime*2+phase)>.23)polygon([a,b,c,f],t,1,"light");
    }
  }

  // High glacier trams. Each line is a pair of parabolic ropes; the cabins
  // coast to a stop at the sheaves and hang vertically even over the sag.
  const liftCaches=new WeakMap();
  function lift(s,k){
    if(forkAt(track,s,65))return null;
    if(track.features.some(f=>s>f.start-65&&s<f.start+f.span+70))return null;
    if(Math.abs(point(s-14).h-point(s+14).h)>.12)return null;
    const o=point(s),m=model(o,1,.21*(k%2?-1:1)),{at,block,face,truss,beacon}=m;
    // Include both the full rope sag and the hanging cabin.
    const span=19.9;
    const h=crossingRise(o,o.h+.21*(k%2?-1:1),22,5,23.3+rand(k+2)*3.7,18);
    const paint=track.stage===3?"#bb6a34":"#cd4a19";
    for(const sign of sides){
      const x=sign*span;
      if(!clearOfRoad(at(x,0),3.24))return null;
      block(x,-6,0,3.33,8.31,4.19,alloy,"limestone");
      for(const y of [2,4.2,6.4])block(x,y,0,2.31,1.34,2.42,paint,"metal",257);
      for(const d of sides){
        const r=t=>x+d*(1.27-.79*t);
        const rib=t=>[r(t),2+t*(h-1),-.56];
        line(m,rib(0),rib(1),.17,iron,458);
        truss(at(r(0),2,.56),at(r(1),h+1,.56),.17,iron,320);
        for(let n=0;n<6;n++){
          const a=n/6,b=a+1/6;
          line(m,rib(a),[2*x-r(b),2+b*(h-1),-.56],.089,alloy,234);
        }
        block(x,h-.11,d*2.52,1.73,.93,1.13,paint);
        truss(at(x,h+.48,d*2.47),at(x,h+1.5,0),.143,zinc,322);
      }
      block(x,h-.81,0,1.3,.66,6.18,iron);
      beacon(x,h+1.74,0,.16,"#ff5940",k);
      block(x-sign*1.35,h-1.46,0,1.13,.71,5.4,alloy,"metal",204);
    }
    const level=t=>h-2.71*(1-t*t);
    const cabs=[];
    for(const sign of sides){
      const z=sign*2.49;
      for(let j=0;j<9;j++){
        const a=j*2/9-1,b=a+2/9;
        line(m,[a*span,level(a),z],[b*span,level(b),z],.065,night,471);
        line(m,[a*span,level(a)+.41,z],[b*span,level(b)+.41,z],.042,iron,233);
      }
      const cabin=model(o,1,.21*(k%2?-1:1));
      const make=(y,w,t,d,tint,type,end)=>cabin.block(0,y,z,w,t,d,tint,type,end);
      make(-2.7,.19,2.66,.29,iron);
      make(-.41,1.35,.49,.41,night);
      make(-5.97,4.38,1.03,2.91,paint);
      make(-4.95,4.23,1.79,2.76,"#213f57","facade");
      make(-3.21,4.51,.36,3,track.stage===3?iron:"#eae6df");
      make(-5.07,4.42,.11,2.98,gold,"light",216);
      for(const offset of [-1.95,-.69,.69,1.95])cabin.truss(cabin.at(offset,-5,z-1.41),cabin.at(offset,-3.12,z-1.41),.064,zinc,208);
      const vertices=new Set();
      for(const face of cabin.faces){
        m.faces.push(face);
        for(const p of face[0])vertices.add(p);
      }
      cabs.push([sign,Array.from(vertices,p=>[p,p.x,p.y,p.z])]);
    }
    const c=Math.cos(m.o.h+.21*(k%2?-1:1)),q=Math.sin(m.o.h+.21*(k%2?-1:1));
    m.move=time=>{
      const u=.76*Math.sin(time*.24+k*2.71);
      for(const [sign,points] of cabs){
        const dx=sign*span*u*c,dz=-sign*span*u*q,dy=level(u);
        for(const [p,x,y,z] of points){p.x=x+dx;p.y=y+dy;p.z=z+dz;}
      }
    };
    return m;
  }
  function tramway(distance,end){
    let cache=liftCaches.get(track);
    if(!cache){cache=new Map();liftCaches.set(track,cache);}
    const step=494;
    for(let k=Math.max(0,Math.floor((distance-250)/step));k*step+221<Math.min(end,distance+461);k++){
      if(!cache.has(k)){
        if(cache.size===5)cache.delete(cache.keys().next().value);
        const s=k*step+221;
        cache.set(k,lift(s,k)||lift(s-89,k)||lift(s+63,k));
      }
      const cab=cache.get(k);
      if(!cab)continue;
      const p=view(cab.o);
      if(p.z< -23||Math.abs(p.x)>(p.z+25)*width/(2*focal)+32)continue;
      cab.move(sceneTime);
      for(const [v,t,kind,lod] of cab.faces)if(p.z<lod)polygon(v,t,1,kind);
      for(const [a,b,c,d,t,phase] of cab.lights)if(p.z<233&&Math.sin(phase+sceneTime*3)>.2)polygon([a,b,c,d],t,1,"light");
    }
  }

  // station step, first station, outward offset, footprint, angle, visible range
  const setup=[
    [60,36,20.94,4.88,.0,310,concourse],
    [129,62,27,5.7,.44,367,smallFarm],
    [82,46,23.9,5.3,.59,302,shell],
    [107,50,26,5.5,.39,360,station],
    [66,40,17.82,.97,0,196,marker],
    [219,47,20.77,4.5,.66,348,star],
    [137,79,49,13.3,.77,568,antenna],
    [79,48,26.04,7.15,.66,389,astrolabe],
    [80,64,21.65,5.1,.51,449,obelisk]
  ];
  function place(k,id,station,settings){
    const [,,offset,radius,turn,,build]=settings;
    const sign=id===7||id===6?(k%2?-1:1):(k%2?1:-1);
    for(const d of [0,11,-8,21]){
      const s=station+d;
      if(id===4 && Math.abs((s+48)%96-48)<4)continue;
      if(forkAt(track,s,80))return null;
      if(id===5&&track.halls.some(v=>s>v.start-11&&s<v.end+11))return null;
      if(id===6 && (Math.abs((s+(sign<0?48:0)+48)%96-48)<21 || Math.abs((s-39+52)%104-52)<19))continue;
      if(id===8 && Math.abs((s-39+52)%104-52)<14)continue;
      if(id===0 && Math.abs((s+12)%24-12)<5.6)continue;
      if(id===7 && Math.abs((s-76+56)%112-56)<24)continue;
      if(Math.abs(point(s-10).h-point(s+10).h)>.20)continue;
      const o=(id===4 || id===5)?point(s,offset*sign,0,0):terrainPoint(s,offset*sign);
      if(!clearOfRoad(o,radius))continue;
      if(id<4 && nearSceneryPlot(o,radius*.8,true))continue;
      const mesh=model(o,sign,turn);
      build(mesh,k);
      return mesh;
    }
    return null;
  }
  return function setPieces(distance){
    if(simpleGraphics || !depthRenderer || distance<0 || run?.memory)return;
    if(track.chapterTwo){
      details(distance,second[track.stage],track.length-86);
      return;
    }
    if(!setup[track.index])return;
    const id=track.index,settings=setup[id],[period,first,,,,range]=settings;
    const end=id===4?track.cloudClimb-200:id===6?track.ascentStart-240:id===5?Math.min(track.length-660,run?.core?.start??Infinity):
      id===8?track.points.length-244:track.length-(id===2?440:272);
    if(distance>end)return;
    if(id===1)harvestFarms(distance,end);
    if(detailPlan[id])details(distance,id,end);
    let cache=caches.get(track);
    if(!cache){cache=new Map();caches.set(track,cache);}
    const near=Math.max(0,Math.floor((distance-first-100)/period));
    for(let k=near;k*period+first<Math.min(end,distance+range);k++){
      if(!cache.has(k)){
        if(cache.size>=14)cache.delete(cache.keys().next().value);
        cache.set(k,place(k,id,k*period+first,settings));
      }
      const m=cache.get(k);
      if(!m)continue;
      const eye=view(m.o);
      if(eye.z< -24 || Math.abs(eye.x)>(eye.z+25)*width/(2*focal)+26)continue;
      // Prefer nearby silhouettes to subpixel struts on the horizon.
      const depth=Math.max(0,eye.z)*(resolutionLevel>=3 ? 1.57 : 1.26);
      for(const [v,t,kind,limit] of m.faces)if(depth<limit)polygon(v,t,1,kind);
      for(const [a,b,c,d,t,phase] of m.lights)if(depth<310 && Math.sin(phase+sceneTime*3)>.2)polygon([a,b,c,d],t,1,"light");
    }
  };
})();
