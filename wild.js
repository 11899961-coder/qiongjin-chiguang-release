"use strict";

// Track-space meshes share the renderer's material batches and shadow pass.
// Plot records belong to one route only; rebuilding the short race changes
// neither the original route's geometry nor the placement of its details.
(() => {
  const oldScenery=scenery, oldRoadside=roadside, oldFish=oceanFish, oldRidge=drawRidge;
  const tau=Math.PI*2, rand=k=>hash(k)%1;
  // Bound retained geometry even when the player completes several long
  // tracks in sequence. The course itself keeps its much lighter anchors.
  const cache=new Map();
  function frame(o,yaw=o.h){
    const c=Math.cos(yaw),s=Math.sin(yaw);
    return (x,y,z=0)=>({x:o.x+c*x+s*z,y:o.y+y,z:o.z+c*z-s*x,h:yaw});
  }
  function mesh(root,make) {
    let item=cache.get(root);
    if(item)return item;
    const faces=[];
    const face=(v,col,kind="stone",range=1600)=>faces.push({v,col,kind,range});
    // Axial profiles have true depth. Share ring vertices across neighbours.
    const lathe=(at,n,levels,range=1600,phi=0)=>{
      let prior;
      for(const [y,r,col,kind] of levels){
        const ring=Array.from({length:n},(_,i)=>at(r*Math.cos(phi+i*tau/n),y,r*Math.sin(phi+i*tau/n)));
        if(prior)for(let i=0;i<n;i++){
          const j=(i+1)%n;
          face(r===0?[prior[i],prior[j],ring[i]]:[prior[i],prior[j],ring[j],ring[i]],col,kind,range);
        }
        prior=ring;
      }
    };
    const drawExtras=make(face,lathe);
    item=(depth)=>{
      const d=simpleGraphics ? Math.max(310,depth) : resolutionLevel>=3 ? depth*1.28 : depth;
      for(const f of faces)if(d<f.range)polygon(f.v,f.col,1,f.kind);
      if(drawExtras)drawExtras(d);
    };
    if(cache.size===152)cache.delete(cache.keys().next().value);
    cache.set(root,item);
    return item;
  }

  // Gabled farmsteads sit on a stone plinth. The timber fascia overhangs
  // the stone walls and the chimney intersects the descending roof plane.
  function lodge(plot,side,seed,depth){
    const p=plot.p,at=frame(p,p.h+side*.28);
    mesh(p,face=>{
      const ridge=9.6+rand(seed)*2.9,eave=ridge-3.25;
      const slate=plot.r>.57?"#444c52":"#9d4c32";
      const wall=plot.q>.46?"#e3ca9b":"#c7bda9";
      for(const sign of [-1,1]){
        const end=(x,y,z=4.15)=>at(x,y,sign*z);
        const front=(x,y,z=3.49)=>at(sign*z,y,x);
        for(const pane of [end,front]){
          const h=pane===end?3.49:4.15;
          const r=pane===end?4.15:3.49;
          const belt=(w,y0,y1,z,col,kind="limestone",reach=520)=>face(
            [pane(-w,y0,z),pane(w,y0,z),pane(w,y1,z),pane(-w,y1,z)],col,kind,reach);
          belt(h,-9,.65,r,"#6e6559","rock");
          belt(h,.65,eave,r,wall);
          belt(h,.63,.92,r+.04,"#7e4a36","stone",164);
          belt(h,eave-.28,eave,r+.08,"#734c38","stone",173);
          for(const x of [-1.65,1.65]){
            const window=(w,y0,y1,z,col,kind="stone")=>face([pane(x-w,y0,z),pane(x+w,y0,z),pane(x+w,y1,z),pane(x-w,y1,z)],col,kind,171);
            window(.86,2.8,5.3,r+.02,"#664737");
            window(.66,3,5.15,r+.06,sign>0?"#4d6869":"#edb46b",sign>0?"metal":"light");
            window(.052,3,5.15,r+.1,"#f8e2b8");
            window(.69,4.58,4.67,r+.1,"#f8e2b8");
          }
        }
        face([end(-3.49,eave),end(3.49,eave),end(0,ridge)],wall,"limestone");
        face([front(-4.51,eave-.16,3.91),front(4.51,eave-.16,3.91),at(0,ridge+.11,4.51),at(0,ridge+.11,-4.51)],slate,"stone");
        face([front(-4.51,eave-.25,3.91),front(4.51,eave-.25,3.91),front(4.51,eave,3.91),front(-4.51,eave,3.91)],"#613827");
      }
      return d=>{
        if(d<247)solid(at(1.48,eave,-1.73),1.03,1.08,4.18,Array(5).fill("#97694d"),0,"limestone");
      };
    })(depth);
  }

  // Whitewashed mill with a timber gallery, dormers, brass trim and
  // four canvas sails. Their spindle is tilted away from the balcony.
  function mill(plot,side,seed,depth){
    const origin=plot.p;
    const at=frame(origin,origin.h+side*.39);
    mesh(origin,(face,lathe)=>{
      const roof=rand(seed+41)>.55?"#435568":"#823d2b";
      lathe(at,12,[[-10,5.1],[2,5,"#918579","rock"],[2.4,4.8,"#bc9373","limestone"],
        [9.2,3.83,"#e1d0b2","limestone"],[9.55,4.07,"#89634c"],[10.1,4,"#75604b"],
        [18.7,2.95,"#e9d7bc","limestone"],[19,3.35,"#453c38"],[19.5,3.43,roof,"metal"],
        [21.8,2.02,roof,"metal"],[22.3,0,"#a3634a","metal"]]);
      lathe(at,12,[[9.7,4.14],[10.3,5.4,"#62423a"],[10.5,5.4,"#d6ac83"],[10.5,3.7,"#7f5c48"]],225);
      const edge=(f,y,r)=>at(Math.cos(tau*f)*r,y,Math.sin(tau*f)*r);
      for(let i=0;i<12;i++){
        const f=i/12,g=(i+1)/12;
        face([edge(f,10.5,5.3),edge(f+.004,10.5,5.3),edge(f+.004,11.51,5.3),edge(f,11.51,5.3)],"#653927","stone",154);
        face([edge(f,11.4,5.3),edge(g,11.4,5.3),edge(g,11.57,5.3),edge(f,11.57,5.3)],"#f3e2bb","stone",176);
        if(i%2===0)for(const y of [5.8,13.05]){
          const r=y<8 ? 4.43:3.66;
          face([edge(f+.02,y,r),edge(g-.02,y,r),edge(g-.02,y+1.72,r-.18),edge(f+.02,y+1.72,r-.18)],"#303b40","metal",200);
          face([edge(f+.026,y+.23,r+.04),edge(g-.026,y+.23,r+.04),edge(g-.026,y+1.47,r-.1),edge(f+.026,y+1.47,r-.1)],"#ffc684","light",150);
        }
      }
      return d=>{
        const phase=seed+sceneTime*(.47+.16*rand(seed+4));
        for(let i=0;i<4;i++){
          const dx=Math.cos(phase+i*tau*.25),dy=Math.sin(phase+i*tau*.25);
          const node=(r,w,bulge=0)=>at(dx*r-dy*w,18.18+dy*r+dx*w,-5.13-.09*(dy*r+dx*w)-bulge);
          polygon([node(0,-.28),node(11.18,-.15),node(11.18,.13),node(0,.29)],"#553b29");
          polygon([node(2.25,.08),node(11.14,.06),node(11.14,2.04,.19),node(2.25,1.26,.22)],"#ead6a7",1,"limestone");
          polygon([node(10.45,.06,.02),node(11.15,.06,.02),node(11.15,2.04,.22),node(10.45,1.98,.22)],roof,1,"metal");
          if(d<185)for(let n=0;n<6;n++){
            const r=2.5+n*1.4,w=1.10+r*.086;
            polygon([node(r,0,.07),node(r+.105,0,.07),node(r+.105,w,.27),node(r,w,.27)],"#7f5d43");
          }
        }
        solid(at(0,17.56,-3.12),1.26,4.87,1.21,["#d8ac71","#a06b45","#874734","#be874a","#dfa562"],0,"metal");
      };
    })(depth);
  }

  function meadow(plot,side,seed,depth){
    const o=plot.p;
    mesh(o,()=>{
      const roots=[];
      const grove=rand(seed*11)>.6;
      const tint=grove?"#ffdfa1":plot.r>.52?"#ebf0bf":"#cedaae";
      for(let i=0;i<4;i++){
        const n=seed*7+i, a=i*2.37, r=i?plot.radius*.68:0;
        const x=Math.cos(a)*r,z=Math.sin(a)*r;
        const base=terrainPoint(plot.at+z,plot.offset+x);
        base.y-=.4;
        const h=i ? 2.4+rand(n)*5:11+plot.q*8;
        const w=i ? h*.76:Math.min(h*.86,plot.radius*2);
        roots.push({base,w,h,reach:i?125:500});
      }
      return d=>{
        for(const {base,w,h,reach} of roots)if(d<reach)placeTree(base,w,h,tint);
      };
    })(depth);
  }

  // A scalloped kelp shelf with living coral fans and annular polyps.
  function reef(plot,side,seed,depth){
    const o=plot.p,at=frame(o,o.h+side*.38);
    mesh(o,(face,lathe)=>{
      const r=plot.radius*.79,h=5.2+plot.q*8;
      const cols=["#215163","#2d6371","#4c8887","#408d88","#67b69f"];
      let prev;
      for(let k=0;k<=5;k++){
        const rim=Array.from({length:9},(_,j)=>{
          const a=tau*j/9;
          const radial=r*[1,.92,.65,.81,.48,.36][k]*(.72+.27*rand(seed+j*23)+.08*Math.sin(j+k));
          return at(radial*Math.cos(a),k? h*(k*.18+.1*rand(seed+j*39+k)):-7,radial*Math.sin(a));
        });
        if(prev)for(let j=0;j<9;j++){
          const n=(j+1)%9;
          face([prev[j],prev[n],rim[n],rim[j]],cols[k-1],"rock");
        }
        prev=rim;
      }
      face(prev,"#5eaea6","rock");
      const shade=rand(seed+4)>.42?"#fa6a57":"#bf5894";
      for(let j=0;j<3;j++){
        const yaw=o.h+side*(.12+j*.79),c=frame(at((j-1)*r*.255,h*.71,j-1),yaw);
        const height=(j===1 ? 6.8 : 4.1)+rand(seed+52+j)*4;
        // Fan grows from a common root, bifurcating at each node.
        function limb(x,y,a,len,w,n){
          const endX=x+Math.sin(a)*len,endY=y+Math.cos(a)*len;
          const t=w*.57;
          const f=(x,y,v)=>c(x+Math.cos(a)*v,y-Math.sin(a)*v,.28*Math.sin(.67*y+j));
          face([f(x,y,-w),f(x,y,w),f(endX,endY,t),f(endX,endY,-t)],n===0?"#ffaf82":shade,n?"limestone":"light",n ? 200:121);
          if(n)for(const dir of [-1,1])limb(endX,endY,a*.86+dir*(.29+.59*rand(seed*3+x+y+j+dir)),len*.75,t,n-1);
        }
        limb(0,0,(j-1)*.47,height*.38,.57,3);
      }
      for(let j=0;j<4;j++){
        const p=frame(at((j-1.5)*1.4,h*.38,-r*.36),o.h);
        const y=1.55+rand(j+seed)*3.2;
        lathe(p,5,[[-1,.34],[y,.77,"#d46e4c","limestone"],[y+.18,.85,"#ffd98d","light"],[y+.18,.57,"#ff9859","light"],[y-.64,.29,"#703d4f"]],93);
      }
    })(depth);
  }

  function marineBeacon(plot,side,seed,depth){
    const o=plot.p,at=frame(o,o.h+side*.41);
    mesh(o,(face,lathe)=>{
      lathe(at,10,[[-12,6.8],[4,6.25,"#385865","rock"],[5.3,5.77,"#cf9956","metal"],
        [5.68,5.8,"#79f2e7","light"],[6.1,5.45,"#5f888b","limestone"],
        [14,3.7,"#7c9894","limestone"],[14.64,5.36,"#ddab69","metal"],
        [15.55,5.2,"#6e9898","metal"],[16,4.76,"#7afeed","light"],
        [21,4.59,"#245e74","metal"],[21.8,5.08,"#ecc08d","metal"],
        [25,3.31,"#409995","metal"],[26.1,1.49,"#408e8b","metal"],[28,0,"#a0fff4","light"]]);
      for(let i=0;i<10;i++){
        const a=i*tau/10,edge=(angle,y,r)=>at(Math.cos(angle)*r,y,Math.sin(angle)*r);
        face([edge(a-.09,4,6.15),edge(a+.09,4,6.15),edge(a+.048,14.6,4.4),edge(a-.048,14.6,4.4)],"#d6ba91","metal",272);
        face([edge(a-.048,16,4.84),edge(a+.048,16,4.84),edge(a+.048,21.7,4.8),edge(a-.048,21.7,4.8)],"#cfad7b","metal",202);
        face([edge(a+.14,17.4,4.88),edge(a+.49,17.4,4.88),edge(a+.49,20,4.81),edge(a+.14,20,4.81)],"#8dffe7","light",234);
      }
    })(depth);
  }

  // Stratified blue ice. A wind-cut cornice overhangs the deep melt
  // fissures; build the smaller buttresses and hanging icicles only once.
  function seracs(plot,side,seed,depth){
    const o=plot.p,at=frame(o);
    mesh(o,face=>{
      const r=plot.radius*.86;
      const h=15+plot.q*29+plot.band*16;
      const layers=[-.1,.18,.54,.58,.82,.93,1];
      const tones=["#487997","#639fc1","#376d93","#95cbe0","#82b0c8","#daedf7"];
      const count=9;
      const node=(j,k)=>{
        const a=j*tau/count;
        const f=layers[k];
        const rho=r*[1,.98,.84,.74,.63,.58,.66][k]*(.77+.21*rand(seed+j*19));
        const y=k? h*(f+Math.sin(a+seed)*.13+rand(j*41+seed)*.115):-14;
        return at(rho*Math.cos(a)+side*f*r*.19,y,rho*Math.sin(a)+r*.15*f);
      };
      let before;
      const cap=at(r*side*.12,h*1.11,r*.1);
      for(let k=0;k<layers.length;k++){
        const ring=Array.from({length:count},(_,j)=>node(j,k));
        if(k)for(let j=0;j<count;j++){
          const n=(j+1)%count;
          const a=before[j],b=before[n],c=ring[n],d=ring[j];
          const shade=rand(seed+41*j)>.8&&k<5?"#366989":tones[k-1];
          face([a,b,c,d],shade,k===6?"snow":"crystal");
          if(k===6){
            face([d,c,cap],"#e2f0fa","snow");
            for(let i=0;i<3;i++){
              const t=.11+i*.29;
              const icicle=(u,y)=>({x:mix(c.x,d.x,u),y:mix(c.y,d.y,u)-y,z:mix(c.z,d.z,u)});
              face([icicle(t,0),icicle(t+.13,0),icicle(t+.08,1.4+rand(i+j*7+seed)*5)],"#c1eafc","crystal",146);
            }
          }
        }
        before=ring;
      }
      for(let i=0;i<4;i++){
        const a=i*tau/4+seed;
        const x=Math.cos(a)*r*.67,z=Math.sin(a)*r*.67;
        const top=h*(.33+.54*rand(seed+i*7));
        const p=at(x*1.18,top,z*1.22);
        const ring=Array.from({length:5},(_,j)=>at(x+r*.36*Math.cos(j*tau/5),-8,z+r*.36*Math.sin(j*tau/5)));
        for(let j=0;j<5;j++)face([ring[j],ring[(j+1)%5],p],j%2?"#649bbd":"#b8e1ea","crystal",210);
      }
    })(depth);
  }

  // The crest of a mountain is a broken spine, not a single radial peak.
  // Snow settles on shelves, exposing veins of darker rock on the steep faces.
  drawRidge=function(ridge,radius,seed,ice,near){
    if(!ice || !depthRenderer || simpleGraphics || track.chapterTwo)return oldRidge(ridge,radius,seed,ice,near);
    const at=frame(ridge,rand(seed*5)*tau);
    mesh(ridge,face=>{
      const n=10,high=1.01+rand(seed+8)*.56;
      const silhouette=Array.from({length:n+1},(_,j)=>{
        const u=j/n;
        const spine=.22+.66*(1-Math.pow(Math.abs(2*u-1),1.3))+.21*rand(seed+j*7)+.085*Math.cos(13*u+seed);
        return {x:(2*u-1)*.76,y:high*spine,z:(rand(seed+23*j)-.54)*.15};
      });
      for(const sign of [-1,1]){
        let prev;
        for(let k=0;k<5;k++){
          const row=silhouette.map((p,j)=>{
            const t=k/4;
            const toe=Math.sqrt(Math.max(0,1-p.x*p.x));
            const cliff=rand(seed+j*117+sign*35);
            const rim=(1-t)*toe*(.68+.27*cliff);
            const x=p.x+(t-1)*.08*Math.cos(j*2.79);
            const z=p.z*t+sign*rim;
            const y=t===0?-.04:t*p.y+Math.sin(t*Math.PI)*(.11*Math.sin(j*2.85+seed)+.2*cliff-.2);
            return at(x*radius,y*radius,z*radius);
          });
          if(k)for(let j=0;j<n;j++){
            const a=prev[j],b=prev[j+1],c=row[j+1],d=row[j];
            const iceFace=(p,q,r,seed)=>{
              const exposure=(r.y-p.y)/Math.max(1,Math.hypot(p.x-r.x,p.z-r.z));
              const snow=exposure<1.24||k===4&&rand(seed)>.43||k===1;
              const col=snow?(k===1?"#95b5c5":k===4?"#edf3f6":"#ccdeea"):rand(seed)>.5?"#53677d":"#6f8197";
              face([p,q,r],col,snow?"snow":"rock");
            };
            iceFace(a,b,d,seed+j*23+k*11);
            iceFace(b,d,c,seed+j*17+k*13);
          }
          for(const j of [0,n])if(k){
            const q=at(silhouette[j].x*radius,-.09*radius,0);
            face([prev[j],q,row[j]],k>2?"#8295a8":"#667988","rock");
          }
          prev=row;
        }
      }
    })(view(ridge).z);
  };

  // Replace the repeated block props with biome-specific sockets.
  scenery=function(s,side){
    const id=track.index;
    if(!depthRenderer || id<1 || id>3 || track.chapterTwo || simpleGraphics)return oldScenery(s,side);
    const plot=sceneryPlots().get(s+":"+side);
    if(!plot)return;
    const p=plot.p,eye=view(p);
    const span=plot.radius+23;
    if(eye.z<-span || Math.abs(eye.x)>Math.max(0,eye.z+span)*width/(2*focal)+span)return;
    const seed=s*13+side*173;
    if(id===1){
      if((plot.landmark||s%288===0&&side===1)&&clearOfRoad(p,12.8))mill(plot,side,seed,eye.z);
      else if(plot.landmark||s%144===0)lodge(plot,side,seed,eye.z);
      else meadow(plot,side,seed,eye.z);
    }else if(id===2){
      if(plot.landmark)marineBeacon(plot,side,seed,eye.z);
      else reef(plot,side,seed,eye.z);
    }else seracs(plot,side,seed,eye.z);
  };

  roadside=function(s,side){
    if(!depthRenderer||track.chapterTwo||simpleGraphics||track.index<1||track.index>3)return oldRoadside(s,side);
    // The meadow already has continuous timber rails. The ice route has
    // orange survey stakes. Reserve the margins for these silhouettes.
    if(track.index!==2)return;
    const p=point(s,side*18.47);
    if(!clearOfRoad(p,1.5))return;
    const eye=view(p);
    if(eye.z<0||eye.z>206||Math.abs(eye.x)>eye.z*width/(2*focal)+6)return;
    const foot=["#406278","#294654","#274755","#2a5056","#6ca8a1"];
    solid(p,.78,.82,1.47,foot,-.2,"metal");
    solid(p,.57,.59,1.16,Array(5).fill("#abf9eb"),1.27,"light");
    solid(p,.97,.98,.26,foot,2.43,"metal");
  };

  oceanFish=function(p,dx,dz,size,pearl){
    const eye=view(p);
    if(eye.z<.5||Math.abs(eye.x)>eye.z*width/(2*focal)+4||Math.abs(eye.y)>eye.z*height/(2*focal)+6)return;
    if(!depthRenderer||simpleGraphics||eye.z>114||resolutionLevel>=4)return oldFish(p,dx,dz,size,pearl);
    const speed=Math.hypot(dx,dz)||1;
    dx/=speed;dz/=speed;
    const wave=Math.sin(sceneTime*7+p.x*.17);
    const v=(f,y,w)=>({x:p.x+size*(dx*f+dz*w),z:p.z+size*(dz*f-dx*w),y:p.y+y*size});
    const nose=v(.79,.025,0),tail=v(-.62,0,wave*.13),fluke=v(-.81,-.015,wave*.33);
    const crest=v(.07,.25,0),belly=v(.035,-.22,0);
    for(const side of [-1,1]){
      const cheek=v(.12,.015,.162*side);
      polygon([nose,cheek,tail,crest],pearl?"#f8aedb":"#55a8b4",1,"metal");
      polygon([nose,cheek,tail,belly],"#aeece6",1,"metal");
      polygon([v(.53,.03,.076*side),v(-.49,.03,.05*side+wave*.10),v(.08,.111,.172*side)],pearl?"#ffe4fa":"#8dfff8",1,"light");
      polygon([tail,v(-1.08,.26*side,wave*.42),fluke],pearl?"#ff9db6":"#6fdaca",1,"light");
    }
  };

  // Full-size highland turbines. A blade's airfoil twists toward the tip;
  // the two rows of paint bands follow this local chord.
  const originalFarm=windFarm;
  windFarm=function(distance=0){
    if(!depthRenderer||simpleGraphics||track.chapterTwo)return originalFarm(distance);
    if(distance>track.length-480)return;
    const groups=track.highlandMasts??=new Map();
    const pitch=462;
    for(let j=Math.max(0,Math.floor((distance-544)/pitch));j*pitch<distance+1120;j++){
      if(!groups.has(j)){
        const units=[];
        const side=rand(j*53+2)>.5?1:-1;
        for(let i=0;i<5;i++){
          const seed=j*277+i*107;
          const s=j*pitch+115+i*77+20*rand(seed+17);
          if(s>track.length-490)break;
          const o=point(s,(i===3?-side:side)*(86+79*rand(seed+91)),0,0);
          o.y=landSurface-1;
          const h=92+29*rand(seed*13);
          const R=h*.44;
          if(!clearOfRoad(o,R+4)||forkAt(track,s,80))continue;
          const at=frame(o,o.h+(rand(j*91)-.5)*.82);
          units.push({o,at,h,R,seed});
        }
        groups.set(j,units);
      }
      for(const {o,at,h,R,seed} of groups.get(j)){
        const eye=view(o);
        if(eye.z< -R||eye.z>1110||Math.abs(eye.x)>(eye.z+R)*width/(2*focal)+R+4)continue;
        if(eye.z>438){
          const rim=(i,y,r)=>at(r*Math.cos(i*tau/5),y,r*Math.sin(i*tau/5));
          for(let i=0;i<5;i++)polygon([rim(i,0,4.65),rim(i+1,0,4.65),rim(i+1,h,1.83),rim(i,h,1.83)],"#d0d0bf",1,"metal");
          solid(at(0,h-2,0),4.4,15,4.4,Array(5).fill("#d0cec0"),0,"metal");
        }else mesh(o,(face,lathe)=>{
          lathe(at,8,[[-7,6.4],[3.2,6.2,"#848577","stone"],[3.4,4.8,"#afb3ac","limestone"],
            [h*.41,3.14,"#c6cbc9","metal"],[h*.435,3.07,"#db6444","metal"],[h,1.72,"#dbe1de","metal"]]);
          const axis=(u,v,w)=>at(u,h+w,v);
          lathe(axis,8,[[-8.83,.42],[-8,2.25,"#e5e0d0","metal"],[-5.6,2.32,"#ebd9c1","metal"],
            [-5.36,2.3,"#c55a47","metal"],[-4.8,2.16,"#5d5852","metal"],[6.43,2.63,"#d0cec0","metal"],
            [6.98,0,"#9b9b93","metal"]]);
          face([at(-.35,h+2,1),at(.35,h+2,1),at(.35,h+3.18,1),at(-.35,h+3.18,1)],"#ff4a39","light",550);
        })(eye.z);
        const phase=seed+sceneTime*42/h;
        for(let i=0;i<3;i++){
          const theta=phase+i*tau/3,dy=Math.sin(theta),dx=Math.cos(theta);
          const sec=(r,w,axis=0)=>at(dx*r*R-dy*w,h+dy*r*R+dx*w,-6.7+axis-r*1.6);
          const a=sec(.02,1.03),b=sec(.02,-1.04),c=sec(.19,2.16,-.7),d=sec(.19,-1.47,.63);
          const e=sec(.83,.87,-.12),f=sec(.83,-.77,.15);
          polygon([a,b,d,c],"#cbc9bd",1,"metal");
          polygon([c,d,f,e],"#edece3",1,"metal");
          polygon([e,f,sec(1,-.04),sec(1,.49)],"#ca5638",1,"metal");
          if(eye.z<470){
            polygon([c,d,sec(.19,-1.44,.11)],"#b4afa6",1,"metal");
            polygon([c,e,sec(.83,.73,-.25),sec(.19,1.32,-1.31)],"#fbfaf5",1,"metal");
            polygon([sec(.65,1.19,-.26),sec(.65,-1,.11),sec(.7,-.98,.1),sec(.7,1.11,-.25)],"#be4532",1,"metal");
          }
        }
      }
    }
  };
})();
