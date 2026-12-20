"use strict";

const dreamStars=typeof Image==="function" ? new Image() : null;
if(dreamStars) dreamStars.src="dream-stars.png";
let chapterTwo;
const sound=typeof raceSound==="undefined" ? null : raceSound;

const el = id => document.getElementById(id);
const canvas = el("scene");
const ctx = canvas.getContext("2d");
const compactDevice=!!window.raceDisplay?.compact;
const lowPowerBoot=!!window.raceDisplay?.safe;
const mobileAssets=compactDevice?"mobile/":"";
let depthRenderer;
try {
  if(typeof createDepthRenderer==="function" && !window.raceDisplay?.canvasOnly){
    depthRenderer=createDepthRenderer();
    if(depthRenderer.surface)trackGraphicsContext(depthRenderer.surface);
  }
} catch(error) {
  console.warn("WebGL renderer could not be initialized",error);
}
const map = el("map").getContext("2d");
const keys = new Set();
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const mix = (a,b,t) => a + (b-a)*t;
const angleDelta = (from,to) => Math.atan2(Math.sin(to-from),Math.cos(to-from));
const time = n => `${Math.floor(n/60)}:${(n%60).toFixed(2).padStart(5,"0")}`;
const roadHalfWidth = 15;
const landSurface=-24;
const curbWidth = .9;
const curbHeight = .22;
const carHalfWidth = 1.13;
const carHalfLength = 2.20;

const driftWindow=.92; // Time to choose a direction after tapping W.
// Apply the same pace to the shared vehicle model and to unscaled
// quantities such as braking and the off-stage AI's fallback speed.
const paceScale=.95;
const vehicleSpeedFactor=.9*.95*paceScale;
const topSpeedLimit=vehicleSpeedFactor*113;
const errorWorld=8;
const errorSpeedLimit=75*vehicleSpeedFactor;
const errorStageDuration=101.193;
const errorEntryDuration=22;
const errorRevealDuration=2.2;
const errorRecoveryDuration=8.24;
const fortressIntroDuration=10;
const fortressRoadReveal=7;
const rivalOpeningDuration=18;
const baseClimbLength=1060;
const sceneryCellSize = 32;
const turns = [
  null,
  {name:"硬拐弯", length:60, angle:54, drift:false},
  {name:"直角弯", length:50, angle:90, drift:true},
  {name:"U 型弯", length:103, angle:180, drift:true},
  {name:"收紧弯", length:57, angle:105, drift:true},
  {name:"发夹弯", length:77, angle:145, drift:true},
  {name:"缓弯", length:120, angle:31, drift:false},
  {name:"缓直角弯", length:127, angle:90, drift:false}
];
// Match evenly spaced features to straight, obstruction-free cells of the
// actual route. Consecutive cells may share a single long straight. A
// complete plan is chosen before altering heights or registering branches.
// Independent footprints. Nose, taper and crest are fractions of the
// available straight, not of race time. Both lanes use the same stations.
const splitDesigns=[
  // name, division, return, crest, relief, higher side, profile, median
  ["斜拉双桥",.24,.65,.67,1,1,0,3.2],
  ["星弧长廊",.31,.69,.76,.94,-1,1,4.4],
  ["沉谷隧道",.27,.61,.69,.99,1,2,15],
  ["桁架天桥",.36,.64,.74,.88,-1,3,3.7],
  ["扇翼天幕",.28,.67,.71,1,1,4,5.2],
  ["断崖双台",.21,.68,.73,.97,-1,5,5.8],
  ["双环星门",.34,.65,.78,.94,1,6,3.1],
  ["悬索云桥",.25,.59,.67,.97,-1,7,3.8],
  ["叠浪回廊",.29,.64,.76,.91,1,8,5.6],
  ["折光鳍阵",.23,.70,.72,1,-1,9,2.9],
  ["峡谷落地分流",.50,.73,.82,.85,1,10,3.5]
];
function splitRise(f,t){
  const x=clamp(t,0,1);
  // Ease to level tangents before shoulders overlap. Local ripples are
  // small enough to keep the two shelves clear of each other throughout.
  const q=x*x*(3-2*x),arch=q*(1-q);
  switch(f.design){
    case 0:return q;
    case 1:return q-.42*arch;
    case 2:return q+.48*arch;
    case 3:return q+.105*Math.sin(2*Math.PI*q);
    case 4:return q+.32*arch*Math.cos(Math.PI*q);
    case 5:return q+.195*Math.sin(2*Math.PI*q);
    case 6:return q-.044*Math.sin(2*Math.PI*q);
    case 7:return q+.54*arch*Math.sin(Math.PI*q);
    case 8:return q+.106*Math.sin(4*Math.PI*q);
    case 9:return q-.52*arch*Math.cos(Math.PI*q);
    default:return q;
  }
}

// Three continuous drops per course. One opens onto a split.
function installChasms(course){
  const {features,points,forks}=course;
  const ravines=course.canyons=[];
  function place(j,end,split){
    const lip=j.lip;
    const span=end-lip;
    // Both tiers must clear the fixed ground plane. Ease only the low
    // runouts that dip through it, preserving the original exit tangent.
    const floor=landSurface+2;
    if(points[end].y-course.gradeSplit[end]<floor && ![4,5,7].includes(course.index)){
      for(let i=end;i<course.length;i++){
        const y=points[i].y-course.gradeSplit[i];
        const depth=floor+4-y;
        if(depth<=0)break;
        points[i].y+=depth*depth/(4+depth);
      }
    }
    const landing=points[end].y;
    const relief=Math.min(span*.308,20+span*.018);
    let start=Math.max(24,lip-236);
    for(const h of course.halls)if(h.end<lip)start=Math.max(start,h.end+12);
    for(const r of features)if(r.kind==="jump" && r.lip<lip){
      const safe=r.canyon?.end ?? r.lip+(r.big ? 2.66*r.pace : 1.85*(r.safePace||100));
      start=Math.max(start,Math.ceil(safe+6));
    }
    start=Math.min(start,j.start);
    // Keep a low approach between closely spaced jumps from turning
    // into a second peak. Only reduce the rise where space is tight.
    const available=points[start].y+(lip-start)*.395-landing;
    const lift=landing+Math.min(relief,Math.max(12,available))-points[lip].y;
    for(let i=start;i<=lip;i++){
      const u=(i-start)/(lip-start);
      points[i].y+=lift*u*u*(3-2*u);
    }
    // Use the full runout to descend. The short ranked straights get a
    // proportionally lower ridge, with the same airtime as the longer maps.
    const drop=2,climb=.56,duration=climb+drop;
    const gravity=2*(points[lip].y+.06-landing)/(drop*drop-climb*climb);
    const rise=.5*gravity*climb*climb;
    const pace=span/duration;
    const grade=clamp(points[end+1].y-landing,-.18,.18);
    const crest=points[lip].y;
    const tangent=Math.min(.18,.84*gravity*climb/pace);
    // Round the last few metres of the takeoff. The departing wheels
    // continue up the tangent while the ground peels away beneath them.
    const runUp=Math.min(40,lip-start),base=lip-runUp;
    const from=points[base].y,enter=from-points[base-1].y;
    for(let k=1;k<runUp;k++){
      const t=k/runUp,w=1-t;
      points[base+k].y=mix(from,crest,t*t*(3-2*t))+runUp*t*w*(enter*w-tangent*t);
    }
    const out=Math.min(36,span*.35),runIn=Math.min(30,span*.26);
    const roll=split ? .008 : .010+.009*(1+Math.sin(lip*.27));
    for(let k=1;k<span;k++){
      const t=k/span,rest=span-k;
      const u=t*t*(3-2*t);
      const head=Math.max(0,1-k/runIn),tail=Math.max(0,1-rest/out);
      // A broad shoulder over the first third, then a hollow that eases
      // back into the original road. Both end slopes are continuous.
      const wave=16*t*t*(1-t)*(1-t);
      const terrain=mix(crest,landing,u)+(crest-landing)*wave*(.078-.26*t+roll*Math.sin(t*4*Math.PI));
      points[lip+k].y=terrain+tangent*k*head*head-grade*rest*tail*tail;
    }
    const c={lip,end,rise,drop,climb,duration,gravity,pace,split};
    const p=points[lip];
    c.sin=Math.sin(p.h);c.cos=Math.cos(p.h);
    j.canyon=c;
    ravines.push(c);
  }
  const split=forks.find(f=>f.design===10);
  if(split){
    const lip=split.start,start=lip-20;
    const j={kind:"jump",big:true,start,span:36,lip,rise:3.7,lift:14,pace:22};
    for(let s=start;s<=lip+16;s++){
      const u=s<=lip?(s-start)/20:1-(s-lip)/16;
      points[s].y+=j.rise*u*u;
    }
    const end=split.nose-4*Math.floor(clamp((split.end-lip)*.14,20,44)/4);
    place(j,end,true);
    features.push(j);
  }
  const launchers=features.filter(j=>j.big&&!j.canyon);
  for(const target of [.23,.74]){
    let pick,score=-Infinity,reach;
    for(const j of launchers){
      if(j.canyon)continue;
      const span=4*Math.floor(Math.min(264,j.pace*2.60)/4);
      const dist=Math.min(...ravines.map(c=>Math.abs(j.lip-c.lip)));
      const weight=span/340-Math.abs(j.lip/course.length-target)*1.45+Math.min(1,dist/750);
      if(weight>score){pick=j;score=weight;reach=span;}
    }
    if(pick)place(pick,pick.lip+reach,false);
  }
  features.sort((a,b)=>a.start-b.start);
  ravines.sort((a,b)=>a.lip-b.lip);
}
// Keep the camera and both approach lanes clear of neighbouring scenery.
function overRavine(course,p,r){
  const list=course.canyons;
  if(list)for(let i=0;i<list.length;i++){
    const c=list[i],o=course.points[c.lip];
    const x=p.x-o.x,z=p.z-o.z,d=x*c.sin+z*c.cos;
    if(d>=-r && d<=c.end-c.lip+r && Math.abs(x*c.cos-z*c.sin)<57+r)return true;
  }
  return false;
}
function canyonAt(course,s,before=0,after=0){
  const list=course.canyons;
  if(list)for(let i=0;i<list.length;i++){
    const c=list[i];
    if(s<c.lip-before)return null;
    if(s<c.end+after)return c;
  }
  return null;
}

function flightArc(c,s,branch,elapsed=0){
  const t=clamp(Math.max(elapsed,(s-c.lip)/c.pace),0,c.duration)-c.climb;
  const start=point(c.lip,0,.06,branch).y;
  const apex=start+c.rise;
  return {height:apex-.5*c.gravity*t*t,speed:-c.gravity*t};
}
function rivalPose(s,lane,up,branch){
  const car=point(s,lane,up,branch);
  const c=canyonAt(track,s);
  if(c)car.y=flightArc(c,s,branch).height+up;
  return car;
}

function setupRoadEvents(course){
  if(course.forks?.length)return true;
  const {index,length,points,bends,halls,features,roadCells}=course;
  const practice=index===0 && length===6500,duel=index===0 && length===5000;
  const opening=practice?300:duel?146:140;
  const tail=practice?320:duel?180:course.chapterTwo?180:index===5?832:708;
  // During the dream, the memory reel takes over after 82/195 of the
  // drive. The rift exits on its music cue. Place all events before either.
  const storyLimit=index===7?Math.floor(length*.413):index===8?Math.floor(length*.765):Infinity;
  const endLimit=Math.min(storyLimit,length-tail,(course.ascentStart??Infinity)-36,
    (course.cloudClimb??Infinity)-(index===4&&length>12000?760:108));
  const ease=t=>t*t*(3-2*t);
  const clear=(from,to,radius)=>{
    const a=points[from],b=points[to],dx=b.x-a.x,dz=b.z-a.z;
    const norm=dx*dx+dz*dz;
    for(let i=0;i<length;i+=6){
      if(i>from-132 && i<to+132)continue;
      const x=points[i].x-a.x,z=points[i].z-a.z;
      const t=clamp((x*dx+z*dz)/norm,0,1);
      if((x-t*dx)**2+(z-t*dz)**2<radius*radius)return false;
    }
    return true;
  };
  const straights=[];
  let last=0;
  for(const bend of [...bends,{start:length,end:length}]){
    const from=Math.max(opening,last),to=Math.min(endLimit,bend.start);
    last=bend.end;
    if(to-from<176 || halls.some(h=>from<h.end+52 && to>h.start-52))continue;
    straights.push({from,to});
  }
  function plan(size,forks,jumps){
    const count=forks+jumps,sites=[];
    for(const {from,to} of straights){
      const pieces=Math.max(1,Math.floor((to-from)/size));
      for(let n=0;n<pieces;n++){
        const a=from+Math.floor((to-from)*n/pieces),b=from+Math.floor((to-from)*(n+1)/pieces);
        const span=b-a;
        const split=span>=176 && clear(a+20,b-20,83);
        const launch=span>=(index===7?180:194) && (split||clear(a+18,b-16,45));
        if(launch||split)sites.push({from:a,to:b,span,split,launch});
      }
    }
    if(sites.length<count)return null;
    // Dynamic programming over the ordered cells. The state stores the
    // best prefix for each pair of counts and the type of the last feature.
    const stride=(jumps+1)*2;
    const states=Array((forks+1)*stride).fill(null);
    states[0]={cost:0,f:0,j:0};
    for(const cell of sites){
      for(let i=states.length-1;i>=0;i--){
        const prev=states[i];
        if(!prev)continue;
        const n=prev.f+prev.j;
        const target=opening+(endLimit-opening)*(n+.5)/count;
        for(const split of [false,true]){
          if(split?!cell.split||prev.f===forks:!cell.launch||prev.j===jumps)continue;
          const j=prev.j+Number(!split),f=prev.f+Number(split);
          const key=f*stride+2*j+Number(split);
          const cost=prev.cost+Math.abs((cell.from+cell.to)*.5-target)
             +Math.max(0,(split?260:332)-cell.span)*2.4+
              (prev.split===split?(split?980:320):0);
          if(!states[key]||cost<states[key].cost)states[key]={cost,prev,split,cell,f,j};
        }
      }
    }
    let cur=states.at(-1);
    if(!cur||states.at(-2)?.cost<cur.cost)cur=states.at(-2);
    if(!cur)return null;
    const result=[];
    while(cur.prev){result.push({...cur.cell,split:cur.split});cur=cur.prev;}
    return result.reverse();
  }
  let events=course.eventRoute?.events;
  if(!events){
    const desired=length>=20000?[7,8]:length>=13500?[5,6]:[4,5];
    events=plan(309,...desired) || plan(230,...desired) || plan(208,4,5) || plan(194,4,5);
  }
  if(!events)return false;
  // Remove only the stock feature overlapped by a new event. Everything
  // outside those cells retains the original authored terrain and grade.
  for(let n=features.length-1;n>=0;n--){
    const f=features[n];
    if(!events.some(e=>f.start<e.to && f.start+f.span>e.from ||
      f.kind==="jump" && f.lip<e.from && f.lip+340>e.from))continue;
    if(!Number.isFinite(f.rise))continue;
    for(let i=f.start;i<=f.start+f.span;i++){
      const t=f.kind==="hill"?Math.sin(Math.PI*(i-f.start)/f.span):
        i<f.lip?(i-f.start)/(f.lip-f.start):(f.start+f.span-i)/(f.start+f.span-f.lip);
      points[i].y-=f.rise*t*t;
    }
    features.splice(n,1);
  }
  const centre=(fork,s,side)=>{
    const p=points[s],offset=side*forkOffsetAt(fork,s);
    return {x:p.x+offset*Math.cos(p.h),z:p.z-offset*Math.sin(p.h)};
  };
  const forks=[];
  const sites=events.filter(e=>e.split);
  // Choose a long straight. Leave clearance for a 20 m launch face
  // before the shared landing, even in the smallest ranked layouts.
  const flyIn=sites.reduce((best,s,i)=>s.to-s.from>sites[best].to-sites[best].from?i:best,0);
  const seed=(index*3+(course.short?4:0)+(length>=21000?7:length<5000?2:0))%10;
  // Use empty pieces of the same straight, never the neighbouring
  // event or its run-out. Preserve the authored jump's takeoff station.
  const down4=s=>4*Math.floor(s/4),up4=s=>4*Math.ceil(s/4);
  function extendSplit(site,design){
    const {from,to}=site;
    const original=down4(Math.min(344,to-from-44));
    const lip=4*Math.round((from+to-original)/8);
    const straight=straights.find(r=>r.from<=from && r.to>=to);
    const i=events.indexOf(site),prev=events[i-1],next=events[i+1];
    // A tap 13 m before the gate must land beyond the previous bend.
    let left=Math.max(straight?.from??from,prev?.to??0)+16;
    let right=Math.min(straight?.to??to,next?.from??length)-12;
    // The 64 m lookup cells must not be shared by two different paths.
    if(prev?.split)left=Math.max(left,(prev.to+from)*.5+34);
    if(next?.split)right=Math.min(right,(to+next.from)*.5-34);
    for(const r of features){
      if(r.start>=to)right=Math.min(right,r.start-16);
      else if(r.start<from)left=Math.max(left,r.start+r.span+16,
        r.kind==="jump"?r.lip+340:0);
    }
    // Keep four spare stations in the 128-bay deck cache, including
    // the long gallery view. A longer shelf continues after the return.
    const cap=496;
    let start=design===10?lip:Math.min(lip,up4(left));
    let end=Math.max(lip+original,down4(right));
    if(end-start>cap){
      start=clamp(4*Math.round((from+to-cap)/8),start,end-cap);
      if(design===10)start=lip;
      end=start+cap;
    }
    // Protect a nearby return of the same road, even when the empty
    // stretch looked clear from the centre of the original cell.
    if(!clear(start,end,83)){
      start=lip;
      end=lip+original;
    }
    const spec=splitDesigns[design],span=end-start;
    const mouth=Math.min(up4(original*spec[1]),up4(clamp(span*(.12+.25*spec[1]),40,76)));
    const exit=Math.min(original-down4(original*spec[2]),up4(clamp(span*(.10+.26*(1-spec[2])),44,88)));
    const reserve=size=>down4(clamp(size*.14,20,44));
    const nose=design===10 ? lip+up4(original*spec[1])+reserve(span)-reserve(original) : start+mouth;
    return {start,end,nose,taper:end-exit,original};
  }
  for(const site of events){
    const {from,to,split}=site;
    if(split){
      const n=forks.length;
      const design=n===flyIn ? 10 : (seed+7*(n-(n>flyIn?1:0)))%10;
      const {start,end,nose,taper,original}=extendSplit(site,design);
      const span=end-start;
      // Hold the shared saddle level throughout the separation. Vertical
      // movement starts only after the inside edges have cleared each other.
      const y0=points[start].y,y1=points[end].y;
      const spec=splitDesigns[design];
      const lift=Math.min(13,original*(.036+.002*((n+index)%3)))*spec[4];
      const crest=original*(n%2?.019:.009);
      const floor=course.chapterTwo?-Infinity:lift-19;
      const height=Math.max(floor,(y0+y1)*.5+Math.max(0,crest-Math.abs(y1-y0)*.5));
      // Widen the shared surface to two full lanes. Align the inner
      // edges so either lane can be driven straight through the split.
      const fork={start,end,lift,width:roadHalfWidth,nose,gate:nose,design,
        high:design===10 ? (index%2?-1:1) : spec[5],taper};
      forks.push(fork);
      for(let i=start;i<=end;i++){
        const t=clamp(Math.min(i-start,end-i)/(.24*span),0,1);
        points[i].y=mix(points[i].y,height,ease(t));
      }
      for(const side of [-1,1])for(let s=start;s<end;s+=3){
        const a=centre(fork,s,side),b=centre(fork,Math.min(s+3,end),side);
        const key=Math.floor(a.x/sceneryCellSize)+","+Math.floor(a.z/sceneryCellSize);
        if(!roadCells.has(key))roadCells.set(key,[]);
        const dx=b.x-a.x,dz=b.z-a.z;
        roadCells.get(key).push({a,dx,dz,lengthSquared:dx*dx+dz*dz,distance:s});
      }
    }else{
      const start=4*Math.ceil((from+(to-from>=300?36:18))/4),lip=start+44;
      const span=Math.min(192,4*Math.floor((to-start-20)/4)),rise=6.6;
      // Preserve the take-off angle and peak height on compact routes.
      // Short run-outs use the same arc with a faster clock.
      const ramp={start,lip,span,rise,big:true,kind:"jump",lift:13.6,
        pace:Math.min(156,(to-lip-(to-lip>215?65:52))/2.65)};
      features.push(ramp);
      for(let s=start;s<=start+span;s++){
        const t=s<lip?(s-start)/(lip-start):(s-lip)/(start+span-lip);
        points[s].y+=rise*(s<lip?t*t:1-ease(t));
      }
    }
  }
  course.forks=forks;
  course.fork=forks[0];
  // O(1) lookup for high-frequency samples. Only scenery queries search
  // neighbouring cells when they need to clear the approach as well.
  const slots=course.forkSlots=Array(Math.ceil(length/64)).fill(null);
  for(const fork of forks)slots.fill(fork,fork.start>>6,(fork.end>>6)+1);
  // Additional crests on empty straights, clear of all landing zones.
  let lastRise=-700;
  if(!duel && !practice && !course.chapterTwo && index!==4 && !course.eventRoute){
    for(const {from,to} of straights){
      if(from-lastRise<900 || from<520 || to-from<220 || !clear(from+28,to-28,51))continue;
      if(events.some(e=>e.from<to && e.to>from))continue;
      if(features.some(f=>f.start<to && Math.max(f.start+f.span,f.kind==="jump"?f.lip+335:0)>from))continue;
      const start=4*Math.ceil((from+28)/4);
      const span=4*Math.floor((to-start-28)/4);
      const rise=Math.min(24,span*(.055+(start/4%4)*.006));
      features.push({kind:"hill",start,span,rise,lip:start+36});
      for(let i=1;i<span;i++)points[start+i].y+=rise*Math.sin(Math.PI*i/span)**2;
      lastRise=to;
    }
  }
  features.sort((a,b)=>a.start-b.start);
  buildItineraries(course,endLimit);
  installChasms(course);
  return true;
}

// Separate the short entrance geometry from the actual two itineraries.
// This lets the flyover and valley carry all existing bends, ramps and
// timing stations without stretching the map, its UVs or its soundtrack.
function buildItineraries(course,limit){
  const {forks,length,features}=course;
  const grid=course.tiers=Array((length>>6)+2).fill(null);
  const profile=course.gradeSplit=new Float32Array(length+2);
  const ease=t=>t<=0 ? 0 : t>=1 ? 1 : t*t*t*(10+t*(6*t-15));
  // Measure the descent in usable road metres, excluding the launch
  // and landing. Taper the grade on both sides of each protected zone.
  // Limit the flight clock only when high-speed boosts would carry
  // a legacy crest into another bend or across a divider.
  for(const j of features){
    if(j.kind!=="jump" || j.big)continue;
    const next=course.bends.find(b=>b.start>j.lip);
    const apron=forks.find(f=>f.start>j.lip);
    const room=Math.min(next?.start??length,apron?.start??length)-j.lip;
    j.safePace=clamp((room-16)/1.86,76,146);
  }
  const jumps=features.filter(j=>j.kind==="jump").map(j=>({
    lo:4*Math.floor((j.start-4)/4),
    hi:4*Math.ceil((j.lip+(j.big?3.1*j.pace+4:318)+4)/4)
  }));
  for(let n=0;n<forks.length;n++){
    const f=forks[n],spec=splitDesigns[f.design];
    const after=forks[n+1];
    const hall=course.halls.find(h=>h.start>=f.end);
    const ceiling=4*Math.floor(Math.min(limit,after ? after.start-68 : length-190,
      hall ? hall.start-46 : Infinity)/4);
    const budget=length>21000?3940:length>=11000?2930:2080;
    const split=f.split=f.nose;
    // Finish the climb while the physical carriageways begin to close.
    // Leave a full run-out for the shortest returns.
    const cruise=f.cruise=f.taper+Math.round((f.end-f.taper)*(spec[3]-spec[2])*.65);
    let merge=Math.max(f.end,Math.min(ceiling,f.start+4*Math.floor(budget/4)));
    // Avoid clipping the tail of an airborne segment even on short maps.
    for(let i=jumps.length-1;i>=0;i--){
      const j=jumps[i];
      if(j.lo<merge && j.hi+16>merge && j.lo>=f.end)merge=j.lo;
    }
    f.merge=merge;
    const descent=clamp((merge-f.end)*.35,96,260);
    const zones=jumps.filter(j=>j.lo<merge && j.hi>=cruise);
    let remaining=0,begin=merge;
    while(begin>cruise && remaining<descent){
      let weight=1;
      for(const {lo,hi} of zones){
        const dist=Math.max(lo-begin,begin-1-hi);
        if(dist<18)weight=Math.min(weight,ease(dist/18));
      }
      profile[--begin]=remaining+=weight;
    }
    f.returnStart=begin;
    const gain=f.gain=Math.min(f.lift,Math.max(4.55,remaining*.083),Math.max(4.55,(cruise-split)*.124));
    for(let i=split;i<=merge;i++){
      profile[i]=gain*(i<begin ? splitRise(f,(i-split)/(cruise-split)) :
        remaining>0 ? ease(profile[i]/remaining) : 0);
    }
    // Short sections of sheltered roadway are chosen once, away from
    // takeoffs, landings and the transition into the next district.
    f.shelters=[];
    for(let s=f.end+84;s+64<begin-24;s+=32){
      if(jumps.some(j=>s+96>j.lo && s-44<j.hi))continue;
      if(course.bends.some(b=>s+68>b.start && s-4<b.end))continue;
      f.shelters.push(s);
      s+=380;
    }
    // Retain the occupied branch through every turn and the landing.
    grid.fill(f,f.start>>6,(f.merge>>6)+1);
  }
}

function itinerary(course,s){
  const f=course.tiers?.[s>>6];
  return f && s>=f.start && s<f.merge ? f : null;
}

function tierHeight(course,s){
  const i=s|0;
  return mix(course.gradeSplit[i],course.gradeSplit[i+1],s-i);
}
function occupiedTier(f){
  if(!f || !run)return 0;
  return run.pathFork===f ? run.pathSide : run.s>=f.start && run.s<f.end ? run.forkSide||0 : 0;
}
function separateTier(f,side){
  return !!(f && side && occupiedTier(f) && side!==occupiedTier(f) &&
    run.s>f.nose && run.s<f.merge-8);
}

// A constant-gradient centre with zero curvature at either end. This
// avoids the step in camera yaw rate caused by a cubic joined to a line.
function branchS(t){
  const u=Math.min(t,1-t),v=Math.max(0,u/.29);
  const ramp=v<1 ? .29*v*v*v*(1-.5*v)/.71 : (u-.145)/.71;
  return t<.5 ? ramp : 1-ramp;
}
function branchSlope(t){
  const v=clamp(Math.min(t,1-t)/.29,0,1);
  return v*v*(3-2*v)/.71;
}

function forkAt(course,s,pad=0){
  if(!course.fork)return null;
  const fork=course.forkSlots?course.forkSlots[s>>6]:course.fork;
  if(fork && s>=fork.start-pad && s<fork.end+pad)return fork;
  if(pad && course.forks)for(const f of course.forks){
    if(f.start>s+pad)return null;
    if(f.end>s-pad)return f;
  }
  return null;
}

// Where scaling left too little straight road, give each event its own
// run-out. Keep the final ascent, enclosed room and stage exits separate.
function compactRoad(index,length,routeTurns){
  const approach=index===7?116:index===6?118:index===4?166:190;
  const tail=index===7&&length>=5800?Math.max(732,length-Math.floor(length*.408)):index===6?1420:index===4?1240:index===5?850:732;
  const hall=index===5?410:0;
  const turnSets=[
    [1,-1,2,-2,-6,6,1,-1,2],
    [-1,1,-2,2,6,-6,-1,1,6],
    [6,-6,1,-1,2,-2,-6,6,1],
    [-2,2,1,-1,-6,6,2,-2,1],
    [6,-6,-1,1,6,-6,1,-1,6],
    [1,-1,2,-2,-1,1,2,-2,1,-1],
    [1,-1,-2,2,1,-1,2,-2,1],
    [1,-1,2,-2,2,-2,2,-2,1],
    [1,-1,-6,6,1,-1,6,-6,-1]
  ];
  const turns=turnSets[index],segments=[],events=[];
  const bends=turns.reduce((n,t)=>n+routeTurns[Math.abs(t)].length,0);
  const slack=length-approach-tail-hall-bends-5*200-4*178;
  let station=0,n=0;
  for(let i=0;i<turns.length;i++){
    let end;
    if(hall&&i===4)end=station+hall;
    else{
      const split=n%2===1;
      const from=station+(n===0?approach:0);
      end=from+(split?178:200)+Math.floor(slack*(n+1)/9)-Math.floor(slack*n/9);
      events.push({from,to:end,split});
      n++;
    }
    segments.push(end-station,turns[i]);
    station=end+routeTurns[Math.abs(turns[i])].length;
  }
  if(index===7 && length-station>1450){
    const step=Math.floor((length-station-4*routeTurns[6].length)/5);
    for(const turn of [6,-6,-6,6]){
      segments.push(step,turn);
      station+=step+routeTurns[6].length;
    }
  }
  segments.push(length-station-(index===4?baseClimbLength:0));
  return {segments,events};
}

// Only the explicit guidance modes use lane requests. In normal driving
// the splitter is reached by the same world-space motion as any straight.
function guidedDeck(fork,auto,guided,steer){
  if(run.pathFork===fork)return;
  const selected=run.forkChoice?.fork===fork ? run.forkChoice.side : 0;
  const held=auto || guided ? Number(keys.has("KeyD") || keys.has("ArrowRight"))-
    Number(keys.has("KeyA") || keys.has("ArrowLeft")) || mobileSteer : steer;
  if(run.s>=fork.start && !run.forkSide){
    const sign=selected || Math.sign(run.lateral) || Math.sign(held) || 1;
    run.lateral-=sign*forkOffsetAt(fork,run.s);
    run.forkSide=sign;
  }
  const side=selected || run.forkSide || Math.sign(held) || Math.sign(run.lateral) || 1;
  if(run.forkSide && side!==run.forkSide && run.s>fork.start){
    run.lateral+=(run.forkSide-side)*forkOffsetAt(fork,run.s);
  }
  run.forkSide=side;
}
function forkOffsetAt(fork,s){
  if(!fork.lift)return 24*Math.sin(Math.PI*clamp((s-fork.start)/(fork.end-fork.start),0,1))**2;
  if(s<=fork.start || s>=fork.end)return 0;
  if(s<fork.nose)return fork.width*branchS((s-fork.start)/(fork.nose-fork.start));
  if(s>fork.taper)return fork.width*branchS((fork.end-s)/(fork.end-fork.taper));
  return fork.width;
}

function forkAltitude(fork,s){
  const t=(s-fork.start)/(fork.end-fork.start);
  const phase=clamp((t-.25)*2,0,1);
  return fork.lift*Math.sin(Math.PI*phase)**2;
}

const themes = [
  {name:"霓虹都会", area:"城市", tint:"#414064", sky:"#292746", horizon:"#eb886d", ground:"#202633", road:"#333742", edge:"#cf4d65", decor:"#42435e",
   relief:2, route:[540,1,210,-1,620,2,270,-2,575,-6,155,6,210,6,165,-6,
     590,-2,290,2,615,1,240,-1,570,2,310,-2,530,-1,200,1,720]},
  {name:"风车原野", area:"乡村", tint:"#31523d", sky:"#4d9ac2", horizon:"#eaddac", ground:"#547543", road:"#3d413b", edge:"#c47753", decor:"#2d5439",
   relief:6, route:[465,-1,300,2,350,1,330,-1,300,-2,480,1,650]},
  {name:"深海断层", area:"海底", tint:"#155364", sky:"#061a37", horizon:"#2b9da5", ground:"#17515a", road:"#233b50", edge:"#28cfbf", decor:"#286e7a",
   relief:4, route:[510,1,345,2,325,-4,325,1,420,-2,355,3,370,-4,480,-2,680]},
  {name:"极光冰川", area:"冰川", tint:"#31546e", sky:"#42648b", horizon:"#c3ecf6", ground:"#94b9cb", road:"#3d5168", edge:"#96ebff", decor:"#719eb6",
   relief:8, route:[530,2,345,-4,215,2,370,5,350,-1,145,4,365,-3,370,4,165,-2,410,5,720]},
  {name:"星阙", area:"室内基地", tint:"#322965", sky:"#0b0b2c", horizon:"#55397a", ground:"#15132c", road:"#2d3150", edge:"#a990ff", decor:"#534784",
   relief:5, route:[420,6,260,-6,430,-7,310,7,385,-6,220,6,410,1,
     295,-1,410,7,280,-7,400,-6,230,6,370,-1,315,1,
     420,6,205,-6,405,-7,330,7,365,1,255,-1,400,-6,
     270,6,420,7,330,-7,415,6,235,-6,450]},
  {name:"穹顶要塞", area:"云端", tint:"#526996", sky:"#17294e", horizon:"#c2a8cf", ground:"#323e68", road:"#424965", edge:"#85e6f5", decor:"#66759b",
   relief:2.5, halls:[[4,7]], route:[455,-4,229,5,224,-2,277,4,631,-3,286,4,259,-5,662,2,165,-5,127,4,394,4,173,-3,187,5,729,-2,197,4,273,-5,620,
    1,660,-1,740,-1,650,1,825,
    2,610,-2,790,-2,630,2,860,
    -1,660,1,760,1,675,-1,840]},
  {name:"群星接口", area:"升空", tint:"#59567c", sky:"#85596b", horizon:"#ecc0a0", ground:"#855947", road:"#383d4f", edge:"#e6ab71", decor:"#706b78",
   relief:1.5, ascentLength:1420, route:[445,-1,270,-2,190,-4,325,5,180,-2,305,-4,145,4,310,-3,165,2,265,5,170,-1,295,-4,1420]},
  {name:"梦幻梦境", area:"梦境", tint:"#7548a0", sky:"#281c5b", horizon:"#f4a3cf", ground:"#4d426d", road:"#454460", edge:"#ffbce8", decor:"#745182",
   relief:2, route:[700,6,780,-6,810,2,300,-6,130,6,180,6,880,-6,840,-3,300,6,130,6,220,6,880,6,1050,-6,460,-7,420,6,460,6,420,7,700]},
  {name:"失真裂隙", area:"失真都会", tint:"#481820", sky:"#100508", horizon:"#5b131f",
   ground:"#221017", road:"#2a1a21", edge:"#e84a59", decor:"#602532",
   relief:2, route:[1035,6,155,-6,675,-1,200,1,775,7,240,-7,
     855,-6,130,6,170,6,140,-6,835,1,185,-1,
     815,-7,265,7,875,6,125,-6,170,-6,150,6,
     855,-1,190,1,875,7,270,-7,895]},
];

function makeTrack(theme, index, targetLength, preserveRoute=false, short=false) {
  const routeTurns=theme.rankedTurnScale ?
    turns.map(turn=>turn && {...turn,length:Math.round(turn.length*theme.rankedTurnScale)}) : turns;
  const points = [];
  const bends = [];
  const features = [];
  const halls = [];
  let longStraights = 0;
  let featureIndex=0;
  let elevationFeature;
  let distance = 0, x = 0, z = 0, heading = 0;
  function extend(length, angle) {
    const start = heading;
    for (let step = 0; step < length; step++) {
      let elevation=0;
      while(index===7 && featureIndex<features.length && distance>=features[featureIndex].start+features[featureIndex].span) featureIndex++;
      if(index===7) elevationFeature=features[featureIndex];
      if(elevationFeature) {
        const {start,span,rise,kind,lip}=elevationFeature;
        const progress=clamp((distance-start)/span,0,1);
        if(progress>0 && progress<1) {
          if(kind==="hill") elevation=rise*Math.sin(Math.PI*progress)**2;
          else if(distance<=lip) elevation=rise*((distance-start)/(lip-start))**2;
          else elevation=rise*(1-(distance-lip)/(start+span-lip))**2;
        }
      }
      if(theme.chapterTwo) elevation+=theme.elevation(distance);
      if(!preserveRoute && index===3) elevation+=7*Math.sin(distance/260)+4*Math.sin(distance/97);
      points.push({x,z,h:heading,y:elevation+theme.relief*(Math.sin(distance/115)+.3*Math.sin(distance/48))});
      const t = (step+.5)/length;
      heading = start + angle*t*t*(3-2*t);
      x += Math.sin(heading);
      z += Math.cos(heading);
      const next = (step+1)/length;
      heading = start + angle*next*next*(3-2*next);
      distance++;
    }
  }
  const target=targetLength ?? [18000,17120,11900,15850,15350,14600,13700,11627,7480,12670,12670][index];
  const courseSegments=theme.route.map((segment,i)=>{
    if(preserveRoute || i%2===0) return segment;
    const angle=routeTurns[Math.abs(segment)].angle;
    if(index===5 && angle>90 && angle<180) return Math.sign(segment)*7;
    if(index<=2 && i%4===3 && Math.abs(segment)===1) return Math.sign(segment)*2;
    return segment;
  });
  const straightTotal=courseSegments.reduce((sum,value,i)=>sum+(i%2===0 ? value : 0),0);
  const bendTotal=courseSegments.reduce((sum,value,i)=>sum+(i%2 ? routeTurns[Math.abs(value)].length : 0),0);
  const fixed=theme.ascentLength ?? (short && index===5 ? 790 : 0);
  const fixedSource=fixed ? courseSegments.at(-1) : 0;
  const scale=(target-bendTotal-fixed-(index===4 ? baseClimbLength : 0))/(straightTotal-fixedSource);
  const splitLimit={0:560,1:540,2:470,3:450,4:460,6:460,7:480,9:480,10:480}[index];
  const routeSegments=courseSegments.flatMap((segment,i)=>{
    if(i%2) return [segment];
    const ending=i===theme.route.length-1;
    if(fixed && ending) return [fixed];
    const length=Math.round(segment*scale);
    if(preserveRoute || !splitLimit || length<=splitLimit || (ending && index===4)) return [length];
    const bendType=index<=2 && (i/2)%3===1 ? 1 : 6;
    const bendLength=routeTurns[bendType].length;
    const pairs=Math.ceil((length-splitLimit)/(2*(splitLimit+bendLength)));
    const straightLength=length-pairs*2*bendLength;
    const parts=pairs*2+1;
    const direction=(i/2)%2===0 ? 1 : -1;
    const segments=[];
    for(let part=0;part<parts;part++) {
      segments.push(Math.floor(straightLength*(part+1)/parts)-Math.floor(straightLength*part/parts));
      if(part<parts-1) segments.push((part%2===0 ? direction : -direction)*bendType);
    }
    return segments;
  });
  if(short || theme.exactLength) {
    const actual=routeSegments.reduce((sum,value,i)=>sum+(i%2 ? routeTurns[Math.abs(value)].length : value),0);
    routeSegments[0]+=target-actual-(index===4 ? baseClimbLength : 0);
  }
  if(theme.eventRoute)routeSegments.splice(0,routeSegments.length,...theme.eventRoute.segments);
  routeSegments.forEach((value,i)=>{
    if (i % 2 === 0) {
      const hall=theme.halls?.find(([first,last])=>i/2>=first && i/2<=last);
      if(hall) {
        const [first,last]=hall;
        if(i/2===first) halls.push({start:distance+72,end:0});
        if(i/2===last) halls[halls.length-1].end=distance+value-70;
      } else if(index===7 && !theme.eventRoute) {
        for(let offset=400;offset<value-540;offset+=690) {
          const hill=longStraights++%2===0;
          const start=distance+offset;
          features.push({start,span:hill ? 350 : 145,kind:hill ? "hill" : "jump",
            rise:hill ? 17+longStraights%4*3 : 3.4,lip:start+36});
        }
      } else if(!theme.eventRoute && !theme.chapterTwo && value>=350 && !((index===2 || theme.ascentLength) && i===routeSegments.length-1)) {
        const hill=longStraights++%2===1;
        const span=hill ? Math.min(value-115,390) : 145;
        const start=distance+Math.floor((value-span)*(hill ? .53 : .25));
        elevationFeature={start,span,kind:hill ? "hill" : "jump",
          rise:hill ? [29,44,32,58,38,30,18,30,21,12,19][index] : [3,3.5,3,3.6,3.2,3.4,3,3.5,3,2.7,3.1][index],lip:start+36};
        features.push(elevationFeature);
      }
      extend(value, 0);
      elevationFeature=undefined;
      return;
    }
    const type = Math.abs(value);
    const turn = routeTurns[type];
    const length = turn.length;
    const direction = Math.sign(value);
    bends.push({...turn,start:distance,end:distance+length,direction,type});
    extend(length,direction*turn.angle*Math.PI/180);
  });
  const cloudClimb=index===4 ? distance : null;
  if(cloudClimb!==null) extend(baseClimbLength,0);
  const length = distance;
  extend(index===errorWorld ? 2800 : index===5 ? 1200 : 240,0);
  if(index===errorWorld) {
    for(let i=length+1;i<points.length;i++) points[i].y=points[length].y;
  }
  if(cloudClimb!==null) {
    const entrance=points[cloudClimb].y;
    for(let i=cloudClimb;i<points.length;i++) {
      const t=clamp((i-cloudClimb)/baseClimbLength,0,1);
      points[i].y=entrance+310*t*t*(3-2*t);
    }
  }
  if(index===1 && !preserveRoute) {
    const lip=length-48;
    for(let i=lip-640;i<length;i++) {
      const ramp=clamp((i-lip+640)/640,0,1);
      const drop=clamp((i-lip)/48,0,1);
      points[i].y+=58*ramp*ramp*(3-2*ramp)*(1-drop*drop*(3-2*drop));
    }
  }
  if(index===2) {
    const start=length-345;
    const entrance=points[start].y;
    for(let i=start;i<points.length;i++) {
      const t=clamp((i-start)/300,0,1);
      points[i].y=mix(entrance,31,t*t*(3-2*t));
    }
  }
  const ascentStart=theme.ascentLength ? length-theme.ascentLength : null;
  if(ascentStart!==null) {
    const entrance=points[ascentStart].y;
    for(let i=ascentStart;i<points.length;i++) {
      const t=clamp((i-ascentStart)/theme.ascentLength,0,1);
      points[i].y=entrance+660*(t*t*(3-2*t));
    }
  }
  if(index===1) {
    const water=points[length-50].y-7;
    for(let i=length-44;i<points.length;i++) points[i].y=water;
  }
  const route = points.filter((_,i) => i<=length && i%8===0).concat(points[length]);
  const bounds = {
    minX:Math.min(...route.map(p=>p.x)), maxX:Math.max(...route.map(p=>p.x)),
    minZ:Math.min(...route.map(p=>p.z)), maxZ:Math.max(...route.map(p=>p.z))
  };
  const roadCells = new Map();
  for(let distance=0;distance<points.length-1;distance+=3) {
    const a=points[distance], b=points[Math.min(distance+3,points.length-1)];
    const key=Math.floor(a.x/sceneryCellSize)+","+Math.floor(a.z/sceneryCellSize);
    if(!roadCells.has(key)) roadCells.set(key,[]);
    const dx=b.x-a.x, dz=b.z-a.z;
    roadCells.get(key).push({a,dx,dz,lengthSquared:dx*dx+dz*dz,distance});
  }
  const course={...theme,points,bends,features,halls,ascentStart,cloudClimb,length,route,bounds,index,short,roadCells,sceneryClearance:new Map()};
  if(!preserveRoute && !theme.chapterTwo && index<=8 && !setupRoadEvents(course) && !theme.eventRoute){
    const eventRoute=compactRoad(index,length,routeTurns);
    return makeTrack({...theme,eventRoute,halls:index===5?[[4,4]]:theme.halls},index,length,false,short);
  }
  return course;
}

// Loading all long and memory routes at once retains hundreds of thousands
// of samples before the first frame. Keep the same course object once built.
function courseTable(build) {
  if(!compactDevice)return themes.map(build);
  const table=new Array(themes.length);
  themes.forEach((theme,index)=>Object.defineProperty(table,index,{
    enumerable:true,configurable:true,
    get(){
      const value=build(theme,index);
      Object.defineProperty(table,index,{value,enumerable:true,writable:true,configurable:true});
      return value;
    }
  }));
  return table;
}
const tracks=courseTable((theme,index)=>makeTrack(theme,index));
const shortTracks=[];
function mainlineTrack(index,useShort) {
  if(index>=11) return chapterTwo.course(index,useShort);
  if(!useShort || index===errorWorld) return tracks[index];
  return shortTracks[index] ??= makeTrack(themes[index],index,Math.round(tracks[index].length/2),false,true);
}
const memoryTracks=courseTable((theme,index)=>{
  if(index===0)return makeTrack({...theme,route:[485,1,440,-1,480,1,510,-2,735]},0,8350,true);
  if([1,2,3,5,6,7].includes(index))return makeTrack(theme,index,index===2?7350:undefined,true);
  return tracks[index];
});
const memoryCareerOrder=[0,1,2,3,6,4,5,7];
const careerOrder=[0,1,2,3,6,4,errorWorld,5,7];
const selectableMaps=careerOrder.filter(index=>index!==errorWorld && index!==7);
const transitionRange=620;
const arrivals=[
  {distance:105, side:-1, lift:10, caption:"驶出都会 · 风车与原野", light:"#e8dbb4"},
  {distance:98, side:1, lift:5, caption:"穿过海面 · 深海断层", light:"#46a7bb"},
  {distance:108, side:-1, lift:13, caption:"浮出水面 · 极光冰川", light:"#f0b587"},
  {distance:108, side:1, lift:12, caption:"驶出冰川 · 抵达群星接口", light:"#f5cda7"},
  {distance:185, side:-1, lift:22, caption:"穿过云海 · 抵达穹顶要塞", light:"#d4e4fd"},
  {distance:103, side:1, lift:12, caption:"离开云端 · 驶入梦境", light:"#c098c6"},
  {distance:136, side:-1, lift:17, caption:"离开发射轨道 · 进入星阙", light:"#aeb6ee"},
  {distance:96, side:1, lift:10, caption:"走出梦境 · 回到霓虹都会", light:"#efb5d8"},
  {distance:18,side:1,lift:0,caption:"离开失真裂隙",light:"#ff9a9e"}
];
function nextTrack(course) {
  if(course.chapterTwo) return chapterTwo.next(course);
  const order=run?.memory ? memoryCareerOrder : careerOrder;
  const index=order[(order.indexOf(course.index)+1)%order.length];
  const shortRoute=course.index===errorWorld ? state==="menu" ? shortMainline : run?.shortMainline : course.short;
  return run?.memory ? memoryTracks[index] : mainlineTrack(index,shortRoute);
}
let saved = {};
try { saved = JSON.parse(localStorage.getItem("apex-circuit-dream-v1")) || {}; } catch {}
const best = Array.isArray(saved.rebalancedBest) ? [...saved.rebalancedBest] : [];
const shortDreamBest=saved.shortDreamBest ?? best[7] ?? null;
const longDreamBest=saved.longDreamBest ?? null;
const memoryDreamBest=saved.memoryDreamBest ?? null;
best[7]=saved.clockDreamBest ?? null;
const previousSpaceBest=saved.previousSpaceBest ?? saved.driftCourseBest?.[4] ?? null;
const legacyBest = saved.legacyBest || saved.best || [];
let track = tracks[0], state = "menu", run, warning = "", notice = "", noticeTime = 0;
let width, height, focal, camera, sceneTime = 0, cameraLean = 0;

const storyPages=[
  'Pale auroras tear open the sky as the "Aurora Sanctum Project" of the Dome Fortress is unleashed.',
  'This steel stronghold hovering above the earth launches extreme ecological modification machinery under the guise of remaking the world.',
  'Strange aurora energy sweeps across the city, poisoning the air, corroding the land, throwing day and night into chaos, and unraveling the environment.',
  'Once thriving, the metropolis has turned into a desolate wasteland unfit for life.',
  'The elite huddle safely inside the dome, enjoying a pure haven while turning the whole land into their test site, casting ordinary people aside.',
  'Despair and blight blanket the world.',
  'Countless souls are driven from their homes, struggling to survive amid the broken ruins.',
  'But you are the racer standing against this ruin.',
  'The roar of your engine is your cry of defiance; your spinning wheels, your blade of resistance.',
  'The city holds no place for you now — to retreat is to perish.',
  'You will pilot your ride through crumbling streets and barren badlands, racing onward straight to the forbidden heart of the Dome Fortress.',
  'Break through every blockade, shatter the tyrannical ecological core, end the cruel Aurora Sanctum Project.',
  'Break the cage with speed, and reclaim life for this wasted world!'
];
const chineseStoryPages=[
  "苍白的极光撕开天幕。穹顶要塞的「极光圣域计划」就此启动。",
  "钢铁堡垒悬于大地之上，借重塑世界之名，启动了足以改写万物生息的机器。",
  "异样的极光横扫都会。空气染毒，大地遭蚀，昼夜失序，万物凋零。",
  "昔日繁华的都会，如今只余一片生灵难栖的荒土。",
  "权贵安居于洁净的穹顶之内，却将整片大地划作试验场，任平民自生自灭。",
  "绝望与衰败席卷四方。",
  "无数人被逐出家园，在断壁残垣之间挣扎求生。",
  "而你，是迎着这片废墟而去的车手。",
  "引擎的怒吼，是你不屈的宣言。飞旋的车轮，是你反抗的锋刃。",
  "城中再无你的容身之处。退一步，便是绝路。",
  "你将驾车穿过崩塌的长街与荒原，直抵穹顶深处无人敢踏足的禁地。",
  "冲破重重封锁，击碎暴政的生态核心，终结残酷的极光圣域计划。",
  "以速度撞碎牢笼，为这片荒芜的世界夺回生机！"
];
let chineseStory=raceLocale.chinese;
const storyLanguageButton=el("story-language");
function updateStoryLanguageButton() {
  storyLanguageButton.textContent=chineseStory ? "语言 · 中文 / English" : "Language · English / 中文";
  storyLanguageButton.ariaChecked=String(chineseStory);
}
storyLanguageButton.onclick=()=>{
  chineseStory=!chineseStory;
  try { localStorage.setItem("apex-story-language",chineseStory ? "zh" : "en"); } catch {}
  raceLocale.select(chineseStory);
  updateStoryLanguageButton();
  updateRankDisplay();
  updateShortMainlineButton();
  updateTurboMode();
  updateDrivingMode();
  updateEngineUnlock();
  el("developer-mode").textContent=raceText(developerMode ? "开发者模式已开启 · ⌘Q" : "开发者模式 · ⌘Q");
  el("graphics-mode").textContent=raceText(simpleGraphics ? "画质 · 简洁模式" : "画质 · 写实");
  el("device-mode").textContent=raceText(mobileMode ? "操作 · 移动端" : "操作 · 电脑端");
  if(mobileMode)gyroStatus.textContent=raceText(tiltNeutral===null?"可用触屏方向键，或启用陀螺仪":"陀螺仪已启用");
  for(const option of homeBackgroundSelect.options)option.textContent=raceText(themes[Number(option.value)].name);
  el("garage-settings-status").hidden=true;
  document.dispatchEvent(new Event("race-language"));
  if(mapSelectionOpen)showMapSelection(mainlineSelection);
};
updateStoryLanguageButton();

let opening=null;

function startStory() {
  sound?.unlock();
  opening={elapsed:0,page:0,typed:0,lastKeystroke:-Infinity,pages:chineseStory ? chineseStoryPages : storyPages};
  el("story-text").lang=chineseStory ? "zh-CN" : "en";
  state="story";
  track=tracks[0];
  el("menu").hidden=true;
  el("hud").hidden=true;
  el("story").hidden=false;
  resetCaption(el("story-text"));
  el("story-hint").hidden=true;
  el("story").focus();
}

const storyReel=el("story").querySelector(".story-reel");
const quietCaptions=window.matchMedia?.("(prefers-reduced-motion: reduce)");
function revealCaption(element,duration=420) {
  if(quietCaptions?.matches || !element.animate) return;
  element.animate([{opacity:0,transform:"translateY(4px)"},{opacity:1,transform:"translateY(0px)"}],
    {duration,easing:"cubic-bezier(.23,.62,.32,1)"});
}
function resetCaption(element) {
  element.textContent="";
  element.removeAttribute("data-pending");
  if(element.id==="story-text") storyReel.hidden=true;
}
function fullCaption(element,line) {
  element.removeAttribute("data-pending");
  element.textContent=line;
}
// Make one or two short, stationary lines per shot. Break only at punctuation.
// Adjacent clauses share the original continuous clock and keystroke sounds.
function makeRoadCues(line) {
  if(!chineseStory)return raceLocale.captions(line,width);
  const limit=width<550 ? 24 : width<960 ? 31 : 37;
  const parts=line.match(/[^，。！？；、]+[，。！？；、]?/g) || [line];
  const cues=[];
  let start=0, end=0;
  for(let i=0;i<parts.length;i++){
    end+=parts[i].length;
    if(i===parts.length-1 || end-start+parts[i+1].length>limit ||
       (end-start>limit*.52 && /[。！？]$/.test(parts[i]))) {
      cues.push({start,end});
      start=end;
    }
  }
  if(cues.length>1 && cues.at(-1).end-cues.at(-1).start<7) {
    const tail=cues.pop();
    cues.at(-1).end=tail.end;
  }
  return cues;
}
function typeCaption(playback,line,element,visibleLength) {
  let start=0,end=line.length;
  if(element.id==="stage-story") {
    const cues=playback.cues??=makeRoadCues(line);
    const cue=cues.find(c=>visibleLength<=c.end) || cues.at(-1);
    start=cue.start;end=cue.end;
  }
  if(playback.cueStart!==start) {
    playback.cueStart=start;
    revealCaption(element,element.id==="stage-story"?240:500);
    if(element.id==="story-text") {
      storyReel.hidden=false;
      const current=playback.page+1, total=playback.pages.length;
      storyReel.firstElementChild.textContent=String(current).padStart(2,"0");
      storyReel.lastElementChild.textContent=String(total).padStart(2,"0");
      storyReel.style.setProperty("--story-progress",(100*current/total)+"%");
    }
  }
  element.dataset.pending=line.slice(visibleLength,end);
  element.textContent=line.slice(start,visibleLength);
}

function typeStoryLine(playback,line,element,dt,seconds,rate=chineseStory ? 18 : 38) {
  const previousLength=Math.floor(playback.typed);
  playback.typed=Math.min(line.length,playback.typed+dt*rate);
  const visibleLength=Math.floor(playback.typed);
  if(visibleLength<=previousLength) return;
  typeCaption(playback,line,element,visibleLength);
  if(seconds-playback.lastKeystroke>=.045 && line.slice(previousLength,visibleLength).trim()) {
    playback.lastKeystroke=seconds;
    sound?.play("storyKeystroke");
  }
}

function advanceStory() {
  if(state!=="story" || opening.elapsed<5) return;
  const line=opening.pages[opening.page];
  if(opening.typed<line.length) {
    opening.typed=line.length;
    typeCaption(opening,line,el("story-text"),line.length);
    return;
  }
  opening.page++;
  if(opening.page===opening.pages.length) {
    opening=null;
    el("story").hidden=true;
    start(0);
    run.countdown=0;
    run.cityLaunch=cityLaunchDuration;
    return;
  }
  opening.typed=0;
  opening.cueStart=undefined;
  resetCaption(el("story-text"));
}

function drawStory(dt) {
  const previousTime=opening.elapsed;
  opening.elapsed+=dt;
  sceneTime+=dt;
  const seconds=opening.elapsed;
  const citadel={x:245,y:235,z:870};
  cinema.opening(seconds,citadel);
  if(previousTime<3 && seconds>=3) sound?.play("storyShockwave");
  const pulse=Math.max(0,seconds-3);
  cloudKeep(1,citadel);
  if(pulse>0 && pulse<2.8) {
    const flash=ctx.createRadialGradient(width*.57,height*.37,0,width*.57,height*.37,height*.72);
    flash.addColorStop(0,"#efffff");
    flash.addColorStop(.28,"#99dfff80");
    flash.addColorStop(1,"#a389ff00");
    ctx.save();
    ctx.globalAlpha=.72*Math.exp(-pulse*3.8);
    ctx.fillStyle=flash;
    ctx.fillRect(0,0,width,height);
    ctx.restore();
    for(const [delay,thickness,color,opacity] of [[0,22,"#f0ffff",.95],[.08,110,"#7cbfff",.44],[.29,36,"#dab0ff",.74]]) {
      const age=pulse-delay;
      if(age<=0 || age>=2.45) continue;
      const radius=48+age*820;
      const edge=(step,offset)=>{
        const angle=step*Math.PI*2/72;
        return {x:citadel.x+Math.cos(angle)*(radius+offset),y:citadel.y-63-age*43,
          z:citadel.z+Math.sin(angle)*(radius+offset)};
      };
      for(let i=0;i<72;i++) {
        polygon([edge(i,0),edge(i+1,0),edge(i+1,thickness),edge(i,thickness)],color,
          opacity*(1-age/2.45),"light");
      }
    }
  }
  if(depthRenderer) {
    depthRenderer.setVehicleVisible(false);
    depthRenderer.draw(ctx,canvas.width,canvas.height,width,height,focal,{...tracks[5],fogDensity:.00044},{x:-.47,y:.56,z:.65});
    depthRenderer.setVehicleVisible(true);
  }
  cinema.openingFinish(seconds,citadel);
  if(seconds>=5) {
    const line=opening.pages[opening.page];
    typeStoryLine(opening,line,el("story-text"),dt,seconds);
    el("story-hint").hidden=false;
  }
}

el("story").onclick=advanceStory;
el("story-start").onclick=()=>{
  if(mainlineSelection || mainlineLoading || state!=="menu") return;
  const bounds=el("story-start").getBoundingClientRect();
  const flash=el("mainline-entry");
  const menu=el("menu");
  mainlineLoading=true;
  menu.inert=true;
  flash.style.setProperty("--entry-x",bounds.left+bounds.width/2+"px");
  flash.style.setProperty("--entry-y",bounds.top+bounds.height/2+"px");
  flash.hidden=false;
  setTimeout(()=>{
    showMapSelection(true);
    flash.classList.add("revealing");
  },1350);
  setTimeout(()=>{
    flash.hidden=true;
    flash.classList.remove("revealing");
    menu.inert=false;
    mainlineLoading=false;
  },1570);
};
const rankNames=["青铜","白银","黄金","钻石","群星","穹尽驰光"];
const rankSaveKey="apex-ranked-points";
const rankDivisionSize=100;
const rankTierSize=rankDivisionSize*4;
const maximumRankPoints=rankNames.length*rankTierSize-rankDivisionSize;
let rankPoints=0;
try {
  const savedPoints=Number(localStorage.getItem(rankSaveKey));
  if(Number.isSafeInteger(savedPoints)) rankPoints=Math.max(0,Math.min(maximumRankPoints,savedPoints));
} catch {}

const achievementSaveKey="apex-achievement-collection";
const rankAchievementSaveKey="apex-rank-achievement-peak";
let earnedAchievements=new Set();
let achievementCollectionLoaded=false;
let rankAchievementPeak=rankPoints;
try {
  const collection=JSON.parse(localStorage.getItem(achievementSaveKey));
  if(Array.isArray(collection)) {
    earnedAchievements=new Set(collection.filter(id=>typeof id==="string"));
    achievementCollectionLoaded=true;
  }
  const peak=Number(localStorage.getItem(rankAchievementSaveKey));
  if(Number.isSafeInteger(peak)) rankAchievementPeak=Math.max(rankPoints,clamp(peak,0,maximumRankPoints));
} catch {}
function rememberAchievement(id) {
  if(earnedAchievements.has(id)) return;
  earnedAchievements.add(id);
  try {localStorage.setItem(achievementSaveKey,JSON.stringify([...earnedAchievements]));} catch {}
}

function rankName() {
  const tier=Math.floor(rankPoints/rankTierSize);
  const division=Math.floor(rankPoints%rankTierSize/rankDivisionSize);
  return raceText(rankNames[tier])+" "+["I","II","III","IV"][division];
}

function updateRankDisplay() {
  const tier=Math.floor(rankPoints/rankTierSize);
  const emblem=el("rank-emblem");
  emblem.className="rank-emblem tier-"+tier;
  emblem.classList.toggle("rank-locked",!mainlineFinished);
  el("rank-max").disabled=!mainlineFinished;
  el("race-mode").disabled=!mainlineFinished;
  el("rank-name").textContent=mainlineFinished ? rankName() : raceText("排位未解锁");
  el("rank-points").textContent=!mainlineFinished ? raceText("通关主线后，排位胜利可获得段位积分") : rankPoints===maximumRankPoints ? rankPoints+raceText(" 分 · 已达最高段位") :
    rankPoints+raceText(" 分 · ")+(rankDivisionSize-rankPoints%rankDivisionSize)+raceText(" 分晋级");
  el("rank-progress").hidden=!mainlineFinished;
  el("rank-progress").value=rankPoints===maximumRankPoints ? rankDivisionSize : rankPoints%rankDivisionSize;
}

function saveRank(points) {
  const previousPoints=rankPoints;
  rankPoints=Math.min(maximumRankPoints,points);
  try {localStorage.setItem(rankSaveKey,String(rankPoints));} catch {}
  if(rankPoints>previousPoints) {
    for(let tier=0;tier<rankNames.length;tier++) {
      if(rankPoints>=tier*rankTierSize) rememberAchievement("rank-"+tier);
    }
  }
  rankAchievementPeak=Math.max(rankAchievementPeak,rankPoints);
  try {localStorage.setItem(rankAchievementSaveKey,String(rankAchievementPeak));} catch {}
  updateRankDisplay();
}

function awardRank(won) {
  const match=run.competition;
  if(!mainlineFinished || !won || !match || !match.ranked || match.rankAwarded) return "";
  match.rankAwarded=true;
  if(rankPoints===maximumRankPoints) return raceText(" · 已达最高段位");
  const cleanBonus=match.scrapes<10 ? 10 : 0;
  const turboBonus=match.turboUses>=5 ? 5 : 0;
  const gained=Math.min(20+cleanBonus+turboBonus,maximumRankPoints-rankPoints);

  const breakdown=[[raceText("排位胜利"),20],[raceText("少于 10 次擦碰"),cleanBonus],[raceText("使用至少 5 次氮气"),turboBonus]];
  let remaining=gained;
  for(const entry of breakdown) {
    entry[1]=Math.min(entry[1],remaining);
    remaining-=entry[1];
  }
  saveRank(rankPoints+gained);
  match.rankGain={gained,breakdown:breakdown.filter(([,points])=>points>0),rank:rankName()};
  return "";
}

el("rank-max").onclick=()=>{
  if(!mainlineFinished) return;
  saveRank(maximumRankPoints);
  const status=el("garage-settings-status");
  status.textContent=raceText("已晋升至 ")+rankName();
  status.hidden=false;
};
el("rank-reset").onclick=()=>{
  const reset=()=>{
    saveRank(0);
    const status=el("garage-settings-status");
    status.textContent=raceText("段位已重置为青铜 I · 0 分");
    status.hidden=false;
  };
  if(window.confirm(raceText("确定清空排位积分，恢复到青铜 I 吗？"))) reset();
};


function showVersusMenu() {
  showMenu();
  updateRankDisplay();
  el("menu").hidden=true;
  el("versus-menu").hidden=false;
  el(mainlineFinished ? "race-mode" : "free-race").focus?.();
}
el("versus-open").onclick=showVersusMenu;
el("versus-back").onclick=()=>{
  showMenu();
  el("versus-open").focus?.();
};
el("map-selection-back").onclick=()=>mainlineSelection ? showMenu() : showVersusMenu();
el("free-race").onclick=()=>{
  el("versus-menu").hidden=true;
  el("menu").hidden=false;
  showMapSelection(false);
};
el("mainline-skip").onclick=()=>{
  if(state!=="menu" || !mainlineSelection || mainlineLoading || mainlineUnlocked>=careerOrder.length-1) return;
  const next=mainlineUnlocked+1;
  saveMainlineProgress(next);
  launchMainline(careerOrder[next],el("mainline-skip"));
};

const garagePartStats={
  wing:{label:"极速",percent:3},
  exhaust:{label:"加速度",percent:8},
  suspension:{label:"撞墙失速",percent:6,direction:"−"}
};
const engineStats={
  3:{speed:5,acceleration:5,names:["薄雾","轻羽","晨风"]},
  4:{speed:15,acceleration:15,names:["潮涌","冰脊","云驰","星港","银轨","逆风","赤曜","极夜","远雷","长空"]},
  5:{speed:30,acceleration:25,names:["极光之心","穹光脉冲","星海回声","逐星跃迁","回光星环","星潮回流"]}
};
const legendaryEngineTraits=[
  {},
  {driftCharge:.02,trait:"漂移时氮气充能速度提升 2%，最快 5 秒充满"},
  {speed:40,acceleration:0,trait:"极速专精"},
  {speed:20,acceleration:20,turboTopSpeed:500/3.6*vehicleSpeedFactor,trait:"氮气基础喷射速度提升至 406.1 km/h"},
  {},
  {chargeDuringNitro:true,trait:"氮气喷射期间，漂移仍可充能"}
];
const engines=Object.entries(engineStats).flatMap(([rating,{names,speed,acceleration}])=>
  names.map((name,index)=>({id:rating+"-"+index,name,rating:Number(rating),speed,acceleration,
    ...(rating==="5" ? legendaryEngineTraits[index] : {})})));
const enginesById=new Map(engines.map(engine=>[engine.id,engine]));
const engineDrawCost=100;
const engineDuplicateRefund=50;
const enginePity4=10, enginePity5=30;
let engineDrawOpen=false;
let engineReveal=null;
const garageUpgradeCost=100;
const garageMaxLevel=5;
const garageRaceReward=200, mainlineStageReward=300, mainlineClearReward=3000;
const turboPrice=1000, turboLevelStep=7.5; // km/h per upgrade.
const stockTurboSpeed=450/3.6*vehicleSpeedFactor;
const garageSaveKey="apex-vehicle-garage";
let garageOpen=false;
let garageTime=0;
let garageSave;
try { garageSave=JSON.parse(localStorage.getItem(garageSaveKey)); } catch {}
const ownedEngines=Array.isArray(garageSave?.engines) ?
  [...new Set(garageSave.engines.filter(id=>enginesById.has(id)))] : [];
function loadPity(value,limit) {
  return Number.isInteger(value) ? clamp(value,0,limit-1) : 0;
}
const garage={
  engines:ownedEngines,
  installedEngine:ownedEngines.includes(garageSave?.installedEngine) ? garageSave.installedEngine : "",
  pity4:loadPity(garageSave?.pity4,enginePity4),
  pity5:loadPity(garageSave?.pity5,enginePity5),

  // Preserve previously paid core levels and their full refund value in old saves.
  nitroLevel:Number.isInteger(garageSave?.nitroLevel) ? clamp(garageSave.nitroLevel,0,garageMaxLevel) : Number(garageSave?.nitro===true),
  coins:Number.isSafeInteger(garageSave?.coins) && garageSave.coins>=0 ? garageSave.coins : 0,
  levels:Object.fromEntries(Object.keys(garagePartStats).map(part=>{
    const level=garageSave?.levels?.[part];
    return [part,Number.isInteger(level) ? clamp(level,0,garageMaxLevel) : 0];
  }))
};

function saveGarage() {
  try { localStorage.setItem(garageSaveKey,JSON.stringify(garage)); } catch {}
}

function renderEngineShowcase() {
  const showcase=el("engine-showcase");
  const legends=engines.filter(engine=>engine.rating===5);
  showcase.replaceChildren(...legends.map((engine,index)=>{
    const slide=document.createElement("article");
    slide.className="engine-showcase-slide";
    slide.style.setProperty("--showcase-delay",index*6+"s");
    const image=engineArtwork(engine);
    image.className="engine-showcase-art";
    image.alt=raceText(engine.name)+raceText("五星引擎外观");
    const copy=document.createElement("div");
    copy.className="engine-showcase-copy";
    const stars=document.createElement("span");
    stars.className="engine-showcase-stars";
    stars.textContent="★★★★★";
    const title=document.createElement("h3");
    title.textContent=raceText(engine.name);
    const stats=document.createElement("p");
    stats.textContent=raceText("极速 +")+engine.speed+raceText("% · 加速度 +")+engine.acceleration+"%";
    const trait=document.createElement("p");
    trait.className="engine-showcase-trait";
    trait.hidden=!engine.trait;
    trait.textContent=raceText(engine.trait || "");
    copy.replaceChildren(stars,title,stats,trait);
    slide.replaceChildren(image,copy);
    return slide;
  }));
  showcase.hidden=false;
}

function updateEngineDraw() {
  el("engine-balance").textContent=garage.coins.toLocaleString("zh-CN")+raceText(" 金币");
  el("engine-pity").textContent=raceText("四星保底 ")+garage.pity4+raceText(" / 10 · 五星保底 ")+garage.pity5+" / 30";
  el("engine-one").disabled=Boolean(engineReveal) || garage.coins<engineDrawCost;
  el("engine-ten").disabled=Boolean(engineReveal) || garage.coins<10*engineDrawCost;
}

function drawEngines(count) {
  const cost=count*engineDrawCost;
  if(!mainlineFinished || !engineDrawOpen || engineReveal || garage.coins<cost) return;
  el("engine-showcase").hidden=true;
  let refund=0;
  const cards=[];
  let highest=3;
  for(let draw=0;draw<count;draw++) {
    const {pity4,pity5}=garage;
    // If both deadlines would coincide, deliver the five-star one draw early.
    const forceFive=pity5>=enginePity5-1 || (pity5===enginePity5-2 && pity4===enginePity4-2);
    const roll=Math.random();
    const rating=forceFive ? 5 : pity4>=enginePity4-1 ? 4 : roll<.03 ? 5 : roll<.23 ? 4 : 3;
    highest=Math.max(highest,rating);
    const pool=engines.filter(engine=>engine.rating===rating);
    const engine=pool[Math.floor(Math.random()*pool.length)];
    garage.pity4=rating===4 ? 0 : Math.min(enginePity4-1,pity4+1);
    garage.pity5=rating===5 ? 0 : pity5+1;
    const duplicate=garage.engines.includes(engine.id);
    if(duplicate) refund+=engineDuplicateRefund;
    else garage.engines.push(engine.id);
    const card=document.createElement("li");
    card.className="engine-card stars-"+rating;
    const stars=document.createElement("span");
    stars.className="engine-card-stars";
    stars.textContent="★".repeat(rating);
    const name=document.createElement("strong");
    name.textContent=raceText(engine.name);
    const outcome=document.createElement("small");
    outcome.textContent=duplicate ? raceText("+50 金币") : raceText("新引擎");
    card.replaceChildren(stars,engineArtwork(engine),name,outcome);
    card.style.setProperty("--card-delay",draw*.115+"s");
    cards.push(card);
  }
  addGarageCoins(refund-cost);
  el("engine-results").replaceChildren();
  const flight=el("engine-flight");
  flight.className="stars-"+highest;
  const reveal={cards};
  engineReveal=reveal;
  if(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
    revealEngines();
    return;
  }
  flight.hidden=false;
  el("engine-skip").hidden=false;
  el("engine-back").hidden=true;
  updateEngineDraw();
  setTimeout(()=>{if(engineReveal===reveal) revealEngines();},2900);
}

function revealEngines(skip=false) {
  if(!engineReveal) return;
  const results=el("engine-results");
  results.classList.toggle("instant",skip);
  results.classList.toggle("ten-pull",engineReveal.cards.length===10);
  results.replaceChildren(...engineReveal.cards);
  engineReveal=null;
  el("engine-flight").hidden=true;
  el("engine-skip").hidden=true;
  el("engine-back").hidden=false;
  updateEngineDraw();
}
el("engine-skip").onclick=()=>revealEngines(true);

el("engine-open").onclick=()=>{
  if(!mainlineFinished || state!=="menu" || mainlineLoading || mapSelectionOpen || !el("race-draw").hidden) return;
  engineDrawOpen=true;
  renderEngineShowcase();
  el("menu").hidden=true;
  el("engine-draw").hidden=false;
  el("engine-results").replaceChildren();
  updateEngineDraw();
  el("engine-back").focus?.();
  showFirstVisit("engine");
};
el("engine-back").onclick=()=>{
  showMenu();
  el("engine-open").focus?.();
};
el("engine-one").onclick=()=>drawEngines(1);
el("engine-ten").onclick=()=>drawEngines(10);

function updateEngineInstallation() {
  const engine=enginesById.get(garage.installedEngine);
  el("garage-engine-stat").textContent=engine ?
    raceText(engine.name)+" · "+raceText("极速 +")+engine.speed+raceText("% · 加速度 +")+engine.acceleration+"%" :
    raceText("原厂引擎 · 已收藏 ")+garage.engines.length+" / "+engines.length;
}

function engineArtwork(engine) {
  const image=document.createElement("img");
  image.className="engine-artwork";
  image.src="engine-art/"+(engine.id || "stock")+".webp";
  image.alt="";
  image.decoding="async";
  return image;
}

function renderEngineLibrary() {
  el("engine-inventory").textContent=raceText("已收藏 ")+garage.engines.length+" / "+engines.length;
  const options=[{id:"",name:raceText("原厂引擎")},...engines.filter(engine=>garage.engines.includes(engine.id)).reverse()];
  el("engine-library-list").replaceChildren(...options.map(engine=>{
    const button=document.createElement("button");
    const installed=engine.id===garage.installedEngine;
    button.className="engine-card stars-"+(engine.rating ?? 0);
    button.type="button";
    const name=document.createElement("strong");
    name.textContent=(engine.rating ? "★".repeat(engine.rating)+" · " : "")+raceText(engine.name);
    const stats=document.createElement("small");
    stats.textContent=engine.rating ? raceText("极速 +")+engine.speed+raceText("% · 加速度 +")+engine.acceleration+"%" : raceText("原厂配置");
    const trait=document.createElement("span");
    trait.textContent=[raceText(engine.trait),installed ? raceText("已安装") : ""].filter(Boolean).join(" · ");
    button.replaceChildren(engineArtwork(engine),name,stats,trait);
    button.setAttribute?.("aria-pressed",String(installed));
    button.onclick=()=>{
      garage.installedEngine=engine.id;
      saveGarage();
      updateEngineInstallation();
      renderEngineLibrary();
      el("engine-library-list").querySelector?.('[aria-pressed="true"]')?.focus();
    };
    return button;
  }));
}

el("garage-engine").onclick=()=>{
  if(!garageOpen) return;
  el("garage").hidden=true;
  el("engine-library").hidden=false;
  renderEngineLibrary();
  el("engine-library-back").focus?.();
};
el("engine-library-back").onclick=()=>{
  el("engine-library").hidden=true;
  el("garage").hidden=false;
  el("garage-engine").focus?.();
};

function updateGarageUI() {
  updateEngineInstallation();
  el("garage-coins").textContent=garage.coins.toLocaleString("zh-CN")+raceText(" 金币");
  for(const [part,{label,percent,direction="+"}] of Object.entries(garagePartStats)) {
    const level=garage.levels[part];
    const maxed=level>=garageMaxLevel;
    el("garage-"+part+"-stat").textContent=level+" / "+garageMaxLevel+raceText(" 级 · ")+raceText(label)+" "+direction+(level*percent)+"%";
    const button=el("garage-"+part);
    button.disabled=maxed || garage.coins<garageUpgradeCost;
    button.textContent=maxed ? raceText("已满级") : button.disabled ? raceText("需要 100 金币") : raceText("升级 · 100 金币");
    button.setAttribute?.("aria-label",raceText(label)+" · "+button.textContent);
  }
  const purchase=el("garage-nitro");
  const maxed=Object.values(garage.levels).every(level=>level===garageMaxLevel);
  const level=garage.nitroLevel;
  const full=level===garageMaxLevel;
  purchase.disabled=full || (!level && !maxed) || garage.coins<turboPrice;
  const bonus=level*turboLevelStep;
  const fill=nitroFillTime(level);
  const time=level && !full ? fill+" → "+nitroFillTime(level+1) : String(fill);
  const charge=chineseStory ? " · 充满 "+time+" 秒" : " · Fill "+time+" s";
  const times=Array.from({length:garageMaxLevel},(_,i)=>nitroFillTime(i+1)).join(" / ");
  purchase.title=chineseStory ? "氮气 1–5 级基础充满时间 · "+times+" 秒" :
    "Base fill time at levels 1–5 · "+times+" s";
  const levelLabel=chineseStory ? "氮气 "+level+" 级" : "Nitro Lv. "+level;
  const price=chineseStory ? " · 1,000 金币" : " · 1,000 coins";
  if(full) purchase.textContent=levelLabel+" · +"+bonus+" km/h"+charge+" · "+raceText("已满级");
  else if(!level && !maxed) purchase.textContent=raceText("三个部件满级后可升级氮气")+charge;
  else purchase.textContent=(level ? levelLabel : raceText("升级氮气"))+
    " · +"+bonus+" → +"+(bonus+turboLevelStep)+" km/h"+charge+price;
  if(!full && (level || maxed) && garage.coins<turboPrice) purchase.textContent+=raceText("（余额不足）");
}

function addGarageCoins(amount) {
  garage.coins=Math.min(Number.MAX_SAFE_INTEGER,garage.coins+amount);
  saveGarage();
  updateGarageUI();
}

function rewardGarageCoins(amount=garageRaceReward) {
  if(developerMode) return "";
  addGarageCoins(amount);
  return " · +"+amount+raceText(" 金币");
}

for(const part of Object.keys(garagePartStats)) {
  el("garage-"+part).onclick=()=>{
    if(!garageOpen || garage.levels[part]>=garageMaxLevel || garage.coins<garageUpgradeCost) return;
    garage.levels[part]++;
    addGarageCoins(-garageUpgradeCost);
  };
}
el("garage-nitro").onclick=()=>{
  if(!garageOpen || el("garage-nitro").disabled) return;
  garage.nitroLevel++;
  addGarageCoins(-turboPrice);
};
el("garage-open").onclick=()=>{
  if(state!=="menu" || mainlineLoading || mapSelectionOpen || !el("race-draw").hidden) return;
  garageOpen=true;
  garageTime=0;
  el("menu").hidden=true;
  el("garage").hidden=false;
  document.body.classList.add("in-garage");
  updateGarageUI();
  el("garage-back").focus?.();
  showFirstVisit("garage");
};
el("garage-back").onclick=()=>{
  showMenu();
  el("garage-open").focus?.();
};
el("garage-grant").onclick=()=>{
  addGarageCoins(10000);
  const status=el("garage-settings-status");
  status.textContent=raceText("已获得 10,000 金币 · 余额 ")+garage.coins.toLocaleString("zh-CN");
  status.hidden=false;
};
el("garage-reset").onclick=()=>{
  const total=Object.values(garage.levels).reduce((sum,level)=>sum+level,0);
  for(const part of Object.keys(garagePartStats)) garage.levels[part]=0;
  const refund=total*garageUpgradeCost;
  addGarageCoins(refund);
  const status=el("garage-settings-status");
  status.textContent=refund ? raceText("改装已重置 · 返还 ")+refund+raceText(" 金币") : raceText("车辆已是原厂配置");
  status.hidden=false;
};

let pendingReset=null;
function confirmReset(message,action,finalMessage="") {
  pendingReset={action,finalMessage};
  const dialog=el("reset-dialog");
  el("reset-message").textContent=message;
  el("reset-confirm").textContent=finalMessage ? raceText("继续") : raceText("确认重置");
  dialog.returnValue="";
  dialog.showModal();
}

el("reset-dialog").onclose=()=>{
  const reset=pendingReset;
  pendingReset=null;
  if(!reset || el("reset-dialog").returnValue!=="confirm") return;
  if(reset.finalMessage) confirmReset(reset.finalMessage,reset.action);
  else reset.action();
};

el("engine-reset").onclick=()=>{
  const status=el("garage-settings-status");
  if(!garage.engines.length) {
    status.textContent=raceText("当前没有收藏的引擎");
    status.hidden=false;
    return;
  }
  confirmReset(raceText("确定清空所有抽到的引擎？车辆会恢复原厂引擎。"),()=>{
    garage.engines.length=0;
    garage.installedEngine="";
    saveGarage();
    updateEngineInstallation();
    status.textContent=raceText("引擎收藏已清空 · 已恢复原厂引擎");
    status.hidden=false;
  });
};

el("nitro-reset").onclick=()=>{
  const refund=garage.nitroLevel*turboPrice;
  garage.nitroLevel=0;
  addGarageCoins(refund);
  const status=el("garage-settings-status");
  status.textContent=refund ? raceText("氮气升级已重置 · 返还 ")+refund+raceText(" 金币") : raceText("氮气已是原厂配置");
  status.hidden=false;
};

el("game-reset").onclick=()=>confirmReset(raceText("重置游戏会清空主线和关卡记录、金币、引擎、保底及全部车辆养成。"),()=>{
  const keys=[garageSaveKey,"apex-circuit-dream-v1","apex-mainline-progress","apex-mainline-finished",
    raceResultsSaveKey,achievementSaveKey,"apex-engine-unlocked",onboardingKey,"apex-chapter-two","apex-story-language","apex-short-mainline",
    "apex-home-background","apex-turbo-mode","apex-assist-driving","apex-simple-graphics","apex-rain","apex-device-mode","apex-dream-muted",musicVolumeKey,engineVolumeKey,driftVolumeKey];
  try {
    for(const key of keys) localStorage.removeItem(key);
  } catch {
    const status=el("garage-settings-status");
    status.textContent=raceText("无法清除本地存档，请检查浏览器的存储权限。");
    status.hidden=false;
    return;
  }
  window.location.reload();
},raceText("确定删除游戏存档并重新开始？"));

function showMenu() {
  el("mobile-controls").hidden=true;
  el("achievement-gallery").hidden=true;
  leaveDuel();
  engineDrawOpen=false;
  engineReveal=null;
  updateEngineUnlock();
  el("engine-draw").hidden=el("engine-flight").hidden=el("engine-skip").hidden=el("engine-library").hidden=true;
  el("engine-back").hidden=false;
  updateRankDisplay();
  el("garage-back").hidden=false;
  el("versus-menu").hidden=true;
  garageOpen=false;
  el("garage").hidden=true;
  document.body.classList.remove("in-garage");
  el("garage-settings-status").hidden=true;
  routeUnlock=null;
  el("route-unlock").hidden=true;
  poemEnding=null;
  el("ending").hidden=true;
  el("ending-poem").hidden=false;
  raceDrawToken++;
  el("story").hidden=true;
  el("error-failure").hidden=true;
  el("race-draw").hidden=true;
  state = "menu";
  track = tracks[0];
  el("menu").hidden = false;
  el("home-settings").open=false;
  el("hud").hidden = el("overlay").hidden = true;
  document.body.classList.remove("play");
  mapSelectionOpen=false;
  homePreviewTime=0;
  mainlineSelection=false;
  chapterTwo?.updateMenu(false);
  const menu=el("menu");
  menu.classList.remove("mainline-selection","mainline-unfinished","mainline-restored","signal-lost");
  menu.classList.add("home-screen");
  el("tracks").classList.remove("mainline-route");
  el("tracks").replaceChildren();
  el("map-selection-back").hidden=true;
  el("mainline-skip").hidden=true;
}

let shortMainline=false;
try { shortMainline=localStorage.getItem("apex-short-mainline")==="true"; } catch {}
const shortMainlineButton=el("short-mainline");
function updateShortMainlineButton() {
  shortMainlineButton.textContent=raceText("主线短地图 · ")+(shortMainline ? raceText("开") : raceText("关"));
  shortMainlineButton.ariaChecked=String(shortMainline);
}
shortMainlineButton.onclick=()=>{
  shortMainline=!shortMainline;
  try { localStorage.setItem("apex-short-mainline",String(shortMainline)); } catch {}
  updateShortMainlineButton();
  if(mainlineSelection) {
    track=mainlineTrack(track.index,shortMainline);
    showMapSelection(true);
  }
};
updateShortMainlineButton();

let mainlineSelection=false;
let mapSelectionOpen=false;
let homePreviewTime=0;
let mainlineUnlocked=0;
let mainlineFinished=false;
let routeUnlock=null;
try {
  const progress=Number(localStorage.getItem("apex-mainline-progress"));
  if(Number.isInteger(progress)) mainlineUnlocked=clamp(progress,0,careerOrder.length-1);
  const finished=localStorage.getItem("apex-mainline-finished");
  mainlineFinished=finished==="true" || (finished===null && mainlineUnlocked===careerOrder.length-1 && Boolean(best[7]));
} catch {}

function updateEngineUnlock() {
  const button=el("engine-open");
  button.disabled=!mainlineFinished;
  el("engine-open-label").textContent=raceText("引擎抽卡");
  el("engine-entry-note").textContent=mainlineFinished ? "" :
    raceText("引擎抽卡 · 主线通关解锁").split(" · ").pop();
}

function setMainlineFinished(finished) {
  mainlineFinished=finished;
  if(finished) rememberAchievement("rank-0");
  updateEngineUnlock();
  updateRankDisplay();
  try { localStorage.setItem("apex-mainline-finished",String(finished)); } catch {}
}

function saveMainlineProgress(unlocked) {
  mainlineUnlocked=unlocked;
  try { localStorage.setItem("apex-mainline-progress",String(unlocked)); } catch {}
}

el("mainline-complete").onclick=()=>{
  if(state!=="menu" || mainlineLoading) return;
  saveMainlineProgress(careerOrder.length-1);
  setMainlineFinished(true);
  awardAllMainlineAchievements();
  el("home-settings").open=false;
  showMapSelection(true);
};

el("mainline-reset").onclick=()=>{
  if(!window.confirm(raceText("要重置主线解锁进度吗？关卡会恢复到仅第一关开放。"))) return;
  if(!window.confirm(raceText("最后确认：确定重新锁定后续主线关卡？"))) return;
  saveMainlineProgress(0);
  setMainlineFinished(false);
  track=tracks[0];
  if(mapSelectionOpen) showMapSelection(mainlineSelection);
};
let assistDriving=false;
try { assistDriving=localStorage.getItem("apex-assist-driving")==="true"; } catch {}
let speedScale=1;
try {
  const stored=localStorage.getItem("apex-turbo-mode");
  if(stored==="true" || stored==="2") speedScale=2;
  if(stored==="3") speedScale=3;
} catch {}
const musicVolumeKey="apex-music-volume";
const engineVolumeKey="apex-engine-volume";
const driftVolumeKey="apex-drift-volume";
function bindVolume(id,key,apply) {
  const slider=el(id);
  const output=el(id+"-value");
  function update() {
    const percent=Number(slider.value);
    output.textContent=percent+"%";
    slider.ariaValueText=percent+"%";
    apply?.(percent/100);
  }
  try {
    const saved=localStorage.getItem(key);
    if(saved!=null && saved.trim()!=="" && Number.isFinite(Number(saved)))
      slider.value=String(clamp(Math.round(Number(saved)),0,100));
  } catch {}
  slider.oninput=()=>{
    update();
    try { localStorage.setItem(key,slider.value); } catch {}
  };
  update();
}
bindVolume("music-volume",musicVolumeKey,sound?.setMusicVolume);
bindVolume("engine-volume",engineVolumeKey,sound?.setEngineVolume);
bindVolume("drift-volume",driftVolumeKey,sound?.setDriftVolume);

const turboButton=el("turbo-mode");
function updateTurboMode() {
  turboButton.value=String(speedScale);
  const label=speedScale===1 ? raceText("关") : speedScale+raceText(" 倍速");
  el("turbo-value").textContent=label;
  turboButton.ariaValueText=label;
}
turboButton.oninput=()=>{
  speedScale=Number(turboButton.value);
  try { localStorage.setItem("apex-turbo-mode",String(speedScale)); } catch {}
  updateTurboMode();
};
updateTurboMode();

const drivingModeButton=el("driving-mode");
function updateDrivingMode() {
  drivingModeButton.textContent=assistDriving ? raceText("驾驶方式 · 辅助驾驶") : raceText("驾驶方式 · 原版");
  drivingModeButton.ariaChecked=String(assistDriving);
}
drivingModeButton.onclick=()=>{
  assistDriving=!assistDriving;
  try { localStorage.setItem("apex-assist-driving",String(assistDriving)); } catch {}
  updateDrivingMode();
};
updateDrivingMode();

const mainlineNodeOffsets=[18,-65,53,-20,68,-53,29,-74,11];
let mainlineLoading=false;

function launchMainline(index,button) {
  if(mainlineLoading || state!=="menu") return;
  mainlineLoading=true;
  const menu=el("menu");
  const flash=el("mainline-load");
  const bounds=button.getBoundingClientRect();
  flash.style.setProperty("--launch-x",(bounds.left+bounds.width/2)+"px");
  flash.style.setProperty("--launch-y",(bounds.top+bounds.height/2)+"px");
  el("mainline-load-label").textContent=raceText("正在载入 · ")+raceText(mainlineTrack(index,shortMainline).name);
  menu.inert=true;
  flash.hidden=false;
  sound?.unlock();
  sound?.play("storyShockwave",.34);
  setTimeout(()=>{
    if(index===0 && !developerMode) startStory();
    else start(index);
  },2050);
  setTimeout(()=>{
    flash.hidden=true;
    menu.inert=false;
    mainlineLoading=false;
  },3200);
}

function showMapSelection(mainline) {
  mapSelectionOpen=true;
  el("menu").classList.remove("home-screen");
  chapterTwo?.updateMenu(false);
  mainlineSelection=mainline;
  const signalLost=mainline && mainlineUnlocked>=careerOrder.indexOf(errorWorld) &&
    mainlineUnlocked<careerOrder.indexOf(7);
  el("menu").classList.toggle("mainline-selection",mainline);
  el("menu").classList.toggle("signal-lost",signalLost);
  el("menu").classList.toggle("mainline-unfinished",mainline && !mainlineFinished);
  el("menu").classList.toggle("mainline-restored",mainline && mainlineFinished);
  el("tracks").classList.toggle("mainline-route",mainline);
  el("map-selection-title").textContent=signalLost ? errorHudText(raceText("主线选关 系统离线")) : mainline ? raceText("主线选关") : raceText("自由竞速");
  el("map-selection-back").hidden=false;
  el("mainline-skip").hidden=!mainline || mainlineUnlocked>=careerOrder.length-1;
  el("tracks").replaceChildren(...(developerMode || mainline ? careerOrder : selectableMaps).map((i,position) => {
    const item=mainlineTrack(i,mainline && shortMainline);
    const button = document.createElement("button");
    button.className = "card";
    button.type = "button";
    if(mainline) {
      const offset=mainlineNodeOffsets[position];
      const rise=(mainlineNodeOffsets[position+1] ?? offset)-offset;
      button.style.setProperty("--node-offset",offset+"px");
      button.style.setProperty("--link-width",Math.hypot(44,rise)+"px");
      button.style.setProperty("--link-angle",Math.atan2(rise,44)+"rad");
    }
    if(signalLost && i!==errorWorld) {
      button.disabled=true;
      button.classList.add("locked-stage");
      button.innerHTML=raceText('<strong>信号丢失</strong><small>')+errorHudText(raceText("正在检索地图信号"))+'</small>';
      return button;
    }
    if(mainline && !signalLost && !developerMode && position>mainlineUnlocked) {
      button.disabled=true;
      button.classList.add("locked-stage");
      button.innerHTML=raceText("<strong>密钥缺失</strong><small>未破译数据</small>");
      return button;
    }
    button.dataset.panorama=String(i);
    button.style.setProperty("--tint",item.tint);
    button.innerHTML = `<small>${raceText(item.area)} · ${item.bends.length} ${chineseStory?"弯":"turns"} · ${(item.length/1000).toFixed(1)} km</small><strong>${raceText(item.name)}</strong><span>${mainline && !shortMainline && best[i] ? raceText("最佳 ") + time(best[i]) + "　↗" : raceText("开始比赛　↗")}</span>`;
    button.onclick = () => {
      if(mainline) launchMainline(i,button);
      else start(i,null,null,!mainline && selectableMaps.includes(i));
    };
    button.onpointerenter = () => { track = item; };
    button.onfocus = () => { track = item; };
    return button;
  }));
}

let developerMode=false;

function toggleDeveloperMode() {
  if(state!=="menu") return;
  developerMode=!developerMode;
  const button=el("developer-mode");
  button.ariaChecked=String(developerMode);
  button.textContent=developerMode ? raceText("开发者模式已开启 · ⌘Q") : raceText("开发者模式 · ⌘Q");
  if(!developerMode && !selectableMaps.includes(track.index)) track=tracks[0];
  if(mapSelectionOpen) showMapSelection(mainlineSelection);
}

el("developer-mode").onclick=toggleDeveloperMode;

function jumpToFinalStretch() {
  if(!developerMode) return;
  run.s=run.core ? run.core.start+5 : track.length-150;
  const road=point(run.s);
  run.lateral=run.steering=run.impact=run.driftBlend=0;
  run.driftArmed=run.driftGrace=run.curbSide=0;
  run.verticalSpeed=0;
  run.airborne=run.drift=false;
  resetDriftInput();
  run.cruise=null;
  run.heading=run.velocityHeading=run.cameraHeading=road.h;
  run.pitch=Math.atan2(point(run.s+2).y-point(run.s-2).y,4);
  run.height=roadContact(run.s,road.h,run.pitch).floor;
  run.previous=null;
  if(run.rival) run.rival=makeRival(run.s-18);
}

const raceDrivers=[
  {name:"赤影",speed:96,lane:-10,color:"#d26b83"},
  {name:"银翼",speed:93,lane:10,color:"#b5c5e3"},
  {name:"星火",speed:90,lane:-6,color:"#edac6c"},
  {name:"极光",speed:87,lane:6,color:"#72ceda"},
  {name:"流光",speed:84,lane:-3,color:"#aa8ee8"},
  {name:"夜航",speed:81,lane:3,color:"#6692c8"}
];

const raceMapPool=[...selectableMaps];
const homePreviewMaps=selectableMaps.filter(index=>index!==errorWorld && index!==7);
let homeBackgroundMap=0;
try {
  const savedBackground=localStorage.getItem("apex-home-background");
  const index=Number(savedBackground);
  if(savedBackground!==null && homePreviewMaps.includes(index)) homeBackgroundMap=index;
} catch {}
const homeBackgroundSelect=el("home-background-map");
homeBackgroundSelect.replaceChildren(...homePreviewMaps.map(index=>{
  const option=document.createElement("option");
  option.value=String(index);
  option.textContent=raceText(themes[index].name);
  return option;
}));
homeBackgroundSelect.value=String(homeBackgroundMap);
homeBackgroundSelect.onchange=()=>{
  const index=Number(homeBackgroundSelect.value);
  if(!homePreviewMaps.includes(index)) return;
  homeBackgroundMap=index;
  homePreviewTime=0;
  try {localStorage.setItem("apex-home-background",String(index));} catch {}
};
let raceDrawToken=0;
const eliminationInterval=25;
const singleRaceCourses=new Map();

function singleRaceCourse(index,battle=false,headToHead=false) {
  const distance=battle || headToHead ? 10000 : 30000;
  const key=distance+":"+index;
  if(!singleRaceCourses.has(key)) {
    singleRaceCourses.set(key,makeTrack({...themes[index],exactLength:true},index,distance+(index===1 ? 48 : 0)));
  }
  return singleRaceCourses.get(key);
}

const rankedCourses=new Map();
const rankedForkMaps=new Set([0,3]);
const rankedForkSpan=192;


function rankedCourse(index) {
  if(rankedCourses.has(index)) return rankedCourses.get(index);
  const theme={...themes[index],rankedTurnScale:index===4 ? .68 : undefined};
  const course=makeTrack(theme,index,3800,false,true);
  if(!course.fork && rankedForkMaps.has(index)) {
    let straightStart=0;
    for(const bend of course.bends) {
      const start=Math.ceil((straightStart+24)/4)*4;
      const end=start+rankedForkSpan;
      if(start>=200 && end<bend.start-24 && end<course.length-700 &&
          !course.features.some(feature=>feature.start<end+24 && feature.start+feature.span>start-24)) {
        course.fork={start,end};
        break;
      }
      straightStart=bend.end;
    }
  }
  rankedCourses.set(index,course);
  return course;
}

const battleTarget=20;

function startSingleRace(index,battle=false,ranked=false,headToHead=false) {
  raceDrawToken++;
  el("race-draw").hidden=true;
  start(index,{
    elimination:!battle && !headToHead,battle,headToHead,ranked,scrapes:0,turboUses:0,knockouts:0,lap:1,route:[index],stage:0,times:[],clock:0,nextCut:eliminationInterval,
    playerPace:72,opponents:(headToHead ? raceDrivers.slice(0,1) : raceDrivers).map((driver,order)=>({
      ...driver,stage:0,s:0,pace:0,finishTime:null,phase:order*Math.PI/3,baseLane:driver.lane,respawnAt:0,pinTime:0
    }))
  });
}

function restartCompetition(race) {
  if(race.elimination || race.battle || race.headToHead) startSingleRace(race.route[0],race.battle,race.ranked,race.headToHead);
  else startRace(race.route,false,race.ranked);
}

function startRankedRace() {
  if(!mainlineFinished) return;
  const modes=[false,true,"battle","headToHead"];
  startRace(null,modes[Math.floor(Math.random()*modes.length)],true);
}

function startRace(route,singleMode=false,ranked=false) {
  if(route?.length===3 && new Set(route).size===3 && route.every(index=>raceMapPool.includes(index))) {
    raceDrawToken++;
    for(const index of route) {
      const course=rankedCourse(index);
      if(!compactDevice || index!==route[2])for(const image of coursePanoramas(course)) image.decode?.().catch(()=>{});
    }
    el("race-draw").hidden=true;
    start(route[0],{route,ranked,stage:0,times:[],clock:0,scrapes:0,turboUses:0,opponents:raceDrivers.map(driver=>({
      ...driver,stage:0,s:0,pace:0,finishTime:null
    }))});
    return;
  }
  sound?.unlock();
  const available=raceMapPool.slice();
  const picks=Array.from({length:singleMode ? 1 : 3},()=>available.splice(Math.floor(Math.random()*available.length),1)[0]);
  const ticket=++raceDrawToken;
  el("versus-menu").hidden=true;
  const picker=el("race-draw");
  picker.hidden=false;
  el("race-draw-title").textContent=(ranked ? raceText("排位 · ") : "")+
    (singleMode==="headToHead" ? raceText("对决赛 1v1 · 10 公里") : singleMode==="battle" ? raceText("战斗模式") : singleMode ? raceText("淘汰赛") : raceText("竞速模式"))+raceText(" · 抽取赛道");
  picker.classList.toggle("single-draw",Boolean(singleMode));
  el("race-reel-1").hidden=el("race-reel-2").hidden=Boolean(singleMode);
  if(state==="raceResult") el("overlay").hidden=true;
  let locked=0;
  for(let slot=0;slot<picks.length;slot++) {
    const reel=el("race-reel-"+slot);
    reel.classList.remove("locked");
    const stop=16+slot*7;
    function spin(tick) {
      if(ticket!==raceDrawToken) return;
      reel.textContent=raceText(themes[tick===stop ? picks[slot] : raceMapPool[(tick+slot*3)%raceMapPool.length]].name);
      if(tick===stop) {
        reel.classList.add("locked");
        locked++;
        if(locked===picks.length) {
          setTimeout(()=>{
            if(ticket!==raceDrawToken) return;
            if(singleMode) startSingleRace(picks[0],singleMode==="battle",ranked,singleMode==="headToHead");
            else startRace(picks,false,ranked);
          },650);
        }
        return;
      }
      if(!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
        reel.animate?.([{transform:"translateY(9px)",opacity:.62},{transform:"translateY(0)",opacity:1}],
          {duration:100,easing:"ease-out"});
      }
      setTimeout(()=>spin(tick+1),55+Math.max(0,tick-stop+6)*16);
    }
    spin(0);
  }
}

el("race-draw-cancel").onclick=showVersusMenu;

function raceFinishDistance(course=track) {
  return course.length-(course.index===1 ? 48 : 0);
}

function advanceCompetitivePace(race,dt) {
  race.clock+=dt;
  race.playerPace=mix(race.playerPace,clamp(run.speed/(run.speedScale*vehicleSpeedFactor),60,122),1-Math.exp(-dt/1.8));
  if(race.clock<race.nextSurge || run.transition) return;
  race.nextSurge=race.clock+16+Math.random()*12;
  const candidates=race.opponents.filter(driver=>driver.stage===race.stage && !driver.respawnAt &&
    driver.finishTime===null && driver.s<=run.s+8 && run.s-driver.s<135*run.speedScale);
  if(!candidates.length || Math.random()>=.72) return;
  race.surgeDriver=candidates[Math.floor(Math.random()*candidates.length)];
  race.surgeUntil=race.clock+4;
  race.cleanTime=0;
}

const raceResultsSaveKey="apex-ai-race-results";
let recentRaceResults={race:[],elimination:[]};
try {
  const results=JSON.parse(localStorage.getItem(raceResultsSaveKey));
  for(const mode of ["race","elimination"]) {
    if(Array.isArray(results?.[mode])) recentRaceResults[mode]=results[mode].filter(value=>typeof value==="boolean").slice(-20);
  }
} catch {}
function opponentStrength(race) {
  if(race.battle) return 1;
  const results=recentRaceResults[race.elimination ? "elimination" : "race"];
  const rate=(7+results.filter(Boolean).length)/(10+results.length);
  return clamp(1+(rate-.7)*.30,.94,1.06);
}
function recordRaceResult(race,won) {
  if(race.battle || race.resultRecorded || developerMode) return;
  race.resultRecorded=true;
  const mode=race.elimination ? "elimination" : "race";
  recentRaceResults[mode].push(won);
  recentRaceResults[mode]=recentRaceResults[mode].slice(-20);
  try {localStorage.setItem(raceResultsSaveKey,JSON.stringify(recentRaceResults));} catch {}
}

function competitivePace(race,driver,course,dt) {
  const scale=run.speedScale*vehicleSpeedFactor;
  const opening=1-smoothMemory((race.clock-3)/5);
  const passing=race.clock<race.surgeUntil;
  const surging=passing && race.surgeDriver===driver;
  const cleanPass=passing ? 0 : smoothMemory((race.cleanTime-4)/3);
  const bend=course.bends.find(bend=>bend.end>=driver.s && bend.start<driver.s+65*scale);
  const bendPace=bend ? 3+bend.type*.45 : 0;
  const passPhase=race.clock*.26+driver.phase*.42;
  const formation=66*Math.sin(passPhase)-8+22*Math.cos(driver.phase)-26*cleanPass;
  const desiredGap=formation*(race.battle ? .42 : 1)*scale;
  const pursuit=clamp((desiredGap-(driver.s-run.s))/scale*.17,-23,22);
  const openingPace=opening*(16+7*Math.cos(driver.phase));
  const strength=race.aiStrength ?? opponentStrength(race);
  const driverSkill=1+(driver.speed-88.5)*.0015;
  const target=clamp(race.playerPace+pursuit+openingPace-bendPace+(surging ? 32 : 0),58,surging ? 146 : 130)*scale*strength*driverSkill;
  return mix(driver.pace,target,1-Math.exp(-(1.6+opening*1.6)*dt));
}

function advanceRaceOpponents(dt) {
  const race=run.competition;
  advanceCompetitivePace(race,dt);
  for(const opponent of race.opponents) {
    if(opponent.finishTime!==null) continue;
    const course=rankedCourse(race.route[opponent.stage]);
    const goal=raceFinishDistance(course);
    const limit=course.index===errorWorld ? errorSpeedLimit : topSpeedLimit;
    const finalLeg=opponent.stage===race.route.length-1;
    const target=Math.min(limit,opponent.speed*paceScale);
    const pace=target*run.speedScale*.79*.94;
    opponent.pace=opponent.stage===race.stage && !run.transition ?
      competitivePace(race,opponent,course,dt) : mix(opponent.pace,pace,1-Math.exp(-1.7*dt));
    let distance=opponent.pace*dt;
    if(boostRemaining()>0 && opponent.stage===race.stage && opponent.s<=run.s) {
      distance=Math.min(distance,Math.max(0,run.s-opponent.s-.01));
    }
    if(finalLeg) {
      const remaining=goal-opponent.s;
      opponent.s=Math.min(goal,opponent.s+distance);
      if(opponent.s>=goal) opponent.finishTime=race.clock-dt+remaining/Math.max(opponent.pace,.001);
    } else if(opponent.s+distance<goal) {
      opponent.s+=distance;
    } else {
      opponent.stage++;
      opponent.s=opponent.s+distance-goal;
    }
  }
}

function racePositions() {
  const race=run.competition;
  return [...race.opponents,{player:true,s:run.s,stage:race.stage,finishTime:race.finishTime??null}]
    .sort((a,b)=>(a.finishTime??Infinity)-(b.finishTime??Infinity) ||
      b.stage-a.stage || b.s-a.s);
}

function finishElimination(rank) {
  const race=run.competition;
  race.rank=rank;
  recordRaceResult(race,rank===1);
  state="raceResult";
  run.speed=0;
  const reward=rewardGarageCoins();
  sound?.play("finish");
  overlay(rank===1 ? raceText("淘汰赛冠军") : raceText("淘汰赛 · 第 ")+rank+raceText(" 名"),
    raceText(track.name)+" · "+time(race.clock)+reward+awardRank(rank===1),[
      [raceText("重新匹配"),()=>race.ranked ? startRankedRace() : startRace(null,true)],[raceText("原赛道重赛"),()=>startSingleRace(race.route[0],false,race.ranked)],
      [raceText("返回主界面"),showMenu]
    ]);
}

function advanceSingleRace(dt,previousS=run.s,previousLane=run.lateral) {
  const race=run.competition;
  advanceCompetitivePace(race,dt);
  const goal=raceFinishDistance();
  for(const driver of race.opponents) {
    if(driver.finishTime!==null) continue;
    if(driver.respawnAt>0) {
      if(race.clock+1e-9<driver.respawnAt) continue;
      driver.s=Math.max(0,run.s-150);
      driver.pace=0;
      driver.respawnAt=0;
      driver.pinTime=0;
    }
    driver.pace=competitivePace(race,driver,track,dt);
    let next=driver.s+driver.pace*dt;
    const boosting=boostRemaining()>0;
    if(boosting && driver.s<=run.s) next=Math.min(next,Math.max(driver.s,run.s-.01));
    const lane=driver.baseLane+Math.sin(race.clock*.21+driver.phase)*1.35;
    if(race.battle && battleContact(race,driver,next,lane,previousS,previousLane,dt)) {
      if(race.knockouts>=battleTarget) {
        finishBattle();
        return;
      }
      continue;
    }
    if(!race.battle && next>=goal) driver.finishTime=race.clock-dt+(goal-driver.s)/driver.pace;
    driver.s=Math.min(goal,next);
    if(!race.battle) driver.lane=mix(driver.lane,lane,1-Math.exp(-1.8*dt));
  }
  if(race.battle) {
    if(run.s>=goal) {
      run.s=goal;
      run.transition={kind:"racePortal",time:0,duration:1.8,switched:false};
    }
    return;
  }
  if(run.s>=goal) race.finishTime=race.clock-dt+dt*clamp((goal-previousS)/Math.max(.0001,run.s-previousS),0,1);
  const positions=racePositions();
  if(positions[0].s>=goal) {
    if(race.headToHead) finishHeadToHead(positions.findIndex(driver=>driver.player)+1);
    else finishElimination(positions.findIndex(driver=>driver.player)+1);
    return;
  }
  if(race.headToHead) return;
  if(race.clock+1e-8<race.nextCut) return;
  race.nextCut+=eliminationInterval;
  const last=positions.at(-1);
  if(last.player) {
    finishElimination(positions.length);
    return;
  }
  race.opponents.splice(race.opponents.indexOf(last),1);
  notice=raceText(last.name)+raceText(" 已淘汰");
  noticeTime=3;
  if(!race.opponents.length) finishElimination(1);
}

function battleContact(race,driver,next,lane,previousS,previousLane,dt) {
  const relativeStart=previousS-driver.s;
  const relativeEnd=run.s-next;
  const nextLane=mix(driver.lane,lane,1-Math.exp(-1.8*dt));
  // Compare both cars in the same road coordinates where the two
  // route meshes still form one piece of tarmac.
  const branch=Math.sign(driver.baseLane??driver.lane)||1;
  const fork=forkAt(track,run.s);
  const apron=fork && run.s<fork.nose && !run.forkSide;
  const shift=apron ? branch*forkOffsetAt(fork,next) : 0;
  const acrossStart=previousLane-driver.lane-(apron ? branch*forkOffsetAt(fork,driver.s) : 0);
  const acrossEnd=run.lateral-nextLane-shift;
  const longitudinalReach=carHalfLength*2+.22;
  const lateralReach=carHalfWidth*2+.24;
  let entry=0, exit=1;
  for(const [start,end,reach] of [[relativeStart,relativeEnd,longitudinalReach],[acrossStart,acrossEnd,lateralReach]]) {
    const delta=end-start;
    if(delta===0) {
      if(Math.abs(start)>reach) entry=Infinity;
      continue;
    }
    const first=(-reach-start)/delta;
    const last=(reach-start)/delta;
    entry=Math.max(entry,Math.min(first,last));
    exit=Math.min(exit,Math.max(first,last));
  }
  const split=separateTier(run.pathFork,branch) ||
    fork && run.forkSide && branch!==run.forkSide && forkOffsetAt(fork,run.s)>.1;
  const close=!split && entry<=exit && (!run.airborne && !canyonAt(track,driver.s) || Math.abs(run.height-rivalPose(driver.s,driver.lane,0,branch).y)<1.3);
  const side=Math.sign(-acrossStart) || Math.sign(run.steering) || 1;
  const wall=roadHalfWidth-curbWidth-carHalfWidth;
  const inward=Math.max(run.steering*side,(run.lateral-previousLane)*side/dt*.16);
  const pushing=close && Math.abs(relativeEnd)<longitudinalReach+1 && inward>.10;

  if(pushing) {
    const press=clamp(inward,.25,1);
    const desiredLane=run.lateral-shift+side*(lateralReach-.16);
    driver.lane=clamp(side*Math.max(driver.lane*side+press*6.8*dt,desiredLane*side),-wall,wall);
    run.lateral=side*Math.min(run.lateral*side,(driver.lane+shift)*side-lateralReach+.12);
    driver.s=Math.min(raceFinishDistance()-.01,Math.max(0,run.s+clamp(driver.s-previousS,-2.6,2.6)));
    driver.pace=run.speed;
  } else if(close && Math.abs(relativeEnd)<longitudinalReach) {
    // Make ordinary contact separate the cars instead of letting them overlap.
    driver.lane=clamp(run.lateral-shift+side*lateralReach,-wall,wall);
    run.lateral=side*Math.min(run.lateral*side,(driver.lane+shift)*side-lateralReach+.12);
  } else {
    driver.lane=nextLane;
  }
  const pinned=pushing && Math.abs(driver.lane)>=wall-.18;
  driver.pinTime=pinned ? driver.pinTime+dt : 0;
  if(!(close && boostRemaining()>0) && driver.pinTime+1e-9<1) return pushing;

  shatterCoreObject(driver,"traffic");
  race.knockouts++;
  driver.respawnAt=race.clock+3;
  driver.pinTime=0;
  driver.pace=0;
  notice=raceText(driver.name)+raceText(" 已击毁");
  noticeTime=2;
  return true;
}

function finishHeadToHead(rank) {
  const race=run.competition;
  race.rank=rank;
  recordRaceResult(race,rank===1);
  state="raceResult";
  run.speed=0;
  const reward=rewardGarageCoins();
  sound?.play("finish");
  overlay(rank===1 ? raceText("对决赛 · 胜利") : raceText("对决赛 · 第 2 名"),
    raceText(track.name)+raceText(" · 10 公里 · ")+time(race.clock)+reward+awardRank(rank===1),[
      [raceText("重新匹配"),()=>race.ranked ? startRankedRace() : startRace(null,"headToHead")],
      [raceText("原赛道重赛"),()=>startSingleRace(race.route[0],false,race.ranked,true)],[raceText("返回主界面"),showMenu]
    ]);
}

function finishBattle() {
  const race=run.competition;
  state="raceResult";
  run.speed=0;
  sound?.play("finish");
  const reward=rewardGarageCoins();
  overlay(raceText("战斗胜利"),raceText(track.name)+raceText(" · 击毁 ")+battleTarget+raceText(" 辆 · ")+time(race.clock)+reward+awardRank(true),[
    [raceText("重新匹配"),()=>race.ranked ? startRankedRace() : startRace(null,"battle")],[raceText("原赛道重赛"),()=>startSingleRace(race.route[0],true,race.ranked)],
    [raceText("返回主界面"),showMenu]
  ]);
}

function finishRaceStage() {
  const race=run.competition;
  race.times.push(run.elapsed);
  if(race.stage<race.route.length-1) {
    run.transition={kind:"racePortal",time:0,duration:1.2,switched:false,exitSpeed:run.speed};
    return;
  }
  const reward=rewardGarageCoins();
  const total=race.times.reduce((sum,seconds)=>sum+seconds,0);
  race.finishTime=race.clock;
  const rank=racePositions().findIndex(driver=>driver.player)+1;
  const splits=race.route.map((index,leg)=>raceText(themes[index].name)+" "+time(race.times[leg]));
  race.rank=rank;
  recordRaceResult(race,rank===1);
  state="raceResult";
  run.speed=0;
  overlay(raceText("竞速模式 · 第 ")+rank+raceText(" / 7 名"),raceText("总用时 ")+time(total)+reward+awardRank(rank===1)+"　｜　"+splits.join("　·　"),[
    [raceText("重新匹配"),()=>race.ranked ? startRankedRace() : startRace()],[raceText("原路线重赛"),()=>startRace(race.route,false,race.ranked)],[raceText("返回主界面"),showMenu]
  ]);
}

function drawRacePortal(progress) {
  const opacity=Math.sin(Math.PI*progress)**2;
  const glow=ctx.createRadialGradient(width*.5,height*.48,0,width*.5,height*.48,Math.hypot(width,height)*.65);
  glow.addColorStop(0,"#f5fbff");
  glow.addColorStop(.45,"#acccff");
  glow.addColorStop(1,"#535185");
  ctx.save();
  ctx.globalAlpha=opacity;
  ctx.fillStyle=glow;
  ctx.fillRect(0,0,width,height);
  ctx.restore();
}

const fortressBlastAt=1.87;
const fortressCityCut=fortressBlastAt+4;
const fortressCityDuration=8;
const coreFallVisible=fortressCityCut+fortressCityDuration;
const coreFallDuration=coreFallVisible;
const dreamFadeDuration=1.5;

function makeFortressCore() {
  // Keep the approach and all five pillars inside the final straight.
  const start=Math.max(track.bends.at(-1).end+12,track.length-790);
  return {start,end:track.length,pillars:[0,-4,4,-3,3].map((lane,i)=>({lane,s:start+45+i*61,broken:false})),
    nextBlocker:10+Math.random()*10,blocker:null,fallAt:null,shot:null};
}

function fireCoreMissile() {
  const core=run.core;
  if(!core?.blocker || core.blocker.s<=run.s+4 || core.shot) return;
  const from=point(run.s,run.lateral,.75);
  if(run.airborne)from.y=run.height+.75;
  core.shot={start:run.elapsed,from,s:run.s};
  sound?.play("breakable",.45);
}

function stepFortressCore(previousS,dt=1/120) {
  const core=run.core;
  if(!core) return;
  if(run.elapsed>=core.nextBlocker && !core.blocker && core.fallAt===null) {
    core.blocker={offset:-54,s:Math.max(0,run.s-54),lane:run.lateral<0 ? 6 : -6,color:"#bc485e"};
    core.nextBlocker=run.elapsed+10+Math.random()*10;
  }
  if(core.blocker) {
    const car=core.blocker;
    car.offset=mix(car.offset,26,1-Math.exp(-2.1*dt));
    car.s=clamp(run.s+car.offset,0,track.length+22);
    if(car.offset>5) car.lane=mix(car.lane,run.lateral,1-Math.exp(-4*dt));
    if(car.offset>17 && (run.autopilot || run.assistDriving || run.speedScale>1)) fireCoreMissile();
    if(core.shot && run.elapsed-core.shot.start>=.27) {
      shatterCoreObject(car,"traffic");
      core.blocker=core.shot=null;
      core.nextBlocker=Math.max(core.nextBlocker,run.elapsed+2);
    } else if(!core.shot && car.offset>5 && car.offset<26) {
      run.speed=Math.min(run.speed,26*vehicleSpeedFactor*run.speedScale);
    }
  }
  for(const pillar of core.pillars) {
    if(pillar.broken || previousS>pillar.s+3 || run.s<pillar.s-2.3) continue;
    if(Math.abs(run.lateral-pillar.lane)>2.35 || run.airborne) continue;
    pillar.broken=true;
    shatterCoreObject(pillar,"barrel");
  }
  const remaining=core.pillars.filter(p=>!p.broken).length;
  if(!remaining && core.fallAt===null) {
    core.fallAt=run.elapsed+5;
    core.blocker=core.shot=null;
  }
  if(remaining && run.s>=core.end) {
    // Return to the chamber entrance so a missed column can be attempted again.
    run.s=core.start+8;
    const road=point(run.s);
    run.height=road.y;
    run.heading=run.velocityHeading=run.cameraHeading=road.h;
    run.airborne=false;
    run.verticalSpeed=0;
  }
  if(core.fallAt!==null) {
    warning=raceText("核心已摧毁 · ")+Math.max(0,core.fallAt-run.elapsed).toFixed(1)+" s";
    if(run.elapsed>=core.fallAt) {
      run.transition={kind:"coreFall",time:0,duration:coreFallDuration,start:run.s,speed:run.speed,profile:{distance:24}};
      sound?.play("abyss");
    }
  } else {
    if(run.s>=core.start-140) notice=raceText("红色核心机关 ")+(5-remaining)+" / 5";
    if(core.blocker) warning=core.blocker.offset<=5 ? raceText("拦截车辆从后方接近") : raceText("拦截车辆 · 按 E 发射导弹");
    if(run.s>=core.start-140) noticeTime=.2;
  }
}

function shatterCoreObject(item,kind) {
  run.breakables.debris.push({kind,center:point(item.s,item.lane,.45),
    time:run.breakables.time,seed:item.s,momentum:kind==="traffic" ? Math.max(76,run.speed+48) : 28});
  sound?.play(kind==="traffic" ? "interceptorExplosion" : "breakable",1);
}

// The outer coils form a segmented armature. Only the lit inner drum rotates.
function drawCoreColumn(p,index,depth) {
  const sn=Math.sin(p.h),cs=Math.cos(p.h);
  const at=(x,y,z)=>({x:p.x+x*cs+z*sn,z:p.z+z*cs-x*sn,y:p.y+y,h:p.h});
  const ring=(angle,r,y)=>at(r*Math.sin(angle),y,-r*Math.cos(angle));
  const face=(angle,span,r,lo,hi,color,kind="metal")=>polygon(
    [ring(angle,r,lo),ring(angle+span,r,lo),ring(angle+span,r,hi),ring(angle,r,hi)],color,1,kind);
  const near=!simpleGraphics && depth<110;
  const arc=Math.PI/(near?8:4);
  const shaft=landmarkPalette("#771b36"),metal=landmarkPalette("#393b53");
  const heat=.5+.5*Math.sin(sceneTime*4.5-index*.9);
  const plasma=blendHex("#fa1235","#ff4a52",heat);
  const hot=blendHex("#ff6346","#fff5c4",heat);
  const pulseX=sceneTime*1.4+index*.67;
  for(let i=0;i<(near?16:8);i++) {
    const a=arc*i;
    face(a,arc,1.56,.32,10.28,plasma,"light");
    if(!near) continue;
    face(a+pulseX,.034,1.63,.68,9.91,hot,"light");
    if(i%2===0){
      face(a,.17,1.76,.41,10.22,shaft[i%5]);
      face(a+.03,.054,1.79,.62,10.06,"#ff995c","light");
    }
    for(const y of [.32,3.78,7.67,9.98]){
      face(a,arc-.009,1.95,y,y+.38,metal[i%5]);
      face(a,arc-.022,1.97,y+.13,y+.24,hot,"light");
    }
  }
  for(const y of [0,10.32]) {
    solid(p,3.94,3.93,.32,metal,y,"metal");
    solid(p,4.04,4.04,.09,landmarkPalette("#ff7753"),y+.11,"light");
  }
  if(!near)return;
  // Five status lamps count down with the lock sequence.
  for(let j=0;j<5;j++)solid(at((j-2)*.52,10.35,-2.01),.35,.11,.24,
    landmarkPalette(run.core.pillars[j].broken?"#455466":"#ffbd88"),0,"light");
  for(const side of [-1,1]) {
    const spine=at(side*1.78,.29,-1.63);
    solid(spine,.31,.47,10.03,shaft,0,"metal");
    solid(at(side*1.78,.38,-1.90),.09,.07,9.84,landmarkPalette("#ff8a6e"),0,"light");
    for(const y of [.48,3.5,7.55,9.47])solid(spine,.51,.64,.44,keepTrim,y,"metal");
  }
}

function coreGallery(distance,core) {
  const iron=landmarkPalette("#37364a"),steel=landmarkPalette("#777c91");
  const fading=core.fallAt!==null;
  const light=fading?"#58344d":"#ff905e";
  const start=Math.max(0,Math.floor((distance-core.start-12)/24));
  const reach=simpleGraphics?108:225;
  for(let i=start;i*24+core.start<Math.min(core.end-12,distance+reach);i++) {
    const s=core.start+12+24*i;
    const near=!simpleGraphics && s-distance<110;
    const p=point(s);
    if(view(p).z<-12)continue;
    for(const side of [-1,1]) {
      const v=(x,y,z)=>point(s+z,side*x,y);
      const station=v(18.92,0,0);
      solid(station,1.86,2.6,9.56,iron,0,"metal");
      solid(station,2.24,2.93,.31,keepTrim,9.56,"metal");
      for(const y of [2.2,8.45]) {
        const rail=(a,b,h,x)=>[v(x,y,a),v(x,y,b),v(x,y+h,b),v(x,y+h,a)];
        polygon(rail(-12,12,.89,17.89),"#25273b",1,"metal");
        polygon(rail(-12,12,.24,17.83),light,1,"light");
        if(near&&!fading) {
          const pos=-12+((sceneTime*24+i*3+y)%21);
          polygon(rail(pos,pos+3,.24,17.76),"#fff1b4",1,"light");
        }
      }
      if(!near) continue;
      const ram=v(17.42,.04,0);
      solid(ram,.89,.95,10.57,steel,0,"metal");
      const piston=1.4+.61*Math.cos(sceneTime*1.6+i*.9);
      solid(ram,1.32,1.38,2.2+piston,iron,.12,"metal");
      solid(ram,1.48,1.55,.22,keepTrim,2.32+piston,"metal");
      solid(ram,1.18,1.3,2.34,iron,7.86,"metal");
      for(const z of [-.72,.72])solid(v(17.39,.2,z),.19,.19,9.4,landmarkPalette(light),0,"light");
    }
  }
}

function drawFortressCore(distance) {
  const core=run.core;
  const pulse=landmarkPalette("#ff6178");
  if(depthRenderer && distance>core.start-240 && distance<core.end+12) coreGallery(distance,core);
  for(const [i,pillar] of core.pillars.entries()) {
    if(pillar.broken || Math.abs(distance-pillar.s)>360) continue;
    const p=point(pillar.s,pillar.lane);
    if(depthRenderer)drawCoreColumn(p,i,view(p).z);
    else {
      solid(p,3.9,3.9,10.6,landmarkPalette("#bb2647"),0,"metal");
      for(const y of [.35,4,8,10.2]) solid(p,4.05,4.05,.38,pulse,y,"light");
    }
  }
  if(!core.blocker) return;
  drawRival(distance,core.blocker);
  if(core.shot) {
    const finish=point(core.blocker.s,core.blocker.lane,.8);
    const t=clamp((run.elapsed-core.shot.start)/.27,0,1);
    const from=core.shot.from;
    const projectile={x:mix(from.x,finish.x,t),y:mix(from.y,finish.y,t),z:mix(from.z,finish.z,t),h:finish.h};
    const s=mix(core.shot.s,core.blocker.s,t);
    const road=point(s);
    projectile.y=Math.max(projectile.y,road.y+.45);
    solid(projectile,.26,1.55,.27,pulse,0,"light");
  }
}

el("tutorial-open").onclick=()=>{
  if(state==="menu" && !mainlineLoading) startDrivingPractice();
};

const onboardingKey="apex-onboarding";
function showFirstVisit(topic) {
  const dialog=el("tutorial-dialog");
  let visited={};
  try { visited=JSON.parse(localStorage.getItem(onboardingKey)) || {}; } catch {}
  if(visited[topic] || dialog.open) return;
  const lessons={
    garage:[raceText("改装入门"),raceText("尾翼提升极速，排气改善加速，悬挂减轻撞墙失速。三个部件满级后可升级氮气，提升喷射速度。从二级起，充满时间逐级缩短，满级只需 5 秒。")],
    engine:[raceText("引擎抽卡入门"),raceText("单抽花费 100 金币，十连花费 1,000 金币。每 10 抽保底四星，每 30 抽保底五星。重复引擎返还 50 金币，获得的引擎可在改装大厅安装。")]
  };
  const [title,message]=lessons[topic];
  el("tutorial-title").textContent=title;
  el("tutorial-message").textContent=message;
  dialog.showModal();
  try {localStorage.setItem(onboardingKey,JSON.stringify({...visited,[topic]:true}));} catch {}
}

let practiceCourse;
function startDrivingPractice() {
  if(!practiceCourse) {
    const route=[460,6,380,-6,420,-2,410,3,900,2,1100,6,1800];
    practiceCourse=makeTrack({...themes[0],name:"极光训练场",route,relief:.2,
      sky:"#234976",horizon:"#9dbbd6",ground:"#394960"},0,6500,true);
    setupRoadEvents(practiceCourse);
  }
  start(0,null,null,true,practiceCourse);
  const [turn,secondTurn,drift,hairpin,practiceBend]=track.bends;
  run.practice={turn,secondTurn,drift,hairpin,practiceBend,finalSprintAt:Math.max(practiceBend.end+400,track.length-960),finish:track.length,drifted:false,turboUsed:false};
  run.assistDriving=false;
  run.speedScale=1;
  el("eyebrow").textContent=raceText("驾驶练习");
}

function updateDrivingPractice() {
  const lesson=run.practice;
  const mobile=mobileMode;
  if(run.drift && [lesson.drift,lesson.hairpin,lesson.practiceBend].some(bend=>run.s>=bend.start-45 && run.s<=bend.end+5)) {
    lesson.drifted=true;
  }
  if(run.quickTurbo?.remaining>0) lesson.turboUsed=true;
  if(run.s>=lesson.finish) {
    state="freeRaceResult";
    run.speed=0;
    overlay(raceText("练习完成"),lesson.drifted && lesson.turboUsed ? raceText("星澜 · 转向、漂移和氮气都掌握了。准备上场吧！") :
      raceText("星澜 · 已跑到终点。还想练习漂移或氮气，随时可以再跑一圈。"),[
      [raceText("再练一次"),startDrivingPractice],[raceText("返回主界面"),showMenu]
    ]);
  } else if(run.s>=lesson.finalSprintAt) {
    warning=run.quickTurbo.fuel>0 && !run.quickTurbo.remaining ?
      raceText("星澜 · 最后一段直道了！车头摆正，")+(mobile ? raceText("点「氮气」") : raceText("单击空格"))+raceText("，一口气冲过终点！") :
      raceText("星澜 · 满级氮气比一级快 30 km/h。");
  } else if(run.s>=lesson.practiceBend.start-180 && run.s<lesson.practiceBend.end) {
    warning=raceText("星澜 · 右直角弯。")+(mobile ? raceText("轻点「漂移」，再慢慢点按右方向键") : raceText("轻点 W，再慢慢点按 D"))+
      raceText("。出弯后，你攒下的氮气进度会保留。");
  } else if(run.s>=lesson.hairpin.end+25) {
    if(run.quickTurbo.fuel>0 && !run.quickTurbo.remaining &&
       (!lesson.turboUsed || run.s>=lesson.practiceBend.end)) {
      warning=raceText("星澜 · 试试氮气！")+(mobile ? raceText("点「氮气」") : raceText("单击空格"))+
        raceText("，满条可喷 10 秒。下一次起漂就会停止喷射，剩余氮气会回到蓝条。");
    } else if(!lesson.turboUsed && run.s<lesson.practiceBend.start) {
      warning=raceText("星澜 · 下个弯再漂移，蓝条就会增长。攒得越多，喷射越久。");
    } else {
      warning=raceText("星澜 · 氮气只靠漂移充能。一次长漂就能充满，短漂也能累积。喷射时默认暂停充能。");
    }
  } else if(run.s>=lesson.hairpin.end) {
    warning=raceText("星澜 · 过了发夹弯，先把车摆正。前面是试喷直道。");
  } else if(run.s>=lesson.hairpin.start-155) {
    if(run.driftCarry?.deep>=.9 && run.driftDirection>0){
      warning=raceText("星澜 · 好，角度够了！看准出口，提前松开方向。");
    }else{
      warning=mobile ? raceText("星澜 · 右 U 型弯。点「漂移」，按住右方向键，转向时再点一次「漂移」。") :
        raceText("星澜 · 右 U 型弯。轻点 W，按住 D，转向时再点一次 W 加深漂移。");
    }
  } else if(run.s>=lesson.drift.end) {
    warning=raceText("星澜 · 直角弯用普通漂移，U 型弯再加深。角度看车旁，轻点反方向就能收住。");
  } else if(run.s>=lesson.drift.start-155) {
    warning=mobile ? raceText("星澜 · 左直角弯。点一次「漂移」，再点按左方向键。长按「漂移」也会保持小角度。") :
      raceText("星澜 · 左直角弯。轻点 W 松开，再点按 A。长按 W 和 A 也会保持小角度。");
  } else if(run.s>=lesson.secondTurn.end) {
    warning=raceText("星澜 · 原厂和一级氮气累计漂移 8 秒充满，满级只要 5 秒。蓝条有一点就能用。");
  } else if(run.s>=lesson.secondTurn.start-135) {
    warning=raceText("星澜 · 这次是左缓弯，")+(mobile ? raceText("向左转") : raceText("轻按 A"))+raceText("，出弯再把车摆正。");
  } else if(run.s>=lesson.turn.start-135) {
    warning=run.s<lesson.turn.end ? raceText("星澜 · 前方是右缓弯，")+(mobile ? raceText("向右转") : raceText("轻按 D"))+raceText("，这里直接转向就行。") :
      raceText("星澜 · 出弯松开方向，微调车头回到赛道中央。前面再练一次左转。");
  } else if(run.s>=185) {
    warning=raceText("星澜 · 先试一次刹车。")+(mobile ? raceText("点「刹车」") : raceText("按 S"))+raceText("减速，松开后赛车会重新加速。");
  } else {
    warning=raceText("星澜 · 赛车会自动加速。")+(mobile ? raceText("用左右按钮转向，点「刹车」减速。") : raceText("A / D 转向，S 刹车。"));
  }
}

function start(index,competition=null,portal=null,freeRace=false,courseOverride=null) {
  const continuingChapter=state==="race" && run?.transition?.kind==="chapterTwo" &&
    run.transition.phase==="outro" && index===track.index+1;
  const carriedTurbo=portal ? run?.quickTurbo : continuingChapter ? newTurboStock(run.quickTurbo) : null;
  routeUnlock=null;
  el("route-unlock").hidden=true;
  sound?.unlock();
  const useShort=shortMainline && !competition && !freeRace;
  track = courseOverride ?? (competition ? (competition.elimination || competition.battle || competition.headToHead ?
    singleRaceCourse(index,competition.battle,competition.headToHead) : rankedCourse(index)) : mainlineTrack(index,useShort));
  run = {previous:null,dreamArrival:0,memoryCue:null,memory:null,autopilot:index===7 && !freeRace,rival:index===5 && !freeRace ? makeRival() : null,cruise:null,s:0, speed:0, elapsed:0, countdown:3, lateral:0, heading:0, velocityHeading:0, cameraHeading:0, height:track.points[0].y, verticalSpeed:0, airborne:false, pitch:0, impact:0, steering:0, driftArmed:0, driftTap:0, driftGrace:0, driftDirection:0, driftBlend:0, driftCarry:null, counterSlip:null, transition:null, drift:false, curbSide:0};
  run.breakables={time:0,broken:new Set(),debris:[]};
  run.competition=competition;
  run.freeRace=freeRace;
  run.nitro=null;
  run.quickTurbo=track.index===errorWorld ? null : carriedTurbo || newTurboStock();
  run.shortMainline=useShort;
  run.assistDriving=assistDriving;
  run.speedScale=speedScale;
  run.confirmedBend=null;
  run.core=index===5 && !competition && !freeRace ? makeFortressCore() : null;
  el("eyebrow").textContent=competition?.headToHead ? raceText("对决赛 · 1v1") : competition?.battle ? raceText("战斗模式") : competition?.elimination ? raceText("淘汰赛") : competition ? raceText("竞速模式") : freeRace ? raceText("自由竞速") : raceText("主线剧情");
  if(competition) {
    if(competition.aiStrength===undefined) competition.aiStrength=opponentStrength(competition);
    if(competition.nextSurge===undefined) {
      competition.playerPace=72;
      competition.nextSurge=10+Math.random()*8;
      competition.surgeUntil=0;
      competition.cleanTime=0;
      competition.opponents.forEach((driver,index)=>{driver.phase=index*Math.PI/3;});
    }
    run.autopilot=false;
    run.rival=null;
    if(portal) {
      run.transition=portal;
      run.countdown=0;
      run.speed=portal.exitSpeed ?? 52*vehicleSpeedFactor*run.speedScale;
      if(!competition.battle) {
        run.s=competition.playerEntry;
        const entry=point(run.s);
        run.height=entry.y;
        run.heading=run.velocityHeading=run.cameraHeading=entry.h;
      }
    }
  } else if(!freeRace) jumpToFinalStretch();
  notice = warning = "";
  noticeTime = 0;
  if(!portal || competition?.battle) keys.clear();
  else keys.delete("KeyW");
  state = "race";
  el("menu").hidden = el("overlay").hidden = true;
  el("hud").hidden = false;
  el("stage-story").hidden=true;
  el("stage-dialogue").hidden=true;
  document.body.classList.add("play");
  el("track").textContent = raceText(track.name);
  el("progress").max = track.length;
  if(track.chapterTwo) chapterTwo.begin();
}

el("race-mode").onclick=()=>{
  startRankedRace();
};
el("elimination-mode").onclick=()=>startRace(null,true);
el("battle-mode").onclick=()=>startRace(null,"battle");
el("head-to-head-mode").onclick=()=>startRace(null,"headToHead");

function overlay(title, detail, actions) {
  keys.clear();
  resetDriftInput(true);
  el("overlay").classList.toggle("race-champion",state==="raceResult");
  el("overlay").hidden = false;
  el("result").textContent = title;
  el("detail").textContent = detail;
  const gain=state==="raceResult" ? run.competition?.rankGain : null;
  const bonusPanel=el("rank-gain");
  bonusPanel.hidden=!gain;
  bonusPanel.replaceChildren();
  if(gain) {
    const total=document.createElement("strong");
    total.textContent="+"+gain.gained+raceText(" 分");
    const rows=gain.breakdown.map(([label,points],index)=>{
      const row=document.createElement("span");
      row.textContent=label+" +"+points;
      row.style.setProperty("--rank-delay",(.48+index*.16)+"s");
      return row;
    });
    const rank=document.createElement("small");
    rank.textContent=gain.rank;
    const meter=document.createElement("div");
    meter.className="rank-gain-meter";
    meter.setAttribute("aria-hidden","true");
    let earned=0;
    for(const [,points] of gain.breakdown) {
      const segment=document.createElement("i");
      segment.style.flexGrow=points;
      segment.style.setProperty("--rank-delay",(.4+earned*.022)+"s");
      meter.append(segment);
      earned+=points;
    }
    bonusPanel.replaceChildren(total,meter,...rows,rank);
  }
  el("actions").replaceChildren(...actions.map(([label,action]) => {
    const button = document.createElement("button");
    button.textContent = label;
    button.onclick = action;
    return button;
  }));
  el("actions").firstElementChild.focus();
}

function pause() {
  if(run.duel) {
    overlay(raceText("双人对决仍在进行"),raceText("房间计时继续。"),[
      [raceText("继续"),()=>{el("overlay").hidden=true;}],[raceText("退出房间"),showVersusMenu]
    ]);
    return;
  }
  state = "pause";
  const actions=[
    [raceText("继续"),resume],[raceText("重新开始"),()=>run.practice ? startDrivingPractice() : run.competition ? restartCompetition(run.competition) : start(track.index,null,null,run.freeRace)],[raceText("返回主界面"),showMenu]
  ];
  if(mobileMode) actions.splice(1,0,[raceText("声音开关"),()=>el("sound").click()],
    [raceText("校准陀螺仪"),()=>el("gyro-enable").click()]);
  overlay(mobileMode ? raceText("设置") : raceText("比赛暂停"),raceText("继续驾驶，或返回主界面。"),actions);
}
function resume() {
  sound?.unlock();
  state = "race";
  el("overlay").hidden = true;
}
function beginRouteUnlock(previousName,nextName) {
  routeUnlock={time:0,nextName,revealed:false};
  const panel=el("route-unlock");
  el("unlock-from").textContent=previousName;
  el("unlock-to").textContent=raceText("未破译数据");
  el("unlock-message").textContent=raceText("信号丢失");
  el("unlock-progress").value=0;
  el("unlock-link").style.setProperty("--signal-position","0%");
  panel.classList.remove("decoded");
  panel.hidden=true;
}

function advanceRouteUnlock(dt) {
  if(!routeUnlock || state==="pause" || run?.transition || run?.dreamArrival) return;
  if(routeUnlock.time===0) {
    if(mainlineAchievements[track.index] && run.elapsed<achievementDuration) return;
    el("route-unlock").hidden=false;
  }
  routeUnlock.time+=dt;
  const progress=clamp(routeUnlock.time/1.5,0,1);
  el("unlock-progress").value=progress;
  el("unlock-link").style.setProperty("--signal-position",(progress*100)+"%");
  if(progress===1 && !routeUnlock.revealed) {
    routeUnlock.revealed=true;
    el("unlock-to").textContent=routeUnlock.nextName;
    el("unlock-message").textContent=raceText("新地点已破译");
    el("route-unlock").classList.add("decoded");
    sound?.play("routeConnected");
  }
  if(routeUnlock.time>=4) {
    routeUnlock=null;
    el("route-unlock").hidden=true;
  }
}

function finish() {
  const stageReward=rewardGarageCoins(mainlineStageReward);
  const previous=track;
  const terminal=point(previous.length);
  const next=nextTrack(previous);
  const occurred=run.transition;
  let newLocation=false;

  const result=run.elapsed;
  if(!developerMode && !run.competition && !run.freeRace) {
    const stage=careerOrder.indexOf(previous.index);
    if(stage===mainlineUnlocked && stage<careerOrder.length-1) {
      saveMainlineProgress(stage+1);
      newLocation=true;

    }
  }
  if(!developerMode && run.speedScale===1 && !previous.short && !run.skippedMemory) {
    best[previous.index] = Math.min(best[previous.index] || Infinity,result);
    try { localStorage.setItem("apex-circuit-dream-v1",JSON.stringify({...saved,rebalancedBest:best,clockDreamBest:best[7],memoryDreamBest,longDreamBest,shortDreamBest,previousSpaceBest,legacyBest})); } catch {}
  }

  if(previous.index===7) {
    run.speed=0;
    run.victoryTime=3;
    state="victory";
    if(!developerMode) {
      beginPoemEnding();
      return;
    }
    sound?.play("finish");
    overlay(raceText("你赢了"),raceText("梦幻梦境 · ")+time(result),[[raceText("返回主界面"),showMenu]]);
    return;
  }

  const roadClearance=occurred ? 0 : Math.max(0,run.height-terminal.y);
  run.previous=previous;
  run.transition=null;
  if(occurred) {
    run.airborne=false;
    run.verticalSpeed=0;
  }
  run.heading=angleDelta(terminal.h,run.heading);
  run.velocityHeading=angleDelta(terminal.h,run.velocityHeading);
  run.cameraHeading=angleDelta(terminal.h,run.cameraHeading);
  run.elapsed=0;
  run.fortressBeatAt=null;
  run.fortressPreroll=0;
  run.stageStory=null;

  run.confirmedBend=null;
  run.s=occurred?.profile?.distance ?? 0;
  run.forkChoice=run.forkSide=undefined;
  run.pathFork=run.pathSide=undefined;
  resetDriftInput();
  track=next;
  // Carry unused fuel across the rift, without resuming an active jet.
  if(track.index===errorWorld) {
    run.storedTurbo=run.quickTurbo;
    run.quickTurbo=null;
  } else {
    run.quickTurbo=newTurboStock(run.quickTurbo ?? run.storedTurbo);
    run.storedTurbo=null;
  }
  run.core=track.index===5 ? makeFortressCore() : null;
  run.breakables={time:0,broken:new Set(),debris:[]};
  run.cruise=null;
  run.autopilot=track.index===7 || run.autopilot;
  run.rival=track.index===5 ? makeRival(Math.max(0,run.s-7)) : null;
  if(occurred?.kind==="fortressExit" || occurred?.kind==="lostTime") {
    run.lateral=run.pitch=run.impact=run.steering=run.driftBlend=0;
    run.drift=false;
    run.curbSide=0;
    run.heading=run.velocityHeading=run.cameraHeading=point(run.s).h;
    run.speed=Math.min(run.speed,60*vehicleSpeedFactor*run.speedScale);
    run.previous=null;
    run.driftArmed=run.driftGrace=0;
    if(occurred.kind==="fortressExit") {
      run.transition={kind:"fortressIntro",time:2,duration:fortressIntroDuration,start:run.s};
      run.rival.opening=true;
    } else {
      run.transition={kind:"errorReveal",time:0,duration:errorRevealDuration};
    }
    keys.clear();
  }
  if(occurred?.kind==="coreFall") {
    run.dreamArrival=dreamFadeDuration;
    run.pitch=run.lateral=run.heading=run.velocityHeading=run.cameraHeading=0;
  }
  const entry=roadContact(run.s,run.heading,run.pitch);
  run.height=Math.max(point(run.s).y+roadClearance,entry.floor);
  run.lateral=clamp(run.lateral,-entry.edge,entry.edge);
  if(!run.transition && !run.dreamArrival) jumpToFinalStretch();
  el("track").textContent=raceText(track.name);
  el("progress").max=track.length;
  warning="";
  notice=(occurred?.wasDive ? raceText("入水 · ") : "")+raceText(previous.name)+raceText("完成")+stageReward+" · "+time(result)+raceText(" · 进入")+raceText(track.name);
  noticeTime=4;
  if(!developerMode && !run.competition && !run.freeRace) {
    if(newLocation) beginRouteUnlock(raceText(previous.name),raceText(track.name));
  }
}

function roadContact(distance, heading, pitch, edgeOnly=false) {
  const center = point(distance);
  const direction = angleDelta(center.h,heading);
  const across = Math.sin(direction);
  const along = Math.cos(direction);
  const halfLength = carHalfLength*Math.cos(pitch);
  const extent = Math.abs(along)*carHalfWidth+Math.abs(across)*halfLength;
  const curvature = angleDelta(point(distance-2).h,point(distance+2).h)/4;
  // The two halves are one continuous surface up to the divider.
  const split=forkAt(track,distance);
  const shared=split && distance<split.nose && !run?.forkSide;
  const edge = roadHalfWidth-curbWidth-extent-Math.abs(curvature)*.45+
    (shared ? forkOffsetAt(split,distance) : 0);
  if(edgeOnly) return edge;
  let floor = center.y;
  for(const end of [-1,1]) {
    for(const side of [-1,1]) {
      const under = distance+end*halfLength*along-side*carHalfWidth*across;
      floor = Math.max(floor,point(under).y-end*carHalfLength*Math.sin(pitch));
    }
  }
  return {edge,floor};
}

function beginArrival(diveDuration=0) {
  if(run.quickTurbo) run.quickTurbo.remaining=0;
  run.s=track.length;
  run.airborne=false;
  run.verticalSpeed=0;
  if(track.index===4) {
    run.transition={kind:"lostTime",time:0,duration:errorEntryDuration,profile:{distance:0}};
    keys.clear();
    return;
  }
  if(track.index===errorWorld) {
    run.transition={kind:"fortressExit",time:0,duration:errorRecoveryDuration,profile:{distance:18}};
    keys.clear();
    return;
  }
  run.transition={kind:"arrival",time:0,duration:3-diveDuration,
    profile:arrivals[track.index],wasDive:diveDuration>0};
  sound?.play("arrival");
}

function advanceTransition(dt) {
  const sequence=run.transition;
  sequence.time+=dt;
  if(sequence.kind==="chapterTwo") { chapterTwo.advance(sequence); return; }
  const progress=clamp(sequence.time/sequence.duration,0,1);
  if(sequence.kind==="racePortal") {
    const race=run.competition;
    if(race.battle) race.clock+=dt;
    if(progress>=.5 && !sequence.switched) {
      sequence.switched=true;
      if(race.battle) {
        race.lap++;
        race.surgeUntil=0;
        for(const driver of race.opponents) {
          driver.s=Math.max(0,30+clamp(driver.s-run.s,-30,0));
          driver.pinTime=0;
        }
      } else {
        const goal=raceFinishDistance();
        race.stage++;
        // Enter the new leg together, retaining each driver's signed distance from the portal.
        race.playerEntry=Math.min(18,Math.max(0,...race.opponents.filter(driver=>driver.stage<race.stage)
          .map(driver=>goal-driver.s)));
        for(const driver of race.opponents) {
          const gap=driver.stage<race.stage ? driver.s-goal : driver.s;
          driver.s=race.playerEntry+18*Math.tanh(gap/45);
          driver.stage=race.stage;
        }
      }
      start(race.route[race.stage],race,sequence);
    }
    if(progress>=1) run.transition=null;
    return;
  }
  if(sequence.kind==="errorReveal") {
    if(progress>=1) {
      run.transition=null;
      jumpToFinalStretch();
    }
    return;
  }
  if(sequence.kind==="lostTime" || sequence.kind==="fortressExit") {
    if(progress>=1) finish();
    return;
  }
  if(sequence.kind==="fortressIntro") {
    const cinematicTime=sequence.time-(sequence.whiteExtension || 0);
    const slowTime=clamp(cinematicTime-fortressRoadReveal,0,3);
    run.s=sequence.start+slowTime*run.speed*.22;
    const road=point(run.s);
    run.height=road.y;
    run.heading=run.velocityHeading=run.cameraHeading=road.h;
    run.rival.s=Math.max(0,run.s-mix(23,7,smoothMemory(slowTime/3)));
    if(progress>=1) {
      run.transition=null;
      jumpToFinalStretch();
      keys.clear();
    }
    return;
  }
  if(sequence.kind==="coreFall") {
    const shotTime=sequence.time-dt;
    if(shotTime<fortressBlastAt && sequence.time>=fortressBlastAt) sound?.play("fortressCollapse");
    if(shotTime<fortressCityCut+.78 && sequence.time>=fortressCityCut+.78) sound?.play("fortressCollapse",.58);
    const fallTime=Math.min(sequence.time,1.6);
    run.s=sequence.start+Math.min(fallTime,1.6)*sequence.speed*.39;
    run.height=point(run.s).y-fallTime*fallTime*7.3;
    run.pitch=-Math.min(.68,fallTime*.27);
    run.airborne=true;
    warning="";
    if(progress>=1) finish();
    return;
  }
  if(sequence.kind==="dive") {
    run.elapsed+=dt;
    run.s=mix(sequence.start,track.length,progress);
    run.height=mix(sequence.height,point(track.length).y,progress*progress);
    run.pitch=-.28*progress;
    if(progress>.84) run.impact=Math.max(run.impact,.22);
    warning=raceText("坠入深海 · ")+Math.max(0,Math.round(run.height-point(track.length).y))+" m";
    if(progress>=1) {
      sound?.play("splash");
      beginArrival(sequence.duration);
    }
    return;
  }
  const terminal=point(track.length);
  const following=nextTrack(track);
  const entry=following.points[0];
  const distance=sequence.profile.distance*progress;
  const sample=Math.floor(distance);
  const next=following.points[sample], later=following.points[sample+1];
  run.s=track.length+distance;
  run.height=terminal.y+mix(next.y,later.y,distance-sample)-entry.y;
  run.pitch=mix(run.pitch,Math.atan2(later.y-next.y,1),1-Math.exp(-7*dt));
  warning=raceText(sequence.profile.caption);
  if(progress>=1) finish();
}

const dreamFinishTime=195/vehicleSpeedFactor;
const memoryMusicTime=82/vehicleSpeedFactor;

function cruiseStep(dt) {
  if(!run.cruise) {
    const duration=Math.max(1, dreamFinishTime/run.speedScale-(run.elapsed-dt));
    const ramp=Math.min(2/run.speedScale,duration/3);
    const remaining=track.length-run.s;
    const initial=Math.min(run.speed,remaining/duration);
    const speed=(remaining-initial*ramp/2)/(duration-ramp/2);
    run.cruise={start:run.s,time:0,duration,ramp,initial,speed};
  }
  const cruise=run.cruise;
  cruise.time=Math.min(cruise.duration,cruise.time+dt);
  const easing=Math.min(cruise.time,cruise.ramp);
  run.speed=mix(cruise.initial,cruise.speed,easing/cruise.ramp);
  const distance=cruise.initial*easing+(cruise.speed-cruise.initial)*easing**2/(2*cruise.ramp)
    +cruise.speed*Math.max(0,cruise.time-cruise.ramp);
  if(cruise.duration-cruise.time<1e-7) return track.length;
  return Math.min(track.length,cruise.start+distance);
}

const errorFailurePages=`轰鸣的引擎渐渐低沉、沉寂，你终究没能击碎云端穹顶，没能终结极光圣土计划。既定的目标彻底落空，本该通往圣城的道路彻底崩塌、错乱。

浓雾吞噬了整片风车原野，天地间所有路标尽数扭曲失效。熟悉的风景变得陌生荒诞，风轮转着死寂的弧度，长风呼啸，却不再指引前路。你深陷在错位的虚假世界夹缝中，这里复刻着你走过的废土与旷野，却唯独没有终点与救赎。

你依旧下意识握紧方向盘，不断向前疾驰，可每一段前行都是徒劳。所有抗争失去意义，所有执念无处安放。真正的穹顶要塞隐匿在错乱时空之外，你的胜利、你的使命，彻底被这片错误的世界抹去。

没有胜利的余晖，没有破晓的天光。唯有无尽的荒原、诡谲的极光，与永无止境的迷途。你将永远徘徊在这片虚假的原野之上，不停奔赴一场永远无法抵达的终点，在无尽迷失中，耗尽所有勇气与热爱。`.match(/[^。]+。/g).map(line=>line.trim());

const englishErrorFailurePages=[
  "The engine’s roar sinks to a murmur, then dies. In the end, you could neither shatter the dome in the sky nor end the Aurora Sanctum Project.",
  "Your objective lies beyond reach. The road that should have led to the Citadel has buckled and fallen into ruin.",
  "A dense fog swallows the Windmill Fields, twisting every signpost between earth and sky until none can be read.",
  "Familiar sights become strange. The windmills turn in dead silence, and the howling wind can no longer show you the way.",
  "You are caught between the seams of a false world. It remembers every wasteland and every open field you crossed, yet offers neither a finish line nor a way out.",
  "Your hands still find the wheel, and you race onward by instinct. Every mile brings you no closer.",
  "Your resistance has lost its purpose, and there is nowhere left to lay down what you carried.",
  "The true Citadel lies beyond this broken time and space. The Distortion Rift has erased your victory and your mission.",
  "There is no afterglow of victory, no light of dawn. Only the endless waste, the uncanny aurora, and a road that leads forever astray.",
  "You will wander these false fields forever, chasing a finish line you can never reach, until the road has worn away the last of your courage and love for the race."
];

function advanceErrorFailure() {
  if(state!=="errorFailure" || run.failureClock<.8) return;
  const story=run.failureStory;
  const text=el("error-failure-text");
  const line=story.pages[story.page];
  if(story.typed<line.length) {
    story.typed=line.length;
    fullCaption(text,line);
    return;
  }
  story.page++;
  if(story.page===story.pages.length) {
    showMenu();
    showMapSelection(true);
    return;
  }
  story.typed=0;
  story.cueStart=undefined;
  resetCaption(text);
}

el("error-failure").onclick=advanceErrorFailure;

function dodgeErrorObstacle(active) {
  if(active.dodged) return;
  active.dodged=true;
  active.dodgeAt=run.elapsed;
  active.exitSide=run.forkSide || 1;
  sound?.play("arrival");
}

function updateErrorObstacle() {
  const hazard=run.errorObstacle ??= {next:10+Math.random()*10,hits:0,impactAt:0};
  if(!hazard.active && run.elapsed>=hazard.next) {
    hazard.active={start:run.elapsed,deadline:run.elapsed+2,dodged:false};
    hazard.next=run.elapsed+10+Math.random()*10;
  }
  const active=hazard.active;
  if(!active) return;
  if(run.autopilot && run.elapsed>=active.start+.65) dodgeErrorObstacle(active);
  if(run.elapsed<active.deadline) return;
  hazard.active=null;
  if(active.dodged) return;
  hazard.hits++;
  hazard.impactAt=run.elapsed;
  run.speed*=.69;
  run.impact=Math.max(run.impact,.68);
  sound?.play("scrape",.85);
  if(hazard.hits<3) return;
  state="errorFailure";
  keys.clear();
  run.failureClock=0;
  run.failureStory={page:0,typed:0,lastKeystroke:-Infinity,
    pages:chineseStory ? errorFailurePages : englishErrorFailurePages};
  el("hud").hidden=true;
  el("route-unlock").hidden=true;
  const story=el("error-failure");
  story.hidden=false;
  story.focus();
  el("error-failure-text").lang=chineseStory ? "zh-CN" : "en";
  resetCaption(el("error-failure-text"));
  el("error-failure-hint").hidden=true;
}

function drawErrorObstacle(distance) {
  const active=run.errorObstacle?.active;
  if(!active) return;
  const remaining=clamp((active.deadline-run.elapsed)/2,0,1);
  const fork=track.forks?.find(f=>distance<f.end+96 && distance>=f.start-320);
  const ahead=remaining*(63+run.speed*1.25);
  const limit=fork ? Math.max(0,fork.start-distance)+7+
    53*smoothMemory((distance-fork.start)/37)+ahead*smoothMemory((distance-fork.end)/96) : ahead;
  const station=distance+6+Math.min(ahead,limit);
  const lane=active.dodged ? active.exitSide*23*smoothMemory((run.elapsed-active.dodgeAt)/.28) : run.lateral*.5;
  const core=point(station,lane,1.1);
  const grade=fork || run.airborne || track.features.some(f=>f.big && distance<f.lip+360 && station>=f.start);
  if(grade){
    const eye=run.height+4.2;
    let lift=Math.max(0,run.height-point(distance).y);
    for(const t of [.33,.66,.85]){
      const ridge=point(mix(distance,station,t)).y;
      lift=Math.max(lift,(ridge+1.2-mix(eye,core.y+1.4,t))/t);
    }
    core.y+=Math.min(lift,canyonAt(track,distance) ? 52 : 14);
  }
  solid(core,7.5,2.3,2.8,landmarkPalette("#501224"),0,"metal");
  for(const offset of [-2.6,0,2.6]) {
    const light=point(station-.25,lane+offset);
    light.y=core.y+.1;
    solid(light,.35,2.5,2.6,landmarkPalette("#ff4e68"),0,"light");
  }
}

const nitroFillTime=(level=garage.nitroLevel ?? 0,engine=null)=>{
  // Stock and level 1 share the same eight-second tank. Even the
  // fastest drift-charging engine needs at least five seconds.
  const base=8-.75*Math.max(0,level-1);
  return Math.max(5,base/(1+(engine?.driftCharge || 0)));
};
const nitroBurnTime=10;
const driftPaceDrop=20/3.6;

function newTurboStock(stock) {
  return {fuel:stock?.fuel ?? 0,remaining:0,duration:0,targetSpeed:0};
}

const nitroCoastTime=.36;
function nitroLens(tank) {
  return smoothMemory((tank.duration-tank.remaining)/.205)*smoothMemory(tank.remaining/.4);
}

function jetLens(sprayView) {
  const tail=run.nitroCoast?.view || 0;
  return tail+(1-tail)*sprayView;
}

// A burst reserves its own fuel. Stellar Reflux may already have banked
// fresh fuel for the next one, so refund only the unspent fraction.
function interruptNitroForDrift() {
  const tank=run.quickTurbo;
  if(!(tank?.remaining>0) || run.memory || run.transition || run.competition?.finished) return;
  // Snapshot only the current lens and speed. No propulsion, sounds,
  // collision privileges or fuel deductions carry over into this fade.
  run.nitroCoast={speed:run.speed,view:jetLens(nitroLens(tank)),age:0,weight:1};
  tank.fuel=Math.min(1,tank.fuel+tank.remaining/nitroBurnTime);
  tank.remaining=tank.duration=tank.targetSpeed=0;
  sound?.play("turboCut");
}

function paintNitro(turbo) {
  const gauge=el("turbo-cells");
  const stored=turbo.fuel;
  const active=turbo.remaining>0;
  // A partial burst starts at exactly its original length. The warm wake
  // cannot extend past that point and decays to zero before the tank empties.
  const burn=turbo.remaining/nitroBurnTime;
  const wake=active ? Math.min(.038,Math.max(0,turbo.duration-turbo.remaining)/nitroBurnTime,burn*.82) : 0;
  if(gauge.stored===stored && gauge.burn===burn && gauge.wake===wake)return;
  const [stock,jet,trail]=gauge.firstElementChild.children;
  if(gauge.stored!==stored) {
    stock.style.transform="scaleX("+stored+")";
    gauge.stored=stored;
  }
  if(gauge.burn!==burn || gauge.wake!==wake) {
    jet.style.transform="scaleX("+burn+")";
    trail.style.transform="translateX("+(100*burn)+"%) scaleX("+wake+")";
    gauge.burn=burn;
    gauge.wake=wake;
  }
  // A recharge engine can bank a fresh blue layer behind the outgoing gold.
  gauge.classList.toggle("is-full",stored>=1 && !active);
  el("turbo-hud").classList.toggle("is-active",active);
  const percent=Math.round((active ? burn : stored)*10000)/100;
  if(gauge.shown!==percent) {
    gauge.setAttribute("aria-valuenow",String(percent));
    gauge.shown=percent;
  }
}

function canUseBoostMechanics() {
  return Boolean(run?.quickTurbo && track.index!==errorWorld && !run.memory);
}

function boostRemaining() {
  return run?.quickTurbo?.remaining ?? 0;
}

// Only grounded drift time can fill the tank. A single long slide and
// several shorter slides earn the same amount, including across turns.
function chargeDriftTurbo(turbo,dt,engine=null) {
  if(!run.drift || run.airborne || run.memory || turbo.fuel>=1) return;
  // When the jet expires inside this frame, count just the unboosted time.
  // Stellar Reflux can instead store fuel throughout the current burst.
  if(!engine?.chargeDuringNitro) dt-=turbo.remaining;
  if(dt<=1e-9) return;
  const fuel=turbo.fuel+dt/nitroFillTime(garage.nitroLevel,engine);
  turbo.fuel=fuel>=1-1e-9 ? 1 : fuel;
}

function drive(dt) {
  const turbo=run.quickTurbo;
  if(run.transition || run.countdown>0) {
    run.nitroCoast=null;
    stepDriving(dt);
    return;
  }
  stepDriving(dt);
  if(!turbo || turbo!==run.quickTurbo) return;
  if(run.transition && !run.competition) turbo.remaining=0;
  if(state==="race" && !run.transition && !run.competition?.finished) {
    const engine=run.duel || run.practice ? null : enginesById.get(garage.installedEngine);
    chargeDriftTurbo(turbo,dt,engine);
  }
  if(turbo.remaining>0) turbo.remaining=turbo.remaining>dt+1e-9 ? turbo.remaining-dt : 0;
}

// The soundtrack determines when the rift ends, including at 2x and 3x.
// Grow only its flat runout. Leave route length and the progress bar unchanged.
function extendRiftStraight(course,distance) {
  const points=course.points;
  if(points.length-distance>2100) return;
  const end=points[course.length], dx=Math.sin(end.h), dz=Math.cos(end.h);
  const oldEnd=points.length-1;
  const limit=Math.ceil(distance)+3120;
  for(let i=points.length;i<=limit;i++){
    const delta=i-course.length;
    points.push({x:end.x+delta*dx,z:end.z+delta*dz,y:end.y,h:end.h});
  }
  for(let i=oldEnd;i<limit;i+=3){
    const a=points[i],b=points[Math.min(i+3,limit)];
    const key=Math.floor(a.x/sceneryCellSize)+","+Math.floor(a.z/sceneryCellSize);
    const x=b.x-a.x,z=b.z-a.z;
    if(!course.roadCells.has(key))course.roadCells.set(key,[]);
    course.roadCells.get(key).push({a,dx:x,dz:z,lengthSquared:x*x+z*z,distance:i});
  }
}

// W unloads the rear axle. A short direction press can arrive entirely
// between frames, so consume the leading edge once on the next physics step.
function resetDriftInput(unwind=false){
  keys.delete("KeyW");
  run.driftTap=run.driftArmed=run.driftGrace=run.driftDirection=0;
  run.deepTap=false;
  if(!unwind){
    run.slideView=run.driftRig=run.chaseSpin=run.rigTail=run.rigSlipRate=0;
    run.rigArc=null;
    run.rigActive=false;
    run.bodyYaw=run.rigSlip=null;
  }
  // Pausing can release both keys at a large slip angle. Unwind just the
  // body on resume, so that angle never becomes a sudden change of course.
  const easing=unwind && (run.driftCarry || run.counterSlip) && !run.airborne && !run.curbSide;
  run.counterSlip=easing ? {yaw:angleDelta(run.velocityHeading,run.heading),rate:0} : null;
  if(easing)run.steering=run.driftBlend=0;
  run.driftCarry=null;
  run.drift=false;
}

const slideHoldTime=1.20, slideSettleTime=.45;

function steerSlide(steer,dt,manual){
  const pressed=keys.has("KeyW");
  const tap=run.driftTap,deepTap=run.deepTap;
  run.driftTap=0;
  run.deepTap=false;
  if(!manual || run.speed<=8){
    run.driftCarry=null;
    run.driftGrace=0;
    run.driftArmed=manual ? Math.max(0,run.driftArmed-(pressed ? 0 : dt)) : 0;
    return steer;
  }
  // A reverse tap also works if the player has not lifted the first finger.
  if(!steer && tap && (run.driftCarry || !keys.has("KeyA") || !keys.has("KeyD")))steer=tap;
  if(steer*run.driftDirection<0 && run.driftCarry){
    // Countersteering cancels the previous turn on the first physics step.
    run.counterSlip=!run.airborne ?
      {yaw:angleDelta(run.velocityHeading,run.heading),rate:0} : null;
    run.driftCarry=null;
    run.driftDirection=run.driftGrace=run.driftArmed=run.driftBlend=run.steering=0;
    run.drift=false;
    return steer;
  }
  if(run.driftArmed>0 && steer && !run.airborne){
    run.driftDirection=Math.sign(steer);
    run.counterSlip=null;
    // A newly armed turn during the last slide's unwind starts shallow.
    // moveSlide blends from the current chassis yaw even in that overlap.
    run.driftCarry={wheel:0,load:0,tight:false,deep:0,sweep:0,releaseYaw:angleDelta(run.velocityHeading,run.heading)};
    run.driftArmed=0;
    interruptNitroForDrift();
  }
  if(!pressed)run.driftArmed=Math.max(0,run.driftArmed-dt);
  if(run.driftCarry && !run.airborne){
    // The second press belongs to this slide. It never restarts the
    // steering ramp, the hold timer or the nitro award.
    if(deepTap)run.driftCarry.tight=true;
    run.driftGrace=steer ? slideHoldTime+slideSettleTime : Math.max(0,run.driftGrace-dt);
    if(run.driftGrace<1e-9){
      run.driftGrace=0;
      run.counterSlip={yaw:angleDelta(run.velocityHeading,run.heading),rate:0};
      run.driftCarry=null;
      run.driftDirection=0;
    }
  }
  return steer;
}

const slideTurnRadius=24.5;
const slideClearance=roadHalfWidth-curbWidth-Math.hypot(carHalfWidth,carHalfLength);

// Limit only the lateral component of a manual drift. Never target a lane
// or reverse the lateral direction to pull the car back toward the middle.
function stabilizeSlide(steer,road,turn,dt){
  const speed=Math.max(1,run.speed),dir=run.driftDirection;
  const previous=angleDelta(road,run.velocityHeading);
  const intoSlide=previous*dir;
  const slide=run.driftCarry;
  const deep=smoothMemory(slide.deep);
  // Once the rear has rotated into a deep slide, the loaded tires hold
  // more lateral speed. Bleed the extra lock off near a full hairpin.
  const throwWeight=slide.rotation;
  const limit=Math.min(.30,18/speed)+.3*throwWeight;
  const weight=smoothMemory((intoSlide/limit-.72)/.28);
  let angle=previous+dir*turn*(1-weight);

  // Measure only the ground already covered. Do not aim the steering
  // or the chase camera at an upcoming section of the route.
  const bend=angleDelta(slide.lastAxis ?? road,road);
  slide.lastAxis=road;
  const curve=smoothMemory(Math.abs(bend)/Math.max(.00001,.012*speed*dt));
  const coast=slideHoldTime+slideSettleTime-run.driftGrace;
  const released=steer ? 0 : smoothMemory((coast-.10)/.065);
  if(released){
    const grip=released*(1-curve)*(1-throwWeight);
    angle*=Math.exp(-dt*20*grip);
  }
  // Shed excess side speed progressively before a glancing impact.
  // The driver can still reach the curb and steer away immediately.
  const side=Math.sign(angle);
  const apron=forkAt(track,run.s);
  const extra=apron && run.s<apron.nose && !run.forkSide ? forkOffsetAt(apron,run.s) : 0;
  const room=Math.max(0,slideClearance+extra-side*run.lateral);
  // Allow the tires to work across a tight bend while steering. Once
  // released, dissipate a slide across the road in either direction.
  const crossSpeed=28-10*smoothMemory((coast-.10)/.24);
  const cap=side===dir ? limit : Math.min(.54,crossSpeed/speed);
  const approach=side===dir ? 3-2*smoothMemory(coast/.06) : Math.min(6,speed*.095);
  const safe=Math.min(cap,(room*6.5+approach+(side===dir?14*throwWeight:0))/speed);
  const bounded=side*Math.min(Math.abs(angle),safe);
  // Entering a drift while already turning, or engaging nitro midway
  // through one, must not snap the car to the new limit in one step.
  const rate=Math.max(3.5,speed*.068);
  // A single flick runs out of steering authority after a quarter turn.
  // Limit the actual yaw, including the stability term. Never manufacture
  // a hit or change the steering model based on a map or corner label.
  const yaw=dir*clamp(bounded-previous,-rate*dt,rate*dt);
  const spent=slide.released ? 0 : (1-deep)*smoothMemory((slide.sweep-1.52)/.31);
  let applied=yaw>0 ? yaw*(1-spent) : yaw;
  const outward=-dir*previous;
  if(spent>0 && outward>.32){
    const recovery=smoothMemory((outward-.32)/.12);
    applied=mix(applied,yaw,recovery);
  }
  // Grip can arrest a slide on a straight, but must not steer through
  // a bend after lift-off or steer against the driver's input.
  if(applied>turn)applied=mix(applied,turn,released*curve);
  if(applied<0 && bend*dir<0)applied*=1-curve;
  // Only motion that reached the tyres should lead the chase camera.
  const rateIn=dt>0 ? Math.max(0,applied/dt) : 0;
  slide.turnRate=mix(slide.turnRate||0,rateIn,-Math.expm1(-dt*18));
  run.velocityHeading+=dir*applied;
  slide.sweep=Math.max(0,slide.sweep+applied);
}

function moveSlide(steer,dt,braking,road){
  const slide=run.driftCarry,dir=run.driftDirection;
  const travel=run.speed*dt;
  // Load the tires progressively. Cap load buildup at high speed so a
  // brief tap under nitro still leaves room to adjust the line.
  const loadTravel=Math.min(travel,72*dt);
  slide.load=steer ? Math.min(18,slide.load+loadTravel) : Math.max(0,slide.load-46*dt);
  // Ease in the extra lock only after a distinct second W press.
  // Holding the first press is identical to tapping it for the whole turn.
  if(slide.tight)slide.deep=Math.min(1,slide.deep+dt/.26);
  const deep=smoothMemory(slide.deep);
  const deepLoad=smoothMemory(slide.load/18);
  const tapLoad=smoothMemory(slide.load/11.5);
  const sweep=slide.sweep;
  const rotation=slide.released ? 0 : deep*smoothMemory((sweep-.45)/.64)*(1-smoothMemory((sweep-2.42)/.62));
  slide.rotation=rotation;
  const demand=steer ? mix(.27+.77*tapLoad,.36+.75*tapLoad,deep) : 0;
  // Integrate the steering response over distance. Release unwinds the
  // front tires. A loaded rear axle keeps its rotation through the apex.
  const response=steer ? Math.max(6.15-.75*deep,run.speed*.084) : 4.2-1.5*deep;
  const delta=(demand-slide.wheel)*(-Math.expm1(-travel/response));
  const releasedFor=steer ? 0 : slideHoldTime+slideSettleTime-run.driftGrace;
  const carry=rotation*(1-smoothMemory((releasedFor-.10)/.17));
  const steeringDistance=Math.max(demand*travel-response*delta,carry*travel*(1.1025+.32*smoothMemory((run.speed-67)/24)));
  slide.wheel+=delta;
  // Slip is the actual body angle relative to travel. Hold this separately
  // from steering, including between successive presses of the same key.
  if(steer || (slide.tight && run.driftGrace>slideSettleTime)){
    const slip=angleDelta(run.velocityHeading,run.heading);
    const grip=smoothMemory((run.speed-8)/16);
    const target=mix(.215+.10*deepLoad,.585,deep)*grip;
    const angle=Math.max(Math.min(dir*slip,mix(.315,.585,deep)*grip),target);
    slide.releaseYaw=mix(slip,dir*angle,-Math.expm1(-dt*(8.75+3*deep)));
  }
  const yaw=slide.releaseYaw*smoothMemory(run.driftGrace/slideSettleTime);
  stabilizeSlide(steer,road,steeringDistance*(braking?1.05:1)/slideTurnRadius,dt);
  // A curb can cancel lateral velocity in one step. Let the chassis settle
  // independently instead of replaying that impulse on the next input.
  const maxYaw=Math.max(4.8,run.speed*.072)*dt;
  run.heading+=clamp(angleDelta(run.heading,run.velocityHeading+yaw),-maxYaw,maxYaw);
}

function stepDriving(dt) {
  if(run.transition) {
    advanceTransition(dt);
    return;
  }
  if (run.countdown > 0) {
    run.countdown -= dt;
    warning = raceText("准备出发");
    return;
  }
  const autoDriving=run.autopilot;
  const previousS=run.s;
  let previousLane=run.lateral;
  run.elapsed += dt;
  noticeTime -= dt;
  run.impact *= Math.exp(-8*dt);
  const turbo=run.speedScale>1 && !run.competition;
  const guided=run.assistDriving && !autoDriving;
  const nextBend=guided || turbo ? track.bends.find(bend=>bend.end>run.s) : null;
  const bendConfirmed=nextBend && run.confirmedBend===nextBend;
  const guidedDrift=Boolean((bendConfirmed || turbo && !guided && nextBend) && nextBend.drift &&
    run.s>=nextBend.start-9 && !run.airborne && !(run.nitroBend===nextBend && boostRemaining()>0));
  const input = autoDriving || guided ? 0 : (track.chapterTwo && run.chapterMirror ? -1 : 1)*( (Number(keys.has("KeyD"))-Number(keys.has("KeyA"))) || mobileSteer);
  const manual=!autoDriving && !guided && !turbo;
  const fork=forkAt(track,run.s,32);
  if(manual && fork && run.s<fork.nose){
    // Switching off guidance on the apron preserves the actual pose.
    if(run.forkSide)run.lateral+=run.forkSide*forkOffsetAt(fork,run.s);
    previousLane=run.lateral;
    run.forkChoice=run.forkSide=undefined;
  }
  // A guided slide belongs to one bend, including any brief loss of
  // tire contact. A jet fired within that slide must remain active.
  if(guidedDrift && run.nitroBend!==nextBend) {
    run.nitroBend=nextBend;
    if(!autoDriving) interruptNitroForDrift();
  } else if(run.nitroBend && run.nitroBend!==nextBend) {
    run.nitroBend=null;
  }
  const steer=steerSlide(input,dt,manual);
  const manualSlide=!!run.driftCarry && !run.airborne;
  const sliding=guidedDrift || manualSlide;
  if(sliding && !run.rigActive){
    run.rigSlip=angleDelta(run.cameraHeading,run.bodyYaw??run.heading);
    run.rigSlipRate=0;
  }
  run.rigActive=sliding;
  const loose=manual && run.driftArmed>0 && run.speed>8 && !run.airborne;
  const blendRate=manualSlide && steer ? 17 : sliding ? 14 : 19;
  run.driftBlend=mix(run.driftBlend,sliding ? 1 : loose ? .55 : 0,-Math.expm1(-blendRate*dt));
  const braking = !autoDriving && keys.has("KeyS");
  const unwind=!steer && manual && !run.airborne && !run.curbSide && !braking;
  const steerRate=mix(steer ? 32 : 39,17,run.driftBlend)*(unwind?.90:1);
  run.steering=mix(run.steering,steer,1-Math.exp(-steerRate*dt));
  const steeringInput=run.steering;

  const installedEngine=enginesById.get(garage.installedEngine);
  const speedTune=(1+garage.levels.wing*garagePartStats.wing.percent/100)*(1+(installedEngine?.speed ?? 0)/100);
  const exhaustTune=(1+garage.levels.exhaust*garagePartStats.exhaust.percent/100)*(1+(installedEngine?.acceleration ?? 0)/100);
  const wallLoss=1-garage.levels.suspension*garagePartStats.suspension.percent/100;
  const boosting=boostRemaining()>0;
  const speedLimit=run.practice ? 52*vehicleSpeedFactor :
    (track.index===errorWorld ? errorSpeedLimit : topSpeedLimit)*run.speedScale*speedTune;
  let coastLimit=speedLimit;
  const release=run.nitroCoast;
  const coasting=release && !boosting && release.speed>speedLimit;
  if(release){
    release.age+=dt;
    const weight=1-smoothMemory(release.age/nitroCoastTime);
    const retained=weight/release.weight;
    release.weight=weight;
    release.view*=retained;
    if(coasting){
      // Decay the actual excess speed. A brake tap, scrape or collision
      // can take it away, and the envelope can never add that speed back.
      run.speed-=Math.max(0,run.speed-speedLimit)*(1-retained);
      coastLimit+=(release.speed-speedLimit)*weight;
    }
    if(!weight)run.nitroCoast=null;
  }
  const effectiveLimit=boosting ? Math.max(run.speed,run.quickTurbo.targetSpeed || stockTurboSpeed) : coastLimit;
  const topSpeed = 108*paceScale*run.speedScale*speedTune;
  // Both tiers have the same timed centreline. Their opposite changes
  // in banking height must not give one route a downhill engine bonus.
  // Both tiers share the same underlying gradient. Sample the last
  // metre of the ramp, never the drop beneath a departing front axle.
  const edge=canyonAt(track,run.s,1);
  const gradeAt=edge && run.s<edge.lip ? edge.lip-1 : run.s;
  const grade=run.airborne ? 0 : point(gradeAt+1,0,0,0).y-point(gradeAt,0,0,0).y;
  const alongGrade=!manual && fork?.lift ? 1 :
    Math.cos(angleDelta(fork?.lift ? point(run.s,0,0,0).h : point(run.s).h,run.heading));
  const slopeForce=-8.5*grade*alongGrade;
  const launch = 68*vehicleSpeedFactor*(1-clamp(run.speed/(54*vehicleSpeedFactor*run.speedScale),0,1))**1.25;
  const engine = (34*vehicleSpeedFactor*(1-run.speed/topSpeed)+launch)*exhaustTune;
  const acceleration = run.airborne ? 0 : (braking ? -61*paceScale : engine)+slopeForce*paceScale;
  const force=coasting ? Math.min(0,acceleration) : acceleration;
  run.speed = boosting ? effectiveLimit : clamp(run.speed+force*dt*run.speedScale,0,effectiveLimit);
  const stopAt=nextBend && !bendConfirmed ? Math.max(0,nextBend.start-8) : Infinity;
  if(guided && stopAt<Infinity) run.speed=Math.min(run.speed,Math.sqrt(115*Math.max(0,stopAt-run.s)));
  const highSpeed = clamp(run.speed/75,0,1);
  const turnRate = run.airborne ? .36 : 1.05*mix(Math.min(1.04,run.speed*.0195),mix(2.82,2.24,highSpeed),run.driftBlend);
  const crossing=run.airborne ? canyonAt(track,run.s) : null;
  if(!manualSlide && !crossing) run.heading+=steeringInput*turnRate*clamp(run.speed/4,0,1)*dt;

  // Countersteering ends the slide immediately. Unwind the remaining body
  // angle separately so the tires never lurch back in the old direction.
  const recovery=run.counterSlip;
  if(recovery){
    if(!manual || run.airborne || sliding){
      run.counterSlip=null;
    }else{
      const old=recovery.yaw,omega=22,decay=Math.exp(-omega*dt);
      const change=(recovery.rate+omega*old)*dt;
      recovery.yaw=(old+change)*decay;
      recovery.rate=(recovery.rate-omega*change)*decay;
      run.heading+=recovery.yaw-old;
      if(Math.abs(recovery.yaw)<1e-5)run.counterSlip=null;
    }
  }
  const slipDirection=angleDelta(run.velocityHeading,run.heading)-(run.counterSlip?.yaw||0);
  const countersteering=steer*slipDirection<0;
  const car=point(run.s,run.lateral);
  if(manualSlide){
    // The two sides share one steering frame across the entire fork.
    // Diverging lane tangents do not drive the wheel.
    const axis=fork?.lift ? point(run.s,0,0,0).h : car.h;
    moveSlide(steer,dt,braking,axis);
  }
  else {
    const grip=run.airborne ? 0 : mix(30,countersteering ? 12.5 : 5.9,run.driftBlend);
    run.velocityHeading+=slipDirection*(-Math.expm1(-grip*dt));
  }
  const slip = angleDelta(run.velocityHeading,run.heading);
  run.drift = sliding && Math.abs(slip)>.11 && run.speed>9 && run.driftBlend>.2 && !run.airborne;

  const travel = run.speed*dt;
  const x = car.x+Math.sin(run.velocityHeading)*travel;
  const z = car.z+Math.cos(run.velocityHeading)*travel;
  const openFinalStretch=track.index===errorWorld && !run.competition;
  const coreStraight=run.core?.fallAt!=null;
  if(openFinalStretch) extendRiftStraight(track,run.s);
  const drivingLimit=coreStraight ? track.length+3600 : openFinalStretch ? Infinity : track.length;
  let nextS = run.s;
  // Fork meshes are built normal to the original straight, not to
  // the diverging tangent. Project in that same frame for free driving.
  const freeFork=manual && fork?.lift && run.s+travel>=fork.start && run.s-travel<fork.end;
  // Follow the nearby projection only, so a hairpin cannot snap the car to the other lane.
  for(let i=0;i<3;i++) {
    const center = freeFork ? point(nextS,0,0,0) : point(nextS);
    const along = (x-center.x)*Math.sin(center.h)+(z-center.z)*Math.cos(center.h);
    nextS = clamp(nextS+along,Math.max(0,run.s-travel*3),Math.min(drivingLimit,run.s+travel*3));
  }
  if(turbo && !guided) nextS=Math.min(drivingLimit,run.s+travel);
  if(guided) nextS=Math.min(drivingLimit,Math.max(run.s,stopAt),run.s+run.speed*dt);
  if(autoDriving) nextS=track.index===7 && !run.competition && !run.freeRace && !developerMode && !boosting ? cruiseStep(dt) : Math.min(drivingLimit,run.s+run.speed*dt);
  if(track.index===7 && !run.competition && !run.freeRace && !developerMode) nextS=Math.min(nextS,track.length-1);
  if(track.index===errorWorld && !developerMode) {
    nextS=Math.min(nextS,run.s+speedLimit*dt);

  }
  if(track.index===1 || track.index===5) nextS=Math.min(nextS,run.s+effectiveLimit*dt,drivingLimit);
  // The airborne strafe below handles lateral motion separately.
  // Keep the full horizontal step, including the part past touchdown.
  if(manual && crossing && run.airborne)nextS=Math.min(drivingLimit,run.s+travel);
  let offset;
  if(freeFork){
    const axis=point(nextS,0,0,0);
    const across=(x-axis.x)*Math.cos(axis.h)-(z-axis.z)*Math.sin(axis.h);
    // At the physical nose only the occupied half matters. Do not
    // forecast a lane from steering, remember a tap or rotate the car.
    if(nextS>=fork.nose && nextS<fork.end && run.pathFork!==fork){
      if(Math.abs(across)<.0001 && nextS>run.s){
        // A dead-centre hit must not silently pick a lane. Forward
        // progress resumes as soon as steering moves the car off the tip.
        nextS=fork.nose-.001;
        run.speed*=Math.exp(-3*dt);
        if(run.s<fork.nose-.01){
          run.speed*=.84;
          run.impact=Math.max(run.impact,.18);
          sound?.play("scrape",.36);
        }
      }else{
        run.forkSide=Math.sign(across);
        previousLane-=run.forkSide*forkOffsetAt(fork,run.s);
      }
    }
    if(nextS<fork.nose){
      if(run.pathFork===fork)run.pathFork=run.pathSide=undefined;
      run.forkSide=undefined;
    }
    offset=across-(run.forkSide||0)*forkOffsetAt(fork,nextS);
  }else if(fork && nextS>=fork.start && nextS<fork.end){
    guidedDeck(fork,autoDriving,guided,steer);
  }
  if(fork && nextS>=fork.nose && nextS<fork.end && run.forkSide){
    run.pathFork=fork;
    run.pathSide=run.forkSide;
  }
  if(run.pathFork && (nextS>=run.pathFork.merge || nextS<run.pathFork.start)){
    run.pathFork=run.pathSide=undefined;
  }
  let center = point(nextS);
  if(!freeFork)offset=(x-center.x)*Math.cos(center.h)-(z-center.z)*Math.sin(center.h);
  if(autoDriving || guided || turbo) {
    const pillar=run.core?.pillars.find(p=>!p.broken && p.s>=run.s-3 && p.s-run.s<(turbo ? 165 : 100));
    let targetLane=pillar?.lane ?? 0;
    if(turbo && !pillar) {
      targetLane=steer*4.2;
      const obstacle=run.competition?.opponents.find(driver=>driver.stage===run.competition.stage &&
        driver.s>=run.s-7 && driver.s-run.s<55 && Math.abs(driver.lane-targetLane)<3.2 &&
        (!fork || !run.forkSide || run.s>=fork.end || run.forkSide===(Math.sign(driver.baseLane??driver.lane)||1)));
      if(obstacle) targetLane=obstacle.lane<=0 ? 4.2 : -4.2;
    }
    offset=mix(run.lateral,targetLane,1-Math.exp(-(turbo ? 9 : 5)*dt));
    const driftYaw=guidedDrift ? nextBend.direction*.26*run.driftBlend : 0;
    run.heading+=angleDelta(run.heading,center.h+driftYaw)*(1-Math.exp(-10*dt));
    run.velocityHeading=center.h;
    if(guided || turbo && !autoDriving) run.drift=guidedDrift && run.speed>9 && run.driftBlend>.2;
  }
  // A lateral impulse in the air, never a choice inferred from a tap.
  // Release damps the side velocity without recentring the car.
  if(manual && crossing){
    const previous=run.airStrafe||0;
    const current=mix(previous,input*10.8,-Math.expm1(-8.5*dt));
    const axis=point(run.s,0,0,0).h;
    const drift=Math.tan(clamp(angleDelta(axis,run.velocityHeading),-.18,.18));
    offset=run.lateral+drift*(nextS-run.s)+(previous+current)*.5*dt;
    run.airStrafe=current;
    run.heading+=.012*(current-previous);
  }
  // One speed envelope per continuous grounded drift. A long turn does
  // not keep charging the same cost. Braking and impacts may go below it.
  if(run.drift && !boosting && !run.airborne && !autoDriving) {
    if(!run.driftPace) run.driftPace={entry:Math.min(run.speed,speedLimit),time:0};
    const pace=run.driftPace;
    pace.time+=dt;
    const drop=Math.min(driftPaceDrop,Math.max(0,pace.entry-11));
    if(drop>0)run.speed=Math.min(run.speed,pace.entry+(coastLimit-speedLimit)-drop*smoothMemory(pace.time/.46));
  } else if(boosting || run.airborne || !sliding || autoDriving)run.driftPace=null;
  const side = Math.sign(offset);
  const relativeMotion = angleDelta(center.h,run.velocityHeading);
  // The centre kerb rises from flush paint to full width. Apply the
  // same taper to tyre clearance, so a close pass never teleports the
  // chassis by its half-width when the local origin changes.
  const throat=freeFork && run.forkSide && side===-run.forkSide && nextS>=fork.nose && nextS<fork.nose+20;
  const clearance=throat ? 1-smoothMemory((nextS-fork.nose)/20) : 0;
  const contact = roadContact(nextS,run.heading,run.pitch);
  if(clearance)contact.edge+=(roadHalfWidth-contact.edge)*clearance;
  if(turbo) offset=clamp(offset,-contact.edge*.72,contact.edge*.72);
  const outward = Math.sin(relativeMotion)*side>0;
  // Tiny changes in the rotated footprint must not retrigger the impact
  // every few frames. Release contact as soon as the driver turns away.
  const margin=manualSlide && outward && run.curbSide===side ? .03 : 0;
  const scraping=!crossing && Math.abs(offset)>contact.edge-margin;
  if(scraping) {
    const tangent = center.h+(!manualSlide && Math.cos(relativeMotion)<0 ? Math.PI : 0);
    if(run.curbSide!==side && outward) {
      if(run.competition?.scrapes!==undefined) run.competition.scrapes++;
      run.speed *= 1-(.02+.24*Math.abs(Math.sin(relativeMotion)))*wallLoss;
      run.impact=Math.max(run.impact,.4*Math.abs(Math.sin(relativeMotion)));
      sound?.play("scrape",.4+.6*Math.abs(Math.sin(relativeMotion)));
      notice = raceText("路缘擦碰");
      noticeTime = 1.2;
    }
    if(outward) {
      run.speed *= Math.exp(-.33*dt*wallLoss);
      // Discharge steering into the barrier, keeping an outward
      // key press from storing up another turn during contact.
      if(manualSlide){
        run.driftCarry.released=true;
        if(side===run.driftDirection)run.driftCarry.wheel=run.driftCarry.load=0;
      }
      run.velocityHeading = tangent;
      if(run.counterSlip)run.counterSlip.yaw=angleDelta(tangent,run.heading);
    }
    // A glancing impact turns the car along the curb. Steering away breaks contact.
    const headingToWall = Math.sin(angleDelta(center.h,run.heading))*side;
    if(!manualSlide && !run.counterSlip && headingToWall>0) run.heading += angleDelta(run.heading,tangent)*(1-Math.exp(-7*dt));
  }
  run.curbSide = scraping ? side : 0;
  const ramp = track.features.find(feature=>feature.kind==="jump" && feature.lip<(run.core?.start ?? Infinity) && run.s<feature.lip && nextS>=feature.lip);
  const gap=ramp?.canyon || crossing;
  if(gap && (run.airborne || run.speed>8)){
    if(!run.airborne){
      // Attenuate the camera lift on very short hops at high speed.
      run.jumpView=smoothMemory((gap.end-gap.lip)/(run.speed*1.26));
      run.dropTime=dt*clamp((nextS-gap.lip)/Math.max(.001,nextS-run.s),0,1);
      run.airborne=true;
      sound?.play("rampLift",clamp(run.speed/76,.52,1));
    }else run.dropTime+=dt;
    // Reference time describes the shape only. Scale the vertical
    // derivative by actual speed so a midair burst also changes pitch.
    run.flightPace=gap.pace;
    run.flightRate=run.dropTime>(nextS-gap.lip)/gap.pace ? 1 : run.speed/gap.pace;
    const pose=flightArc(gap,nextS,undefined,run.dropTime);
    run.height=pose.height;
    run.verticalSpeed=pose.speed*run.flightRate;
  }else if(ramp && !run.airborne && run.speed>22) {
    run.airborne=true;
    const uphill=point(ramp.lip).y-point(ramp.lip-1).y;
    const forwardSpeed=(nextS-run.s)/Math.max(dt,.001);
    run.height=point(ramp.lip).y+.06;
    // Scale the jumps' arc clock at extreme speeds. This keeps
    // the landing on the straight even in 3x mode or under a midair boost.
    run.flightPace=ramp.big ? ramp.pace : ramp.safePace||0;
    if(ramp.big)sound?.play("rampLift",clamp(forwardSpeed/86,.32,1));
    run.flightRate=run.flightPace ? Math.max(1,forwardSpeed/run.flightPace) : 1;
    const dreamCruise=ramp.big && track.index===7 && run.autopilot && run.cruise;
    const takeoff=dreamCruise ? Math.max(48,forwardSpeed) : forwardSpeed;
    run.verticalSpeed=Math.min(ramp.lift??8,uphill*takeoff)*run.flightRate;
  }
  if(run.airborne && !gap) {
    if(run.flightPace){
      const rate=Math.max(run.flightRate,run.speed/run.flightPace);
      run.verticalSpeed*=rate/run.flightRate;
      run.flightRate=rate;
    }
    const gravity=(track.index===4 ? 13.25 : 16)*(run.flightRate||1)**2;
    run.height+=run.verticalSpeed*dt-gravity*.5*dt*dt;
    run.verticalSpeed-=gravity*dt;
  }
  const lip=canyonAt(track,nextS,2)?.lip;
  const sample=lip!=null && nextS<lip ? Math.min(nextS,lip-2) : nextS;
  const roadPitch=Math.atan2(point(sample+2).y-point(Math.max(0,sample-2)).y,4)
    *Math.cos(angleDelta(center.h,run.heading));
  const airPitch=Math.atan2(run.verticalSpeed,Math.max(run.speed,1))*.68;
  let pitch=run.airborne ? airPitch : roadPitch;
  if(gap && run.airborne){
    const remaining=Math.min(gap.duration-run.dropTime,(gap.end-nextS)/gap.pace);
    pitch=mix(roadPitch,airPitch,smoothMemory(remaining/.36));
  }
  run.pitch=mix(run.pitch,pitch,-Math.expm1(-(gap ? 16 : 10)*dt));
  const support = roadContact(nextS,run.heading,run.pitch);
  if(clearance)support.edge+=(roadHalfWidth-support.edge)*clearance;
  if(run.airborne && (gap ? nextS>=gap.end || run.dropTime>=gap.duration ||
      (run.dropTime>gap.climb && run.verticalSpeed<0 && run.height<=support.floor) :
      run.height<=support.floor && (run.verticalSpeed<=0 || !run.flightPace && !ramp))) {
    if(gap){
      run.airStrafe=0;
      run.cruise=null;
    }
    run.airborne=false;
    if(run.flightPace)run.landedAt=run.elapsed;
    run.flightPace=0;run.flightRate=1;
    if(run.driftCarry && Math.abs(angleDelta(run.velocityHeading,run.heading))>.11 && run.speed>9) run.drift=true;
    run.impact=Math.max(run.impact,clamp(-run.verticalSpeed/30,.12,.65));
    run.verticalSpeed=0;
    sound?.play("land",run.impact);
    notice=raceText("飞跃落地");
    noticeTime=1.3;
  }
  if(!run.airborne)run.height=support.floor;
  else if(!gap)run.height=Math.max(run.height,support.floor);
  run.s=nextS;
  // A choice belongs to one split. A later fork can be taken on either side.
  if(run.forkSide!=null && (!fork || nextS>=fork.end || nextS<fork.start)){
    run.forkSide=undefined;
    if(run.forkChoice?.fork===fork)run.forkChoice=undefined;
  }
  if(run.rival) advanceRival(dt);
  run.lateral=clamp(offset,-support.edge,support.edge);
  const speedBeforeProps=run.speed;
  updateDestruction(dt,previousS,previousLane);
  if(run.competition) {
    const race=run.competition;
    if(scraping || run.speed<speedBeforeProps || run.s<=previousS) race.cleanTime=0;
    else if(race.clock>=race.surgeUntil) race.cleanTime+=dt;
  }
  if(track.index===errorWorld && !run.competition && !run.freeRace) {
    updateErrorObstacle();
    if(state==="errorFailure") return;
  }
  if(dt>0){
    const loaded=run.drift && !run.airborne;
    run.driftWeight=mix(run.driftWeight||0,loaded ? run.driftBlend : 0,1-Math.exp(-(loaded?16:11)*dt));
    // Ease the chase camera in with real rear-axle slip, not the key press.
    // Start lens travel smoothly as the tires load, before the scoring
    // threshold, and ease back continuously through the end of a drift.
    const stance=manualSlide ? smoothMemory(Math.abs(slip)/.585) : 0;
    if(stance || run.slideView){
      const view=mix(run.slideView||0,stance,-Math.expm1(-dt*(stance ? 7 : 5)));
      run.slideView=view<.0001 ? 0 : view;
    }
    // A drift has two independent motions: the path around the corner
    // and the chassis angle across that path. A tap adjusts the tires
    // immediately, but must not tip and twist the whole chase camera.
    const follow=manualSlide || guidedDrift;
    const previous=run.driftRig||0;
    const fade=mix(previous,follow?1:0,-Math.expm1(-dt*(follow?16:12)));
    run.driftRig=fade<.0001 ? 0 : fade;
    const rig=smoothMemory(run.driftRig);
    const bodySlip=angleDelta(run.velocityHeading,run.heading);
    const weight=Math.max(run.driftWeight,run.driftBlend,rig);
    let aim=run.heading-bodySlip*(follow ? .91 : .72);
    if(rig>0 && manual){
      // Follow the actual change of travel direction, never the tangent of an upcoming turn.
      const lead=run.driftDirection*(run.driftCarry?.turnRate||0)*.135;
      const line=run.velocityHeading+clamp(lead,-.45,.45);
      const last=run.rigArc??line;
      run.rigArc=last+angleDelta(last,line)*(-Math.expm1(-dt*32));
      aim+=angleDelta(aim,run.rigArc)*rig;
    }else if(rig>0){
      // A short preview offsets the lag through a bend. Leave a little
      // lateral feedback, without chasing the corrections at the exit.
      const lead=Math.min(15,run.speed*.162);
      const near=center.h,far=point(nextS+lead*2).h;
      const preview=near+angleDelta(near,far)*.5;
      const line=preview+.012*clamp(angleDelta(center.h,run.velocityHeading),-.32,.32);
      // Filter the sightline over time instead of sampling more road
      // points. Use the centre already calculated by the tire solver.
      const last=run.rigArc??line;
      run.rigArc=last+angleDelta(last,line)*(-Math.expm1(-dt*32));
      aim+=angleDelta(aim,run.rigArc)*rig;
    }
    const yawRate=angleDelta(run.cameraHeading,aim)*(-Math.expm1(-7*dt))/dt;
    if(weight>.001){
      const omega=mix(9.65,12.5,rig);
      const error=angleDelta(aim,run.cameraHeading);
      const spin=run.chaseSpin||0;
      const delta=(spin+omega*error)*dt;
      const decay=Math.exp(-omega*dt);
      const rotate=(error+delta)*decay-error;
      run.chaseSpin=mix(yawRate,(spin-omega*delta)*decay,weight);
      run.cameraHeading+=mix(yawRate*dt,rotate,weight);
    }else{
      run.chaseSpin=yawRate;
      run.cameraHeading+=yawRate*dt;
    }
    if(rig>0){
      // Keep the visible slip relative to the chase rig. The solver,
      // contact footprint and steering continue to use the real heading.
      const target=guidedDrift ? nextBend.direction*.26*run.driftBlend : bodySlip;
      // Preserve angular velocity between direction taps and the second W.
      // The critically damped response is solved in seconds, with no extra
      // steering delay or frame-dependent changes to the tire model.
      const stiffness=28+30*smoothMemory(Math.abs(run.rigSlip||0)/.375), decay=Math.exp(-stiffness*dt);
      const error=angleDelta(target,run.rigSlip??target),rate=run.rigSlipRate||0;
      const correction=(rate+stiffness*error)*dt;
      run.rigSlipRate=(rate-stiffness*correction)*decay;
      run.rigSlip=target+(error+correction)*decay;
      const pose=run.cameraHeading+run.rigSlip;
      // On a quick reversal the controls disengage immediately. Fade
      // the remaining visible slip back into the real chassis pose.
      run.rigTail=follow ? 1 : Math.max(0,(run.rigTail||0)-dt/.18);
      run.bodyYaw=run.heading+angleDelta(run.heading,pose)*Math.max(rig,smoothMemory(run.rigTail));
    }else{
      run.bodyYaw=run.rigSlip=null;
      run.rigTail=run.rigSlipRate=0;
      run.rigArc=null;
    }
  }

  warning = "";
  const jump = track.features.find(feature=>feature.kind==="jump" && feature.lip<(run.core?.start ?? Infinity) && feature.lip>=run.s && feature.lip-run.s<100);
  if(track.ascentStart!==null && run.s>=track.ascentStart) {
    warning=(run.height>485 ? raceText("轨道终点") : raceText("升空坡道"))+raceText(" · 海拔 ")+Math.round(run.height)+" m";
  }
  if(track.cloudClimb!==null && run.s>=track.cloudClimb) warning=raceText("基地上行隧道 · ")+Math.ceil(track.length-run.s)+" m";
  if(!warning && track.index===5) {
    const hall=track.halls.find(hall=>run.s>=hall.start && run.s<hall.end);
    if(hall) warning=raceText(castleRoom(hall,run.s).name);
  }
  if(jump) warning=raceText("飞跃台　")+Math.ceil(jump.lip-run.s)+" m";
  if(!warning && !run.competition && !run.freeRace && !openFinalStretch && track.index!==7 && track.length-run.s<transitionRange) {
    warning=raceText("前方 · ")+raceText(nextTrack(track).name)+"　"+Math.ceil(track.length-run.s)+" m";
  }
  if(track.chapterTwo) { chapterTwo.drive(previousS,dt); return; }
  if(run.core) stepFortressCore(previousS,dt);
  if(run.transition?.kind==="coreFall") return;
  if(openFinalStretch && run.s>=track.bends.at(-1).end) warning=raceText("沿直道前进");
  if(run.competition?.elimination || run.competition?.battle || run.competition?.headToHead) {
    advanceSingleRace(dt,previousS,previousLane);
    return;
  }
  if(run.competition) {
    advanceRaceOpponents(dt);
    const goal=raceFinishDistance();
    if(run.s>=goal) {
      run.s=goal;
      finishRaceStage();
    } else if(goal-run.s<transitionRange) {
      warning=run.competition.stage<2 ? "" : raceText("前方 · 终点");
    }
    return;
  }
  if(run.practice) {
    updateDrivingPractice();
    return;
  }
  if(run.duel) {
    if(run.s>=freeRaceFinishDistance()) {
      run.s=freeRaceFinishDistance();
      run.speed=0;
      state="duelFinish";
      warning=raceText("已冲线 · 正在确认结果");
    }
    return;
  }
  if(run.freeRace) {
    const goal=freeRaceFinishDistance();
    if(run.s>=goal) {
      run.s=goal;
      run.speed=0;
      state="freeRaceResult";
      sound?.play("finish");
      overlay(raceText("你赢了"),raceText(track.name)+" · "+time(run.elapsed)+rewardGarageCoins(),[
        [raceText("重新开始"),()=>start(track.index,null,null,true)],[raceText("返回主界面"),showMenu]
      ]);
    } else if(goal-run.s<transitionRange && !warning) {
      warning=raceText("前方 · 终点 ")+Math.ceil(goal-run.s)+" m";
    }
    return;
  }
  if(track.index===1 && run.s>=track.length-48) {
    const water=point(track.length).y;
    run.transition={kind:"dive",time:0,start:run.s,height:run.height,
      duration:clamp(Math.sqrt(Math.max(.5,run.height-water)*2/18),2,2.7)};
    run.airborne=true;
  } else if(run.s>=track.length && !openFinalStretch && !coreStraight) {
    run.s=track.length;
    if(track.index===7) finish();
    else if(track.index===5 && run.core) {
      run.speed=0;
    } else beginArrival();
  }
}

function point(s, offset=0, up=0, branch) {
  if(track.index===5 && run?.core?.fallAt!=null && s>track.length) {
    const end=track.points[track.length];
    const forward=s-track.length;
    return {x:end.x+Math.sin(end.h)*forward+Math.cos(end.h)*offset,
      y:end.y+up,z:end.z+Math.cos(end.h)*forward-Math.sin(end.h)*offset,h:end.h};
  }
  const sample = clamp(s,0,track.points.length-2);
  const i = Math.floor(sample), t = sample-i;
  const a = track.points[i], b = track.points[i+1];
  const heading=mix(a.h,b.h,t);
  let x=mix(a.x,b.x,t), z=mix(a.z,b.z,t), h=heading, y=mix(a.y,b.y,t)+up;
  const fork=forkAt(track,s);
  const route=itinerary(track,s);
  const driver=branch===undefined;
  if(route && s>=route.end){
    const lane=driver ? occupiedTier(route) : branch;
    if(lane){
      // The far ribbon settles onto the selected deck behind the divider.
      // The wheels have already reached full separation by the end of the ramp.
      const reveal=driver && run.s<route.cruise ?
        smoothMemory((run.s-route.gate)/(route.cruise-route.gate)) : 1;
      y+=lane*route.high*tierHeight(track,s)*reveal;
    }
  }
  if(driver && fork)branch=run?.pathFork===fork ? run.pathSide :
    run && run.s>=fork.start && run.s<fork.end ? run.forkSide||0 : 0;
  if(branch && fork && s>fork.start) {
    let shift=branch*forkOffsetAt(fork,s);
    const phase=Math.PI*(s-fork.start)/(fork.end-fork.start);
    let gradient;
    if(fork.lift){
      const approach=s<fork.nose;
      const span=approach ? fork.nose-fork.start : fork.end-fork.taper;
      const k=approach ? (s-fork.start)/span : (fork.end-s)/span;
      gradient=k>=1 ? 0 : branch*(approach?1:-1)*fork.width*branchSlope(k)/span;
      y+=branch*(route ? route.high*tierHeight(track,s) : forkAltitude(fork,s));
    }else{
      gradient=branch*24*Math.PI*Math.sin(2*phase)/(fork.end-fork.start);
    }
    x+=Math.cos(heading)*shift;
    z-=Math.sin(heading)*shift;
    h+=Math.atan(gradient);
  }
  if(offset) {
    const axis=fork?.lift && s>fork.start && s<fork.end ? heading : h;
    x+=Math.cos(axis)*offset;
    z-=Math.sin(axis)*offset;
  }
  return {x,y,z,h};
}
function view(p) {
  const x = p.x-camera.x, y = p.y-camera.y, z = p.z-camera.z;
  const forward = x*camera.sin+z*camera.cos;
  const horizontal=x*camera.cos-z*camera.sin;
  const vertical=y*camera.pitchCos+forward*camera.pitchSin;
  return {x:horizontal*camera.rollCos-vertical*camera.rollSin,
    y:vertical*camera.rollCos+horizontal*camera.rollSin,z:forward*camera.pitchCos-y*camera.pitchSin};
}
// Triangle and quad batches consume their vertices synchronously. Reuse projection
// storage for these hot paths, including the eight corners of each roadside prop.
const projectedPool=Array.from({length:9},(_,n)=>Array.from({length:n},()=>({x:0,y:0,z:0})));
function projectBatch(points) {
  const out=projectedPool[points.length];
  if(!out) return points.map(view);
  const c=camera;
  for(let i=0;i<points.length;i++) {
    const p=points[i],v=out[i],x=p.x-c.x,y=p.y-c.y,z=p.z-c.z;
    const forward=x*c.sin+z*c.cos;
    const horizontal=x*c.cos-z*c.sin,vertical=y*c.pitchCos+forward*c.pitchSin;
    v.x=horizontal*c.rollCos-vertical*c.rollSin;
    v.y=vertical*c.rollCos+horizontal*c.rollSin;
    v.z=forward*c.pitchCos-y*c.pitchSin;
  }
  return out;
}
function visibleBatch(points) {
  // Retain off-camera casters and reflectors close to the road.
  let mask=31;
  const rx=.51*width/focal,ry=.57*height/focal;
  for(let i=0;i<points.length;i++) {
    const p=points[i],z=p.z;
    if(z>=1 && z<240)return true;
    const x=z*rx+6,y=z*ry+6;
    mask&=(z<1?1:0)|(p.x<-x?2:0)|(p.x>x?4:0)|(p.y<-y?8:0)|(p.y>y?16:0);
    if(!mask)return true;
  }
  return false;
}
// A direction has no origin. Rotate normals directly and reuse the scratch
// vectors until the current polygon has been copied into its draw batch.
const facingNormals=[];
function rotateNormals(source) {
  if(!source)return;
  const c=camera;
  for(let i=0;i<source.length;i++){
    const n=source[i],out=facingNormals[i]??={x:0,y:0,z:0};
    const forward=n.x*c.sin+n.z*c.cos;
    const side=n.x*c.cos-n.z*c.sin;
    const vertical=n.y*c.pitchCos+forward*c.pitchSin;
    const length=Math.sqrt(n.x*n.x+n.y*n.y+n.z*n.z)||1;
    out.x=(side*c.rollCos-vertical*c.rollSin)/length;
    out.y=(vertical*c.rollCos+side*c.rollSin)/length;
    out.z=(forward*c.pitchCos-n.y*c.pitchSin)/length;
  }
  return facingNormals;
}
function polygon(points,color,opacity=1,material="stone",normals,projected=projectBatch(points)) {
  if(depthRenderer) {
    if(visibleBatch(projected)) {
      const localNormals=rotateNormals(normals);
      depthRenderer.polygon(projected,color,opacity,points,material,localNormals);
    }
    return;
  }
  const clipped = [];
  for (let i=0;i<projected.length;i++) {
    const a = projected[i], b = projected[(i+1)%projected.length];
    if(a.z>=1) clipped.push(a);
    if((a.z>=1)!==(b.z>=1)) {
      const t=(1-a.z)/(b.z-a.z);
      clipped.push({x:mix(a.x,b.x,t),y:mix(a.y,b.y,t),z:1});
    }
  }
  if(clipped.length<3) return;
  ctx.beginPath();
  for(const p of clipped) ctx.lineTo(width/2+focal*p.x/p.z,height*.55-focal*p.y/p.z);
  ctx.closePath();
  ctx.globalAlpha=opacity;
  ctx.fillStyle=color;
  ctx.fill();
  ctx.globalAlpha=1;
}
// polygon copies both buffers synchronously. Keep asphalt UVs isolated
// from every material that relies on world-space texture projection.
const plainStrip=Array.from({length:4},()=>({x:0,y:0,z:0,h:0}));
const asphaltStrip=Array.from({length:4},()=>({x:0,y:0,z:0,h:0,lane:0,station:0}));
// Sample a cross-section once for both edges. Its centre and deck math
// is generated from point(), including height-before-tier addition.
const stripFrames=new Array(512);
function stripPair(s,left,right,up,branch,l,r) {
  if(track.index===5 && run?.core?.fallAt!=null && s>track.length) {
    const end=track.points[track.length];
    const forward=s-track.length;
    const sin=Math.sin(end.h),cos=Math.cos(end.h);
    const x=end.x+sin*forward,z=end.z+cos*forward;
    l.x=x+cos*left;r.x=x+cos*right;
    l.z=z-sin*left;r.z=z-sin*right;
    l.y=r.y=end.y+up;l.h=r.h=end.h;
    return;
  }
  if((s&3)===0 && Number.isInteger(s) && s>=0 && s<track.points.length-1){
    const slot=(s>>2)&511,origin=track.points[s];
    let frame=stripFrames[slot];
    if(!frame || frame.origin!==origin || frame.h!==origin.h){
      frame=stripFrames[slot]={origin,h:origin.h,sin:Math.sin(origin.h),cos:Math.cos(origin.h),
        fork:forkAt(track,s),route:itinerary(track,s)};
    }
    if(!frame.fork && !frame.route){
      l.x=left ? origin.x+frame.cos*left : origin.x;
      r.x=right ? origin.x+frame.cos*right : origin.x;
      l.z=left ? origin.z-frame.sin*left : origin.z;
      r.z=right ? origin.z-frame.sin*right : origin.z;
      l.y=r.y=origin.y+up;l.h=r.h=origin.h;
      return;
    }
  }
  const sample = clamp(s,0,track.points.length-2);
  const i = Math.floor(sample), t = sample-i;
  const a = track.points[i], b = track.points[i+1];
  const heading=mix(a.h,b.h,t);
  let x=mix(a.x,b.x,t), z=mix(a.z,b.z,t), h=heading, y=mix(a.y,b.y,t)+up;
  const fork=forkAt(track,s);
  const route=itinerary(track,s);
  const driver=branch===undefined;
  if(route && s>=route.end){
    const lane=driver ? occupiedTier(route) : branch;
    if(lane){
      // The far ribbon settles onto the selected deck behind the divider.
      // The wheels have already reached full separation by the end of the ramp.
      const reveal=driver && run.s<route.cruise ?
        smoothMemory((run.s-route.gate)/(route.cruise-route.gate)) : 1;
      y+=lane*route.high*tierHeight(track,s)*reveal;
    }
  }
  if(driver && fork)branch=run?.pathFork===fork ? run.pathSide :
    run && run.s>=fork.start && run.s<fork.end ? run.forkSide||0 : 0;
  if(branch && fork && s>fork.start) {
    let shift=branch*forkOffsetAt(fork,s);
    const phase=Math.PI*(s-fork.start)/(fork.end-fork.start);
    let gradient;
    if(fork.lift){
      const approach=s<fork.nose;
      const span=approach ? fork.nose-fork.start : fork.end-fork.taper;
      const k=approach ? (s-fork.start)/span : (fork.end-s)/span;
      gradient=k>=1 ? 0 : branch*(approach?1:-1)*fork.width*branchSlope(k)/span;
      y+=branch*(route ? route.high*tierHeight(track,s) : forkAltitude(fork,s));
    }else{
      gradient=branch*24*Math.PI*Math.sin(2*phase)/(fork.end-fork.start);
    }
    x+=Math.cos(heading)*shift;
    z-=Math.sin(heading)*shift;
    h+=Math.atan(gradient);
  }
  const axis=fork?.lift && s>fork.start && s<fork.end ? heading : h;
  const cos=Math.cos(axis),sin=Math.sin(axis);
  l.x=left ? x+cos*left : x;
  r.x=right ? x+cos*right : x;
  l.z=left ? z-sin*left : z;
  r.z=right ? z-sin*right : z;
  l.y=r.y=y;l.h=r.h=h;
}
function strip(a,b,left,right,color,height=0,material="light",layer) {
  const vertices=material==="asphalt" ? asphaltStrip : plainStrip;
  stripPair(a,left,right,height,layer,vertices[0],vertices[1]);
  stripPair(b,left,right,height,layer,vertices[3],vertices[2]);
  if(material==="asphalt") {
    vertices[0].lane=vertices[3].lane=left;
    vertices[1].lane=vertices[2].lane=right;
    vertices[0].station=vertices[1].station=a;
    vertices[2].station=vertices[3].station=b;
  }
  polygon(vertices,color,1,material);
}
const solidFaces=[[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7],[4,5,6,7]];

// These arrays are scratch storage. The renderer consumes each opaque face
// synchronously and copies it into the current material buffer before return.
const boxWorld=Array.from({length:8},()=>({x:0,y:0,z:0}));
const boxQuads=solidFaces.map(indices=>({
  world:indices.map(i=>boxWorld[i]),view:indices.map(i=>projectedPool[8][i])
}));
function boxCorner(i,p,x,y,z,h){
  const foot=boxWorld[i],cap=boxWorld[i+4];
  foot.x=cap.x=p.x+x;foot.z=cap.z=p.z+z;
  foot.y=y;cap.y=y+h;
}

function solid(p,w,l,h,colors,base=0,material="stone") {
  if(material==="stone" && (colors===keepStone || colors===keepTrim)) material="limestone";
  const cos=Math.cos(p.h),sin=Math.sin(p.h);
  const dx=w*.5*cos,dz=w*.5*sin,lx=l*.5*sin,lz=l*.5*cos;
  const rise=l*.5*(p.slope||0),y=p.y+base;
  boxCorner(0,p,-dx-lx,y-rise,-lz+dz,h);
  boxCorner(1,p,dx-lx,y-rise,-lz-dz,h);
  boxCorner(2,p,dx+lx,y+rise,lz-dz,h);
  boxCorner(3,p,-dx+lx,y+rise,lz+dz,h);
  const vertices=boxWorld,projected=projectBatch(vertices);
  if(!visibleBatch(projected))return;
  if(depthRenderer && !colors.some(color=>color.length===9 && color.slice(7)!=="ff")) {
    for(let i=0;i<boxQuads.length;i++){
      const face=boxQuads[i],q=face.view;
      if(q[0].z<1 && q[1].z<1 && q[2].z<1 && q[3].z<1)continue;
      depthRenderer.polygon(q,colors[i],1,face.world,material);
    }
    return;
  }
  const faces=[];
  for(let index=0;index<solidFaces.length;index++) {
    const [a,b,c,d]=solidFaces[index];
    const za=projected[a].z, zb=projected[b].z, zc=projected[c].z, zd=projected[d].z;
    if(za<1 && zb<1 && zc<1 && zd<1) continue;
    faces.push({index,depth:((0+za)+zb)+zc+zd});
  }
  faces.sort((a,b)=>b.depth-a.depth);
  for(const {index} of faces) {
    const [a,b,c,d]=solidFaces[index];
    polygon([vertices[a],vertices[b],vertices[c],vertices[d]],colors[index],1,material,undefined,
      [projected[a],projected[b],projected[c],projected[d]]);
  }
}
const hash = n => (Math.sin(n*91.927+33.14)*43758.5453)%1+1;
function clearOfRoad(p,radius,overpassDistance) {
  const margin=roadHalfWidth+radius+.75;
  // The inbound launch ramp continues behind station zero in city coordinates.
  // Its deck and chase camera are outside this course's normal road cell grid.
  if(track.index===4 && !track.chapterTwo && p.z<radius+42 && p.z> -1560-radius &&
     Math.abs(p.x)<radius+44) return false;
  const reach=margin+3;
  // Coarse coordinates select one of 32k slots. An exact comparison
  // of all four inputs is required to reuse a clearance decision.
  const cache=track.sceneryClearance;
  const hash=Math.imul(p.x*256,73856093)^Math.imul(p.z*256,19349663)^
    Math.imul(radius*256,83492791)^Math.imul(overpassDistance||0,2654435761);
  const key=(hash^(hash>>>16))&32767;
  const saved=cache.get(key);
  if(saved && saved.x===p.x && saved.z===p.z && saved.radius===radius &&
     saved.distance===overpassDistance)return saved.clear;
  const withinRoad=segment=>{
    if(overpassDistance!==undefined && Math.abs(segment.distance-overpassDistance)<22) return false;
    const {a,dx,dz,lengthSquared}=segment;
    const fraction=clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/lengthSquared,0,1);
    return (p.x-a.x-dx*fraction)**2+(p.z-a.z-dz*fraction)**2<margin*margin;
  };
  let clear=!overRavine(track,p,radius);
  for(let x=Math.floor((p.x-reach)/sceneryCellSize);clear && x<=Math.floor((p.x+reach)/sceneryCellSize);x++) {
    for(let z=Math.floor((p.z-reach)/sceneryCellSize);z<=Math.floor((p.z+reach)/sceneryCellSize);z++) {
      if(track.roadCells.get(x+","+z)?.some(withinRoad)) {
        clear=false;
        break;
      }
    }
  }
  if(saved){
    saved.x=p.x;saved.z=p.z;saved.radius=radius;saved.distance=overpassDistance;saved.clear=clear;
  }else cache.set(key,{x:p.x,z:p.z,radius,distance:overpassDistance,clear});
  return clear;
}

function roadsideSolid(p,w,l,h,colors,base=0) {
  if(clearOfRoad(p,Math.hypot(w,l)/2)) solid(p,w,l,h,colors,base);
}

const shoulderEdge=roadHalfWidth+5;
const terrainWidth=58;
const terrainDepth=[10,13,8,15,7,12,13,9,10,8,9];
const bankColors=["#333941","#526d43","#21535d","#a7cbdb","#332749","#414b74","#9d6b56","#6c5990","#34171e","#3d515a","#6d5b50"];
const outerColors=["#242c36","#425d39","#19424e","#8db4ca","#251e3a","#545b83","#754c42","#564670","#261217","#30424e","#575044"];

// Fold a lifted or sunken shoulder back to the fixed landscape.
function terrainPoint(s,offset,shared=false) {
  const out=Math.max(0,Math.abs(offset)-shoulderEdge);
  const fall=(track.chapterTwo ? 16 : terrainDepth[track.index])*clamp(out/(terrainWidth-shoulderEdge),0,1);
  if(shared)return point(s,offset,-fall,0);
  const p=point(s,offset,-fall);
  const route=run?.pathFork;
  if(out>0 && route && s>=route.end && s<route.merge){
    const show=run.s>=route.cruise ? 1 : smoothMemory((run.s-route.gate)/(route.cruise-route.gate));
    p.y-=run.pathSide*route.high*tierHeight(track,s)*show*Math.min(1,out/(terrainWidth-shoulderEdge));
  }
  return p;
}

// Use the same broad terrain and neighbourhood pattern on every drive.
// Adjacent plots share a bias, while the two sides of a road are independent.
function landscapeBand(s,side,span,salt=0) {
  const t=s/span, n=Math.floor(t), k=n*37+side*913+salt*23;
  const a=t-n;
  return mix(hash(k)%1,hash(k+37)%1,a*a*(3-2*a));
}

const plotCellWidth=64;
function sceneryPlots() {
  if(track.plots) return track.plots;
  track.plots=new Map();
  track.plotCells=new Map();
  track.maxPlotRadius=0;
  for(let s=0;s<track.length+150;s+=24) {
    for(const side of [-1,1]) {
      const seed=s*13+side*729+track.index*59;
      const r=hash(seed)%1, q=hash(seed+4)%1;
      const band=landscapeBand(s,side,168,track.index);
      const city=track.index===0;
      const stagger=(hash(seed+13)%1-.5)*(city ? 11 : 19);
      const at=clamp(s+stagger,0,track.length);
      const offset=side*(city ? 25+band*15+r*10 : 22+band*13+r*19);
      const p=terrainPoint(at,offset,true);
      p.h+=city ? (landscapeBand(s,side,96,28)-.5)*.28 : ((hash(seed+8)%1)-.5)*.79;
      const landmark=s%96===48 && side===(s%192===48 ? 1 : -1);
      const radius=landmark ? 7.4 : [
        Math.hypot(8+r*12,11+r*13)/2,
        s%144===0 ? 6.2 : (5+r*4)*.72,
        9+r*5,
        (17+r*18)*.63,
        11,14
      ][track.index] ?? Math.hypot(11.5,16.5)/2;
      if(canyonAt(track,at,radius+4,radius+4) || !clearOfRoad(p,radius) || nearSceneryPlot(p,radius+2,true)) continue;
      const plot={p,offset,r,q,landmark,radius,band,at};
      track.plots.set(s+":"+side,plot);
      const key=Math.floor(p.x/plotCellWidth)+","+Math.floor(p.z/plotCellWidth);
      if(!track.plotCells.has(key)) track.plotCells.set(key,[]);
      track.plotCells.get(key).push(plot);
      track.maxPlotRadius=Math.max(track.maxPlotRadius,radius);
    }
  }
  return track.plots;
}

function nearSceneryPlot(point,radius,includePlotRadius=false) {
  const cellSize=plotCellWidth;
  if(!track.plotCells) sceneryPlots();
  const reach=radius+(includePlotRadius ? track.maxPlotRadius : 0);
  for(let x=Math.floor((point.x-reach)/cellSize);x<=Math.floor((point.x+reach)/cellSize);x++) {
    for(let z=Math.floor((point.z-reach)/cellSize);z<=Math.floor((point.z+reach)/cellSize);z++) {
      const plots=track.plotCells.get(x+","+z);
      if(!plots) continue;
      for(const plot of plots) {
        const distance=radius+(includePlotRadius ? plot.radius : 0);
        if(Math.hypot(point.x-plot.p.x,point.z-plot.p.z)<distance) return true;
      }
    }
  }
  return false;
}

function foundation(p,w,l,rise=.35) {
  const colors=[["#59616c","#3c4653","#38404f","#4c5360","#77818c"],
    ["#72745a","#55543c","#514d3a","#676349","#919576"],
    ["#345d6b","#264454","#24414c","#345463","#4a7583"],
    ["#7698ad","#4a6985","#4c6f8c","#6189a3","#a6cada"],
    ["#534a70","#423a60","#3b3553","#4c4468","#6e5e96"],
    ["#657699","#3d4f70","#424c6a","#576685","#9baac1"],
    ["#777894","#4f4f68","#565872","#63647f","#a3a0b4"],
    ["#746783","#48445b","#524a65","#665d75","#9487a1"]][track.index];
  solid({...p,y:p.y-15},w,l,15+rise,colors);
}

function landscapeLandmark(p,index,phase) {
  const local=(x,y,z)=>({x:p.x+x*Math.cos(p.h)+z*Math.sin(p.h),
    y:p.y+y,z:p.z-x*Math.sin(p.h)+z*Math.cos(p.h)});
  const paint=(front,side,top)=>[front,side,side,front,top];
  const foot={...p,h:p.h};
  foundation(foot,10,10);
  if(index===0) {
    solid(foot,9.6,9.6,1.2,paint("#516071","#394957","#a2aab4"),.32);
    solid(foot,7.6,7.6,6.2,paint("#355365","#253c51","#648998"),1.5);
    solid(foot,8.8,8.8,.38,paint("#53bbbe","#395c71","#aef8ed"),7.7);
    solid(foot,6.4,6.4,5.7,paint("#486578","#32475f","#7293a4"),8.08);
    for(const side of [-1,1]) for(const column of [-2.2,0,2.2]) {
      polygon([local(column-.58,2,side*3.83),local(column+.58,2,side*3.83),
        local(column+.58,6.7,side*3.83),local(column-.58,6.7,side*3.83)],"#e7c793");
    }
  } else if(index===1) {
    solid(foot,8.8,9,3.8,paint("#cfaa7f","#846c56","#ddb992"),.33);
    for(const side of [-1,1]) {
      polygon([local(side*4.7,4.08,-4.8),local(side*4.7,4.08,4.8),
        local(0,7,4.8),local(0,7,-4.8)],side===1 ? "#5c8073" : "#3f655a");
      polygon([local(-4.4,4.1,side*4.5),local(4.4,4.1,side*4.5),local(0,6.8,side*4.5)],"#b89168");
      solid({...local(side*2.35,0,0),h:p.h},.9,.9,6.4,paint("#a29283","#766559","#c2ad95"),.35);
    }
  } else if(index===2) {
    solid(foot,7,8,1.25,paint("#3b747b","#274958","#74b9ad"),.33);
    for(const side of [-1,1]) {
      const strut={...local(side*2.8,0,0),h:p.h};
      solid(strut,.85,1.2,3.1,paint("#577381","#304858","#9fc5c7"),1.5);
    }
    solid(foot,7.3,7.6,2.85,paint("#507a89","#314e66","#9ac4c2"),4.55);
    for(const side of [-1,1]) for(const x of [-2.15,0,2.15]) {
      polygon([local(x-.68,5.2,side*3.84),local(x+.68,5.2,side*3.84),
        local(x+.68,6.38,side*3.84),local(x-.68,6.38,side*3.84)],"#a3fff0");
    }
  } else if(index===3) {
    solid(foot,9.8,9.8,1,paint("#a4d0e2","#6585a2","#e9f8ff"),.32);
    for(const side of [-1,1]) {
      const pillar={...local(side*3.6,0,0),h:p.h};
      solid(pillar,1.55,2,7,paint("#8cb5ce","#5c829e","#d9f3fb"),1.3);
      solid(pillar,2,2.5,.52,paint("#e3a57d","#aa7159","#f4ba90"),7.78);
    }
    solid(foot,8.6,2.3,.9,paint("#b8dcec","#6f9bb4","#e2f6fd"),8.2);
  } else {
    solid(foot,8.8,8.8,2,paint("#71658e","#494360","#aca0c9"),.32);
    solid(foot,1.4,1.4,5.3,paint("#9a96bc","#585675","#c6bfd7"),2.3);
    const ring=[];
    const tilt=.47+Math.sin(phase)*.13;
    for(let i=0;i<16;i++) {
      const angle=i*Math.PI/8;
      const x=Math.cos(angle)*4.1, z=Math.sin(angle)*4.1;
      ring.push(local(x,8.36+z*tilt,z));
    }
    const center=local(0,7.37,0);
    for(let i=0;i<ring.length;i++) polygon([center,ring[i],ring[(i+1)%ring.length]],i%2 ? "#aca9d5" : "#8383b6");
    solid(foot,.36,.36,2.1,paint("#a7d8ec","#7296b2","#e1ffff"),7.35);
  }
}

function terracedHouse(p,seed) {
  const local=(x,y,z)=>({x:p.x+x*Math.cos(p.h)+z*Math.sin(p.h),
    y:p.y+y,z:p.z-x*Math.sin(p.h)+z*Math.cos(p.h),h:p.h});
  const wall=(hash(seed+13)%1)<.48 ? ["#a18478","#755651","#806968","#907568","#cba89b"] :
    ["#bbb5a4","#827f79","#807a75","#a69d8f","#d1c5ad"];
  const trim=["#d8cdb6","#999789","#a9a295","#c2b6a1","#ebe0ca"];
  const roof=["#454353","#302e39","#343541","#4d4653","#615461"];
  const height=9.6+(hash(seed)%1)*5.5;
  foundation(p,10.2,11.8);
  solid(p,9.6,11,height,wall,0,depthRenderer && !simpleGraphics ? "limestone" : "stone");
  solid(p,10.1,11.5,.30,trim,height-.25);
  solid(p,9.0,10.6,.53,roof,height+.06);
  const ridge=height+2.3;
  const close=depthRenderer && !simpleGraphics && view(p).z<155;
  if(close) {
    solid(p,10.1,11.42,.22,trim,height-.79,"limestone");
    solid(p,.32,11.24,.16,roof,ridge-.1,"metal");
    const chimney=local(1.21,height+.4,-2.76);
    solid(chimney,1.11,1.22,2.53,wall,0,"limestone");
    solid(chimney,1.33,1.41,.21,trim,2.53,"limestone");
  }
  for(const side of [-1,1]) {
    polygon([local(side*4.8,height,-5.5),local(side*4.8,height,5.5),
      local(0,ridge,5.5),local(0,ridge,-5.5)],roof[side===1?0:1]);
    polygon([local(-4.8,height,side*5.5),local(4.8,height,side*5.5),
      local(0,ridge,side*5.5)],wall[0]);
    if(close && side*((camera.x-p.x)*Math.sin(p.h)+(camera.z-p.z)*Math.cos(p.h))>5.5) {
      for(let y=1.1;y<height-2.35;y+=3) for(const x of [-3,0,3]) {
        solid(local(x,y,side*5.56),1.8,.25,2.06,trim,0,"limestone");
        const pane=(l,b,r,t,z,color,kind)=>polygon([local(x+l,y+b,z*side),local(x+r,y+b,z*side),
          local(x+r,y+t,z*side),local(x+l,y+t,z*side)],color,1,kind);
        const lit=hash(seed+y+x*19)%1>.68;
        pane(-.68,.18,.68,1.89,5.7,lit ? "#efc18d" : "#405569",lit ? "light" : "metal");
        pane(-.04,.18,.04,1.89,5.72,trim[2],"stone");
        pane(-.68,1.26,.68,1.34,5.72,trim[2],"stone");
        solid(local(x,y+.04,side*5.67),2.04,.34,.13,trim);
      }
    }
    for(let y=2.1;y<height-1.2;y+=3) {
      for(const z of [-2.7,0,2.7]) {
        const bay=local(side*4.74,y,z);
        solid(bay,.5,1.56,1.96,trim);
        solid(local(side*5.011,y+.23,z),.025,1.14,1.39,
          Array(5).fill((Math.round(y+z+seed)%3===0) ? "#c8a577" : "#496476"),0,"metal");
        solid(local(side*5.06,y+.12,z),.19,1.82,.16,trim);
      }
      solid(local(side*4.82,y-.36,0),.25,11.12,.14,trim);
    }
  }
}

function boulevardDetails(s,side) {
  const curb=roadHalfWidth+3.2;
  const tree=point(s+9,side*curb,.06);
  if(!clearOfRoad(tree,2.24)) return;
  if(depthRenderer) {
    const size=5.8+(hash(s+side)%1)*1.8;
    placeTree(tree,4.4,size,"#ceddbc");
    if(!simpleGraphics && view(tree).z<140) {
      solid(tree,1.45,1.8,.92,["#827d74","#525967","#494f57","#666b76","#938e81"],-.57,"limestone");
      solid(tree,1.22,1.55,.04,Array(5).fill("#413831"),.35,"terrain");
    }
  }
  if(simpleGraphics || view(tree).z>125) return;
  const bench=point(s+14,side*(curb+.1));
  if(clearOfRoad(bench,1.6)) {
    const steel=Array(5).fill("#555d64");
    const seat=["#af8c6a","#765b46","#876951","#9a765a","#c8aa85"];
    for(const dz of [-.75,.75]) solid(point(s+14+dz,side*(curb+.1)),.45,.20,.54,steel,0,"metal");
    solid(bench,.57,2.15,.12,seat,.52);
    solid(point(s+14,side*(curb+.34)),.10,2.15,.36,seat,.72);
  }
}

function distantBridge() {
  const base=point(430,112,-7);
  const at=(x,z,y=0)=>({x:base.x+x,z:base.z+z,y:base.y+y,h:0});
  if(view(base).z < -160 || !clearOfRoad(base,76)) return;
  const red=["#9d624e","#684643","#754d42","#a97153","#c38b6c"];
  const steel=["#b7987c","#68646a","#665868","#92796d","#c4ab96"];
  solid(at(0,0),22,122,2.2,steel,12,"metal");
  for(const z of [-38,38]) {
    for(const side of [-1,1]) {
      solid(at(side*10,z),3.5,4.75,54,red,-3);
      solid(at(side*10,z),5.0,5.9,1.35,steel,49,"metal");
    }
    for(const y of [25,43]) solid(at(0,z),23,3.1,2.1,red,y,"metal");
  }
  const cable=z=>23+27*(Math.abs(z)/38)**1.75;
  for(const side of [-1,1]) for(let z=-38;z<38;z+=4) {
    polygon([at(side*10,z,cable(z)),at(side*10,z+4,cable(z+4)),
      at(side*10,z+4,cable(z+4)+.32),at(side*10,z,cable(z)+.32)],"#b0745f",1,"metal");
    solid(at(side*10,z),.21,.21,cable(z)-14,steel,14,"metal");
  }
}

function landscapeSpire(p,radius,height,seed,ice) {
  if(ice && depthRenderer) {
    const eye=view(p);
    if(eye.z<-radius || Math.abs(eye.x)>(eye.z+radius)*width/(2*focal)+radius+height*.55) return;
    const close=!simpleGraphics && eye.z<165 && resolutionLevel<4;
    const cache=track.seracFaces ??= new Map();
    const id=seed+":"+p.x+":"+p.z+":"+Number(close);
    const cached=cache.get(id);
    if(cached && cached.x===p.x && cached.z===p.z && cached.y===p.y) {
      for(const [vertices,tone,mat] of cached.faces)polygon(vertices,tone,1,mat);
      return;
    }
    const faces=[];
    const count=close ? 12 : 6;
    const lean=(hash(seed+41)%1-.5)*.32,phase=seed*.37;
    const variation=hash(seed+3)%1;
    const ridge=height*(.57+variation*.43);
    const top={x:p.x+radius*lean,y:p.y+ridge*(.82+.15*variation),z:p.z+radius*.08};
    const tilt=(hash(seed+5)%1-.5)*.38;
    const section=k=>{
      const angle=phase+k*Math.PI/6;
      const r=radius*(.75+.19*(hash(seed*7+k*17)%1));
      const shift=.17*(hash(k*53+seed)%1);
      const ledge=.16+.23*(hash(k*11+seed)%1);
      const cap=.78+shift+tilt*Math.cos(angle)+.062*Math.sin(angle*3);
      const vertex=(y,reach)=>({x:p.x+r*Math.cos(angle)*reach+radius*y*lean,
        z:p.z+r*Math.sin(angle)*reach+radius*.08*y,y:p.y+ridge*y});
      return [vertex(-.55,1),vertex(ledge,.84+shift*.66),
        vertex(cap-.09,.55+variation*.12+shift),vertex(cap,.46+variation*.13+shift)];
    };
    const colors=["#81b2c0","#91b6c4","#608aa2","#a7c2cc"];
    const first=section(0);
    let a=first;
    for(let i=1;i<=count;i++) {
      const b=i===count ? first : section(i*12/count);
      const shade=colors[Math.floor((hash(seed+i*12/count)%1)*4)];
      const fissure=(hash(seed*47+i*12/count)%1)>.73;
      faces.push([[a[0],b[0],b[1],a[1]],fissure?"#627f8b":"#7a9eb0",fissure?"rock":"crystal"]);
      faces.push([[a[1],b[1],b[2],a[2]],shade,"crystal"]);
      faces.push([[a[2],b[2],b[3],a[3]],fissure?"#bad2dc":"#d3e3e8",fissure?"crystal":"snow"]);
      faces.push([[a[3],b[3],top],"#e2eef4","snow"]);
      a=b;
    }
    if(cache.size>=112)cache.delete(cache.keys().next().value);
    cache.set(id,{x:p.x,y:p.y,z:p.z,faces});
    for(const [vertices,tone,mat] of faces)polygon(vertices,tone,1,mat);
    return;
  }
  const sides=!simpleGraphics && view(p).z<155 ? 9 : 6;
  const colors=ice ? ["#9cc6dd","#b1d7e9","#699bbd","#d6ecf7"] :
    ["#355939","#4d7242","#2c503a","#67864b"];
  const ring=(level,scale)=>Array.from({length:sides},(_,i)=>{
    const angle=i*Math.PI*2/sides+seed+level*.21;
    const distance=radius*scale*(.76+.24*(hash(seed+i*11)%1));
    return {x:p.x+Math.cos(angle)*distance,z:p.z+Math.sin(angle)*distance,
      y:p.y+height*(level+.075*(hash(i*41+seed)%1))};
  });
  const base=ring(ice ? -.16 : 0,1);
  const middle=ring(ice ? .65 : .32,ice ? .78 : .86);
  const peak={x:p.x+radius*.18,y:p.y+height,z:p.z-radius*.15};
  for(let i=0;i<sides;i++) {
    const j=(i+1)%sides;
    polygon([base[i],base[j],middle[j],middle[i]],colors[i%4],1,ice ? "crystal" : "terrain");
    polygon([middle[i],middle[j],peak],ice ? "#def6ff" : colors[(i+1)%4],1,ice ? "crystal" : "terrain");
  }
}

// Place a complete, world-oriented tree. The shape never turns towards the lens.
function placeTree(p,span,tall,tint){
  if(!depthRenderer)return;
  const origin=view(p),z=origin.z;
  if(z<1-span || Math.abs(origin.x)>width/(2*focal)*(Math.max(0,z)+span)+span+6)return;
  const q=hash(p.x*.61+p.z*.277)%1;
  const h=q*6.283185;
  const c=Math.cos(h),s=Math.sin(h);
  const pixels=focal*tall/Math.max(1,z);
  const detail=simpleGraphics || pixels<29 ? 0 : resolutionLevel>=3 || mobileMode || pixels<76 ? 1 : 2;
  depthRenderer.tree(origin,view({x:p.x+c,y:p.y,z:p.z-s}),view({x:p.x,y:p.y+1,z:p.z}),
    view({x:p.x-s,y:p.y,z:p.z-c}),span,tall,tint,detail,q);
}

// Build only the two visible elevations. Coordinates are relative to each tower's own footing.
function towerPodium(p,w,d,h,seed) {
  const eye=view(p);
  if(eye.z<-12 || eye.z>225 || Math.abs(eye.x)>(eye.z+35)*width/(2*focal)+24) return;
  const cs=Math.cos(p.h),sn=Math.sin(p.h);
  const localX=(camera.x-p.x)*cs-(camera.z-p.z)*sn;
  const localZ=(camera.x-p.x)*sn+(camera.z-p.z)*cs;
  const variant=hash(seed+36)%1;
  const stone=variant<.38 ? "#b6a895" : variant<.71 ? "#738494" : "#947e78";
  const light=variant<.5 ? "#ffd19b" : "#b3daed";
  const top=h/Math.max(1,Math.round(h/3.48))*(variant>.37 && h>17 ? 2 : 1);
  const near=eye.z<(resolutionLevel>2 ? 93 : 149);
  for(let axis=0;axis<2;axis++) {
    const along=axis ? d : w;
    const out=axis ? w/2 : d/2;
    const eyeCoord=axis ? localX : localZ;
    if(Math.abs(eyeCoord)<out-.7) continue;
    const dir=Math.sign(eyeCoord);
    const at=(u,y,v)=>{
      const x=axis ? dir*(out+v) : u,z=axis ? u : dir*(out+v);
      return {x:p.x+x*cs+z*sn,y:p.y+y,z:p.z+z*cs-x*sn};
    };
    const plane=(a,b,low,high,v,color,mat="metal")=>
      polygon([at(a,low,v),at(b,low,v),at(b,high,v),at(a,high,v)],color,1,mat);
    const ledge=(a,b,y,extent,depth,color)=>{
      plane(a,b,y,y+depth,extent,color);
      const level=p.y+y>camera.y ? y : y+depth;
      polygon([at(a,level,.01),at(a,level,extent),at(b,level,extent),at(b,level,.01)],
        level===y ? "#333943" : "#b4b2b0",1,"metal");
      for(const edge of [a,b]) polygon([at(edge,y,.01),at(edge,y,extent),
        at(edge,y+depth,extent),at(edge,y+depth,.01)],color,1,"metal");
    };
    const span=along*.5;
    const count=Math.max(3,Math.floor(along/3.3));
    const bay=(along-.88)/count;
    plane(-span,span,-.08,.87,.12,stone,"limestone");
    plane(-span,span,top-.69,top,.16,stone,"limestone");
    ledge(-span-.16,span+.16,top-.37,.61,.29,"#495662");
    plane(-span+.42,span-.42,top-.31,top-.23,.64,light,"light");
    for(let i=0;i<=count;i++) {
      const u=-span+.44+i*bay;
      plane(u-.19,u+.19,.08,top-.4,.35,stone,"limestone");
      if(near) for(const edge of [u-.19,u+.19]) polygon([at(edge,.08,.02),at(edge,.08,.35),
        at(edge,top-.4,.35),at(edge,top-.4,.02)],"#4b515a",1,"stone");
      if(i===count) continue;
      if(near) {
        plane(u+.2,u+bay-.2,.86,1.01,.16,"#303948");
        plane(u+.2,u+bay-.2,top-.88,top-.78,.12,light,"light");
        if(top>5) plane(u+.2,u+bay-.2,3.19,3.46,.13,"#232e3a");
      }
    }
    if(near) {
      const entry=bay*.71;
      ledge(-entry,entry,Math.min(3.14,top-.93),1.15,.2,"#8d958f");
      if(track.index===0 && !track.chapterTwo && along>6.8 && eye.z<119) {
        // Project the shop into the recess between the existing stone piers.
        const color=variant>.71 ? "#9c4735" : variant>.45 ? "#384e4e" : "#24405b";
        const canopy=Math.min(top-.94,3.42);
        for(let i=0;i<count;i++) {
          const u=-span+.44+i*bay, left=u+.205,right=u+bay-.205;
          const isDoor=i===Math.floor(count*.5);
          const bottom=isDoor?.05:.52;
          plane(left,right,bottom,canopy,.135,"#293a49","metal");
          const opening=(left+right)*.5;
          plane(left+.06,right-.06,bottom+.06,canopy-.09,.143,
            isDoor?"#263143":variant>.49?"#a48969":"#6a797d","facade");
          plane(opening-.043,opening+.043,bottom,canopy,.18,"#29303c");
          if(isDoor) {
            plane(opening+.11,opening+.15,.85,1.53,.195,"#d4c8ac");
            continue;
          }
          polygon([at(left,canopy,.15),at(right,canopy,.15),at(right,canopy-.38,1.12),
            at(left,canopy-.38,1.12)],color,1,"stone");
          plane(left,right,canopy-.55,canopy-.38,1.12,color,"stone");
          plane(left,right,canopy-.52,canopy-.49,1.14,"#ccb692","metal");
        }
        if(top>5) {
          ledge(-span,span,canopy+.04,.57,.46,"#494442");
          plane(-span+.1,span-.1,canopy+.42,canopy+.465,.58,light,"light");
        }
        if(h>12 && variant>.37) {
          const floor=h/Math.round(h/3.48);
          const step=variant>.78?3:4;
          for(let j=step;j*floor<h-1;j+=step) {
            ledge(-span,span,j*floor-.34,.39,.39,stone);
            plane(-span,span,j*floor-.28,j*floor-.22,.4,"#3d4146");
          }
        }
      }
      const stride=variant>.54 ? 3 : 4;
      for(let j=1;j<stride;j++) {
        const x=along*(j/stride-.5);
        plane(x-.085,x+.085,top,h-.34,.2,stone);
        for(const edge of [x-.085,x+.085]) polygon([at(edge,top,0),at(edge,top,.2),
          at(edge,h-.34,.2),at(edge,h-.34,0)],"#405368",1,"metal");
      }
    }
  }
}

// Anchor each floor to the tower, so window rows stay level around bends and on hills.
function glazedTower(p,w,depth,h,seed,tint,litColor) {
  if(track.index===4 && !track.chapterTwo && !simpleGraphics && depthRenderer)
    return starTower(p,w,depth,h,seed,tint,litColor);
  const c=Math.cos(p.h),sn=Math.sin(p.h);
  // Preserve square bases under shops. Set back the chamfered office towers.
  if((track.index===0 || track.index===errorWorld) && depthRenderer && !simpleGraphics &&
     !track.chapterTwo && h>16 && view(p).z<650 && (hash(seed+69)%1)>.36)
    return districts.glass(p,w,depth,h,seed,tint,litColor);
  const floors=Math.max(1,Math.round(h/3.48));
  const u0=Math.floor((hash(seed+14)%1)*32)/32,v0=Math.floor(hash(seed)*16)/16;
  const corner=(x,y,z,u=0,v=0)=>({x:p.x+x*c+z*sn,z:p.z+z*c-x*sn,y:p.y+y,plantU:u0+u,plantV:v0+v});
  const ring=[[-w/2,-depth/2],[w/2,-depth/2],[w/2,depth/2],[-w/2,depth/2]];
  const roof=[];
  for(let i=0;i<4;i++) {
    const [x,z]=ring[i], [tx,tz]=ring[(i+1)%4];
    const u=Math.round((i%2 ? depth : w)/1.71)/32;
    const edge=corner(x,h,z,0,floors/16);
    roof.push({x:edge.x,y:edge.y,z:edge.z});
    polygon([corner(x,0,z,0,0),corner(tx,0,tz,u,0),corner(tx,h,tz,u,floors/16),edge],tint,1,"facade");
    if(litColor && i%2===0) {
      const accent=z+Math.sign(z)*.05;
      polygon([corner(x,h-.74,accent),corner(tx,h-.74,accent),corner(tx,h-.55,accent),corner(x,h-.55,accent)],litColor,1,"light");
    }
  }
  polygon(roof,"#5a6675",1,"metal");
}

// Cache the world-space faces of nearby scenery. Only the current stretch stays resident.
function vergeFaces(s,side) {
  const cache=track.vergeCache ??= new Map();
  // Cached snow banks and kerbs on different decks cannot share heights.
  const key=s*8+(side>0?4:0)+occupiedTier(itinerary(track,s+12));
  if(cache.has(key)) return cache.get(key);
  if(cache.size>=64) cache.delete(cache.keys().next().value);
  const faces=[];
  cache.set(key,faces);
  const rand=i=>hash(s*71+side*932+i*3.7)%1;
  const face=(vertices,color,kind,reach=165)=>faces.push({vertices,color,kind,reach});
  const plant=(root,span,tall,tint,reach)=>faces.push({root,span,tall,tint,reach});
  const grassStrip=(d,offset,span,height,tint)=>{
    const corner=(u,v)=>{
      const p=terrainPoint(d+span*(u-.5),side*offset);
      return {x:p.x,y:p.y+height*v-.11,z:p.z,plantU:u,plantV:v};
    };
    face([corner(0,0),corner(1,0),corner(1,1),corner(0,1)],tint,"grass",90);
  };
  const bank=(d,offset,radius)=>{
    const p=terrainPoint(d,side*offset);
    return clearOfRoad(p,radius) ? p : null;
  };
  const index=track.index;
  if(index===1) {
    // Coherent groups of trees leave clearings between the rows of turbines.
    const grove=.65*landscapeBand(s,side,134,11)+.35*landscapeBand(s,side,56,13);
    const dry=rand(62)>.55;
    // Weathered talus sits below the grass line and follows the banking.
    if(rand(213)<.49 && !simpleGraphics) for(let i=0;i<4;i++) {
      const size=.46+(rand(313+i)**2)*1.72;
      const root=bank(s+2+rand(320)*13+rand(331+i)*7,19+rand(423+i)*5,size*1.31);
      if(!root || nearSceneryPlot(root,1.3,true))continue;
      const toe=[],ledge=[];
      const height=size*(.42+.38*rand(500+i));
      for(let j=0;j<5;j++) {
        const a=j*Math.PI*.4+rand(529+i)*2;
        const dx=Math.cos(a)*size,dz=Math.sin(a)*size*.73;
        toe.push({x:root.x+dx,y:root.y-size*.37,z:root.z+dz});
        ledge.push({x:root.x+dx*.68,y:root.y+height*(.44+rand(470+i*9+j)*.48),z:root.z+dz*.61});
      }
      for(let j=0;j<5;j++) {
        const n=(j+1)%5;
        face([toe[j],toe[n],ledge[n],ledge[j]],j%2?"#948d7e":"#777768","rock",94);
      }
      face(ledge,dry?"#b0aa95":"#979f83","rock",94);
    }
    for(let i=0;i<3;i++) {
      const d=s+1.3+i*8+rand(i)*5.4;
      const t=rand(16+i);
      if(t>.84-grove*.85) {
        const root=bank(d,22+rand(i+8)*9+(1-grove)*5,4.7);
        if(root && !nearSceneryPlot(root,4.5,true)) {
          root.y-=.39;
          const size=6.8+rand(i+21)*7.7+2.4*grove;
          const shade=blendHex("#a6bbb7",dry ? "#f5e4a4" : "#e0efbc",rand(i+14));
          const span=size*(.77+rand(27+i)*.34);
          plant(root,span,size,shade,255);
        }
      }
      if(grove>.3 && rand(74+i)>.45-grove*.41) {
        const stand=bank(d,34+rand(57+i)*15,5.7);
        if(stand && !nearSceneryPlot(stand,3,true)) {
          stand.y-=.54;
          const size=9+rand(58+i)*10;
          const tone=blendHex("#91b3a7","#cbd39d",t);
          plant(stand,size*1.02,size,tone,250);
        }
      }
      const p=bank(d,18.2+rand(47+i)*3.1+(1-grove)*2.3,1.86);
      if(!p) continue;
      p.y-=.32;
      const shade=blendHex("#9cb798",dry ? "#ebd497" : "#d0dba1",t);
      plant(p,3+3*t,2+t*1.9,shade,144);
      for(let j=0;j<3;j++) {
        const row=d+j*2.4-3.2;
        grassStrip(row,16.1+rand(j+i*5)*1.48,3.8,.58+.85*rand(51+i+j),j%2 ? "#acd692" : "#d7dda2");
        grassStrip(row+.55,15.37+rand(i*3+j)*.48,3.13,.29+.47*rand(13+i+j),dry ? "#e2cf98" : "#afc68a");
      }
    }
  } else if(index===0) {
    if(s%48!==0 && rand(27)>.16) {
      const p=bank(s+6+rand(28)*8,18.2+rand(29)*.55,2.2);
      if(p) {
        const size=5.6+rand(6)*2;
        plant(p,4.3,size,"#e0e2bc",200);
      }
    }
    const hedges=Math.floor(landscapeBand(s,side,52,21)*6+.8);
    for(let j=0;j<hedges;j++) {
      const p=bank(s+1.5+j*1.16+rand(63)*2.4,18.4,1.2);
      if(!p) continue;
      p.y-=.1;
      plant(p,2.55,1.25+rand(j)*.6,"#bccdb0",114);
    }
  } else if(index===2 || index===3 || index===6 && s<track.ascentStart-24) {
    const ice=index===3,reef=index===2;
    for(let i=0;i<(ice ? 6 : 4);i++) {
      const r=rand(5+i),size=.65+r*(ice ? 3.6 : reef ? 3 : 1.08);
      const p=bank(s+3+i*3.5,17.1+size+rand(11+i)*5,size*1.32);
      if(!p) continue;
      p.y-=size*.12;
      const rise=size*(.53+rand(22+i)*(ice ? 1.54 : .76));
      const at=(k,y,span)=>{
        const theta=k*Math.PI/3+i;
        const radius=span*size*(.69+rand(k+6*i)*.31);
        return {x:p.x+Math.cos(theta)*radius+size*y*.17,
          z:p.z+Math.sin(theta)*radius,y:p.y+y*rise};
      };
      const base=[],ledge=[];
      for(let k=0;k<6;k++) {
        base.push(at(k,-.74,1.14));
        ledge.push(at(k,.34+rand(k+33)*.42,.72));
      }
      const peak=at(3,1,.24);
      const hues=ice ? ["#729fb9","#b9e0e9","#81baca"] : reef ?
        ["#31747b","#498788","#385c76"] : ["#a1765d","#a67e71","#78584c"];
      const reach=i%2 ? 102 : 190;
      for(let k=0;k<6;k++) {
        const j=(k+1)%6;
        face([base[k],base[j],ledge[j],ledge[k]],hues[k%3],ice ? "crystal" : "rock",reach);
        face([ledge[k],ledge[j],peak],ice ? "#e7f4ff" : hues[(k+1)%3],ice ? "snow" : "rock",reach);
      }
      if(reef && i===0) {
        const coral=rand(82)>.5 ? "#ec8888" : "#ac87d4";
        const stem=(x,y,z)=>({x:peak.x+x,y:peak.y+y,z:peak.z+z});
        for(let n=-3;n<=3;n++) {
          const h=1.1+rand(85+n)*1.65;
          const dx=n*.42, z=.27*Math.sin(n*5);
          const tip=stem(dx,h,z);
          face([stem(-.18,-.24,0),stem(.18,-.24,0),stem(dx+.07,h,z),tip],coral,"rock",112);
          for(const sign of [-1,1]) face([stem(dx*.57,h*.57,z*.57),stem(dx*.57+.14,h*.57,z*.57),
            stem(dx+.41*sign,h*.91,z+.12)],coral,"rock",90);
        }
      }
    }
  }
  return faces;
}

function drawVerge(s,side,depth) {
  if(!depthRenderer || simpleGraphics || track.chapterTwo || depth>255 || depth<-20) return;
  if(![0,1,2,3,6].includes(track.index) || s+24>=track.length) return;
  const mid=view(point(s+12,side*21));
  if(mid.z<-17 || Math.abs(mid.x)>(mid.z+24)*width/(2*focal)+26) return;
  const range=Math.max(0,mid.z)*(resolutionLevel>=3 ? 1.42 : 1);
  for(const item of vergeFaces(s,side)) {
    if(range>=item.reach || resolutionLevel>=4 && item.reach<=100) continue;
    if(item.root){placeTree(item.root,item.span,item.tall,item.tint); continue;}
    polygon(item.vertices,item.color,1,item.kind);
  }
}

function infillCityBlock(s,side) {
  const seed=s+side*839;
  const district=landscapeBand(s,side,202,12);
  const mid=point(s+6+11*(hash(seed+13)%1),side*(80+22*district+17*(hash(seed+61)%1)));
  mid.h+=(landscapeBand(s,side,135,38)-.5)*.65;
  mid.y=landSurface-1;
  const eye=view(mid);
  if(eye.z>5 && Math.abs(eye.x)<eye.z*width/(2*focal)+60 && clearOfRoad(mid,14)) {
    const r=hash(seed)%1;
    const w=10+r*6,d=12+5*(hash(seed+19)%1),h=34+district*73+35*(hash(seed+10)%1);
    const tint=r>.6 ? "#dfcbc0" : r>.27 ? "#8baec5" : "#9ca2bf";
    glazedTower(mid,w,d,h,seed,tint,r>.67 ? "#dfb996" : null);
    if(r>.27) {
      const crown={...mid,y:mid.y+h};
      glazedTower(crown,w*.74,d*.72,4+11*r,seed+29,tint);
    }
  }
  const p=terrainPoint(s+10+4*(hash(seed+14)%1),side*(23.9+3.4*(hash(seed+41)%1)));
  const proj=view(p);
  if(proj.z<-8 || Math.abs(proj.x)>(proj.z+18)*width/(2*focal)+25 ||
     !clearOfRoad(p,6.4) || nearSceneryPlot(p,6.5,true)) return;
  const height=5.7+3.4*Math.floor((hash(seed+3)%1)*3);
  foundation(p,7.6,9.5);
  glazedTower(p,7.3,9.2,height,seed+62,"#b4bdc7");
  const cap=["#777779","#4a505b","#485665","#737984","#a5a9ae"];
  solid(p,7.8,9.7,.38,cap,height-.02,"limestone");
  solid(p,4.2,5.4,1.62,cap,height+.35,"metal");
  if(proj.z<145) towerPodium(p,7.3,9.2,height,seed);
}

function scenery(s, side) {
  if(track.index===5 || track.index===7) return;
  if(track.index===0 && !track.chapterTwo && depthRenderer && !simpleGraphics) infillCityBlock(s,side);
  const plot=sceneryPlots().get(s+":"+side);
  if(!plot) return;
  const {r,q,offset,landmark,at}=plot;
  const path=run?.pathFork;
  // Keep the plot index independent of the driver's first route choice.
  let p=plot.p;
  if(path && at>=path.end && at<path.merge){
    p=terrainPoint(at,offset);
    p.h=plot.p.h;
  }
  if(track.index===0 && plot.radius>=7.7 && s%144<=48) {
    terracedHouse(p,s);
    return;
  }
  if(landmark) {
    landscapeLandmark(p,track.index,s);
    return;
  }
  const color = track.decor;
  if (track.index === 0) {
    const h=10+q*48+plot.band**2*49, w=7+r*12, depth=10+r*13;
    foundation(p,w+.6,depth+.6);
    const walls=[["#4a556b","#334153","#29344a","#505c74","#75859a"],
      ["#4e4054","#48374b","#332a40","#62516b","#806782"],
      ["#384e57","#2c3e47","#26333f","#4d6267","#708b8e"]][Math.floor(r*3)];
    if(depthRenderer) {
      const tint=["#c6d7ed","#f8d9d5","#bde6e8"][Math.floor(r*3)];
      glazedTower(p,w,depth,h,s+side,tint,q>.36 ? (r>.62 ? "#febc86" : q>.67 ? "#60d7ff" : "#eda2d9") : null);
      if(!simpleGraphics && !track.chapterTwo && s<track.length-480)
        towerNeon(p,w,depth,h,side,s+13*side);
    } else solid(p,w,depth,h,walls,0,r>.47 ? "metal" : "stone");
    solid(p,w+.18,depth+.18,.45,["#59677a","#3b4a5c","#354154","#637389","#8596a3"],h-.2);
    if(s%72===0) {
      solid(p,w*.48,depth*.26,2.35,["#606b78","#454f5a","#3b4452","#62727d","#8d9ba4"],h);
      solid(p,.17,.17,4.4,Array(5).fill("#b6bac4"),h+2.3);
    }
    if(depthRenderer) {
      if(!simpleGraphics && !track.chapterTwo) towerPodium(p,w,depth,h,s+side);
      if(!simpleGraphics && view(p).z<185) {
        const trim=["#899baa","#54647b","#4b5e74","#778597","#b2bfcb"];
        for(let floor=6;floor<h-1;floor+=14) solid(p,w+.33,depth+.33,.26,trim,floor,"metal");
        for(const x of [-1,1]) for(const z of [-1,1]) {
          const dx=x*w*.49,dz=z*depth*.49;
          const pier={x:p.x+dx*Math.cos(p.h)+dz*Math.sin(p.h),z:p.z+dz*Math.cos(p.h)-dx*Math.sin(p.h),y:p.y,h:p.h};
          solid(pier,.49,.49,h,trim,0,"metal");
        }
      }
      return;
    }
    const near=view(p).z<145;
    const facing=Math.sign((camera.x-p.x)*Math.cos(p.h)-(camera.z-p.z)*Math.sin(p.h));
    const sideWall=(facing||1)*(w/2+.055);
    const front=(Math.sign((camera.x-p.x)*Math.sin(p.h)+(camera.z-p.z)*Math.cos(p.h))||1)*(depth/2+.055);
    const facade=(right,up,forward)=>({x:p.x+right*Math.cos(p.h)+forward*Math.sin(p.h),
      y:p.y+up,z:p.z-right*Math.sin(p.h)+forward*Math.cos(p.h)});
    if(q>.36) {
      const accent=r>.62 ? "#febc86" : q>.67 ? "#60d7ff" : "#eda2d9";
      const edge=w*.46;
      polygon([facade(-edge,h-.77,front),facade(edge,h-.77,front),
        facade(edge,h-.55,front),facade(-edge,h-.55,front)],accent,1,"light");
      if(s%48===0) polygon([facade(edge-.14,h*.28,front),facade(edge,h*.28,front),
        facade(edge,h-.55,front),facade(edge-.14,h-.55,front)],accent,1,"light");
    }
    for(let y=3;y<h-1;y+=3.6) {
      polygon([facade(sideWall,y-.36,-depth*.47),facade(sideWall,y-.36,depth*.47),
        facade(sideWall,y+1.43,depth*.47),facade(sideWall,y+1.43,-depth*.47)],"#223142");
      const panes=near ? 4 : 2;
      for(let pane=0;pane<panes;pane++) {
        const low=depth*(pane/panes-.43), high=low+depth*.57/panes;
        const glow=["#6784a0","#4f6881","#fac783","#9dc0cb"][(Math.floor(y+s+pane*11))%4];
        polygon([facade(sideWall+(facing||1)*.03,y,low),facade(sideWall+(facing||1)*.03,y,high),
          facade(sideWall+(facing||1)*.03,y+1.05,high),facade(sideWall+(facing||1)*.03,y+1.05,low)],glow);
        const left=w*(pane/panes-.42), right=left+w*.52/panes;
        polygon([facade(left,y,front),facade(right,y,front),facade(right,y+1.05,front),
          facade(left,y+1.05,front)],glow,1,glow==="#fac783" ? "light" : "metal");
      }
    }
  } else if (track.index === 1) {
    if (s%144===0) {
      foundation(p,7.2,8.2);
      roadsideSolid(p,7,8,5,["#ae7052","#8c543f","#a4714f","#df966b","#994639"]);
      const roof=(x,y,z)=>({x:p.x+x*Math.cos(p.h)+z*Math.sin(p.h),y:p.y+y,z:p.z-x*Math.sin(p.h)+z*Math.cos(p.h)});
      for(const side of [-1,1]) {
        polygon([roof(side*4.2,4.9,-4.7),roof(side*4.2,4.9,4.7),roof(0,7.15,4.7),roof(0,7.15,-4.7)],side===1 ? "#a85446" : "#803c39");
        polygon([roof(-3.5,5,side*4),roof(3.5,5,side*4),roof(0,7.1,side*4)],"#b97c5c");
        const face=side*4.025;
        polygon([roof(-1.13,.28,face),roof(1.13,.28,face),roof(1.13,2.85,face),roof(-1.13,2.85,face)],"#644437");
      }
    } else {
      // The tree sits on the same bank profile as the rendered road shoulder.
      const width=5+r*4;
      const height=6+q*6;
      if(depthRenderer) {
        const root={...p,y:p.y-.28};
        const shade=q>.52 ? "#fff2cd" : "#d3e2bd";
        placeTree(root,width*1.4,height+3,shade);
      } else {
        solid(p,.85,.85,6.75,Array(5).fill("#514134"),-1.4);
        landscapeSpire({...p,y:p.y+2},width*.57,height,s+9,false);
      }
    }
  } else if(track.index===2) {
    for(let i=0;i<(run?.memory ? 3 : s%120===0 ? 3 : 0);i++) {
      const coral=terrainPoint(s+i*2,offset+side*i*1.45);
      coral.h+=i*.42;
      roadsideSolid(coral,1.2+r,2,(run?.memory ? 3+q*10 : 1.7+q*2.2)-i*.65,["#b66480","#693c73","#50416d","#bc7199","#e295aa"]);
    }
    roadsideSolid({...p,y:p.y-1.4},8+r*8,8,5.4+q*7,["#234b62",color,"#244456","#36677b","#458a92"]);
  } else if(track.index===3) {
    const radius=8+r*8;
    const rise=14+q*36;
    landscapeSpire(p,radius,rise,s+1,true);
    landscapeSpire({...p,x:p.x+side*radius*.48,z:p.z+radius*.4},radius*.61,rise*.68,s+7,true);
  } else {
    const metal=["#735cb9","#3a3960","#252640","#544882","#a994e4"];
    foundation(p,11.5,16.5);
    roadsideSolid(p,11,16,2,metal);
    roadsideSolid(p,4,5,9+q*14,metal,2);
    roadsideSolid(p,8,.5,.55,Array(5).fill("#9cf5ff"),8+q*14);

  }
}

function roadside(s, side) {
  const p=point(s,side*(roadHalfWidth+3.4));
  const palette=(front,shadow,top)=>[front,shadow,shadow,front,top];
  switch(track.index) {
    case 0: {
      boulevardDetails(s,side);
      roadsideSolid(p,.28,.28,8,palette("#707d91","#3a465a","#bac6d3"));
      const lamp=point(s,side*(roadHalfWidth+3.4));
      roadsideSolid(lamp,3.8,.45,.24,palette("#f2cb81","#817784","#fff2bc"),7.8);
      if(s%144===0) {
        roadsideSolid(p,3.8,.75,2.6,palette("#2a606d","#243549","#59919e"),.4);
        roadsideSolid(p,4.6,1.2,.16,palette("#6ea6af","#315662","#99d2da"),3);
      }
      break;
    }
    case 1: {
      if(s%144!==0) {
        roadsideSolid(p,.23,.28,.92,palette("#bb9b70","#725c45","#dec296"));
        roadsideSolid(p,.11,8,.13,palette("#c7a87b","#80644a","#e0bd90"),.63);
        break;
      }
      const tower=terrainPoint(s,side*34);
      if(!clearOfRoad(tower,7.4) || nearSceneryPlot(tower,15)) break;
      foundation(tower,3.8,4.3);
      roadsideSolid(tower,3.5,4,12,palette("#dbd0ad","#8f7861","#f2e4cd"));
      roadsideSolid(tower,4.3,4.5,1.2,palette("#a66b4e","#77462f","#b67c59"),12);
      const hub=tower.y-point(s-2.08).y+10.7, face=s-2.08;
      for(let blade=0;blade<4;blade++) {
        const angle=sceneTime*.8+s+blade*Math.PI/2;
        const tipX=Math.cos(angle)*6.8, tipY=Math.sin(angle)*6.8;
        const crossX=Math.sin(angle)*.55, crossY=-Math.cos(angle)*.55;
        polygon([point(face,side*34,hub),point(face,side*34+tipX,hub+tipY),
          point(face,side*34+tipX+crossX,hub+tipY+crossY)],"#f8e9ca");
      }
      break;
    }
    case 2: {
      roadsideSolid(p,1.2,1.6,2.6,palette("#226782","#1d434f","#5193a0"));
      roadsideSolid(p,1.35,1.7,.28,palette("#a0fff0","#449fc0","#ccfff2"),2.56);
      if(s%144===0) {
        const sub=terrainPoint(s,side*30);
        if(!clearOfRoad(sub,7) || nearSceneryPlot(sub,16)) break;
        foundation(sub,4,6);
        solid(sub,1.1,1.4,5,palette("#426875","#254957","#69909c"));
        roadsideSolid(sub,5,11,3,palette("#cea95a","#7d733f","#f4d58e"),5);
        roadsideSolid(sub,3.1,4,1.35,palette("#64b9ba","#3c7488","#a0e7d4"),8);
      }
      break;
    }
    case 3: {
      roadsideSolid(p,.55,.6,3.6,palette("#7d8951","#56613c","#a1a96a"));
      const arm=point(s,side*(roadHalfWidth+3.8));
      roadsideSolid(arm,1,.48,.43,palette("#7d8951","#56613c","#a1a96a"),1.8);
      roadsideSolid(arm,.42,.45,1.18,palette("#7d8951","#56613c","#a1a96a"),2);
      break;
    }
    case 4: {
      roadsideSolid(p,1.05,1.5,2.2,palette("#6b6a9c","#39395e","#a9a7dc"));
      roadsideSolid(p,1.15,1.6,.22,palette("#9bf1ff","#4eadd3","#d0fdff"),2.1);
      if(s%144===0) {
        const array=terrainPoint(s,side*32);
        if(!clearOfRoad(array,9) || nearSceneryPlot(array,18)) break;
        foundation(array,2,3);
        roadsideSolid(array,.65,.65,8,palette("#8b81bb","#59547e","#cec8eb"));
        for(const dx of [-1,1]) {
          const panel=point(s,side*32+dx*4,array.y-point(s).y);
          roadsideSolid(panel,6.6,9,.24,palette("#4e55a0","#34365e","#777ddb"),7.35);
        }
      }
      break;
    }
  }
}

function bendMarkers(bend, start, end) {
  const side=-bend.direction;
  const offset=side*(roadHalfWidth+2.8);
  for(const distance of [bend.start-26,bend.start+7,bend.start+bend.length*.48]) {
    if(distance<start || distance>end) continue;
    const sign=point(distance,offset);
    if(!clearOfRoad(sign,1.4)) continue;
    solid(sign,.14,.2,2.9,["#849597","#34454d","#405963","#596b72","#acb5b6"]);
    solid(sign,2.65,.31,1.17,["#161f2a","#283238","#283238","#283238","#465c65"],2.24);
    const face=distance-.17;
    for(const shift of [-.52,.52]) {
      const x=offset+shift, tip=bend.direction*.34;
      polygon([point(face,x-tip,2.46),point(face,x+tip,2.83),point(face,x-tip,3.2),
        point(face,x-tip,2.98),point(face,x+tip*.29,2.83),point(face,x-tip,2.68)],"#fff18e");
    }
  }
}

function gate(s) {
  const color = ["#bbeb42","#89ae37","#68852c","#b1d349","#e7ff8f"];
  const halfSpan=roadHalfWidth+1.45;
  for(const side of [-1,1]) roadsideSolid(point(s,side*halfSpan),.75,.9,7,color);
  if(clearOfRoad(point(s),halfSpan+.4,s)) solid(point(s),2*halfSpan+.8,1,1.35,color,6);
  for(let i=0;i<15;i++) {
    strip(s-2.4,s-1.2,-roadHalfWidth+i*2,-roadHalfWidth+(i+1)*2,i%2 ? "#f3fff5" : "#131923",.05);
    strip(s-1.2,s,-roadHalfWidth+i*2,-roadHalfWidth+(i+1)*2,i%2 ? "#131923" : "#f3fff5",.05);
  }
}

function worldSphere(center,radii,resolution,shade,tilt=0,material="matte") {
  const [rx,ry,rz]=radii;
  const rows=Math.max(4,Math.floor(resolution/2));
  const rings=[];
  for(let row=0;row<=rows;row++) {
    const latitude=(row/rows-.5)*Math.PI;
    const radial=Math.cos(latitude), y=Math.sin(latitude);
    const ring=[];
    for(let segment=0;segment<resolution;segment++) {
      const angle=segment/resolution*Math.PI*2+tilt;
      const nx=radial*Math.cos(angle), nz=radial*Math.sin(angle);
      ring.push({x:center.x+rx*nx,y:center.y+ry*y,z:center.z+rz*nz,
        normal:{x:nx/rx,y:y/ry,z:nz/rz}});
    }
    rings.push(ring);
  }
  for(let row=0;row<rows;row++) for(let segment=0;segment<resolution;segment++) {
    const next=(segment+1)%resolution;
    const a=rings[row][segment], b=rings[row][next], c=rings[row+1][next], d=rings[row+1][segment];
    polygon([a,b,c,d],shade((a.x+c.x-2*center.x)/(2*rx),(a.y+c.y-2*center.y)/(2*ry),
      (a.z+c.z-2*center.z)/(2*rz),row,segment),1,material,[a.normal,b.normal,c.normal,d.normal]);
  }
}

function backdropGeometry() {
  if(track.background) return track.background;
  const mountains=[];
  for(let distance=0;distance<track.length;distance+=242) {
    for(const side of [-1,1]) {
      const noise=hash(distance+side*81)%1;
      const massif=landscapeBand(distance,side,560,53);
      const center=distance+(hash(distance+side*47)%1-.5)*135;
      const ridge=point(center,side*(192+noise*113+massif*52));
      ridge.y=landSurface-2;
      const radius=58+noise*39+massif*(track.index===3 ? 110 : 70);
      if(clearOfRoad(ridge,radius*1.04)) mountains.push({ridge,radius,seed:distance+side});
      if(massif>.29) {
        const summit=point(center+47+noise*133,side*(441+noise*82));
        summit.y=landSurface-3;
        const reach=radius*(1.21+massif*.52);
        if(clearOfRoad(summit,reach*1.11)) mountains.push({ridge:summit,radius:reach,seed:distance+side*37,outer:true});
      }
    }
  }
  track.background={mountains};
  return track.background;
}

// The outer bank ends at 58 m; the final 27 m run down to the plain.
// Keep these foundations tied to the common terrain, never to a chosen lane.
function meadowFoot(s,side,r){
  const p=terrainPoint(s,side*Math.min(terrainWidth,r),true);
  if(r>terrainWidth){
    const t=r-terrainWidth;
    p.x+=side*t*Math.cos(p.h);
    p.z-=side*t*Math.sin(p.h);
    p.y=mix(p.y,landSurface-.1,t/27);
  }
  return p;
}

function meadowTurbinePlan(){
  // Reserve the full swept discs of the existing far machines, including
  // the maximum displacement of the deck while a fork is visible.
  const grid=new Map();
  const key=(x,z)=>x*65536+z;
  function reserve(p,r){
    const id=key(Math.floor(p.x/96),Math.floor(p.z/96));
    if(!grid.has(id))grid.set(id,[]);
    grid.get(id).push({x:p.x,z:p.z,r});
  }
  function free(p,r){
    const x=Math.floor(p.x/96),z=Math.floor(p.z/96);
    for(let a=x-1;a<=x+1;a++)for(let b=z-1;b<=z+1;b++){
      const list=grid.get(key(a,b));
      if(list)for(const q of list)if((p.x-q.x)**2+(p.z-q.z)**2<(r+q.r)**2)return false;
    }
    return true;
  }
  for(let group=0;group*478<track.length-490;group++){
    const side=hash(group*47+5)%1<.5?-1:1;
    for(let i=0;i<5;i++){
      const seed=group*193+i*73;
      const s=group*478+159+i*69+25*(hash(seed+33)%1);
      if(s>track.length-490)break;
      const p=point(s,(i===3?-side:side)*(101+65*(hash(seed+3)%1)),0,0);
      reserve(p,6+(60+27*(hash(seed+18)%1))*.431+(forkAt(track,s)?roadHalfWidth:0));
    }
  }
  for(let g=0;g*462<track.length-490;g++){
    const side=hash(g*53+2)%1>.5?1:-1;
    for(let i=0;i<5;i++){
      const seed=g*277+i*107,s=g*462+115+i*77+20*(hash(seed+17)%1);
      if(s>track.length-490)break;
      const p=point(s,(i===3?-side:side)*(86+79*(hash(seed+91)%1)),0,0);
      const R=(92+29*(hash(seed*13)%1))*.44;
      if(!forkAt(track,s,80)&&clearOfRoad(p,R+4))reserve(p,R+4);
    }
  }
  // Rail piers and the two spans of the meadow viaduct.
  for(let i=0;i*1056+294<track.length-545;i++){
    const s=294+i*1056+Math.floor((hash(i*87)%1)*74);
    if(forkAt(track,s,180))continue;
    const p=point(s,0,0,0),h=p.h+(i%2?-.27:.23);
    for(let x=-144;x<=144;x+=12)reserve({x:p.x+x*Math.cos(h),z:p.z-x*Math.sin(h)},10);
  }
  const groups=[];
  for(let g=0;g*252<track.length-490;g++){
    const pair=[],first=hash(g*83+16)%1<.5?-1:1;
    const lead=g*252+69+Math.floor((hash(g*47+21)%1)*20);
    const yaw=.36+.29*(hash(g+112)%1);
    for(const side of [first,-first]){
      for(let i=0;i<2;i++){
        const seed=g*541+67*i+91;
        const h=34+6*(hash(seed+29)%1);
        const r=h*.482;
        const station=lead+i*(70+Math.floor((hash(seed+47)%1)*14));
        for(let trial=0;trial<5;trial++){
          const s=station+[0,13,-13,23,-23][trial];
          if(s<38||s>=track.length-502||forkAt(track,s,18)||canyonAt(track,s,36,32))continue;
          // Inside switchbacks the outer bank can fold over on itself.
          if(Math.abs(track.points[s+20].h-track.points[s-20].h)>.33)continue;
          const off=56+(hash(seed+19+trial*73)%1)*19;
          const p=meadowFoot(s,side,off);
          if(!free(p,r+5)||!clearOfRoad(p,r+9)||nearSceneryPlot(p,8,true))continue;
          let lo=p.y,hi=p.y;
          for(const d of [-5,5])for(const w of [-4,4]){
            const y=meadowFoot(s+d,side,off+w).y;
            lo=Math.min(lo,y);hi=Math.max(hi,y);
          }
          if(hi-lo>6)continue;
          reserve(p,r+5);
          const axis=p.h+side*yaw;
          pair.push({p,s,side,off,h,r,seed,axis,c:Math.cos(axis),sn:Math.sin(axis),
            base:hi-p.y+.22,bottom:lo-p.y-1.8,rate:.52+.19*(hash(seed+9)%1)});
          break;
        }
      }
      if(pair.length)break;
    }
    groups.push(pair);
  }
  return {groups,models:new Map()};
}

function meadowTurbineModel(t,level){
  const {p,axis,c,sn,h,r,base,bottom}=t;
  const at=(x,y,z)=>({x:p.x+x*c+z*sn,y:p.y+y,z:p.z-x*sn+z*c,h:axis});
  const faces=[],rotors=[];
  const panel=(points,color,normals)=>faces.push({points,color,normals});
  const near=level===2,n=near?10:level?7:5,tau=2*Math.PI;
  const ivory="#f1f4ee",slate="#607380",orange="#ef6338";
  const ring=(y,radius)=>Array.from({length:n},(_,k)=>at(Math.cos(k*tau/n)*radius,y,Math.sin(k*tau/n)*radius));
  const normals=Array.from({length:n},(_,k)=>({x:Math.cos(k*tau/n-axis),y:.024,z:Math.sin(k*tau/n-axis)}));
  function band(y0,r0,y1,r1,color,smooth=false){
    const a=ring(y0,r0),b=ring(y1,r1);
    for(let i=0;i<n;i++){
      const j=(i+1)%n;
      panel([a[i],b[i],b[j],a[j]],color,smooth?[normals[i],normals[i],normals[j],normals[j]]:undefined);
    }
    if(!smooth&&r1>r0*.9)panel(b,color);
  }
  if(level){
    band(bottom,3.55,base,3.37,"#949e95");
    band(base,2.25,base+.31,2.09,"#616f75");
  }
  band(level?base+.29:bottom,1.58,h,.78,ivory,true);
  // Rounded nacelle, spinner and narrow maintenance stripes.
  const axle=(z,y,w)=>Array.from({length:near?8:5},(_,i)=>{
    const a=(i+.5)*tau/(near?8:5);
    return at(Math.cos(a)*w,h+Math.sin(a)*y,z);
  });
  const shell=(a,b,color)=>{
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length;
      panel([a[i],a[j],b[j],b[i]],color);
    }
  };
  const nose=axle(-2.15,1.1,1.12),aft=axle(2.98,1.32,1.27);
  shell(nose,aft,"#e7eee9");
  panel(nose,slate);
  if(level){
    const cap=axle(3.49,1.04,1.08),hub=axle(-2.96,1.02,1.02);
    shell(aft,cap,"#bccbd0");panel(cap,slate);
    shell(nose,hub,"#d7e0e2");
    shell(hub,axle(-4.08,.17,.17),ivory);
  }else panel(aft,ivory);
  if(near){
    // Service hatch and short ladder above the concrete apron.
    const front=(x,y)=>at(x,base+y,-1.61+.022*y);
    panel([front(-.52,.26),front(-.52,2.54),front(.52,2.54),front(.52,.26)],slate);
    panel([front(-.5,2.54),front(-.5,2.68),front(.5,2.68),front(.5,2.54)],orange);
    const rail=(x,y)=>at(x,base+y,-1.63+.022*y);
    const bar=(x0,x1,y0,y1)=>panel([rail(x0,y0),rail(x1,y0),rail(x1,y1),rail(x0,y1)],slate);
    for(const x of [-.36,.36])bar(x-.044,x+.044,2.75,7.4);
    for(let j=0;j<10;j++)bar(-.36,.36,2.88+.46*j,2.96+.46*j);
    for(const sign of [-1,1]){
      const q=(y,z)=>at(sign*(1.15+.032*(z+2.15)),h+y,z);
      panel([q(-.15,1.32),q(.19,1.32),q(.19,2.71),q(-.15,2.71)],orange);
    }
  }
  // Build the tapered aerofoil only once. Its vertices share one rigid
  // rotor transform per frame, so all three tips keep the same phase.
  for(let i=0;i<3;i++){
    const a=i*tau/3,dx=Math.cos(a),dy=Math.sin(a);
    function vertex(u,w,z){
      const point=at(0,h,0);
      rotors.push({point,x:dx*u*r-dy*w,y:dy*u*r+dx*w,z:-2.93+z});
      return point;
    }
    function section(u,w,shift,d){
      return [vertex(u,shift-w,d*.46),vertex(u,shift+w,-d*.46),
        vertex(u,shift+w,d*.38),vertex(u,shift-w,d*1.42)];
    }
    const sections=[section(.036,.31,0,.49),section(.24,1.03,-.13,.35),
      section(.805,.39,.22,.15),section(.895,.31,.29,.12),section(1,.085,.39,.065)];
    for(let j=0;j<4;j++){
      const a=sections[j],b=sections[j+1],paint=j===2?orange:ivory;
      panel([a[0],a[1],b[1],b[0]],paint);
      if(level){
        panel([a[1],a[2],b[2],b[1]],j===2?orange:"#95a9ae");
        panel([a[2],a[3],b[3],b[2]],paint);
        panel([a[3],a[0],b[0],b[3]],j===2?orange:"#c2d2d7");
      }
    }
  }
  return {level,faces,rotors};
}

function meadowTurbines(distance){
  const {groups,models}=track.meadowTurbines??=meadowTurbinePlan();
  const reach=simpleGraphics?470:720;
  const end=Math.min(groups.length,Math.floor((distance+reach+110)/252)+1);
  for(let g=Math.max(0,Math.floor((distance-295)/252));g<end;g++)for(const t of groups[g]){
    const {p,c,sn,h,r}=t;
    const eye=view(p),pad=r+6;
    if(eye.z< -pad||eye.z>reach||Math.abs(eye.x)>(eye.z+pad)*width/(2*focal)+pad)continue;
    const level=simpleGraphics?0:eye.z<188?2:eye.z<338?1:0;
    let m=models.get(t);
    if(!m||m.level!==level){
      m=meadowTurbineModel(t,level);
      if(!models.has(t)&&models.size>=16)models.delete(models.keys().next().value);
      models.set(t,m);
    }
    const a=sceneTime*t.rate+t.seed,dx=Math.cos(a),dy=Math.sin(a);
    for(const v of m.rotors){
      const right=dx*v.x-dy*v.y;
      v.point.x=p.x+right*c+v.z*sn;
      v.point.y=p.y+h+dx*v.y+dy*v.x;
      v.point.z=p.z-right*sn+v.z*c;
    }
    for(const f of m.faces)polygon(f.points,f.color,1,"metal",f.normals);
  }
}

function windFarm(distance=0) {
  if(distance>track.length-480) return;
  const step=478;
  const first=Math.max(0,Math.floor((distance-505)/step));
  const mast=["#dfdcd0","#949ca1","#848e93","#b4bdc0","#ebede8"];
  const foot=["#969886","#6e7569","#707468","#808779","#c0bcac"];
  for(let group=first;group*step<distance+1070;group++) {
    const side=hash(group*47+5)%1<.5 ? -1 : 1;
    const face=(hash(group+71)%1-.5)*.76;
    for(let i=0;i<(simpleGraphics ? 2 : 5);i++) {
      const seed=group*193+i*73;
      const station=group*step+159+i*69+25*(hash(seed+33)%1);
      if(station>track.length-490) break;
      const center=point(station,(i===3 ? -side : side)*(101+65*(hash(seed+3)%1)));
      center.y=landSurface;
      center.h+=face;
      const eye=view(center);
      if(eye.z<-37 || eye.z>1030 || Math.abs(eye.x)>(eye.z+59)*width/(2*focal)+55 || !clearOfRoad(center,41)) continue;
      const yaw=center.h,co=Math.cos(yaw),sn=Math.sin(yaw);
      const at=(x,y,z=0)=>({x:center.x+co*x+sn*z,z:center.z-sn*x+co*z,y:center.y+y,h:yaw});
      const h=60+27*(hash(seed+18)%1),r=h*.431;
      const near=!simpleGraphics && eye.z<435;
      if(near) solid(center,10,10,3.5,foot,-1);
      const sides=near ? 8 : 5;
      const edge=(k,y,r)=>at(Math.cos(k*2*Math.PI/sides)*r,y,Math.sin(k*2*Math.PI/sides)*r);
      for(let k=0;k<sides;k++) polygon([edge(k,0,3.13),edge(k+1,0,3.13),
        edge(k+1,h,1.57),edge(k,h,1.57)],mast[0],1,"metal");
      solid(center,4.12,9.4,3.9,mast,h-2,"metal");
      const phase=sceneTime*41/h+seed;
      for(let blade=0;blade<3;blade++) {
        const angle=phase+blade*Math.PI*2/3;
        const dx=Math.cos(angle),dy=Math.sin(angle);
        const rotor=(t,w)=>at(dx*t*r-dy*w,h+dy*t*r+dx*w,-5.23);
        polygon([rotor(0,.55),rotor(.21,1.83),rotor(1,.19),rotor(.23,-1.35),rotor(0,-.45)],"#e8ebde",1,"metal");
        if(near) polygon([rotor(.85,.46),rotor(1,.19),rotor(.85,-.09)],"#b86045",1,"metal");
      }
      if(near) solid(at(0,h-1.32,-5.41),2.63,1.41,2.65,mast,0,"metal");
    }
  }
}

function distantDistricts() {
  if(!track.districts) {
    track.districts=[];
    for(let distance=125;distance<track.length;distance+=410) {
      for(const side of [-1,1]) {
        const seed=distance+side*31;
        const ridge=point(distance+(hash(seed+29)%1-.5)*186,side*(155+(hash(seed)%1)*180));
        ridge.h+=(hash(seed+71)%1-.5)*.92;
        if(clearOfRoad(ridge,64)) track.districts.push({ridge,seed});
      }
    }
  }
  const palettes=[
    ["#575577","#3c405d","#a193ab"],["#a47e61","#676953","#cdb68d"],
    ["#35657b","#1d4359","#76c7c5"],["#90b7cf","#506f91","#d7f5ff"],
    ["#5a5793","#343252","#ad9bcf"],["#7a91b5","#506688","#c0cde2"],
    ["#a097a1","#615b6c","#c7babb"]
  ];
  const [main,shade,light]=palettes[track.index];
  const material=[main,shade,shade,main,light];
  for(const {ridge,seed} of track.districts) {
    const center=view(ridge);
    const depth=center.z;
    if(Math.abs(center.x)>(depth+112)*width/(2*focal)+128) continue;
    if(depth<15 || depth>1480 || Math.hypot(ridge.x-camera.x,ridge.z-camera.z)>1500) continue;
    const local=(right,forward,up)=>({x:ridge.x+Math.cos(ridge.h)*right+Math.sin(ridge.h)*forward,
      z:ridge.z-Math.sin(ridge.h)*right+Math.cos(ridge.h)*forward,y:ridge.y+up,h:ridge.h});
    const suspended=track.index===4 || track.index===5;
    const base=suspended ? 12 : landSurface-ridge.y-3;
    if(suspended) floatingIsland(local(0,0,base),59,seed);
    else solid(local(0,0,base),97,60,4,material);
    for(let block=0;block<8;block++) {
      const x=(block%4-1.5)*23;
      const z=block<4 ? -14 : 14;
      const scale=hash(seed+block*11)%1;
      const height=[83,13,35,31,33,39,24][track.index]*(.49+scale);
      const p=local(x,z,base+(suspended ? 0 : 3.8));
      const width=12+scale*6, length=13+scale*4;
      if(depthRenderer) {
        const tint=["#abb3cd","#c0987a","#5dbac5","#b6d7e1","#b7b4d8","#b5d3eb","#ccb7a7"][track.index];
        glazedTower(p,width,length,height,seed+block,tint);
        if(height>19) solid(p,width*.52,length*.56,2.6+scale*4,material,height);
        continue;
      }
      solid(p,width,length,height,material);
      solid(p,width*1.04,length*1.04,.85,material,height-.58);
      if(height>19) solid(p,width*.52,length*.56,2.6+scale*4,material,height);
      const dark=Array(5).fill(track.index===2 ? "#214d59" : "#344653");
      const glass=Array(5).fill(track.index===2 ? "#6bada9" : "#b29c81");
      const floors=Math.min(7,Math.floor(height/4.6));
      for(let floor=1;floor<=floors;floor++) {
        const y=floor*height/(floors+1);
        for(const side of [-1,1]) {
          const band=local(x,z+side*(length/2+.08),p.y-ridge.y);
          solid(band,width*.84,.18,1.49,dark,y);
          for(let column=-1;column<=1;column++) {
            const window=local(x+column*width*.25,z+side*(length/2+.205),p.y-ridge.y);
            solid(window,width*.11,.11,1.05,(floor+column+block)%4===0 ? glass : dark,y+.22);
          }
          const sideBand=local(x+side*(width/2+.11),z,p.y-ridge.y);
          solid(sideBand,.21,length*.76,1.12,dark,y+.17);
          solid(sideBand,.24,length*.82,.23,material,y-.1);
        }
      }
    }
    if(track.index===2) {
      for(const side of [-1,1]) {
        const dome=local(side*44,16,-16);
        worldSphere(dome,[15,12,15],10,(_x,y)=>y>0 ? "#478b9b" : "#274a67");
      }
      solid(local(0,-14,-9),81,2.4,2.6,material);
      solid(local(0,-15.4,-8),77,.18,.25,Array(5).fill("#7deddc"));
    }
  }
}

const dreamClouds=typeof Image==="function" ? [0,1,2].map(index=>{
  const texture=new Image();
  texture.src="dream-cloud-"+index+".png";
  return texture;
}) : [];



// Use the original courses, including the launch ramp and the fortress interior.
const memoryRoutes={
  length:7,
  0:[0,235,1070],
  get 1(){return [1,memoryTracks[1].length-915,memoryTracks[1].length-110]},
  2:[2,815,1650],
  3:[3,660,1500],
  get 4(){return [6,memoryTracks[6].ascentStart+90,memoryTracks[6].ascentStart+1040]},
  get 5(){return [4,tracks[4].cloudClimb-700,tracks[4].cloudClimb+130]},
  get 6(){return [5,memoryTracks[5].halls[0].start-125,memoryTracks[5].halls[0].start+710]}
};
const memoryDuration=dreamFinishTime-memoryMusicTime;
const memoryReturnDuration=2/vehicleSpeedFactor;
const memoryClipDuration=(memoryDuration-memoryReturnDuration)/memoryRoutes.length;
const smoothMemory=value=>{
  const t=clamp(value,0,1);
  return t*t*(3-2*t);
};

function advanceMemory(dt) {
  const music=window.dreamMusic;
  const position=music?.position() ?? null;
  if(!run.memory) {
    const playback=position ?? run.elapsed*run.speedScale;
    if(playback>=memoryMusicTime-3) warmPanorama(memoryTracks[memoryRoutes[0][0]]);
    if(playback<memoryMusicTime) return;
    const duration=music?.duration?.();
    const rate=duration>memoryMusicTime ? (duration-memoryMusicTime)/memoryDuration : 1;
    run.memory={elapsed:0,rate,usesRecording:duration>memoryMusicTime,start:run.s};
    if(run.quickTurbo) run.quickTurbo.remaining=0;
    run.memoryCue=0;
    keys.clear();
  }

  const memory=run.memory;
  const synced=memory.usesRecording && position!==null;
  memory.elapsed=clamp(
    synced ? Math.max(memory.elapsed,(position-memoryMusicTime)/memory.rate) : memory.elapsed+dt*run.speedScale,
    0,memoryDuration
  );
  run.elapsed=(memoryMusicTime+memory.elapsed)/run.speedScale;
  const clip=Math.floor(memory.elapsed/memoryClipDuration);
  if(clip<memoryRoutes.length && (clip+1)*memoryClipDuration-memory.elapsed<3) {
    warmPanorama(memoryTracks[memoryRoutes[clip+1]?.[0] ?? 7]);
  }
  run.memoryCue=Math.min(3.6,memory.elapsed);
  run.s=mix(memory.start,track.length,memory.elapsed/memoryDuration);
  if(memory.elapsed>=memoryDuration-1e-5) finishMemory();
}

function finishMemory(skipped=false) {
  if(state!=="race" || track.index!==7 || !run.memory) return;
  if(skipped) run.skippedMemory=true;
  else run.elapsed=dreamFinishTime/run.speedScale;
  run.memory=null;
  run.memoryCue=null;
  run.s=track.length;
  const road=point(run.s);
  run.height=road.y;
  run.heading=run.cameraHeading=road.h;
  run.lateral=run.pitch=0;
  el("memory-skip").hidden=true;
  finish();
}
el("memory-skip").onclick=()=>finishMemory(true);

function memoryView() {
  const memory=run.memory;
  const elapsed=memory.elapsed;
  const index=Math.floor(elapsed/memoryClipDuration);
  const route=memoryRoutes[index];
  const progress=route ? elapsed/memoryClipDuration-index :
    clamp((elapsed-memoryClipDuration*memoryRoutes.length)/memoryReturnDuration,0,1);
  const course=memoryTracks[route?.[0] ?? 7];
  const start=route ? route[1] : course.length-100;
  const end=route ? route[2] : course.length;
  const s=mix(start,end,progress);
  const sample=Math.floor(s);
  const road=course.points[sample];
  const next=course.points[sample+1];
  const slope=Math.atan2(next.y-road.y,1);
  const heading=mix(road.h,next.h,s-sample);
  const speed=(end-start)*run.speedScale/(route ? memoryClipDuration : memoryReturnDuration);
  const entry=smoothMemory(1-progress*(route ? 17 : 3.5));
  const exit=route ? smoothMemory((progress-.94)/.06) : 0;
  return {course,s,speed,veil:Math.max(entry,exit),pose:{
    ...run,rival:null,s,speed,lateral:0,height:mix(road.y,next.y,s-sample),heading,velocityHeading:heading,
    cameraHeading:heading,pitch:slope,
    previous:null,transition:null,airborne:false,impact:0,steering:0,
    drift:false,driftBlend:0,curbSide:0
  }};
}

function drawMemoryView() {
  const originalTrack=track;
  const originalRun=run;
  const view=memoryView();
  try {
    track=view.course;
    run=view.pose;
    draw(view.s);
  } finally {
    track=originalTrack;
    run=originalRun;
  }

  if(view.veil>0) {
    const portal=ctx.createRadialGradient(width*.5,height*.48,0,width*.5,height*.48,width*.65);
    portal.addColorStop(0,"#f5e7ff");
    portal.addColorStop(.5,"#bdb4f4");
    portal.addColorStop(1,"#4d4979");
    ctx.globalAlpha=view.veil;
    ctx.fillStyle=portal;
    ctx.fillRect(0,0,width,height);
    ctx.globalAlpha=1;
  }
}

// Cropped upper hemisphere of Poly Haven's CC0 Kloofendal 48d partly cloudy pure sky.
const daylightSky=typeof Image==="function" ? new Image() : null;
if(daylightSky) daylightSky.src=mobileAssets+"daylight-sky.webp";
// Use the same horizontal camera ray as view() for each panoramic layer.
// Phase is the texture coordinate looking north. Near and far scenery can
// have different elevations but must turn through the same world angle.
const horizonSheets=new WeakMap();
function horizonSheet(image){
  if(!image.naturalWidth || !image.complete)return image;
  const cached=horizonSheets.get(image);
  if(cached)return cached;
  // Crop from a decoded surface. Some WebKit versions otherwise decompress
  // the full WebP for each strip. The owner controls the cache lifetime.
  const sheet=document.createElement("canvas");
  sheet.width=image.naturalWidth;
  sheet.height=image.naturalHeight;
  const paint=sheet.getContext("2d");
  if(paint)paint.drawImage(image,0,0);
  horizonSheets.set(image,paint ? sheet : image);
  return paint ? sheet : image;
}

function paintBearingBand(brush,image,phase,top,tall,margin,columns,lateral=0,axial=0,repeats=1){
  if(top>height+margin || top+tall< -margin || !image.width || !image.height)return;
  const w=image.width,h=image.height;
  const pitch=Math.max(.45,camera.pitchCos);
  const slope=pitch/focal,unit=w*repeats/(2*Math.PI);
  // Anchor strip boundaries at the optical centre. A changing roll margin
  // must not shift the sampling grid and make straight edges shimmer.
  const density=brush.scaleFactor||1;
  const step=Math.ceil(Math.max(8,width/columns)*density)/density;
  const left=-step*Math.ceil(margin/step),right=width+margin;
  const origin=(phase-Math.floor(phase))*w;
  const longitude=x=>{
    const off=(x-width*.5)*slope;
    const offset=(lateral-axial*off)/Math.sqrt(1+off*off);
    return origin+unit*(Math.atan(off)+(offset ? Math.asin(offset) : 0));
  };
  let a=longitude(left);
  for(let x=left;x<right;x+=step){
    const span=Math.min(step,right-x);
    const b=longitude(x+span),du=b-a;
    const u=a-w*Math.floor(a/w);
    if(u+du<=w){
      brush.drawImage(image,u,0,du,h,x,top,span,tall);
    }else{
      // The 360° seam must also land on a physical pixel.
      const split=Math.min(span,Math.round(span*(w-u)*density/du)/density);
      if(split>0)brush.drawImage(image,u,0,w-u,h,x,top,split,tall);
      if(split<span)brush.drawImage(image,0,0,du-(w-u),h,x+split,top,span-split,tall);
    }
    a=b;
  }
}

function paintDaylight(heading,amount,brush=ctx) {
  if(!daylightSky?.naturalWidth || amount<=0) return;
  const horizon=height*.55-focal*camera.pitchSin/Math.max(.45,camera.pitchCos);
  const sheetHeight=2*Math.PI*focal*daylightSky.height/daylightSky.width;
  brush.save();
  const margin=tiltHorizon(brush);
  brush.globalAlpha=amount;
  paintBearingBand(brush,horizonSheet(daylightSky),.66+heading/(2*Math.PI)+sceneTime*.00019,
    horizon-sheetHeight*.954,sheetHeight,margin,simpleGraphics?16:28);
  brush.restore();
}

let highCloudLayer;
// Offline sky plates are graded from the CC0 Kloofendal sky panorama.
const atmospherePlates=new Map();
function skyPlate(id) {
  let plate=atmospherePlates.get(id);
  if(!plate){
    plate=new Image();
    plate.decoding="async";
    plate.src=mobileAssets+"sky-remaster-"+id+".webp?v=9f25512143";
    if(atmospherePlates.size>=(compactDevice?2:3))atmospherePlates.delete(atmospherePlates.keys().next().value);
    atmospherePlates.set(id,plate);
  }
  return plate;
}
// Azimuth/elevation of the solar disc in each sky plate, in radians,
// and the matching direction ratios of the key light.
const skySun=[null,[-.473,.292,-.36,.22],null,[.548,.482,.36,.315],
  [.428,.341,.264,.187],[-.547,.389,-.38,.239],[.37,.379,.27,.252]];
// Subpixel edges of individually rolled strips can leave dark hairlines.
// Assemble the distant layers on exact pixel boundaries, then bank once.
let horizonPlane;
function beginHorizon(){
  const dpr=canvas.width/width;
  if(!camera.rollSin && Math.abs(Math.round(dpr)-dpr)<1e-6)return ctx;
  if(!horizonPlane){
    horizonPlane=document.createElement("canvas").getContext("2d");
    if(!horizonPlane)return ctx;
  }
  const plane=horizonPlane.canvas;
  const scale=Math.min(dpr,Math.sqrt((compactDevice?780000:2300000)/(width*height)));
  const pad=Math.ceil(Math.max(width,height)*scale*Math.max(.065,Math.ceil(16*.57*Math.abs(camera.rollSin))/16));
  const w=Math.ceil(width*scale)+2*pad,h=Math.ceil(height*scale)+2*pad;
  if(plane.width!==w || plane.height!==h){
    plane.width=w;plane.height=h;
  }else{
    horizonPlane.resetTransform();
    horizonPlane.clearRect(0,0,w,h);
  }
  horizonPlane.setTransform(scale,0,0,scale,pad,pad);
  horizonPlane.pad=pad;
  horizonPlane.scaleFactor=scale;
  return horizonPlane;
}

function finishHorizon(brush){
  if(brush===ctx)return;
  const pad=brush.pad/brush.scaleFactor;
  ctx.save();
  tiltHorizon();
  ctx.drawImage(brush.canvas,-pad,-pad,brush.canvas.width/brush.scaleFactor,brush.canvas.height/brush.scaleFactor);
  ctx.restore();
}

function tiltHorizon(brush=ctx){
  if(brush!==ctx)return Math.floor(brush.pad/brush.scaleFactor);
  if(!camera.rollSin)return 0;
  // Camera roll is about the optical centre, just below the screen midpoint.
  const x=width*.5,y=height*.55;
  ctx.translate(x,y);
  ctx.transform(camera.rollCos,-camera.rollSin,camera.rollSin,camera.rollCos,0,0);
  ctx.translate(-x,-y);
  return Math.ceil(.56*Math.max(width,height)*Math.abs(camera.rollSin));
}
function photographicSky(id,heading,strength,brush=ctx) {
  if(strength<=0 || id<0 || id>8 || typeof Image!=="function")return;
  const plate=skyPlate(id);
  if(!plate.naturalWidth)return;
  brush.save();
  const margin=tiltHorizon(brush);
  const pitch=Math.max(.45,camera.pitchCos);
  const horizon=height*.55-focal*camera.pitchSin/pitch;
  const sun=skySun[id];
  // One fixed calibration per sky. Correcting the whole photograph with
  // the current sun bearing made the sky zoom in and out during a turn.
  let rotation=0,vertical=1,elevation=0;
  if(sun){
    const [plateBearing,plateHeight,east,up]=sun;
    rotation=plateBearing-Math.atan2(east,.70);
    const slope=up/Math.hypot(.7,east);
    elevation=slope*camera.pitchSin/pitch;
    vertical=clamp(slope/(plateHeight*pitch*pitch*Math.max(.6,1-elevation)),.80,1.26);
  }
  const tall=2*Math.PI*focal*plate.naturalHeight/plate.naturalWidth*vertical;
  brush.globalAlpha=strength;
  paintBearingBand(brush,horizonSheet(plate),.5+(heading+rotation)/(Math.PI*2),
    horizon-tall*.964,tall,margin,simpleGraphics?20:36,0,elevation);
  // Distant districts light the cloud ceiling from below. Project each
  // district by bearing so its reflected glow follows the skyline on turns.
  if(id===0 || id===8){
    const red=id===8;
    const overcast=red ? "#c82136" : "#6ca4fe";
    const dusk=brush.createLinearGradient(0,horizon-focal*.74,0,horizon);
    dusk.addColorStop(0,overcast+"00");
    dusk.addColorStop(.42,overcast+(red?"1e":"44"));
    dusk.addColorStop(1,overcast+"16");
    brush.fillStyle=dusk;
    brush.fillRect(-margin,horizon-focal*.74,width+margin*2,focal*.74);
    if(!simpleGraphics){
      const radius=focal*.63;
      for(let i=0;i<6;i++){
        const bearing=angleDelta(heading,i*Math.PI/3+.08);
        if(Math.abs(bearing)>1.5)continue;
        const x=width*.5+Math.tan(bearing)*focal/pitch;
        if(x<-radius-margin || x>width+radius+margin)continue;
        const y=horizon-(.15+.08*(i%3))*focal;
        const light=red?"#d43824":i%2?"#4d86ff":"#e384a8";
        const corona=brush.createRadialGradient(x,y,0,x,y,radius);
        corona.addColorStop(0,light+(red?"5b":"7d"));
        corona.addColorStop(.45,light+"26");
        corona.addColorStop(1,light+"00");
        brush.fillStyle=corona;
        brush.fillRect(x-radius,y-radius,2*radius,2*radius);
      }
    }
  }
  brush.restore();
}

// Pre-lit cloud banks move with camera heading. Wind is independent of the
// light vector. Keep the horizon coupled to the actual tilt in aerial shots.
let cloudDeck;
function paintCloudBank(heading,opacity,brush=ctx) {
  if(simpleGraphics || opacity<=0 || typeof Image!=="function")return false;
  if(!cloudDeck){
    cloudDeck=new Image();
    cloudDeck.decoding="async";
    cloudDeck.src=mobileAssets+"cloud-deck.webp?v=9f25512143";
  }
  if(!cloudDeck.naturalWidth)return false;
  const horizon=height*.55-focal*camera.pitchSin/Math.max(.45,camera.pitchCos);
  const y=clamp(horizon-height*.08,-height*.17,height*.73);
  brush.save();
  const margin=tiltHorizon(brush);
  const tall=Math.max(height+margin-y+1,4.6*focal*.21);
  brush.globalAlpha=opacity;
  paintBearingBand(brush,horizonSheet(cloudDeck),.45+heading/(2*Math.PI)+sceneTime*.00037,
    y,tall,margin,28);
  // Sunlight through increasingly long paths in the cloud layer softens its far edge.
  const haze=brush.createLinearGradient(0,y-.09*height,0,y+.62*tall);
  haze.addColorStop(0,"#ffecd400");
  haze.addColorStop(.22,"#ffe7c987");
  haze.addColorStop(1,"#cdc6c400");
  brush.fillStyle=haze;
  brush.fillRect(-margin,y-.09*height,width+2*margin,.62*tall+.09*height);
  brush.restore();
  return true;
}

function paintHighClouds(heading,opacity,brush=ctx) {
  if(simpleGraphics || opacity<=0 || !brush.drawImage) return;
  if(!highCloudLayer) {
    const sheet=document.createElement("canvas");
    sheet.width=1024;
    sheet.height=256;
    const paint=sheet.getContext("2d");
    if(!paint?.createImageData) return;
    const pixels=paint.createImageData(sheet.width,sheet.height);
    const density=new Float32Array(sheet.width*sheet.height);
    let seed=7841;
    for(let octave=0;octave<7;octave++) {
      const columns=8<<octave,rows=4<<octave;
      const noise=Float32Array.from({length:columns*(rows+1)},()=>{
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        return seed/4294967296-.5;
      });
      const weight=.55**octave;
      for(let y=0;y<sheet.height;y++) {
        const v=y*rows/sheet.height,j=Math.floor(v),fy=smoothMemory(v-j);
        for(let x=0;x<sheet.width;x++) {
          const u=x*columns/sheet.width,i=Math.floor(u),fx=smoothMemory(u-i);
          const a=j*columns+i,b=j*columns+(i+1)%columns;
          density[y*sheet.width+x]+=weight*mix(mix(noise[a],noise[b],fx),
            mix(noise[a+columns],noise[b+columns],fx),fy);
        }
      }
    }
    for(let i=0;i<density.length;i++) {
      const y=Math.floor(i/sheet.width);
      const light=clamp(.46+(density[i]-density[Math.max(0,i-3072)])*3.6,0,1);
      const alpha=smoothMemory((density[i]+.16)*1.85)*Math.sin(Math.PI*y/sheet.height)**2;
      pixels.data.set([132+122*light,155+86*light,205+38*light,alpha*180],4*i);
    }
    paint.putImageData(pixels,0,0);
    highCloudLayer=sheet;
  }
  const horizon=height*.55-focal*camera.pitchSin/Math.max(.45,camera.pitchCos);
  brush.save();
  const margin=tiltHorizon(brush);
  brush.globalAlpha=opacity;
  paintBearingBand(brush,highCloudLayer,.15+heading/(2*Math.PI)+sceneTime*.00056,
    horizon-height*.71,height*.86,margin,18);
  brush.restore();
}

function paintAurora() {
  for(let ribbon=0;ribbon<3;ribbon++) {
    const top=height*(.14+ribbon*.092);
    const path=x=>top+Math.sin(x*5.8+sceneTime*.18+ribbon)*height*.052+
      Math.sin(x*12.4-sceneTime*.12+ribbon)*height*.025;
    const light=ctx.createLinearGradient(0,top-height*.14,0,top+height*.16);
    light.addColorStop(0,"#7c9eff00");
    light.addColorStop(.50,ribbon===1 ? "#d08ad233" : "#83b5e838");
    light.addColorStop(.70,ribbon===1 ? "#bda3ff45" : "#83ded445");
    light.addColorStop(1,"#798dcb00");
    ctx.beginPath();
    for(let step=0;step<=38;step++) {
      const x=step/38;
      ctx.lineTo(x*width,path(x)-height*.09);
    }
    for(let step=38;step>=0;step--) {
      const x=step/38;
      ctx.lineTo(x*width,path(x)+height*.08);
    }
    ctx.closePath();
    ctx.fillStyle=light;
    ctx.fill();
  }
}

const fortressStars=Array.from({length:152},(_,i)=>({
  longitude:hash(i+113)%1,
  height:.018+(hash(i+59)%1)*.52,
  phase:i*2.1,
  size:i%17===0 ? 1.45 : .54+(hash(i+81)%1)*.74,
  color:i%3===0 ? "#ffdaef" : "#d6ecff"
}));

function paintFortressSky(heading,curtainOffset=0,opacity=1,drawSky=true,baseOnly=false) {
  ctx.save();
  ctx.globalAlpha=opacity;
  if(drawSky) {
    const sky=ctx.createLinearGradient(0,0,width*.28,height);
    const city=track.index===4;
    sky.addColorStop(0,city ? "#09274e" : "#08132e");
    sky.addColorStop(.29,city ? "#516da8" : "#1b3560");
    if(city) sky.addColorStop(.46,"#eda69e");
    sky.addColorStop(.56,city ? "#ffcf9c" : "#485b91");
    sky.addColorStop(.81,"#a678ab");
    sky.addColorStop(1,"#e8b4d3");
    ctx.fillStyle=sky;
    ctx.fillRect(0,0,width,height);
  }

  if(baseOnly){ctx.restore();return;}
  const turn=heading/(Math.PI*2);
  for(const star of fortressStars) {
    const longitude=star.longitude-turn;
    const x=((longitude%1+1)%1)*width*1.8-width*.4;
    if(x>=width || x+star.size<=0) continue;
    const y=star.height*height;
    const light=.45+.3*Math.sin(sceneTime*.65+star.phase);
    ctx.globalAlpha=opacity*light*(1-.78*y/height);
    ctx.fillStyle=star.color;
    ctx.fillRect(x,y,star.size,star.size);
  }
  ctx.globalAlpha=1;
  ctx.globalCompositeOperation="screen";
  const curtains=[
    {base:.23,depth:.27,color:"#57caff",edge:"#a9f0ff",phase:0},
    {base:.34,depth:.24,color:"#a583ff",edge:"#f9aee5",phase:1.9},
    {base:.46,depth:.20,color:"#da76d5",edge:"#ffc5e9",phase:3.6}
  ];
  for(const {base,depth,color,edge,phase} of curtains) {
    const drift=sceneTime*.16+phase+Math.sin(heading)*.82;
    const folds=Array.from({length:36},(_,index)=>{
      const u=index/35;
      const sweep=Math.sin(u*7.8+drift)*.094+Math.sin(u*17-drift*.64)*.031;
      return {x:(u*1.12-.06)*width,lower:(base+sweep+curtainOffset)*height,
        length:height*depth*(.8+.20*Math.cos(u*9+drift)+.13*Math.sin(u*20-drift))};
    });
    const trace=(offset,reverse)=>{
      for(let step=0;step<folds.length;step++) {
        const i=reverse ? folds.length-1-step : step;
        const p=folds[i];
        const y=p.lower-p.length*offset;
        if(step===0) {
          ctx.lineTo(p.x,y);
        } else {
          const previous=folds[reverse ? i+1 : i-1];
          ctx.quadraticCurveTo(previous.x,previous.lower-previous.length*offset,(previous.x+p.x)*.5,
            (previous.lower-previous.length*offset+y)*.5);
          if(step===folds.length-1) ctx.lineTo(p.x,y);
        }
      }
    };
    // Overlapping translucent contours soften the curtain in the direction of its folds.
    for(let layer=0;layer<32;layer+=simpleGraphics ? 4 : 1) {
      const level=layer/31;
      const top=1.1-.81*level;
      const bottom=-.23+.37*level;
      ctx.beginPath();
      trace(top,false);
      trace(bottom,true);
      ctx.closePath();
      ctx.fillStyle=level>.65 ? edge : color;
      ctx.globalAlpha=opacity*(.009+.020*Math.sin(level*Math.PI*.79));
      ctx.fill();
    }
  }
  ctx.restore();
}

function paintDreamClouds(distance) {
  const heading=Math.atan2(camera.sin,camera.cos);
  if(!simpleGraphics) paintHighClouds(heading+.53,.41);
  const layers=[];
  const first=Math.max(0,Math.floor((distance-210)/145)*145);
  for(let station=first;station<Math.min(track.length+260,distance+1120);station+=145) {
    for(const side of [-1,1]) {
      const seed=station+side*29;
      const drift=Math.sin(sceneTime*.065+seed)*13;
      const offset=side*(75+(hash(seed)%1)*155)+drift;
      const high=point(station+160,offset,53+(hash(seed+25)%1)*92);
      const low=point(station+220,side*(64+(hash(seed+81)%1)*103),-32-(hash(seed+18)%1)*54);
      layers.push({p:view(high),size:125+(hash(seed+63)%1)*148,seed,alpha:.36});
      layers.push({p:view(low),size:195+(hash(seed+99)%1)*146,seed:seed+14,alpha:.81});
      if(!simpleGraphics && station%290===0) {
        const far=point(station+289,side*(244+154*(hash(seed+9)%1))+drift*.37,-17+(hash(seed+43)%1)*88);
        layers.push({p:view(far),size:480+99*(hash(seed+11)%1),seed:seed+7,alpha:.49});
      }
    }
  }
  layers.sort((a,b)=>b.p.z-a.p.z);
  for(const {p,size,seed,alpha} of layers) {
    if(p.z<126)continue;
    const clear=smoothMemory((Math.max(Math.abs(p.y)/.125,Math.abs(p.x)/.39)/size-1)*2.5);
    if(!clear)continue;
    const sprite=dreamClouds[Math.abs(seed)%3];
    if(!sprite?.complete || !sprite.naturalWidth) continue;
    const w=Math.min(width*1.5,focal*size/p.z), h=w*(.19+.22*(hash(seed+70)%1));
    const x=width/2+focal*p.x/p.z-w/2;
    const y=height*.55-focal*p.y/p.z-h/2;
    if(x+w<0 || x>width || y+h<0 || y>height) continue;
    ctx.globalAlpha=alpha*clamp((1260-p.z)/660,.13,1)*clear*smoothMemory((p.z-126)/167);
    ctx.drawImage(sprite,x,y,w,h);
  }
  ctx.globalAlpha=1;
  if(!simpleGraphics) paintHighClouds(heading+1.27,.18);
}

function farLandscape() {
  const city=track.index===0;
  const village=track.index===1;
  if(!track.farLandscape) {
    const objects=[];
    for(let s=205;s<track.length;s+=city ? 205 : 545) for(const side of [-1,1]) {
      for(let row=0;row<(city ? 3 : 2);row++) {
        const anchor=point(s+row*75+side*33,side*(248+row*193+landscapeBand(s,side,311,7)*89));
        const core=landscapeBand(s+row*120,side,390,20);
        anchor.h+=(core-.5)*.68;
        const count=city ? 9 : village ? 7 : 1;
        for(let i=0;i<count;i++) {
          const seed=s+side*31+row*911+i*37;
          const random=hash(seed)%1;
          const span=(i-(count-1)/2)*(city ? 28 : 16);
          const offset=22*(hash(seed+9)%1-.5);
          const p={x:anchor.x+span*Math.sin(anchor.h)+offset*Math.cos(anchor.h),
            z:anchor.z+span*Math.cos(anchor.h)-offset*Math.sin(anchor.h),y:landSurface-1,h:village ? 0 : anchor.h};
          const size=city ? 14+random*11 : village ? 7+random*6 : 64+random*72;
          if(clearOfRoad(p,size*.79)) objects.push({p,size,random,seed,core});
        }
      }
    }
    track.farLandscape=objects;
  }
  for(const {p,size,random,seed,core} of track.farLandscape) {
    const distance=view(p);
    if(distance.z<10 || distance.z>1510 || Math.abs(distance.x)>distance.z*1.35+size) continue;
    const x=p.x, y=p.y, z=p.z;
    if(city) {
      const tall=32+core*79+random**1.8*(91+core*148);
      const tone=blendHex("#384258","#77718c",random*.73);
      const colors=[tone,"#424962","#4c536a",tone,"#9392a2"];
      if(depthRenderer) glazedTower(p,size,size*.93,tall,seed,random>.62 ? "#a4a5bb" : "#8f99ac");
      else solid(p,size,size*.93,tall,colors);
      if(random>.69) {
        solid(p,size*.73,size*.67,15,colors,tall);
        solid(p,.76,.76,12,colors,tall+15);
      }
      if(depthRenderer && !simpleGraphics && random>.92 && core>.46 && distance.z<1120) {
        const cap={...p,y:p.y+tall+14.9};
        glazedTower(cap,size*.61,size*.56,32+core*26,seed+51,"#acbdd6","#ffe2ac");
        solid(cap,1.8,1.8,29,colors,32+core*26,"metal");
      }
      if(!depthRenderer) for(let level=9;level<tall-3;level+=11) {
        const lit=blendHex("#62728c","#d6b497",hash(seed+level)%1);
        solid(p,size*1.008,size*.94,1.5,Array(5).fill(lit),level);
      }
    } else if(village) {
      const walls=blendHex("#938475","#dfc7a2",random);
      const roof=blendHex("#664d4b","#9a6853",random);
      const h=4+random*5;
      solid(p,size,size*.87,h,[walls,"#a8917a","#a8917a",walls,"#bba485"]);
      for(const side of [-1,1]) {
        polygon([{x:x+side*size*.55,y:y+h,z:z-size*.48},{x:x+side*size*.55,y:y+h,z:z+size*.48},
          {x,y:y+h+3.3,z:z+size*.48},{x,y:y+h+3.3,z:z-size*.48}],roof);
        polygon([{x:x-size*.5,y:y+h,z:z+side*size*.435},{x:x+size*.5,y:y+h,z:z+side*size*.435},
          {x,y:y+h+3.25,z:z+side*size*.435}],walls);
      }
      const light=blendHex("#626657","#f0d39b",.55+.45*Math.sin(sceneTime*.9+seed));
      solid({...p,h:0},size*.52,size*.872,.82,Array(5).fill(light),h*.54);
    } else {
      const top={x,y:y+size*.65,z};
      const corners=[{x:x-size/2,y,z:z-size/2},{x:x+size/2,y,z:z-size/2},
        {x:x+size/2,y,z:z+size/2},{x:x-size/2,y,z:z+size/2}];
      const limestone=["#b88c69","#a4785f","#cda57e","#d8b58f"];
      for(let side=0;side<4;side++) polygon([corners[side],corners[(side+1)%4],top],limestone[side],1,"stone");
    }
  }
}

const landmarkMaterials=[
  ["#566781","#b8a6a0","#ffe1a2"], ["#9a8068","#7c9a87","#ffe4ac"],
  ["#426f87","#538c99","#83efd9"], ["#6389a7","#d2e9f8","#8edfff"],
  ["#455675","#a0b4d6","#9fe5ff"], ["#847c92","#c3a6b5","#e8c9a1"],
  ["#65748a","#b8a699","#efbc83"], ["#7a6f9b","#c6b7df","#ecc6fb"], ["#35212c","#67323d","#e35a62"]
];

const landmarkPalettes=new Map();
function landmarkPalette(color) {
  let palette=landmarkPalettes.get(color);
  if(!palette) {
    if(landmarkPalettes.size>=4096) landmarkPalettes.clear();
    palette=[color,blendHex(color,"#152b45",.38),blendHex(color,"#152b45",.24),
      color,blendHex(color,"#e4d7e0",.25)];
    landmarkPalettes.set(color,palette);
  }
  return palette;
}

function detailedLandmark(anchor,index,scale,seed) {
  const [base,trim,light]=landmarkMaterials[index];
  const local=(x,y,z)=>({
    x:anchor.x+(x*Math.cos(anchor.h)+z*Math.sin(anchor.h))*scale,
    z:anchor.z+(z*Math.cos(anchor.h)-x*Math.sin(anchor.h))*scale,
    y:anchor.y+y*scale,h:anchor.h
  });
  const block=(x,y,z,w,h,l,color,material="stone")=>
    solid(local(x,y,z),w*scale,l*scale,h*scale,landmarkPalette(color),0,material);
  const face=(coordinates,color,material="stone")=>
    polygon(coordinates.map(([x,y,z])=>local(x,y,z)),color,1,material);
  if(index!==4 && index!==5 && index!==7) block(0,-2,0,24,2,22,base);
  if(index===0 || index===errorWorld) {
    for(const [x,z,h] of [[-6,-3,33],[4,1,24],[0,4,17]]) {
      const prominence=index===errorWorld ? hash(seed*3+x+17)%1 : 0;
      const rise=h+(hash(seed+x)%1)*13+prominence**3*22;
      if(depthRenderer) {
        const tint=index===errorWorld ? "#d9384b" : "#b4c2d8";
        glazedTower(local(x,0,z),8*scale,8*scale,rise*scale,seed+x,tint);
      } else block(x,0,z,8,rise,8,base);
      block(x,rise,z,7,3,7,trim,"metal");
      block(x,rise+3,z,.28,4,.28,trim,"metal");
      if(depthRenderer) continue;
      const distant=index===errorWorld && view(anchor).z>680;
      for(let y=2;y<rise-1;y+=distant ? 6 : 3) for(const column of distant ? [-1.6,1.6] : [-2,0,2]) {
        const tint=(y+column+seed)%5<2 ? light : index===errorWorld ? "#38212b" : "#354458";
        if(distant) {
          const front=z-4.11,left=x-4.11;
          face([[x+column-.41,y,front],[x+column+.41,y,front],
            [x+column+.41,y+1.28,front],[x+column-.41,y+1.28,front]],tint,"light");
          face([[left,y,z+column-.41],[left,y,z+column+.41],
            [left,y+1.28,z+column+.41],[left,y+1.28,z+column-.41]],tint,"light");
        } else {
          block(x+column,y,z-4.05,.82,1.28,.12,tint,"light");
          block(x-4.05,y,z+column,.12,1.28,.82,tint,"light");
        }
      }
    }
  } else if(index===1) {
    for(const [x,z] of [[-7,0],[3,-5],[7,5]]) {
      block(x,0,z,8,4,7,base);
      for(const side of [-1,1]) {
        face([[x+side*4.5,4,z-4],[x+side*4.5,4,z+4],[x,7,z+4],[x,7,z-4]],trim);
        face([[x-4,4,z+side*3.5],[x+4,4,z+side*3.5],[x,6.8,z+side*3.5]],base);
      }
      block(x+2,4.8,z,.83,3.5,.8,base);
      block(x,1.4,z-3.59,2.15,1.25,.18,light,"light");
    }
  } else if(index===2 || index===7) {
    if(index===7) floatingIsland(anchor,18*scale,seed);
    block(0,0,0,21,1.6,14,base);
    for(const x of [-6,6]) {
      const center=local(x,1.7,0);
      worldSphere(center,[5.2*scale,5.8*scale,5.2*scale],12,
        (_x,y)=>blendHex(base,trim,Math.max(0,(y+.55)*.62)));
      for(let i=0;i<12;i++) {
        const angle=i*Math.PI/6;
        const next=angle+Math.PI/6;
        face([[x+5.4*Math.cos(angle),2.8,5.4*Math.sin(angle)],
          [x+5.4*Math.cos(next),2.8,5.4*Math.sin(next)],
          [x+5.4*Math.cos(next),3.13,5.4*Math.sin(next)],
          [x+5.4*Math.cos(angle),3.13,5.4*Math.sin(angle)]],light,"light");
      }
    }
  } else if(index===3) {
    for(const [x,z,h] of [[-7,1,10],[0,-3,18],[6,4,13]]) {
      const a=[x-4,0,z-4], b=[x+4,0,z-4], c=[x+3,0,z+4], d=[x-4,0,z+3];
      const shoulder=[x+1,h*.69,z-.7], peak=[x-1.5,h,z+1];
      face([a,b,shoulder,peak],trim);
      face([b,c,peak,shoulder],base);
      face([c,d,peak],blendHex(base,trim,.42));
      face([d,a,peak],light);
    }
  } else if(index===5) {
    floatingIsland(anchor,16*scale,seed);
    const side=local(-5,0,1);
    castleTower(side,4.1*scale,12*scale,8*scale,false);
    if(!simpleGraphics && depthRenderer && scale>1){
      // A luminous cloister spans the façade between the twin bell towers.
      for(let j=-2;j<=2;j++){
        const x=j*2.54;
        face([[x-.81,1.4,-4.65],[x+.81,1.4,-4.65],[x+.81,4.08,-4.65],
          [x,5.74,-4.65],[x-.81,4.08,-4.65]],j%2?"#ffda9a":"#accfff","light");
      }
      block(0,6.54,0,16.1,.56,9.86,"#b69768","metal");
      block(0,6.17,0,15.53,.22,9.48,"#ffe4af","light");
      block(6,12.11,-3,9.82,.39,9.82,"#c4edff","light");
      block(-5,9.26,1,8.12,.37,8.12,"#ffd996","light");
    }
    castleTower(local(6,0,-3),5.1*scale,16*scale,10*scale,false);
    block(0,0,0,15,7,9,base);
    if(scale<=1 || simpleGraphics || !depthRenderer)castleLancet({...local(0,1,-4.51)},Math.PI+anchor.h,2.75*scale,4.4*scale,true);
  } else {
    block(0,0,0,16,1,14,trim,"metal");
    for(const x of [-5,5]) {
      block(x,0,0,1.35,19,1.35,base,"metal");
      for(let y=3;y<17;y+=4) {
        face([[x-.68,y,-.72],[x+.68,y+3,-.72],[x+.68,y+3.45,-.72],[x-.68,y+.45,-.72]],trim,"metal");
      }
    }
    for(let y=5;y<20;y+=6) block(0,y,0,12,.58,3.7,trim,"metal");
    block(0,19,0,3,.55,3,light,"light");
  }
}

function drawCollapsingDistrict(anchor,scale,seed,collapse) {
  if(depthRenderer && !simpleGraphics) return districts.fault(anchor,scale,seed,collapse);
  const side=hash(seed+11)%1>.5 ? 1 : -1;
  const sweep=anchor.canTopple??=clearOfRoad(anchor,34*scale);
  const stone=landmarkPalette("#472a38");
  const local=(x,y,z)=>({x:anchor.x+(Math.cos(anchor.h)*x+Math.sin(anchor.h)*z)*scale,
    z:anchor.z+(Math.cos(anchor.h)*z-Math.sin(anchor.h)*x)*scale,
    y:anchor.y+y*scale,h:anchor.h});
  for(const [x,z,height] of [[-6,-3,40],[4,1,31],[0,4,24]]) {
    const baseHeight=height*(1-collapse*.78);
    solid(local(x,0,z),8*scale,8*scale,baseHeight*scale,stone);
    const seam=side*4.05+x;
    const crack=[local(seam,baseHeight*.85,z-3.7),local(seam,baseHeight*.6,z+.4),
      local(seam,baseHeight*.38,z-1.8),local(seam,baseHeight*.18,z+2.8)];
    for(let i=1;i<crack.length;i++) {
      const a=crack[i-1], b=crack[i];
      polygon([a,b,{...b,y:b.y-scale*.28},{...a,y:a.y-scale*.28}],"#ef6975",.76,"light");
    }
    const angle=side*collapse*(sweep?1.55:.16);
    const fallen=collapse*collapse*height*.84;
    const topPoint=(dx,dy,dz)=>local(x+dx*Math.cos(angle)+dy*Math.sin(angle),
      height*.48-fallen+dy*Math.cos(angle)-dx*Math.sin(angle),z+dz);
    for(const direction of [-1,1]) {
      polygon([topPoint(-3.8,0,direction*3.7),topPoint(3.8,0,direction*3.7),
        topPoint(3.8,height*.52,direction*3.7),topPoint(-3.8,height*.52,direction*3.7)],stone[direction===1 ? 0 : 1]);
      polygon([topPoint(direction*3.8,0,-3.7),topPoint(direction*3.8,0,3.7),
        topPoint(direction*3.8,height*.52,3.7),topPoint(direction*3.8,height*.52,-3.7)],stone[2]);
    }
    polygon([topPoint(-3.8,height*.52,-3.7),topPoint(3.8,height*.52,-3.7),
      topPoint(3.8,height*.52,3.7),topPoint(-3.8,height*.52,3.7)],stone[4]);
  }
  for(let i=0;i<14;i++) {
    const progress=clamp(collapse*1.45-i*.036,0,1);
    const reach=4+progress*(sweep?9+(hash(seed+i*23)%1)*12:4);
    const height=Math.max(0,(10+(hash(seed+i*9)%1)*24)*(1-progress*progress));
    const p=local(side*reach,height,(hash(seed+i*31)%1-.5)*15);
    p.h+=progress*3+i;
    const size=scale*(.9+(hash(seed+i*47)%1)*2.1);
    solid(p,size,size*.74,size*.61,stone);
  }
}

function renderLandmarkLayer() {
  const course=track;
  if(!course.detailPlots) {
    const plots=[];
    const rows=course.index===errorWorld ?
      [[58,58,.92],[86,97,1.14],[112,151,1.55],[146,225,2.2],
        [179,328,2.85],[229,463,3.65],[291,635,4.55],[367,842,5.25],[452,1085,6.1]] :
      course.index===5 ? [[224,96,.48],[410,228,2.55],[660,462,3.9]] :
      [[112,64,.67],[410,210,2.55],[660,435,3.9]];
    for(const [step,offset,scale] of rows) {
      for(let s=step*.5;s<course.length-260;s+=step) for(const side of [-1,1]) {
        const seed=Math.floor(s)+side*29;
        if(course.index===6 && s>=course.ascentStart-120 && step===112) continue;
        if(course.index===5 && step===224 && course.halls.some(hall=>s>=hall.start && s<=hall.end)) continue;
        const prominence=landscapeBand(s,side,step*1.7,26);
        const at=s+step*.57*(hash(seed+321)%1-.5);
        const setback=offset+(hash(seed)%1)*Math.min(110,offset*.32);
        const p=point(at,side*setback,0,0);
        p.h+=(hash(seed+311)%1-.5)*.79;
        if(course.index===errorWorld)p.fallSide=side;
        if(course.index===5) p.y+=step===224 ? -27+prominence*11 : -72+prominence*92;
        else if(course.index===7) p.y+=step===112 ? -16+prominence*13 : -85+prominence*105;
        else if(course.index===6 && s>=course.ascentStart) p.y=-24;
        else p.y=-25;
        const size=scale*(.81+prominence*.42+(hash(seed+207)%1)*.18);
        if(clearOfRoad(p,Math.hypot(12,11)*size+3)) plots.push({p,scale:size,seed});
      }
    }
    course.detailPlots=plots;
  }
  for(const {p,scale,seed} of course.detailPlots) {
    const depth=view(p);
    const range=course.index===errorWorld ? (scale>=3 ? 2110 : scale<1 ? 520 : 1510) : scale<1 ? 350 : 1510;
    if(simpleGraphics && depth.z>620) continue;
    if(depth.z<8 || depth.z>range || Math.abs(depth.x)>depth.z*1.27+52) continue;
    if(course.index===errorWorld && !run?.competition && state!=="menu") {
      const progress=errorProgress();
      const onset=.08+(hash(seed+19)%1)*.56;
      const collapse=smoothMemory((progress-onset)/.29);
      if(collapse>=.99) {
        const rubble={...p,y:p.y-.4};
        solid(rubble,21*scale,14*scale,3.3*scale,landmarkPalette("#40232f"));
      } else if(collapse>0) drawCollapsingDistrict(p,scale,seed,collapse);
      else detailedLandmark(p,course.index,scale,seed);
    } else detailedLandmark(p,course.index,scale,seed);
  }
}

function oceanEscarpment(distance) {
  const strength=smoothMemory((track.length-distance-300)/380);
  if(strength<=0) return;
  // Light shafts are drawn behind the depth buffer so neither road nor car gets veiled.
  ctx.save();
  ctx.globalCompositeOperation="screen";
  const phase=Math.atan2(camera.sin,camera.cos);
  const tint=ctx.createLinearGradient(0,0,0,height*.55);
  tint.addColorStop(0,"#59dae973");
  tint.addColorStop(.55,"#338dbb24");
  tint.addColorStop(1,"#18748500");
  ctx.globalAlpha=strength;
  ctx.fillStyle=tint;
  ctx.fillRect(0,0,width,height*.55);
  // Reuse a feathered, depth-faded shaft. Only the shear and drift change per frame.
  if(!oceanEscarpment.shaft) {
    const shaft=document.createElement("canvas");
    shaft.width=96;shaft.height=160;
    const b=shaft.getContext("2d");
    const edge=b.createLinearGradient(0,0,96,0);
    edge.addColorStop(0,"#8afcff00");
    edge.addColorStop(.29,"#63e9fa4a");
    edge.addColorStop(.47,"#a3ffeda8");
    edge.addColorStop(.58,"#96fff178");
    edge.addColorStop(1,"#80dbfc00");
    b.fillStyle=edge;
    b.fillRect(0,0,96,160);
    b.globalCompositeOperation="destination-in";
    const fade=b.createLinearGradient(0,0,0,160);
    fade.addColorStop(0,"#fff");
    fade.addColorStop(.45,"#ffffff67");
    fade.addColorStop(1,"#ffffff00");
    b.fillStyle=fade;
    b.fillRect(0,0,96,160);
    oceanEscarpment.shaft=shaft;
  }
  for(let i=0;i<12;i++) {
    const drift=Math.sin(sceneTime*.19+i*3.6)*.027;
    const x=width*((i+.4)/10-.1+drift+.105*Math.sin(phase+i*.28));
    const size=width*(.025+.083*(hash(i*17)%1));
    const end=x-width*(.14+.08*Math.sin(phase+.4));
    ctx.save();
    ctx.globalAlpha=strength*(.13+.25*(hash(i)%1));
    ctx.transform(1,0,(end-x)/(height*.54),1,x,0);
    ctx.drawImage(oceanEscarpment.shaft,-size*.44,0,size*1.88,height*.54);
    ctx.restore();
  }
  ctx.restore();
  if(!depthRenderer || simpleGraphics) return;
  const cache=track.reefOutcrops ??= new Map();
  const first=Math.max(0,Math.floor((distance-228)/126)*126);
  for(let s=first;s<Math.min(track.length-450,distance+938);s+=126) for(const side of [-1,1]) {
    const key=side*(s+1);
    if(!cache.has(key)) {
      if(cache.size>=64) cache.delete(cache.keys().next().value);
      const rand=i=>hash(key*7+i*83)%1;
      const radius=28+rand(5)*43;
      const center=point(s+rand(3)*72,side*(128+rand(2)*155));
      center.y=landSurface-6;
      if(!clearOfRoad(center,radius*1.38)) {cache.set(key,null);continue;}
      const height=55+113*rand(17)**1.6;
      const faces=[];
      const ring=(level,r,variance)=>Array.from({length:13},(_,i)=>{
        const a=i*Math.PI*2/13+key,span=radius*r*(.64+rand(i+1)*.34+.087*Math.cos(i+level*12));
        return {x:center.x+Math.cos(a)*span+level*radius*.22,z:center.z+Math.sin(a)*span,
          y:center.y+height*(level+(rand(i+47)-.35)*variance)};
      });
      const layers=[ring(0,1.13,0),ring(.25,.94,.23),ring(.41,.83,.21),
        ring(.64,.74,.16),ring(.72,.55,.19),ring(.87,.44,.16),ring(.96,.17,.09)];
      const tip={x:center.x+.23*radius,y:center.y+height,z:center.z};
      for(let i=0;i<13;i++) {
        const j=(i+1)%13;
        for(let k=0;k<layers.length-1;k++) {
          const lo=layers[k],hi=layers[k+1];
          const facing=.5+.5*Math.cos(i*Math.PI*2/13+key-.73);
          const shade=blendHex("#274960","#96c3b2",.16+k*.079+rand(i+18)*.13+facing*.18);
          faces.push([[lo[i],lo[j],hi[j],hi[i]],shade]);
        }
        faces.push([[layers[6][i],layers[6][j],tip],"#719994"]);
      }
      cache.set(key,{center,radius,faces});
    }
    const group=cache.get(key);
    if(!group) continue;
    const p=view(group.center);
    if(p.z<0 || p.z>990 || Math.abs(p.x)>(p.z+120)*width/(2*focal)+group.radius*1.5) continue;
    for(const [vertices,color] of group.faces) polygon(vertices,color,1,"rock");
  }
}

function drawOceanFish(distance) {
  oceanEscarpment(distance);
  const spacing=196;
  const first=Math.max(115,Math.floor((distance-140)/spacing)*spacing+115);
  for(let station=first;station<Math.min(track.length-440,distance+470);station+=spacing) {
    const side=Math.floor(station/spacing)%2 ? -1 : 1;
    const center=point(station,side*46,13);
    const depth=view(center);
    if(depth.z<-26 || depth.z>530) continue;
    for(let i=0;i<65;i++) {
      const time=sceneTime*.64;
      const phase=i*.191+time;
      const radius=5+i*.29+Math.sin(i*4.17)*2.5;
      const right=Math.cos(phase)*radius;
      const forward=Math.sin(phase)*radius;
      const p={x:center.x+right,z:center.z+forward,
        y:center.y+(i-22)*.42+Math.sin(phase)*3.5+Math.sin(i*57)*1.6};
      oceanFish(p,-Math.sin(phase),Math.cos(phase),1.2+(hash(i)%1)*1.1,i%3===0);
    }
    for(let i=0;i<6;i++) {
      const phase=sceneTime*.47+i*1.05+station*.04;
      const p=point(station+i*5+Math.sin(phase)*12,side*(29+i*3+Math.cos(phase)*4),
        4+i*.8+Math.sin(phase)*1.2);
      oceanFish(p,Math.sin(p.h)*Math.cos(phase)+.24,Math.cos(p.h)*Math.cos(phase),
        1.28,i%3===0);
    }
  }
}

function oceanFish(p,dx,dz,size,pearl) {
  const length=Math.hypot(dx,dz)||1;
  dx/=length;
  dz/=length;
  const tail=Math.sin(sceneTime*7+p.x*.17)*.32;
  const at=(along,up,side=0)=>({x:p.x+(dx*along+dz*side)*size,
    y:p.y+up*size,z:p.z+(dz*along-dx*side)*size});
  const color=pearl ? "#ffd0fa" : "#a5f8ed";
  polygon([at(.72,0),at(.04,.31),at(-.59,0),at(.04,-.26)],color,.82,"light");
  polygon([at(-.47,0),at(-.93,.26,tail),at(-.89,-.24,tail)],color,.69,"light");
  polygon([at(.69,0),at(.07,.32),at(-.24,.05,.29)],"#e3fff6",.73,"light");
}

function orbitalViaduct(start,end,seed,steel,trim) {
  const dx=end.x-start.x,dz=end.z-start.z;
  const length=Math.hypot(dx,dz);
  if(length<115 || length>410) return;
  const h=Math.atan2(dx,dz),rise=(end.y-start.y)/length;
  if(Math.abs(rise)>.45) return;
  const at=(t,x=0,y=0)=>({x:start.x+t*dx+x*dz/length,z:start.z+t*dz-x*dx/length,
    y:start.y+t*(end.y-start.y)+y,h,slope:rise});
  // Check the entire span against nearby bends, not just the two endpoints.
  const sections=Math.ceil(length/28);
  for(let k=0;k<=sections;k++) if(!clearOfRoad(at(k/sections),track.forks?.length ? 35 : 23)) return;
  const eye=view(at(.5));
  if(eye.z+length*.5<0 || eye.z>1240 || Math.abs(eye.x)>(eye.z+length*.5)*width/(2*focal)+length*.5+30) return;
  const rail=seed%2 ? "#9fe6ff" : "#efc1a2";
  solid(at(.5),10.6,length,2.8,steel,0,"metal");
  polygon([at(0,-5.3),at(1,-5.3),at(1,5.3),at(0,5.3)],"#374763",1,"metal");
  const close=eye.z<610;
  for(const side of [-1,1]) {
    const x=side*5.28;
    polygon([at(0,x,2.8),at(1,x,2.8),at(1,x,3.32),at(0,x,3.32)],rail,1,"light");
    if(close) {
      const edge=x*1.012;
      polygon([at(0,edge,-.52),at(1,edge,-.52),at(1,edge,.37),at(0,edge,.37)],"#a7b8cb",1,"metal");
      const mid=side*2.43;
      polygon([at(0,mid-1.4,2.84),at(1,mid-1.4,2.84),at(1,mid+1.4,2.84),at(0,mid+1.4,2.84)],"#172c45",1,"metal");
    }
  }
  if(eye.z>925) return;
  for(const i of [.16,.84]) {
    const post={...at(i),slope:0};
    solid(post,5.2,7,221,steel,-221,"metal");
    solid(post,13,9,2.3,trim,-2.2,"metal");
    if(close) for(const dir of [-1,1]) {
      const foot=i+dir*2.1/length,head=i+dir*Math.min(.13,32/length);
      for(const x of [-3,3]) polygon([at(foot,x,-28),at(foot,x,-22),at(head,x,0),at(head,x,-4)],"#7387a2",1,"metal");
      polygon([at(foot,-3,-28),at(foot,3,-28),at(head,3,-4),at(head,-3,-4)],"#415679",1,"metal");
    }
    for(const sign of [-1,1]) {
      const top=at(i,sign*5.1,31);
      solid({...top,slope:0},1.12,1.8,29,trim,-28,"metal");
      for(const j of [.06,.12,.19,.28]) {
        const foot=at(i+(i<.5?j:-j),sign*5.1,3.3);
        polygon([top,{...top,y:top.y+.82},{...foot,y:foot.y+.82},foot],"#9ab0cd",1,"metal");
      }
    }
  }
  // Keep the end cars inside the station platforms through both travel directions.
  for(const lane of [-1,1]) {
    const progress=(sceneTime*26/length+hash(seed+lane)%1)%1;
    const pad=14/length;
    const t=pad+(lane>0 ? progress : 1-progress)*(1-2*pad);
    const centre=lane*2.43;
    const train=at(t,centre,3);
    solid(train,2.8,24,2.7,trim,0,"metal");
    const car=(z,x,y)=>at(t+lane*z/length,centre+x,3+y);
    const lamp=lane>0 ? "#e8fcff" : "#ffd4a6";
    for(const sign of [-1,1]) {
      const x=1.44*sign;
      polygon([car(-12,x,.9),car(12,x,.9),car(12,x,2.17),car(-12,x,2.17)],"#20354c",1,"metal");
      polygon([car(-12,x,.35),car(12,x,.35),car(12,x,.77),car(-12,x,.77)],lamp,1,"light");
      if(close) {
        for(let j=-11;j<11;j+=4) polygon([car(j,x*1.03,1.1),car(j+2.9,x*1.03,1.1),
          car(j+2.9,x*1.03,1.94),car(j,x*1.03,1.94)],lamp,1,"light");
        polygon([car(12,x,0),car(14,x,.45),car(12,x,2.7)],"#617996",1,"metal");
      }
    }
    if(close) {
      polygon([car(14,-1.44,.45),car(14,1.44,.45),car(12,1.44,2.7),car(12,-1.44,2.7)],"#304465",1,"metal");
      polygon([car(14.02,-1.25,.44),car(14.02,1.25,.44),car(13.6,1.25,.95),car(13.6,-1.25,.95)],"#d5fdff",1,"light");
    }
  }
}

function starTower(p,w,d,h,seed,tint,accent) {
  const c=Math.cos(p.h),s=Math.sin(p.h);
  const dx=camera.x-p.x,dz=camera.z-p.z;
  const eyeX=dx*c-dz*s,eyeZ=dx*s+dz*c;
  const dist2=dx*dx+dz*dz;
  const near=dist2<524*524,hero=dist2<438*438&&h>88;
  const cut=(near||accent)&&w>13 ? Math.min(w,d)*(.08+.15*(hash(seed+31)%1)) : 0;
  const a=w*.5,b=d*.5;
  const ring=cut ? [[-a+cut,-b],[a-cut,-b],[a,-b+cut],[a,b-cut],[a-cut,b],[-a+cut,b],[-a,b-cut],[-a,-b+cut]] :
    [[-a,-b],[a,-b],[a,b],[-a,b]];
  const u0=Math.floor((hash(seed+7)%1)*32)/32,v0=Math.floor((hash(seed+14)%1)*16)/16;
  const floors=Math.max(1,Math.round(h/3.72));
  const at=(x,y,z,u=0,v=0)=>({x:p.x+x*c+z*s,z:p.z+z*c-x*s,y:p.y+y,plantU:u0+u,plantV:v0+v});
  for(let i=0;i<ring.length;i++) {
    const [x,z]=ring[i],[tx,tz]=ring[(i+1)%ring.length];
    const right=tx-x,forward=tz-z;
    if((eyeX-x)*forward-(eyeZ-z)*right<=0)continue;
    const len=Math.hypot(right,forward),u=Math.max(1,Math.round(len/1.73))/32;
    const bevel=!!cut && i%2===1;
    polygon([at(x,0,z),at(tx,0,tz,u),at(tx,h,tz,u,floors/16),at(x,h,z,0,floors/16)],
      bevel?"#6c83a2":tint,1,"starGlass");
    if(bevel || (!near&&!accent))continue;
    const panel=(t,y,n)=>at(x+right*t+n*forward/len,y,z+forward*t-n*right/len);
    const band=(y,thick,color,kind="metal")=>polygon([panel(0,y,.11),panel(1,y,.11),
      panel(1,y+thick,.11),panel(0,y+thick,.11)],color,1,kind);
    if(accent)band(h-.92,.43,accent,"light");
    if(!hero)continue;
    const spacing=11+Math.floor((hash(seed+8)%1)*8);
    for(let k=spacing;k<floors-2;k+=spacing){
      const y=h*k/floors;
      band(y,2.6,"#233143");
      band(y+2.6,.64,"#9aaabd");
      if(accent)band(y-.37,.34,accent,"light");
    }
    for(const edge of [0,1]){
      const t=edge+(edge?-1:1)*Math.min(.09,.66/len);
      polygon([panel(edge,0,.15),panel(t,0,.45),panel(t,h,.45),panel(edge,h,.15)],"#9aafbc",1,"metal");
    }
  }
  if(camera.y>p.y+h)polygon(ring.map(([x,z])=>at(x,h,z)),"#495567",1,"metal");
  if(camera.y<p.y&&near)polygon(ring.map(([x,z])=>at(x,0,z)),"#243247",1,"metal");
}

function drawOrbitalCity(distance) {
  if(distance<-100 || distance>=track.cloudClimb) return;
  const spacing=238;
  const first=Math.max(108,108+Math.floor((distance-800-108)/spacing)*spacing);
  const structure=["#46587b","#28354d","#34435e","#50617f","#7583a1"];
  const roof=["#8291af","#45516f","#576583","#7183a5","#b8cbd6"];
  const palette=["#8ca2c9","#9badd0","#b4a7c2","#bccce0","#c8b7ab","#849db8"];
  const offsets=simpleGraphics ? [288,650] : [445,657,890,1160,1440];
  const parcels=track.starParcels ??= new Map();
  for(const bank of [-1,1]) for(const [row,offset] of offsets.entries()) {
    let previous=null;
    for(let station=first;station<Math.min(track.cloudClimb+1130,distance+1660);station+=spacing) {
      const key=bank*(station*16+row+(simpleGraphics?8:0));
      let record=parcels.get(key);
      if(!record) {
        const district=landscapeBand(station,bank,458,row+17);
        const spot=station+row*53+bank*37;
        const valley=landscapeBand(station,bank,872,90);
        const p=point(Math.min(spot,track.cloudClimb-36),bank*(offset+48*district),-102-row*16+district*47-32*valley,0);
        const runout=Math.max(0,spot-track.cloudClimb+36);
        p.x+=Math.sin(p.h)*runout;
        p.z+=Math.cos(p.h)*runout;
        p.h+=(district-.5)*.38;
        record={district,valley,p,clear:clearOfRoad(p,146),cos:Math.cos(p.h),sin:Math.sin(p.h),towers:[]};
        if(parcels.size>=256)parcels.delete(parcels.keys().next().value);
        parcels.set(key,record);
      }
      const {p,district,valley,cos,sin,towers}=record;
      const depth=view(p);
      if(!record.clear || depth.z<-164 || depth.z>1880 || Math.abs(depth.x)>(depth.z+160)*width/(2*focal)+176) {
        previous=null;
        continue;
      }
      const districtPoint=(right,forward,up=0)=>({x:p.x+cos*right+sin*forward,
        z:p.z-sin*right+cos*forward,y:p.y+up,h:p.h});
      const far=depth.z>820 || row>2;
      solid(p,158,199,12,structure,-12,"metal");
      if(simpleGraphics || far) solid(p,140,182,219,structure,-231,"metal");
      else {
        const shaft=districtPoint(0,0,-294);
        starTower(shaft,145,187,282,station+bank+row,"#5c6e94","#ffdeb0");
        if(depth.z<1000) {
          solid(p,151,193,4.6,structure,-22,"metal");
          solid(p,155,196,1.25,roof,-13,"metal");
          solid(p,149,192,2.4,structure,-63,"metal");
        }
      }
      const near=depth.z<713;
      const stride=simpleGraphics || row>2 ? 3 : 4;
      if(!towers.length) for(let block=0;block<stride*3;block++) {
        const seed=station+row*71+block*17+bank*19;
        const side=(block%stride-(stride-1)*.5)*34+(hash(seed+29)%1-.5)*5;
        const forward=(Math.floor(block/stride)-1)*59+(hash(seed+21)%1-.5)*12;
        const tower=districtPoint(side,forward);
        const high=hash(seed+4)%1;
        const landmark=block===stride+1 && (hash(station+bank*3+row)%1)>.33;
        const tall=landmark ? 198+district*104+row*28+89*(1-valley) : 41+(hash(seed)%1)**1.42*(99+row*28+district*49);
        const span=landmark ? 29 : 15+high*8;
        const tint=palette[Math.floor((hash(seed+42)%1)*palette.length)];
        const accent=high>.64 ? "#ffcf98" : bank<0 ? "#8ceaff" : "#edb8ef";
        towers.push({tower,span,tall,seed,tint,landmark,accent,side,forward,high});
      }
      for(const {tower,span,tall,seed,tint,landmark,accent,side,forward,high} of towers) {
        const eye=view(tower);
        if(eye.z<-42 || Math.abs(eye.x)>(eye.z+66)*width/(2*focal)+58)continue;
        if(far && !simpleGraphics && (!landmark || row>2)) {
          if(!landmark && (tall<80 && row>2 || depth.z>1200 && tall<116))continue;
          starTower(tower,span,span+4,tall+(landmark?24:0),seed,tint,null);
          continue;
        }
        glazedTower(tower,span,span+4,tall,seed,tint,landmark ? accent : null);
        if(simpleGraphics || (!near && !landmark)) continue;
        solid(tower,span+.92,span+4.92,1.68,roof,tall-.56,"metal");
        if(!landmark && high<.62) continue;
        const crown={...tower,y:tower.y+tall+1.1};
        const cap=landmark ? 24+high*29 : 6+high*9;
        glazedTower(crown,span*.69,span*.76,cap,seed+33,tint,accent);
        if(landmark) {
          solid(crown,span*.4,span*.46,cap*.32,roof,cap,"metal");
          solid(crown,1.6,1.6,cap*.84,roof,cap*1.3,"metal");
          solid(crown,1.9,1.9,2.8,Array(5).fill(accent),cap*2.14,"light");
          const x=side-bank*(span/2+.12);
          for(const edge of [-1,1]) {
            const z=forward+edge*(span*.5+.6);
            polygon([districtPoint(x,z,8),districtPoint(x,z+.87,8),districtPoint(x,z+.87,tall),districtPoint(x,z,tall)],accent,1,"light");
          }
        }
      }
      if(!simpleGraphics && row<2 && near) {
        const bridge=districtPoint(-bank*66,0,row===0 ? 58 : 103);
        solid({...bridge,y:p.y},11,17,bridge.y-p.y,structure,0,"metal");
        if(previous) orbitalViaduct(previous,bridge,station+bank+row,structure,roof);
        previous=bridge;
      } else previous=null;
    }
  }
}

function drawTieredSkyline(distance) {
  const spacing=360;
  const first=Math.max(140,140+Math.floor((distance-420-140)/spacing)*spacing);
  const limit=track.cloudClimb-120;
  const stone=landmarkPalette("#536684");
  const glass=landmarkPalette("#9cb8e0");
  const trim=landmarkPalette("#a3b7d3");
  const lamp=landmarkPalette("#b6dfff");
  for(let station=first;station<Math.min(limit,distance+1280);station+=spacing) {
    for(const tier of [-1,1]) for(const side of [-1,1]) {
      const parcels=track.tierAnchors??=new Map();
      const key=(station*2+tier)*side;
      let entry=parcels.get(key);
      if(!entry){
        const seed=station+side*19+tier*41;
        const district=landscapeBand(station,side,426,31);
        const upper=tier===1;
        const shift=station+(upper?171:0)+side*52+(hash(seed+2)%1-.5)*48;
        const anchor=point(shift,side*(upper?280+(hash(seed)%1)*65:160+(hash(seed)%1)*40),
          upper ? 17+district*45 : -147+district*40,0);
        anchor.h+=(hash(seed+12)%1-.5)*.38;
        entry={seed,district,upper,anchor,clear:shift<track.cloudClimb-50 && clearOfRoad(anchor,83)};
        if(parcels.size>=64)parcels.delete(parcels.keys().next().value);
        parcels.set(key,entry);
      }
      if(!entry.clear)continue;
      const {anchor,district,seed,upper}=entry;
      const depth=view(anchor);
      if(depth.z<40 || depth.z>1370 || Math.abs(depth.x)>depth.z*1.25+95) continue;
      const c=Math.cos(anchor.h),s=Math.sin(anchor.h);
      const at=(x,y,z)=>({x:anchor.x+x*c+z*s,z:anchor.z-x*s+z*c,y:anchor.y+y,h:anchor.h});
      const near=depth.z<475,far=depth.z>711;
      const highlight=side<0?"#9ee2fa":"#f1c498";
      const deck=(w,l,y)=>[at(-w,y,-l),at(w,y,-l),at(w,y,l),at(-w,y,l)];
      const lip=deck(45,48,-6),collar=deck(27,35,-19);
      solid(anchor,90,96,6,stone,-6,"metal");
      for(let i=0;i<4;i++) {
        const j=(i+1)%4;
        polygon([lip[i],lip[j],collar[j],collar[i]],i%2?"#4a5e76":"#34455e",1,"metal");
      }
      polygon(collar,"#293e57",1,"metal");
      solid(anchor,90.15,96.15,.63,lamp,-4.8,"light");
      if(near) {
        solid(anchor,91,97,1.12,trim,-2,"metal");
        for(const dx of [-1,1]) for(const dz of [-1,1]) {
          const a=at(dx*44,-6,dz*47),b=at(dx*38,-6,dz*47);
          const m=at(dx*25,-46,dz*32),n=at(dx*22,-46,dz*32);
          polygon([a,b,n,m],"#61728a",1,"metal");
          polygon([a,m,at(dx*25,-46,dz*28),at(dx*44,-6,dz*42)],"#a1aec2",1,"metal");
        }
      }
      const shaft={...anchor,y:anchor.y-284};
      glazedTower(shaft,49,67,265,seed,"#7183aa");
      if(!far) {
        solid(shaft,55,72,3,stone,234,"metal");
        solid(shaft,55,72,.82,lamp,237,"light");
      }
      const main=(hash(seed+303)%1)>.5?1:4;
      for(let block=0;block<6;block++) {
        const across=(block%3-1)*28+(hash(seed+block+83)%1-.5)*3;
        const along=(block<3?-23:23)+(hash(seed+block+89)%1-.5)*13;
        const tower=at(across,0,along);
        const dominant=block===main;
        const rise=dominant ? (upper?114:127)+district*62+74*(hash(seed+6)%1) :
          24+(hash(seed+block*27)%1)*(upper?67+district*37:78+district*37);
        const span=14+(hash(seed+block*37+1)%1)*8;
        glazedTower(tower,span,span+2,rise+5,seed+block,side<0 ? "#a1b7db" : "#cfbac7");
        if(!near && !dominant) continue;
        if(near) solid(tower,span+3,span+5,5,stone,0,"metal");
        solid(tower,span+1,span+3,2,trim,rise+4,"metal");
        solid(tower,span*.64,span*.7,7,stone,rise+6,"metal");
        solid(tower,span*.58,span*.64,.65,lamp,rise+12,"light");
        if(dominant) {
          const cap=rise+12.5;
          const pointOnTower=(x,y,z)=>at(across+x,y,along+z);
          const belvedere=(hash(seed+142)%1)>.49;
          const spire=belvedere?10:21;
          if(!far) for(const edge of [-1,1]) {
            const u=-side*(span*.5+.1),v=edge*(span*.5-.57);
            polygon([pointOnTower(u,3,v),pointOnTower(u,3,v+.53),
              pointOnTower(u,rise,v+.53),pointOnTower(u,rise,v)],highlight,1,"light");
          }
          if(belvedere&&!far) {
            const drum=(r,y)=>Array.from({length:10},(_,n)=>pointOnTower(r*Math.sin(n*.2*Math.PI),y,r*Math.cos(n*.2*Math.PI)));
            const foot=drum(span*.36,cap),ledge=drum(span*.68,cap+4),roof=drum(span*.68,cap+10);
            const spanU=Math.max(2,Math.round(span*.42/1.73))/32;
            const pane=(p,u,v)=>({...p,plantU:u*spanU,plantV:v/16});
            for(let i=0;i<10;i++) {
              const j=(i+1)%10;
              polygon([foot[i],foot[j],ledge[j],ledge[i]],i%2?"#75879a":"#506081",1,"metal");
              polygon([pane(ledge[i],i,0),pane(ledge[j],i+1,0),pane(roof[j],i+1,2),pane(roof[i],i,2)],
                i%3===0?"#caab8f":"#8db5ce",1,"starGlass");
            }
            polygon(roof,"#9baec2",1,"metal");
          } else if(depthRenderer) {
            glazedTower({...tower,y:tower.y+cap},span*.42,span*.45,spire,seed+58,"#9cb8e0");
          } else solid(tower,span*.42,span*.45,spire,glass,cap,"metal");
          const tip=cap+spire-.5;
          solid(tower,1.19,1.19,22,trim,tip,"metal");
          solid(tower,1.55,1.55,1.7,lamp,tip+22,"light");
        } else solid(tower,.65,.65,5+block,trim,rise+12.5,"metal");
      }
    }
  }
}

// Two distant rolling foothill belts bridge the valley floor to the sky panorama.
// Sample in world bearings so the silhouette stays put when the camera turns.
function fieldFoothills(distanceToEnd) {
  const angle=Math.atan2(camera.sin,camera.cos);
  const reveal=smoothMemory((distanceToEnd-330)/330);
  const span=Math.atan(width/(2*focal))+.48;
  const step=Math.PI/210;
  const begin=Math.floor((angle-span)/step),end=Math.ceil((angle+span)/step);
  {
    const radius=779;
    const phase=4.82;
    const tone="#576944";
    let prev,foot;
    for(let i=begin;i<=end;i++) {
      const a=i*step;
      const x=Math.sin(a),z=Math.cos(a);
      const parallax=.19*(Math.sin(camera.x*.0017)*z-Math.sin(camera.z*.0017)*x);
      const u=a+parallax;
      const rise=Math.sin(7*u+phase)*.32+Math.cos(16*u-.8+phase)*.19
        +Math.sin(37*u-phase)*.09+Math.sin(55*u)*.048
        +.037*Math.sin(123*u)+.023*Math.cos(173*u);
      const distance=radius*(1+.053*Math.cos(13*u+phase));
      const p={x:camera.x+x*distance,z:camera.z+z*distance,
        y:mix(landSurface-3,21+rise*51,reveal)};
      const b={x:camera.x+x*(distance-186),z:camera.z+z*(distance-186),y:landSurface-4};
      if(prev) polygon([foot,prev,p,b],tone,1,"terrain");
      prev=p;
      foot=b;
    }
  }
}

const ridgeMeshes=new WeakMap();
function drawRidge(ridge,radius,seed,ice,near) {
  let models=ridgeMeshes.get(ridge);
  if(!models) {
    models={};
    ridgeMeshes.set(ridge,models);
  }
  const sides=near ? 20 : 10;
  let faces=models[sides];
  if(!faces) {
    const rings=[];
    const face=(a,b,c,kind)=>{
      const meadow=.5+.28*Math.sin(.009*a.x+.023*a.z)+.22*Math.cos(.018*a.z-.012*a.x);
      const color=ice ? (kind==="snow" ? "#e1f1f4" : "#768ca3") :
        kind==="terrain" ? blendHex("#456344","#8f975e",meadow) : blendHex("#706859","#9a9586",meadow);
      const normals=ice && kind==="rock" ? undefined : [a.normal,b.normal,c.normal];
      faces.push({points:[a,b,c],normals,kind,color});
    };
    faces=[];
    const crest=ice ? 1.02+.56*(hash(seed+17)%1) : .38+.31*(hash(seed+24)%1);
    const skew=.47*(hash(seed+118)%1-.5);
    const axis=(hash(seed*17)%1)*Math.PI;
    const cross=ice?.67:.78;
    for(let level=0;level<=4;level++) {
      const ring=[];
      const t=level/4;
      for(let i=0;i<sides;i++) {
        const angle=i*Math.PI*2/sides;
        const ripple=Math.sin(angle*3+seed)*.09+Math.sin(angle*5+seed*.7)*.048;
        const flank=angle-axis;
        const width=1-(1-cross)*Math.abs(Math.sin(flank));
        const reach=radius*(ice ? Math.pow(1-t,.87) : Math.cos(t*Math.PI*.5))*(.85+ripple)*width;
        const crag=(hash(seed+i*20/sides+level)%1)-.5;
        const saddle=Math.abs(Math.cos(flank))*.21+Math.sin(2*angle+seed)*.085;
        const y=ice ? t*crest+Math.sin(t*Math.PI)*(crag*.32+ripple+saddle-.13) :
          crest*Math.sin(t*Math.PI*.42)+Math.sin(t*Math.PI)*(
            crag*.135+ripple*.63+saddle*.83-.172+.053*Math.sin(angle*4+axis+t*.86));
        ring.push({x:ridge.x+Math.cos(angle)*reach+radius*t*skew,
          y:ridge.y+radius*(y-.035),z:ridge.z+Math.sin(angle)*reach-radius*t*.18,
          normal:{x:Math.cos(angle)*(1-t),y:.28+t,z:Math.sin(angle)*(1-t)}});
      }
      rings.push(ring);
    }
    for(let k=0;k<4;k++) for(let i=0;i<sides;i++) {
      const j=(i+1)%sides;
      const a=rings[k][i],b=rings[k][j],c=rings[k+1][j],d=rings[k+1][i];
      const slant=(d.y-a.y)/Math.max(1,Math.hypot(a.x-d.x,a.z-d.z));
      const kind=ice ? (k===3 || k>=1 && slant<1.15 || k===2 && (hash(seed+i*20/sides)%1)>.53 ? "snow" : "rock") :
        slant>1.26 && k>0 ? "rock" : "terrain";
      face(a,d,b,kind);
      if(k<3) face(b,d,c,kind);
    }
    if(!ice) {
      // Barycentric anchors keep trees planted on whichever terrain LOD is active.
      const trees=[];
      for(let j=0;j<(near?85:44);j++) {
        const phase=hash(seed*17+j*43)%1;
        const group=Math.floor(j/10);
        const sector=(phase*.156+hash(seed*11+group*177)%1)%1*sides;
        const i=Math.floor(sector),k=Math.min(3,Math.floor((hash(seed+group*13)%1)*2.65+(hash(seed+53*j)%1)*1.2));
        const a=rings[k][i],b=rings[k][(i+1)%sides],d=rings[k+1][i];
        const u=sector-i,v=(1-u)*(.2+.76*(hash(seed+j*41)%1));
        const root={x:a.x+(b.x-a.x)*u+(d.x-a.x)*v,
          y:a.y+(b.y-a.y)*u+(d.y-a.y)*v-.27,z:a.z+(b.z-a.z)*u+(d.z-a.z)*v};
        const tall=(j%7===0 ? 2 : 5)+(hash(seed+23*j)%1)*(j%7===0 ? 1.8:8);
        trees.push({root,tall,tint:phase>.54 ? "#acb693" : "#789488"});
      }
      models["trees"+sides]=trees;
    }
    models[sides]=faces;
  }
  for(const face of faces) polygon(face.points,face.color,1,face.kind,face.normals);
  if(!ice && !simpleGraphics && depthRenderer) {
    const trees=models["trees"+sides];
    for(let n=0;n<trees.length;n+=resolutionLevel>=3 ? 2 : 1) {
      const {root,tall,tint}=trees[n];
      const v=view(root);
      if(v.z>5 && v.z<635 && Math.abs(v.x)<v.z*width/(2*focal)+tall) {
        placeTree(root,tall*.88,tall,tint);
      }
    }
  }
}

// Transit lines are fixed to the city grid, independent of the player's lane.
// Portrait LED panels share one atlas. Draw once at native resolution, then
// let the GPU mip chain progressively merge the scan lines into the haze.
function neonCommercialAtlas() {
  const tile=document.createElement("canvas");
  tile.width=2048;tile.height=1024;
  const g=tile.getContext("2d");
  const posters=[
    ["V E G A",raceText("星   澜"),"#38f4ff","#164bc3"],
    ["L U N A",raceText("月   相"),"#ffacdb","#d70755"],
    ["N O V A",raceText("深空港"),"#ffc766","#ea371a"],
    ["O R B I T",raceText("千星城"),"#9ba9ff","#7233ef"],
    ["A E R O",raceText("风   轮"),"#22ffe0","#065285"],
    ["E C H O",raceText("回   声"),"#fe8268","#b10f6e"],
    ["A Z U R",raceText("深海明珠"),"#57b7ff","#2630bd"],
    ["F L U X",raceText("光   年"),"#f7c6ff","#b817e8"]
  ];
  for(const [i,[label,name,bright,dark]] of posters.entries()) {
    g.save();
    g.translate((i%4)*256,Math.floor(i/4)*512);
    g.beginPath();g.rect(0,0,256,512);g.clip();
    const back=g.createLinearGradient(20,5,225,487);
    back.addColorStop(0,"#030918");back.addColorStop(.34,dark);
    back.addColorStop(.79,"#0b1027");back.addColorStop(1,dark);
    g.fillStyle=back;g.fillRect(0,0,256,512);
    const disc=g.createRadialGradient(117,191,14,128,212,158);
    disc.addColorStop(0,bright);disc.addColorStop(.77,dark);disc.addColorStop(1,"#080f2b");
    g.fillStyle=disc;g.beginPath();g.arc(128,209,97,0,2*Math.PI);g.fill();
    g.strokeStyle=bright;g.fillStyle=bright;g.shadowColor=bright;g.shadowBlur=6;
    if(i%3===0) {
      for(let n=0;n<9;n++) {
        g.lineWidth=n===0?5:1;
        g.beginPath();g.ellipse(128,209,114+n*5,23+n*3,(i===3?1:-1)*(.4+n*.077),0,Math.PI*2);g.stroke();
      }
      g.fillStyle="#fcf8ff";g.beginPath();g.arc(166,154,10,0,Math.PI*2);g.fill();
    }else if(i%3===1){
      g.fillStyle="#0b123d";g.beginPath();g.arc(161,189,85,0,Math.PI*2);g.fill();
      for(let n=0;n<32;n++){
        g.fillStyle=n%3?"#fff7ef":bright;
        g.fillRect(16+(hash(n*41)%1)*220,90+(hash(n*38)%1)*230,2+n%3,2+n%3);
      }
    }else{
      for(let n=0;n<21;n++) {
        g.lineWidth=n%4?1:3;g.beginPath();
        g.moveTo(-5,245+n*4);g.bezierCurveTo(53,220-n*6,159,333-n*3,262,102+n*10);g.stroke();
      }
    }
    g.textAlign="center";g.fillStyle="#fffdf6";
    g.font="bold 36px sans-serif";g.fillText(label,128,66,210);
    g.font="bold 44px serif";g.fillText(name,128,383,218);
    g.shadowBlur=0;g.fillStyle=bright;g.fillRect(24,409,208,2);
    for(let j=0;j<12;j++)g.fillRect(27+j*17,443,j<3?13:5,14);
    g.strokeStyle=bright;g.lineWidth=3;g.strokeRect(6,6,244,500);
    g.fillStyle="#00051128";
    for(let y=1;y<512;y+=4)g.fillRect(0,y,256,1);
    g.restore();
  }
  // The second half contains eight projecting signs and six shop fascias.
  // Their glow, tubing and fine louvers are baked only when the atlas is made.
  const blades=[
    [raceText("夜光堂"),"YAKŌ","#fe2449","#fff4ce"],[raceText("星空劇場"),"STELLA","#2647db","#97eaff"],
    [raceText("カラオケ"),"ECHO","#bb076e","#fff4d3"],[raceText("北辰銀行"),"HOKUSHIN","#032e54","#40f2ca"],
    [raceText("銀河書店"),"BOOKS","#ecbf78","#701841"],[raceText("月影珈琲"),"CAFÉ","#351644","#ffb45a"],
    [raceText("ネオン街"),"MIDNIGHT","#461796","#ffaada"],[raceText("空港急行"),"EXPRESS","#0b4f8e","#e3fcff"]
  ];
  const faceFont='"Hiragino Sans","PingFang SC",sans-serif';
  for(const [i,[title,roman,base,ink]] of blades.entries()) {
    g.save();g.translate(1024+128*i,0);
    g.fillStyle="#0b1022";g.fillRect(0,0,128,640);
    const strip=g.createLinearGradient(0,0,128,0);
    strip.addColorStop(0,"#140d28");strip.addColorStop(.19,base);
    strip.addColorStop(.81,base);strip.addColorStop(1,"#140d28");
    g.fillStyle=strip;g.fillRect(4,4,120,632);
    g.textAlign="center";g.textBaseline="middle";
    g.fillStyle=ink;g.strokeStyle=ink;g.lineWidth=3;
    g.shadowColor=ink;g.shadowBlur=i===4?0:6;
    if(i%3!==1)g.strokeRect(11,11,106,618);
    g.beginPath();
    for(let j=0;j<12;j++){
      const r=j%2?14:35,t=Math.PI*j/6+i*.31;
      g.lineTo(64+r*Math.sin(t),70+r*Math.cos(t));
    }
    g.closePath();g.stroke();
    g.font='900 84px '+faceFont;
    for(let j=0;j<title.length;j++)g.fillText(title[j],64,133+(j+.5)*397/title.length,91);
    g.shadowBlur=0;g.fillRect(21,541,86,3);
    g.font="bold 20px sans-serif";g.fillText(roman,64,575,90);
    g.fillStyle="#08071b25";for(let j=4;j<636;j+=4)g.fillRect(4,j,120,1);
    g.restore();
  }
  const fascias=[
    [raceText("銀河百貨店"),"#aa1741","#fff0c2"],[raceText("星海レコード"),"#031441","#70eeff"],
    [raceText("夜行電鉄"),"#064658","#7effcd"],[raceText("月光シネマ"),"#442277","#ffadd4"],
    [raceText("極光商会"),"#eed194","#99243f"],[raceText("星空ホテル"),"#1348a8","#fff1c8"]
  ];
  for(const [i,[name,base,ink]] of fascias.entries()) {
    g.save();g.translate(1024+i%2*512,640+Math.floor(i/2)*128);
    g.fillStyle="#131321";g.fillRect(0,0,512,128);
    g.fillStyle=base;g.fillRect(5,6,502,116);
    g.fillStyle=ink;g.strokeStyle=ink;g.shadowColor=ink;g.shadowBlur=5;
    g.textAlign="center";g.textBaseline="middle";
    g.font='900 75px '+faceFont;g.fillText(name,291,67,381);
    g.lineWidth=6;g.beginPath();g.arc(55,64,31,0,Math.PI*2);g.stroke();
    g.beginPath();g.ellipse(55,64,45,10,-.58,0,Math.PI*2);g.stroke();
    g.shadowBlur=0;g.fillRect(10,11,492,2);g.fillRect(10,115,492,2);
    g.restore();
  }
  return tile;
}

// Vertices run from bottom-left to top-left via the right edge.
function neonArtwork(corners,type,id) {
  const x=type===0?id%4*256:type===1?1024+id*128:1024+id%2*512;
  const y=type===0?Math.floor(id/4)*512:type===1?0:640+Math.floor(id/2)*128;
  const w=type===0?256:type===1?128:512,h=type===0?512:type===1?640:128;
  for(let j=0;j<4;j++){
    corners[j].plantU=(x+(j===1||j===2?w-3:3))/2048;
    corners[j].plantV=1-(y+(j<2?h-3:3))/1024;
  }
  return corners;
}

function towerNeon(p,w,d,h,side,seed) {
  const eye=view(p);
  if(eye.z<1 || eye.z>314 || Math.abs(eye.x)>eye.z*width/(2*focal)+d) return;
  const rnd=k=>hash(seed*31+k*37)%1;
  if(rnd(1)<.17) return;
  const c=Math.cos(p.h),s=Math.sin(p.h);
  const at=(x,y,z)=>({x:p.x+x*c+z*s,y:p.y+y,z:p.z+z*c-x*s});
  const fascia=(span,y,z,id)=>{
    const top=y+span*.50;
    const end=(x,b)=>at(x,b,z);
    polygon(neonArtwork([end(-span,y),end(span,y),end(span,top),end(-span,top)],2,id),
      "#ffffff",1,"districtSign");
  };
  // Fascias overlap the top floor's spandrel and rise above the parapet.
  if(rnd(2)>.4) fascia(w*.48,h-.55,-d*.5-.32,Math.floor(6*rnd(3)));
  if(h>22 && rnd(4)>.38) {
    const span=Math.min(w*.19,2.8),base=6+(h-6-10*span)*rnd(5);
    const x=-side*(w*.5-span-.36);
    const pt=(i,j)=>at(x+span*i,base+span*j,-d*.5-.46);
    polygon(neonArtwork([pt(-1,0),pt(1,0),pt(1,10),pt(-1,10)],1,Math.floor(8*rnd(6))),"#f5f6ff",1,"districtSign");
  }
  const y=3.5+Math.floor(rnd(7)*Math.min(6,h/5))*3.5;
  const span=d*.42;
  const pt=(i,j)=>at(-side*(w*.5+.72),y+span*j,-side*span*i);
  polygon(neonArtwork([pt(-1,0),pt(1,0),pt(1,.5),pt(-1,.5)],2,Math.floor(6*rnd(8))),"#ffffff",1,"districtSign");
}

function neonBoulevard(distance) {
  const panels=track.arcadePanels??=new Map();
  const first=Math.max(0,Math.floor((distance-130)/30));
  const range=simpleGraphics?280:492;
  const end=Math.min(distance+range,track.length-480);
  for(let n=first;n*30<end;n++)for(const side of [-1,1]) {
    const key=2*n+(side===1?1:0);
    if(!panels.has(key)){
      if(panels.size>=92)panels.delete(panels.keys().next().value);
      const s=n*30+(side>0?18:5);
      if(forkAt(track,s,20) || canyonAt(track,s,22,18)){
        panels.set(key,null);continue;
      }
      const anchor=point(s,side*18.11);
      if(!clearOfRoad(anchor,1.04)){panels.set(key,null);continue;}
      const faces=[],cos=Math.cos(anchor.h),sin=Math.sin(anchor.h);
      const at=(x,z,y)=>({x:anchor.x+x*cos+z*sin,y:anchor.y+y,z:anchor.z+z*cos-x*sin});
      const face=(vertices,color,mat="metal",limit=590)=>faces.push({vertices,color,mat,limit});
      const pole=(x,z,y,u,v,span,color,mat,limit)=>{
        face([at(x-span,z,y),at(x+span,z,y),at(u+span,z,v),at(u-span,z,v)],color,mat,limit);
      };
      const lampColor=side>0?"#ffe6c0":"#b2edff";
      const h=10.4+1.25*Math.sin(n*.7);
      pole(0,0,-.4,0,h,.14,"#566276");
      pole(0,0,h-.45,-side*3.6,h+1,.19,"#65708b");
      pole(-side*1.8,-.21,h+.25,-side*3.68,h+1,.105,lampColor,"light",320);
      face([at(-side*2.1,-.25,h+.15),at(-side*3.86,-.25,h+.87),
        at(-side*3.86,.36,h+.87),at(-side*2.1,.36,h+.15)],lampColor,"light",285);
      // Leave pockets of darkness between groups and stagger the two curbs.
      const district=hash(Math.floor(n/4)*137+9*side)%1;
      const choice=hash(key*181+17)%1;
      const advert=choice<.29+district*.23;
      if(advert && clearOfRoad(at(side*6,-1.6,0),5.65)) {
        const id=Math.floor((hash(key*21+15)%1)*8);
        const color=["#45edff","#ff74b3","#ffa948","#9496ff","#37ffe5","#ff7457","#60caff","#ff93fa"][id];
        const span=2.8+2.1*(hash(key+16)%1);
        const base=4.1+(hash(n*37+side)%1)*9.8;
        const peak=base+span*4;
        const yaw=side*(.4+.33*(hash(key+23)%1));
        const c=Math.cos(yaw),t=Math.sin(yaw);
        const origin=side*(span+1.6);
        const local=(x,y,z=0)=>at(origin+x*c+z*t,-1.6+z*c-x*t,y);
        const rect=(l,r,b,h,z)=>[local(l,b,z),local(r,b,z),local(r,h,z),local(l,h,z)];
        const screen=neonArtwork(rect(-span,span,base,peak,-.12),0,id);
        face(rect(-span-.25,span+.25,base-.33,peak+.33,0),"#28374f");
        face(screen,"#ffffff","districtSign");
        face(rect(-span-.17,span+.17,base-.29,base-.15,-.1),color,"light");
        for(const e of [-1,1]){
          const x=e*(span+.24);
          face([local(x,base-.32,0),local(x,base-.32,.8),local(x,peak+.33,.8),local(x,peak+.33,0)],"#55637a","metal",185);
          face(rect(x-.42,x-.06,-9,base-.28,.34),"#3c485b","metal",290);
          face(rect(x-.38,x-.25,.8,base-.5,.28),color,"light",165);
        }
        if(!simpleGraphics && base>7.2) {
          const width=span*.94;
          face(neonArtwork(rect(-width,width,base-.74-width*.5,base-.74,.17),2,(key+id)%6),
            "#efeafe","districtSign",240);
        }
        if(n%4<2 && clearOfRoad(at(side*1.2,12,0),1.1)) {
          const centre=side*1.2;
          pole(centre,12,-6,centre,base+3.5,.16,"#42566c","metal",224);
          pole(centre,-.45,-6,centre,base+3.5,.16,"#42566c","metal",224);
          face([at(centre,-.45,base+1.45),at(centre,12,base+1.45),at(centre,12,base+3.54),
            at(centre,-.45,base+3.54)],"#2b3951","metal",224);
          for(let strip=0;strip<3;strip++){
            const elev=base+1.7+strip*.66;
            const x=centre-side*.1;
            face([at(x,-.45,elev),at(x,12,elev),at(x,12,elev+.24),at(x,-.45,elev+.24)],strip===0?lampColor:color,"light",224);
          }
        }
      }
      if(!simpleGraphics && (!advert || district>.54) && choice<.94) {
        const rnd=i=>hash(179*key+i*53+134)%1;
        const count=1+Number(rnd(6)>.61 && !advert);
        for(let j=0;j<count;j++) {
          const dx=side*(1.2+rnd(4+j)*.54),z=(advert?9:-7)+j*12+rnd(2+j)*3;
          const half=.84+rnd(j+9)*.89,base=3.4+rnd(j+15)*9.6,top=base+10*half;
          if(!clearOfRoad(at(dx,z,0),half+.55))continue;
          const x=dx+side*half;
          const halfDepth=.26;
          const plane=(l,r,f,b,t)=>[at(l,f,b),at(r,f,b),at(r,f,t),at(l,f,t)];
          const id=Math.floor(8*rnd(22+j));
          const left=x-half,right=x+half;
          pole(dx,z,-6,dx,top+.21,.18,"#3d4658","metal",335);
          face(plane(left-.09,right+.09,z+.4,base-.12,top+.12),"#394262","metal",343);
          face(neonArtwork(plane(left,right,z-halfDepth,base,top),1,id),"#ffffff","districtSign",370);
          const edge=x-side*half;
          face([at(edge,z-halfDepth,base),at(edge,z+.4,base),at(edge,z+.4,top),at(edge,z-halfDepth,top)],"#384252","metal",220);
          for(const y of [base+.7,top-.7])face(plane(left,right,z+.51,y,y+.14),"#53617a","metal",137);
        }
      }
      panels.set(key,{anchor,faces});
    }
    const pane=panels.get(key);
    if(!pane)continue;
    const eye=view(pane.anchor);
    if(eye.z<-16||eye.z>range||Math.abs(eye.x)>(eye.z+18)*width/(2*focal)+13)continue;
    for(const f of pane.faces)if(eye.z<f.limit)polygon(f.vertices,f.color,1,f.mat);
  }
}

// Even a remote arm of a bridge can cross a second road on a hairpin.
// Cover the full width of both decks plus a 3 m cell-sampling margin.
// The result never depends on the driver's selection or camera position.
function crossingRise(origin,angle,halfWidth,halfDepth,minimum,clearance){
  const sn=Math.sin(angle),cs=Math.cos(angle);
  const span=halfWidth+roadHalfWidth+3,depth=halfDepth+roadHalfWidth+3;
  const extent=Math.hypot(span,depth);
  let rise=minimum;
  for(let x=Math.floor((origin.x-extent)/sceneryCellSize);x<=Math.floor((origin.x+extent)/sceneryCellSize);x++){
    for(let z=Math.floor((origin.z-extent)/sceneryCellSize);z<=Math.floor((origin.z+extent)/sceneryCellSize);z++){
      const cells=track.roadCells.get(x+","+z);
      if(!cells)continue;
      for(const {a,distance:d} of cells){
        const dx=a.x-origin.x,dz=a.z-origin.z;
        if(Math.abs(dx*cs-dz*sn)>span || Math.abs(dx*sn+dz*cs)>depth)continue;
        let top=track.points[d].y+(track.gradeSplit?.[d]||0);
        for(const j of track.features){
          if(j.kind!=="jump" || d<j.lip-40)continue;
          const end=j.canyon ? j.canyon.end+10 : j.lip+(j.big?3.1*j.pace+8:320);
          if(d>end)continue;
          const lift=j.canyon ? 40 : j.big ? 7.5 : 3;
          top=Math.max(top,track.points[j.lip].y+(track.gradeSplit?.[j.lip]||0)+lift);
        }
        rise=Math.max(rise,top-origin.y+clearance);
      }
    }
  }
  return rise;
}

function metropolisCrossings(distance) {
  const first=Math.max(0,Math.floor((distance-370)/678));
  const cache=track.cityTransit ??= new Map();
  for(let n=first;n*678+255<Math.min(distance+710,track.length-550);n++) {
    const station=n*678+255+Math.floor((hash(n*37)%1)*63);
    if(!cache.has(n)) {
      if(cache.size>=6)cache.delete(cache.keys().next().value);
      if((forkAt(track,station,150)) ||
        track.features.some(f=>f.kind==="jump" && station>f.start-64 && station<f.lip+320)){
        cache.set(n,null); continue;
      }
      const origin=point(station,0,0,0);
      const turn=origin.h+(n%2?-.37:.32);
      const c=Math.cos(turn),s=Math.sin(turn);
      const rise=crossingRise(origin,turn,122,4.4,14+8*(hash(n*79)%1),14);
      const at=(x,z,y)=>({x:origin.x+x*c+z*s,z:origin.z+z*c-x*s,y:origin.y+rise+y,h:turn});
      const inner=24;
      if(![-inner,inner].every(x=>clearOfRoad(at(x,0,0),3.7))) {
        cache.set(n,null);continue;
      }
      const faces=[],deck=[];
      const quad=(vertices,color,mat="metal",radius=520)=>faces.push({vertices,color,mat,radius});
      const box=(x,z,y,w,d,h,colors,material="metal",radius=555)=>
        deck.push({base:at(x,z,y),w,d,h,colors,material,radius});
      const steel=landmarkPalette("#8a847a"),pier=landmarkPalette("#77746e");
      const rust=landmarkPalette(n%2?"#84523a":"#6c7a7e");
      const lamp=Array(5).fill(n%2?"#ff96db":"#76efff");
      const reach=122;
      box(0,0,-1.35,reach*2,8,.75,pier,"stone",740);
      box(0,0,-.6,reach*2,8.6,.6,steel,"metal",740);
      for(const side of [-1,1]) {
        for(const x of [inner,59,94,119]) {
          const foot=at(x*side,0,0);
          if(x>inner && !clearOfRoad(foot,4.6))continue;
          const base=Math.min(landSurface-5,origin.y-12)-foot.y;
          box(x*side,0,base,2.7,4.2,-base-2,pier,"stone",740);
          box(x*side,0,-2.4,3.6,7.7,1.05,steel,"metal",740);
          box(x*side,0,-6.1,2.86,4.34,.42,rust,"metal",212);
        }
        box(0,side*4.1,.02,2*reach,.22,.54,rust,"metal",740);
        box(0,side*4.27,-.51,2*reach,.13,.19,lamp,"light",460);
        box(0,side*2.33,-1.88,2*reach,.47,.56,rust,"metal",420);
        const z=side*3.5;
        const arch=x=>.13+(n%3===0?14:8)*(1-(x/inner)**2);
        for(let x=-inner;x<inner;x+=3) {
          const y0=arch(x),y1=arch(x+3);
          quad([at(x,z,y0),at(x+3,z,y1),at(x+3,z,y1+.72),at(x,z,y0+.72)],rust[3],"metal",714);
          quad([at(x,z,y0+.73),at(x+3,z,y1+.73),at(x+3,z+side*.54,y1+.73),at(x,z+side*.54,y0+.73)],steel[4],"metal",326);
          if(x!==-inner)quad([at(x,z,0),at(x+.115,z,0),at(x+.115,z,y0+.17),at(x,z,y0+.17)],steel[2],"metal",408);
          if(side<0)quad([at(x,z-.07,y0+.1),at(x+3,z-.07,y1+.1),at(x+3,z-.07,y1+.34),at(x,z-.07,y0+.34)],lamp[0],"light",510);
          if(side===1 && x%6===0)box(x,0,y0+.41,.35,7,.26,steel,"metal",265);
        }
      }
      cache.set(n,{at,faces,deck,steel});
    }
    const bridge=cache.get(n);
    if(!bridge)continue;
    const {at,faces,deck,steel}=bridge;
    const eye=view(at(0,0,0));
    if(eye.z<-129 || eye.z>730 || Math.abs(eye.x)>Math.max(0,eye.z)*width/(2*focal)+154)continue;
    for(const b of deck)if(eye.z<b.radius)solid(b.base,b.w,b.d,b.h,b.colors,0,b.material);
    for(const f of faces)if(eye.z<f.radius)polygon(f.vertices,f.color,1,f.mat);
    if(eye.z>315)continue;
    const head=(sceneTime*22+n*71)%268-134;
    for(let j=0;j<4;j++) {
      const x=head-j*11.2;
      if(Math.abs(x)>114)continue;
      solid(at(x,0,.09),10.95,3,2.32,steel,0,"metal");
      solid(at(x,0,.98),11,3.08,1.01,Array(5).fill("#202e3e"),0,"metal");
      solid(at(x,0,1.92),11,3.12,.08,Array(5).fill("#ffe5be"),0,"light");
    }
  }
}

function metropolitanSpires(distance) {
  if(depthRenderer && track.index===0 && !track.chapterTwo)neonBoulevard(distance);
  if(!depthRenderer || simpleGraphics) return;
  if(track.index===0 && !track.chapterTwo)metropolisCrossings(distance);
  districts.render(distance);
}


// Large forms are attached to world positions, not the camera. Keep just a few
// kilometres of blocks, and share all the original road's draw batches.
const strataProfiles={
  // setback, relief, radial profile, bedrock palette
  1:[294,57,[1,.75,.45,.23],["#626845","#737945","#849052","#a2a65d"]],
  2:[447,119,[1,.68,.52,.37],["#164050","#205767","#266568","#35777a"]],
  3:[310,149,[1,.71,.47,.2],["#557795","#688ca6","#acc8dc","#e3f2fa"]],
  6:[342,106,[1,.72,.66,.56],["#68483e","#946654","#805344","#ab785d"]]
};
function sceneryBlock(key,build) {
  const bank=track.scenicBlocks ??= new Map();
  if(bank.has(key)) return bank.get(key);
  if(bank.size>=144) bank.delete(bank.keys().next().value);
  const block=build();
  bank.set(key,block);
  return block;
}
function ridgeBlock(s,side) {
  const id=track.index,[offset,height,widths,colors]=strataProfiles[id];
  const roll=n=>hash(s*7+side*741+n*51)%1;
  const cluster=landscapeBand(s,side,395,72);
  const anchor=point(s+roll(1)*92,side*(offset+roll(2)*95),0,0);
  let radius=105+roll(3)*51;
  if(!clearOfRoad(anchor,radius+8)) {
    radius*=.61;
    if(!clearOfRoad(anchor,radius+8))return null;
  }
  const h=height*(.58+.65*cluster+.26*roll(4));
  anchor.y=landSurface-7;
  const sides=14, faces=[],levels=[0,.47,.68,.85];
  const top={x:anchor.x+radius*(roll(5)-.5)*.39,z:anchor.z+radius*(roll(6)-.5)*.34,y:anchor.y+h};
  const rings=levels.map((t,j)=>Array.from({length:sides},(_,i)=>{
    const a=i*2*Math.PI/sides+roll(7);
    const k=widths[j]*radius*(.68+.22*roll(29+i)+.1*roll(49+i+17*j));
    const undulation=(roll(i+9)-.5)*(id===6 ? .1 : .26);
    return {x:mix(anchor.x,top.x,t)+Math.cos(a)*k,
      z:mix(anchor.z,top.z,t)+Math.sin(a)*k,
      y:anchor.y+h*(t+(j ? undulation+.06*(roll(i+90+j)-.5) : 0))};
  }));
  for(let i=0;i<sides;i++) {
    const k=(i+1)%sides;
    for(let j=0;j<4;j++) {
      const cap=j===3;
      const material=id===1 ? "terrain" : id===3 && j>1 ? "snow" : "rock";
      const a=rings[j],b=rings[j+1];
      faces.push([cap ? [a[i],a[k],top] : [a[i],a[k],b[k],b[i]],colors[j],material]);
    }
  }
  anchor.y+=h*.5;
  return {center:anchor,radius:Math.hypot(radius,h*.5),faces};
}
function drawRelief(distance) {
  const id=track.index;
  if(!depthRenderer || simpleGraphics || track.chapterTwo || !strataProfiles[id]) return;
  const span=192, limit=Math.min(distance+1470,track.length-365,track.ascentStart ?? Infinity);
  const aspect=width/(2*focal);
  for(let s=Math.max(0,Math.floor((distance-720)/span)*span);s<limit;s+=span) {
    for(let side=-1;side<=1;side+=2) {
      const block=sceneryBlock("r"+(s+1)*side,()=>ridgeBlock(s,side));
      if(!block)continue;
      const eye=view(block.center),r=block.radius;
      if(eye.z+r<1 || eye.z-r>1230 || Math.abs(eye.x)>(eye.z+r)*aspect+r)continue;
      for(const [face,tint,kind] of block.faces) polygon(face,tint,1,kind);
    }
  }
}

// Low segmented rails follow the four-metre pitch samples of the original
// road. Only the cap and facing are continuous. Lamps, piers and joins vary.
const parapetFinish={
  0:["#303743","#74818a","#ffc884"],
  2:["#164350","#59959d","#a0ffe3"],
  4:["#23283d","#8997b3","#acfaff"],
  5:["#464463","#c5a66f","#fff4bf"],
  6:["#413d42","#a99d8c","#ffb345"],
  7:["#544774","#d3ae88","#ffebef"],
  8:["#291e29","#652833","#ed3133"]
};
function vergeBlock(s,side) {
  const id=track.index,items=[];
  const rnd=n=>hash(s*7+19*n+side*743)%1;
  const at=(d,x,y)=>point(s+d,side*x,y);
  const panel=(points,tint,kind="metal",range=154)=>items.push([points,tint,kind,range]);
  if(id===1){
    // Isolated groups of shrubs on the inner verge, with gaps at farm gates.
    for(let j=0;j<4;j++){
      const r=rnd(3*j);
      const p=at(4+j*4+r*2,16.84+rnd(j+17)*.73,-.06);
      if(clearOfRoad(p,1))items.push([p,1.05+r,.88+r*1.01,r>.6 ? "#cad39f" : "#a5ba85"]);
    }
  }else if(id===3){
    // Windblown snow tapers at both ends of a bank instead of forming a wall.
    let row;
    for(let n=0;n<=8;n++){
      const d=n*3, k=Math.sin(n*Math.PI/8),r=rnd(n);
      const next=[at(d,15.26+r*.59,-.08),at(d,16.68+r,.37*k+1.24*r*k-.08),at(d,19+r,-.08)];
      if(row)for(let i=0;i<2;i++)panel([row[i],row[i+1],next[i+1],next[i]],i ? "#a8c7d9" : "#d8e7ef","snow");
      row=next;
    }
  }else {
    const [base,metal,lamp]=parapetFinish[id];
    const masonry=id===0 || id===6 || id===8;
    const x=id===0 ? 16.11 : 15.7, h=id===5 || id===7 ? 1.08 : .91;
    const foot=id===0 ? .16 : -.04;
    const len=id===8 ? 3 : 5;
    for(let j=0;j<len;j++){
      const a=2+j*4,b=a+3.98;
      const face=(out,y0,y1,u=0,v=0)=>[at(a+u,out,y0),at(b-v,out,y0),at(b-v,out,y1),at(a+u,out,y1)];
      if(masonry) {
        panel(face(x,foot,h-.23),base,"limestone");
        if(!j)panel([at(a,x,foot),at(a,x+.27,foot),at(a,x+.27,h-.24),at(a,x,h-.24)],metal);
        if(j===len-1)panel([at(b,x,foot),at(b,x+.27,foot),at(b,x+.27,h),at(b,x,h)],metal);
      }
      else panel(face(x,foot,.21),base);
      panel(face(x-.065,h-.24,h),base);
      panel(face(x+.27,masonry ? foot : h-.24,h),metal,"metal",91);
      panel([at(a,x-.065,h),at(b,x-.065,h),at(b,x+.27,h),at(a,x+.27,h)],metal);
      panel([at(a,x-.065,h-.24),at(a,x+.27,h-.24),at(a,x+.27,h),at(a,x-.065,h)],metal,"metal",82);
      panel(face(x-.085,h-.136,h-.058,.17,id===6 ? 2.2 : .27),lamp,"light",114);
      panel(face(x-.04,foot,h-.21,0,3.72),metal);
      if(!masonry) {
        panel([at(a,x-.04,foot),at(a,x+.19,foot),at(a,x+.19,h-.21),at(a,x-.04,h-.21)],base,"metal",92);
        panel(face(x,.44,.51),metal,"metal",104);
      }else if(id===6){
        for(let m=0;m<4;m++) {
          const d=a+m*.84+.34;
          panel([at(d,x-.02,.14),at(d+.38,x-.02,.14),at(d+.66,x-.02,.59),at(d+.28,x-.02,.59)],"#d5a344","metal",95);
        }
      }
    }
    if(!masonry){
      panel([at(22,x-.04,foot),at(22,x+.19,foot),at(22,x+.19,h),at(22,x-.04,h)],metal);
      panel([at(21.75,x-.04,foot),at(22,x-.04,foot),at(22,x-.04,h),at(21.75,x-.04,h)],metal);
    }
  }
  return items;
}
function drawParapet(s,side,depth) {
  if(!depthRenderer || simpleGraphics || track.chapterTwo || depth<-21 || depth>157 ||
    s+30>=Math.min(track.length,track.ascentStart ?? Infinity,track.cloudClimb ?? Infinity)) return;
  const id=track.index;
  if(id!==1 && id!==3 && !parapetFinish[id]) return;
  const eye=view(point(s+12,side*16));
  if(eye.z<-14 || Math.abs(eye.x)>(eye.z+15)*width/(2*focal)+15) return;
  if(landscapeBand(s,side,84,id+7)<(id===8 ? .55 : id===1 ? .45 : .26))return;
  const layer=occupiedTier(itinerary(track,s+12));
  const items=sceneryBlock("v"+(s+1)*side+":"+layer,()=>vergeBlock(s,side));
  if(id===1) {
    if(eye.z<103)for(const [p,w,h,c] of items)placeTree(p,w,h,c);
    return;
  }
  const scale=resolutionLevel>=3 || mobileMode ? 1.42 : 1;
  for(const [face,tint,kind,range] of items)if(eye.z*scale<range)polygon(face,tint,1,kind);
}

function worldBackdrop(distance=0) {
  drawRelief(distance);
  if(track.chapterTwo) { setPieces(distance); chapterTwo.scenery(distance); return; }
  // Only the enclosed climb tunnel is visible past the orbital skyline.
  if(track.index===4 && distance>=track.cloudClimb && !track.chapterTwo) return;
  if(depthRenderer && distance>=0) {
    setPieces(distance);
    if(track.index===1 || track.index===3) wildPassScene(distance);
    if(track.index===2 || track.index===7) abyssPassScene(distance);
    if(track.index===6 || track.index===8) industrialPassScene(distance);
    if(track.index===4 || track.index===5) skywayScene(distance);
    if(track.index===7) dreamPalaces(distance);
  }
  if(track.index===0 || track.index===errorWorld) metropolitanSpires(distance);
  if(track.index!==4) renderLandmarkLayer();
  if(track.index===4) drawOrbitalCity(distance);
  if(track.index===4 && !simpleGraphics && distance<track.cloudClimb) drawTieredSkyline(distance);
  if(track.index===2 && !run?.memory) drawOceanFish(distance);
  if(track.index===0 && distance<670) distantBridge();
  if(track.index===0 || track.index===1) farLandscape();
  if(!simpleGraphics && track.index!==7 && track.index!==4 && track.index!==5 && track.index!==errorWorld) distantDistricts();
  if(track.index===5) fortressSkyline(distance);

  if(track.index===1 && depthRenderer && !simpleGraphics && distance<track.length-330) fieldFoothills(track.length-distance);
  if(track.index===1){
    windFarm(distance);
    if(!track.chapterTwo && distance<=track.length-480)meadowTurbines(distance);
  }
  if(track.index===1 || track.index===3) {
    const palette=track.index===1 ? ["#728968","#617c61","#90a47c","#829a71"] : ["#9bcee5","#648ba8","#e2f9ff","#acd8eb"];
    for(const {ridge,radius,seed,outer} of backdropGeometry().mountains) {
      if(outer && simpleGraphics) continue;
      const projected=view(ridge);
      const depth=projected.z;
      if(depth<-radius || depth>940 || Math.hypot(ridge.x-camera.x,ridge.z-camera.z)>930) continue;
      if(Math.abs(projected.x)>(depth+radius)*width/(2*focal)+radius*1.2) continue;
      if(depthRenderer) {
        drawRidge(ridge,radius,seed,track.index===3,!simpleGraphics && !outer && depth<radius*5);
        continue;
      }
      const peak={x:ridge.x+radius*.17,y:ridge.y+radius*.83,z:ridge.z-radius*.2};
      for(let i=0;i<9;i++) {
        const vertex=index=>{
          const angle=index*Math.PI*2/9;
          const r=radius*(.83+(hash(seed+index)%1)*.17);
          return {x:ridge.x+Math.cos(angle)*r,y:ridge.y,z:ridge.z+Math.sin(angle)*r};
        };
        const a=vertex(i), b=vertex((i+1)%9);
        const shoulder=mix(.44,.78,hash(seed+i+25)%1);
        const mid={x:mix((a.x+b.x)/2,peak.x,.36),y:mix(ridge.y,peak.y,shoulder),z:mix((a.z+b.z)/2,peak.z,.36)};
        polygon([a,b,mid],palette[i%4],1,"rock");
        polygon([a,mid,peak],palette[(i+1)%4],1,track.index===3 ? "snow" : "rock");
        polygon([mid,b,peak],palette[(i+2)%4],1,"rock");
      }
    }
  }
  if(track.index===2) {
    const station=Math.floor(Math.max(0,distance)/180);
    for(let i=-1;i<=3;i++) for(let bubble=0;bubble<7;bubble++) {
      const origin=(station+i)*180+35+bubble*19;
      if(origin<0 || origin>track.length) continue;
      const side=bubble%2 ? -1 : 1;
      const p=point(origin,side*(16+(hash(origin)%1)*36),((sceneTime*.4+bubble*.64)%1)*25);
      worldSphere(p,[.36,.5,.36],6,(_x,y)=>y>0 ? "#a3fff0" : "#488894");
    }
  }

}

const castleRooms=[{name:"迎宾大厅"},{name:"螺旋回廊"},{name:"王座大厅"}];

function castleRoom(hall,distance) {
  const fraction=(distance-hall.start)/(hall.end-hall.start);
  return castleRooms[fraction<.24 ? 0 : fraction<.67 ? 1 : 2];
}

function fortressDeck(a,b) {
  const hall=track.halls.find(hall=>a<hall.end && b>hall.start);
  const edge=hall ? 20 : roadHalfWidth+3.6;
  if(hall){
    strip(a,b,-edge,-roadHalfWidth,"#444961",.005);
    strip(a,b,roadHalfWidth,edge,"#444961",.005);
  }else strip(a,b,-edge,edge,"#5b6a8d",.005);
  for(const side of [-1,1]) {
    const wall=side*edge;
    polygon([point(a,wall),point(b,wall),point(b,wall,-3.8),point(a,wall,-3.8)],"#344365");
    const rail=side*(roadHalfWidth+2.05);
    polygon([point(a,rail,.65),point(b,rail,.65),point(b,rail,.87),point(a,rail,.87)],"#92b7c9");
    if(Math.floor(a/4)%2===0) {
      polygon([point(a,rail),point(a+.22,rail),point(a+.22,rail,.88),point(a,rail,.88)],"#b4c8d8");
    }
  }
}

// Use the course's actual arc length, including the short campaign and the
// smaller competitive courses. A bay ends exactly at the next room threshold.
const palacePlans=new WeakMap();
function palacePlan(hall,core){
  if(palacePlans.has(hall))return palacePlans.get(hall);
  const bounds=core?[0,1]:[0,.24,.67,1],bays=[];
  for(let k=1;k<bounds.length;k++){
    const start=mix(hall.start,hall.end,bounds[k-1]),end=mix(hall.start,hall.end,bounds[k]);
    const room=core?3:k-1;
    const count=Math.max(1,Math.round((end-start)/[39,45,48,48][room]));
    for(let j=0;j<count;j++){
      const a=mix(start,end,j/count),b=mix(start,end,(j+1)/count);
      bays.push({a,b,j,room,center:point((a+b)*.5),threshold:j===0 && k>1});
    }
  }
  const plan={bays,meshes:new Map()};
  palacePlans.set(hall,plan);
  return plan;
}

function palacePane(push,lit,at,x,y,w,h,id,limit=306){
  const round=id<4,banner=id===8 || id===9;
  const u0=round?384*id:256*(id-4),v0=round?0:384;
  const vertex=(u,v)=>{
    const p=at(x+w*(u-.5),y+h*(1-v));
    p.plantU=(u0+1+(round?382:254)*u)/2048;
    p.plantV=1-(v0+1+(round?382:638)*v)/1024;
    return p;
  };
  const color=depthRenderer?"#ffffff":banner?"#7f254a":lit;
  if(round){
    const edge=k=>vertex(.5+.493*Math.cos(Math.PI*k/8),.5+.493*Math.sin(Math.PI*k/8));
    const circle=[];
    for(let k=0;k<16;k++)circle.push(edge(k));
    push(circle,color,"palaceGlass",limit);
  }else if(banner){
    push([vertex(0,0),vertex(1,0),vertex(1,.78),vertex(.5,1),vertex(0,.78)],color,"palaceGlass",limit);
  }else{
    push([vertex(0,1),vertex(1,1),vertex(1,.28),vertex(.91,.158),vertex(.5,0),vertex(.09,.158),vertex(0,.28)],color,"palaceGlass",limit);
  }
}

function palaceBay(hall,bay,core){
  const {a,b,j,room,threshold}=bay;
  const sections=[],span=b-a;
  const gold="#c29960",ivory="#eee1c3",shade="#483d54";
  const lit=["#ffda90","#b6eaff","#ffe3a4","#ff8356"][room];
  const marble=["#baa9a1","#a8abc6","#cab7a6","#937479"][room];
  const vault=["#3c3a57","#32345b","#4d3249","#422537"][room];
  const cross=!core && (j%4===1 || j===0 && room===2);
  const push=(v,t,m="limestone",limit=Infinity)=>sections.push([v,t,m,limit]);
  const local=(station,x,y=0,z=0)=>{
    const p=point(station),c=Math.cos(p.h),s=Math.sin(p.h);
    return {x:p.x+c*x+s*z,y:p.y+y,z:p.z-s*x+c*z};
  };
  // The outer aisles flare into transepts. Tuck the inside aisle into a
  // shallow recess through the hairpin so it can't fold into the track.
  const extent=(s,d)=>{
    const t=(s-hall.start)/(hall.end-hall.start);
    const swell=.5-.5*Math.cos(2*Math.PI*(s-hall.start)/(core?192:172));
    let w=core?30+swell*7:34+10*swell+5*smoothMemory((t-.64)/.14);
    if(!core)for(const bend of track.bends){
      // A hairpin returns parallel to the approach, only 50 m away.
      // The adjacent halls share that strip along both legs of the U.
      if(bend.start>s+310)break;
      if(bend.type===3 && bend.direction===d){
        const along=Math.max(bend.start-s,s-bend.end,0);
        if(along<310)w=Math.min(w,23.76+26*smoothMemory((along-235)/75));
      }
      if(bend.start>s+94)continue;
      if(bend.end<s-94)continue;
      const inner=bend.direction===d;
      const tight=bend.type===3;
      const neck=tight?(inner?19.9:31):(inner?28:36);
      const distance=Math.max(0,bend.start-s,s-bend.end);
      w=Math.min(w,neck+30*smoothMemory(distance/90));
    }
    return mix(23,w,smoothMemory(Math.min(s-hall.start,hall.end-s)/57));
  };
  const crown=s=>{
    const t=(s-hall.start)/(hall.end-hall.start);
    return (core?31:32+5*smoothMemory((t-.6)/.12))+4*(1-Math.cos((s-hall.start)*Math.PI/87));
  };
  const vaultPoint=(s,d,u,dy=0,dx=0)=>{
    const x=18*(1-u*u),y=16.5+(crown(s)-16.5)*u*(1.38-.38*u);
    return point(s,d*(x+dx),y+dy);
  };
  const face=(f,x0,x1,y0,y1,t,m,l)=>push([f(x0,y0),f(x1,y0),f(x1,y1),f(x0,y1)],t,m,l);
  const pane=(...args)=>palacePane(push,lit,...args);
  // Ring courses share vertices around the shaft. The darker return is on
  // the underside, with a narrow warm highlight on the upper moulding.
  function lathe(at,profile,n=8,limit=220){
    let prev;
    for(const [y,r,t,m] of profile){
      const points=[];
      for(let k=0;k<n;k++)points.push(at(r*Math.sin(Math.PI*2*k/n),y,r*Math.cos(Math.PI*2*k/n)));
      if(prev)for(let k=0;k<n;k++){
        const l=(k+1)%n;
        push([prev[k],prev[l],points[l],points[k]],t,m,limit);
      }
      prev=points;
    }
  }
  const curve=Math.abs(point(a).h-point(b).h);
  const steps=Math.max(2,Math.ceil(curve/.145),Math.ceil(span/14));
  for(const d of [-1,1]){
    const edge=s=>extent(s,d);
    const wall=(s,y,x=0)=>point(s,d*(edge(s)-x),y);
    // A sealed shallow barrel vault over each side gallery. The ribs in
    // the nave follow the same station profile on either side of a joint.
    for(let k=0;k<steps;k++){
      const lo=mix(a,b,k/steps),hi=mix(a,b,(k+1)/steps);
      const band=(h,H,inset,t,m,l)=>push([wall(lo,h,inset),wall(hi,h,inset),wall(hi,H,inset),wall(lo,H,inset)],t,m,l);
      band(-1.55,20.4,0,core?"#483546":"#675f76");
      band(-.8,2.1,.24,shade,"stone",240);
      band(2.04,2.31,.34,gold,"metal",175);
      band(17,17.65,.3,marble,"limestone",240);
      push([point(lo,d*14.98,-.06),wall(lo,-.06),wall(hi,-.06),point(hi,d*14.98,-.06)],"#685e6c","stone");
      push([point(lo,d*18,16.5),wall(lo,20.4),wall(hi,20.4),point(hi,d*18,16.5)],vault,"stone");
      for(let r=0;r<5;r++){
        const u=r/5,v=(r+1)/5;
        push([vaultPoint(lo,d,u),vaultPoint(hi,d,u),vaultPoint(hi,d,v),vaultPoint(lo,d,v)],vault,"stone");
      }
      if(edge(lo)>24 && edge(hi)>24){
        // Marble steps and an upper gallery project clear of the driving deck.
        for(let q=0;q<4;q++){
          const x=2.2+(3-q)*.86,y=.46*q;
          push([wall(lo,y,x),wall(hi,y,x),wall(hi,y+.46,x),wall(lo,y+.46,x)],shade,"limestone",137);
          push([wall(lo,y+.46,x),wall(hi,y+.46,x),wall(hi,y+.46,x-.86),wall(lo,y+.46,x-.86)],marble,"limestone",137);
        }
        band(8.6,9.08,3.1,ivory,"limestone",175);
        band(9.08,9.27,3.14,gold,"metal",168);
        push([wall(lo,8.6,3.1),wall(hi,8.6,3.1),wall(hi,8.6),wall(lo,8.6)],shade,"stone",175);
        band(10.23,10.42,3.13,marble,"limestone",159);
        for(let k=0;k<6;k++){
          const u=mix(lo,hi,k/6),v=mix(lo,hi,(k+.22)/6);
          push([wall(u,9.21,3.07),wall(v,9.21,3.07),wall(v,10.29,3.07),wall(u,10.29,3.07)],marble,"limestone",141);
        }
      }
    }
    // Traceried windows sit behind the colonnade. Following a short chord
    // of the curve prevents the glazing from sinking into the masonry.
    const n=Math.max(3,Math.ceil(span/10),Math.ceil(curve/.22));
    for(let k=0;k<n;k++){
      const s=mix(a,b,(k+.5)/n),w=span/n;
      if(edge(s)<21.4)continue;
      const window=(z,y)=>wall(s+z,y,1.24);
      const middle=k===(n>>1);
      if(cross && middle && curve<.4){
        pane(window,0,10,w*.95,8.6,room);
        pane(window,0,1.78,w*.53,6.8,10,177);
      }else{
        // A run of recessed oak doors breaks the glazing at floor level.
        if((j+k)%3===0 || middle && room===2){
          pane(window,0,1.73,w*.57,7.06,10,198);
          pane(window,0,9.56,w*.51,6.87,room+4);
        }else if(cross || room===2 && k%2===0){
          pane(window,0,2.22,w*.43,14.35,11);
        }else pane(window,0,2.22,w*.67,14.35,room+4);
      }
      const pier=(z,y)=>wall(s+z,y,.91);
      face(pier,-w*.47,-w*.4,.3,18.3,marble,"limestone",191);
    }
    // Between the slender shafts, arches along the sides of the nave open
    // into the gallery. Leave a full-height crossing at the large windows.
    for(let i=0;i<8;i++){
      const l=i/8,r=(i+1)/8;
      const ring=(t,dy,x=0)=>{
        const z=mix(a,b,t);
        const y=10.1+5.82*Math.sqrt(Math.max(0,1-(2*t-1)**2));
        return point(z,d*(18+x),y+dy);
      };
      if(!cross){
        push([ring(l,0),ring(r,0),point(mix(a,b,r),d*18,16.8),point(mix(a,b,l),d*18,16.8)],marble);
        push([ring(l,0),ring(r,0),ring(r,0,1.12),ring(l,0,1.12)],shade,"limestone",209);
        push([ring(l,.12,-.08),ring(r,.12,-.08),ring(r,.38,-.08),ring(l,.38,-.08)],gold,"metal",167);
      }
      const c=i/8,e=(i+1)/8;
      // Raised diagonal ribs meet at the centre of each vault.
      for(const dir of [-1,1]){
        const rib=(u,v)=>vaultPoint(mix(a,b,dir<0?1-u*.5:u*.5)+v,d,u,-.5);
        push([rib(c,-.38),rib(c,.38),rib(e,.38),rib(e,-.38)],"#bcaa9b","limestone",213);
      }
    }
    // Accented side galleries set back from the racing surface.
    if(edge((a+b)*.5)>30 && curve<.24 && (cross || room===2)){
      const mid=(a+b)*.5;
      for(const z of [-.27,.27]){
        const s=mid+z*span,r=edge(s)-6;
        const dais=(x,y,t)=>local(s,x+d*r,y,t);
        lathe(dais,[[-.2,1.62],[.49,1.62,shade],[.72,1.37,marble],[1.03,1.37,gold,"metal"],
          [1.28,.82,ivory],[3.12,.65,marble],[3.33,1.04,gold,"metal"],[3.71,1.39,shade],
          [3.93,1.47,gold,"metal"],[4.12,1.19,lit,"light"],[4.66,.46,lit,"light"],
          [5.47,.03,"#fff7c8","light"]],6,134);
      }
    }
    const radial=(x,y,z)=>local(a,d*18.13+x,y,z);
    lathe(radial,[[-1,1.85],[.65,1.85,shade],[1.18,1.59,ivory],[1.52,1.58,gold,"metal"],
      [1.87,1.23,marble],[10.08,1.23,marble],[10.49,1.61,ivory],[10.83,1.61,gold,"metal"],
      [11.26,1.32,marble],[15.1,1.32,marble],[16.35,1.93,ivory],[16.72,1.94,gold,"metal"]],8,354);
    const front=(x,y)=>radial(x,y,-1.31);
    for(const x of [-.79,.79])face(front,x-.067,x+.067,1.72,10.17,gold,"metal",155);
    if(j%2===0 || threshold){
      const flag=(x,y)=>radial(x,y,-1.99);
      face(flag,-2.77,2.77,15.66,15.95,gold,"metal",222);
      pane((x,y)=>radial(x,y,-2.05),0,4.32,4.36,11.46,room>=2?9:8,235);
    }else{
      // Gilded sconces give a human scale to the tall piers.
      const bracket=(x,y,z)=>radial(x,y,z-1.28);
      lathe(bracket,[[2.08,.15],[3.69,.64,gold,"metal"],[3.89,.76,ivory],[4.07,.67,gold,"metal"],
        [4.96,.42,lit,"light"],[5.59,.07,"#fff1c6","light"]],6,155);
    }
    // Pointed transverse arch, soffit, and gold leaf on the stepped face.
    for(let k=0;k<8;k++){
      const u=k/8,v=(k+1)/8;
      const rib=(t,h,z)=>vaultPoint(a+z,d,t,h,-.96*(1-t));
      push([rib(u,-1.94,-.66),rib(v,-1.94,-.66),rib(v,.45,-.66),rib(u,.45,-.66)],k%2?ivory:marble);
      push([rib(u,-1.94,-.66),rib(v,-1.94,-.66),rib(v,-1.94,.66),rib(u,-1.94,.66)],shade);
      push([rib(u,-1.74,-.73),rib(v,-1.74,-.73),rib(v,-1.39,-.73),rib(u,-1.39,-.73)],gold,"metal",203);
    }
    // Close the vault above each gate and at the transition between chambers.
    for(const s of [a,b]){
      if(s===a ? j!==0 : s!==hall.end)continue;
      const door=s===a && threshold;
      const sill=door?14.72:core?15.9:13.36;
      for(let k=0;k<5;k++){
        const u=k/5,v=(k+1)/5;
        push([vaultPoint(s,d,u),vaultPoint(s,d,v),point(s,d*18*(1-v*v),sill),
          point(s,d*18*(1-u*u),sill)],shade);
      }
      if(!door)push([point(s,d*18,-1),wall(s,-1),wall(s,20.4),point(s,d*18,16.5)],marble);
    }
  }
  if(j===0 && !threshold || b===hall.end){
    const s=b===hall.end?b:a,y=core?16.58:23.24,diameter=Math.min(11,crown(s)-y-1);
    if(diameter>3)pane((x,y)=>local(s,x,y,-.8),0,y,diameter,diameter,room,286);
  }
  if(threshold){
    // The high rose window marks the change of chamber. The broad arch
    // below it leaves the road open even from the outside of the turn.
    const front=(x,y)=>local(a,x,y,-1.41);
    for(let i=0;i<16;i++){
      const x=-18+i*2.25,z=x+2.25;
      const arch=t=>8.3+5.8*Math.sqrt(Math.max(0,1-(t/18)**2));
      push([front(x,arch(x)),front(z,arch(z)),front(z,15.3),front(x,15.3)],marble);
      push([front(x,arch(x)-.18),front(z,arch(z)-.18),front(z,arch(z)+.21),front(x,arch(x)+.21)],gold,"metal");
    }
    const radius=Math.min(8.25,(crown(a)-17.5)*.5);
    pane((x,y)=>local(a,x,y,-1.72),0,15.7,radius*2,radius*2,room,330);
    for(const d of [-1,1])pane((x,y)=>local(a,x,y,-1.7),d*11,15.7,4.7,8.8,4+room,242);
  }
  if((j%2===0 || cross) && !threshold){
    const s=(a+b)*.5,high=crown(s),low=core?18.5:cross?16:14.3,r=cross?4.72:3.17;
    const at=(x,y,z)=>local(s,x,y,z);
    const cable=(x,z,t)=>at(x*r*t,high-1.6+(low+1.6-high)*t,z*r*t);
    const chain=(x,y)=>at(x,y,0);
    face(chain,-.114,.114,high-2,high,gold,"metal",245);
    lathe(at,[[low-.89,.13],[low,.82,gold,"metal"],[low+.8,.5,lit,"light"],[low+1.47,.2,gold,"metal"]],8,157);
    lathe(at,[[low-.32,r*.84],[low,r,gold,"metal"],[low+.38,r,lit,"light"],[low+.67,r*.97,gold,"metal"]],14,235);
    for(let i=0;i<14;i++){
      const t=i*Math.PI/7,x=Math.cos(t),z=Math.sin(t);
      if(i%2===0){
        push([cable(x-.025,z,0),cable(x-.025,z,.998),cable(x+.025,z,.998),at(.14,high-1.6,0)],gold,"metal",223);
        push([at(x*r,low,z*r),at(x*r,low+.22,z*r),at(0,low+.14,0),at(0,low,0)],gold,"metal",170);
      }
      const candle=(u,y)=>at(x*r+u,y,z*r);
      face(candle,-.114,.114,low+.57,low+1.6,ivory,"limestone",176);
      push([candle(-.195,low+1.6),candle(0,low+2.19),candle(.195,low+1.6)],"#fff2ac","light",211);
      push([candle(-.19,low-.12),candle(0,low-1.07),candle(.19,low-.12)],lit,"light",150);
    }
  }
  return sections;
}

function drawPalace(hall,start,end,core=false){
  if(hall.end<start || hall.start>end || hall.end<=hall.start)return;
  const {bays,meshes}=palacePlan(hall,core);
  const quality=simpleGraphics?1.95:mobileMode || resolutionLevel>=3?1.31:1;
  for(const bay of bays){
    if(bay.a>end+4 || bay.b<start-4)continue;
    const eye=view(bay.center),z=eye.z;
    if(z< -74 || Math.abs(eye.x)>Math.max(z,0)*width/(2*focal)+86)continue;
    if(!meshes.has(bay)){
      if(meshes.size>=18)meshes.delete(meshes.keys().next().value);
      meshes.set(bay,palaceBay(hall,bay,core));
    }
    const dist=Math.max(0,z-17)*quality;
    for(const [v,t,m,limit] of meshes.get(bay))if(dist<limit)polygon(v,t,1,m);
  }
}

// The skyline shares the course cache. Keep each terrace, its galleries
// and its descending ribs together in world space as the driver turns.
function fortressTerrace(center,radius,seed) {
  const depth=view(center).z;
  const cacheKey="keep:"+seed+":"+center.x+":"+center.y+":"+center.z+":"+radius;
  const mesh=sceneryBlock(cacheKey,()=>{
    const faces=[],n=radius>=29?12:8;
    const angle=2*Math.PI/n,phase=(hash(seed+53)%1)*angle;
    const lit=(hash(seed+14)%1)>.5?"#ffe3b4":"#adecff";
    const base=radius>=29?radius:radius*.87;
    const pin=(i,r,h)=>{
      const theta=i*angle+phase;
      return {x:center.x+radius*r*Math.cos(theta),z:center.z+radius*r*Math.sin(theta),y:center.y+h*base};
    };
    const face=(v,t,m,limit=Infinity)=>faces.push([v,t,m,limit]);
    const end=pin(0,0,-.95);
    for(let j=0;j<n;j++){
      const band=(r,y,s,h,t,m,lod)=>face([pin(j,r,y),pin(j+1,r,y),pin(j+1,s,h),pin(j,s,h)],t,m,lod);
      face([center,pin(j,1,0),pin(j+1,1,0)],"#9b9dad","limestone");
      band(1,0,.986,-.073,"#b1a9a2","limestone");
      band(.986,-.073,.924,-.092,"#bd945d","metal");
      band(.924,-.092,.91,-.217,"#484c65","metal");
      band(.91,-.217,.8,-.25,"#ac98a1","limestone");
      band(.8,-.25,.37,-.55,keepSlate[j%5],"metal");
      face([pin(j,.37,-.55),pin(j+1,.37,-.55),end],keepSlate[(j+1)%5],"metal");
      if(radius<29)continue;
      const arc=(f,y)=>pin(f,.935,y);
      face([arc(j+.09,-.195),arc(j+.91,-.195),arc(j+.91,-.143),arc(j+.5,-.104),arc(j+.09,-.143)],
        j%4===0?"#8386a2":(j%3?"#afafc6":lit),j%4===0?"metal":"light",1370);
      const fall=j%3===0?-.69:-.41;
      const tip=pin(j,.83,fall);
      face([pin(j-.074,.984,-.057),pin(j,1.002,-.19),tip],"#d8c29d","metal",1150);
      face([pin(j+.074,.984,-.057),pin(j,1.002,-.19),tip],"#837a8b","metal",1150);
      if(j%3!==0)continue;
      // Outlying pitched towers, with a two-sided inclined flying buttress.
      const h=.19+.27*(hash(seed+j*73)%1),tipTop=pin(j,.818,h+.28);
      const run=(o,d,t)=>pin(j+o,d,t);
      for(const sign of [-1,1]) {
        const l=run(.16*sign,.75,0),r=run(.16*sign,.90,0);
        const L=run(.16*sign,.75,h),R=run(.16*sign,.90,h);
        face([l,r,R,L],"#b4adac","limestone");
        face([L,R,tipTop],"#354263","metal");
        if(sign===1)face([r,run(-.16*sign,.90,0),run(-.16*sign,.90,h),R],"#958ea0","limestone");
        if(sign===1)face([R,run(-.16*sign,.90,h),tipTop],"#435579","metal");
        if(sign===-1){
          face([l,run(.16,.75,0),run(.16,.75,h),L],"#a2a1ac","limestone");
          face([L,run(.16,.75,h),tipTop],"#4b6189","metal");
        }
        face([run(.173*sign,.79,h*.21),run(.173*sign,.85,h*.21),
          run(.173*sign,.85,h*.8),run(.173*sign,.79,h*.8)],lit,"light",940);
        face([run(.13*sign,.77,h*.67),run(.04*sign,.14,h*1.02),
          run(.04*sign,.14,h*.875),run(.13*sign,.77,h*.37)],"#c8b08e","limestone",1000);
      }
    }
    return faces;
  });
  const lod=depth*(resolutionLevel>=3 || mobileMode?1.46:1);
  for(const [v,t,m,limit] of mesh)if(lod<limit)polygon(v,t,1,m);
}

// The upper belfry remains legible even where the individual windows would
// collapse to less than one pixel. Cache the ledges and lancets as a single tier.
function fortressBelfry(base,r,y,seed){
  const tier=sceneryBlock("spire:"+seed+":"+base.x+":"+base.y+":"+base.z,()=>{
    const faces=[];
    for(let j=0;j<8;j++){
      const a=j*Math.PI*.25,b=a+Math.PI*.25;
      const at=(f,h,d)=>({x:base.x+r*d*Math.cos(f),z:base.z+r*d*Math.sin(f),y:base.y+y+h});
      const pane=(f,h)=>at(a+(b-a)*f,h,1.047);
      const edge=(p,q,v,w)=>[at(a,p,v),at(b,p,v),at(b,q,w),at(a,q,w)];
      faces.push([edge(-1,1,1.025,1.26),"#c09b70","metal"],
        [edge(1,1.93,1.26,1.26),j%3?"#ffe2ac":"#a4ecff","light"],
        [edge(1.93,4,1.26,1.016),"#49506a","metal"],
        [[pane(.18,-14),pane(.82,-14),pane(.82,-5),pane(.5,-2.9),pane(.18,-5)],j%2?"#90bfde":"#e2c7a6","light"]);
    }
    return faces;
  });
  for(const [pts,t,m] of tier)polygon(pts,t,1,m);
}

function floatingIsland(center,radius,seed) {
  if(track.index===5 && !track.chapterTwo && depthRenderer && !simpleGraphics)
    return fortressTerrace(center,radius,seed);
  if(track.index===7 && !simpleGraphics && depthRenderer) {
    const count=radius>23 ? 13 : 9,deep=radius*(.81+.63*(hash(seed+11)%1));
    const top=[],shelf=[],foot=[];
    for(let i=0;i<count;i++) {
      const a=i*2*Math.PI/count;
      const extent=radius*(.85+.15*(hash(seed+i*7)%1));
      const vertex=(r,y)=>({x:center.x+r*extent*Math.cos(a),z:center.z+r*extent*Math.sin(a),y:center.y+y});
      top.push(vertex(1,0));
      shelf.push(vertex(.91+.12*(hash(seed+i*3)%1),-deep*(.13+.21*(hash(seed-i)%1))));
      foot.push(vertex(.28+.39*(hash(seed-i*5)%1),-deep*(.55+.34*(hash(seed+i*13)%1))));
    }
    const bottom={x:center.x+.15*radius,y:center.y-deep,z:center.z};
    for(let i=0;i<count;i++) {
      const j=(i+1)%count;
      polygon([center,top[i],top[j]],"#7b909f",1,"terrain");
      polygon([top[i],top[j],shelf[j],shelf[i]],"#8d819b",1,"rock");
      polygon([shelf[i],shelf[j],foot[j],foot[i]],"#58678c",1,"rock");
      polygon([foot[i],foot[j],bottom],"#343e6b",1,"rock");
    }
    return;
  }
  const ring=[];
  for(let i=0;i<9;i++) {
    const angle=i*Math.PI*2/9;
    const roughness=.83+(hash(seed+i)%1)*.17;
    ring.push({x:Math.cos(angle)*radius*roughness,z:Math.sin(angle)*radius*roughness});
  }
  const vertex=(edge,scale,y)=>({x:center.x+edge.x*scale,y:center.y+y,z:center.z+edge.z*scale});
  for(let i=0;i<ring.length;i++) {
    const a=ring[i], b=ring[(i+1)%ring.length];
    polygon([center,vertex(a,1,0),vertex(b,1,0)],i%2 ? "#668b91" : "#739995");
    polygon([vertex(a,1,0),vertex(b,1,0),vertex(b,.76,-6),vertex(a,.76,-6)],i%2 ? "#7182a0" : "#5a6e91");
    polygon([vertex(a,.76,-6),vertex(b,.76,-6),vertex(b,.32,-17),vertex(a,.32,-17)],i%2 ? "#4b5d81" : "#5b6688");
    polygon([vertex(a,.32,-17),vertex(b,.32,-17),{...center,y:center.y-22}],"#414b70");
  }
}

function fortressIslandGroup(s,side) {
  const near=point(s,side*52,-7);
  const far=point(s,side*105,-4);
  if(!clearOfRoad(near,18) || !clearOfRoad(far,22)) return;
  const gap=point(s,side*78,-5.6);
  if(!clearOfRoad(gap,16)) return;
  floatingIsland(near,18,s+side);
  floatingIsland(far,22,s+side+60);
  const stone=["#8498b4","#526587","#5b6d8f","#7486a7","#b2c0d0"];
  const trim=["#d5b38b","#89756a","#9a806c","#b89b7b","#efd8ae"];
  const light=Array(5).fill("#9eebff");
  const bridge={...gap,h:gap.h+Math.PI/2,slope:side*.057};
  solid(bridge,4.1,30,.75,stone);
  for(const edge of [-1,1]) {
    const railing={...bridge,x:bridge.x+Math.cos(bridge.h)*edge*1.8,z:bridge.z-Math.sin(bridge.h)*edge*1.8};
    solid(railing,.18,30,.16,trim,1.88);
  }
  for(let column=-12;column<=12;column+=6) {
    const pier={...bridge,x:bridge.x+Math.sin(bridge.h)*column,
      y:bridge.y+bridge.slope*column,z:bridge.z+Math.cos(bridge.h)*column,slope:0};
    solid(pier,3.9,1.25,1.2,stone,.72);
    solid(pier,2.15,1.4,1.3,stone,-1.3);
  }
  solid(near,9.4,10.2,.55,stone);
  for(const offset of [-3.6,3.6]) {
    const column=point(s,side*52+offset,-7);
    solid(column,.7,6.9,4.5,stone,.53);
  }
  solid(near,10.1,8.8,.55,trim,5);
  solid(near,8.7,7.6,.24,stone,5.54);
  solid(far,10,11,1.05,stone);
  solid(far,7.5,7.3,5.8,stone,1.02);
  solid(far,8.4,8.1,.36,trim,6.74);
  castleRound(far,[[3.62,7.07],[3.3,9.05],[4.1,9.72]],keepTrim,8);
  solid(far,5.63,5.63,.32,light,9.59,"light");
  castleRound(far,[[4.53,9.82],[2.66,11.83],[0,15.48]],keepSlate,8);
  if(depthRenderer && !simpleGraphics && view(far).z<350){
    for(const dir of [-1,1]){
      const face=far.h+(dir<0?Math.PI:0);
      castleLancet({...far,y:far.y+1.45,x:far.x+Math.sin(face)*3.68,z:far.z+Math.cos(face)*3.68},face,2.15,4.92,true);
    }
    const face=far.h-side*Math.PI*.5;
    castleLancet({...far,y:far.y+1.43,x:far.x+Math.sin(face)*3.76,z:far.z+Math.cos(face)*3.76},face,2.45,4.88,true);
  }
  if(depthRenderer && !simpleGraphics && view(near).z<275) {
    const c=Math.cos(near.h),sn=Math.sin(near.h);
    const at=(x,y,z)=>({x:near.x+x*c+z*sn,y:near.y+y,z:near.z-x*sn+z*c,h:near.h});
    for(const dz of [-8.1,8.1]) {
      const foot=at(side*5.7,-.38,dz);
      solid(foot,5.3,5.3,1.6,keepTrim);
      const base={...foot,y:foot.y+1.5};
      castleTower(base,2.28,dz<0 ? 7.3 : 9.6,5.4,false);
      castleLancet(at(side*3.54,4.2,dz),near.h-side*Math.PI/2,1.15,3.1,true);
    }
    const peak=at(0,10.6,0);
    const eaves=[at(-5.1,5.78,-4.45),at(5.1,5.78,-4.45),at(5.1,5.78,4.45),at(-5.1,5.78,4.45)];
    for(let i=0;i<4;i++) polygon([eaves[i],eaves[(i+1)%4],peak],keepSlate[i],1,"metal");
    for(const z of [-2.15,0,2.15]) castleLancet(at(-side*3.96,1.26,z),near.h-side*Math.PI/2,1.34,2.91,z!==0);
  }
  for(const offset of [-11,11]) {
    const beacon=point(s,side*105+offset,-4);
    solid(beacon,2.5,2.5,1.65,stone);
    solid(beacon,.46,.46,5.1,stone,1.62);
    solid(beacon,1.1,1.1,.42,light,6.6);
  }
}

function castleGate(distance) {
  const stone=["#7385a7","#485976","#53647f","#8b9bbb","#a6b7d0"];
  const gilt=["#bb9a68","#826447","#977953","#e2c59a","#ffe3b3"];
  const aperture=roadHalfWidth+1.4,crown=13.35;
  // A gate is rigid even on the short circuit where it crosses a hairpin.
  const p=point(distance),c=Math.cos(p.h),s=Math.sin(p.h);
  const at=(x,y,z)=>({x:p.x+c*x+s*z,y:p.y+y,z:p.z-s*x+c*z,h:p.h});
  const front=(x,y)=>at(x,y,-2.94);
  const emit=(v,t,m)=>polygon(v,t,1,m);
  const exit=track.halls.some(h=>h.end===distance);
  for(const side of [-1,1]) {
    const x=side*(aperture+5.1);
    const turret=at(x,0,0);
    solid(turret,10,10.5,31,stone,-1.1);
    solid(turret,11,11.5,1.25,gilt,25);
    for(const z of [-3.7,0,3.7])solid(at(x,0,z),10,1.7,2.8,stone,29.9);
    solid(at(x,0,-5.42),5.42,.35,.26,gilt,23.7,"metal");
    palacePane(emit,"#62539a",(x,y)=>at(x,y,-5.63),x,11.24,4.8,12.5,exit?9:8);
  }
  solid(p,2*aperture+5,5.6,9.3,stone,crown);
  solid(p,2*aperture+8,6.4,.85,gilt,crown+8.85);
  solid(p,2*aperture+2,5.88,.34,gilt,crown+.26,"metal");
  palacePane(emit,"#dbb688",front,0,14.23,7.64,7.64,exit?2:0);
  for(const side of [-1,1]){
    for(const y of [16.98,18.99])solid(at(side*10.33,0,-2.87),12.5,.22,.13,gilt,y,"metal");
    for(const x of [6,10,14]){
      const f=(dx,y)=>at(side*x+dx,y,-3.06);
      polygon([f(-.82,18),f(0,15.98),f(.82,18),f(0,20.02)],"#cb9b61",1,"metal");
      polygon([f(-.39,18),f(0,16.58),f(.39,18),f(0,19.42)],exit?"#ffc287":"#bde7ff",1,"light");
    }
  }
  const arch=x=>8+5.36*Math.sqrt(Math.max(0,1-(x/aperture)**2));
  for(let i=0;i<14;i++) {
    const left=-aperture+i*aperture/7;
    const right=left+aperture/7;
    for(const face of [-1,1]) {
      const front=(x,y)=>at(x,y,face*2.81);
      polygon([front(left,arch(left)),front(right,arch(right)),
        front(right,crown+.22),front(left,crown+.22)],i%2 ? "#a9957c" : "#c7ae8b");
    }
    polygon([at(left,arch(left),-2.81),at(right,arch(right),-2.81),
      at(right,arch(right),2.81),at(left,arch(left),2.81)],"#695671",1,"limestone");
  }
}

function fortressSkyline(s) {
  const interval=280;
  const first=Math.max(80,Math.floor((s-540)/interval)*interval+80);
  for(let station=first;station<Math.min(track.length,s+1650);station+=interval) {
    for(const side of [-1,1]) {
      const seed=station+side*23;
      const high=landscapeBand(station,side,440,34);
      const anchor=point(station+(hash(seed+13)%1-.5)*160,side*(215+hash(seed)%1*352),-103+high*159+hash(seed+3)%1*27,0);
      const depth=view(anchor);
      if(depth.z<35 || depth.z>1480 || Math.abs(depth.x)>(depth.z+110)*width/(2*focal)+110 || !clearOfRoad(anchor,82)) continue;
      floatingIsland(anchor,58+high*19,seed);
      const offset=(right,forward=0)=>({...anchor,h:0,x:anchor.x+right,z:anchor.z+forward});
      const trunk=offset(-11,3),bay=offset(20,-13),belfry=offset(-33,10);
      const spire=75+high*34+(hash(seed+91)%1)*18;
      if(depthRenderer && depth.z>810) {
        // Preserve the same silhouette at distance without drawing every mullion.
        solid(trunk,48,40,22+high*13,keepStone);
        castleRound(trunk,[[28,22+high*13],[0,36+high*18]],keepSlate,6);
        for(const [p,h,r] of [[bay,31+hash(seed)%1*19+high*36,19+high*14],[belfry,35+high*22,20+high*11]]) {
          castleRound(p,[[9,0],[8,h]],keepStone,6);
          castleRound(p,[[10,h],[0,h+r]],keepSlate,6);
        }
      } else {
        castleHall(trunk,48,40,22+high*13,14+high*5);
        castleTower(bay,8.7,31+hash(seed)%1*19+high*36,19+high*14,false);
        castleTower(belfry,8.2,35+high*22,20+high*11,false);
      }
      if(!simpleGraphics) {
        const summit=offset(9,17);
        castleRound(summit,[[12,0],[12,44],[8,51],[8,spire],[11,spire+4]],keepStone,8);
        castleRound(summit,[[12,spire+4],[6,spire+21],[.25,spire+41+high*10]],keepSlate,8);
        if(depthRenderer && depth.z<1310){
          fortressBelfry(summit,8,spire-7,seed);
          if(depth.z<825){
            fortressBelfry(summit,12,39,seed+1);
            fortressBelfry(bay,8.7,25+hash(seed)%1*19+high*36,seed+2);
            fortressBelfry(belfry,8.2,29+high*22,seed+3);
          }
        }
        if(depth.z>875)continue;
        solid(summit,.62,.62,9,keepTrim,spire+40+high*10,"metal");
        for(const direction of [-1,1]) {
          const wing=offset(direction*26,-24);
          solid(wing,14,11,22,keepStone);
          solid(wing,15,12,.89,keepTrim,21.7);
          castleRound(wing,[[9.1,22.48],[6.7,27],[0,36+high*6]],keepSlate,8);
          castleLancet({...wing,y:wing.y+5,z:wing.z-5.52},Math.PI,5.6,12,true);
        }
      }
    }
  }
}

function fortressArchitecture(s) {
  const wall=["#7285a9","#465b7f","#586986","#5b7195","#98a9bd"];
  const gold=["#d4b687","#967a63","#8c765e","#b79975","#f4dfb8"];
  const glow=Array(5).fill("#9aeaff");
  if(track.halls.some(h=>s>=h.start && s<=h.end))return;
  for(const side of [-1,1]) {
    if(s%48===0) {
      roadsideSolid(point(s,side*(roadHalfWidth+2.5)),.43,.43,2.16,wall);
      roadsideSolid(point(s,side*(roadHalfWidth+2.5)),.82,.79,.24,glow,2.14);
    }
    if(depthRenderer && !simpleGraphics) {
      const lamp=point(s+12,side*17.44);
      if(view(lamp).z<175 && clearOfRoad(lamp,1.06)) {
        solid(lamp,1.04,1.12,.59,keepStone);
        solid(lamp,.73,.77,1.45,keepTrim,.5);
        solid(lamp,.88,.94,.19,gold,1.93,"metal");
        solid(lamp,.56,.58,.78,glow,2.12,"light");
        solid(lamp,.82,.84,.16,gold,2.89,"metal");
        castleRound(lamp,[[.61,3.04],[0,3.94]],keepSlate,6);
      }
    }
    if(s%288===(side<0?72:216)) fortressIslandGroup(s,side);
  }
  if(s%48===0 && clearOfRoad(point(s),15.6,s)) {
    solid(point(s),31.2,3.4,1.2,wall,-4);
    solid(point(s),12,1.2,.45,glow,-4.35);
  }
}

function sceneryAccent(s,side) {
  if(track.index===5 || track.index===7 || s%48!==24) return;
  const offset=side*19.5;
  const p=terrainPoint(s,offset);
  if(!clearOfRoad(p,2.9) || nearSceneryPlot(p,3.3,true)) return;
  const colors=[
    ["#64777e","#384d58","#3b4c5a","#56737a","#95b7b4"],
    ["#937359","#5a5944","#69604c","#807256","#c7ac76"],
    ["#596d7e","#365c68","#435c6a","#5b7d7d","#a5e6d4"],
    ["#b78261","#774c43","#77453d","#ab7656","#dca582"],
    ["#7b72a6","#443f6d","#45406b","#625d90","#a0bcdb"]
  ][track.index];
  solid(p,4.6,2.45,1.35,colors,-1);
  const bright=["#72c9b7","#f7d678","#ff9da0","#e6b576","#8edcff"][track.index];
  for(let i=0;i<3;i++) {
    const marker={...terrainPoint(s+(i-1)*.66,offset+(i-1)*1.29),h:p.h};
    const height=track.index===2 ? 1.65+i*.63 : track.index===4 ? 1.35+i*.34 : .8+i*.36;
    solid(marker,.31,.4,height+.35,colors,-.35);
    solid(marker,.62,.7,.33,Array(5).fill(bright),height-.08);
  }
}

function launchFacility(sight,paint) {
    const concrete=paint("#727a87","#495563","#abb0b4");
    const rocket=paint("#e9e8e1","#a1abae","#ffffff");
    const launchpad=sight(42,68,-3);
    solid(launchpad,38,38,31,concrete,-28);
    solid(launchpad,9.5,9.5,43,rocket,3);
    solid(launchpad,6.8,6.8,10,rocket,46);
    const tip=sight(42,68,67);
    for(let i=0;i<4;i++) {
      const corners=[[-3.4,-3.4],[3.4,-3.4],[3.4,3.4],[-3.4,3.4]];
      const [x,z]=corners[i], [nx,nz]=corners[(i+1)%4];
      polygon([sight(42+x,68+z,53),sight(42+nx,68+nz,53),tip],rocket[i]);
    }
    for(const side of [-1,1]) {
      const booster=sight(42+side*7,68,-3);
      solid(booster,3.3,3.7,23,paint("#d58c53","#9a6351","#ffc99b"),3);
      solid(booster,2.5,2.5,6,rocket,26);
    }
    const tower=sight(62,68,-3);
    solid(tower,5,6,51,paint("#b27d62","#795953","#d6a080"));
    for(let deck=11;deck<=43;deck+=8) {
      solid(tower,8.3,9,.75,concrete,deck);
      solid(sight(54,68,-3),12.5,2.7,.85,concrete,deck+.2);
    }
    for(const [x,z] of [[-38,55],[-54,83],[28,122]]) {
      solid(sight(x,z,-3),17,19,36,concrete,-28);
      solid(sight(x,z,-3),18,20,.9,paint("#876654","#574e47","#b28666"),8);
    }
}

function launchBackdrop(s,orbit) {
  const origin=point(55);
  if(s<650) {
    const sight=(right,forward,y)=>({x:origin.x+right,z:origin.z+forward,y:origin.y+y,h:0});
    launchFacility(sight,(front,shade,top)=>[front,shade,shade,front,top]);
  }
  if(s<track.ascentStart-210) return;
  const top=point(track.length);
  const r=Math.cos(top.h), f=Math.sin(top.h);
  const position=(right,forward,y)=>({x:top.x+r*right+f*forward,z:top.z-f*right+r*forward,y});
  if(orbit<.16) return;
  for(let i=0;i<138;i++) {
    const right=((hash(i+517)%1)-.5)*2750;
    const p=position(right,950+(hash(i+632)%1)*800,390+(hash(i+930)%1)*1060);
    const radius=i%9===0 ? 2.7 : 1.25;
    polygon([{...p,x:p.x-radius},{...p,y:p.y+radius},{...p,x:p.x+radius},{...p,y:p.y-radius}],
      i%7===0 ? "#f6e4ff" : "#c8d9ff",clamp((orbit-.16)*1.35,0,1));
  }
  const planet=position(534,1320,665);
  worldSphere(planet,[290,275,290],24,(x,y,z,row,segment)=>{
    const shade=clamp(.45+(-x*.58+y*.41-z*.24)*.61,0,1);
    const land=Math.sin(segment*1.27+row*.67)+Math.sin(row*1.42-segment*.39)>1.15;
    const colors=land ? ["#3d646e","#528987","#78aba4","#a9cdba"] : ["#273e80","#365fa0","#529ac9","#9ccbea"];
    return colors[Math.min(3,Math.floor(shade*4))];
  },sceneTime*.035);
}

function spaceportDistricts(distance) {
  const interval=240;
  const first=Math.max(78,Math.floor((distance-145)/interval)*interval+78);
  const steel=["#546b87","#35475e","#43546c","#617895","#91a8b9"];
  const panels=["#23374b","#1d2939","#26344b","#31475c","#4e657b"];
  const blue=Array(5).fill("#84ddfb");
  // Place the high gantries separately from the lower tracking stations.
  const firstPad=Math.max(0,Math.floor((distance-430)/328));
  for(let slot=firstPad;slot*328<Math.min(distance+1490,track.ascentStart-220);slot++) {
    const side=slot%2 ? -1 : 1;
    const station=slot*328+193+67*(hash(slot*31)%1);
    const anchor=point(station,side*(124+96*(hash(slot*19)%1)));
    anchor.y=landSurface;
    const eye=view(anchor);
    if(eye.z<-70 || eye.z>1500 || Math.abs(eye.x)>(eye.z+158)*width/(2*focal)+109 || !clearOfRoad(anchor,68)) continue;
    const c=Math.cos(anchor.h),sn=Math.sin(anchor.h);
    const pos=(x,z=0,y=0)=>({x:anchor.x+c*x+sn*z,z:anchor.z-sn*x+c*z,y:anchor.y+y,h:anchor.h});
    const height=95+66*(hash(slot*83)%1);
    const near=eye.z<635 && !simpleGraphics;
    const rust=["#be7a54","#824739","#624136","#91523d","#e2a37e"];
    const ivory=["#ddd8c9","#99a1a8","#93949c","#bcbfbc","#fff5dd"];
    const beacon=Array(5).fill("#ff995c");
    solid(anchor,86,75,11,steel,-3,"metal");
    solid(anchor,80,70,1.6,panels,8,"metal");
    // An open four-post gantry keeps the sky visible between the decks.
    for(const x of [-30,-9]) for(const z of [-10,10]) {
      solid(pos(x,z),2.9,2.9,height,rust,9,"metal");
      solid(pos(x,z),3.1,3.1,1.8,beacon,height+9,"light");
    }
    const floors=near ? 8 : 4;
    for(let j=0;j<=floors;j++) {
      const y=9+j*height/floors;
      solid(pos(-19.5),26,24,1.6,steel,y,"metal");
      if(j===floors) continue;
      if(j%2===0) solid(pos(-2),14,5,1.18,rust,y+1,"metal");
      if(!near) continue;
      for(const z of [-10,10]) {
        const from=j%2===0 ? -30 : -9;
        const to=-39-from;
        polygon([pos(from,z,y),pos(from,z,y+1.8),pos(to,z,y+height/floors+1.8),pos(to,z,y+height/floors)],"#b58266",1,"metal");
      }
    }
    const body=pos(14,0,9);
    const radius=9.8;
    const high=height*.95;
    const sections=near ? 14 : 8;
    const shell=(i,y,r)=>pos(14+Math.sin(i*Math.PI*2/sections)*r,Math.cos(i*Math.PI*2/sections)*r,9+y);
    const rings=[[0,radius],[high*.66,radius],[high*.76,7.2],[high*.98,7.2],[high*1.09,5],[high*1.19,.1]];
    for(let i=0;i<sections;i++) {
      for(let j=1;j<rings.length;j++) {
        const lo=rings[j-1],hi=rings[j];
        polygon([shell(i,...lo),shell(i+1,...lo),shell(i+1,...hi),shell(i,...hi)],
          j===2 ? "#788190" : ivory[Math.floor(i*4/sections)],1,"metal");
      }
      if(near) for(const y of [.12,.59,.86]) {
        const r=y<.66 ? radius+.07 : 7.27;
        polygon([shell(i,high*y,r),shell(i+1,high*y,r),shell(i+1,high*y+1.42,r),shell(i,high*y+1.42,r)],"#53586b",1,"metal");
      }
    }
    solid(body,24,24,5,steel,0,"metal");
    if(near) {
      const control=pos(11,-25,9.5);
      glazedTower(control,34,13,21,slot+73,"#acaea8","#ffdcac");
      solid(control,37,16,1.6,ivory,21,"metal");
      solid(control,.56,.56,14,steel,22,"metal");
    }
  }
  for (let station=first;station<Math.min(distance+590,track.ascentStart-115);station+=interval) {
    const slot=Math.round((station-78)/interval);
    const side=hash(slot*13)%1>.5 ? 1 : -1;
    const anchor=point(station+75*(hash(slot+6)%1-.5),side*(77+34*(hash(slot+16)%1)));
    anchor.h+=(hash(slot+15)%1-.5)*.47;
    anchor.y=landSurface;
    if(view(anchor).z<0 || !clearOfRoad(anchor,35)) continue;
    solid(anchor,54,38,3.1,steel);
    solid(anchor,49,33,15,panels,3.1,"metal");
    solid(anchor,54,39,2.4,steel,17.5,"metal");
    const at=(x,z)=>({...anchor,x:anchor.x+Math.cos(anchor.h)*x+Math.sin(anchor.h)*z,
      z:anchor.z-Math.sin(anchor.h)*x+Math.cos(anchor.h)*z});
    const facade=at(-side*24.58,0);
    solid(facade,.24,27,1,blue,13.2,"light");
    for(const bay of [-10,0,10]) {
      const door=at(-side*24.7,bay);
      solid(door,.36,8,7.7,steel,3.1,"metal");
      solid(door,.43,6.3,.37,blue,9.4,"light");
    }
    const mast=at(side*12,9);
    solid(mast,3,3,12,steel,19.8,"metal");
    const dish={...mast,y:mast.y+33};
    const heading=sceneTime*.49+slot;
    const rim=(step,radius)=> {
      const angle=step/16*Math.PI*2;
      return {x:dish.x+Math.cos(heading)*Math.cos(angle)*radius,
        z:dish.z-Math.sin(heading)*Math.cos(angle)*radius,
        y:dish.y+Math.sin(angle)*radius*.65};
    };
    const bowl={x:dish.x-Math.sin(heading)*3.1,y:dish.y,z:dish.z-Math.cos(heading)*3.1};
    for(let segment=0;segment<16;segment++) {
      const a=rim(segment,8), b=rim(segment+1,8);
      polygon([bowl,a,b],steel[segment%4],1,"metal");
      polygon([a,b,rim(segment+1,7.6),rim(segment,7.6)],"#b0edff",.85,"light");
    }
  }
}

function launchTrackside(s) {
  const metal=["#798ba2","#465472","#526583","#637795","#a9bbc8"];
  const stripe=["#e1b477","#9a755c","#806858","#b38d65","#ffe3a5"];
  const glow=Array(5).fill("#b0ecff");
  for(const side of [-1,1]) {
    if(s<track.ascentStart) {
      const p=point(s,side*20);
      roadsideSolid(p,1,1.2,5,metal,-1.8);
      roadsideSolid(p,1.75,1.4,.3,stripe,3.14);
      if(!run?.memory) {
        const lane=side*(roadHalfWidth-.55);
        strip(s,s+4,lane-.10,lane+.10,"#82deff",.05);
      }
      if(s%96===0) {
        const tank=terrainPoint(s,side*37);
        if(clearOfRoad(tank,10)) {
          solid(tank,15,12,25,metal,-15);
          solid(tank,14,10,.8,stripe,9.8);
          solid(tank,9,7,2.8,metal,10.55);
          if(depthRenderer && !simpleGraphics && view(tank).z<205) {
            for(const band of [2.2,6.8,8.93]) {
              solid(tank,15.3,12.3,.19,metal,band,"metal");
            }
            for(let i=-3;i<=3;i++) {
              const casing={x:tank.x+Math.cos(tank.h)*i*1.89-Math.sin(tank.h)*6.06,
                z:tank.z-Math.sin(tank.h)*i*1.89-Math.cos(tank.h)*6.06,y:tank.y,h:tank.h};
              solid(casing,.26,.32,12.2,metal,-2.3,"metal");
              solid(casing,.42,.44,.18,i%2===0 ? glow : stripe,9.7,"light");
            }
          }
        }
      }
    } else {
      const p=point(s,side*(roadHalfWidth+2.3));
      roadsideSolid(p,.35,.38,4.8,metal,-1.5);
      roadsideSolid(p,1.1,.55,.26,glow,3.12);
      if(s%48===0) {
        const bottom=point(s,side*12,-5);
        solid(bottom,2.7,3.2,5.2,metal,-3);
        solid(bottom,3.2,3.7,.55,glow,-3.36);
      }
    }
  }
  if(s>=track.ascentStart && s%48===0) solid(point(s),30,3.3,1.35,metal,-5.5);
}

function fortressCenter() {
  const entrance=point(0);
  return {x:entrance.x+170,y:entrance.y+122,z:entrance.z+970};
}

const keepStone=["#b4aca3","#777785","#898794","#a29ba0","#c1b7ae"];
const keepTrim=["#c5b9a9","#8d8591","#9c93a0","#b1a5a1","#d2c4ad"];
const keepSlate=["#424d65","#29394f","#37445f","#505974","#626882"];

function castleRound(center,levels,colors,sides=12) {
  const material=colors===keepStone || colors===keepTrim ? "limestone" : colors===keepSlate ? "metal" : "rock";
  const step=Math.PI*2/sides;
  const cs=Math.cos(step),sn=Math.sin(step);
  let previous;
  for(const [radius,height] of levels) {
    let x=radius,z=0;
    const ring=[];
    for(let i=0;i<sides;i++) {
      ring.push({x:center.x+x,z:center.z+z,y:center.y+height});
      const nx=x*cs-z*sn;
      z=x*sn+z*cs;
      x=nx;
    }
    if(previous) for(let i=0;i<sides;i++) {
      const j=(i+1)%sides;
      const face=radius===0 ? [previous[i],previous[j],ring[i]] :
        [previous[i],previous[j],ring[j],ring[i]];
      polygon(face,colors[Math.floor(i*colors.length/sides)],1,material);
    }
    previous=ring;
  }
}

function castleLancet(center,facing,width,height,lit) {
  const cs=Math.cos(facing),sn=Math.sin(facing);
  if(depthRenderer && (camera.x-center.x)*sn+(camera.z-center.z)*cs<-width) return;
  const at=(x,y,out)=>({x:center.x+cs*x+sn*out,z:center.z-sn*x+cs*out,y:center.y+y});
  const outline=(w,h,out)=>[at(-w/2,0,out),at(w/2,0,out),at(w/2,h*.66,out),
    at(w*.29,h*.86,out),at(0,h,out),at(-w*.29,h*.86,out),at(-w/2,h*.66,out)];
  const frame=outline(width*1.34,height*1.09,.16);
  const opening=outline(width,height,.42);
  for(let i=0;i<frame.length;i++) {
    const j=(i+1)%frame.length;
    polygon([frame[i],frame[j],opening[j],opening[i]],keepTrim[i%keepTrim.length],1,"limestone");
  }
  polygon(opening,"#252d43");
  if(lit) {
    for(const side of [-1,1]) polygon([at(side*width*.06,height*.1,.48),at(side*width*.39,height*.1,.48),
      at(side*width*.39,height*.59,.48),at(side*width*.07,height*.84,.48)],
      side===1 ? "#ebbd83" : "#a7889c",1,"light");
  }
  if(depthRenderer && !simpleGraphics && view(center).z<width*115) {
    if(lit && view(center).z<width*47) {
      // Glazing bars, an inset diamond and a gilt head on close lancets.
      for(const y of [.26,.405,.62]) {
        const span=width*(y>.60?.34:.398);
        polygon([at(-span,height*y,.509),at(span,height*y,.509),at(span,height*(y+.015),.509),
          at(-span,height*(y+.015),.509)],"#6d5b55",1,"metal");
      }
      polygon([at(-width*.107,height*.83,.547),at(0,height*.755,.547),
        at(width*.107,height*.83,.547),at(0,height*.922,.547)],"#ffdca3",1,"light");
    }
    const sill={...at(0,-height*.038,.34),h:facing};
    solid(sill,width*1.52,.92,height*.073,keepTrim);
    polygon([at(-width*.46,height*.51,.51),at(width*.46,height*.51,.51),
      at(width*.46,height*.548,.51),at(-width*.46,height*.548,.51)],"#86756b",1,"metal");
    polygon([at(-width*.043,0,.53),at(width*.043,0,.53),at(width*.043,height*.9,.53),
      at(-width*.043,height*.9,.53)],"#b4a79a",1,"limestone");
  }
}

function castleTower(center,radius,height,spire,detail=true) {
  const depth=view(center).z;
  const detailed=depthRenderer && !simpleGraphics && depth<radius*88;
  const sides=detail || detailed ? 12 : 8;
  const unit=Math.min(1,height/22,spire/13);
  castleRound(center,[[radius*1.14,0],[radius*1.14,4*unit],[radius,8*unit],[radius*.92,height-5*unit],
    [radius*1.08,height-3*unit],[radius*1.08,height],[radius*.91,height+1.3*unit]],keepStone,sides);
  castleRound(center,[[radius*1.13,height+.4*unit],[radius*.92,height+spire*.23],
    [radius*.51,height+spire*.67],[radius*.15,height+spire*.94],[0,height+spire]],keepSlate,sides);
  if(detailed) {
    castleRound(center,[[radius*.97,height-4.7*unit],[radius*1.14,height-3.2*unit],
      [radius*1.14,height-2.3*unit],[radius*1.05,height-2*unit]],keepTrim,sides);
    if(detail && radius>9) {
      for(let i=0;i<4;i++) {
        const theta=i*Math.PI*.5+.7854;
        const turret={x:center.x+radius*.93*Math.cos(theta),z:center.z+radius*.93*Math.sin(theta),
          y:center.y+height-6*unit};
        castleRound(turret,[[radius*.16,0],[radius*.21,5*unit],[radius*.21,spire*.14+5*unit]],keepStone,6);
        castleRound(turret,[[radius*.24,spire*.14+5*unit],[0,spire*.46+5*unit]],keepSlate,6);
      }
    }
  }
  const finial={...center,h:0};
  solid(finial,.7*unit,.7*unit,4.5*unit,keepTrim,height+spire-unit,"metal");
  if(!detail) return;
  for(let side=0;side<4;side++) {
    const angle=side*Math.PI/2;
    for(let floor=height-16;floor>9;floor-=17) {
      const reach=radius*(1-.08*floor/height);
      castleLancet({x:center.x+Math.sin(angle)*reach,z:center.z+Math.cos(angle)*reach,
        y:center.y+floor},angle,radius*.31,8.2,(side+floor)%3!==0);
    }
  }
}

function castleHall(center,width,length,height,rise) {
  solid(center,width,length,height,keepStone);
  solid(center,width+3,length+3,2.1,keepTrim,height-1);
  const roof=(x,y,z)=>({x:center.x+x,y:center.y+y,z:center.z+z});
  const ridgeA=roof(0,height+rise,-length*.5);
  const ridgeB=roof(0,height+rise,length*.5);
  if(depthRenderer && !simpleGraphics && view(center).z<width*13) {
    solid(center,width+1.5,length+1.5,.9,keepTrim,height*.19);
    solid(center,width+2.4,length+2.4,.76,keepTrim,height-3.1);
    solid(center,1.6,length+1.6,1.3,keepTrim,height+rise-.29,"metal");
  }
  for(const side of [-1,1]) {
    polygon([roof(side*(width/2+2),height,-length/2),roof(side*(width/2+2),height,length/2),
      ridgeB,ridgeA],keepSlate[side<0 ? 1 : 3],1,"metal");
    const wallZ=side*(length/2+.08);
    polygon([roof(-width/2,height,wallZ),roof(width/2,height,wallZ),roof(0,height+rise,wallZ)],keepStone[2],1,"limestone");
    if(depthRenderer && !simpleGraphics && view(center).z<width*13) {
      for(const x of [-1,0,1]) castleLancet(roof(x*width*.105,height+rise*.14,wallZ),
        side<0 ? Math.PI : 0,width*.054,rise*(x===0 ? .58 : .4),x===0);
    }
    const count=Math.max(2,Math.floor(width/21));
    for(let bay=0;bay<count;bay++) {
      const x=(bay-(count-1)/2)*width/count;
      castleLancet(roof(x,height*.3,wallZ),side<0 ? Math.PI : 0,Math.min(width/count*.48,8),height*.49,bay%4!==1);
      solid({...roof(x+width/count*.43,0,wallZ),h:0},2,3.6,height*.88,keepStone);
    }
    const longBays=Math.max(2,Math.floor(length/23));
    for(let bay=0;bay<longBays;bay++) {
      const z=(bay-(longBays-1)/2)*length/longBays;
      const wallX=side*(width/2+.08);
      castleLancet(roof(wallX,height*.3,z),side*Math.PI/2,6.3,height*.47,bay%3!==1);
      solid({...roof(wallX,0,z+length/longBays*.4),h:0},4.8,2.1,height*.96,keepStone);
    }
  }
}

function cloudKeep(reveal=1,center=fortressCenter()) {
  const at=(x,z,y=0)=>({x:center.x+x,z:center.z+z-(1-reveal)*360,
    y:center.y+y+(1-reveal)*700,h:0});
  const island=at(0,0);
  const eye=view(island);
  if(eye.z < -355 || Math.abs(eye.x)>(eye.z+515)*width/(2*focal)+380) return;
  const cliff=["#51596c","#4e5268","#626577","#545b6c","#777588"];
  castleRound(island,[[0,-132],[74,-113],[135,-96],[155,-68],[208,-58],[198,-38],
    [239,-25],[225,-7],[211,2],[0,2]],cliff,15);
  // Concentric gallery lights and structural ribs follow the floating citadel.
  for(const [radius,y] of [[233,-19],[205,-51],[143,-88]]) {
    const ring=(angle,r,level)=>at(Math.cos(angle)*r,Math.sin(angle)*r,level);
    for(let j=0;j<32;j++) {
      const angle=j*Math.PI/16, end=angle+Math.PI/16;
      const a=ring(angle,radius+5,y), b=ring(end,radius+5,y);
      const jamb=angle+.018,revealEnd=end-.018;
      polygon([ring(jamb,radius+5,y),ring(revealEnd,radius+5,y),
        ring(revealEnd,radius+5,y+1.75),ring(jamb,radius+5,y+1.75)],
        j%4===0 ? "#ffe4af" : "#a9d0de",1,"light");
      polygon([a,b,ring(end,radius+1,y-7),ring(angle,radius+1,y-7)],"#37435e",1,"metal");
      if(!simpleGraphics && eye.z<1280 && (camera.x-island.x)*Math.cos(angle)+(camera.z-island.z)*Math.sin(angle)>-60) {
        polygon([ring(angle,radius+5,y+2),ring(end,radius+5,y+2),
          ring(end,radius+8,y+4.8),ring(angle,radius+8,y+4.8)],keepTrim[j%5],1,"limestone");
        if(y===-19) {
          const rb=ring(angle,radius+7,y-3);
          rb.h=-angle;
          solid(rb,6,4,14,keepStone);
          const foot=ring(angle,151,-96),knee=ring(angle,213,-57);
          for(const lateral of [-.021,.021]) {
            polygon([rb,ring(angle+lateral,244,y-3),ring(angle+lateral,213,-57),knee],
              lateral<0?"#7d7880":"#afa598",1,"limestone");
            polygon([knee,ring(angle+lateral,213,-57),ring(angle+lateral,151,-96),foot],
              lateral<0?"#5e6570":"#8e8890",1,"limestone");
          }
        }
      }
      if(j%2===0) {
        const pier=ring(angle,radius+3,y-10);
        pier.h=-angle;
        solid(pier,9,6,19,keepTrim,0,"metal");
      }
    }
  }
  solid(at(0,0,1),258,188,12,keepStone);
  solid(at(0,0,11),264,192,4,keepTrim);
  if(!simpleGraphics) {
    // The entire perimeter shares the keep's reveal and collapse coordinates.
    const near=eye.z<1060;
    // The crossing lantern rises from the nave, with pinnacles abutting the drum.
    const lantern=at(-10,42,146);
    castleRound(lantern,[[24,0],[22,23],[26,27],[22,32],[20,67],[25,71],[23,76]],keepStone,12);
    castleRound(lantern,[[25,76],[17,96],[9,114],[4.2,137],[0,160]],keepSlate,12);
    castleRound(lantern,[[24,70],[26,72],[26,74],[23,75]],keepTrim,12);
    solid(lantern,1.55,1.55,14,keepTrim,153,"metal");
    for(let i=0;i<8;i++) {
      const f=i*Math.PI/4,dx=Math.sin(f),dz=Math.cos(f);
      const pinnacle=at(-10+dx*22,42+dz*22,166);
      castleRound(pinnacle,[[4.1,0],[3.5,49],[4.6,54],[4.6,57]],keepStone,6);
      castleRound(pinnacle,[[5.1,57],[0,82]],keepSlate,6);
      if(near) castleLancet(at(-10+Math.sin(f+.3927)*21.1,42+Math.cos(f+.3927)*21.1,182),f+.3927,7,24,true);
    }
    for(let i=0;i<16;i++) {
      const angle=Math.PI*i/8, c=Math.cos(angle),sn=Math.sin(angle);
      const along=(r,delta=0,y=2)=>({...at(sn*r+c*delta,c*r-sn*delta,y),h:angle});
      const span=along(163);
      const tower=along(166,-32.4);
      solid(span,65.2,11,13,keepStone);
      solid(span,65.5,12.6,1.45,keepTrim,12.9);
      solid(span,65.5,12.7,.46,Array(5).fill("#f5ce99"),14.29,"light");
      const wall=along(169);
      const h=i%4===0 ? 45 : 22+(i%3)*6;
      castleRound(tower,[[8.3,0],[7,h-4],[8.7,h],[8.7,h+1]],keepStone,7);
      castleRound(tower,[[9,h+1],[4,h+12],[0,h+22]],keepSlate,7);
      if(!near || view(wall).z>view(island).z+8) continue;
      for(let bay=-2;bay<=2;bay++) {
        const pier=along(169,bay*10.5-4.6);
        solid(pier,1.35,2.7,14.8,keepTrim);
        castleLancet(along(169,bay*10.5,4),angle,4.7,9,(i+bay)%3!==0);
      }
    }
    // Twin stepped belfries rise behind the roof of the great hall.
    for(const side of [-1,1]) {
      const apex=at(side*67,61,15);
      const top=side>0 ? 154 : 129;
      castleRound(apex,[[19,0],[17,78],[16,top-21],[21,top-17],[20,top-13],[14,top]],keepStone,10);
      castleRound(apex,[[17,top],[12,top+23],[4,top+54],[0,top+79]],keepSlate,10);
      solid(apex,1.4,1.4,13,keepTrim,top+74,"metal");
      for(let sideFace=0;sideFace<5;sideFace++) {
        const f=sideFace*Math.PI*.4;
        castleLancet(at(side*67+Math.sin(f)*16.33,61+Math.cos(f)*16.33,top-28),f,6.4,19,true);
      }
    }
  }

  castleHall(at(-40,15,15),114,130,53,36);
  castleHall(at(54,35,15),61,103,65,34);
  castleHall(at(0,-57,15),127,50,31,23);
  castleTower(at(-10,42,67),23,81,simpleGraphics ? 64 : 1.2);
  castleTower(at(63,28,74),14,49,47);
  castleTower(at(-63,40,63),13,43,51);
  for(const [x,z,r,h,spire] of [[-112,-75,19,85,46],[112,-74,17,73,42],
    [-118,74,18,76,36],[103,80,21,94,48],[-47,-84,10,54,32],[47,-84,10,58,39]]) {
    castleTower(at(x,z,12),r,h,spire);
  }
  castleLancet(at(0,-82.1,16),Math.PI,17,26,false);
  for(const side of [-1,1]) {
    if(!simpleGraphics && eye.z<1240) {
      // Hollow flying buttresses transfer the side chapel load to stepped piers.
      for(const x of [23,53,82]) {
        const p=at(side*x,-109,14);
        solid(p,5.5,9.8,20,keepStone);
        solid(p,7.4,11,1.8,keepTrim,19);
        castleRound(p,[[3.5,20],[2.7,32],[0,43]],keepSlate,6);
        const v=(t,edge,lip)=>at(side*x+edge,-108+30*t,27+Math.sqrt(t)*18+lip);
        for(let k=0;k<5;k++){
          const a=k*.2,b=a+.2;
          for(const edge of [-1.9,1.9])polygon([v(a,edge,0),v(a,edge,5),v(b,edge,5),v(b,edge,0)],keepStone[k],1,"limestone");
          polygon([v(a,-1.9,5),v(a,1.9,5),v(b,1.9,5),v(b,-1.9,5)],keepTrim[4],1,"limestone");
        }
      }
    }
    const wing=at(side*285,22,-12);
    floatingIsland(wing,58,6931+side);
    castleHall(wing,45,61,30,19);
    castleTower(at(side*307,37,-12),10,46,28);
    const bridge=at(side*203,22,9);
    solid(bridge,117,14,4,keepStone);
    for(const rail of [-1,1]) solid({...bridge,z:bridge.z+rail*6.5},117,1.4,3,keepTrim,3.9);
    for(const x of [161,190,220,248]) {
      solid(at(side*x,22,-25),3.7,9,34,keepStone);
      solid(at(side*x,22,4),8.3,11,3,keepTrim);
    }
  }
}

function drawFortressArrival(time) {
  if(time>=fortressRoadReveal) {
    draw(run.s);

    const mist=1-smoothMemory((time-fortressRoadReveal)/.62);
    ctx.fillStyle="rgba(214,221,246,"+mist+")";
    ctx.fillRect(0,0,width,height);
    return;
  }
  if(time<2) {
    ctx.fillStyle="#fff";
    ctx.fillRect(0,0,width,height);
    return;
  }
  const previous=track;
  track=tracks[5];
  try {
    const center=fortressCenter();
    const heading=cinema.aerial(time,center);
    cloudKeep();
    fortressSkyline(650);
    if(depthRenderer) {
      depthRenderer.setVehicleVisible(false);
      depthRenderer.draw(ctx,canvas.width,canvas.height,width,height,focal,{...track,glassEye:camera},{x:-.39,y:.72,z:.57});
    }
    cinema.gate(1);
    const mist=Math.max(1-smoothMemory((time-2)/.62),smoothMemory((time-6.35)/.65));
    if(mist>0) {
      const tint=time<3 ? "255,255,255" : "214,221,246";
      ctx.fillStyle="rgba("+tint+","+mist+")";
      ctx.fillRect(0,0,width,height);
    }
  } finally {
    track=previous;
    depthRenderer?.setVehicleVisible(true);
  }
}


function endingScene(s) {
  const finish=track.length;
  if((track.index!==1 && track.index!==2) || s<finish-600) return;
  const terminal=point(finish);
  const sight=(right,forward,up=0)=>({
    x:terminal.x+Math.cos(terminal.h)*right+Math.sin(terminal.h)*forward,
    z:terminal.z-Math.sin(terminal.h)*right+Math.cos(terminal.h)*forward,
    y:terminal.y+up,h:terminal.h
  });
  const paint=(front,shade,top)=>[front,shade,shade,front,top];
  if(track.index===1 || track.index===2) {
    const seaY=(track.index===1 ? terminal.y : 15)-terminal.y;
    const sea=track.index===1 ? "#358aa4" : "#389eb8";
    const begins=track.index===1 ? -92 : -470;
    if(track.index===1) {
      polygon([sight(-21,-48,seaY),sight(21,-48,seaY),sight(21,950,seaY),sight(-21,950,seaY)],sea,.95);
      for(const side of [-1,1]) for(let i=0;i<14;i++) {
        const lateral=side*(23+i*9);
        const cliffTop=point(finish-48,lateral,-(hash(i+31)%1)*19);
        const nextTop=point(finish-48,lateral+side*9,-(hash(i+32)%1)*19);
        const foot=sight(lateral,-41+(hash(i+57)%1)*18,seaY-2);
        const nextFoot=sight(lateral+side*9,-41+(hash(i+58)%1)*18,seaY-2);
        const shade=i%2===0 ? "#697d87" : "#819692";
        polygon([cliffTop,nextTop,nextFoot,foot],shade);
        const grass=point(finish-96,lateral+side*4,-(hash(i+53)%1)*12);
        polygon([cliffTop,nextTop,grass],"#728d70");
      }
    }
    for(const side of [-1,1]) {
      polygon([sight(side*21,begins,seaY),sight(side*850,begins,seaY),
        sight(side*850,950,seaY),sight(side*21,950,seaY)],sea,.87);
      for(let i=0;i<48;i++) {
        const offset=side*(20+(hash(i+144)%1)*500);
        const z=begins+((hash(i+47)%1+sceneTime*.009)%1)*760;
        const y=seaY+.06+Math.sin(i+sceneTime*1.7)*.04;
        const width=3+(hash(i+71)%1)*20;
        polygon([sight(offset,z,y),sight(offset+width,z+1,y),sight(offset+width*.8,z+2.2,y),
          sight(offset,z+.9,y)],"#b4eeef",.35);
      }
    }

    if(track.index===2) {
      for(const side of [-1,1]) for(let i=0;i<12;i++) {
        const size=19+hash(i+205)%1*43;
        const lateral=side*(99+(hash(i+17)%1)*350);
        const distance=85+i*46;
        const peak=sight(lateral-size*.18,distance+6,seaY+size*.86);
        const a=sight(lateral-size,distance-size*.4,seaY-.8);
        const b=sight(lateral+size*.65,distance-size*.32,seaY-.8);
        const c=sight(lateral+size*.47,distance+size*.68,seaY-.8);
        polygon([a,b,peak],"#accfe5");
        polygon([b,c,peak],"#77a7c6");
        polygon([c,a,peak],"#d9edf8");
      }
    }
    const lighthouse=sight(-51,105,seaY);
    solid(lighthouse,15,17,3,paint("#a7a18b","#6c726e","#c6bda1"));
    solid(lighthouse,5.6,5.6,19,paint("#e4ded4","#9fa9ae","#f9e7ca"),3);
    solid(lighthouse,6.7,6.7,2.8,paint("#b0594c","#873f37","#d7785b"),18);
    solid(lighthouse,4.3,4.3,3.5,paint("#fff3b4","#a8cdd8","#fff4c1"),21);
    for(const [x,z] of [[-105,210],[75,160]]) {
      const ship=sight(x+Math.sin(sceneTime*.24+z)*7,z,seaY-.65);
      solid(ship,13,34,3,paint("#dde0d6","#526a84","#b5d3d3"));
      solid(ship,8,18,3.7,paint("#a3c7d1","#657c8e","#e4eeee"),3);
      solid(ship,3,4,4,paint("#dfab7d","#bf795f","#f9c49d"),6.5);
    }
  }

}

function blendHex(a,b,t) {
  if(!t) return a;
  return "#"+[1,3,5].map(i=>Math.round(mix(parseInt(a.slice(i,i+2),16),
    parseInt(b.slice(i,i+2),16),t)).toString(16).padStart(2,"0")).join("");
}

function depthForLamp(distance) { return view(point(distance)).z<230; }

function courseLighting(distance, side) {
  const edge=side*(roadHalfWidth+2.65);
  const at=point(distance,edge);
  if(!clearOfRoad(at,1.55)) return;
  const enclosure=["#48556d","#4f5947","#305b70","#5a575e","#484669","#53668a","#596276","#63557d","#4e2732","#4a5b72","#625048"];
  const material=Array(5).fill(enclosure[track.index]);
  const hue=["#fbd594","#e0cea6","#87f7e8","#ffc18b","#c9bcff","#b0f7ff","#ffd791","#f3bcff","#f75a6f","#9bebff","#ffe3a5"][track.index];
  solid(at,.52,.8,1.25,material);
  solid(at,.67,.83,.22,Array(5).fill(hue),1.14);
  if(depthRenderer && !simpleGraphics && view(at).z<145) {
    const trim=["#958f86","#525d70","#6d7a85","#8d939d","#bfc3bd"];
    solid(at,.78,1.02,.26,trim,0,"metal");
    solid(at,.69,.89,.09,trim,1.37,"metal");
    solid(at,.6,.89,.12,Array(5).fill(hue),1.19,"light");
    const lane=side*(roadHalfWidth+2.38);
    for(const y of [.46,.63,.8]) {
      polygon([point(distance-.28,lane,y),point(distance+.28,lane,y),
        point(distance+.28,lane,y+.07),point(distance-.28,lane,y+.07)],hue,1,"light");
    }
  }
  const rim=side*(roadHalfWidth-1.15);
  strip(distance-2.2,distance+1.6,rim-.075,rim+.075,hue,curbHeight+.055);
  const beam=side*(roadHalfWidth-2.2);
  polygon([point(distance-2.4,beam,.046),point(distance+3,beam,.046),
    point(distance+4,edge,.046),point(distance-4,edge,.046)],hue,.10);
}

function freeRaceFinishDistance() {
  if(run?.practice) return run.practice.finish;
  return track.index===1 ? track.length-48 : track.length;
}

// Both decks use the same longitudinal stations. Clip their inside edges
// at the centre seam until there is room for two separate carriageways.
const deckSteel=["#536679","#283849","#34485d","#536679","#95aebc"];
// One frame per four metres. The local x axis always points outboard;
// both sides own their hardware, so the other deck can dissolve independently.
const wingMetals=[
  ["#48516d","#a4b1cd"],["#475e59","#d4ceb5"],["#235264","#9ed8dc"],
  ["#51758d","#cde9ed"],["#474767","#b8c5ed"],["#55475c","#dabfb3"],
  ["#594e61","#ceb9b1"],["#505772","#d9d2ee"],["#482337","#b76864"]
];
function dividerFace(f,side,a,b,near,far,vertex,band,detail,depth,color,polygon){
  if(a>=f.taper)return;
  const low=side!==f.high,design=f.design,span=f.taper-f.nose;
  const i=(a-f.nose)/4,n=span/4;
  const [dark,alloy]=wingMetals[track.index]||wingMetals[0];
  const k=depth<265,beamLight=detail?"#fff5d3":alloy;
  const glow="light",metal="metal";
  // All sections end exactly on the shared stations. No stitched faces
  // across the median, and no diagonals cutting a corner into the next bay.
  const quad=(p,q,r,s,ink,kind=metal)=>polygon([p,q,r,s],ink,1,kind);
  const P=(t,x,y)=>vertex({x:mix(near.x,far.x,t),y:mix(near.y,far.y,t),z:mix(near.z,far.z,t)},x,y);
  const skin=(x,y,u,v,h,j,l,m,ink,kind)=>quad(
    vertex(near,x,y),vertex(far,u,v),vertex(far,l,m),vertex(near,h,j),ink,kind);
  const ribbon=(x,y,v,w,ink,kind)=>skin(x,y,x,v,x,y+w,x,v+w,ink,kind);
  // A transverse member with an extruded soffit. Openings stay above
  // the chase rig, including the uphill section of a full-speed launch.
  function frame(x,y,u,v,width,lit=false,t=.17){
    const z=t+.23,scale=width*.5/Math.hypot(u-x,v-y),dx=(y-v)*scale,dy=(u-x)*scale;
    const p=P(t,x-dx,y-dy),q=P(t,u-dx,v-dy),r=P(t,u+dx,v+dy),s=P(t,x+dx,y+dy);
    quad(p,q,r,s,alloy);
    quad(p,q,P(z,u-dx,v-dy),P(z,x-dx,y-dy),dark);
    if(k)quad(s,r,P(z,u+dx,v+dy),P(z,x+dx,y+dy),dark);
    if(lit)quad(P(t-.009,x,y),P(t-.009,u,v),P(t-.009,u+.44*dx,v+.44*dy),
      P(t-.009,x+.44*dx,y+.44*dy),color,glow);
  }
  const step=j=>smoothMemory(Math.min(j,n-j)/Math.min(4,n*.32));
  const h=splitDesigns[design][7]*(low?1:.71);
  const H=j=>.56+(h-.56)*step(j);
  const ha=H(i),hb=H(i+1);
  // Keep the entire divider within the existing inner crash barrier.
  skin(-14.31,.51,-14.31,.51,-14.64,ha,-14.64,hb,dark);
  skin(-14.64,ha,-14.64,hb,-14.96,ha+.17,-14.96,hb+.17,alloy);
  skin(-14.96,ha+.17,-14.96,hb+.17,-14.96,.52,-14.96,.52,dark);
  ribbon(-14.59,ha-.13,hb-.13,.13,color,glow);
  if(detail&&i%2===0&&ha>1.2)ribbon(-14.29,.69,.69,.17,alloy);
  switch(design){
    case 0:{ // Fan stays radiating from a raked single mast.
      const peak=Math.floor(n/2),height=low?19:23;
      if(i===peak){
        frame(15.53,-.73,17.92,height+1,1.06,true,0);
        frame(15.53,3.2,18.76,6.1,.68);
        frame(18.76,6.1,17.92,height,.51);
      }
      const fan=j=>1-Math.abs(j-peak)/(j<peak?peak:n-peak);
      for(let layer=0;layer<(k?4:2);layer++){
        const cable=j=>Math.max(0,1-(1-fan(j))*(1+.62*layer));
        const l=cable(i),r=cable(i+1);
        if(l+r===0)continue;
        const top=height-layer*1.38,dl=15.3+2.47*l,dr=15.3+2.47*r;
        const w=layer===0?.27:.19;
        skin(dl,.36+top*l,dr,.36+top*r,dl,.36+top*l+w,dr,.36+top*r+w,
          layer?beamLight:color,layer?metal:glow);
      }
      break;
    }
    case 1:{ // Faceted arcade with an open skylight at each crown.
      if(i%5===0 || i===n-1){
        for(const sign of [-1,1]){
          const x=sign>0?15.45:-14.64;
          frame(x,.15,x,12.94,.6);
          frame(x,12.65,sign*11.05,17.4,.68,true);
          frame(sign*11.26,17.24,sign*3.16,20,.71,true);
        }
      }
      for(const sign of [-1,1]){
        band(sign*3.21,sign*3.84,19.9,dark,metal,19.7);
        band(sign*3.18,sign*3.36,19.81,color,glow);
      }
      break;
    }
    case 2:{ // Recessed tunnel on the low line, open buttresses above.
      if(!low){
        if(i%3===0)frame(15.47,-1.1,17.7,7.8,1.08,true);
        ribbon(15.73,.47,.47,1.52,dark);
        ribbon(15.68,1.93,1.93,.15,color,glow);
        break;
      }
      const first=Math.ceil(Math.max(16,Math.min(28,(f.end-f.start)*.11)*.72)/4);
      if(i<first)break;
      band(-14.82,15.55,15.5,dark);
      band(15.55,15.55,-.67,dark,metal,15.5);
      band(-14.85,-14.85,.5,dark,metal,15.5);
      const truss=i===first||i===n-1||i%5===0;
      for(const sign of [-1,1]){
        const x=sign>0?15.48:-14.56;
        band(x,sign*10.5,12.4,alloy,metal,15.45);
        band(sign*10.4,sign*10.08,15.24,color,glow);
        if(k)band(sign*8.19,sign*8.34,15.42,alloy);
        if(truss)frame(x,.33,x,12.91,.54,true);
      }
      if(truss)frame(-11.4,15,11.4,15,.6,true);
      break;
    }
    case 3:{ // Warren truss, with a boxed top chord and lit gussets.
      const web=j=>1.02+8.65*(1-Math.abs(j%4-2)/2);
      ribbon(15.43,9.46,9.46,.85,dark);
      band(15.05,15.83,9.46,alloy);
      ribbon(15.38,9.94,9.94,.17,color,glow);
      ribbon(15.39,.28,.28,.94,dark);
      ribbon(15.35,web(i)-.39,web(i+1)-.39,.78,alloy);
      if(k)ribbon(15.29,web(i)-.27,web(i+1)-.27,.13,color,glow);
      if(i%4===0)frame(15.51,-.86,15.51,9.65,.65);
      break;
    }
    case 4:{ // Pleated wing canopies, separate tapered leaves per bay.
      const tip=j=>[4.62,6.76,8.95,12.5,15.14][j];
      const slot=i%4;
      if(slot===0)frame(15.48,-.79,16,12.76,.87,true);
      const x=tip(slot),u=tip(slot+1),y=19.28-1.48*slot;
      skin(16,12.48,16,12.48,x,y,u,y-1.48,slot%2?dark:alloy);
      skin(x,y,u,y-1.48,x,y-.28,u,y-1.76,color,glow);
      if(slot===0)frame(x,y,16,12.48,.58,false,0);
      ribbon(16,12.32,12.32,.36,dark);
      break;
    }
    case 5:{ // Stepped ledges with strata running through the stone.
      const ledge=j=>(low?8.4:4.6)+2.26*Math.sin(1.47*j);
      const l=ledge(i),r=ledge(i+1);
      const rock=track.ground||dark;
      skin(15.03,-1.3,15.03,-1.3,15.59,l,15.59,r,rock,"stone");
      skin(15.59,l,15.59,r,18.62,l-.39,18.62,r-.39,alloy,"stone");
      skin(18.62,l-.39,18.62,r-.39,19.1,-1.6,19.1,-1.6,dark,"stone");
      ribbon(15.26,.67*l,.67*r,.33,dark);
      ribbon(15.23,.67*l+.11,.67*r+.11,.1,color,glow);
      if(k)ribbon(15,.26*l,.26*r,.45,alloy);
      break;
    }
    case 6:{ // Two deep, parallel octagonal gate rings.
      if(i!==2&&i!==n-3)break;
      for(const t of [.08,.66]){
        for(const sign of [-1,1]){
          const x=sign>0?15.64:-14.62;
          frame(x,-.18,x,12.05,.69,true,t);
          frame(x,11.74,sign*7.76,18.55,.8,true,t);
        }
        frame(-8.11,18.41,8.11,18.41,.84,true,t);
      }
      if(k)band(-4.5,4.5,17.95,alloy);
      band(-2.09,2.09,17.87,color,glow);
      break;
    }
    case 7:{ // Suspension chains, saddles and vertical hangers.
      const cable=j=>5.23+15.35*(2*j/n-1)**2;
      const l=cable(i),r=cable(i+1);
      ribbon(15.68,l,r,.66,alloy);
      ribbon(15.63,l+.15,r+.15,.16,color,glow);
      if(i===0||i===n-1)frame(15.78,-1.2,15.78,22.41,1.34,true,i?.75:0);
      else if(k||i%2===0)frame(15.58,.04,15.58,l+.21,.19,false,0);
      break;
    }
    case 8:{ // Interleaved wave crests on the outer cornice.
      if(i%4===0)frame(15.52,-.75,15.52,17.7,.73,true);
      const wave=j=>1.75*Math.sin(j*.74);
      for(const sign of [-1,1]){
        const l=sign*wave(i),r=sign*wave(i+1),x=10+sign*2.15;
        skin(15.48,15+l,15.48,15+r,x,17+l,x,17+r,sign>0?alloy:dark);
        ribbon(x,16.78+l,16.78+r,.27,color,glow);
        ribbon(15.38,14.28+l,14.28+r,.69,dark);
      }
      break;
    }
    case 9:{ // Back-swept, split-facet prismatic blades.
      const h=10.35+5.1*Math.cos(i*1.12),x=16.82+1.04*Math.sin(i*.61);
      const p=P(.03,15.16,-.9),q=P(.73,x,h),r=P(.94,x,h-.48),s=P(.55,15.2,-.9);
      const u=P(.33,16.57,-.9),v=P(.86,x+1.43,h-.22);
      quad(p,q,r,s,i%2?dark:alloy);
      quad(u,v,q,p,i%2?alloy:dark);
      quad(q,v,r,P(.8,x-.03,h-.13),beamLight);
      quad(P(.06,15.14,.55),P(.78,x-.06,h-.3),P(.86,x-.06,h-.5),P(.16,15.14,.55),color,glow);
      break;
    }
    case 10:{ // Outboard landing beacons. No bridge across the flight path.
      const y=2.58+5.91*(1-i/n);
      if(i%2===0){
        frame(15.56,-1.23,17.03,y,.95,true);
        frame(16.83,y-.31,19.03,y+1.13,.71,true);
      }
      ribbon(15.22,.42,.42,1.23,dark);
      for(const x of [.09,.52]){
        quad(P(x,15.18,.47),P(x+.16,15.18,.47),P(x+.32,15.18,1.58),P(x+.16,15.18,1.58),color,glow);
      }
      break;
    }
  }
}

// Only trim the adjacent bay if a sliding chase camera crosses its
// outside face. Keep the road, both railings and the deck fade intact.
function wingOccludes(face,side,a){
  if(!run || a>run.s+2 || a<run.s-36)return false;
  const dx=camera.x-face.x,dz=camera.z-face.z,heading=track.points[a].h;
  const sin=Math.sin(heading),cos=Math.cos(heading),z=dx*sin+dz*cos;
  if(z>5 || z< -34)return false;
  const x=side*(dx*cos-dz*sin);
  if(Math.abs(x)<13 && camera.y<face.y+11)return false;
  if(Math.abs(x)>18 && run.pathSide!==side)return false;
  const q=clamp((-z-2)/Math.max(1,run.s-a-z),0,1);
  return Math.abs(mix(x,side*(run.lateral||0),q))>12.95 || camera.y>face.y+11;
}

// The upper and lower courses share timing stations, not sightlines.
// Mark their shoulders all the way to the common grade at the exit.
function itineraryTrim(a,b,path,layer,depth,pointAt=point,stripAt=strip){
  if(!layer || depth>380 || a<path.end || b>path.merge)return;
  const low=layer!==path.high;
  const color=track.index===8 ? (low?"#ed4f77":"#ff8a55") : low?"#67e7ff":"#ffc56a";
  const scale=smoothMemory((path.merge-a)/72);
  const close=depth<153 && !simpleGraphics;
  if(low)undercroft(a,b,path,depth,color,pointAt);
  const grid=a%32===0;
  for(const k of [-1,1]){
    const d=k*13.42;
    const w=.158*scale;
    if(w>.01)stripAt(a,b,d-w,d+w,color,.057,"light");
    if(scale>.2 && a%16===0 && depth<205 && !simpleGraphics){
      const tip=k*13.14;
      polygon([pointAt(a,tip,.063),pointAt(a,k*12.87,.063),
        pointAt(a+2.75,k*12.35,.063),pointAt(a+2.75,k*12.45,.063)],color,1,"light");
    }
    if(!grid || depth>238 || scale<.2)continue;
    const glow=pointAt(a,k*15.47,.04);
    const cap=(low?2.74:1.52)*scale;
    solid(glow,.48,.58,cap,deckSteel,0,"metal");
    solid(glow,.5,.59,.13,Array(5).fill(color),cap,"light");
    if(close && !low && a%64===0){
      const shoulder=k*15.72;
      const fin=(x,u,h,v,paint,kind="metal")=>polygon([
        pointAt(a,shoulder+k*x,h),pointAt(a+3.68,shoulder+k*x,h+.48),
        pointAt(a+3.15,shoulder+k*u,v),pointAt(a+.88,shoulder+k*u,v-.66)
      ],paint,1,kind);
      fin(0,.54,.1,3.66*scale+.56,"#8c7255");
      fin(.54,.42,3.66*scale+.56,3.66*scale+.32,color,"light");
    }
    if(track.index===4)continue;
    if(close && low && (a%96===0)){
      const foot=pointAt(a,k*16.16,-.04);
      const head=pointAt(a,k*16.16,6.1);
      solid(foot,.74,1.45,6.19,deckSteel,0,"metal");
      solid(head,1.36,1.6,.5,deckSteel,0,"metal");
      solid(head,1.38,1.65,.18,Array(5).fill(color),.51,"light");
    }
  }
}

// Occasional cantilevered galleries on the low route. Each blade is
// anchored in the local road frame. Gaps leave sky and skyline visible.
function undercroft(a,b,path,depth,color,pointAt=point){
  if(simpleGraphics || depth>342 || !path.shelters.length)return;
  let slot=-1;
  for(const start of path.shelters){
    if(a>=start && b<=start+64){slot=a-start;break;}
  }
  if(slot<0)return;
  const half=15.86, y=12.7;
  const surface=track.index===3?"#778ca8":track.index===5?"#686782":"#394961";
  const rib=(x,u,h,v,col,kind="metal")=>
    polygon([pointAt(a,x,h+2),pointAt(b,x,h+2),pointAt(b,u,v+2),pointAt(a,u,v+2)],col,1,kind);
  for(const k of [-1,1]){
    const x=k*half;
    rib(x,x,8.95,10.92,surface);
    rib(x-.08*k,x-.08*k,9.05,9.26,color,"light");
    rib(x,k*11.3,10.84,11.36,"#283c54");
    if(slot%16===0 || slot===60){
      const wall=pointAt(a,x);
      solid(wall,.86,1.14,12.9,deckSteel,-.06,"metal");
      if(depth<155)solid(pointAt(a,x-k*.45),.12,.25,3.3,Array(5).fill(color),.94,"light");
    }
    const cut=slot<12 || slot>47 ? 6.28 : slot%16===0?3.8:1.43;
    rib(k*11.3,k*cut,11.36,11.75,surface);
    rib(k*cut,k*cut,11.52,11.75,"#293043");
    rib(k*(cut+.48),k*(cut+.7),11.49,11.49,color,"light");
  }
  if(slot%16===0 || slot===60){
    const foot=pointAt(a);
    solid(foot,32.4,1.26,.63,deckSteel,y-.39,"metal");
    if(depth<210)solid(foot,19,.25,.08,Array(5).fill(color),y-.48,"light");
  }
}

// Match view() and the off-centre projection shared by WebGL and Canvas.
// A small guard band keeps rails and emissive edges alive at the screen rim.
function deckFrustum(){
  const c=camera;
  if(!c || !Number.isFinite(c.rollCos) || !(focal>0))return null;
  const rx=.52*width/focal,ry=height/focal;
  function plane(x,y,z,near=0){
    const lateral=x*c.rollCos+y*c.rollSin;
    const rise=y*c.rollCos-x*c.rollSin;
    const forward=z*c.pitchCos+rise*c.pitchSin;
    const X=lateral*c.cos+forward*c.sin,Y=rise*c.pitchCos-z*c.pitchSin;
    const Z=forward*c.cos-lateral*c.sin;
    return {x:X,y:Y,z:Z,d:-X*c.x-Y*c.y-Z*c.z-near};
  }
  return [plane(0,0,1,.8),plane(1,0,rx),plane(-1,0,rx),
    plane(0,1,.47*ry),plane(0,-1,.57*ry)];
}

// Test both end sections against the same plane. A bridge can straddle
// the screen even with all four corners outside. Keep the whole structure
// (including its supports and overhead stays) until it has cleared the view.
function deckVisible(planes,f,side,a,b){
  if(!planes)return true;
  const p=track.points[a],q=track.points[b];
  const co=Math.cos(p.h),si=Math.sin(p.h);
  const da=side*forkOffsetAt(f,a),db=side*forkOffsetAt(f,b);
  const xa=p.x+co*da,za=p.z-si*da,xb=q.x+co*db,zb=q.z-si*db;
  const wide=a<f.taper?20:15.7,top=a<f.taper?25:2;
  const up=Math.max(tierHeight(track,a),tierHeight(track,b));
  const ceiling=Math.max(p.y,q.y)+up+top;
  const floor=Math.min(p.y,q.y)-Math.max(18,f.lift+9);
  for(const n of planes){
    const support=wide*Math.abs(n.x*co-n.z*si)+1.5*Math.abs(n.x*si+n.z*co);
    const edge=Math.max(xa*n.x+za*n.z,xb*n.x+zb*n.z);
    if(n.d+edge+support+n.y*(n.y>0?ceiling:floor)<0)return false;
  }
  return true;
}

// The shortest itineraries release the driving state while the rear
// camera can still see the confluence. Remember only this run's last exit.
function visibleForkSide(f){
  if(!run || run.s<f.nose)return 0;
  if(run.pathFork===f && run.pathSide){
    run.lastDeck=f;
    run.lastDeckSide=run.pathSide;
    return run.pathSide;
  }
  return run.s>=f.end && run.lastDeck===f ? run.lastDeckSide : 0;
}

// At the physical return, keep both *outer* edges. The selected lane
// retains its full road width; the other fills only the exposed crescent.
// Its end joins the same road passed to point() beyond the last station.
// Update cached endpoints in place, never the track or the driving model.
function fitDeckReturn(commands,f,side,selected){
  const sign=side*selected;
  const share=sign?smoothMemory((run.s-f.gate)/(f.taper-f.gate))*sign:0;
  const level=sign?smoothMemory((run.s-f.gate)/(f.cruise-f.gate))*sign:0;
  if(commands.share===share && commands.level===level)return;
  commands.share=share;
  commands.level=level;
  const cut=1-share,drop=1-level;
  const vertices=commands.seam;
  for(let j=0;j<vertices.length;j++){
    const v=vertices[j],p=v.p;
    p.x=v.x+cut*v.dx;
    p.z=v.z+cut*v.dz;
    p.y=v.y+drop*v.dy;
    if(p.lane!==undefined)p.lane=v.lane+cut*v.du;
  }
}

// Two sides x 128 stations. No history grows with race length, laps or
// course count. The slots contain geometry only, never a per-frame closure.
const forkMeshes=new Array(256);
function makeForkMesh(fork,side,a,b,depth,detail,suspended){
    const commands=[];
    const polygon=(vertices,color,alpha,material)=>commands.push({vertices,color,alpha,material});
    const solid=(centre,w,l,h,colors,base,material)=>commands.push({centre,w,l,h,colors,base,material});
    const half=roadHalfWidth,open=a>=fork.nose,section=a/4;
    const gapA=forkOffsetAt(fork,a),gapB=forkOffsetAt(fork,b);
    const color=side===fork.high?"#ffb04d":"#34e2ff";
    const near=point(a,0,0,side),far=point(b,0,0,side);
    const dx=Math.cos(track.points[a].h)*side,dz=-Math.sin(track.points[a].h)*side;
    const closing=a>=fork.taper;
    const seam=closing?(commands.seam=[]):null;
    const vertex=(p,x,y)=>{
      const v={x:p.x+dx*x,y:p.y+y,z:p.z+dz*x};
      if(seam){
        const s=p===near?a:b,gap=p===near?gapA:gapB;
        const inset=(half-gap)*(.5-.5*x/half);
        const sink=(track.points[s].y-p.y)*smoothMemory((s-fork.cruise)/(fork.end-fork.cruise));
        seam.push({p:v,x:v.x,y:v.y,z:v.z,dx:dx*inset,dz:dz*inset,dy:sink,lane:side*x,du:side*inset});
      }
      return v;
    };
    const band=(u,v,y,ink,mat="metal",top=y)=>
      polygon([vertex(near,u,y),vertex(far,u,y),vertex(far,v,top),vertex(near,v,top)],ink,1,mat);
    if(open && depth<460 && a<fork.taper){
      dividerFace(fork,side,a,b,near,far,vertex,band,detail,depth,color,polygon);
      commands.frameCount=commands.length;
      commands.face=near;
    }
    if(suspended && open)band(-half,half,-1.34,"#465777");
    if(open && !closing && section%7===0 && depth<265){
      const support={...near,h:track.points[a].h};
      if(!suspended){
        if(track.index===4){
          const bottom=basePoint(a,0,-.4).y;
          if(near.y-bottom>1.78)solid(support,4,2.4,near.y-bottom-1.78,deckSteel,bottom-near.y,"metal");
        }else commands.push({pier:support});
      }
      solid(support,21,2.7,1.12,deckSteel,-2.3,"metal");
    }
    const edgeA=a<fork.nose?point(a,0,.012,0):vertex(near,-half,.012);
    const edgeB=b<fork.nose?point(b,0,.012,0):vertex(far,-half,.012);
    // Wet reflections and lane paint require local road UVs on both halves.
    const outerA=vertex(near,half,.012),outerB=vertex(far,half,.012);
    edgeA.station=outerA.station=a;
    edgeB.station=outerB.station=b;
    edgeA.lane=-side*(a<fork.nose?gapA:half);
    edgeB.lane=-side*(b<fork.nose?gapB:half);
    outerA.lane=outerB.lane=side*half;
    polygon(side>0?[edgeA,outerA,outerB,edgeB]:[outerA,edgeA,edgeB,outerB],track.road,1,"asphalt");
    if(track.index===4 && open && depth<235) {
      // Finish the underside of the upper ribbon as seen from below.
      band(-half,half,-1.34,"#304765");
      if(detail && side===fork.high)band(-half+.55,-half+.78,-1.37,"#f4ca86","light");
    }
    for(const edge of [1,-1]){
      if(edge<0 && !open)continue;
      const x=edge*half;
      const steel=section%2?"#63798c":"#adbdc8";
      if(edge<0 && a<fork.nose+20){
        const ka=smoothMemory((a-fork.nose)/20),kb=smoothMemory((b-fork.nose)/20);
        const rim=(p,k,u,v)=>vertex(p,x+.017+u*k,.018+v*k);
        const panel=(u,v,w,t,col)=>polygon([rim(near,ka,u,v),rim(far,kb,u,v),rim(far,kb,w,t),rim(near,ka,w,t)],col,1,"metal");
        panel(0,-1.368,0,.522,"#34485f");
        panel(0,.522,.753,.522,steel);
        panel(.753,0,.753,.522,"#344556");
      }else{
        // Offset the two inner walls to avoid coplanar depth fighting.
        const end=edge<0 ? x+.017 : x;
        band(end,end,-1.35,"#34485f","metal",.54);
        band(end,x-edge*.77,.54,steel);
        band(x-edge*.77,x-edge*.77,.02,"#344556","metal",.54);
      }
      band(x-edge*1.27,x-edge*.96,.04,color,"light");
      if(detail && (edge>0 || a>=fork.nose+20)){
        const rail=edge<0 ? x+.008 : x+edge*.025;
        band(rail,rail,-.46,color,"light",-.27);
        band(x-edge*.8,x-edge*.8,.36,color,"light",.49);
        if(!closing && section%3===0){
          const marker=point(a,x*side-edge*side*.33,.54,side);
          solid(marker,.22,.24,.78,deckSteel,0,"metal");
          solid(marker,.25,.27,.23,Array(5).fill(color),.57,"light");
        }
      }
    }
    // Two flush banks of outbound chevrons mark the shared landing.
    // These are paint, not contact meshes or steering triggers.
    if(fork.design===10 && !open && a>=fork.nose-44 && (fork.nose-a)%8===0){
      const offset=Math.min((fork.nose-a)*.18,gapA-4);
      const arrow=(x,t)=>vertex({x:mix(near.x,far.x,t),y:mix(near.y,far.y,t),z:mix(near.z,far.z,t)},x-offset,.066);
      for(const edge of [-1,1]){
        const tail=2.52*edge-.61;
        polygon([arrow(tail,0),arrow(.49,.72),arrow(.54,.98),arrow(tail,.25)],color,1,"light");
      }
    }
    if(open && section%3===0)band(-.105,.105,.037,"#e2f1f3","light");
    if(!open && Math.min(gapA,gapB)>2.7)band(-.12,.12,.036,color,"light");
    return commands;
}

function renderForkSection(a,b,fork,depth,planes=deckFrustum()){
  const open=a>=fork.nose;
  const selected=visibleForkSide(fork);
  const detail=!simpleGraphics && depth<170;
  const section=a/4;
  const floorDepth=track.chapterTwo ? 16 : terrainDepth[track.index];
  const outer=track.chapterTwo ? track.ground : outerColors[track.index];
  const bank=track.chapterTwo ? track.ground : bankColors[track.index];
  const ground=(s,x)=>{
    const q=clamp((s-fork.start)/44,0,1);
    const fall=floorDepth*clamp((Math.abs(x)-shoulderEdge)/(terrainWidth-shoulderEdge),0,1);
    const drop=mix(Math.max(.15,fall),Math.max(floorDepth,(fork.lift||0)+7),q*q*(3-2*q));
    const p=point(s,x,-drop,0);
    // The buried supports open into the same bank used by the road mesh.
    // Join its original boundary vertices exactly to prevent daylight seams.
    const exit=1-smoothMemory((fork.end-s)/Math.min(48,(fork.end-fork.start)*.19));
    if(exit>0){
      const h=tierHeight(track,s);
      const reveal=selected?smoothMemory((run.s-fork.gate)/(fork.cruise-fork.gate)):0;
      const lateral=clamp((Math.abs(x)-shoulderEdge)/(terrainWidth-shoulderEdge),0,1);
      const rise=selected*fork.high*h*reveal*(1-lateral);
      p.y+=exit*(drop+rise-fall-.05);
    }
    return p;
  };
  const suspended=!track.chapterTwo && (track.index===5 || track.index===7);
  if(track.index===4)baseSection(a,b);
  else if(!suspended)for(const side of [-1,1]){
    const x=side*shoulderEdge,w=side*terrainWidth;
    const p=ground(a,x),q=ground(b,x),r=ground(a,w),t=ground(b,w);
    const farA=point(a,w+side*27,0,0),farB=point(b,w+side*27,0,0);
    farA.y=farB.y=landSurface-.1;
    polygon([r,t,farB,farA],outer,1,"terrain");
    polygon([p,q,t,r],bank,1,"terrain");
    polygon([ground(a,0),ground(b,0),q,p],outer,1,"terrain");
  }
  for(const side of [-1,1]){
    if(open && selected && side!==selected && !deckVisible(planes,fork,side,a,b)){
      const slot=(section&127)*2+(side>0?1:0);
      if(forkMeshes[slot]?.fork===fork)forkMeshes[slot]=null;
      continue;
    }
    // A junction has two independent ribbons. Cache the world coordinates
    // of their rigid parts, not projected points or view-dependent lighting.
    const slot=(section&127)*2+(side>0?1:0);
    const level=(detail?1:0)|(depth<235?2:0)|(depth<265?4:0)|
      (depth<330?8:0)|(depth<460?16:0);
    let part=forkMeshes[slot];
    if(!part || part.fork!==fork || part.a!==a || part.b!==b || part.level!==level){
      part=forkMeshes[slot]={fork,a,b,level,commands:makeForkMesh(fork,side,a,b,depth,detail,suspended)};
    }
    const pieces=part.commands;
    if(pieces.seam)fitDeckReturn(pieces,fork,side,selected);
    const trim=pieces.frameCount && wingOccludes(pieces.face,side,a);
    for(let i=trim?pieces.frameCount:0;i<pieces.length;i++){
      const piece=pieces[i];
      if(piece.vertices)polygon(piece.vertices,piece.color,piece.alpha,piece.material);
      else if(piece.centre)solid(piece.centre,piece.w,piece.l,piece.h,piece.colors,piece.base,piece.material);
      else{
        const support=piece.pier,base=ground(a,0).y-1-support.y;
        if(base< -1.78)solid(support,4,2.4,-base-1.78,deckSteel,base,"metal");
      }
    }
  }
}

// Directional guide paint is laid on each road panel, including the slope.
function drawApproachMarks(a,b,launch,fork,pointAt=point,stripAt=strip){
  const onPanel=(t,x)=>{
    const p=pointAt(a,x),q=pointAt(b,x);
    return {x:mix(p.x,q.x,t),y:mix(p.y,q.y,t)+.048,z:mix(p.z,q.z,t)};
  };
  for(const side of [-1,1]){
    const color=launch ? "#60f3ff" : side===fork.high?"#ffb04d":"#34e2ff";
    const x=side*(launch?10.35:6.3);
    if(launch){
      stripAt(a,b,x-.24,x+.24,color,.045,"light");
      if(side>0 && b===launch.lip){
        stripAt(b-.66,b,-12.9,12.9,"#e3ffff",.06,"light");
      }
    }
    if(launch?(a-launch.start)%8!==0:(a-fork.start)%12!==0)continue;
    for(const wing of [-1,1]){
      const root=launch ? 0 : x-side*.8;
      const tip=launch ? 0 : x+side*.8;
      const span=launch?8.5:2.8;
      if(launch && wing!==side)continue;
      polygon([onPanel(0,root+wing*span),onPanel(.31,root+wing*span),
               onPanel(1,tip),onPanel(.69,tip)],color,1,"light");
    }
  }
}

function roadsideInstances(s,side,depth) {
  if(!depthRenderer || simpleGraphics || track.chapterTwo || depth<-15 || depth>255 || s+24>=track.length) return;
  const index=track.index;
  if(index<2 || index===5 || index===6 && s>=track.ascentStart-72) return;
  const kind=({2:"reef",3:"ice",4:"window",6:"plant",7:"dream",8:"fracture"})[index];
  if(!kind) return;
  const bank=index===2 || index===3 || index===6;
  const copies=index===6 ? 1 : index===3 ? 3 : 2;
  for(let i=0;i<copies;i++) {
    const seed=s*17+side*6209+i*53;
    const r=hash(seed)%1, q=hash(seed+7)%1;
    if(i>0 && depth>(resolutionLevel>=3 ? 82 : 162)) break;
    const density=landscapeBand(s,side,117,index+14);
    if(bank && r>.54+density*.65) continue;
    const d=s+24*(i+.5+(bank ? .74*(hash(seed+11)%1-.5) : 0))/copies;
    const offset=side*(bank ? index===6 ? 24+7*q : 21+10*q+5*(1-density) : 16.89);
    const p=bank ? terrainPoint(d,offset) : point(d,offset,index===4 ? -.13 : 0);
    const scale=bank ? index===6 ? 1.12+.58*r : .6+1.08*r : index===4 ? 1.07 : .74;
    const radius=scale*(index===6 ? 3.55 : bank ? 2.52 : .62);
    if(!clearOfRoad(p,radius)) continue;
    const center=view(p);
    if(center.z<1-radius || Math.abs(center.x)>width/(2*focal)*(center.z+radius)+radius+8) continue;
    const heading=p.h+(bank && index!==6 ? q*6.28 : 0);
    const c=Math.cos(heading),sn=Math.sin(heading);
    depthRenderer.roadsideProp(kind,center,
      view({x:p.x+c,y:p.y,z:p.z-sn}),view({x:p.x,y:p.y+1,z:p.z}),
      view({x:p.x-sn,y:p.y,z:p.z-c}),scale,bank ? .82+.42*q : 1);
  }
}

// The start camera may be behind station zero. Continue the visible deck
// underneath it without adding drivable metres or shifting a timing gate.
function startingDeck() {
  const base=point(0),sx=Math.sin(base.h),cz=Math.cos(base.h);
  const at=(d,lane,up)=>({x:base.x+d*sx+lane*cz,y:base.y+up,z:base.z+d*cz-lane*sx,
    station:d,lane});
  function panel(a,b,u,v,y,color,material="light") {
    polygon([at(a,u,y),at(a,v,y),at(b,v,y),at(b,u,y)],color,1,material);
  }
  panel(-80,0,-roadHalfWidth,roadHalfWidth,.012,track.road,"asphalt");
  for(const side of [-1,1]){
    const edge=side*roadHalfWidth,curb=edge-side*curbWidth,line=curb-side*.35;
    panel(-80,0,edge,side*shoulderEdge,.004,track.ground,"terrain");
    panel(-80,0,line-.061,line+.061,.028,"#dce4e8");
    for(let a=-80;a<0;a+=4)
      panel(a,a+4,curb,edge,curbHeight,a%8 ? track.edge : "#d2d8cf");
  }
  for(let d=-72;d<0;d+=12)panel(d,d+4,-.09,.09,.025,"#c1c6bc");
}


// On a climbing bend the inner and outer edges have different lengths.
// Split along the wheel tracks and lane paint so a single long diagonal
// cannot pull the asphalt through the markings or the car.
const bendPaint=roadHalfWidth-curbWidth-.35;
const pavementLanes=[-roadHalfWidth,-bendPaint,-8.7,-4.17,-3.63,0,3.63,4.17,8.7,bendPaint,roadHalfWidth];
function pavementStep(course,a,b,turn){
  if(turn<.006 || b-a!==4)return b-a;
  const rise=Math.abs(course.points[b].y-course.points[a].y);
  const tier=course.gradeSplit;
  const twist=turn*(rise+(tier ? Math.abs(tier[b]-tier[a]) : 0));
  return twist>.067 ? 1 : twist>.028 ? 2 : 4;
}
function drawPavement(a,b,depth,orbital,fork,section,point,strip,piece=0) {
    const ramp=track.features.find(feature=>feature.kind==="jump" && feature.lip<(run?.core?.start ?? Infinity) && b>=feature.start && a<feature.lip);
    const asphalt=ramp ? "#374755" : track.road;
    const turn=Math.abs(track.points[b].h-track.points[a].h);
    const step=pavementStep(track,a,b,turn);
    if(step<b-a){
      for(let s=a;s<b;s+=step)drawPavement(s,s+step,depth,orbital,fork,section,point,strip,s-a);
      return;
    }
    if(turn>.006){
      for(let i=1;i<pavementLanes.length;i++){
        strip(a,b,pavementLanes[i-1],pavementLanes[i],asphalt,.012,"asphalt");
      }
    }else strip(a,b,-roadHalfWidth,roadHalfWidth,asphalt,.012,"asphalt");
    if(orbital && depth>234 && !ramp) {
      for(const side of [-1,1]) {
        const lane=side*(roadHalfWidth-curbWidth-.24);
        strip(a,b,lane-.16,lane+.16,"#dce4e8",.028);
        const edge=side*roadHalfWidth;
        strip(a,b,Math.min(lane,edge),Math.max(lane,edge),track.edge,curbHeight);
      }
      if(section%3===0)strip(a,Math.min(a+4,b),-.09,.09,"#c1c6bc",.025);
      return;
    }
    if(fork && b<=fork.start)drawApproachMarks(a,b,null,fork);
    if(ramp?.big && a>=ramp.start)drawApproachMarks(a,b,ramp,null,point,strip);
    else if(ramp && !ramp.big) {
      const stripe=Math.min(b,ramp.lip);
      if(stripe>a) for(const side of [-1,1]) {
        strip(a,stripe,side*5-.32,side*5+.32,"#3bd9ed",.038);
        if(section%2===0) polygon([point(a,side*3-.8,.045),point(a,side*3+.8,.045),
          point(stripe,side*3,.045)],"#d3fffb");
      }
    }
    if(!depthRenderer && depth<145) {
      for(let grain=0;grain<12;grain++) {
        const seed=section*17+grain*73;
        const offset=(hash(seed)%1-.5)*21.4;
        const length=.3+(hash(seed+9)%1)*1.55;
        strip(a+.2,a+.2+length,offset,offset+.07,grain%3 ? "#ffffff13" : "#0b15272e",.018);
      }
    }
    for(const side of [-1,1]) {
      const inner=side*(roadHalfWidth-curbWidth);
      const outer=side*roadHalfWidth;
      const line=inner-side*.35;
      const shoulder=inner-side*1.05;
      strip(a,b,Math.min(inner,shoulder),Math.max(inner,shoulder),track.edge+"35",.019);
      strip(a,b,side*3.63-.08,side*3.63+.08,"#0a14272b",.019);
      strip(a,b,side*4.17-.06,side*4.17+.06,"#0a14271e",.019);
      strip(a,b,line-.061,line+.061,"#dce4e8",.028);
      if(!piece && section%2===0 && depth<140) {
        strip(a+.13,a+.68,line-side*.255,line-side*.16,track.edge,.032);
      }
      const face=section%2 ? track.edge : "#d2d8cf";
      polygon([point(a,inner),point(b,inner),point(b,inner,curbHeight),point(a,inner,curbHeight)],"#4b4e55");
      strip(a,b,Math.min(inner,outer),Math.max(inner,outer),face,curbHeight);
      if(!piece)strip(a,a+.11,Math.min(inner,outer),Math.max(inner,outer),"#353d4b",curbHeight+.013);
      if(!piece && section%3===0) {
        const reflector=side*(roadHalfWidth-.42);
        strip(a+.45,a+1.05,reflector-.2,reflector+.2,"#efffff",curbHeight+.02);
      }
      if(!piece && depth<90 && section%9===0) {
        const drain=side*(roadHalfWidth-curbWidth-.62);
        strip(a+.9,a+2.02,drain-.29,drain+.29,"#131b24",.024);
        for(let bar=0;bar<6;bar++) strip(a+1+bar*.17,a+1.065+bar*.17,drain-.24,drain+.24,"#66717a",.03);
      }
    }
    if(section%3===0) strip(a,b,-.09,.09,"#c1c6bc",.025);
    if(track.index===errorWorld && state!=="menu") drawErrorRoadTraces(a,b);
}

// Broad bands of cultivated slopes, broken up by meadows and hedgerows.
// Sample the same 4 m panels as the road. The card roots use the bank
// that is currently displayed, including the level of each selected deck.
function fieldPlanting(a,b,side,depth,patch){
  if(!depthRenderer || depth>182 || depth< -5 || simpleGraphics || forkAt(track,a,8)
     || canyonAt(track,a,8,4) || a>track.length-476)return;
  const face=view(point(a+2,side*18,0,0));
  if(face.z< -5 || Math.abs(face.x)>(face.z+22)*width/(2*focal)+24)return;
  const seed=(a/4+side*131)*29;
  const field=patch>.37;
  const hue=field?0:patch>.21?1:2;
  const edge=point(a,side*18.25,0,0);
  if(!clearOfRoad(edge,1.63))return;
  const blade=(part,x,z,dx,dz,h,band)=>{
    const u=(band+.025+.19*(hash(seed+part*6)%1))/3;
    const span=.747/3;
    const root=(off,t,q)=>{
      const l=terrainPoint(a,side*off),r=terrainPoint(b,side*off);
      return {x:mix(l.x,r.x,t),z:mix(l.z,r.z,t),y:mix(l.y,r.y,t)-.135,plantU:q,plantV:.004};
    };
    const p=root(x,z,u),q=root(x+dx,z+dz,u+span);
    const sway=Math.sin(sceneTime*2.2+a*.11+x*.25)*.078;
    const upper=(v,d)=>({x:v.x+sway,z:v.z+.07,y:v.y+h*d,plantU:v.plantU,plantV:.998});
    polygon([p,q,upper(q,1),upper(p,.85+.2*(hash(seed+part+3)%1))],"#fffcea",1,"harvest");
  };
  // Discontinuous flower banks just outside the kerb leave the entry clear.
  if(depth<96 && hash(seed)%1>.13){
    const kind=landscapeBand(a,side,61,4)<.5?1:2;
    blade(1,16.22,.12,3.17,.63,.82+.58*(hash(seed+3)%1),kind);
    if(depth<55)blade(2,16.5,.82,2.25,-.78,.76+.37*patch,kind);
  }
  if(!field && depth>102)return;
  if(!clearOfRoad(point(a+2,side*26.8,0,0),6.7))return;
  const bend=Math.abs(track.points[a].h-track.points[b].h);
  if(bend>.064)return;
  const z=.03+.23*(hash(seed+5)%1);
  const height=field ? 1.32+.42*patch : .91+patch;
  blade(3,20.38,z,6.14,.41,height,hue);
  if(depth<133)blade(4,26.48,z+.29,6.83,-.19,height*1.03,hue);
  if(depth<76 && field)blade(5,21.22,z+.69,5.8,-.37,height*.94,0);
}

function bankReach(s,side){
  const pts=track.points,p=pts[s];
  const before=s>=4 ? p.h-pts[s-4].h : 0;
  const after=s+4<pts.length ? pts[s+4].h-p.h : 0;
  const bend=Math.max(side*before,side*after);
  const reach=terrainWidth+27;
  if(bend<=3.98/reach)return 1;
  return Math.max(.001,(3.98/bend-shoulderEdge)/(reach-shoulderEdge));
}
function renderCourse(start,end) {
  const planes=deckFrustum();
  const extended=track.index===errorWorld && !run?.competition;
  const roadLimit=track.index===1 ? track.length-48 : extended ? track.points.length-2 : track.length;
  const sections=[];
  const orbital=track.index===4 && depthRenderer && !track.chapterTwo;
  for(let a=start;a<=end;a+=4) {
    const eye=view(track.index===4 ? point(a+2,0,0,0) : point(a+2)),depth=eye.z;
    // A rolled camera may still see the opposite outer rail when
    // the selected centreline is already behind it. Leave split culling
    // to the projected bay bounds inside the larger bridge envelope.
    if(depth<=-85 || depth>=1300 || a>=roadLimit)continue;
    if(depth<=-22 && track.index!==4 && !forkAt(track,a))continue;
    if(orbital && depth>105 && Math.abs(eye.x)>depth*width/(2*focal)+105)continue;
    let step=4;
    if(orbital && depth>220 && a%8===0 && a<track.cloudClimb-170) {
      step=depth>530 && a%16===0 ? 16 : 8;
      if(a+step>end || a+step>roadLimit || forkAt(track,a,step) || canyonAt(track,a,step,4)
        || Math.abs(point(a+step).h-point(a).h)>.053
        || track.features.some(f=>f.kind==="jump"&&a+step>=f.start&&a<f.lip+32))step=4;
    }
    sections.push({a,depth,step});
    a+=step-4;
  }
  sections.sort((a,b)=>b.depth-a.depth);
  for(const {a,depth,step} of sections) {
    const b=Math.min(a+step,roadLimit);
    const fork=forkAt(track,a,60);
    if(fork && a>=fork.start && a<fork.end) {
      renderForkSection(a,b,fork,depth,planes);
      continue;
    }
    const path=itinerary(track,a);
    const section=Math.floor(a/4);
    const pier=(track.index===1 && a>=track.length-94) || (track.index===2 && a>=track.length-300);
    const climbStart=track.ascentStart ?? track.cloudClimb;
    const ascent=climbStart!==null && a>=climbStart;
    if(track.index!==4 && track.index!==5 && !pier && !ascent) for(const side of [-1,1]) {
      const inner=side*shoulderEdge;
      const reachA=bankReach(a,side),reachB=bankReach(b,side);
      const terraceA=inner+side*(34-shoulderEdge)*reachA,terraceB=inner+side*(34-shoulderEdge)*reachB;
      const outerA=inner+side*(terrainWidth-shoulderEdge)*reachA,outerB=inner+side*(terrainWidth-shoulderEdge)*reachB;
      let bankTint=track.chapterTwo ? track.ground : bankColors[track.index];
      if(track.index===1 && !track.chapterTwo && a<track.length-476){
        const patch=landscapeBand(a,side,123,38);
        if(patch>.37)bankTint=patch>.69?"#c39747":"#a89746";
        fieldPlanting(a,b,side,depth,patch);
      }
      polygon([terrainPoint(a,inner),terrainPoint(b,inner),terrainPoint(b,terraceB),terrainPoint(a,terraceA)],bankTint,1,"terrain");
      const bankA=terrainPoint(a,outerA), bankB=terrainPoint(b,outerB);
      polygon([terrainPoint(a,terraceA),terrainPoint(b,terraceB),bankB,bankA],(track.chapterTwo ? track.ground : outerColors[track.index]),1,"terrain");
      if(track.index<4 || track.index===6) {
        const footA=point(a,outerA+side*27*reachA);
        const footB=point(b,outerB+side*27*reachB);
        footA.y=footB.y=landSurface-.1;
        polygon([bankA,bankB,footB,footA],(track.chapterTwo ? track.ground : outerColors[track.index]),1,"terrain");
      }
      if(depth<390 && (track.index===3 || track.index===5 || track.index===7)) {
        const phase=(hash(section*7+side*17)%1);
        const edge=side*(shoulderEdge+2.8+phase*9);
        const dust=track.index===3 ? "#d2eafa" : track.index===5 ? "#66788d" : "#8e779b";
        const a0=terrainPoint(a,edge), b0=terrainPoint(b,edge);
        const a1=terrainPoint(a,edge+side*.65), b1=terrainPoint(b,edge+side*.77);
        polygon([a0,b0,b1,a1].map(p=>({...p,y:p.y+.027})),dust,1,"terrain");
      }
      if(track.index===0) {
        const paving=side*(roadHalfWidth+3.6);
        strip(a,b,Math.min(side*(roadHalfWidth+.4),paving),Math.max(side*(roadHalfWidth+.4),paving),"#626673",.18);
        const join=a+.08;
        strip(a,join,Math.min(side*(roadHalfWidth+.5),paving),Math.max(side*(roadHalfWidth+.5),paving),"#353a46",.193);
      }
      if(track.index===3 && section%3===0) {
        const left=side*(20+(hash(section)%1)*11), right=left+side*3.6;
        polygon([terrainPoint(a,left),terrainPoint(b,left),terrainPoint(b,right),terrainPoint(a,right)],"#ba846d");
      }
    }
    if(track.index===4) baseSection(a,b);
    else if(track.index===5 || ascent) fortressDeck(a,b);
    else for(const side of [-1,1]) {
      const inner=side*roadHalfWidth, outer=side*shoulderEdge;
      const field=track.index===1 && !pier;
      const shoulderMaterial=field ? "verge" : track.index===3 ? "snow" : "terrain";
      strip(a,b,Math.min(inner,outer),Math.max(inner,outer),pier ? "#657785" : track.ground,.004,shoulderMaterial);
      if(field && depthRenderer && !simpleGraphics && depth<110 && window.racingSurfaces?.grass) {
        const seed=hash(section+side*31)%1;
        const near=side*(17+seed*2),far=side*(16.85+seed*1.8);
        const high=.46+seed*.58;
        const stalk=(s,offset,u,v)=>({...point(s,offset,v*high-.08),plantU:u,plantV:v});
        polygon([stalk(a,near,0,0),stalk(b,far,1,0),stalk(b,far,1,1),stalk(a,near,0,1)],"#eee6bd",1,"grass");
      }
    }
    if(pier) for(const side of [-1,1]) {
      const edge=side*(roadHalfWidth+3.3);
      polygon([point(a,edge,1.1),point(b,edge,1.1),point(b,edge,1.37),point(a,edge,1.37)],"#b7d6db");
      if(section%3===0) solid(point(a,edge),.16,.25,1.38,Array(5).fill("#778f9b"));
    }
    // Beyond the junction the same centreline is shared. Never overlay a
    // second copy above the chase camera or across a later jump.
    if(path)itineraryTrim(a,b,path,occupiedTier(path),depth);
    drawPavement(a,b,depth,orbital,fork,section,point,strip);
  }
  const roadsideSections=sections.filter(({a})=>a%24===0);
  for(const {a,depth} of roadsideSections) {
    if(forkAt(track,a,24) || canyonAt(track,a,36,16)) continue;
    if(track.index===5) fortressArchitecture(a);
    if(track.ascentStart!==null) launchTrackside(a);
    for(const side of [-1,1]) {
      const quietEnding=track.index<5 && a>track.length-(track.index===0 ? 155 : 230);
      if(!quietEnding) {
        drawVerge(a,side,depth);
        roadsideInstances(a,side,depth);
        drawParapet(a,side,depth);
      }
      if(!quietEnding && track.index!==4 && track.index!==errorWorld && track.index<9 && track.ascentStart===null) {
        scenery(a,side);
        sceneryAccent(a,side);
        if(a%48===0) roadside(a,side);
      }
      if(track.index===2 && !quietEnding) {
        const frame=track.index===2 ? ["#43a8ad","#2c6879","#31606e","#3d8690","#9ef9db"]
          : ["#675d98","#38375a","#353c59","#655885","#9f8bcd"];
        roadsideSolid(point(a,side*(roadHalfWidth+1.7)),.24,.4,9,frame);
        const launchZone=track.features.some(feature=>feature.kind==="jump" && a>=feature.lip-5 && a<feature.lip+360);
        const wide=roadHalfWidth+1.85;
        const canSpan=!launchZone && clearOfRoad(point(a),wide,a);
        if(side===1 && canSpan) solid(point(a),wide*2,.38,.23,frame,8.9);
        const lamp=point(a,side*(canSpan ? 8.8 : roadHalfWidth+2));
        const glow=Array(5).fill(track.index===2 ? "#b5fff1" : "#c2b6ff");
        if(canSpan) solid(lamp,1.6,.52,.125,glow,8.75);
        else roadsideSolid(lamp,1.2,.52,.125,glow,8.75);
      }
      if(!track.chapterTwo && track.index!==4 && a%48===24 && !quietEnding && depthForLamp(a)) courseLighting(a,side);
      if(track.index===3) {
        const shoulder=point(a,side*(roadHalfWidth+5.8));
        roadsideSolid(shoulder,1.7+(hash(a)%1)*2.3,2,.6,["#97bfd1","#537a99","#6d98b2","#9bc4d9","#d2edf5"]);
      }
    }
  }
  if(track.index===5) for(const hall of track.halls) {
    drawPalace(hall,start,end);
    for(const boundary of [hall.start,hall.end]) {
      if(boundary>=start && boundary<=end+4) castleGate(boundary);
    }
  }
  for(const bend of track.bends) if(bend.end>=start && bend.start-26<=end) bendMarkers(bend,start,end);
  if(run?.freeRace && state!=="menu") {
    const goal=freeRaceFinishDistance();
    if(goal>=start && goal<=end+4) {
      for(let lane=0;lane<12;lane++) for(let row=0;row<2;row++) {
        const left=-roadHalfWidth+lane*roadHalfWidth/6;
        const right=left+roadHalfWidth/6;
        const a=goal-2+row;
        strip(a,a+1,left,right,(lane+row)%2 ? "#151924" : "#edf5fa",.028);
      }
    }
  } else if(track.index!==1 && track.length>=start && track.length<=end+4) {
    if(track.index!==5 || run?.competition) gate(track.length);
  }

}

function arrivalDetails() {
  if(track.chapterTwo) return;
  const order=run?.memory ? memoryCareerOrder : careerOrder;
  const source=order[(order.indexOf(track.index)-1+order.length)%order.length];
  const color=arrivals[source].light;
  const frame=["#6f8195","#3b4962","#485772","#607086","#a2b3c4"];
  const lamps=Array(5).fill(color);
  for(const side of [-1,1]) {
    for(let s=24;s<=216;s+=36) {
      const edge=side*(roadHalfWidth+2.35);
      const beacon=point(s,edge);
      if(!clearOfRoad(beacon,1.4)) continue;
      solid(beacon,.64,.74,2.4,frame,-.46);
      solid(beacon,1.14,.97,.24,lamps,1.87);
      strip(s-3,s+3,side*(roadHalfWidth-.85)-.08,side*(roadHalfWidth-.85)+.08,color,curbHeight+.035);
    }
  }
}

function renderJoinedCourse(neighbor,ahead,distance,reveal=1) {
  const active=track;
  const activeCamera=camera;
  const endpoint=ahead ? point(active.length) : neighbor.points[neighbor.length];
  const turn=Math.atan2(camera.sin,camera.cos);
  const cos=Math.cos(endpoint.h), sin=Math.sin(endpoint.h);
  const heightDelta=endpoint.y-(ahead ? neighbor.points[0].y : active.points[0].y);
  const dx=camera.x-endpoint.x, dz=camera.z-endpoint.z;
  if(ahead) {
    camera={...camera,x:dx*cos-dz*sin,z:dx*sin+dz*cos,y:camera.y-heightDelta,
      sin:Math.sin(turn-endpoint.h),cos:Math.cos(turn-endpoint.h)};
  } else {
    camera={...camera,x:endpoint.x+camera.x*cos+camera.z*sin,
      z:endpoint.z-camera.x*sin+camera.z*cos,y:camera.y+heightDelta,
      sin:Math.sin(turn+endpoint.h),cos:Math.cos(turn+endpoint.h)};
  }
  track=neighbor;
  try {
    const at=ahead ? 0 : neighbor.length;
    if(reveal>.32) worldBackdrop(at);
    if(ahead && track.index===5 && reveal>.16) cloudKeep(reveal);
    if(ahead && track.ascentStart!==null) launchBackdrop(0,0);
    if(!ahead) endingScene(neighbor.length);
    if(ahead) {
      renderCourse(0,Math.min(neighbor.length,1250));
      if(reveal>.25 && track.index!==4) arrivalDetails();
    }
    else renderCourse(Math.max(0,Math.floor((neighbor.length-310-distance)/4)*4),neighbor.length);
  } finally {
    track=active;
    camera=activeCamera;
  }
}

function abyssRoad(s,sequence) {
  const breakAt=sequence.start;
  const fall=Math.max(0,sequence.time);
  const first=Math.max(0,Math.floor((s-68)/5)*5);
  const last=s+230;
  for(let a=first;a<last;a+=5) {
    if(!fall || a<breakAt-22) {
      strip(a,a+5,-roadHalfWidth-3,roadHalfWidth+3,"#535e83");
      strip(a,a+5,-roadHalfWidth,roadHalfWidth,track.road,.026);
      if(Math.floor((a-track.length)/5)%3!==1) strip(a,a+3,-.075,.075,"#e1e6f4",.037);
      for(const side of [-1,1]) strip(a,a+5,side*15-.23,side*15+.23,"#88e6f3",.18);
      continue;
    }
    for(let lane=-3;lane<3;lane++) {
      const seed=a*17+lane*31;
      const wait=clamp(Math.abs(a-breakAt)*.006+(hash(seed)%1)*.49,0,2.1);
      const time=Math.max(0,fall-wait);
      const drop=-time*time*(4+hash(seed+1)%1*3);
      const shift=time*(hash(seed+2)%1-.5)*11;
      const left=lane*5+shift;
      const tip=time*(hash(seed+3)%1-.5)*3;
      polygon([point(a,left,drop+tip),point(a,left+4.9,drop-tip),
        point(a+4.9,left+4.9,drop-tip-1.2*time),point(a+4.9,left,drop+tip-1.2*time)],
        lane%2 ? "#5d638a" : "#444b72");
    }
  }
}

function drawFortressCollapse(sequence) {
  const age=sequence.time-1.35;
  const explosion=Math.max(0,sequence.time-fortressBlastAt);
  const flight=.66*smoothMemory(age/1.92)+.34*smoothMemory(age/4.6);
  const center=point(sequence.start+225,112,26);
  const angle=center.h+2.48-flight*.68;
  const distance=mix(345,760,flight);
  const dx=Math.sin(angle)*distance, dz=Math.cos(angle)*distance;
  const rise=mix(125,490,flight);
  const heading=Math.atan2(-dx,-dz);
  const pitch=Math.atan2(rise-36,distance)+.017*Math.sin(explosion*29)*Math.exp(-explosion*2.3);
  camera={x:center.x+dx,y:center.y+rise,z:center.z+dz,sin:Math.sin(heading),cos:Math.cos(heading),
    pitchSin:Math.sin(pitch),pitchCos:Math.cos(pitch),rollSin:0,rollCos:1};
  focal=Math.min(height*.98,width*.78);
  const sky=ctx.createLinearGradient(0,0,0,height);
  sky.addColorStop(0,"#111a35");
  sky.addColorStop(.62,"#405674");
  sky.addColorStop(1,"#c0aac3");
  ctx.fillStyle=sky;
  ctx.fillRect(0,0,width,height);
  photographicSky(5,heading,.91);
  paintFortressSky(heading,0,.48*(1-smoothMemory((explosion-.25)/2.4)),false);
  paintCloudBank(heading,.96);
  abyssRoad(sequence.start,sequence);
  drawFortressWreck(center,explosion);
  if(depthRenderer) {
    depthRenderer.setVehicleVisible(false);
    depthRenderer.draw(ctx,canvas.width,canvas.height,width,height,focal,{...track,glassEye:camera},{x:-.39,y:.72,z:.57});
    depthRenderer.setVehicleVisible(true);
  }
  drawFortressBlastGlow(center,explosion);
}

// A shared field keeps the turbulent edges intact as each plume cools.
const collapseSprites=[];
function prepareCollapseSprites() {
  if(collapseSprites.length) return;
  const size=160;
  const field=new Float32Array(size*size);
  let seed=533;
  for(let grid=4,weight=1;grid<=128;grid*=2,weight*=.59) {
    const stride=grid+1;
    const values=Float32Array.from({length:stride*stride},()=>{
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;
      return seed/4294967296-.5;
    });
    for(let y=0;y<size;y++){
      const v=y*grid/size,row=v|0,b=smoothMemory(v-row);
      for(let x=0;x<size;x++) {
        const u=x*grid/size,col=u|0,a=smoothMemory(u-col),idx=row*stride+col;
        field[y*size+x]+=weight*mix(mix(values[idx],values[idx+1],a),
          mix(values[idx+stride],values[idx+stride+1],a),b);
      }
    }
  }
  for(const smoke of [false,true]){
    const sprite=document.createElement("canvas");
    sprite.width=sprite.height=size;
    const brush=sprite.getContext("2d");
    const pixels=brush.createImageData(size,size);
    for(let n=0;n<field.length;n++){
      const x=(n%size+.5)*2/size-1,y=((n/size|0)+.5)*2/size-1;
      const r=x*x+y*y,grain=field[n];
      const alpha=smoothMemory((.95-r)*4)*smoothMemory((.69-r+.48*grain)*2.5);
      const heat=clamp(.8-r*.91+.78*grain,0,1);
      const ash=clamp(47+grain*41+heat*26-y*20,24,115);
      pixels.data[n*4]=smoke?ash:117+heat*375;
      pixels.data[n*4+1]=smoke?ash*.88:8+heat*heat*292;
      pixels.data[n*4+2]=smoke?ash*.94:4+heat**5*212;
      pixels.data[n*4+3]=alpha*255;
    }
    brush.putImageData(pixels,0,0);
    collapseSprites.push(sprite);
  }
}

function collapsePlumes(center,time) {
  ctx.save();
  // From the streets, the foreground towers occlude this layer in the depth pass.
  const puff=(pos,radius,angle,smoke,opacity)=>{
    if(opacity<=.006 || pos.z<20) return;
    const x=width*.5+pos.x*focal/pos.z,y=height*.55-pos.y*focal/pos.z;
    const r=focal*radius/pos.z;
    if(x+r<0 || x-r>width || y+r<0 || y-r>height) return;
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle);
    ctx.globalAlpha=opacity;
    ctx.drawImage(collapseSprites[smoke],-r,-r,2*r,2*r);
    ctx.restore();
  };
  const plumes=[];
  for(let i=0;i<(simpleGraphics?26:50);i++){
    const f=hash(i+18)%1,angle=i*2.399963;
    const secondary=i%4===1;
    const age=time-(i===0 ? 0 : secondary ? .48+f*1.8 : f*.34);
    if(age<=0) continue;
    const spread=1-Math.exp(-age*2.7);
    const h=hash(i+241)%1;
    const dist=(i===0 ? 0 : (secondary?124:24)+h*163)*(.17+.83*spread);
    const p=view({x:center.x+Math.cos(angle)*dist+age*9,
      y:center.y+50+(f-.48)*145*spread+age*(22+31*h)-(secondary ? age*age*13:0),
      z:center.z+Math.sin(angle)*dist});
    const size=(i===0 ? 185 : (secondary?52:64)+h*82)*(spread+.086+age*.11);
    const roll=angle+Math.sin(i*18)*Math.log1p(age)*1.4;
    const fade=1-smoothMemory((age-3.3)/4);
    const heat=1-smoothMemory((age-.42-f*.8)/(1+h));
    plumes.push({p,size,roll,fade,heat});
  }
  plumes.sort((a,b)=>b.p.z-a.p.z);
  for(const {p,size,roll,fade,heat} of plumes) {
    puff(p,size*1.18,roll,1,fade*(.85-.61*heat));
    puff(p,size,roll,0,heat);
  }
  ctx.restore();
}

function drawFortressWreck(center,explosion) {
  prepareCollapseSprites();
  if(explosion<=0) {
    cloudKeep(1,center);
    return;
  }
  collapsePlumes(center,explosion);
  for(let i=0;i<324;i++) {
    const bearing=i*2.39996;
    const scatter=hash(i+185)%1;
    const small=i>=108;
    const far=i%9===0;
    const speed=13+scatter*87+(far ? 165+scatter*112 : 0);
    const radius=(hash(i+27)%1)*195+speed*Math.log1p(explosion*.39)/.39;
    const startHeight=-72+(hash(i+220)%1)*238;
    const rock={x:center.x+Math.cos(bearing)*radius,z:center.z+Math.sin(bearing)*radius,
      y:center.y+startHeight+(12+scatter*54+(far ? 72 : 0))*explosion-(13+hash(i+4)%1*22)*explosion**2,
      h:bearing+explosion*(.4+scatter*2)};
    const size=small ? 1.8+(hash(i+96)%1)*9 : 4+(hash(i+96)%1)*(i%6===0 ? 42 : 21);
    const eye=view(rock);
    if(eye.z<Math.max(size,6) || Math.abs(eye.x)>width*.5*eye.z/focal+size ||
       Math.abs(eye.y)>height*.56*eye.z/focal+size) continue;
    const edges=small ? 3 : 4+i%3;
    const narrow=i%5===0 ? .36 : 1;
    const tilt=Math.sin(rock.h*1.7)*size*.44;
    const rim=Array.from({length:edges},(_,j)=>{
      const angle=rock.h+(j+(hash(i*37+j+52)%1)*.43)*Math.PI*2/edges;
      const reach=size*(.29+(hash(i*23+j+91)%1)*.38);
      return {x:rock.x+Math.cos(angle)*reach,z:rock.z+Math.sin(angle)*reach*narrow,
        y:rock.y+Math.cos(angle)*tilt};
    });
    const tip={x:rock.x+Math.cos(rock.h)*size*.26,y:rock.y+size*.51+tilt*.45,
      z:rock.z+Math.sin(rock.h)*size*.26};
    const base={x:rock.x-Math.cos(rock.h)*size*.16,y:rock.y-size*.31,
      z:rock.z};
    const palette=i%4 ? keepSlate : keepTrim;
    for(let j=0;j<edges;j++) {
      const next=rim[(j+1)%edges];
      polygon([rim[j],next,tip],palette[j%palette.length]);
      if(j===0 && explosion<.65+scatter*3.8 && i%3!==0)
        polygon([next,rim[j],base],explosion<.6?"#ffde8b":"#ff5c26",1,"light");
      else polygon([next,rim[j],base],palette[(j+2)%palette.length]);
    }
    if(i%5===0 || far) {
      const step=Math.min(explosion,.11+scatter*.26);
      const length=step*speed/(1+explosion*.39);
      const tail={x:rock.x-Math.cos(bearing)*length,z:rock.z-Math.sin(bearing)*length,
        y:rock.y-step*(12+scatter*54+(far?72:0)-(13+hash(i+4)%1*22)*(2*explosion-step))};
      const p={x:rock.x+camera.cos*size*.19,y:rock.y,z:rock.z-camera.sin*size*.19};
      const q={x:2*rock.x-p.x,y:rock.y,z:2*rock.z-p.z};
      polygon([p,tail,q],"#ff732a",.8*(1-smoothMemory(explosion/5.4)),"light");
      polygon([rock,tail,p],"#ffe093",.89*(1-smoothMemory(explosion/3.5)),"light");
    }
  }
}

function drawFortressBlastGlow(center,explosion) {
  if(explosion>0 && explosion<6.4) {
    const blast=view({...center,y:center.y+74});
    const x=width/2+focal*blast.x/blast.z;
    const y=height*.55-focal*blast.y/blast.z;
    const scale=focal/blast.z;
    const radius=scale*(150+312*(1-Math.exp(-2*explosion)));
    const glow=ctx.createRadialGradient(x,y,0,x,y,radius);
    glow.addColorStop(0,"#fff9ea");
    glow.addColorStop(.22,"#ffcf91ed");
    glow.addColorStop(.56,"#f97042a0");
    glow.addColorStop(1,"#d7522d00");
    ctx.save();
    ctx.globalCompositeOperation="screen";
    ctx.globalAlpha=Math.min(1,1.4*Math.exp(-explosion*3.9)+.31*Math.exp(-explosion*.65));
    ctx.fillStyle=glow;
    ctx.fillRect(x-radius,y-radius,2*radius,2*radius);
    if(explosion<1.7) {
      // An oblique condensation front expands well beyond the fortress.
      const extent=(76+explosion*504)*scale;
      ctx.save();
      ctx.translate(x,y);
      ctx.scale(1,Math.max(.18,Math.abs(camera.pitchSin)));
      const shock=ctx.createRadialGradient(0,0,extent*.72,0,0,extent);
      shock.addColorStop(0,"#ffd8a600");
      shock.addColorStop(.75,"#ffd8a63b");
      shock.addColorStop(.87,"#fff1d6d6");
      shock.addColorStop(1,"#ffffef00");
      ctx.fillStyle=shock;
      ctx.globalAlpha=.8*(1-smoothMemory(explosion/1.7));
      ctx.fillRect(-extent,-extent,extent*2,extent*2);
      ctx.restore();
      ctx.globalAlpha=.74*Math.exp(-explosion*7);
      ctx.fillStyle="#ffede1";
      ctx.fillRect(0,0,width,height);
    }
    for(let band=0;band<3;band++){
      ctx.strokeStyle=["#ff8636","#ffc376","#fff2be"][band];
      ctx.lineWidth=1.1+.6*band;
      ctx.globalAlpha=.88*(1-smoothMemory((explosion-1.2)/5.2));
      ctx.beginPath();
      for(let i=band;i<(simpleGraphics?114:306);i+=3) {
        const h=hash(i+163)%1,angle=i*2.39996;
        const t=explosion-h*h*2.1;
        if(t<=0 || t>3.6) continue;
        const speed=(73+(hash(i+524)%1)*350)*scale;
        const travel=speed*Math.log1p(t*.76);
        const dx=Math.cos(angle),dy=Math.sin(angle)*.74;
        const sx=x+dx*travel,sy=y+dy*travel+(24+36*h)*scale*t*t;
        const tail=.034*speed/(1+t*.76);
        ctx.moveTo(sx,sy);
        ctx.lineTo(sx-dx*tail,sy-dy*tail-.068*(24+36*h)*scale*t);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
}

// A short pulse on ignition opens into two columns anchored to the four tips.
function drawBoostTrail(carPoint,remaining) {
  const age=run.quickTurbo.duration-remaining;
  // The valve opens fast. The initial jet expands once, then settles
  // into a compact, turbulent column. All timing follows actual fuel use.
  const pressure=1-smoothMemory((age-.065)/.235);
  const power=smoothMemory((age+.018)/.056)*smoothMemory(remaining/.13)*(1+.31*pressure);
  const length=(3.57+.79*pressure+.12*Math.sin(33*age)+.085*Math.sin(53*age))*
    (.22+.78*smoothMemory(age/.072))*(.36+.64*smoothMemory(remaining/.16));
  const slip=.18*Math.sin(run.heading-run.velocityHeading);
  if(depthRenderer) {
    depthRenderer.exhaustJets(age,length,power,slip);
    return;
  }
  // The Canvas renderer uses nested, lobed silhouettes with uneven tips.
  for(const side of [-1,1]){
    const jet=(x,u)=>carPoint(.78*side+x+slip*u*length,-2.28-length*u,.29+.035*length*u);
    for(let layer=0;layer<3;layer++){
      const w=.37+.037*pressure-.082*layer;
      const t=age*33+side*2.7+layer;
      const tail=.925-.158*layer+.053*Math.sin(t);
      const shell=[];
      for(let i=0;i<8;i++){
        const u=tail*i/8;
        const wave=Math.sin(t-i*1.84);
        shell.push(jet(-w*(.82+(.08+.115*u)*wave),u));
      }
      for(let j=-3;j<=3;j++)shell.push(jet(w*j/3,tail+.07*Math.sin(j*1.95+t)));
      for(let i=7;i>=0;i--){
        const u=tail*i/8;
        const wave=Math.cos(t-i*1.34);
        shell.push(jet(w*(.82+(.08+.115*u)*wave),u));
      }
      polygon(shell,layer===2?"#fff7ce":layer===1?"#ffb333":"#ff4712",Math.min(1,power*(layer===0?.58:.92)),"light");
    }
    for(const x of [-.115,.115])polygon([jet(x-.085,0),jet(x-.092,.22),jet(x,.36),
      jet(x+.086,.23),jet(x+.085,0)],"#b8eaff",Math.min(1,power),"light");
  }
}

function drawPlayerCar(car,carPoint,boosting=false) {
  if(depthRenderer?.vehicle) {
    depthRenderer.vehicle(view(car),view(carPoint(1,0,0)),view(carPoint(0,0,1)),view(carPoint(0,-1,0)),boosting);
  } else {
    for(const side of [-1,1]) {
      const wheel = {...car,x:car.x+side*.99*Math.cos(car.h),z:car.z-side*.99*Math.sin(car.h)};
      solid(wheel,.28,3.0,.57,Array(5).fill("#161c25"));
    }
    const paint=boosting ? ["#91baff","#ff82c7","#bbabff","#629cff","#e5b9ff"] :
      ["#c55913","#863013","#b34111","#ec6511","#ffac50"];
    solid(car,2.08,4.35,.45,paint,.24,"metal");
    polygon([carPoint(-1,-2.16,.7),carPoint(1,-2.16,.7),carPoint(.91,-1.15,.93),
      carPoint(-.91,-1.15,.93)],"#f98518",1,"metal");
    polygon([carPoint(-.97,2.16,.69),carPoint(.97,2.16,.69),carPoint(.77,.6,.98),
      carPoint(-.77,.6,.98)],"#f98518",1,"metal");
    const glass="#4e677f";
    polygon([carPoint(-.79,-1.18,.92),carPoint(.79,-1.18,.92),carPoint(.56,-.4,1.43),
      carPoint(-.56,-.4,1.43)],glass,1,"metal");
    polygon([carPoint(-.77,.61,.98),carPoint(.77,.61,.98),carPoint(.56,.27,1.43),
      carPoint(-.56,.27,1.43)],glass,1,"metal");
    polygon([carPoint(-.56,-.4,1.43),carPoint(.56,-.4,1.43),carPoint(.56,.27,1.43),
      carPoint(-.56,.27,1.43)],"#142231",1,"metal");
    for(const side of [-1,1]) {
      polygon([carPoint(side*.79,-1.18,.92),carPoint(side*.77,.61,.98),
        carPoint(side*.56,.27,1.43),carPoint(side*.56,-.4,1.43)],"#313f56",1,"metal");
      const panel=(a,b,ya,yb,h,z,color)=>polygon([carPoint(side*a,z,ya),carPoint(side*b,z,yb),
        carPoint(side*b,z,yb+h),carPoint(side*a,z,ya+h)],color,1,"light");
      panel(0,1,.45,.52,.154,-2.189,"#100f19");
      panel(0,.66,.554,.546,.037,-2.197,"#ff3029");
      panel(.66,.982,.546,.616,.037,-2.197,"#ff3029");
      panel(.38,.73,.488,.495,.019,-2.198,"#ff7665");
      panel(.405,.98,.247,.249,.179,-2.186,"#101520");
      for(const tip of [.617,.847]){
        panel(tip-.085,tip+.085,.273,.273,.143,-2.205,"#a9b3c7");
        panel(tip-.066,tip+.066,.29,.29,.109,-2.217,"#070b12");
      }
      for(let i=0;i<4;i++){
        const z=-1.33-.156*i,y=.938+.227*(z+1.15);
        polygon([carPoint(0,z,y),carPoint(side*.44,z,y),carPoint(side*.46,z-.079,y-.019),
          carPoint(0,z-.079,y-.019)],"#1c2938",1,"metal");
      }
    }
    polygon([carPoint(-.30,-2.19,.35),carPoint(.30,-2.19,.35),carPoint(.30,-2.19,.48),
      carPoint(-.30,-2.19,.48)],"#b2bdcc",1,"light");
  }
  const {wing,exhaust,suspension}=garage.levels;
  const at=(x,z,y)=>({...carPoint(x,z,y),h:car.h,slope:car.slope});
  if(wing || !depthRenderer) {
    const top=1.17+wing*.016;
    const carbon=landmarkPalette("#21262f");
    for(const side of [-1,1]) {
      if(!depthRenderer)solid(at(side*.58,-1.85,.76),.08,.16,top-.76,carbon,0,"metal");
      solid(at(side*(1.06+wing*.019),-1.965,top-.135),.044,.34,.179,carbon,0,"metal");
    }
    solid(at(0,-1.964,top),2.15+wing*.038,.114+.014*wing,.032,carbon,0,"metal");
  }
  if(exhaust) {
    const pipe=landmarkPalette(["#c1aab8","#adb9d0","#8ec8e0","#82a9de","#9a9ee0"][exhaust-1]);
    for(const side of [-1,1]){
      solid(at(side*.78,-2.30,.16),.397,.12,.016+.003*exhaust,pipe,0,"metal");
      for(const tip of [.665,.895])solid(at(side*tip,-2.238,.369),.125,.193,.02,pipe,0,"metal");
    }
  }
  if(suspension) {
    const caliper=landmarkPalette(["#e4ae53","#ef7956","#9a80f4","#67b8e7","#7be0c2"][suspension-1]);
    for(const side of [-1,1]) for(const axle of [-1.42,1.4]) {
      solid(at(side*1.15,axle+.12,.25),.055,.14,.19,caliper,0,"metal");
    }
  }
}

// The turntable stays in the showroom only. Keep immutable world points
// between frames and submit to the same two metal and light batches as before.
let presentationDeck;
function makePresentationDeck(){
  const faces=[], count=96, step=2*Math.PI/count;
  const pos=(r,az,y)=>({x:r*Math.sin(az),y,z:r*Math.cos(az)});
  const up=Array(4).fill({x:0,y:1,z:0});
  const join=(r,t,y,h,a,b,color,kind="metal")=>{
    faces.push([[pos(r,a,y),pos(t,a,h),pos(t,b,h),pos(r,b,y)],color,kind,y===h?up:undefined]);
  };
  for(let i=0;i<count;i++){
    const a=step*i,b=a+step;
    const ribbon=i<24||i>69?"#fde4c2":i<48?"#8ee6ff":"#d9b5ff";
    faces.push([[{x:0,y:-.018,z:0},pos(3.46,a,-.018),pos(3.46,b,-.018)],"#38435a","showDeck",up.slice(0,3)]);
    join(3.46,3.53,-.018,-.073,a,b,"#96aac0");
    join(3.53,3.53,-.073,-.28,a,b,"#283247");
    join(3.53,3.68,-.28,-.356,a,b,"#435572");
    join(3.532,3.532,-.126,-.157,a,b,ribbon,"light");
    join(3.29,3.32,-.013,-.013,a,b,ribbon,"light");
    join(3.08,3.262,-.014,-.014,a,b,"#19233c");
    join(i%4?3.19:3.105,3.25,-.008,-.008,a,a+.008,i%4?"#7989af":ribbon,"light");
    if(i%3!==2)join(3.82,3.84,-.352,-.352,a,b,"#7889ad","light");
    if(i%8===0)join(3.7,9.68,-.351,-.351,a,a+.002,"#62739a");
  }
  return faces;
}
function drawGarage(dt) {
  garageTime+=dt;
  const angle=garageTime*Math.PI/10-.82;
  const aspect=width/height;
  const radius=7.45;
  const altitude=radius*.295;
  const pitch=Math.atan2(altitude-(aspect<.8?.54:.33),radius);
  const sin=Math.sin(angle), cos=Math.cos(angle);
  camera={x:-sin*radius,y:altitude,z:-cos*radius,sin,cos,
    pitchSin:Math.sin(pitch),pitchCos:Math.cos(pitch),rollSin:0,rollCos:1};
  focal=Math.min(height*.995,width*(aspect<.8?1.12:.605));
  const light=ctx.createRadialGradient(width*.5,height*.46,0,width*.5,height*.46,Math.max(width,height)*.68);
  light.addColorStop(0,"#4c6290");
  light.addColorStop(.42,"#263951");
  light.addColorStop(.72,"#1d1937");
  light.addColorStop(1,"#080d18");
  ctx.fillStyle=light;
  ctx.fillRect(0,0,width,height);

  const floor={x:0,y:-.50,z:0,h:0};
  solid(floor,42,42,.14,landmarkPalette("#151b2c"),0,"metal");
  presentationDeck??=makePresentationDeck();
  for(const [points,tint,material,normals] of presentationDeck)polygon(points,tint,1,material,normals);
  const frame=landmarkPalette("#2e3a59");
  for(let i=0;i<24;i++){
    const bearing=i*Math.PI/12,x=Math.sin(bearing),z=Math.cos(bearing);
    if(sin*x+cos*z<-.76)continue;
    const p={x:x*11,y:-.36,z:z*11,h:bearing};
    const pearl=landmarkPalette(i%3===0?"#ffaecb":i%3===1?"#85c6ff":"#dbc3ff");
    solid(p,2.87,.18,.36,frame,0,"metal");
    solid({...p,x:x*10.87,z:z*10.87},2.83,.03,.04,pearl,.23,"light");
    const fin=2.4+(i%3===1?1.2:0);
    solid(p,.28,.28,fin,frame,.36,"metal");
    solid({...p,x:x*10.845,z:z*10.845},.07,.022,fin-.25,pearl,.45,"light");
  }
  const car={x:0,y:0,z:0,h:0};
  drawPlayerCar(car,(right,forward,up)=>({x:right,y:up,z:forward}));
  depthRenderer?.draw(ctx,canvas.width,canvas.height,width,height,focal,tracks[0],{x:-.42,y:.82,z:.38});
}

// Each pass uses a different stretch and viewing angle for the same maps.
const homePreviewShots=[
  [[280,130,100,-24],[.46,185,125,32]],
  [[400,115,71,28],[-270,160,98,-20]],
  [[315,77,35,-25],[-470,125,66,28]],
  [[.25,170,119,34],[.68,205,138,-26]],
  [[380,7,7,-13],[.57,8,8,15]],
  [[820,265,156,30,"fortress"],[.42,154,101,-28]],
  [[.24,143,95,-25],[-610,145,92,27]],
  [[.22,115,74,28],[.66,154,93,-28]],
  [[.18,146,94,-24],[.59,182,119,30]],
  [[540,164,112,34],[.55,186,113,-24]],
  [[660,158,99,-30],[.63,184,121,27]]
];

function drawHomePreview(dt,fixedCity=false) {
  const previewDuration=8;
  homePreviewTime=(homePreviewTime+dt)%64;
  const age=4+4*Math.sin(homePreviewTime*Math.PI/32);
  const previousTrack=track;
  track=tracks[fixedCity ? 0 : homeBackgroundMap];
  try {
    if(track.index===4) {
      const station=1040+age*5;
      const target=point(station);
      const angle=point(1040).h+(.50+(age-4)*.017);
      const radius=225, altitude=245;
      const pitch=Math.atan2(altitude,radius);
      focal=height*.82;
      depthRenderer?.setVehicleVisible(false);
      draw(station,{
        x:target.x-Math.sin(angle)*radius,y:target.y+altitude,
        z:target.z-Math.cos(angle)*radius,sin:Math.sin(angle),cos:Math.cos(angle),
        pitchSin:Math.sin(pitch),pitchCos:Math.cos(pitch),rollSin:0,rollCos:1
      });
      return;
    }

    const [location,radius,altitude,angleOffset,landmark]=homePreviewShots[track.index][0];
    const indoors=track.index===4;
    const start=location<0 ? track.length+location : location<1 ? track.length*location : location;
    const station=start+age*(indoors ? 3 : 9);
    const target=landmark==="fortress" ? fortressCenter() : point(station);
    const angle=point(start).h+(angleOffset+(age-previewDuration/2)*(indoors ? 1.5 : 2.1))*Math.PI/180;
    const pitch=Math.atan2(altitude,radius);
    focal=height*.82;
    depthRenderer?.setVehicleVisible(false);
    draw(station,{
      x:target.x-Math.sin(angle)*radius,
      y:target.y+altitude,
      z:target.z-Math.cos(angle)*radius-(landmark ? age*3 : 0),
      sin:Math.sin(angle),cos:Math.cos(angle),
      pitchSin:Math.sin(pitch),pitchCos:Math.cos(pitch),
      rollSin:0,rollCos:1
    });
  } finally {
    depthRenderer?.setVehicleVisible(true);
    track=previousTrack;
  }
  const opacity=0;
  if(opacity>0) {
    ctx.fillStyle="rgba(10,17,36,"+opacity*.9+")";
    ctx.fillRect(0,0,width,height);
  }
}

function drawCityFortressCollapse(sequence) {
  const previous=track;
  const age=sequence.time-fortressCityCut;
  const explosion=age-.78;
  track=tracks[0];
  try {
    const street=point(38+age*5.6,2.9*Math.sin(age*.48));
    const center=point(815,38,305);
    const x=center.x-street.x, z=center.z-street.z;
    const heading=Math.atan2(x,z);
    const shake=explosion>0 ? .012*Math.sin(explosion*34)*Math.exp(-explosion*2) : 0;
    const pitch=-.19+shake+.067*smoothMemory((age-2.7)/5.3);
    camera={x:street.x,y:street.y+7.5,z:street.z,sin:Math.sin(heading),cos:Math.cos(heading),
      pitchSin:Math.sin(pitch),pitchCos:Math.cos(pitch),rollSin:0,rollCos:1};
    focal=Math.min(height*.94,width*.8);
    const sky=ctx.createLinearGradient(0,0,0,height);
    sky.addColorStop(0,"#0e1530");
    sky.addColorStop(1,"#805875");
    ctx.fillStyle=sky;
    ctx.fillRect(0,0,width,height);
    drawPanorama(heading);
    paintFortressSky(heading,0,1-smoothMemory(explosion/2.4),false);
    worldBackdrop(65);
    renderCourse(12,520);
    drawFortressWreck(center,explosion);
    if(depthRenderer) {
      depthRenderer.setVehicleVisible(false);
      depthRenderer.draw(ctx,canvas.width,canvas.height,width,height,focal,{...track,glassEye:camera},{x:-.39,y:.72,z:.57});
      depthRenderer.setVehicleVisible(true);
    }
    drawFortressBlastGlow(center,explosion);
  } finally {
    track=previous;
  }
}

function drawFortressStars(carPoint,intensity) {
  const colors=["#73d9ff","#ad91ff","#ff88cf","#ffd575"];
  for(const [index,color] of colors.entries()) {
    const angle=sceneTime*1.65+index*Math.PI/2;
    const project=phase=>{
      const p=view(carPoint(Math.cos(phase)*3.4,Math.sin(phase)*3.35,1.5+Math.sin(phase*2)*.46));
      const depth=Math.max(1,p.z);
      return {x:width*.5+focal*p.x/depth,y:height*.55-focal*p.y/depth,size:clamp(focal*.29/depth,4,16)};
    };
    const star=project(angle);
    ctx.save();
    ctx.strokeStyle=color;
    ctx.shadowColor=color;
    ctx.shadowBlur=12;
    ctx.lineWidth=1.8;
    ctx.globalAlpha=.53*intensity+.18;
    ctx.beginPath();
    for(let i=0;i<=9;i++) {
      const p=project(angle-i*.063);
      if(i===0) ctx.moveTo(p.x,p.y);
      else ctx.lineTo(p.x,p.y);
    }
    ctx.stroke();
    ctx.globalAlpha=1;
    ctx.fillStyle=color;
    ctx.beginPath();
    for(let i=0;i<8;i++) {
      const direction=i*Math.PI/4;
      const radius=star.size*(i%2===0 ? 1 : .29);
      ctx.lineTo(star.x+Math.sin(direction)*radius,star.y-Math.cos(direction)*radius);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function makeRival(distance=0) {
  return {s:distance,speed:0,lane:5.5,contact:false};
}

function advanceRival(dt) {
  const rival=run.rival;
  if(rival.opening && run.elapsed<rivalOpeningDuration) {
    const time=run.elapsed;
    const lead=time<4 ? mix(-7,26,smoothMemory(time/4)) :
      mix(26,-28,smoothMemory((time-4)/(rivalOpeningDuration-4)));
    rival.s=clamp(run.s+lead,0,track.length-6);
    rival.lane=5.5;
    rival.speed=run.speed;
    return;
  }
  const remaining=track.length-run.s;
  const finishRush=smoothMemory(1-remaining/290);
  const gap=run.s-rival.s;
  const targetGap=mix(95,7,finishRush);
  const pace=clamp(run.speed+paceScale*((gap-targetGap)*mix(.62,2.3,finishRush)-18*(1-finishRush)),0,
    mix(topSpeedLimit,topSpeedLimit+95*vehicleSpeedFactor,Math.sqrt(finishRush))*run.speedScale);
  rival.speed=mix(rival.speed,pace*.94,1-Math.exp(-5*dt));
  rival.lane=mix(rival.lane,5.5+Math.sin(rival.s*.007)*1.8,1-Math.exp(-2*dt));

  const next=Math.min(track.length,rival.s+rival.speed*dt);
  const approach=forkAt(track,run.s);
  const shift=approach && run.s<approach.nose && !run.forkSide ? forkOffsetAt(approach,rival.s) : 0;
  const fork=run.forkSide===-1 && approach;
  const shared=!separateTier(run.pathFork,1) && (!fork || forkOffsetAt(fork,run.s)<.1);
  const touching=shared && run.speedScale===1 && Math.abs(rival.s-run.s)<4.4 && Math.abs(rival.lane+shift-run.lateral)<2.05 && !run.airborne;
  if(touching && !rival.contact) {
    run.speed*=.96;
    run.impact=Math.max(run.impact,.22);
    sound?.play("scrape",.26);
  }
  rival.contact=touching;
  rival.s=next;
}

function drawRival(distance,rival=run.rival) {
  if(!rival || Math.abs(rival.s-distance)>310) return false;
  const branch=rival===run.core?.blocker ? run.pathSide||run.forkSide||1 :
    track.fork ? Math.sign(rival.baseLane??rival.lane) || 1 : 0;
  const path=itinerary(track,rival.s);
  if(path && rival.s>path.nose && rival.s<path.merge-8 &&
      (separateTier(path,branch) || !occupiedTier(path) && rival.s>path.end))return false;
  const car=rivalPose(rival.s,rival.lane,.11,branch);
  if(rival.color && depthRenderer?.rivalVehicle) {
    const right=rivalPose(rival.s,rival.lane+1,.11,branch);
    const up={...car,y:car.y+1};
    const gap=canyonAt(track,rival.s);
    const slope=gap ? clamp(flightArc(gap,rival.s,branch).speed*.011,-.33,.33) :
      (point(rival.s+1,0,0,branch).y-point(rival.s-1,0,0,branch).y)/2;
    const back={x:car.x-Math.sin(car.h),y:car.y-slope,
      z:car.z-Math.cos(car.h)};
    depthRenderer.rivalVehicle(view(car),view(right),view(up),view(back),rival.color);
    return;
  }
  const paint=["#75497d","#3e2a58","#452858","#8f5897","#b783ba"];
  if(rival.color) paint[0]=paint[3]=paint[4]=rival.color;
  solid(car,rival.color ? 2.08 : 2.05,rival.color ? 4.35 : 4.5,.65,paint,.18,"metal");
  solid(car,1.64,2.1,.55,["#67829d","#372f52","#372f52","#67829d","#8499ad"],.77,"metal");
  for(const side of [-1,1]) {
    const lamp=rivalPose(rival.s-2.27,rival.lane+side*.65,.52,branch);
    solid(lamp,.51,.14,.15,Array(5).fill("#ff89df"),0,"light");
  }
}

const baseHalfWidth=18.3;

function basePoint(distance,offset,up) {
  if(distance>=0) {
    const drop=itinerary(track,distance) ? starProfile(distance).drop : 0;
    return point(distance,offset,up-drop,0);
  }
  const entrance=point(0,offset,up);
  return {...entrance,x:entrance.x+Math.sin(entrance.h)*distance,
    z:entrance.z+Math.cos(entrance.h)*distance};
}

// A shared cross-section at each road sample keeps the glazing continuous on bends.
function starProfile(s) {
  const index=track.starProfiles ??= new Map();
  if(index.has(s)) return index.get(s);
  const open=1-smoothMemory((s-track.cloudClimb+152)/138);
  const district=landscapeBand(s,1,308,102);
  const d=Math.abs(point(s+26,0,0,0).h-point(s-26,0,0,0).h);
  const widen=(1-smoothMemory(d/.56))*open;
  // Open one continuous vaulted bay for both decks. Sink the metal
  // floor before the lower lane descends. Both ends meet the old shell
  // with zero displacement and zero widening rate.
  const fork=forkAt(track,s);
  const spread=fork ? forkOffsetAt(fork,s) : 0;
  const phase=spread ? spread/fork.width : 0;
  const tier=itinerary(track,s);
  const separation=tier?tierHeight(track,s):0;
  const drop=Math.max(phase ? (fork.lift+4.8)*phase : 0,separation*1.38);
  const gallery=baseHalfWidth+(9.8+district*8.85)*widen;
  const edge=gallery+spread;
  let headroom=Math.max(phase ? fork.lift*phase*.54 : 0,separation*.92);
  const launches=track.starLaunches??=track.features.filter(r=>r.big);
  for(const r of launches){
    if(r.canyon){
      const c=r.canyon;
      if(s>c.lip-92 && s<c.end+78)
        headroom+=45*smoothMemory((s-c.lip+92)/80)*smoothMemory((c.end+78-s)/70);
      continue;
    }
    if(s<r.start-48 || s>r.lip+216)continue;
    headroom+=7.2*smoothMemory((s-r.start+48)/82)*smoothMemory((r.lip+216-s)/90);
  }
  const height=13+(24+district*15)*open+drop+headroom;
  const p={edge,height,open,drop,rise:(6.6+district*4.5)*open};
  index.set(s,p);
  return p;
}

function starRib(s,profile,near) {
  const {edge,height,rise}=profile;
  const major=s%192===0;
  const half=major ? 1.22 : .54;
  const metal=major ? "#8196b2" : "#5d7292";
  const arc=(side,t,inset,depth)=>{
    const x=edge*Math.cos(t);
    const y=height-7+(rise+7)*Math.sin(t);
    const p=basePoint(s,side*(x-inset*Math.cos(t)),y-inset*Math.sin(t));
    p.x+=Math.sin(p.h)*depth;
    p.z+=Math.cos(p.h)*depth;
    return p;
  };
  const count=near ? 9 : 5;
  for(const side of [-1,1]) {
    const col=basePoint(s,side*(edge-.21),-.14);
    const frame=["#67849f","#3f5372","#364765","#72849b","#a7b9ce"];
    const band=side>0 ? "#ffce9e" : "#87eafa";
    solid(col,major ? 1.2 : .82,2*half,height-6.54,frame,0,"metal");
    if(near) {
      solid(col,major ? 2.05 : 1.38,2*half+.72,3.6,frame,0,"metal");
      solid(col,major ? 2.14 : 1.52,2*half+.82,.12,Array(5).fill(band),3.5,"light");
      solid(basePoint(s,side*(edge-(major ? .88 : .67)),3.53),.095,.21,height-10.3,Array(5).fill(band),0,"light");
    }
    for(let i=0;i<count;i++) {
      const low=i*Math.PI*.5/count,high=(i+1)*Math.PI*.5/count;
      const at=(t,offset,z)=>arc(side,t,offset,z);
      const a=at(low,1,-half),b=at(high,1,-half);
      polygon([at(low,-.1,-half),at(high,-.1,-half),b,a],metal,1,"metal");
      polygon([a,b,at(high,1,half),at(low,1,half)],"#314665",1,"metal");
      if(near || major) polygon([at(low,.74,-half-.04),at(high,.74,-half-.04),
        at(high,.91,-half-.04),at(low,.91,-half-.04)],band,1,"light");
    }
  }
}

function baseSection(a,b) {
  const A=starProfile(a),B=starProfile(b);
  const menu=state==="menu", near=view(point(a)).z<234 && !simpleGraphics;
  const shell=(x,y,u,v,x1,y1,u1,v1,color,kind="metal",opacity=1)=>
    polygon([basePoint(a,x,y),basePoint(b,x1,y1),basePoint(b,u1,v1),basePoint(a,u,v)],color,opacity,kind);
  shell(-A.edge,-.14,A.edge,-.14,-B.edge,-.14,B.edge,-.14,"#405776");
  const open=Math.min(A.open,B.open);
  for(const side of [-1,1]) {
    const x=side*A.edge,u=side*B.edge;
    const tint=side<0 ? "#84e7ff" : "#ffd19a";
    shell(x,-.15,x,1.12,u,-.15,u,1.12,"#374b64");
    shell(x-side*.03,1.13,x-side*.03,1.24,u-side*.03,1.13,u-side*.03,1.24,tint,"light");
    if(menu) continue;
    const opacity=.042+.958*(1-open);
    shell(x,1.12,x,A.height,u,1.12,u,B.height,open>.01 ? "#7998be" : "#354560",
      open>.01 ? "light" : "metal",opacity);
    // Shoulder edge beams and the vaulted glass form a single continuous envelope.
    const v=x*.64,w=u*.64;
    shell(x,A.height,v,A.height+A.rise*.83,u,B.height,w,B.height+B.rise*.83,
      open>.01 ? "#6baae0" : "#38475e",open>.01 ? "light" : "metal",opacity);
    shell(v,A.height+A.rise*.83,0,A.height+A.rise,w,B.height+B.rise*.83,0,B.height+B.rise,
      open>.01 ? "#849dcc" : "#38475e",open>.01 ? "light" : "metal",opacity);
    const seams=[[x,A.height,u,B.height],[v,A.height+A.rise*.83,w,B.height+B.rise*.83]];
    for(const [r,y,t,z] of seams) {
      shell(r,y-.48,r-side*.54,y-.48,t,z-.48,t-side*.54,z-.48,"#435573");
      shell(r,y-.52,r-side*.11,y-.52,t,z-.52,t-side*.11,z-.52,tint,"light");
    }
    if(near) {
      const lane=side*15.73;
      shell(lane,.014,lane+side*.19,.014,lane,.014,lane+side*.19,.014,tint,"light");
      shell(x-side*.54,1.31,x,1.31,u-side*.54,1.31,u,1.31,"#91a7ba");
      if(a%16===0 && open>.2) {
        solid(basePoint(a,x-side*.055,1.21),.16,.19,A.height-1.21,
          ["#86a0ba","#556882","#51657d","#7899b9","#aec9e7"],0,"metal");
      }
    }
  }
  if(menu) return;
  if(!simpleGraphics && depthRenderer && !track.chapterTwo) {
    if(a%96===0 && open>.55) starGallery(a,A);
    if(a%16===0 && open<.1 && a+16<=track.length) starServiceBay(a);
  } else if(a%96===0 && open>.02) starRib(a,A,near);
  if(open<.1 && a%16===0) {
    const beam=["#67778d","#334255","#506488","#566984","#98b4d5"];
    solid(basePoint(a,0,A.height-.6),A.edge*2,1.15,.6,beam,0,"metal");
    solid(basePoint(a,0,A.height-.69),A.edge*1.39,.46,.095,Array(5).fill("#b3eaff"),0,"light");
  }
}

function drawFinishPortal(distance=track.length) {
  const outer=track.index===4 ? "#8eabff" : "#ff747c";
  const inner=track.index===4 ? "#d9fcff" : "#ffd8db";
  const segments=48;
  const ring=(step,r,z)=> {
    const angle=step/segments*Math.PI*2;
    return point(distance+z,Math.cos(angle)*16.4*r,6.5+Math.sin(angle)*7.1*r);
  };
  const center=point(distance,0,6.5);
  for(let step=0;step<segments;step++) {
    polygon([ring(step,1,0),ring(step+1,1,0),ring(step+1,.84,0),ring(step,.84,0)],outer,1,"light");
    polygon([ring(step,.88,-.08),ring(step+1,.88,-.08),ring(step+1,.85,-.08),ring(step,.85,-.08)],inner,1,"light");
    const glow=.56+.14*Math.sin(sceneTime*2+step*.39);
    polygon([center,ring(step,.85,0),ring(step+1,.85,0)],outer,glow,"light");
  }
}

function baseEndWall(distance) {
  const edge=baseHalfWidth;
  polygon([basePoint(distance,-edge,-.14),basePoint(distance,edge,-.14),
    basePoint(distance,edge,17),basePoint(distance,-edge,17)],"#455372",1,"metal");
}

const panoramas=new Map();
const vistaBeacons=[[0,593,44,628,78,628,101,593,129,628,163,628,213,490,231,628,282,641,299,628,333,628,367,628,401,561,418,628,452,628,505,625,520,628,554,628,588,628,698,643,726,642,756,602,795,628,831,581,844,502,887,481,896,481,942,590,1023,652,1048,632,1065,632,1101,651,1133,632,1167,632,1184,632,1247,581,1248,581,1303,632,1320,632,1354,632,1385,613,1414,623,1448,578,1473,632,1512,585,1539,481,1575,632,1609,632,1643,632,1878,634,1889,636,1946,638,1955,640,2007,646,2028,618,2069,623,2091,548,2118,650,2162,653,2177,571,2219,438,2244,372,2276,533,2334,468,2336,468,2372,613,2420,650,2480,648,2509,639,2590,653,2619,601,2642,640,2677,536,2712,592,2747,617,2754,398,2798,617,2816,617,2849,617,2883,617,2917,617,2954,557,2985,617,3019,617,3053,617,3087,617,3104,617,3163,553,3172,617,3206,617,3240,617,3274,617,3302,503,3343,424,3367,503,3392,503,3425,636,3487,604,3490,605,3583,627,3605,601,3629,484,3650,529,3705,406,3742,467,3769,606,3776,518,3814,648,3890,640,3924,627,3958,637,3975,637,4009,637,4043,637,4087,586,4096,637,4128,637,4162,637,4216,569,4255,616,4264,637,4314,398,4336,494,4381,571,4406,498,4446,595,4463,595,4501,616,4570,641,4587,650,4671,651,4696,579,4718,600,4767,543,4769,467,4831,396,4832,396,4920,450,4928,471,5010,638,5030,644,5098,636,5197,626,5308,632,5326,643,5350,594,5393,615,5418,594,5450,541,5486,594,5530,634,5566,437,5581,337,5623,508,5633,390,5668,400,5724,558,5730,553,5860,634,5913,610,5930,645,5959,620,5996,452,6025,389,6054,527,6105,432,6112,481,6172,564,6184,571,6280,633,6445,621,6464,624,6557,644,6581,621,6619,618,6634,609,6661,650,6708,478,6746,553,6764,627,6792,568,6826,634,6860,634,6911,634,6912,634,6947,569,6979,634,7032,627,7047,634,7081,634,7118,653,7159,628,7168,631,7200,646,7263,650,7280,590,7309,640,7330,460,7423,582,7426,611,7457,620,7494,625,7626,648,7715,643,7798,615,7834,593,7851,593,7897,580,7907,565,7963,368,7997,330,8022,365,8040,393,8080,365,8119,469,8140,527,8174,593],[],[189,582,204,606,246,481,287,475,288,474,323,564,354,564,384,585,1151,538,1161,500,1197,559,1218,559,1262,559,1281,363,1338,356,1346,559,1382,559,1424,559,1452,559,1482,568,1911,520,2077,530,2081,588,2123,572,2154,425,2205,406,2219,572,2247,572,2316,613,2365,576,2368,573,2409,549,3382,563,3396,563,3428,377,3458,427,3491,396,3541,563,3559,587,3678,614,3680,618,4284,591,4293,574,4339,535,4352,551,4393,579,4422,551,4460,551,4506,517,4539,366,4553,476,4576,529,4610,551,4641,551,4676,551,4704,551,4747,576,5422,585,5457,565,5483,451,5516,450,5542,515,5659,543,5669,545,6257,625,6733,585,6772,559,6793,559,6821,559,6879,422,6888,416,6925,558,6947,559,6989,559,7035,569,7052,546,7072,566,7653,583,7710,501,7722,455,7757,450,7800,566,7809,583],[],[0,606,52,537,82,646,101,606,135,606,189,358,194,358,237,606,271,606,288,606,323,530,382,633,386,621,733,649,738,625,782,610,829,519,854,430,866,415,926,650,938,462,965,646,1014,640,1036,633,1069,632,1111,631,1148,639,1181,573,1188,632,1222,632,1256,632,1280,630,1341,632,1345,561,1392,632,1409,632,1455,519,1486,451,1505,519,1536,564,1587,613,1649,654,1790,643,1792,643,1843,621,1860,625,1889,600,1926,591,1982,628,1994,476,2030,547,2111,623,2112,623,2158,650,2180,629,2333,649,2354,649,2421,652,2463,605,2490,602,2510,649,2533,604,2591,526,2618,464,2631,526,2668,547,2703,604,2720,604,2754,604,2803,543,2822,604,2856,604,2890,604,2924,604,3005,633,3022,643,3082,652,3143,645,3193,643,3210,620,3258,643,3291,482,3320,375,3336,458,3374,540,3412,496,3441,646,3456,640,3532,653,3642,639,3679,630,3680,630,3713,630,3747,630,3781,630,3832,630,3849,630,3875,581,3933,456,3960,377,3973,456,4002,630,4036,630,4072,572,4104,630,4138,630,4173,648,4206,630,4224,630,4257,630,4343,590,4367,573,4414,647,4444,289,4459,296,4484,367,4518,463,4555,428,4581,632,4677,647,4763,625,4771,630,4819,650,4852,613,4892,523,4902,471,4945,548,4984,635,5018,609,5035,609,5069,609,5103,609,5120,609,5154,609,5184,540,5222,609,5256,609,5290,609,5324,609,5352,560,5376,609,5409,609,5443,609,5477,609,5511,609,5549,481,5594,410,5629,326,5636,352,5664,410,5716,422,5749,530,5773,632,5794,649,5834,637,5856,642,5893,620,5927,620,5961,620,5995,620,6030,561,6063,620,6080,620,6114,620,6168,561,6182,620,6233,420,6243,420,6273,346,6308,585,6360,425,6399,624,6403,575,6437,652,6529,646,6719,476,6724,476,6769,408,6784,476,6819,476,6879,582,6897,566,6963,630,7006,633,7014,630,7048,630,7082,630,7127,500,7159,428,7172,500,7228,571,7235,630,7269,630,7303,630,7354,630,7385,561,7405,630,7439,630,7456,630,7490,630,7543,647,7558,630,7592,630,7619,637,7671,631,7708,523,7712,523,7747,580,7822,367,7864,284,7877,367,7907,367,7949,377,7977,472,8123,606,8140,606,8174,606],[56,615,74,614,273,637,319,605,339,537,377,569,391,481,419,481,476,580,481,543,575,618,593,623,848,587,890,608,911,549,955,502,967,538,1008,577,1041,603,1180,606,1210,547,1222,542,1257,530,1302,420,1326,412,1356,488,1390,503,1421,534,1455,601,1912,586,1930,590,1968,566,2003,523,2035,499,2064,540,2091,579,2116,621,2265,605,2342,585,2611,635,2631,547,2684,575,2711,453,2733,399,2762,377,2797,475,2840,633,2868,573,2892,644,2912,645,2944,645,3003,616,3009,645,3040,645,3072,645,3104,645,3162,611,3185,645,3223,499,3246,501,3273,577,3319,597,3328,637,3703,553,3712,593,3757,632,3807,563,3821,514,3840,508,3872,593,3913,567,3936,593,3968,593,4000,593,4032,593,4064,593,4096,593,4132,570,4160,593,4192,593,4251,547,4414,602,4419,629,4504,478,4528,490,4557,537,4597,646,4621,614,4824,633,4886,631,4900,639,4943,529,4962,508,5022,630,5026,650,5112,618,5130,621,5502,566,5520,563,5599,549,5624,516,5647,420,5668,414,5718,542,5734,579,5847,619,5886,647,5912,558,5944,642,5973,574,6015,374,6042,411,6054,456,6082,518,6127,641,6148,582,6176,648,6403,606,6558,646,6588,583,6606,547,6646,514,6687,528,6715,561,6722,599,6876,620,7001,603,7098,617,7116,555,7153,505,7192,459,7202,498,7250,566,7268,617,7374,565,7392,578,7424,612,7456,612,7488,612,7520,612,7554,591,7584,612,7616,612,7648,612,7680,612,7726,588,7744,612,7802,566,7820,578,7869,634,7880,567,7916,549,7952,560,7995,642,8005,606],[10,570,45,637,93,457,118,404,132,401,189,629,200,633,232,637,266,637,319,638,326,642,367,647,409,650,440,646,448,646,519,619,544,625,602,571,623,598,654,509,701,345,715,354,737,350,788,528,821,621,863,629,880,622,936,652,1142,644,1174,639,1211,590,1231,619,1267,417,1292,359,1328,363,1356,621,1400,530,1421,653,1452,594,1486,594,1504,594,1537,594,1586,544,1605,594,1639,594,1673,594,1707,594,1757,632,1760,632,1839,580,1858,586,1901,452,1940,397,1961,398,2006,651,2027,609,2060,651,2087,651,2167,652,2245,654,2322,630,2357,650,2380,643,2429,641,2440,524,2486,603,2510,331,2545,340,2588,528,2604,519,2644,632,2671,632,2690,624,2720,627,2755,595,2799,652,2823,595,2874,544,2891,595,2925,595,2975,576,2993,528,3010,595,3049,576,3098,448,3120,449,3137,526,3168,552,3228,641,3233,628,3418,646,3433,643,3460,636,3579,584,3596,585,3621,621,3657,441,3682,390,3718,387,3747,586,3790,630,3817,630,3854,552,3885,623,3919,623,3949,644,3970,623,4030,571,4038,623,4072,623,4120,555,4156,621,4165,528,4212,391,4248,387,4277,539,4303,566,4345,637,4373,649,4431,639,4568,651,4586,641,4618,570,4659,597,4694,468,4719,407,4755,415,4799,627,4800,627,4834,629,4880,627,4909,650,4976,612,4995,636,5024,648,5062,625,5090,644,5182,649,5202,398,5244,346,5258,360,5280,342,5319,641,5348,586,5387,641,5421,641,5455,641,5472,641,5532,571,5545,577,5591,641,5619,448,5633,448,5695,526,5719,513,5728,590,5760,590,5793,650,5859,654,5965,632,5992,625,6047,643,6048,643,6135,638,6173,599,6179,602,6236,487,6261,441,6297,439,6304,452,6356,637,6396,654,6426,632,6435,636,6529,610,6563,610,6597,610,6653,444,6666,441,6688,436,6733,610,6767,610,6784,610,6818,610,6863,553,6886,610,6920,610,6954,610,6988,610,7036,518,7061,458,7075,463,7126,639,7142,653,7169,653,7219,646,7236,649,7308,641,7337,641,7422,653,7449,455,7474,410,7510,405,7522,419,7561,593,7595,593,7629,593,7662,542,7680,593,7714,593,7748,593,7782,593,7815,530,7860,454,7885,391,7921,393,7936,593,7969,593,8019,639,8046,639,8083,623,8101,630,8135,637,8189,634],[342,568,374,533,394,523,420,362,453,362,507,546,516,533,544,575,666,513,693,464,705,464,741,595,825,629,850,611,882,486,926,495,930,529,970,491,1001,636,1045,635,1415,620,1465,564,1497,515,1512,463,1546,463,1582,614,1607,583,1655,620,1925,570,1952,571,2164,640,2176,640,2399,643,2429,586,2457,565,2490,458,2518,396,2531,429,2560,555,2592,642,2896,645,2938,566,2958,557,2999,493,3033,517,3066,437,3090,403,3111,469,3146,468,3191,537,3202,543,3255,562,3513,628,3547,576,3566,524,3588,462,3628,462,3663,622,3681,578,3712,619,4223,499,4247,493,4286,392,4296,354,4322,404,4352,500,4435,646,4694,461,4706,461,4826,633,4839,622,4990,515,5011,513,5051,445,5074,323,5110,323,5150,435,5159,414,5199,485,5341,618,5345,617,5379,626,5431,479,5440,479,5749,572,5771,537,5794,510,5829,486,5862,483,5888,532,6202,524,6208,535,6269,503,6284,541,6313,469,6357,449,6375,612,6418,620,6437,653,6489,511,6500,503,6776,500,6784,500,6947,466,6976,465,7123,506,7157,443,7168,436,7224,394,7246,345,7273,417,7296,505,7337,478,7608,644,7619,607,7671,490,7688,516,7725,496,7762,500,7794,552,7809,609,7842,644],[2,616,36,616,70,616,104,616,154,443,180,556,209,569,224,616,257,616,319,631,320,631,359,616,394,547,427,616,461,616,495,616,512,616,546,616,580,616,616,651,653,651,753,651,768,653,831,610,863,308,867,307,920,589,959,380,960,380,992,648,1047,644,1077,619,1151,653,1180,646,1195,627,1217,646,1267,624,1287,611,1330,608,1371,431,1407,367,1411,431,1441,431,1490,531,1507,470,1548,601,1582,601,1608,616,1688,649,1701,653,1733,653,1821,619,1833,624,1944,643,1953,634,2013,634,2022,613,2075,652,2097,470,2119,557,2147,409,2176,493,2235,466,2249,518,2272,583,2307,647,2336,649,2422,645,2457,648,2480,634,2540,621,2591,625,2608,621,2625,621,2659,621,2710,621,2732,570,2756,649,2804,560,2837,569,2849,628,2891,369,2925,559,2963,537,2982,491,3016,621,3050,621,3094,647,3116,643,3294,646,3304,641,3379,649,3473,653,3501,646,3607,621,3625,437,3658,369,3680,437,3735,582,3753,430,3788,598,3822,598,3840,598,3875,529,3907,598,3941,598,3998,549,4009,598,4043,598,4077,598,4111,598,4152,637,4172,644,4287,637,4288,637,4334,633,4375,633,4401,525,4435,440,4451,525,4507,598,4528,629,4569,617,4592,590,4609,590,4643,590,4677,590,4711,590,4745,590,4788,529,4813,590,4847,590,4864,590,4920,487,4944,542,4984,523,5000,590,5034,590,5068,590,5102,590,5120,590,5153,590,5184,624,5300,641,5312,632,5397,653,5424,653,5441,648,5472,627,5534,606,5537,578,5588,601,5615,459,5632,485,5671,587,5708,647,5755,587,5762,597,5808,646,5841,638,5884,639,5888,639,5956,654,6007,602,6024,602,6062,635,6092,602,6126,602,6145,538,6177,602,6233,479,6259,573,6285,540,6320,501,6352,316,6381,602,6426,390,6441,501,6465,651,6525,652,6548,637,6564,652,6651,654,6711,620,6738,622,6760,622,6811,654,6831,646,6849,632,6909,634,6912,484,6945,564,7007,335,7014,387,7066,537,7081,446,7193,624,7203,629,7234,612,7268,612,7302,612,7336,612,7385,580,7393,553,7438,612,7474,446,7512,554,7533,339,7571,427,7596,469,7625,425,7659,612,7693,612,7738,642,7746,642,7835,616,7840,617,7895,630,8031,647,8040,635,8091,623,8106,623,8136,640,8169,609]];
const vistaStamp="9f25512143";
let latestPanorama;
const directVistas=new WeakSet();

function warmPanorama(course) {
  if(!course || typeof Image!=="function") return;
  if(!panoramas.has(course.vistaIndex ?? course.index)) coursePanoramas(course);
  if(!atmospherePlates.has(course.index) && course.index>=0 && course.index<=8)
    skyPlate(course.index).decode?.().catch(()=>{});
}

// Stagger the two or three incoming layers across frames. A layer which is
// already on screen is prepared on first use, ahead of the speculative work.
const vistaQueue=[];
function prepareNextVista() {
  while(vistaQueue.length) {
    const {index,pair,slot}=vistaQueue.shift();
    if(panoramas.get(index)!==pair || !pair[slot].naturalWidth) continue;
    prepareVista(pair,slot);
    break;
  }
  if(vistaQueue.length) requestAnimationFrame(prepareNextVista);
}

// WebKit is slow at sampling many small slices of a large WebP. Rasterize each
// panorama once at its native size, then keep the original perspective projection.
function prepareVista(images,slot) {
  const image=images[slot];
  if(!image.naturalWidth || !image.complete || directVistas.has(image)) return image;
  const sheet=document.createElement("canvas");
  sheet.width=image.naturalWidth;
  sheet.height=image.naturalHeight;
  const paint=sheet.getContext("2d");
  if(!paint) {
    // Keep the original WebP available if the system canvas budget is exhausted.
    directVistas.add(image);
    return image;
  }
  paint.drawImage(image,0,0);
  images[slot]=sheet;
  return sheet;
}

function coursePanoramas(course) {
  const index=course.vistaIndex ?? course.index;
  if(typeof Image!=="function") return [];
  if(latestPanorama===index && panoramas.has(index)) return panoramas.get(index);
  latestPanorama=index;
  const cached=panoramas.get(index);
  if(cached) {
    if(panoramas.size>1) {
      panoramas.delete(index);
      panoramas.set(index,cached);
    }
    return cached;
  }
  // Keep the active race and its two possible incoming tracks warm.
  if(panoramas.size>=(compactDevice?2:3)) {
    const oldest=panoramas.keys().next().value;
    for(const layer of panoramas.get(oldest)) {
      if(layer instanceof HTMLCanvasElement) layer.width=0;
      else layer.onload=null;
    }
    panoramas.delete(oldest);
  }
  const pair=(index===4?[-1,0,1]:[0,1]).map((layer,slot)=>{
    const image=new Image();
    image.decoding="async";
    image.onload=()=>{
      if(panoramas.get(index)!==pair || pair[slot]!==image) return;
      if(!vistaQueue.length) requestAnimationFrame(prepareNextVista);
      vistaQueue.push({index,pair,slot});
    };
    image.src=mobileAssets+(layer===-1 ? "star-crown.webp?v=1" : "vista-"+index+"-"+layer+".webp?v="+(index===4?"orbital-3":vistaStamp));
    return image;
  });
  panoramas.set(index,pair);
  return pair;
}

function driftVistaFog(id,alpha,center,line,scale,layer,margin,brush=ctx) {
  if(!driftVistaFog.sheet) {
    const img=new Image();
    img.src="panorama-mist.webp?v="+vistaStamp;
    driftVistaFog.sheet=img;
  }
  const img=driftVistaFog.sheet;
  if(!img.naturalWidth || id===8) return;
  const drift=sceneTime*(layer?10.5:4.2)*(id===2?.43:1);
  const y=line-scale*(layer?109:185);
  const span=scale*(layer?128:225),repeats=layer?6:4;
  brush.globalAlpha=alpha*(id===2?.085:id===5||id===7?.41:id===6?.25:id===0?.12:.20);
  paintBearingBand(brush,horizonSheet(img),(center+drift)*repeats/8192,y,span,margin,14,0,0,repeats);
}

// Aerial perspective belongs between the two panoramic depth planes.
// Upper slopes stay clear. Skylight and suspended particles scatter at the
// foot of the skyline, then the nearer ridge or towers occlude the haze.
const skylineHeight=[1.24,1.2,1.23,1.06,1.16,1.25,1.18,1.09,1.2];
const skyScatter=[
  ["#719bec","#da789e",.51,.21],
  ["#9cc4e9","#ffe0a0",.55,.31],
  ["#0472b4","#008aa6",.56,.26],
  ["#9dd3f5","#d7ebff",.61,.18],
  ["#929be5","#ffbfac",.57,.29],
  ["#a29ad7","#ffd7b4",.55,.32],
  ["#b590a3","#ffbc82",.54,.23],
  ["#cbadf3","#ffc8db",.35,.27],
  ["#922339","#c62832",.34,.19]
];
function scatterHorizon(id,amount,layer,line,scale,margin,brush=ctx){
  const air=skyScatter[id];
  if(!air || (layer && simpleGraphics))return;
  const low=line+154*scale,high=line-(layer?178:384)*scale;
  if(high>height+margin || low< -margin)return;
  const volume=brush.createLinearGradient(0,high,0,low);
  volume.addColorStop(0,air[0]+"00");
  volume.addColorStop(.19,air[0]+"31");
  volume.addColorStop(.45,air[0]+"ad");
  volume.addColorStop(.66,air[1]+"f8");
  volume.addColorStop(.83,air[1]+"b4");
  volume.addColorStop(1,air[1]+"00");
  brush.globalAlpha=amount*air[2+layer];
  brush.fillStyle=volume;
  brush.fillRect(-margin,high,width+2*margin,low-high);
}

function drawPanorama(heading,opacity=1,course=track,position=camera,brush=ctx) {
  const id=course.vistaIndex ?? course.index;
  const images=coursePanoramas(course);
  if(opacity<=0 || images.length===0) return;
  heading%=2*Math.PI;
  const pitch=Math.max(.45,camera.pitchCos);
  const horizon=height*.55-focal*camera.pitchSin/pitch;
  const sin=Math.sin(heading),cos=Math.cos(heading),units=8192/(2*Math.PI);
  const X=position.x,Z=position.z,altitude=(position.y??camera.y??5)-5;
  const centerX=width*.5;
  brush.save();
  const margin=tiltHorizon(brush);
  for(let j=id===4 && !simpleGraphics ? -1:0;j<images.length;j++) {
    const low=j===-1;
    const image=prepareVista(images,low?2:j),layer=id===4 ? j-1 : j,high=layer===-1;
    if(!image.height || image.complete===false) continue;
    // Compress long journeys into a small, continuous parallax offset.
    // Never resize the entire skyline using the depth of the centre ray.
    const radius=low?3100:high?10200:layer?1840:5900;
    const r=1/Math.sqrt(radius*radius+256*(X*X+Z*Z));
    const lateral=(X*cos-Z*sin)*r,axial=(X*sin+Z*cos)*r;
    const stretch=layer===0 ? (skylineHeight[id]??1) : 1;
    const relief=course.index===5 && !course.chapterTwo ? 1.33 : high?1.22:low?1.08:([1.22,1.31,1.13,1.19,1.18,1.30,1.20,1.26,1.21][id]??1);
    const scale=focal*relief*stretch/(units*pitch);
    const line=horizon+focal*altitude/(radius*pitch*pitch)+(low?scale*378:0);
    const top=line-scale*(high?672:544);
    const size=scale*image.height*(8192/image.width);
    if(top>height+margin || top+size < -margin) continue;
    const mid=(low?2431:4096)+units*heading;
    const alpha=opacity*(id===4?(low?.51:high?.56:layer?.81:.68):layer?(id===1?.94:.973):.91);
    brush.globalAlpha=alpha;
    paintBearingBand(brush,image,mid/8192,top,size,margin,simpleGraphics?30:54,lateral,axial);
    const lamps=layer===1&&!simpleGraphics?vistaBeacons[id]:null;
    if(lamps?.length) {
      // Project the painted lamps with the exact inverse of the band map.
      brush.fillStyle=id===8?"#ff4130":id===2?"#8afffa":id===6?"#fff5c8":"#fff4de";
      for(let j=0;j<lamps.length;j+=2) {
        const theta=(lamps[j]-mid)/units;
        const depth=Math.cos(theta)-axial;
        if(depth<=0)continue;
        const x=centerX+focal*(Math.sin(theta)-lateral)/(depth*pitch);
        if(x< -margin || x>width+margin)continue;
        const y=line+(lamps[j+1]-672)*scale;
        const cycle=.5+.5*Math.sin(sceneTime*(.85+j%9*.22)+j*3.61);
        brush.globalAlpha=alpha*cycle**4*.95;
        const side=Math.max(1,scale*2.6);
        brush.fillRect(x-side*.5,y-side*.5,side,side);
        brush.globalAlpha*=.19;
        brush.fillRect(x-side*2.8,y-side*.27,side*5.6,side*.54);
      }
    }
    if(!low && !high) scatterHorizon(id,opacity,layer,line,scale,margin,brush);
    if(high) driftVistaFog(id,alpha,mid,line-scale*169,scale,0,margin,brush);
    else if(!simpleGraphics || layer===1) driftVistaFog(id,alpha,mid,line,scale,layer,margin,brush);
  }
  brush.restore();
}


function errorProgress() {
  return clamp(run.elapsed*run.speedScale/errorStageDuration,0,1);
}

function drawTerminalText(message,color,scale=.063,y=.49) {
  ctx.save();
  ctx.fillStyle=color;
  ctx.textAlign="center";
  ctx.textBaseline="middle";
  const alert=color==="#fff0f3";
  const digit=message.endsWith("%");
  const size=Math.round(Math.min(width*scale,height*(scale<.04?.049:.088)));
  ctx.font="500 "+size+"px "+(alert || digit ? 'Menlo, monospace' :
    'Baskerville, Georgia, "Songti SC", "Noto Serif CJK SC", serif');
  if(!alert){
    if("letterSpacing" in ctx)ctx.letterSpacing=(size*(chineseStory?.105:.038))+"px";
    ctx.shadowColor=color;
    ctx.shadowBlur=5;
  }
  ctx.fillText(message,width*.5,height*y,width*.91);
  ctx.restore();
}

const errorGlyphAlphabet="01#×+<>/–";

function drawErrorGlyphs(seconds,intensity) {
  const frame=Math.floor(seconds*mix(.8,3.2,intensity));
  const cycle=seconds*mix(.8,3.2,intensity)-frame;
  const alphabet=errorGlyphAlphabet;
  ctx.save();
  ctx.font=Math.round(clamp(width*.013,10,24))+"px Courier New, monospace";
  ctx.globalAlpha=.64*(.5+.5*Math.sin(cycle*Math.PI));
  for(let i=0;i<Math.floor(5+intensity*38);i++) {
    const seed=frame*81+i*13;
    const x=width*(hash(seed)%1);
    const y=height*(hash(seed+4)%1);
    ctx.fillStyle=i%4===0 ? "#974857" : "#d16173";
    let glyphs="";
    for(let n=0;n<4+i%9;n++) glyphs+=alphabet[Math.floor((hash(seed+17+n)%1)*alphabet.length)];
    ctx.fillText(glyphs,x,y);
  }
  ctx.restore();
}

function drawGlyphCurtain(coverage,opacity=1) {
  const cell=clamp(Math.round(width/85),10,18);
  const lineHeight=cell*1.12;
  const columns=Math.ceil(width/(cell*.62))+1;
  const rows=Math.ceil(height/lineHeight)+1;
  const alphabet=errorGlyphAlphabet;
  ctx.save();
  ctx.font=cell+"px Courier New, monospace";
  ctx.textAlign="left";
  ctx.textBaseline="top";
  ctx.globalAlpha=opacity*.88;
  for(let row=0;row<rows;row++) {
    const count=Math.floor(columns*smoothMemory((coverage-row/rows*.34)/.66));
    if(!count) continue;
    let line="";
    for(let col=0;col<count;col++) {
      line+=alphabet[Math.floor((hash(row*1217+col*31+19)%1)*alphabet.length)];
    }
    ctx.fillStyle=row%4===0 ? "#ef8795" : row%3===0 ? "#a94257" : "#d86178";
    ctx.fillText(line,-cell*.18,row*lineHeight);
  }
  ctx.restore();
}

function drawErrorReveal(seconds) {
  const fade=1-smoothMemory(seconds/errorRevealDuration);
  ctx.fillStyle="rgba(0,0,0,"+fade+")";
  ctx.fillRect(0,0,width,height);
  drawGlyphCurtain(1,fade);
}

function subtitleFade(elapsed) {
  return smoothMemory(elapsed/.5)*smoothMemory((4-elapsed)/.5);
}

function drawLostTime(seconds) {
  ctx.fillStyle="#000";
  ctx.fillRect(0,0,width,height);
  if(seconds<2) return;
  cinema.link(seconds,false);
  if(seconds<6) {
    ctx.save();
    ctx.globalAlpha=subtitleFade(seconds-2);
    drawTerminalText(chineseStory ? "开始载入穹顶要塞" : "Start loading Dome Fortress","#fff");
    ctx.restore();
  } else if(seconds<11) {
    const loaded=Math.min(.8,(seconds-6)*.4);
    const w=Math.min(width*.62,720), x=(width-w)/2, y=height*.54;
    drawTerminalText(Math.round(loaded*100)+"%","#fff",.047,.44);
    ctx.fillStyle="#272b37";
    ctx.fillRect(x,y,w,8);
    ctx.fillStyle="#b2bdd5";
    ctx.fillRect(x,y,w*loaded,8);
  } else if(seconds>=20.5) {
    drawGlyphCurtain(clamp((seconds-20.5)/1.5,0,1));
  } else if(seconds<12.5) {
    if(seconds>=11.18) drawErrorGlyphs(seconds,1);
  } else if(seconds<16.5) {
    ctx.save();
    ctx.globalAlpha=subtitleFade(seconds-12.5);
    drawTerminalText(chineseStory ? "密钥已遗失" : "The key has been lost and suspected to have been","#e36b79",.034,.465);
    drawTerminalText(chineseStory ? "检测到疑似篡改痕迹。" : "tampered with.","#e36b79",.034,.53);
    ctx.restore();
  }
}

function drawErrorConnection(songProgress) {
  if(songProgress<.5) return;
  const progress=clamp((songProgress-.5)*2,0,1);
  const percent=Math.floor(progress*100);
  const barWidth=Math.min(width*.36,350);
  const left=(width-barWidth)/2;
  const top=clamp(height*.024,12,25);
  ctx.save();
  ctx.fillStyle="#061711ee";
  ctx.fillRect(left-9,top-4,barWidth+18,39);
  ctx.font="700 14px system-ui, sans-serif";
  ctx.textBaseline="top";
  ctx.fillStyle="#b5ffd1";
  ctx.textAlign="left";
  ctx.fillText(chineseStory ? "正在连接" : "Connecting",left,top);
  ctx.textAlign="right";
  ctx.fillText(percent+"%",left+barWidth,top);
  ctx.fillStyle="#29483a";
  ctx.fillRect(left,top+23,barWidth,5);
  ctx.fillStyle="#61ffa8";
  ctx.fillRect(left,top+23,barWidth*progress,5);
  ctx.restore();
}

function drawErrorRecovery(seconds) {
  ctx.fillStyle=seconds<.24 ? "#50202b" : seconds>=6.24 ? "#fff" : "#000";
  ctx.fillRect(0,0,width,height);
  cinema.link(seconds,true);
  if(seconds>=.24 && seconds<4.24) {
    ctx.save();
    ctx.globalAlpha=subtitleFade(seconds-.24);
    drawTerminalText(chineseStory ? "密钥管理权限已夺回。" : "Having successfully reclaimed authority over", "#8addae", .032, .43);
    drawTerminalText(chineseStory ? "重连程序已启动，" : "key management, we are now initiating a renewed", "#8addae", .032, .49);
    drawTerminalText(chineseStory ? "正在尝试重返穹顶要塞。" : "connection attempt to the Dome Fortress.", "#8addae", .032, .55);
    ctx.restore();
  } else if(seconds>=4.24 && seconds<6.24) {
    drawTerminalText(chineseStory ? "正在建立连接……" : "Connecting…","#8addae",.048);
  }
}

function drawErrorRoadTraces(a,b) {
  const density=smoothMemory(errorProgress());
  const section=Math.floor(a/4);
  for(const side of [-1,1]) {
    const seed=Math.floor(section/3)*27+side*13;
    if(hash(seed)%1>.2+.72*density) continue;
    const lane=side*(11.1+(hash(seed+9)%1)*2.5);
    strip(a,b,lane-.046,lane+.046,"#c7425877",.047);
    if(section%3===1) {
      const end=lane+side*(.4+(hash(seed+2)%1)*.8);
      polygon([point(a,lane,.047),point(a,lane+.09,.047),
        point(b,end+.09,.047),point(b,end,.047)],"#ee718d77",1,"light");
    }
  }
}

function errorHeartbeat(seconds,progress=errorProgress()) {
  const phase=(seconds*(.72+.38*progress))%1;
  const beat=Math.exp(-((phase-.16)**2)/.009)+.48*Math.exp(-((phase-.39)**2)/.006);
  return smoothMemory(progress)*(.22+.70*beat);
}

function drawRaceGlitches(seconds,progress) {
  const spread=smoothMemory((progress-.22)/.72);
  const clock=seconds*(.75+.85*progress);
  const frame=Math.floor(clock);
  const flash=Math.sin(Math.PI*(clock-frame))**2;
  ctx.save();
  ctx.font=Math.round(clamp(width*.015,11,26))+"px Courier New, monospace";
  ctx.textAlign="left";
  ctx.textBaseline="top";
  for(let i=0;i<Math.floor(2+18*spread);i++) {
    const seed=frame*997+i*31+370;
    const blockWidth=width*mix(.018,.08+.18*spread,hash(seed+2)%1);
    const blockHeight=height*mix(.018,.07+.22*spread,hash(seed+3)%1);
    const x=width*(hash(seed)%1)-blockWidth*.5;
    const y=height*(hash(seed+1)%1)-blockHeight*.5;
    const nearRoad=x+blockWidth>width*.38 && x<width*.62 && y+blockHeight>height*.48;
    ctx.globalAlpha=flash*(.23+.49*spread)*(nearRoad ? .38 : 1);
    ctx.fillStyle=i%3===0 ? "#160408" : i%3===1 ? "#950e2d" : "#d02540";
    ctx.fillRect(x,y,blockWidth,blockHeight);
  }
  for(let i=0;i<Math.floor(7+91*spread);i++) {
    const seed=frame*991+i*29;
    const x=width*(hash(seed)%1)-width*.035;
    const y=height*(hash(seed+4)%1);
    const nearRoad=x>width*.29 && x<width*.66 && y>height*.48;
    ctx.globalAlpha=flash*(.30+.56*spread)*(nearRoad ? .42 : 1);
    ctx.fillStyle=i%4===0 ? "#a42d45" : "#ff5269";
    let glyphs="";
    for(let n=0;n<6+i%12;n++) {
      glyphs+=errorGlyphAlphabet[Math.floor((hash(seed+6+n)%1)*errorGlyphAlphabet.length)];
    }
    ctx.fillText(glyphs,x,y);
  }
  ctx.restore();
}

function drawErrorEffects() {
  const progress=errorProgress();
  const buildup=smoothMemory(progress);
  const beat=errorHeartbeat(run.elapsed,progress);
  const viewport=ctx.createRadialGradient(width*.5,height*.61,height*(.44-.24*buildup),width*.5,height*.61,
    Math.hypot(width*.54,height*.55)*mix(1,.48,buildup));
  viewport.addColorStop(0,"#12000500");
  viewport.addColorStop(.58,"rgba(20,1,8,"+(.08+.17*beat)*buildup+")");
  viewport.addColorStop(1,"rgba(8,0,4,"+(.86+.14*buildup)*buildup+")");
  ctx.fillStyle=viewport;
  ctx.fillRect(0,0,width,height);
  drawRaceGlitches(run.elapsed,progress);
  drawErrorConnection(progress);
  const hazard=run.errorObstacle;
  if(hazard?.hits && run.elapsed-hazard.impactAt<.24) {
    ctx.fillStyle="rgba(165,15,38,"+(.28*(1-(run.elapsed-hazard.impactAt)/.24))+")";
    ctx.fillRect(0,0,width,height);
  }
  if(hazard?.active) {
    const prompt=hazard.active.dodged ? raceText("已躲避") : raceText("前方障碍 · 按 F 躲避");
    drawTerminalText(prompt,"#fff0f3",.041,.20);
  }
}

let driftVisualRun, driftVisualTrack, driftVisualTime;
let cameraSlide=0, cameraRush=0, speedLinePhase=0;
const reducedMotion=window.matchMedia?.("(prefers-reduced-motion: reduce)");
let driftSamples=[];

const fortressCueTime=16*4*60/144;
// The audio playhead starts the shot, then the simulation clock animates
// it smoothly through media timer quantisation. Never retrigger on a loop.
function fortressCueAge(){
  if(run.countdown>0)return -1;
  if(run.fortressBeatAt==null){
    if(state!=="race")return -1;
    const offset=(sound?.fortressClock?.() ?? (run.elapsed+(run.fortressPreroll||0)))-fortressCueTime;
    if(offset<0)return -1;
    run.fortressBeatAt=run.elapsed-Math.min(offset,.08);
  }
  return run.elapsed-run.fortressBeatAt;
}

function drawFortressCue(age) {
  if(age<0 || age>=6) return;
  ctx.save();
  if(age<1.55) {
    const decay=Math.exp(-age*4);
    const x=width*.5+Math.sin(age*46)*width*.022*decay;
    const y=height*.51+Math.sin(age*38)*height*.025*decay;
    const diagonal=Math.hypot(width,height);
    const flash=ctx.createRadialGradient(x,y,0,x,y,diagonal*.64);
    flash.addColorStop(0,"#ffffff");
    flash.addColorStop(.32,"#f0f5ff");
    flash.addColorStop(1,"#93b9ff00");
    ctx.globalAlpha=.87*Math.exp(-age*9);
    ctx.fillStyle=flash;
    ctx.fillRect(0,0,width,height);
    for(const [delay,haloWidth,peak] of [[0,.12,1],[.16,.09,.79],[.34,.075,.58]]) {
      const wave=(age-delay)/1.18;
      if(wave<0 || wave>=1) continue;
      const radius=diagonal*mix(.023,.66,1-(1-wave)**1.85);
      const inner=Math.max(0,radius-diagonal*haloWidth*.48);
      const halo=ctx.createRadialGradient(x,y,inner,x,y,radius+diagonal*haloWidth*.54);
      halo.addColorStop(0,"#a7c5ff00");
      halo.addColorStop(.48,"#d1e2ff72");
      halo.addColorStop(.59,"#ffffff");
      halo.addColorStop(.68,"#ebf2ffe0");
      halo.addColorStop(1,"#b69cff00");
      ctx.globalAlpha=peak*(1-wave**1.5);
      ctx.fillStyle=halo;
      ctx.fillRect(0,0,width,height);
    }
  }
  const opacity=.86*smoothMemory(age/.6)*(1-smoothMemory((age-4.35)/1.65));
  const size=Math.min(width*.093,height*.095,104);
  const y=height*.34;
  const tint=ctx.createLinearGradient(width*.25,0,width*.75,0);
  tint.addColorStop(0,"#bce7ff");
  tint.addColorStop(1,"#d6b9ff");
  ctx.globalAlpha=opacity;
  ctx.fillStyle=tint;
  ctx.font='600 '+size+'px Georgia, serif';
  ctx.textAlign="center";
  ctx.textBaseline="middle";
  ctx.shadowColor="#29234f";
  ctx.shadowBlur=12;
  ctx.fillText("Seeking this true realm —",width*.5,y,width*.90);
  ctx.fillText("here is my home.",width*.5,y+size*1.07,width*.90);
  ctx.restore();
}

let lastDriftContact=false;
// Project the indicator beside the body, in the same view as the wheels.
// Slip measures body yaw relative to travel, not the bend or the camera.
function drawSlipMeter(carPoint){
  if(state!=="race" || run.transition || run.memory || run.countdown>0 || run.airborne ||
     run.competition?.finished || run.speed<=8 || !(run.drift || run.driftArmed || run.driftCarry))return;
  const slip=angleDelta(run.velocityHeading,run.heading);
  const deg=Math.round(Math.abs(slip)*180/Math.PI);
  const ready=run.driftArmed>0;
  const fade=ready ? smoothMemory(run.driftArmed/.16) :
    run.drift ? 1 : smoothMemory((run.driftGrace||0)/.32);
  if(fade<=0)return;
  const p=view(carPoint(0,0,.82));
  if(p.z<2)return;
  const cx=width*.5+focal*p.x/p.z,cy=height*.55-focal*p.y/p.z;
  const size=Math.min(clamp(height/735,.72,1.48),width/465);
  const inset=58*size;
  // Clear the nose and rear wing even on the close chase camera.
  const front=view(carPoint(1.16,2.22,.62)),rear=view(carPoint(1.16,-2.25,.98));
  const edge=width*.5+focal*Math.max(front.x/Math.max(1,front.z),rear.x/Math.max(1,rear.z));
  const x=clamp(Math.max(cx+Math.min(width*.105,height*.18),edge+9*size)+inset,inset+3,width-inset-4);
  const lift=x-inset<edge ? 49*size : 0;
  const y=clamp(cy-22*size-lift,56*size,height*.8);
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(size,size);
  ctx.globalAlpha=fade*clamp(run.driftBlend*2,0,1);
  const zero=-Math.PI*.5,extent=1.19;
  const tip=zero+clamp(slip/(Math.PI*.25),-1,1)*extent;
  const sky=ctx.createRadialGradient(0,-11,4,0,-11,60);
  sky.addColorStop(0,"#070e28d9");
  sky.addColorStop(.55,"#08112d92");
  sky.addColorStop(1,"#09133200");
  ctx.fillStyle=sky;
  ctx.fillRect(-61,-72,122,122);
  const colour=ctx.createLinearGradient(-44,0,44,0);
  colour.addColorStop(0,"#ff9ede");colour.addColorStop(.5,"#f4faff");colour.addColorStop(1,"#69edff");
  const arc=(radius,a,b,weight,tint)=>{
    ctx.strokeStyle=tint;ctx.lineWidth=weight;
    ctx.beginPath();ctx.arc(0,3,radius,a,b);ctx.stroke();
  };
  ctx.lineCap="round";
  arc(50,zero-extent,zero+extent,5,"#0b1933aa");
  arc(50,zero-extent,zero+extent,2,"#d4ecff80");
  for(let i=-6;i<=6;i++){
    const a=zero+extent*i/6,r=i%3===0?59:56;
    ctx.beginPath();
    ctx.moveTo(53*Math.cos(a),3+53*Math.sin(a));
    ctx.lineTo(r*Math.cos(a),3+r*Math.sin(a));
    ctx.lineWidth=i%3===0?2:1;ctx.strokeStyle=colour;ctx.stroke();
  }
  const deep=run.driftCarry?.tight ? smoothMemory(run.driftCarry.deep)*smoothMemory(run.driftGrace/slideSettleTime) : 0;
  if(deep>0){
    ctx.save();
    ctx.globalAlpha*=deep;
    const a=Math.min(zero,tip),b=Math.max(zero,tip);
    arc(49,a,b,11,slip<0 ? "#ff7dcc45" : "#4bdfff45");
    arc(44,a,b,1.5,colour);
    const glint=mix(zero,tip,.87);
    arc(50,Math.min(glint,tip),Math.max(glint,tip),7,"#f8feffba");
    ctx.restore();
  }
  arc(50,Math.min(zero,tip),Math.max(zero,tip),4,colour);
  ctx.beginPath();ctx.arc(50*Math.cos(tip),3+50*Math.sin(tip),3.6,0,Math.PI*2);
  ctx.fillStyle="#ffffff";ctx.fill();
  ctx.textAlign="center";ctx.textBaseline="middle";
  ctx.lineJoin="round";ctx.lineWidth=3;
  ctx.font="italic 800 32px system-ui,sans-serif";
  const value=deg+"°";
  ctx.strokeStyle="#091537ca";ctx.strokeText(value,0,-18);
  ctx.fillStyle="#ffffff";ctx.fillText(value,0,-18);
  ctx.font="700 12px system-ui,sans-serif";
  const label=deep>.12 ? (chineseStory?"深度漂移":"DEEP DRIFT") : (chineseStory?"侧滑角":"SLIP");
  ctx.strokeText(label,0,9);
  ctx.fillStyle=colour;ctx.fillText(label,0,9);
  ctx.restore();
}

function drawDriftEffects(carPoint,intensity=0,bodyYaw=run.heading) {
  if(driftVisualRun!==run || driftVisualTrack!==track) {
    driftSamples.length=0;
    driftVisualRun=run;
    driftVisualTrack=track;
    driftVisualTime=-Infinity;
    lastDriftContact=false;
  }
  const elapsed=sceneTime-driftVisualTime;
  const sliding=(run.drift || run.driftArmed>0) && !run.airborne && run.speed>8;
  if(state==="race" && !sliding) lastDriftContact=false;
  if(state==="race" && sliding && (elapsed>=1/85 || !lastDriftContact)) {
    const slip=angleDelta(run.velocityHeading,run.heading);
    const strength=clamp((Math.abs(slip)-.045)*2.95,.12,1)*clamp(run.speed/40,.4,1);
    const roadHeading=point(run.s).h;
    const yaw=angleDelta(roadHeading,bodyYaw);
    const previous=driftSamples.at(-1);
    const continuous=lastDriftContact && previous && elapsed<.12 &&
      Math.abs(run.s-previous.s)<run.speed*elapsed*2+3;
    const wheels=[-1,1].map(side=>{
      const station=run.s-1.42*Math.cos(yaw)-side*.98*Math.sin(yaw);
      const y=point(station).y+.054;
      const center=carPoint(side*.98,-1.42,0);
      center.y=y;
      const rim=dx=>({x:center.x+dx*Math.cos(bodyYaw),y,z:center.z-dx*Math.sin(bodyYaw)});
      return {center,edges:[rim(-.145),rim(-.091),rim(.091),rim(.145)]};
    });
    driftSamples.push({time:sceneTime,s:run.s,wheels,strength,side:Math.sign(slip),
      speed:run.speed,heading:run.velocityHeading,continuous:!!continuous});
    lastDriftContact=true;
    driftVisualTime=sceneTime;
  }
  while(driftSamples.length && sceneTime-driftSamples[0].time>2.6) driftSamples.shift();
  const life=.89+.34*intensity;
  for(let i=0;i<driftSamples.length;i++){
    const sample=driftSamples[i],prior=driftSamples[i-1];
    const age=sceneTime-sample.time;
    // Reject old tread pairs behind the camera before transforming each wheel.
    if(age>=life){
      const p=sample.wheels[0].center;
      const forward=(p.x-camera.x)*camera.sin+(p.z-camera.z)*camera.cos;
      if(forward*camera.pitchCos-(p.y-camera.y)*camera.pitchSin< -2.6)continue;
    }
    const {speed,strength,heading}=sample;
    const sin=Math.sin(heading),cos=Math.cos(heading);
    for(let wheel=0;wheel<2;wheel++){
      const side=wheel*2-1;
      const {center,edges}=sample.wheels[wheel];
      const eye=view(center);
      const linked=prior && sample.continuous;
      if(linked && eye.z>-.5){
        const old=prior.wheels[wheel].edges;
        const alpha=(.22+.45*strength)*(1-smoothMemory(age/2.6));
        for(let k=0;k<3;k++)polygon([old[k],old[k+1],edges[k+1],edges[k]],
          "#0b0b10",alpha*(k===1?.78:1),"light");
      }
      if(age>=life || eye.z< -4)continue;
      // Break the wake into overlapping parcels, spaced by travel even on slower frames.
      const dt=linked ? sample.time-prior.time : 0;
      const count=linked ? clamp(Math.ceil(speed*dt/(simpleGraphics?.85:.48)),1,8) : 1;
      const old=linked ? prior.wheels[wheel].center : center;
      for(let j=0;j<count;j++){
        const t=j/count,seconds=age+t*dt;
        const seed=sample.time*4.1-t*dt*4.1+wheel*5.3;
        const curl=Math.sin(seed*19+seconds*4);
        const wake=1-Math.exp(-seconds*9);
        const advance=speed*.030*wake-.24;
        const out=side*(.035+wake*(1.07+.39*curl))-sample.side*strength*wake*.68;
        const radius=.205+.188*strength+wake*(1.12+.56*strength+.38*intensity);
        const p=view({x:mix(center.x,old.x,t)+advance*sin+out*cos,
          y:mix(center.y,old.y,t)+.13+seconds*.93+wake*(.58+.28*curl),
          z:mix(center.z,old.z,t)+advance*cos-out*sin});
        if(p.z<=1.4 || Math.abs(p.x)>p.z*width/(2*focal)+radius ||
            p.y+radius<-.48*height*p.z/focal) continue;
        const density=(.137+.236*strength+.084*intensity)*(1-smoothMemory(seconds/life))*
          (.55+.45*smoothMemory(seconds/.025))*
          smoothMemory((p.z-1.4)/2.4)*(side===sample.side?.82:1);
        if(depthRenderer) {
          depthRenderer.tireSmoke(p,radius*1.25,radius,seed,seconds,density,side);
        } else {
          const r=radius*focal/p.z,x=width*.5+focal*p.x/p.z,y=height*.55-focal*p.y/p.z;
          const fog=ctx.createRadialGradient(x,y,0,x,y,r);
          fog.addColorStop(0,"rgba(255,255,255,"+density*.5+")");
          fog.addColorStop(1,"rgba(255,255,255,0)");
          ctx.fillStyle=fog;
          ctx.fillRect(x-r,y-r,r*2,r*2);
        }
      }
    }
  }
}

function destructibleProps(from,to) {
  const props=[];
  for(let section=Math.max(0,Math.floor((from-54)/96));section*96<=to;section++) {
    const side=section%2 ? -1 : 1;
    for(const [kind,offset,lane] of [["lamp",22,side*12.9],["rail",39,-side*12.5],["barrel",54,side*8.5]]) {
      const s=section*96+offset;
      if(forkAt(track,s,12) || canyonAt(track,s,16,12))continue;
      if(s>=from && s<=to && s<track.length-60) props.push({key:kind+s,kind,s,lane});
    }
  }
  return props;
}

function updateDestruction(dt,previousS,previousLane) {
  const scenery=run.breakables;
  scenery.time+=dt;
  const carTravel=run.s-previousS;
  const props=destructibleProps(Math.min(run.s,previousS)-5,Math.max(run.s,previousS)+5);
  for(const prop of props) {
    if(scenery.broken.has(prop.key)) continue;
    const startGap=previousS-prop.s;
    const endGap=run.s-prop.s;
    const fraction=startGap===endGap ? 1 : clamp(startGap/(startGap-endGap),0,1);
    const reach=prop.kind==="rail" ? 4.2 : 2.7;
    if(Math.abs(mix(startGap,endGap,fraction))>reach ||
      Math.abs(mix(previousLane,run.lateral,fraction)-prop.lane)>1.35) continue;
    const center=point(prop.s,prop.lane,.13);
    if(run.height-center.y>(prop.kind==="lamp" ? 4.6 : 1.5)) continue;
    scenery.broken.add(prop.key);
    scenery.debris.push({kind:prop.kind,center,time:scenery.time,seed:prop.s,
      momentum:clamp(Math.abs(carTravel)/Math.max(dt,.001)*.38,9,35)});
    sound?.play("breakable",.57);
  }
  scenery.debris=scenery.debris.filter(burst=>scenery.time-burst.time<1.55);
}

const breakableColors={lamp:"#a6c7e0",rail:"#bac2cb",barrel:"#fa925d",traffic:"#53b7bf"};

function drawDestruction(distance) {
  const scenery=run.breakables;
  for(const prop of destructibleProps(distance-55,distance+290)) {
    if(scenery.broken.has(prop.key)) continue;
    const p=point(prop.s,prop.lane,.06);
    const colors=Array(5).fill(breakableColors[prop.kind]);
    if(prop.kind==="lamp") {
      solid(p,.22,.23,4.8,colors,0,"metal");
      solid(p,1.07,.7,.28,colors,4.55,"metal");
      solid(p,.89,.54,.13,Array(5).fill("#eafaff"),4.42,"light");
    } else if(prop.kind==="rail") {
      solid(p,.16,4.8,.26,colors,.88,"metal");
      for(const offset of [-1.9,1.9]) solid(point(prop.s+offset,prop.lane),.18,.23,1.12,colors,0,"metal");
    } else if(prop.kind==="barrel") {
      solid(p,.88,.88,1.02,colors,0,"metal");
      solid(p,.902,.902,.22,Array(5).fill("#fff0c2"),.48,"metal");
    }
  }
  for(const burst of scenery.debris) {
    const age=scenery.time-burst.time;
    const {center,seed,momentum,kind}=burst;
    for(let i=0;i<(kind==="traffic" ? 36 : 13);i++) {
      const bearing=center.h+(hash(seed+i*13)%1-.5)*(kind==="traffic" ? 1.45 : 3);
      const travel=(momentum*(kind==="traffic" ? 1 : .66)+hash(seed+i*29)%1*14)*age;
      const lift=(3+hash(seed+i*43)%1*8)*age-8.6*age*age;
      const size=.19+(hash(seed+i*71)%1)*.39;
      const piece={x:center.x+Math.sin(bearing)*travel,z:center.z+Math.cos(bearing)*travel,
        y:center.y+Math.max(.025,lift)+Math.max(0,1-age*1.5)*(i%5)*.18,h:bearing+age*(6+i%5)};
      const color=i%5===0 ? "#ffcf92" : i%3===0 ? "#29394a" : breakableColors[kind];
      const burning=kind==="traffic" && i%4===0;
      solid(piece,size*(burning ? 2.5 : 1),size*1.36,size*.55,Array(5).fill(color),0,i%5===0 && age<.4 ? "light" : "metal");
      if(burning) {
        const tail={...piece,x:piece.x-Math.sin(bearing)*(1.4+age*4),
          z:piece.z-Math.cos(bearing)*(1.4+age*4),y:piece.y+.38};
        const flame={...piece,y:piece.y+.7+Math.sin(sceneTime*30+i)*.19};
        polygon([tail,{...piece,y:piece.y+.2},flame],i%8 ? "#ff7836" : "#ffdb77",clamp(1-age*.57,0,1),"light");
      }
    }
  }
}

function drawInterceptorBlast(blast,age) {
  const p=view(blast.center);
  if(p.z<2 || age>=.75) return;
  const x=width*.5+focal*p.x/p.z;
  const y=height*.55-focal*p.y/p.z;
  const radius=Math.min(height*.66,focal*(3+age*29)/p.z);
  const fade=1-age/.75;
  const fire=ctx.createRadialGradient(x,y,0,x,y,radius);
  fire.addColorStop(0,"#fff9df");
  fire.addColorStop(.19,"#ffd184");
  fire.addColorStop(.49,"#ff682bba");
  fire.addColorStop(1,"#a3261800");
  ctx.save();
  ctx.globalAlpha=fade*.95;
  ctx.fillStyle=fire;
  ctx.fillRect(x-radius,y-radius,radius*2,radius*2);
  ctx.strokeStyle="#ffc77e";
  ctx.globalAlpha=fade*.68;
  ctx.lineWidth=Math.max(1,radius*.033*fade);
  ctx.beginPath();
  ctx.ellipse(x,y,radius*.93,radius*.57,0,0,Math.PI*2);
  ctx.stroke();
  ctx.strokeStyle="#fff1b0";
  ctx.lineWidth=2;
  ctx.beginPath();
  for(let i=0;i<24;i++) {
    const angle=i*2.399;
    const travel=radius*(.24+(hash(blast.seed+i*23)%1)*.79);
    const dx=Math.cos(angle)*travel,dy=Math.sin(angle)*travel*.74;
    ctx.moveTo(x+dx*.64,y+dy*.64);
    ctx.lineTo(x+dx,y+dy);
  }
  ctx.stroke();
  ctx.restore();
}

const cityLaunchDuration=3;


// A camera-local drop volume outdoors; inside the orbital gallery each rain
// column follows the exterior edge of the same four-metre panes as baseSection.
const rainMotion=window.matchMedia?.("(prefers-reduced-motion: reduce)");
const rainButton=el("weather-rain");
const rainSaveKey="apex-rain";
let rainPreference=null;
try { rainPreference=localStorage.getItem(rainSaveKey); } catch {}
let rainEnabled;
function applyRainMode(){
  // Use the device motion preference until the player makes an explicit choice.
  rainEnabled=rainPreference===null ? !rainMotion?.matches : rainPreference==="true";
  rainButton.textContent=raceText(rainEnabled ? "下雨 · 开" : "下雨 · 关");
  rainButton.setAttribute("aria-checked",String(rainEnabled));
}
rainButton.onclick=()=>{
  rainPreference=String(!rainEnabled);
  try { localStorage.setItem(rainSaveKey,rainPreference); } catch {}
  applyRainMode();
};
rainMotion?.addEventListener?.("change",applyRainMode);
document.addEventListener("race-language",applyRainMode);
applyRainMode();
const glassCentres=new Float32Array(33*4),glassEdges=new Float32Array(33*4);
function lowRoadRoof(s){
  const f=run?.pathFork;
  if(!f || run.pathSide===f.high || s>=f.merge || s<f.start)return null;
  const span=f.end-f.start;
  const begin=f.nose+Math.max(16,Math.min(28,span*.11)*.72);
  const end=f.design===2 ? f.taper : begin-20;
  let shelter=-10000;
  if(!simpleGraphics)for(const at of f.shelters){
    if(at+82>=s && at<s+425){shelter=at;break;}
  }
  return {begin,end,shelter,weight:smoothMemory((s-f.nose)/15)};
}
function sampleDrizzle(s,car,carPoint,fade,demo){
  if(track.chapterTwo || (track.index!==0 && track.index!==4) || !demo && run.memory)return;
  const glazed=track.index===4 && !demo;
  // Star City has a continuous vaulted shell, including the transparent
  // spans. Only the exterior preview omits the side panes and ceiling.
  const weather=glazed ? smoothMemory((track.cloudClimb-s-14)/138) : 1-fade;
  const roof=demo || glazed ? null : lowRoadRoof(s);
  const cut=roof?Math.max(
    smoothMemory(Math.min(s-roof.begin+6,roof.end-s+7)/14),
    .72*smoothMemory(Math.min(s-roof.shelter+7,roof.shelter+71-s)/16)):0;
  const amount=(demo ? .54 : weather*(1-cut))*(.925+.056*Math.sin(sceneTime*.71)+.019*Math.sin(sceneTime*1.68));
  if(amount<.004)return;
  const first=Math.floor(s/4)-8;
  if(glazed){
    for(let j=0;j<=32;j++){
      const station=(first+j)*4;
      const pane=starProfile(station);
      const p=basePoint(station,0,0),centre=view(p);
      const edge=view({x:p.x+pane.edge*Math.cos(p.h),y:p.y,z:p.z-pane.edge*Math.sin(p.h)});
      const k=j*4;
      glassCentres[k]=centre.x;glassCentres[k+1]=centre.y;glassCentres[k+2]=-centre.z;
      glassCentres[k+3]=pane.open;
      glassEdges[k]=edge.x-centre.x;glassEdges[k+1]=edge.y-centre.y;glassEdges[k+2]=centre.z-edge.z;
      glassEdges[k+3]=pane.height;
    }
  }
  const speed=demo?0:Math.min(115,run.speed);
  // Neither the dry deck nor a flying car can shed water from the tyres.
  const spray=demo || glazed || run.airborne || run.transition || run.countdown>0 ?
    0 : smoothMemory((speed-6)/54);
  const axis=(x,y,z)=>view({x:camera.x+x,y:camera.y+y,z:camera.z+z});
  const heading=demo?car.h:run.velocityHeading;
  return {amount,glazed,first,centres:glassCentres,edges:glassEdges,clock:sceneTime,
    low:simpleGraphics || mobileMode || resolutionLevel>=3,
    eye:camera,right:axis(1,0,0),up:axis(0,1,0),north:axis(0,0,1),
    speed,path:axis(Math.sin(heading),car.slope||0,Math.cos(heading)),
    axle:view(carPoint(0,-1.56,.07)),out:axis(Math.cos(car.h),0,-Math.sin(car.h)),
    spray};
}

function draw(s,homePreview=null) {
  const demo = state==="menu";
  const rivalMarkers=[];
  const fortress=track.index===5 && !demo;
  const freeRace=!demo && run.freeRace;
  const intro=fortress && run.transition?.kind==="fortressIntro" ? run.transition : null;
  const returnTime=intro ? Math.max(0,intro.time-(intro.whiteExtension || 0)-fortressRoadReveal) : 0;
  const cityPullback=!demo && run.cityLaunch>0 ? smoothMemory(run.cityLaunch/cityLaunchDuration) : 0;
  if(cityPullback) focal*=1-.16*cityPullback;
  const pullback=intro ? Math.sin(Math.PI*smoothMemory(returnTime/3)) : 0;
  const cueAge=fortress && !freeRace && !run.competition && !run.transition ? fortressCueAge() : -1;
  const build=.45*smoothMemory(cueAge/2.1)+.55*smoothMemory(cueAge/54);
  const driftBuild=build*(run?.driftWeight ?? 0);
  const shock=cueAge>=0 ? Math.sin(cueAge*21)*Math.exp(-cueAge*4.4) : 0;
  const driftRoll=driftBuild*clamp(run?.rigSlip||0,-.6,.6)*.036;
  const cueShake=shock*.058;
  const blast=fortress && !run.transition ? run.breakables?.debris.findLast(piece=>piece.kind==="traffic") : null;
  const blastAge=blast ? run.breakables.time-blast.time : Infinity;
  const blastShake=blastAge<.47 ? Math.sin(blastAge*49)*(1-blastAge/.47)*.038 : 0;
  if(fortress) {
    const speedStretch=build*smoothMemory((run.speed-28)/72);
    focal=height*(.70-.095*pullback-.117*speedStretch-.081*driftBuild-.084*shock);
  }
  const car = point(s,demo ? 0 : run.lateral,.055);
  const abyss=!demo && run.transition?.kind==="coreFall" ? run.transition : null;
  if(abyss && abyss.time>=1.35) {
    if(abyss.time>=fortressCityCut) drawCityFortressCollapse(abyss);
    else drawFortressCollapse(abyss);
    cinema.gate(1);
    return;
  }
  const falling=abyss ? Math.min(abyss.time,coreFallVisible) : 0;
  const groundY=car.y;
  if(!demo) {
    car.y=run.height+.055;
    car.slope=Math.tan(run.pitch);
  }
  const sceneProgress=!demo && run.transition?.kind==="arrival" ? clamp(run.transition.time/run.transition.duration,0,1) : 0;
  const diveProgress=!demo && run.transition?.kind==="dive" ? clamp(run.transition.time/run.transition.duration,0,1) : 0;
  const diving=!demo && run.transition?.kind==="dive";
  const diveSweep=Math.sin(Math.PI*diveProgress);
  const profile=sceneProgress>0 ? run.transition.profile : null;
  const sweep=run?.transition?.wasDive ? 0 : Math.sin(Math.PI*sceneProgress);
  const take=demo || abyss ? null : passage.choose();
  const chapterShot=track.chapterTwo && !demo && !take ? chapterTwo.camera() : null;
  let h = chapterShot ? run.cameraHeading+chapterShot.turn : demo ? (homePreview ? Math.atan2(homePreview.sin,homePreview.cos) : point(s-12).h) : run.cameraHeading+sweep*(profile?.side ?? 0)*.29;
  const speedVisual=demo ? 0 : clamp((run.speed-68)/37,0,1);
  const spray=demo ? 0 : boostRemaining();
  const sprayView=spray>0 ? nitroLens(run.quickTurbo) : 0;
  const jetView=(demo || run.transition || run.memory ? sprayView : jetLens(sprayView))*.61;
  const slideView=!demo && !run.memory && !run.transition && !chapterShot && !rainMotion?.matches ?
    (run.slideView||0)*smoothMemory((run.speed-12)/36) : 0;
  // Tie the lens to clearance above the actual deck. This also works
  // on a downhill landing, and during a change of speed in mid-air.
  const aerial=!demo && !chapterShot && !take && !run.transition && !run.memory && !rainMotion?.matches;
  const clearance=aerial && run.airborne && run.flightPace ? Math.max(0,car.y-groundY) : 0;
  // Follow the jump arc, independently of the rolling road below.
  const dropFlight=!demo && run?.airborne ? canyonAt(track,s) : null;
  const airTime=dropFlight ? Math.max(run.dropTime||0,(s-dropFlight.lip)/dropFlight.pace) : 0;
  const airView=dropFlight && aerial ?
    (run.jumpView??1)*smoothMemory(clearance/2.8)*smoothMemory(airTime/.52)*smoothMemory((dropFlight.duration-airTime)/.63) : 0;
  const liftView=dropFlight ? airView : smoothMemory(clearance/7.2);
  const plunge=dropFlight ? airView*smoothMemory((airTime-dropFlight.climb+.16)/1.14) :
    liftView ? liftView*smoothMemory(.46-run.verticalSpeed/(26*(run.flightRate||1))) : 0;
  // Separate the igniter's short pull from the sustained jet. The
  // existing coast envelope releases the lens even if a slide cuts the fuel.
  const liveMotion=aerial && state==="race";
  const jetAge=spray>0 ? run.quickTurbo.duration-spray : 0;
  const ignition=liveMotion ? smoothMemory(jetAge/.115)*(1-smoothMemory((jetAge-.105)/.34))*smoothMemory(spray/.19) : 0;
  const driftLoad=liveMotion && !run.airborne ?
    Math.min(1,slideView*.84+.46*(run.driftWeight||0)*smoothMemory(run.speed/46)) : 0;
  const swing=driftLoad*clamp((run?.rigSlip??0)*2.35,-1,1);
  const steepView=dropFlight ? airView*clamp(42/dropFlight.pace,.42,1) : 0;
  const landAge=aerial && run.landedAt!=null ? run.elapsed-run.landedAt : Infinity;
  const recoil=landAge>=0 && landAge<.46 ?
    Math.sin(landAge*22)*Math.exp(-landAge*9)*smoothMemory((.46-landAge)/.15) : 0;
  const impact=demo ? 0 : run.impact*(1-smoothMemory((.46-landAge)/.26));
  const motionCamera=!demo && !run.memory && !run.transition && !chapterShot;
  const slide=motionCamera ? cameraSlide+.48*swing : 0;
  const rushFov=motionCamera && track.index!==7 && track.index!==errorWorld ? cameraRush : 0;
  focal*=1-rushFov*.042-Math.abs(slide)*.028;
  const chase=.52*ignition-.34*driftLoad+2.74*liftView+(chapterShot?.distance ?? 0)+12+(track.index===7 ? 3.2 : speedVisual*1.5)+sweep*26+pullback*17+diveSweep*15+cityPullback*31+jetView*3.84;
  const behind = point(Math.max(0,s-chase*Math.cos(angleDelta(point(s).h,h))));
  const followY=dropFlight ? car.y+3.7*steepView+1.15*plunge : mix(groundY,car.y,.74)+.235*clearance;
  const chaseHeight=followY-.198*driftLoad-.09*ignition+.68*liftView-.62*recoil+5.3+jetView*1.1+cityPullback*8+(chapterShot?.height ?? 0)+pullback*3.6+sweep*(profile?.lift ?? 0)+Math.sin(sceneTime*53)*impact*.34;
  const climbStart=track.ascentStart ?? track.cloudClimb;
  const climbing=climbStart!==null && s>=climbStart;
  const slopeWeight=climbing ? smoothMemory((s-climbStart)/54) : 0;
  const cameraHeight=diving ? car.y+5.3+diveSweep*7 : falling ? car.y+5.3 : Math.max(behind.y+2.1,mix(chaseHeight,behind.y+4.84,.76*slopeWeight*(dropFlight ? 0 : 1)));
  const errorIntensity=track.index===errorWorld && !demo && !run.transition ? errorProgress() : 0;
  const elapsed=run?.elapsed ?? 0;
  if(track.index===errorWorld && !demo && !run.competition && !run.freeRace && !run.transition) {
    const opening=smoothMemory(elapsed/4);
    const speedWidth=smoothMemory((run.speed-20)/55);
    focal=height*(.92-opening*(.10+.17*speedWidth));
  }
  focal*=(1-.20*jetView-.019*ignition+.006*driftLoad)*(1-.101*liftView-.025*plunge+.033*recoil);
  const pulse=errorIntensity>0 ? errorHeartbeat(elapsed,errorIntensity) : 0;
  const shakeTime=elapsed*(.56+.55*errorIntensity);
  const pulseRoll=pulse*(.007*Math.sin(shakeTime*26)+.004*Math.sin(shakeTime*39));
  const pulsePitch=pulse*.0045*Math.sin(shakeTime*31);
  const flatPitch=.026*driftLoad-.006*ignition+.181*steepView+.042*airView+.118-.017*liftView+.064*plunge+.011*recoil+(chapterShot?.pitch ?? 0)+falling*.069+diveSweep*.25+pulsePitch+blastShake*.53+shock*.024-driftBuild*.027;
  const cameraPitch=!slopeWeight || demo ? flatPitch :
    mix(flatPitch,Math.atan2(cameraHeight-car.y-.52,chase)-Math.atan(.145*height/focal),slopeWeight);
  camera = homePreview ?? {pitchCos:Math.cos(cameraPitch),pitchSin:Math.sin(cameraPitch),x:car.x-Math.sin(h)*chase+Math.cos(h)*slide*.92, y:cameraHeight,
    z:car.z-Math.cos(h)*chase-Math.sin(h)*slide*.92,sin:Math.sin(h),cos:Math.cos(h),
    rollSin:Math.sin(cameraLean+pulseRoll+cueShake+driftRoll+blastShake+.027*swing),rollCos:Math.cos(cameraLean+pulseRoll+cueShake+driftRoll+blastShake+.027*swing)};
  if(take)h=passage.angleRig(take,car,h);
  const sky = ctx.createLinearGradient(0,0,0,height*.56);
  const surfacing=track.index===2 && s>track.length-345;
  const air=surfacing ? clamp((camera.y-12)/11,0,1) : 0;
  const orbit=track.ascentStart!==null ? clamp((camera.y-48)/480,0,1) : 0;
  const neighbor=nextTrack(track);
  if(!demo && !freeRace && !run.competition && !run.memory && !track.chapterTwo &&
     track.index!==7 && track.length-s<transitionRange+1200) warmPanorama(neighbor);
  const approach=clamp(1-(track.length-s)/transitionRange,0,1);
  const fade=freeRace || run?.competition && !demo || track.index===4 || track.index===5 || track.index===7 || track.index===errorWorld ? 0 : approach*approach*(3-2*approach);
  const upper=orbit ? blendHex(track.sky,"#090d29",orbit) : blendHex(track.sky,"#4e96c4",air);
  const lower=orbit ? blendHex(track.horizon,"#263e78",orbit) : blendHex(track.horizon,"#d9eded",air);
  sky.addColorStop(0,track.index===7 ? "#121e3e" : blendHex(blendHex(upper,"#091127",.30),neighbor.sky,fade));
  sky.addColorStop(.62,track.index===7 ? "#323e68" : blendHex(blendHex(upper,lower,.48),neighbor.horizon,fade*.62));
  sky.addColorStop(1,track.index===7 ? "#635977" : blendHex(lower,neighbor.horizon,fade));
  ctx.fillStyle=sky;
  ctx.fillRect(0,0,width,height);
  if(track.index===4 || track.index===5) paintFortressSky(h,track.index===4 ? -.012 : 0,1,true,!simpleGraphics);
  if(track.index===6 && !run?.memory) paintFortressSky(h,.035,mix(.62,1,smoothMemory(orbit)));
  const brush=beginHorizon();
  const skyStrength=[1,1,.99,1,.72,.89,1,.98,.98];
  const strength=(skyStrength[track.index]??.78)*(1-orbit);
  if(track.chapterTwo){
    const skyId=track.vistaIndex;
    photographicSky(skyId,h,(track.stage>=5?.92:.79)*(1-fade),brush);
    if(track.stage>=5)paintCloudBank(h,.91,brush);
    else paintDaylight(h,.23*(1-fade),brush);
  }
  else {
    photographicSky(track.index,h,strength*(1-fade),brush);
    if(fade>0)photographicSky(neighbor.index,h-point(track.length).h,fade,brush);
    if(air>0)paintDaylight(h,air*.65,brush);
  }
  if(!track.chapterTwo) {
    if(track.index===5 || track.index===7)paintCloudBank(h,track.index===5?.94:.74,brush);
    if(track.index===6 && orbit>.08)paintCloudBank(h,.85*smoothMemory((orbit-.08)/.25)*(1-smoothMemory((orbit-.54)/.32)),brush);
  }
  const clouds=[.032,.06,.15*air,.065,.08,.09,.1*(1-orbit),.105,0];
  paintHighClouds(h,clouds[track.index] ?? .45,brush);
  const vistaFade=demo || freeRace || run?.competition ? 0 : smoothMemory((approach-.12)/.79)*
    Number(track.index!==4 && track.index!==5 && track.index!==7 && track.index!==errorWorld);
  if(track.index===4 && !track.chapterTwo) drawPanorama(h,1-smoothMemory((s-track.cloudClimb+175)/173),track,camera,brush);
  else if(track.index!==4 || run?.memory) drawPanorama(h,track.chapterTwo ? .72 : (1-vistaFade)*(intro ? smoothMemory(returnTime/2.6) : 1),track,camera,brush);
  if(!demo && !freeRace && !run.competition && track.index!==4 && track.index!==5 && track.index!==7 && track.index!==errorWorld && track.length-s<transitionRange+450) {
    // Match the incoming panorama to the same coordinate frame as the joined road.
    const endpoint=point(track.length);
    const dx=camera.x-endpoint.x, dz=camera.z-endpoint.z;
    const cos=Math.cos(endpoint.h), sin=Math.sin(endpoint.h);
    if(neighbor.index!==4 || run?.memory) drawPanorama(h-endpoint.h,vistaFade,neighbor,{x:dx*cos-dz*sin,z:dx*sin+dz*cos},brush);
  }
  finishHorizon(brush);
  if(!simpleGraphics && !track.chapterTwo && (track.index===4 || track.index===5)){
    const open=track.index===4?1-smoothMemory((s-track.cloudClimb+220)/172):1;
    if(open>0)paintFortressSky(h,-.028,open*(track.index===4?.44:.37),false);
  }
  if(track.index===7 && dreamStars?.complete && dreamStars.naturalWidth) {
    ctx.globalAlpha=.38;
    ctx.drawImage(dreamStars,0,0,width,height*.70);
    ctx.globalAlpha=1;
  }
  if(track.index===7) {
    paintAurora();
    paintDreamClouds(s);
  }
  if(!track.chapterTwo && track.index!==4 && track.index!==5 && (track.index!==6 || run?.memory)) {
    const ribbon=[.13,.105,.065,.16,.68,.68,.28,.23,.13][track.index]??.35;
    paintFortressSky(h,.02,ribbon,false);
  }
  const skyId=track.visualIndex??track.index;
  const solarX=[.69,.36,.15,-.36,-.264,.38,-.27,.41,.52];
  const solarY=[.38,.22,.43,.315,.187,.239,.252,.206,.55];
  const bearing=fade>0?point(track.length).h:0;
  const localX=solarX[neighbor.visualIndex??neighbor.index]??.44;
  const lightWest=mix(solarX[skyId]??.44,localX*Math.cos(bearing)-.7*Math.sin(bearing),fade);
  const lightNorth=mix(.70,localX*Math.sin(bearing)+.7*Math.cos(bearing),fade);
  const lightHeight=mix(solarY[skyId]??.32,solarY[neighbor.visualIndex??neighbor.index]??.32,fade);
  const sun={x:camera.x-lightWest*2400,y:camera.y+lightHeight*2400,z:camera.z+lightNorth*2400};
  const projectedSun=view(sun);
  const glowX=width/2+focal*projectedSun.x/Math.max(projectedSun.z,200);
  const glowY=height*.55-focal*projectedSun.y/Math.max(projectedSun.z,200);
  passage.skyLight(skyId,glowX,glowY,projectedSun.z,fade,take,s);
  const glow = ctx.createRadialGradient(glowX,glowY,0,glowX,glowY,height*.52);
  glow.addColorStop(0,track.index===7 ? "#cabafa15" : track.index===2 ? "#b2ebf339" : "#fff0ce56");
  glow.addColorStop(1,"#fff0b000");
  if(track.index!==4 && track.index!==0 && track.index!==8 && projectedSun.z>100) {
    ctx.fillStyle=glow;
    ctx.fillRect(0,0,width,height*.55);
  }

  if(track.index!==4 && track.index!==5 && track.index!==7 && (track.ascentStart===null || orbit<.92)) {
    const groundY=track.index===4 ? -39 : landSurface;
    const span=2850;
    polygon([{x:camera.x-span,y:groundY,z:camera.z-span},{x:camera.x+span,y:groundY,z:camera.z-span},
      {x:camera.x+span,y:groundY,z:camera.z+span},{x:camera.x-span,y:groundY,z:camera.z+span}],blendHex(track.ground,neighbor.ground,fade),1,"terrain");
  }
  // Outside scenery cannot be seen beyond the nave walls. Keep both
  // approaches and all cutscenes, memories and aerial shots intact.
  const enclosed=h=>s>h.start+86 && s<h.end-330;
  const indoors=track.index===5 && !demo && !run.memory && !run.transition &&
    (track.halls.some(enclosed) || run.core && enclosed(run.core));
  if(!indoors){
    worldBackdrop(s);
    if(track.index===5) cloudKeep();
  }
  if(track.ascentStart!==null) {
    launchBackdrop(s,orbit);
    if(!run?.memory) spaceportDistricts(s);
  }
  if(demo || !run.competition) endingScene(s);
  if(track.index!==4 && track.index!==errorWorld && run?.previous && !demo && s<165) renderJoinedCourse(run.previous,false,s);
  if(!track.chapterTwo && !freeRace && (demo || !run.competition) && track.index!==4 && track.index!==5 && track.index!==7 && track.index!==errorWorld && track.length-s<transitionRange) renderJoinedCourse(nextTrack(track),true,s);
  const lookAhead=track.index===4 ? 1240 : homePreview ? 520 : 315;
  const openFinalStretch=track.index===errorWorld && !run?.competition;
  const roadEnd=openFinalStretch ? Math.min(track.points.length-2,Math.floor((s+400)/4)*4) :
    track.index!==4 && approach>0 ? track.length :
    Math.min(track.length,Math.floor((s+lookAhead)/4)*4);
  const roadStart=Math.max(0,Math.floor((s-230)/4)*4);
  if(!abyss) {
    if(s<80 && !demo && !run.previous)startingDeck();
    renderCourse(roadStart,roadEnd);
    if(!demo && run.core?.fallAt!=null) {
      const end=track.length;
      const near=Math.max(end,s-90);
      const horizon=Math.max(end+1850,s+1850);
      strip(near,horizon,-roadHalfWidth-3,roadHalfWidth+3,"#535e83",0,"stone");
      strip(near,horizon,-roadHalfWidth,roadHalfWidth,track.road,.026,"asphalt");
      for(const edge of [-roadHalfWidth,roadHalfWidth]) strip(near,horizon,edge-.13,edge+.13,"#88e6f3",.08);
      for(let mark=near;mark<horizon;mark+=24) strip(mark,mark+9,-.09,.09,"#e1e6f4",.037);
    }
    if(!demo && run.core && !run.memory) drawPalace(run.core,roadStart,roadEnd,true);
  }
  if(openFinalStretch && s>track.bends.at(-1).end) {
    const horizon=Math.min(track.points.length-2,s+1240);
    if(horizon>roadEnd) {
      strip(roadEnd,horizon,-shoulderEdge,shoulderEdge,track.ground,.004,"terrain");
      strip(roadEnd,horizon,-roadHalfWidth,roadHalfWidth,track.road,.012,"asphalt");
    }
  }
  if(track.index===4) {
    if(s<85) {
      for(let a=-48;a<0;a+=4) baseSection(a,a+4);
      baseEndWall(-48);
    }
    // The ascending tube continues past the trigger and ends behind the whiteout.
    if(roadEnd>=track.length-4) {
      for(let a=track.length;a<track.length+52;a+=4) baseSection(a,a+4);
      baseEndWall(track.length+52);
    }
  }
  if(!demo && run.duel?.remote) {
    const duel=run.duel;
    if(!duel.opponent) duel.opponent={...duel.remote};
    duel.opponent.s=mix(duel.opponent.s,duel.remote.s,.28);
    const opponent=duel.opponent;
    opponent.across=mix(opponent.across,duel.remote.across,.28);
    const split=forkAt(track,opponent.s);
    const path=itinerary(track,opponent.s);
    // Interpolate on the same tier until the displayed car itself merges.
    if(!path || opponent.s<path.nose)opponent.tier=0;
    else if(duel.remote.tier && itinerary(track,duel.remote.s)===path)opponent.tier=duel.remote.tier;
    opponent.baseLane=opponent.tier || Math.sign(opponent.across) || 1;
    opponent.lane=opponent.across-(split ? opponent.baseLane*forkOffsetAt(split,opponent.s) : 0);
    drawRival(s,duel.opponent);
  }
  if(!demo && run.competition) {
    const goal=raceFinishDistance();
    if(!run.competition.elimination && !run.competition.headToHead && !run.competition.battle && run.competition.stage<2 && s>=goal-380) drawFinishPortal(goal);
    const positions=racePositions();
    for(const [index,driver] of positions.entries()) {
      if(!driver.player && !driver.respawnAt && driver.stage===run.competition.stage && driver.finishTime===null) {
        if(drawRival(s,driver)===false)continue;
        const marker=view(rivalPose(driver.s,driver.lane,2.4,Math.sign(driver.baseLane??driver.lane) || 1));
        if(marker.z>4 && marker.z<235) rivalMarkers.push({marker,rank:index+1,color:driver.color});
      }
    }
  } else if(!freeRace && !run?.memory && track.index===4 && s>=track.length-365) drawFinishPortal();
  if(!demo && !run.memory && !run.transition) {
    drawDestruction(s);
    if(track.index===errorWorld) drawErrorObstacle(s);
  }
  if(abyss) abyssRoad(s,abyss);
  if(!demo && !abyss && run.core && !run.memory) drawFortressCore(s);
  if(!freeRace && track.index!==4 && track.index!==errorWorld && s<260) arrivalDetails();

  car.h=demo ? car.h-.12 : take || run.transition || run.memory || chapterShot ?
    run.heading : (run.bodyYaw ?? run.heading);
  // Keep the rigid body and the exhaust on the same orthogonal basis.
  // Only steering in the air banks the body. Leave the contact patch alone.
  const bank=dropFlight ? -.016*airView*(run.airStrafe||0) : 0;
  const cb=Math.cos(bank),sb=Math.sin(bank);
  const cp=dropFlight ? Math.cos(run.pitch) : 1,sp=dropFlight ? Math.sin(run.pitch) : 0;
  const ch=Math.cos(car.h),sh=Math.sin(car.h);
  const carPoint = dropFlight && depthRenderer ? (right,forward,up)=>{
    const x=right*cb-up*sb, y=right*sb+up*cb;
    const z=forward*cp-y*sp;
    return {x:car.x+ch*x+sh*z,y:car.y+forward*sp+y*cp,z:car.z-sh*x+ch*z};
  } : (right,forward,up) => ({
    x:car.x+Math.cos(car.h)*right+Math.sin(car.h)*forward,
    y:car.y+up+forward*(car.slope||0),
    z:car.z-Math.sin(car.h)*right+Math.cos(car.h)*forward
  });
  if(!demo && !run.memory && !run.transition) drawDriftEffects(carPoint,build,car.h);
  if(!homePreview) {
    if(!depthRenderer && !dropFlight) {
      const shadow=offset=>({...carPoint(...offset,0),y:groundY+.013});
      polygon([shadow([-1.4,-2.7]),shadow([1.4,-2.7]),shadow([1.3,2.3]),shadow([-1.3,2.3])],"#081019",.48);
    }
    // A soft moving ground reference makes the landing distance readable.
    if(depthRenderer && clearance>.32){
      const alpha=smoothMemory((clearance-.32)/1.1)*(.14-.047*liftView);
      for(const extent of [1.18,1.66]){
        const w=extent+.061*clearance,d=w*1.73;
        polygon([point(s-d,run.lateral-w,.095),point(s-d,run.lateral+w,.095),
          point(s+d,run.lateral+w,.095),point(s+d,run.lateral-w,.095)],"#111927",alpha,"light");
      }
    }
    drawPlayerCar(car,carPoint,!demo && boostRemaining()>0);
    if(!demo && spray>0 && !run.transition && canUseBoostMechanics()) drawBoostTrail(carPoint,spray);
  }
  if(!demo && run.curbSide) {
    for(let i=0;i<6;i++) {
      const side=run.curbSide;
      const n=(sceneTime*8+i/6)%1;
      const offset=side*(roadHalfWidth-curbWidth);
      polygon([point(s-1-n*3,offset,.16),point(s-1.1-n*3,offset+.08,.22+n*.45),
        point(s-1.5-n*3,offset,.18)],i%2 ? "#ffce7a" : "#fff9c7",1-n*.8);
    }
  }
  if(depthRenderer) {
    // Star City's glazed vault covers the entire driving surface. Its
    // polished deck reflects the sky, but never collects water or impacts.
    const wetTarmac=rainEnabled && track.index===0 && !track.chapterTwo &&
      (demo || !run.memory) ? 1-fade : 0;
    const atmosphericTheme={...track,wetTarmac,sceneTime,lowRoad:demo?null:lowRoadRoof(s),sky:blendHex(upper,neighbor.sky,fade),horizon:blendHex(lower,neighbor.horizon,fade),
      carLane:demo ? 0 : run.lateral,carStation:s,shotPower:take?1+.42*(take.gate||0):1,
      beam:!mobileMode && resolutionLevel<3 && !demo,
      focus:!mobileMode && resolutionLevel<2 && take?.focus || 0,
      carShade:homePreview ? 0 : .66*(1-smoothMemory((car.y-groundY-.055)/2.4)),
      hazeMix:fade,hazeTarget:neighbor.index};
    if(!simpleGraphics && !demo && resolutionLevel<3 && !mobileMode) {
      const road=point(s,0,.012);
      const a=point(s-3),b=point(s+3);
      const grade=(b.y-a.y)/6;
      const at=view(road);
      const normal=view({x:road.x-grade*Math.sin(road.h),y:road.y+1,z:road.z-grade*Math.cos(road.h)});
      const nx=normal.x-at.x,ny=normal.y-at.y,nz=at.z-normal.z;
      const length=Math.hypot(nx,ny,nz);
      const distance=(-nx*at.x-ny*at.y+nz*at.z)/length;
      if(distance>1) {
        atmosphericTheme.roadPlane={x:nx/length,y:ny/length,z:nz/length,w:distance};
        atmosphericTheme.mirrorStrength=(1-resolutionLevel*.31)*(1-smoothMemory((Math.abs(grade)-.04)/.29));
      }
    }
    // View space is shared by geometry and shadow casting. Keep the local
    // height datum on the road, even in elevated tracking shots.
    atmosphericTheme.eye=camera;
    atmosphericTheme.eyeHeight=camera.y-groundY;
    const cameraOrigin=view(camera);
    const worldLight=view({x:camera.x-lightWest,y:camera.y+lightHeight,z:camera.z+lightNorth});
    const lightDirection={x:worldLight.x-cameraOrigin.x,y:worldLight.y-cameraOrigin.y,z:worldLight.z-cameraOrigin.z};
    if(track.index===0) {
      atmosphericTheme.horizon=blendHex("#322857",neighbor.horizon,fade);
      atmosphericTheme.fogDensity=.00123+wetTarmac*.00030;
    }
    if(track.index===4) {
      atmosphericTheme.horizon="#e7b6c6";
      atmosphericTheme.fogDensity=.00085;
    }
    if(track.index===7) atmosphericTheme.horizon="#665b81";
    if(rainEnabled){
      atmosphericTheme.drizzle=sampleDrizzle(s,car,carPoint,fade,demo);
      // The windshield belongs to the chase camera only. No lens overlay in
      // the flyovers, garage, cutaways or anywhere under Star City's vault.
      if(wetTarmac && !demo && !run.transition && run.countdown<=0 && atmosphericTheme.drizzle){
        atmosphericTheme.windshield=atmosphericTheme.drizzle;
        atmosphericTheme.windshield.arrival=smoothMemory(run.elapsed/.75)*(1-cityPullback);
        atmosphericTheme.glassTurn=run.steering||0;
      }
    }
    depthRenderer.draw(ctx,canvas.width,canvas.height,width,height,focal,atmosphericTheme,lightDirection,pulse,shakeTime);
  }
  for(const {marker,rank,color} of rivalMarkers) {
    const x=width*.5+focal*marker.x/marker.z;
    const y=height*.55-focal*marker.y/marker.z;
    const size=clamp(25-marker.z*.054,12,24);
    ctx.save();
    ctx.fillStyle="#131827d9";
    ctx.fillRect(x-size*.57,y-size*.57,size*1.14,size*1.14);
    ctx.strokeStyle=color;
    ctx.strokeRect(x-size*.57,y-size*.57,size*1.14,size*1.14);
    ctx.fillStyle="#fff";
    ctx.font="700 "+size*.86+"px system-ui";
    ctx.textAlign="center";
    ctx.textBaseline="middle";
    ctx.fillText(String(rank),x,y);
    ctx.restore();
  }
  if(diveProgress>.89) {
    const splash=clamp((diveProgress-.89)/.11,0,1);
    ctx.fillStyle="rgba(85,211,224,"+splash*.46+")";
    ctx.fillRect(0,0,width,height);
    ctx.strokeStyle="rgba(207,250,251,"+splash*.72+")";
    ctx.lineWidth=1.3;
    for(let i=0;i<34;i++) {
      const x=width*(hash(i+351)%1), y=height*(.56-(hash(i+83)%1)*splash*.55);
      ctx.beginPath();
      ctx.arc(x,y,1.5+(hash(i+99)%1)*height*.012*splash,0,Math.PI*2);
      ctx.stroke();
    }
  }
  const roadRush=fortress ? .27+.73*clamp(run.speed/95,0,1) :
    Math.max(speedVisual*.62,rushFov*.75)*(track.index===7 ? .065 : 1);
  const streakIntensity=Math.max(roadRush,.54*liftView+.26*plunge+.13*airView);
  const rush=build*smoothMemory(((run?.speed ?? 0)-20)/80);
  const driftStreak=!demo && !run.memory && !run.transition ?
    (run.driftWeight||0)*smoothMemory((run.speed-18)/65) : 0;
  if(!reducedMotion?.matches && (streakIntensity>.06 || driftStreak>.06)) {
    const opacity=clamp(streakIntensity*(.38+.31*rush)+(.25+.19*slideView)*driftStreak,0,1);
    ctx.strokeStyle="rgba(172,230,255,"+opacity+")";
    ctx.lineWidth=fortress ? 2.25+1.05*rush : 1.6;
    ctx.beginPath();
    const count=simpleGraphics ? 18 : 26+Math.round(24*rush+10*driftStreak);
    const focusX=width*(.5+slide*.075);
    for(let i=0;i<count;i++) {
      const angle=i*2.399;
      const offset=.62+((hash(i+25)%1+speedLinePhase)%1)*.66;
      const spread=offset+rush*.13;
      const length=.055+streakIntensity*(.095+.23*rush+.22*driftBuild)+(.12+.09*slideView)*driftStreak;
      const dx=Math.cos(angle)*width*.68, dy=Math.sin(angle)*height*.7;
      ctx.moveTo(focusX+dx*spread,height*.52+dy*spread);
      ctx.lineTo(focusX+dx*(spread+length),height*.52+dy*(spread+length));
    }
    ctx.stroke();
  }
  if(fortress) drawFortressStars(carPoint,streakIntensity);
  if(blast) drawInterceptorBlast(blast,blastAge);
  if(!demo && run.competition?.battle) {
    for(const wreck of run.breakables.debris) {
      if(wreck.kind==="traffic") drawInterceptorBlast(wreck,run.breakables.time-wreck.time);
    }
  }
  drawFortressCue(cueAge);
  if(!demo && !abyss){
    if(track.index!==0 || track.chapterTwo) passage.floaters(track.visualIndex??track.index,s,take);
    if(take)passage.finish(take);
  }
  if(track.chapterTwo && !demo) chapterTwo.effects();
  if(!demo && !take && !chapterShot) drawSlipMeter(carPoint);

}

function errorHudText(text) {
  const glyphs=errorGlyphAlphabet;
  return Array.from(String(text), (character,index)=>{
    if(character===" ") return character;
    return glyphs[Math.floor((hash(character.codePointAt(0)*31+index*13)%1)*glyphs.length)];
  }).join("");
}

function traceCourse(path,course,x,y){
  const line=p=>path.lineTo(x(p),y(p));
  if(!course.forks?.length){
    for(const p of course.route)line(p);
    return;
  }
  let i=0;
  for(const fork of course.forks){
    for(;i<fork.start;i+=8)line(course.points[i]);
    const entry=course.points[fork.start];
    line(entry);
    for(const side of [-1,1]){
      if(side===1)path.moveTo(x(entry),y(entry));
      for(let s=fork.start+4;s<fork.end;s+=4){
        const p=course.points[s],d=side*forkOffsetAt(fork,s);
        line({x:p.x+d*Math.cos(p.h),z:p.z-d*Math.sin(p.h)});
      }
      line(course.points[fork.end]);
    }
    i=8*Math.ceil(fork.end/8);
  }
  for(;i<course.length;i+=8)line(course.points[i]);
  line(course.points[course.length]);
}
const minimapPaths=new WeakMap();
let lastMinimap=null;

const mainlineStageStories={
  0:"曾经流光溢彩的都市，霓虹灯牌明暗闪烁，大半楼宇已经被极光能量侵蚀，空气带着浑浊的微光。昔日喧嚣街道空无一人，只剩残破招牌在风中摇晃。你穿行在崩塌的楼宇之间，身后是正在死去的城市，前方是笼罩天地的诡异极光。你没有退路，引擎轰鸣是你唯一的应答。",
  1:"离开城市，旷野在眼前铺开。连片风车缓慢转动，风穿过巨大叶片，发出沉闷呼啸。这片原野暂时还没有被极光彻底吞噬，但天边的极光正在缓慢蔓延。风推着车身向前，你看见远方地平线上，穹顶要塞模糊的轮廓第一次浮现。",
  2:"大地开裂，陷落形成巨大断层，旧日水下通道裸露出来。潮湿的水汽弥漫在赛道四周，岩壁上残留着海水褪去留下的痕迹。极光的微光渗进幽深裂隙，四周安静得可怕。这里是大地的伤疤，圣土计划正在一点点改写这片土地原本的样貌。",
  3:"寒气席卷而来，连绵冰川横亘前路。冰层表面浮动着淡紫色极光流光，冰层之下封存着旧时代的痕迹。低温啃噬车身，极光在这里最为浓烈。这片冻土正在被计划改造，冰冷的光正在慢慢同化一切，你必须穿越这片冰封的屏障。",
  6:"废弃的群星接口静静矗立，巨大发射架锈蚀残破，曾经望向星海的设施如今被极光笼罩。这里曾是人类奔赴远方的起点，现在却沦为圣土计划的观测站点。残破的雷达依旧在微弱运转，不断向穹顶要塞传输着大地的数据。",
  4:"一座座层叠耸立的塔楼连成一片，这是靠近穹顶的前沿聚居地。这里的居民已经被极光影响，被迫接受要塞的秩序。街道压抑死寂，所有人都被禁锢在穹顶的规则之下。你疾驰穿过层层楼宇，距离目标，越来越近。",
  5:"巨大的云端要塞悬浮在头顶，穹顶遮蔽大片天空。极光从要塞核心向外扩散，所有的异变都源于此地。机关的低沉嗡鸣在空气里震荡，你已经抵达终点。冲破最后的封锁，摧毁核心，终止这场吞噬世界的极光圣土计划。"
};

function updateMainlineStageStory(dt) {
  const strip=el("stage-story");
  const line=raceText(mainlineStageStories[track.index]);
  const visible=line && !run.competition && !run.freeRace && !run.transition &&
    run.countdown<=0 && (state==="race" || state==="pause");
  if(!visible) {
    strip.hidden=true;
    return;
  }
  if(run.stageStory?.course!==track) {
    run.stageStory={course:track,typed:0,lastKeystroke:-Infinity,elapsed:0};
    resetCaption(strip);
    strip.style.opacity="";
  }
  const story=run.stageStory;
  if(state==="race") {
    story.elapsed+=dt;
    if(story.typed<line.length) {
      typeStoryLine(story,line,strip,dt,story.elapsed,chineseStory?14:Math.max(28,line.length/8.25));
      if(story.typed===line.length) story.completedAt=story.elapsed;
    }
  }
  const hold=story.completedAt===undefined ? 0 : story.elapsed-story.completedAt;
  if(hold>=4.4) strip.style.opacity=String(1-smoothMemory((hold-4.4)/.6));
  strip.hidden=hold>=5;
}

const mainlineDialogues={
  0:[
    "残存的霓虹在楼宇间明灭摇曳，兀自坚守着将熄的光呀。",
    "昔日繁华早已落幕，只剩下空洞的城郭承载虚假的光晕。",
    "极光的流雾已经浸润整座城区，环境监测的各项指标持续失常。",
    "墙体不断崩裂剥落，道路之下潜藏着无数随时陷落的裂隙。",
    "这里曾是整片大陆烟火汇聚的所在，承载无数人的朝夕，是吗？",
    "是的。极光圣土计划把这里的人间烟火都抹去了。",
    "前方高架桥已经断裂，高速通过弯道时极易失去车辆的平衡。",
    "收到。我已经减速，会稳住车身过弯。",
    "零星闪烁的灯牌，如同旧时代遗落在废墟之中最后的残影。",
    "这些虚妄的光影，根本无法掩盖这片世界正在崩坏的事实。",
    "出城的通路已经完成锁定，行进轨迹的偏差尚处在可控范围。",
    "沿途废墟障碍密布，我会时刻留意路况，谨慎地向前推进。",
    "这片伪装出来的温柔微光，很容易让人产生不切实际的错觉。",
    "我始终保持清醒，一路前行的目标自始至终都是穹顶要塞。",
    "好吧，那就继续向前，尽快离开这片死寂荒芜的城区。"
  ],
  1:[
    "旷野长风穿过林立的风轮，在天地间诉说着断续的余响。",
    "巨大的风车依旧周而复始转动，只是风的秩序早已被打乱。",
    "天边延展的极光不断向外扩张，它侵蚀大地的范围还在增长。",
    "这片原野，是当下为数不多尚未被极光彻底异化的净土。",
    "可这份安宁只是短暂的假象，计划的侵蚀可不会就此止步呀。",
    "在地平线的尽头，已经能够隐约看见穹顶要塞朦胧的轮廓。",
    "横亘而来的阵风会持续推扯车身，你需要时刻把控车辆重心。",
    "我明白。风再乱，我也会稳住方向。",
    "原野视野开阔，可越是空旷，要塞带来的压迫感就越是深重。",
    "确实。离要塞越近，地面的异变就越明显。",
    "青草仍在随风起伏，它们尚且无从知晓即将降临的浩劫。",
    "正是因为世间尚存这般美好的事物，我才不能停下前行。",
    "遥遥凝望那悬浮的轮廓，一种沉重的宿命感漫上心头。",
    "我会稳住行进的节奏，顺着旷野的脉络持续向前突进。",
    "好吧，抓紧穿越这片原野，不要被蔓延的极光追上脚步。"
  ],
  2:[
    "大地在此撕裂出一道深邃的创口，周遭的沉寂异乎寻常啊。",
    "曾经被汪洋填满的沟壑已然干涸，只剩下浸润水汽的岩壁。",
    "裂隙深处坠着极光散落的碎光，如同沉眠于深渊的星子，是吗？",
    "四下寂静无声，就连流动的风声都微弱到几乎难以察觉。",
    "这片区域的信号衰减剧烈，我需要反复校准我们的行进路线。",
    "收到。我先放慢一点，这里的弯道经不起半点失误。",
    "这片大地正在被强行重塑，旧时代的痕迹会被一点点抹除。",
    "极光圣土计划，执意要消去这片土地原本自然生长的样貌。",
    "岩层之下持续传来震颤，我们脚下立足的赛道并不稳固。",
    "明白。我会贴着内侧走，尽量避开震动最厉害的路段。",
    "寒凉的气息顺着峡谷长风，悄无声息地向我们不断逼近。",
    "幽深裂隙的底部，封存着许多早已被世人遗忘的过往。",
    "不要被深渊死寂的氛围迷惑，你需要维持专注继续前行。",
    "穿过这片断层之后，我们将要面对更加严酷难行的前路。",
    "好呀，稳住行进方向，一同穿行过这片幽深破碎的裂痕。"
  ],
  3:[
    "凛冽寒气迎面席卷而来，仿佛要冻结周遭流动的一切气息。",
    "冰层之上流转着不定的极光流光，在冰面铺展开淡紫的纹路。",
    "厚重冰层之下，封存着属于万古之前遥远而古老的故事，是吗？",
    "是啊。那些东西还封在冰里，路面下却已经有裂缝了。",
    "这里是极光扩散速率最快、能量浓度最为强盛的区域。",
    "要塞释放的力量，在这片冻土之上感受得格外清晰而沉重。",
    "千万别离开主赛道呀，冰层外侧是深不见底的寒冰深渊。",
    "我明白。我会稳住速度，尽量不让车身打滑。",
    "这些流动的紫光看似柔和浪漫，内里却蕴藏着毁灭的力量。",
    "越是瑰丽诡谲的异象，越是需要警惕，不能轻易为之迷惑。",
    "冰层折射漫天光色，将整片辽阔的天地都染成朦胧紫调。",
    "我能够清晰感知，距离事件背后的真相正在一点点靠近。",
    "持续的低温会不断消耗车辆动力，需要预留充足的余量。",
    "彻骨严寒无法压制引擎的轰鸣，我会继续向着前方奔赴。",
    "好吧，借着极光铺洒的微光，我们继续向着远方前行。"
  ],
  6:[
    "锈蚀的钢架向苍穹伸展，这里曾是人类眺望星海的驿站。",
    "这片曾经奔赴星辰的起点，如今早已沉寂在荒芜之中。",
    "谁能料到，昔日仰望星河的地方，会沦为监视大地的耳目，是吗？",
    "雷达阵列依旧不停运转，持续向穹顶传送整片大地的数据。",
    "曾经奔赴星海的炽热梦想，就这样被冰冷的秩序禁锢封存。",
    "确实。想到这里曾承载过什么，我就更想毁掉穹顶的核心。",
    "基地内部通道纵横交错，岔路繁多，千万不要迷失方向。",
    "收到，我沿着你标出的路线走。",
    "各类仪器仍在闪烁，机械忠实地执行着要塞下达的指令。",
    "它们本身并无善恶，只是被动成为圣土计划征用的工具。",
    "旧时代望向浩瀚星空的憧憬，想来实在令人心生怅惘呀。",
    "我们此番奔赴，也是为了守护这份曾经望向星海的热忱。",
    "监测装置的扫描频次正在不断升高，我们已经暴露在视野中。",
    "压迫感持续攀升，穹顶要塞已经悬浮在不远的上空。",
    "好呀，穿过这片废墟，前方城镇的轮廓已经清晰可见。"
  ],
  4:[
    "层层叠叠的塔楼向上堆叠，遮蔽了大半本该澄澈的天穹。",
    "这里是穹顶要塞向外延伸，最靠前的一处前沿聚居之地。",
    "街巷之中一片静默，此地的居民都被严苛的秩序束缚，是吗？",
    "是的。他们被迫接受这一切，连离开的选择都没有。",
    "街巷各处布设着监测装置，我们疾驰之时需要尽量隐蔽。",
    "我不会被这些阻拦困住，前进的目标直指穹顶的核心。",
    "你抬眼看看呀，极光已经铺满了整个天际。",
    "每向前推进一段距离，要塞施加的威压就厚重一分。",
    "楼宇之间巷道狭窄局促，行进途中要留意散落的障碍。",
    "明白。我会留意障碍，沿着楼宇之间的巷道穿过去。",
    "吹拂街巷的风，都裹挟着一种沉闷压抑、难以舒展的气息。",
    "这里的人们默默等候，期盼束缚他们的枷锁能够破碎。",
    "穿过这片城区之后，我们便能看见悬浮于天际的圣城。",
    "这是最后的长路，我会咬紧牙关，坚持走完这段路途。",
    "好吧，再坚持片刻，终点就在云层之上静静等候。"
  ],
  8:[
    "刚刚接收的坐标数据流，在一瞬间被不明信号篡改扰动。",
    "周遭景物开始重叠闪烁，脚下的道路失去原本的质感。",
    "时空连接密钥发生乱码偏移，我们被拖拽进时空夹缝之中。",
    "这里的景象与外界相似，可一切都只是虚假重叠的倒影。",
    "周遭气流舒缓，光影柔和静谧，仿佛一场不会苏醒的幻梦，是吗？",
    "是啊，安静得有些过头了。越是这样，我越不敢放松。",
    "远方穹顶的轮廓不断扭曲分裂，在视野里反复消散重组。",
    "这是世界剥离出来的错误位面，所有既定的秩序在此失效。",
    "我的监测数据全部错乱，时空壁垒正在缓慢蚕食我们的存在。",
    "虚无的压迫笼罩四方，这片空间本能排斥来自现实的来客。",
    "倘若继续停留于此，我们将会永远困在这片迷途幻境之中。",
    "我稳住车身姿态，尝试重新对接最初的密钥通行通道。",
    "信号正一点点回笼呀，错位的时空壁垒正在被我们击穿。",
    "我也看到了。幻境正在崩塌，天光回来了。",
    "好呀，我们挣脱迷途桎梏，真正的穹顶要塞就在前路显现。"
  ],
  7:[
    "你的信号很轻，像隔着一场梦。你还能听见我吗？",
    "能。只是眼前的路，让我想起我们一路经过的地方。",
    "别急着找出口。跟着那些熟悉的灯光走。",
    "好。等我醒过来，我们在风车下面见。"
  ]
};

const radioOpening={
  0:["听得见吗？我在远端给你看路。","听得见，信号很清楚。","前面路口是通的。","收到，我进去了。"],
  1:["出城了。我切到原野地图。","收到，侧风有点强。","我看见了，先稳住。","稳住了，继续走。"],
  2:["信号在掉。你听得见吗？","听得见，有点杂音。","我切个频段试试。","好多了，你继续说。"],
  3:["进冰原了，车况怎么样？","仪表正常，路有点滑。","我帮你盯着前面的弯。","好，我稳一点。"],
  6:["基地入口已经标好。","收到，我看见发射架了。","雷达还在扫，抓紧通过。","明白，我继续往前。"],
  4:["我接上星阙的地图了。","收到，这里的楼好密。","沿主路走，我盯着出口。","好，你给我报位。"],
  7:["车手，还在吗？","我在。这里好安静。","那就跟着我的声音走。","好，我听见了。"],
  8:["坐标又跳了，呼叫车手。","我在。前面的路在闪。","先别追坐标，盯住路面。","收到。别断线。"]
};
const fortressOpening={
  short:["刚才太惊险了呀，我差点找不到你。","我出来了，还听得见你。","信号稳了，我继续给你看路。","好，陪我走完这段。"],
  long:["刚才真的吓到我了。你的定位整个掉出了地图。","我听见你一直在呼叫我。","嗯，现在重新接上了。前路我替你盯着。","收到。你的声音还在，我就知道往哪开。"]
};

const fortressRadio={
  short:[
    ["还记得出城的时候吗？那时我只想着，先陪你开到原野。","现在回头看，我们已经走了这么远。"],
    ["风车转过一圈，影子就扫过整条路。我在地图上看了好久。","等回去，我们在风车下面站一会儿吧。"],
    ["从深海到冰川，你每次驶出黑暗，我这边都会重新亮起一个点。","原来你一直看着。难怪我每次都知道该往哪儿走。"],
    ["星阙的灯已经看不清了。前面的云里，只有要塞的红光。","嗯。一路上那么多人等天亮，我会把剩下这段路走完。"],
    ["前面的震动是从要塞深处传来的。听得见吗？","听得见。现在换它等我了。"]
  ],
  long:[
    ["从霓虹都会出发时，我们连原野能不能穿过去都不知道。","是啊。那时候，前面只有一条路和你的声音。"],
    ["你驶过风车原野时，我听见风掠过麦梢。后来就只剩引擎声了。","我还记得风车的影子。等天亮了，想回去看看。"],
    ["在深海里，你的信号曾经消失过几秒。我连呼吸都忘了。","我也以为通讯断了。再听到你的声音时，我才发现自己握得有多紧。"],
    ["冰川上的光很漂亮。我一直想跟你说，又怕你分心。","我也看见了。等这场灾难过去，我们可以慢慢看。"],
    ["群星接口的人造过那么高的发射架。那时候，大家抬头看的是星星。","总有一天，我们抬头时会重新看见它们。"],
    ["星阙那些没亮灯的窗户后面，一定还有人在等。","我知道。接下来这段路，也替他们走。"],
    ["穿过失真裂隙的时候，我差点认不出你的信号。可你还是回来了。","这一次也是。我会开到最后。"],
    ["红灯已经一路亮到云顶了。你听，那是整个要塞在震。","听见了。我们走了这么远，就为了让它停下。"]
  ]
};

function updateFortressRadio(panel) {
  const {s,elapsed,core}=run;
  const firstPillar=core.pillars[0].s;
  const radio=run.fortressRadio ??= {next:0,startedAt:-Infinity,active:null,finalAt:null};
  const exchanges=track.short ? fortressRadio.short : fortressRadio.long;
  const opening=track.short ? fortressOpening.short : fortressOpening.long;
  const openingLineDuration=3.5;
  const openingIndex=Math.floor((elapsed-12)/openingLineDuration);
  let message;
  let isPartner=true;
  let age;
  let duration;
  if(radio.finalAt===null && firstPillar-s<=350) radio.finalAt=elapsed;
  if(radio.finalAt!==null) {
    const sighting=elapsed-radio.finalAt;
    const farewell=sighting>=.9;
    message=track.short
      ? farewell ? raceText("剩下的路就交给你啦。再见，车手，风车下见。") : raceText("看见了，前面就是核心机关！")
      : farewell ? raceText("谢谢你陪我走了这么远。再见啦，车手……天亮后，风车下面见。") : raceText("我看到核心机关了！就在红光的正中央。");
    age=farewell ? sighting-.9 : sighting;
    duration=farewell ? 4.5 : .9;
  } else if(openingIndex<opening.length) {
    message=opening[openingIndex];
    isPartner=openingIndex%2===0;
    age=(elapsed-12)%openingLineDuration;
    duration=openingLineDuration;
  } else {
    const fraction=radio.next/exchanges.length;
    if(radio.next<exchanges.length && s>=fraction*(firstPillar-350) &&
      elapsed-radio.startedAt>=13) {
      radio.active=exchanges[radio.next++];
      radio.startedAt=elapsed;
    }
    const exchangeAge=elapsed-radio.startedAt;
    const replyAt=radio.next%2===0 ? 6 : 7;
    isPartner=exchangeAge<replyAt;
    age=isPartner ? exchangeAge : exchangeAge-replyAt;
    duration=4;
    message=radio.active?.[isPartner ? 0 : 1];
  }
  showRadioLine(panel,message,isPartner,age,duration);
}

function showRadioLine(panel,message,isPartner,age,duration,interference=false) {
  message=raceText(message);
  panel.hidden=!message || age>=duration;
  if(panel.hidden) return;
  const name=el("stage-dialogue-speaker");
  const text=el("stage-dialogue-text");
  panel.classList.remove("signal-restored");
  const speaker=isPartner ? raceText("星澜") : raceText("我");
  if(name.textContent!==speaker) name.textContent=speaker;
  if(text.textContent!==message || Boolean(text.classList.contains?.("interrupted-radio"))!==interference) {
    text.textContent=message;
    text.classList.toggle("interrupted-radio",interference);
    if(interference) {
      let count=0;
      text.innerHTML=message.replace(/coordinates|signal|link key|air|light|readings|barrier|daylight|坐标数据流|信号|时空连接密钥|气流|光影|监测数据|时空壁垒|密钥通行通道|天光/gi,word=>
        count++<2 ? '<span class="radio-interference">'+word+'</span>' : word);
    }
  }
  panel.classList.toggle("partner",isPartner);
  // Keep the last, very short, warning readable for most of its shot.
  const fade=Math.min(.36,duration*.16);
  panel.style.opacity=String(Math.min(smoothMemory(age/fade),smoothMemory((duration-age)/fade)));
}

function updateMainlineDialogue() {
  const panel=el("stage-dialogue");
  const lines=mainlineDialogues[track.index];
  if((!lines && !run.core) || state!=="race" || run.competition || run.freeRace || run.transition ||
    run.countdown>0 || run.elapsed<12) {
    panel.hidden=true;
    return;
  }
  panel.classList.add("fortress-dialogue");
  if(run.core) {
    updateFortressRadio(panel);
    return;
  }
  if(run.stageDialogue?.course!==track) {
    run.stageDialogue={course:track,index:-1,startedAt:-Infinity};
  }
  const dialogue=run.stageDialogue;
  const elapsed=run.elapsed;
  const progress=track.index===errorWorld ? errorProgress() : run.s/track.length;
  if(track.index===errorWorld && dialogue.connectionAt===undefined && progress>=.5) {
    dialogue.connectionAt=elapsed;
    dialogue.startedAt+=3.5;
  }
  if(dialogue.connectionAt!==undefined && elapsed-dialogue.connectionAt<3.5) {
    panel.hidden=false;
    panel.classList.add("signal-restored");
    const linkAge=elapsed-dialogue.connectionAt;
    panel.style.opacity=String(Math.min(smoothMemory(linkAge/.26),smoothMemory((3.5-linkAge)/.32)));
    panel.classList.remove("partner");
    el("stage-dialogue-speaker").textContent=raceText("系统");
    el("stage-dialogue-text").textContent=raceText("正在夺回密钥掌控权，开始建立连接......");
    return;
  }
  const opening=radioOpening[track.index];
  const openingIndex=Math.floor((elapsed-12)/3.5);
  if(openingIndex<opening.length) {
    showRadioLine(panel,opening[openingIndex],openingIndex%2===0,(elapsed-12)%3.5,3.5);
    return;
  }
  const next=dialogue.index+1;
  const wait=dialogue.index%2===0 ? 6 : 8;
  if(next<lines.length && elapsed-dialogue.startedAt>=wait &&
    progress>=Math.floor(next/2)*.105) {
    dialogue.index=next;
    dialogue.startedAt=elapsed;
  }
  const partner=dialogue.index%2===0;
  const interference=track.index===errorWorld && partner && dialogue.index%4===0;
  showRadioLine(panel,lines[dialogue.index],partner,elapsed-dialogue.startedAt,4.5,interference);
}

const mainlineAchievements={
  1:"风从最后一扇窗吹来",
  2:"让潮汐替我回信",
  3:"冰河记得春天",
  6:"向群星借火",
  4:"万家灯火，悬于一线",
  [errorWorld]:"无人接听的第九频段",
  5:"以孤身，叩天门",
  7:"长夜尽处，有人等你"
};

function awardAllMainlineAchievements() {
  for(const index of Object.keys(mainlineAchievements)) rememberAchievement("mainline-"+index);
}
el("achievements-clear").onclick=()=>confirmReset(raceText("确定清除全部成就记录？"),()=>{
  earnedAchievements.clear();
  achievementCollectionLoaded=true;
  rankAchievementPeak=0;
  try {
    localStorage.setItem(achievementSaveKey,"[]");
    localStorage.setItem(rankAchievementSaveKey,"0");
  } catch {}
  const status=el("garage-settings-status");
  status.textContent=raceText("全部成就已清除");
  status.hidden=false;
});
el("achievements-complete").onclick=()=>{
  achievementCollectionLoaded=true;
  awardAllMainlineAchievements();
  for(let tier=0;tier<rankNames.length;tier++) rememberAchievement("rank-"+tier);
  const status=el("garage-settings-status");
  status.textContent=raceText("全部主线与段位成就已达成");
  status.hidden=false;
};

const rankAchievementNames=["出发线上的微光","长街追月","日冕越肩","碎钻铺成的弯道","星图之外","终点以我为名"];
function openAchievementGallery() {
  if(state!=="menu" || mainlineLoading) return;
  const mainlineCards=Object.entries(mainlineAchievements).sort(([a],[b])=>careerOrder.indexOf(Number(a))-careerOrder.indexOf(Number(b)));
  // Older saves kept completed course records and mainline progress, but no arrival collection.
  if(!achievementCollectionLoaded) {
    for(const [index] of mainlineCards) {
      const position=careerOrder.indexOf(Number(index));
      if(mainlineFinished || best[index] || position>=0 && position<mainlineUnlocked) rememberAchievement("mainline-"+index);
    }
    for(let tier=0;tier<rankNames.length;tier++) {
      if(tier===0 ? mainlineFinished : rankAchievementPeak>=tier*rankTierSize) rememberAchievement("rank-"+tier);
    }
    achievementCollectionLoaded=true;
    try {localStorage.setItem(achievementSaveKey,JSON.stringify([...earnedAchievements]));} catch {}
  }
  const createCard=(title,condition,unlocked,rankTier=null)=>{
    const card=document.createElement("article");
    card.className="achievement-card"+(unlocked ? " earned" : "");
    const emblem=document.createElement("span");
    emblem.className=rankTier===null ? "achievement-symbol" : "rank-emblem tier-"+rankTier;
    emblem.setAttribute("aria-hidden","true");
    if(rankTier===null) emblem.textContent="✦";
    const name=document.createElement("h3");
    name.textContent=title;
    const requirement=document.createElement("p");
    requirement.textContent=condition;
    const status=document.createElement("small");
    status.textContent=unlocked ? raceText("已达成") : raceText("未达成");
    card.replaceChildren(emblem,name,requirement,status);
    return card;
  };
  el("achievement-mainline-list").replaceChildren(...mainlineCards.filter(([index])=>
    ![7,errorWorld].includes(Number(index)) || earnedAchievements.has("mainline-"+index)).map(([index,title])=>
    createCard(raceText(title),raceText("在主线剧情中抵达「")+raceText(themes[index].name)+(chineseStory?"」。":"” in the campaign."),earnedAchievements.has("mainline-"+index))));
  el("achievement-rank-list").replaceChildren(...rankAchievementNames.map((title,tier)=>{
    const points=tier*rankTierSize;
    const unlocked=earnedAchievements.has("rank-"+tier);
    return createCard(raceText(title),tier===0 ? raceText("完成第一章，解锁排位赛并获得青铜段位。") :
      raceText("排位赛达到")+raceText(rankNames[tier])+raceText(" I（累计 ")+points+raceText(" 分）。"),
      unlocked || earnedAchievements.has("rank-"+tier),tier);
  }));
  el("achievement-gallery").hidden=false;
  el("menu").hidden=true;
  el("achievement-gallery-back").focus?.();
}
el("achievements-open").onclick=openAchievementGallery;
el("achievement-gallery-back").onclick=()=>{
  el("achievement-gallery").hidden=true;
  showMenu();
  el("achievements-open").focus?.();
};

const achievementDuration=5.5;
function updateAchievement() {
  const popup=el("achievement");
  const title=raceText(mainlineAchievements[track.index]);
  const age=run.elapsed;
  const visible=Boolean(title && state==="race" && !run.competition && !run.freeRace &&
    !run.transition && !run.dreamArrival && run.countdown<=0 && age<achievementDuration);
  popup.hidden=!visible;
  if(!visible) return;
  rememberAchievement("mainline-"+track.index);
  const label=el("achievement-title");
  if(label.textContent!==title) {
    label.textContent=title;
    popup.style.setProperty("--achievement-fit",`${72/((chineseStory?1:.56)*title.length+4)}vw`);
  }
  const enter=1-(1-clamp(age/.18,0,1))**3;
  const rebound=smoothMemory((age-.18)/.18);
  const settle=smoothMemory((age-.36)/.23);
  const scale=mix(.64,1.24,enter)-.28*rebound+.04*settle;
  popup.style.setProperty("--achievement-flare",String(.58+.42*(1-smoothMemory((age-.18)/.8))));
  popup.style.opacity=enter*(1-smoothMemory((age-4.75)/.75));
  popup.style.transform=`translateX(${-110*(1-enter)+10*(enter-rebound)}px) scale(${scale})`;
}

let practicePrompt=null;
let practiceFade=null;
function updatePracticePrompt(field,text,lesson) {
  if(practicePrompt?.lesson===lesson && practicePrompt.text===text) return;
  const fadeOut=practicePrompt?.lesson===lesson && !field.hidden && field.textContent;
  practiceFade?.cancel();
  const prompt={lesson,text};
  practicePrompt=prompt;
  const reveal=()=>{
    if(practicePrompt!==prompt) return;
    practiceFade?.cancel();
    practiceFade=null;
    field.textContent=text;
    field.hidden=!text;
    if(text) practiceFade=field.animate([{opacity:0},{opacity:1}],{duration:340,easing:"ease-out"});
  };
  if(fadeOut) {
    practiceFade=field.animate([{opacity:1},{opacity:0}],{duration:230,easing:"ease-in",fill:"forwards"});
    practiceFade.onfinish=reveal;
  } else reveal();
}

function updateHud() {
  setInputFlag(el("memory-skip"),"hidden",!(state==="race" && track.index===7 && run.memory));
  const errorHud=track.index===errorWorld;
  const memory=run.memory && state!=="victory" ? memoryView() : null;
  const goal=run.competition ? raceFinishDistance() : run.freeRace ? freeRaceFinishDistance() : track.length;
  let drift=memory ? raceText("回忆巡航") : track.index===7 && !run.freeRace ? raceText("梦境自动驾驶") : (run.autopilot ? raceText("自动驾驶 · E 关闭") : run.airborne ? raceText("飞跃中") : run.drift ? raceText("漂移中") : raceText("E 自动驾驶"))+(run.rival ? (run.rival.s>run.s ? raceText(" · 第 2 名") : raceText(" · 第 1 名")) : "");
  if(run.core) drift=run.autopilot ? raceText("自动驾驶 · Shift+E 切换") : raceText("E 导弹 · Shift+E 自动驾驶");
  let distance=`${(Math.min(run.s,goal)/1000).toFixed(2)} / ${(goal/1000).toFixed(2)} km`;
  const battle=run.competition?.battle ? run.competition : null;
  if(battle) {
    drift=raceText("击毁 ")+battle.knockouts+" / "+battleTarget;
    distance=(chineseStory?"第 ":"Lap ")+battle.lap+raceText(" 圈 · ")+distance;
  } else if(run.competition?.headToHead) {
    const race=run.competition;
    const rank=race.rank ?? racePositions().findIndex(driver=>driver.player)+1;
    drift=raceText("对决赛 · 1v1 · 第 ")+rank+raceText(" / 2 名");
  } else if(run.competition?.elimination) {
    const race=run.competition;
    const active=race.opponents.length+1;
    const rank=race.rank ?? racePositions().findIndex(driver=>driver.player)+1;
    const remaining=Math.max(0,Math.ceil(race.nextCut-race.clock));
    drift=raceText("淘汰赛 · 第 ")+rank+" / "+active+raceText(" 名");
    if(state!=="raceResult") distance+=" · "+remaining+raceText(" 秒后淘汰末位");
  } else if(run.competition) {
    const race=run.competition;
    if(state!=="raceResult") {
      const rank=racePositions().findIndex(driver=>driver.player)+1;
      drift=raceText("竞速 ")+(race.stage+1)+raceText(" / 3 · 第 ")+rank+raceText(" / 7 名");
    } else drift=raceText("竞速结束 · 第 ")+race.rank+raceText(" / 7 名");
    distance=race.times.slice(0,race.stage).map((seconds,index)=>(chineseStory?"第 ":"Stage ")+(index+1)+raceText(" 段 ")+time(seconds)).join("　") || raceText("第 1 段");
    const fork=forkAt(track,run.s,100);
    if(fork && state==="race" && !run.transition && run.s>=fork.start-100 && run.s<fork.start) {
      distance+=raceText(" · 前方等长岔路 · 向左或向右选道");
    }
  }
  if(run.duel) {
    drift=run.duel.remote ? (run.s>=run.duel.remote.s ? raceText("双人对决 · 领先") : raceText("双人对决 · 追赶")) : raceText("双人对决 · 等待同步");
  }
  const songProgress=errorHud && !run.competition;
  const progress=el("progress");
  el("hud").classList.toggle("is-error-world",errorHud);
  el("hud").classList.toggle("boosting",boostRemaining()>0);
  progress.classList.toggle("is-error-world",errorHud);
  const max=songProgress ? 1 : goal;
  if(progress.max!==max) progress.max=max;
  const value=songProgress ? errorProgress() : Math.min(run.s,goal);
  if(progress.value!==value) progress.value=value;
  const assistedBend=run.assistDriving && !run.autopilot && !run.transition && run.countdown<=0 && track.bends.find(bend=>bend.end>run.s);
  const keyPrompt=assistedBend && run.confirmedBend!==assistedBend && assistedBend.start-run.s<=145 ?
    (assistedBend.direction<0 ? raceText("← / A · 向左") : raceText("→ / D · 向右")) : "";
  el("hud").classList.toggle("is-practice",Boolean(run.practice));
  el("hud").classList.toggle("story-cockpit",!run.competition && !run.practice && !run.freeRace);
  if(!run.practice)setInputFlag(el("turn"),"hidden",!warning);
  const turbo=run.quickTurbo;
  const visibleEnergy=canUseBoostMechanics() && (!run.transition || !!run.competition);
  el("hud").classList.toggle("story-energy",visibleEnergy && !run.competition && !run.freeRace && !run.practice && !run.duel);
  el("hud").classList.toggle("has-energy",visibleEnergy);
  setInputFlag(el("drive-energy"),"hidden",!visibleEnergy);
  setInputFlag(el("turbo-hud"),"hidden",!visibleEnergy);
  if(visibleEnergy && turbo)paintNitro(turbo);
  const battleAlert=el("battle-alert");
  const pin=battle && state==="race" ? Math.max(...battle.opponents.map(driver=>driver.pinTime)) : 0;
  setInputFlag(battleAlert,"hidden",!(pin>0));
  if(pin>0) {
    const label=raceText("路缘压制 · ")+Math.floor(pin*100)+"%";
    if(battleAlert.textContent!==label) battleAlert.textContent=label;
  }
  const labels={
    timer:run.countdown>0 ? String(Math.ceil(run.countdown)) : time(battle?.clock ?? run.elapsed),
    turn:warning,
    "assist-prompt":keyPrompt,
    notice:noticeTime>0 ? notice : "",
    track:memory ? raceText(memory.course.name) : raceText(track.name),
    speed:String(Math.round((memory?.speed ?? run.speed)*3.6)),
    drift:songProgress ? "" : drift,
    distance:songProgress ? "" : distance,
    "speed-unit":"km/h",
    "hud-controls":run.duel ? raceText("S 刹车 · Esc 房间菜单") : run.practice ? raceText("驾驶练习 · Esc 暂停") : battle ? raceText("挤住对手 1 秒 · 氮气喷射时碰撞击毁") : (errorHud || run.competition) ? raceText("S 刹车 · Esc 暂停") : raceText("E 自动驾驶 · S 刹车 · Esc 暂停")
  };
  for(const [id,label] of Object.entries(labels)) {
    const field=el(id);
    const text=errorHud && !(id==="assist-prompt") ? errorHudText(label) : label;
    if(id==="turn") {
      if(run.practice && field.animate && !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
        updatePracticePrompt(field,text,run.practice);
        continue;
      }
      practiceFade?.cancel();
      practiceFade=null;
      practicePrompt=null;
      setInputFlag(field,"hidden",!text);
    }
    if(field.textContent!==text) field.textContent=text;
  }
  const mapTrack=memory?.course ?? track;
  const {minX,maxX,minZ,maxZ} = mapTrack.bounds;
  const scale = Math.min(128/Math.max(1,maxX-minX),88/Math.max(1,maxZ-minZ));
  const x = p => 76+(p.x-(maxX+minX)/2)*scale;
  const y = p => 56-(p.z-(maxZ+minZ)/2)*scale;
  const car=memory ? mapTrack.points[Math.floor(memory.s)] : point(run.s,run.lateral);
  const heading=memory ? car.h : run.heading;
  const markerX=x(car), markerY=y(car);
  if(lastMinimap?.course===mapTrack && Math.abs(markerX-lastMinimap.x)<.32 &&
      Math.abs(markerY-lastMinimap.y)<.32 && Math.abs(angleDelta(lastMinimap.heading,heading))<.035) return;
  lastMinimap={course:mapTrack,x:markerX,y:markerY,heading};
  map.setTransform(2,0,0,2,0,0);
  map.clearRect(0,0,152,112);
  map.strokeStyle=errorHud ? "#ff97a7" : "#b7eaff";
  map.lineWidth=1.62;
  map.lineJoin=map.lineCap="round";
  if(typeof Path2D==="function") {
    let outline=minimapPaths.get(mapTrack);
    if(!outline) {
      outline=new Path2D();
      traceCourse(outline,mapTrack,x,y);
      minimapPaths.set(mapTrack,outline);
    }
    map.stroke(outline);
  } else {
    map.beginPath();
    traceCourse(map,mapTrack,x,y);
    map.stroke();
  }
  map.save();
  map.translate(markerX,markerY);
  map.rotate(heading);
  map.beginPath();
  map.arc(0,0,8.2,0,Math.PI*2);
  map.fillStyle=errorHud?"#ff1c423f":"#ffdf7640";
  map.fill();
  map.beginPath();
  map.moveTo(0,-7);
  map.lineTo(4.5,4.5);
  map.lineTo(0,2.5);
  map.lineTo(-4.5,4.5);
  map.closePath();
  map.lineWidth=1.3;
  map.strokeStyle="#171426";
  map.stroke();
  map.fillStyle=errorHud?"#ff4858":"#ffdf8f";
  map.fill();
  map.restore();
}

function returnToPreviousScreen() {
  if(!el("achievement-gallery").hidden) {
    el("achievement-gallery-back").onclick();
    return;
  }
  const dialogs=Array.from(document.querySelectorAll?.("dialog[open]") ?? []);
  if(dialogs.length) {
    const dialog=dialogs.at(-1);
    dialog.returnValue="";
    dialog.close();
    return;
  }
  if(el("developer-options").open && el("home-settings").open) {
    el("developer-options").open=false;
    return;
  }
  if(el("home-settings").open) {
    el("home-settings").open=false;
    return;
  }
  if(!el("engine-library").hidden) {
    el("engine-library-back").onclick();
    return;
  }
  if(engineDrawOpen) {
    if(engineReveal) revealEngines(true);
    else el("engine-back").onclick();
    return;
  }
  if(garageOpen) {
    el("garage-back").onclick();
    return;
  }
  if(!el("race-draw").hidden) {
    el("race-draw-cancel").onclick();
    return;
  }
  if(state==="menu") {
    if(mapSelectionOpen) el("map-selection-back").onclick();
    else if(!el("versus-menu").hidden) el("versus-back").onclick();
    return;
  }
  if(mainlineLoading) return;
  if(state==="race" && el("overlay").hidden && !poemEnding) {
    pause();
    return;
  }
  if(state==="story" || state==="errorFailure" || state==="pause" ||
      poemEnding || state==="victory" || state==="chapterTwoResult") {
    showMenu();
    return;
  }
  if(run?.competition || run?.duel) showVersusMenu();
  else showMenu();
}

function canActivateBoost() {
  return state==="race" && canUseBoostMechanics() && run.countdown<=0 &&
    !run.transition && !run.memory && !run.competition?.finished && el("overlay").hidden && boostRemaining()<=0;
}

function turboTargetSpeed() {
  const engine=run.duel ? null : enginesById.get(garage.installedEngine);
  const base=engine?.turboTopSpeed ?? stockTurboSpeed;
  const tune=(1+garage.levels.wing*garagePartStats.wing.percent/100)*(1+(engine?.speed ?? 0)/100);
  const limit=run.practice ? 52*vehicleSpeedFactor : topSpeedLimit*run.speedScale*tune;
  // Preserve a real speed gain even for a tuned car already above the base
  // burst speed. Clamp the entry speed so consecutive bursts never stack.
  const entry=Math.min(run.speed,limit);
  return Math.max(base,entry+15/3.6)+garage.nitroLevel*turboLevelStep/3.6;
}

function activateTurbo() {
  if(!canActivateBoost()) return;
  const turbo=run.quickTurbo;
  if(turbo.fuel<=0) return;
  // Release the tires immediately but unwind the body relative to the
  // actual travel direction. A fresh drift still cuts the jet normally.
  resetDriftInput(true);
  run.driftBlend=0;
  run.driftPace=null;
  // Snapshot the burst before the engine can charge the next one.
  if(run.nitroCoast) run.nitroCoast.speed=0;
  turbo.duration=turbo.fuel*nitroBurnTime;
  turbo.remaining=turbo.duration;
  turbo.fuel=0;
  turbo.targetSpeed=turboTargetSpeed();
  // Recompute the music-synced dream cruise from the actual position after the burst.
  if(track.index===7) run.cruise=null;
  if(run.competition) run.competition.turboUses=(run.competition.turboUses || 0)+1;
  run.speed=Math.max(run.speed,turbo.targetSpeed);
  sound?.play("turboJet");
}

function handleDriveKeyUp(event) {
  keys.delete(event.code);
}

function handleDriveKey(event) {
  if(event.code==="KeyO" && !event.metaKey && !event.ctrlKey && !event.altKey) {
    const tag=event.target?.tagName;
    if(tag==="INPUT" || tag==="TEXTAREA" || event.target?.isContentEditable) return;
    event.preventDefault();
    if(!event.repeat) returnToPreviousScreen();
    return;
  }
  if(poemEnding || mainlineLoading) return;
  if(chapterTwo?.handleKey(event)) return;
  if(state==="errorFailure") {
    if(event.code==="Space") {
      event.preventDefault();
      if(!event.repeat) advanceErrorFailure();
    }
    return;
  }
  if(state==="race" && run.quickTurbo && event.code==="Space") {
    event.preventDefault();
    if(!event.repeat) activateTurbo();
    return;
  }
  if(event.code==="KeyF" && state==="race" && track.index===errorWorld &&
    !run.transition && run.errorObstacle?.active && !event.repeat) {
    event.preventDefault();
    dodgeErrorObstacle(run.errorObstacle.active);
    return;
  }
  if(state==="story") {
    if(event.code==="Space") {
      event.preventDefault();
      if(!event.repeat) advanceStory();
    } else if(event.code==="Escape") showMenu();
    return;
  }
  if (event.code==="Escape" && !event.repeat) {
    if(state==="race") pause();
    else if(state==="pause") resume();
  }
  if(state==="menu") {
    if(event.code==="Escape" && !event.repeat && !el("versus-menu").hidden) {
      event.preventDefault();
      el("versus-back").onclick();
      return;
    }
    if(garageOpen && event.code==="Escape" && !event.repeat) el("garage-back").onclick();
    if(!garageOpen && event.metaKey && event.code==="KeyQ") {
      event.preventDefault();
      if(!event.repeat) toggleDeveloperMode();
    }
    return;
  }
  if(run.memory || (run.transition?.kind==="fortressIntro" || run.competition?.battle && run.transition?.kind==="racePortal")) return;
  if(state==="race" && ["KeyA","KeyD","ArrowLeft","ArrowRight"].includes(event.code)){
    const guided=run.assistDriving && !run.autopilot;
    let choosing=false;
    if(!event.repeat && run.countdown<=0 && !run.transition){
      const direction=event.code==="KeyA" || event.code==="ArrowLeft" ? -1 : 1;
      const fork=track.forks?.find(f=>run.s>=f.start-80 && run.s<f.gate);
      if(fork && (guided || run.autopilot || run.speedScale>1 && !run.competition)){
        const bend=track.bends.find(b=>b.start<=run.s && b.end>run.s);
        if(!bend || guided && run.confirmedBend===bend){
          // Keep even a tap that begins and ends between physics ticks.
          run.forkChoice={fork,side:direction};
          choosing=true;
          event.preventDefault();
        }
      }
      if(guided && !choosing){
        const bend=track.bends.find(b=>b.end>run.s);
        if(bend && bend.start-run.s<=145 && bend.direction===direction) run.confirmedBend=bend;
      }
    }
    if(guided){
      event.preventDefault();
      if(!event.fromTilt)keys.add(event.code);
      return;
    }
  }
  if(state==="race" && !run.duel && !run.practice && !run.competition && (track.index!==7 || run.freeRace) && event.code==="KeyE" && !event.repeat) {
    event.preventDefault();
    if(run.core && !event.shiftKey) {
      fireCoreMissile();
      return;
    }
    run.autopilot=!run.autopilot;
    run.cruise=null;
    resetDriftInput();
  }
  if(state==="race" && event.code==="KeyW") {
    event.preventDefault();
    if(!event.repeat && !keys.has("KeyW") && run.countdown<=0 && !run.transition && !run.autopilot &&
       !run.assistDriving && !(run.speedScale>1 && !run.competition)) {
      keys.add("KeyW");
      // Queue the edge even when W-up, steering and W-down land between
      // two physics steps. Two W taps before choosing a side only arm it.
      const turning=run.driftCarry && (run.driftGrace>slideSettleTime || run.driftTap);
      if(!run.airborne && (turning || (run.driftArmed>0 && run.driftTap))){
        run.deepTap=true;
      }else if(!run.driftCarry || run.driftGrace<=slideSettleTime){
        run.driftArmed=driftWindow;
      }
    }
  }
  if(state==="race" && ["KeyA","KeyD","KeyS"].includes(event.code)) {
    event.preventDefault();
    if(!event.repeat && event.code!=="KeyS" && (run.driftArmed>0 || run.driftCarry)){
      const direction=event.code==="KeyD"?1:-1;
      run.driftTap=track.chapterTwo && run.chapterMirror ? -direction : direction;
    }
    keys.add(event.code);
  }
}

window.addEventListener("keydown",handleDriveKey);
window.addEventListener("keyup",handleDriveKeyUp);
window.addEventListener("blur",()=>{if(state==="race") pause();});
document.addEventListener("visibilitychange",()=>{if(document.hidden && state==="race") pause();});

let simpleGraphics=false;
try { simpleGraphics=localStorage.getItem("apex-simple-graphics")==="true"; } catch {}
if(lowPowerBoot || !depthRenderer)simpleGraphics=true;
const graphicsButton=el("graphics-mode");

function applyGraphicsMode() {
  graphicsButton.textContent=simpleGraphics ? raceText("画质 · 简洁模式") : raceText("画质 · 写实");
  graphicsButton.ariaChecked=String(simpleGraphics);
  depthRenderer?.setSimpleGraphics(simpleGraphics);
}

graphicsButton.onclick=()=>{
  simpleGraphics=!simpleGraphics;
  try { localStorage.setItem("apex-simple-graphics",String(simpleGraphics)); } catch {}
  applyGraphicsMode();
};
applyGraphicsMode();

let mobileMode=!!window.raceDisplay?.small;
try {
  const savedDevice=localStorage.getItem("apex-device-mode");
  if(savedDevice==="mobile" || savedDevice==="desktop")mobileMode=savedDevice==="mobile";
} catch {}
let mobileSteer=0;
let tiltNeutral=null;
let tiltAngle=null;
const deviceButton=el("device-mode");
const mobileControls=el("mobile-controls");
const gyroStatus=el("gyro-status");

function updateDeviceMode() {
  deviceButton.textContent=mobileMode ? raceText("操作 · 移动端") : raceText("操作 · 电脑端");
  deviceButton.ariaChecked=String(mobileMode);
  document.body.classList.toggle("mobile-drive",mobileMode);
  if(!mobileMode) mobileControls.hidden=true;
  el("mobile-settings").hidden=!mobileMode;
  mobileSteer=0;
  tiltNeutral=null;
  tiltAngle=null;
  if(mobileMode) gyroStatus.textContent=raceText("可用触屏方向键，或启用陀螺仪");
}

deviceButton.onclick=()=>{
  mobileMode=!mobileMode;
  try { localStorage.setItem("apex-device-mode",mobileMode ? "mobile" : "desktop"); } catch {}
  updateDeviceMode();
};
updateDeviceMode();

function sendMobileKey(code,shiftKey=false,fromTilt=false) {
  handleDriveKey({code,shiftKey,fromTilt,repeat:false,preventDefault(){}});
}

function receiveTilt(event) {
  if(!mobileMode || !Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return;
  const angle=window.screen?.orientation?.angle ?? window.orientation ?? 0;
  const rotation=angle*Math.PI/180;
  const tilt=Math.sin(event.gamma*Math.PI/180)*Math.cos(rotation)+Math.sin(event.beta*Math.PI/180)*Math.sin(rotation);
  if(tiltNeutral===null || tiltAngle!==angle) {
    tiltNeutral=tilt;
    tiltAngle=angle;
    gyroStatus.textContent=raceText("陀螺仪已启用");
  }
  if(state!=="race") {
    mobileSteer=0;
    return;
  }
  const direction=Math.abs(tilt-tiltNeutral)<.10 ? 0 : Math.sign(tilt-tiltNeutral);
  if(direction!==mobileSteer && direction && run && !run.assistDriving && (run.autopilot || run.speedScale>1 && !run.competition)){
    const fork=track.forks?.find(f=>run.s>=f.start-60 && run.s<f.gate);
    if(fork)run.forkChoice={fork,side:direction};
  }
  if(direction!==mobileSteer && direction && run.assistDriving && !run.autopilot) {
    sendMobileKey(direction<0 ? "KeyA" : "KeyD",false,true);
  }
  mobileSteer=direction;
}

let gyroListening=false;
el("gyro-enable").onclick=async()=>{
  const orientation=window.DeviceOrientationEvent;
  if(!orientation) {
    gyroStatus.textContent=raceText("此浏览器未提供陀螺仪，可用触屏方向键");
    return;
  }
  try {
    if(!gyroListening && typeof orientation.requestPermission==="function" &&
      await orientation.requestPermission()!=="granted") {
      gyroStatus.textContent=raceText("未获传感器权限，可用触屏方向键");
      return;
    }
    if(!mobileMode) return;
    tiltNeutral=null;
    mobileSteer=0;
    if(!gyroListening) window.addEventListener("deviceorientation",receiveTilt);
    gyroListening=true;
    gyroStatus.textContent=raceText("请握稳手机等待校准");
  } catch {
    gyroStatus.textContent=raceText("无法读取传感器，可用触屏方向键");
  }
};
el("mobile-exit").onclick=()=>{
  if(mobileMode && state==="race") showMenu();
};
// Track fingers independently, even in webviews that drop pointer capture.
const drivePointers=new Map();
function releaseDrivePointer(event){
  const press=drivePointers.get(event.pointerId);
  if(!press)return;
  drivePointers.delete(event.pointerId);
  for(const other of drivePointers.values())if(other.code===press.code)return;
  press.button.classList.remove("pressed");
  handleDriveKeyUp(press);
}
function releaseTouchControls(){
  for(const pointerId of drivePointers.keys())releaseDrivePointer({pointerId});
  mobileSteer=0;
}
for(const button of mobileControls.querySelectorAll?.("[data-drive-key]") ?? []) {
  const code=button.dataset.driveKey;
  if(!["KeyA","KeyD","KeyS","KeyW"].includes(code)){
    button.onclick=()=>button.id==="mobile-turbo"?activateTurbo():sendMobileKey(code,button.dataset.shift==="true");
    continue;
  }
  button.onpointerdown=event=>{
    if(!mobileMode || state!=="race")return;
    event.preventDefault();
    releaseDrivePointer(event);
    drivePointers.set(event.pointerId,{code,button});
    try{button.setPointerCapture?.(event.pointerId)}catch{}
    button.classList.add("pressed");
    sendMobileKey(code);
  };
  button.onlostpointercapture=releaseDrivePointer;
}
for(const type of ["pointerup","pointercancel"])window.addEventListener(type,releaseDrivePointer,true);
window.addEventListener("blur",releaseTouchControls);
window.addEventListener("pagehide",releaseTouchControls);
document.addEventListener("visibilitychange",()=>{if(document.hidden)releaseTouchControls()});
function rotateDisplay(){
  releaseTouchControls();
  tiltNeutral=null;
  sceneResized();
}
window.addEventListener("orientationchange",rotateDisplay);
window.screen?.orientation?.addEventListener?.("change",rotateDisplay);

// A restored context has empty render targets. Resume on the next complete
// scene, keeping the car and the saved progress in the existing JS session.
function trackGraphicsContext(surface){
  surface.addEventListener("webglcontextlost",event=>{
    event.preventDefault();
    window.raceDisplay?.context(false);
    releaseTouchControls();
    if(state==="race" && !run?.duel)pause();
  });
  surface.addEventListener("webglcontextrestored",()=>{
    window.raceDisplay?.context(true);
    last=previousRefresh=nextPreview=0;
    depthRenderer?.setSimpleGraphics(simpleGraphics);
    sceneResized();
  });
}

function setInputFlag(button,property,value){
  if(button[property]!==value)button[property]=value;
}
function updateMobileControls() {
  if(!mobileMode) return;
  const visible=state==="race" && !run?.transition && !run?.memory && !run?.competition?.finished;
  if(mobileControls.hidden!==!visible) mobileControls.hidden=!visible;
  if(!visible) mobileSteer=0;
  setInputFlag(el("mobile-missile"),"hidden",!visible || !run.core);
  setInputFlag(el("mobile-dodge"),"hidden",!visible || track.index!==errorWorld);
  setInputFlag(el("mobile-auto"),"hidden",Boolean(run?.competition || run?.practice || run?.duel));
  const turboButton=el("mobile-turbo");
  setInputFlag(turboButton,"hidden",!visible || !canUseBoostMechanics());
  setInputFlag(turboButton,"disabled",!(visible && canActivateBoost() && run.quickTurbo.fuel>0));
}

function dreamEffects() {
  const caption=el("finale-caption");
  const sequence=state!=="menu" ? run?.transition : undefined;
  const fall=sequence?.kind==="coreFall" ? sequence.time : 0;
  const blackout=smoothMemory((fall-(coreFallVisible-.65))/.65);
  const entering=state!=="menu" ? run?.dreamArrival || 0 : 0;
  caption.hidden=!blackout && !entering;
  caption.style.backgroundColor=caption.hidden ? "" :
    "rgba(0,0,0,"+Math.max(blackout,smoothMemory(entering/dreamFadeDuration))+")";

  if(state==="menu" || track.index!==7 || run.freeRace || (run.memory && state!=="victory")) return;
  const veil=ctx.createRadialGradient(width*.5,height*.49,height*.12,width*.5,height*.49,width*.62);
  veil.addColorStop(0,"#cbd9ff00");
  veil.addColorStop(.5,"#b697ef16");
  veil.addColorStop(1,"#be92fb8c");
  ctx.fillStyle=veil;
  ctx.fillRect(0,0,width,height);

}

function drawMemoryClock() {
  if(state==="menu" || track.index!==7 || run.memoryCue===null) return;
  const index=Math.floor(run.memoryCue/1.2);
  const pulse=run.memoryCue%1.2;
  if(index>=3 || pulse>=.85) return;
  const radius=Math.min(width,height)*.31;
  const x=width*.5,y=height*.47;
  const alpha=.53*Math.sin(Math.PI*pulse/.85);
  ctx.save();
  ctx.globalAlpha=alpha;
  ctx.strokeStyle=["#c3dcff","#fff3dc","#e8c8ff"][index];
  ctx.fillStyle="#d9dbff24";
  ctx.lineWidth=Math.max(2,radius*.018);
  ctx.beginPath();
  ctx.arc(x,y,radius,0,Math.PI*2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  for(let i=0;i<12;i++) {
    const angle=i*Math.PI/6;
    ctx.moveTo(x+Math.sin(angle)*radius*.78,y-Math.cos(angle)*radius*.78);
    ctx.lineTo(x+Math.sin(angle)*radius*.89,y-Math.cos(angle)*radius*.89);
  }
  const hour=[0,12,20][index];
  const hand=hour*Math.PI/6;
  ctx.moveTo(x,y-radius*.66);
  ctx.lineTo(x,y);
  ctx.lineTo(x+Math.sin(hand)*radius*.44,y-Math.cos(hand)*radius*.44);
  ctx.stroke();

  ctx.restore();
}

let last = 0;
const endingPoem=`I see this racer.
He thinks we are only the end of this race.

It matters not. He thinks we belong to this world.

I like this racer. He ran well. He did not stop.
He reads our thoughts, as one reads the traces left by wind and aurora upon the earth.

While he was wrapped in the dream of speed, he remembered all of this.
Broken walls crushed beneath his wheels, long nights echoed by his engine’s roar, silent streets veiled by the aurora.

Speed is a language. Sharp, burning, braver than facing the despair beneath the dome.

What did this racer dream of?
He dreamed of a crumbling city, choking air, land sacrificed to a plan.
He dreamed of his war machine’s roar, the struggle in every bend, breakthrough after breakthrough along the blockade.
He dreamed of the charge, of resistance, of shattering the machine that rewrote the world.

He crossed the wasteland, cleared the ruins, pressed onward toward the floating fortress.
He came not to conquer, but to take back the breath the earth was owed.

The mechanism breaks.
The Aurora Sanctum Project grinds to a halt.
The stagnant luminous mist drifts apart, and the wind is free again.

Do you hear it?
The echo of the engine still rolls across the land.
All the dangers you braved, all the despair you bore, were not in vain.

And the world says:
You gripped the steering wheel amid stillness and death.
And the world says:
You stood against power with speed.
And the world says:
You did not bow in the wasteland.
And the world says:
You won the daylight back for this land.

Dust settles slowly.
The roar of the race car fades away.
The journey has reached its end.
But the road still waits for you.`;
const poemDuration=116;
let poemEnding=null;

const chineseEndingPoem=`我看见了这位车手。
他以为，我们只是这场竞逐的终点。

无妨。在他眼里，我们也属于这个世界。

我喜欢这位车手。他一路驰骋，从未停步。
他读懂我们的心念，正如读懂风与极光留在大地上的痕迹。

当他沉入速度之梦，往事一幕幕归来。
车轮下碾碎的断墙，引擎声回荡的长夜，极光笼罩的寂静长街。

速度是一种语言。锋利，炽热，敢于直面穹顶之下的绝望。

这位车手梦见了什么？
他梦见倾颓的城市、令人窒息的空气，以及为一场计划献祭的土地。
他梦见座驾的怒吼，弯道间的搏斗，还有一道道被冲破的封锁。
他梦见冲锋，梦见反抗，梦见亲手击碎那台改写世界的机器。

他穿过荒原，越过废墟，向浮空的堡垒一路挺进。
他来，为的是替大地夺回应得的每一口呼吸。

机关崩裂。
极光圣域计划终于停摆。
凝滞的光雾渐渐散去，风又能自由吹拂。

你听见了吗？
引擎的回声仍在大地上回荡。
你闯过的险境，你背负的绝望，都没有白费。

大地说，
你曾在死寂中紧握方向盘。
大地说，
你曾以速度向强权迎面冲去。
大地说，
你未曾在荒原上低头。
大地说，
是你为这片土地赢回了白昼。

尘埃缓缓落定。
赛车的轰鸣渐渐远去。
这一程，已经走到尽头。
前路依然在等你。`;

function beginPoemEnding() {
  poemEnding={elapsed:0};
  const poem=el("ending-poem");
  poem.textContent=chineseStory ? chineseEndingPoem : endingPoem;
  poem.lang=chineseStory ? "zh-CN" : "en";
  el("ending-title").lang=poem.lang;
  el("ending-title").textContent=chineseStory ? "致你" : "to you";
  poem.style.transform="translateY(100vh)";
  el("ending-title").hidden=true;
  el("ending").hidden=false;
  el("hud").hidden=true;
}

function advancePoemEnding(dt) {
  const ending=poemEnding;
  ending.elapsed+=dt;
  const poem=el("ending-poem");
  const progress=clamp(ending.elapsed/poemDuration,0,1);
  poem.style.transform="translateY("+(height-(height+(poem.offsetHeight||0))*progress)+"px)";
  poem.hidden=progress>=1;
  if(progress>=1) {
    ending.blackTime=ending.blackTime===undefined ? 0 : ending.blackTime+dt;
    el("ending-title").hidden=ending.blackTime<2;
    if(ending.blackTime>=5) finishPoemEnding();
  }
}

function finishPoemEnding() {
  if(!poemEnding) return;
  if(track.index===7) {
    rewardGarageCoins(mainlineClearReward);
    setMainlineFinished(true);
    chapterTwo?.unlock();
  }
  showMenu();
}
el("ending-skip").onclick=finishPoemEnding;


const resolutionScales=[1,.94,.87,.80,.72,.64];
let resolutionLevel=0;
let frameSampleTime=0, frameSampleCount=0, stableFrameWindows=0;
let lateWindows=0, resolutionHold=0;

function updateResolution(frameTime) {
  if(simpleGraphics || state!=="race" || frameTime<=0) {
    frameSampleTime=frameSampleCount=stableFrameWindows=lateWindows=0;
    return;
  }
  frameSampleTime+=Math.min(frameTime,100);
  frameSampleCount++;
  if(frameSampleTime<650) return;
  const average=frameSampleTime/frameSampleCount;
  frameSampleTime=frameSampleCount=0;
  // A one-off shader compilation should not cause a resize. Act on a
  // sustained miss, and back off further if quality just oscillated.
  if(average>19.7) lateWindows++;
  else lateWindows=0;
  if(average>25 || lateWindows>=2) {
    if(stableFrameWindows<3) resolutionHold=Math.min(18,resolutionHold+3);
    resolutionLevel=Math.min(resolutionLevel+(average>32 ? 2 : 1),resolutionScales.length-1);
    stableFrameWindows=lateWindows=0;
  } else if(average<17.45 && resolutionLevel>0) {
    if(++stableFrameWindows>=7+resolutionHold) {
      resolutionLevel--;
      stableFrameWindows=0;
      resolutionHold=Math.max(0,resolutionHold-2);
    }
  } else {
    stableFrameWindows=0;
    if(!resolutionLevel)resolutionHold=0;
  }
}

// Let the compositor animate opaque menus without repeatedly redrawing the
// hidden track. The simulation clock belongs to frame(), never to skipped ticks.
let gameRaf=0, previousRefresh=0, nextPreview=0, suspendedView=false;
let sceneWidth=0, sceneHeight=0, sceneSizeDirty=true;
function requestGameFrame(){
  if(!gameRaf && !document.hidden && !window.raceDisplay?.blocked)gameRaf=requestAnimationFrame(dispatchGameFrame);
}
function coveredView(){
  return state==="pause" || state==="menu" && (
    engineDrawOpen || !el("versus-menu").hidden || el("home-settings").open ||
    !el("engine-library").hidden || !el("achievement-gallery").hidden ||
    (mapSelectionOpen && mainlineSelection));
}
function dispatchGameFrame(now){
  gameRaf=0;
  if(document.hidden || window.raceDisplay?.blocked)return;
  const refresh=previousRefresh ? now-previousRefresh : 0;
  previousRefresh=now;
  if(coveredView()){
    if(state==="menu")sound?.updateMusic?.(mainlineSelection || mainlineLoading ? "select" : "home");
    if(suspendedView!==state){
      updateMobileControls();
      const idle=state;
      if(run){
        sound?.update(track,nextTrack(track),run,idle,0);
        // A mixer update may be throttled for 32 ms. Finish its envelopes
        // without issuing any more 3D draws or advancing the race clock.
        let ticks=idle==="pause" || !sound?.pauseCourseMusic ? 1 : 15;
        const settle=()=>{
          if(state!==idle || suspendedView!==idle || document.hidden)return;
          sound?.update(track,nextTrack(track),run,idle,.1);
          if(--ticks>0)setTimeout(settle,100);
        };
        setTimeout(settle,100);
      }
    }
    suspendedView=state;
    last=previousRefresh=nextPreview=0;
    return;
  }
  suspendedView=false;
  const preview=state==="menu" || state==="intermission";
  if(preview){
    // Deadline accumulation avoids 60 Hz rounding down to 20 fps.
    if(nextPreview && now<nextPreview-1){
      requestGameFrame();
      return;
    }
    nextPreview=(nextPreview && now-nextPreview<22 ? nextPreview : now)+1000/30;
  } else {
    nextPreview=0;
    // On fast displays only. Standard mode renders at 60 on 120 Hz and
    // 72 on 144 Hz. Keep every tick for lightweight play and online duels.
    if(!simpleGraphics && !run?.duel && refresh>0 && refresh<=8.65 &&
       last && now-last<11.3){
      requestGameFrame();
      return;
    }
  }
  try{
    frame(now);
    window.raceDisplay?.ready();
  }catch(error){
    window.raceDisplay?.fail(true);
    throw error;
  }
}
function wakeGameView(){
  if(suspendedView || !gameRaf)requestGameFrame();
}
function sceneResized(){
  sceneSizeDirty=true;
  wakeGameView();
}
if(typeof ResizeObserver==="function")new ResizeObserver(sceneResized).observe(canvas);
window.addEventListener("resize",sceneResized);
if(compactDevice)window.visualViewport?.addEventListener("resize",sceneResized);
document.addEventListener("visibilitychange",()=>{
  if(gameRaf)cancelAnimationFrame(gameRaf);
  gameRaf=previousRefresh=nextPreview=last=0;
  if(!document.hidden)sceneResized();
});
if(typeof MutationObserver==="function"){
  const gate=new MutationObserver(wakeGameView);
  for(const id of ["menu","home-settings","versus-menu","engine-library","engine-draw",
    "achievement-gallery","overlay","garage","story","ending","race-draw"]){
    const item=el(id);
    if(item)gate.observe(item,{attributes:true,attributeFilter:["open","hidden","class"]});
  }
}
// Direct shortcuts and touch controls can resume play without a navigation event.
window.addEventListener("keydown",wakeGameView,true);
window.addEventListener("click",wakeGameView,true);
window.addEventListener("pageshow",sceneResized);

function frame(now) {
  if(state==="menu" && (engineDrawOpen || !el("versus-menu").hidden)) {
    last=now;
    requestGameFrame();
    return;
  }
  updateMobileControls();
  if(document.hidden) {
    last=0;
    requestGameFrame();
    return;
  }
  const maxFrameTime=state==="race" ? .25 : .05;
  const frameTime=last ? now-last : 0;
  const dt=clamp(frameTime/1000,0,maxFrameTime);
  updateResolution(frameTime);
  last = now;
  // Webviews may notify resize before CSS layout catches up with a rotation.
  if(sceneSizeDirty || (compactDevice && (sceneWidth!==innerWidth || sceneHeight!==innerHeight))){
    sceneWidth=Math.max(1,canvas.clientWidth);
    sceneHeight=Math.max(1,canvas.clientHeight);
    sceneSizeDirty=false;
  }
  width=sceneWidth;
  height=sceneHeight;
  const originalRatio=Math.min(window.devicePixelRatio || 1,2.5,Math.sqrt(6_500_000/(width*height)));
  const maxPixels=state==="menu" || state==="intermission" ? 2_400_000 :
    track?.index===4 && !track.chapterTwo ? 4_200_000 : 5_760_000;
  const standardRatio=Math.min(window.devicePixelRatio || 1,3,Math.sqrt(maxPixels/(width*height)));
  const desktopRatio=simpleGraphics ? Math.min(originalRatio*.60,Math.sqrt(540_000/(width*height))) :
    standardRatio*resolutionScales[resolutionLevel];
  // Bound GPU targets by physical pixels, independently of the input mode.
  const mobileBudget=simpleGraphics ? 440000 : state==="menu" ? 680000 : 1050000;
  const ratio=compactDevice ? Math.min(desktopRatio,Math.sqrt(mobileBudget/(width*height))*
    (simpleGraphics?1:resolutionScales[resolutionLevel]),simpleGraphics?1.28:1.85) : desktopRatio;
  const pixelWidth=Math.max(1,Math.round(width*ratio)),pixelHeight=Math.max(1,Math.round(height*ratio));
  if(canvas.width!==pixelWidth || canvas.height!==pixelHeight) {
    canvas.width=pixelWidth;
    canvas.height=pixelHeight;
  }
  ctx.setTransform(ratio,0,0,ratio,0,0);
  if(state==="menu") sound?.updateMusic?.(mainlineSelection || mainlineLoading ? "select" : "home");
  if(state==="errorFailure") {
    run.failureClock+=dt;
    if(run.failureClock>=.8) {
      const story=run.failureStory;
      typeStoryLine(story,story.pages[story.page],el("error-failure-text"),dt,run.failureClock);
      el("error-failure-hint").hidden=false;
    }
    sound?.update(track,nextTrack(track),run,"errorFailure",dt);
    requestGameFrame();
    return;
  }
  if(poemEnding) {
    sound?.update(track,nextTrack(track),run,"ending",dt);
    advancePoemEnding(dt);
    requestGameFrame();
    return;
  }
  if(state==="story") {
    sound?.updateMusic?.("story");
    drawStory(dt);
    requestGameFrame();
    return;
  }
  const speedEffect=state==="menu" ? 0 : clamp((run.speed-28)/80,0,1);
  const motionActive=state==="race" && !run.transition && !run.memory && !run.airborne &&
    run.countdown<=0 && !reducedMotion?.matches && track.index!==7 && track.index!==errorWorld;
  const slideTarget=motionActive ? clamp((run.rigSlip??angleDelta(run.velocityHeading,run.heading))*1.8,-1,1)*run.driftBlend : 0;
  const rushTarget=motionActive ? smoothMemory((run.speed-42)/63) : 0;
  cameraSlide=mix(cameraSlide,slideTarget,1-Math.exp(-8*dt));
  cameraRush=mix(cameraRush,rushTarget,1-Math.exp(-4*dt));
  if(state==="race") speedLinePhase=(speedLinePhase+dt*(.95+cameraRush*.92))%1;
  const leanTarget=state==="menu" ? 0 : mix(run.steering*.022,
    clamp((run.rigSlip||0)*.052,-.032,.032),smoothMemory(run.driftRig||0));
  cameraLean=mix(cameraLean,leanTarget,1-Math.exp(-7*dt));
  focal=height*(track.index===7 ? 1.02 : .92-speedEffect*.055);
  const cityLaunch=state==="race" ? run.cityLaunch ?? 0 : 0;
  const slow=cityLaunch>0 ? mix(1,.34,smoothMemory(cityLaunch/cityLaunchDuration)) : state==="race" && run.dreamArrival>0 ? mix(1,.32,clamp(run.dreamArrival/2.4,0,1)) : 1;
  const sequence=state==="race" && run.transition?.kind==="fortressIntro" ? run.transition : null;
  sceneTime += dt*(sequence && sequence.time-(sequence.whiteExtension || 0)>=fortressRoadReveal ? .34 : slow);
  if(cityLaunch>0) run.cityLaunch=Math.max(0,cityLaunch-dt);
  if(state==="race" && run.dreamArrival>0) {
    run.dreamArrival=Math.max(0,run.dreamArrival-dt);
    if(run.dreamArrival===0) jumpToFinalStretch();
  }
  if(state==="race" && !run.memory) {
    // Keep the steering solver on consistent substeps even when a 60 Hz
    // frame fluctuates either side of 16.67 ms. Extra sampling only in a slide.
    const drifting=run.driftCarry || run.driftGrace>0 || run.driftBlend>.02 || run.driftArmed>0;
    const steps=Math.max(1,Math.ceil(dt*(drifting?120:60)-.045));
    for(let i=0;i<steps && state==="race";i++) drive(dt*(run.autopilot && run.countdown<=0 && cityLaunch===0 ? 1 : slow)/steps);
  }
  if(!developerMode && !run?.competition && !run?.freeRace && state==="race" && track.index===7 && run.countdown<=0) {
    advanceMemory(dt);
    if(run.memory) warning="";
  }
  if(state==="race" && track.index===errorWorld && !run.competition &&
    !run.transition && run.countdown<=0 && errorProgress()>=1) beginArrival();
  advanceRouteUnlock(dt);
  if(state==="victory") {
    run.victoryTime-=dt;
    if(run.victoryTime<=0) showMenu();
  }
  if(state!=="menu") {
    updateHud();
    updateAchievement();
    updateMainlineStageStory(dt);
    updateMainlineDialogue();
  }
  if(run) sound?.update(track,nextTrack(track),run,state,dt);
  const intro=state!=="menu" && run?.transition?.kind==="fortressIntro";
  const blackout=state!=="menu" && ["lostTime","fortressExit"].includes(run?.transition?.kind);
  const errorReveal=state!=="menu" && run?.transition?.kind==="errorReveal";
  const coreBlackout=state!=="menu" && run?.transition?.kind==="coreFall" &&
    run.transition.time>=coreFallVisible;
  const cut=run?.transition?.kind;
  const gridShot=state==="race" && !run.duel && !run.transition && run.countdown>0;
  el("hud").hidden=state==="menu" || gridShot || run?.transition?.kind==="chapterTwo" || intro===true || blackout===true || errorReveal===true ||
    cut==="coreFall" || cut==="arrival" || cut==="dive";
  if(coreBlackout) {
    dreamEffects();
    requestGameFrame();
    return;
  }
  if(blackout) {
    if(run.transition.kind==="lostTime") drawLostTime(run.transition.time);
    else {
      drawErrorRecovery(run.transition.time);
      if(run.transition.time<.65) drawErrorConnection(1);
    }
  }
  else if(intro) drawFortressArrival(run.transition.time-(run.transition.whiteExtension || 0));
  else if(state!=="menu" && state!=="victory" && run.memory) drawMemoryView();
  else if(state==="menu" && garageOpen) drawGarage(dt);
  else if(state==="menu" && !el("versus-menu").hidden) drawHomePreview(dt,true);
  else if(state==="menu" && !mapSelectionOpen) drawHomePreview(dt);
  else {
    draw(state==="menu" ? 36+Math.sin(sceneTime*.13)*13 : run.s);
  }
  if(state!=="menu" && run.transition?.kind==="racePortal") drawRacePortal(run.transition.time/run.transition.duration);
  if(state==="race" && run.duel) {
    const veil=ctx.createRadialGradient(width*.5,height*.48,height*.28,width*.5,height*.48,height*.89);
    veil.addColorStop(0,"#290a2800");
    veil.addColorStop(1,"#160617b0");
    ctx.fillStyle=veil;
    ctx.fillRect(0,0,width,height);
  }
  dreamEffects();
  drawMemoryClock();
  if(errorReveal) drawErrorReveal(run.transition.time);
  if(state==="race" && track.index===errorWorld && !run.transition && run.countdown<=0) drawErrorEffects();
  requestGameFrame();
}

const duelDistance=5000;
const duelDialog=el("duel-dialog");
let duelRoom=null;
let duelBusy=false;
let duelCourse;
const duelEndpointKey="apex-duel-endpoint";

el("duel-open").onclick=()=>{
  try {
    const stored=localStorage.getItem(duelEndpointKey);
    el("duel-server").value=stored && stored!=="https://carefully-pictures-bench-return.trycloudflare.com" ? stored : el("duel-server").defaultValue;
  } catch {}
  el("duel-status").textContent=raceText("创建房间，或输入朋友发来的六位房间号。");
  duelDialog.showModal();
};

function duelEndpoint() {
  const address=el("duel-server").value.trim();
  if(!address && location.protocol==="file:") throw new Error(raceText("请先填写房间服务的 HTTPS 地址。"));
  const url=new URL(address || location.origin);
  const local=["localhost","127.0.0.1"].includes(url.hostname);
  if(url.protocol!=="https:" && !(local && url.protocol==="http:")) {
    throw new Error(raceText("请输入双方都能访问的 HTTPS 房间服务地址。"));
  }
  return url.origin;
}

async function duelRequest(endpoint,path,body) {
  const controller=new AbortController();
  const deadline=setTimeout(()=>controller.abort(),5000);
  try {
    const response=await fetch(endpoint+path,{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify(body),signal:controller.signal});
    if(!response.headers.get("content-type")?.includes("application/json")) {
      throw new Error(raceText("房间服务器已离线或地址已失效，请更新房间服务地址。"));
    }
    const data=await response.json();
    if(!response.ok) throw new Error(data.error || raceText("房间请求失败"));
    return data;
  } finally {
    clearTimeout(deadline);
  }
}

async function enterDuel(join) {
  if(duelBusy || duelRoom) return;
  const status=el("duel-status");
  const code=el("duel-code").value.trim();
  if(join && !/^\d{6}$/.test(code)) {
    status.textContent=raceText("请输入六位房间号。");
    return;
  }
  duelBusy=true;
  status.textContent=raceText("正在联系房间服务…");
  try {
    const endpoint=duelEndpoint();
    const data=await duelRequest(endpoint,join ? "/join" : "/create",{code,distance:duelDistance});
    if(data.distance!==duelDistance) throw new Error(raceText("房间服务需要更新到 5 公里版本。"));
    if(!duelDialog.open) {
      void duelRequest(endpoint,"/leave",data).catch(()=>{});
      return;
    }
    try {localStorage.setItem(duelEndpointKey,endpoint);} catch {}
    duelRoom={endpoint,code:data.code,token:data.token,slot:data.slot,started:false,
      confirmed:false,failures:0,opponent:null,remote:null};
    el("duel-code").value=data.code;
    status.textContent=raceText("房间 ")+data.code+raceText(" · 等待另一位玩家");
    void syncDuel(duelRoom);
  } catch(error) {
    status.textContent=error instanceof TypeError || error.name==="AbortError" ?
      raceText("无法连接房间服务，请检查网络和服务器地址。") : raceText(error.message);
  } finally {duelBusy=false;}
}
el("duel-create").onclick=()=>enterDuel(false);
el("duel-join").onclick=()=>enterDuel(true);
duelDialog.onclose=()=>{if(duelRoom && !duelRoom.started) leaveDuel();};

function leaveDuel() {
  const room=duelRoom;
  duelRoom=null;
  if(room) void duelRequest(room.endpoint,"/leave",{code:room.code,token:room.token}).catch(()=>{});
}

function startDuel(room,remaining) {
  if(!duelCourse) {
    duelCourse=makeTrack({...themes[0],name:"午夜禁区",route:[390,6,310,-2,470,6,480,-2,495,6,410,2,360,-6,1100],
      sky:"#18142d",horizon:"#59374b",ground:"#202132",road:"#313546"},0,duelDistance,true,true);
    setupRoadEvents(duelCourse);
  }
  start(0,null,null,true,duelCourse);
  run.duel=room;
  run.countdown=Math.max(0,remaining);
  run.assistDriving=false;
  run.speedScale=1;
  run.lateral=room.slot===0 ? -2.3 : 2.3;
  room.started=true;
  el("versus-menu").hidden=true;
  el("eyebrow").textContent=raceText("双人对决");
  duelDialog.close();
}

async function syncDuel(room) {
  if(duelRoom!==room) return;
  let car=null;
  if(run?.duel===room){
    const s=run.s,fork=forkAt(track,s),path=itinerary(track,s);
    let lane=run.lateral;
    if(fork){
      // The relay accepts only distance and a lateral offset in [-20,20].
      // Scale the full shared width into that range on the divided sections.
      const axis=point(s,0,0,0),p=point(s,run.lateral);
      const across=(p.x-axis.x)*Math.cos(axis.h)-(p.z-axis.z)*Math.sin(axis.h);
      lane=clamp(across*20/(forkOffsetAt(fork,s)+roadHalfWidth),-20,20);
    }
    // Once the lateral gap shrinks, x alone cannot identify the deck.
    // Reserve the outer bands of the existing relay range for its sign.
    if(path && s>=(path.start+path.end)/2 && occupiedTier(path)){
      lane=occupiedTier(path)*(17.5+clamp(run.lateral,-15,15)*.16);
    }
    car={s,lane};
  }
  const sent=performance.now();
  try {
    const data=await duelRequest(room.endpoint,"/sync",{code:room.code,token:room.token,car});
    if(duelRoom!==room) return;
    room.failures=0;
    if(data.disconnected) return endDuel(room,raceText("对手已离线"));
    if(data.opponent){
      const {s,lane}=data.opponent;
      const fork=duelCourse && forkAt(duelCourse,s);
      const across=fork ? lane*(forkOffsetAt(fork,s)+roadHalfWidth)/20 : lane;
      const path=duelCourse && itinerary(duelCourse,s);
      const tier=path && s>=(path.start+path.end)/2 && Math.abs(lane)>15 ? Math.sign(lane) : 0;
      const x=tier ? (Math.abs(lane)-17.5)/.16+(fork ? tier*forkOffsetAt(fork,s) : 0) : across;
      room.remote={s,across:x,tier,color:"#e26d9e"};
    }
    if(data.startAt && !room.started) startDuel(room,(data.startAt-data.now-(performance.now()-sent)*.5)/1000);
    if(data.winner!==null) return endDuel(room,data.winner===room.slot ? raceText("双人对决 · 胜利") : raceText("双人对决 · 负"));
  } catch(error) {
    if(duelRoom!==room) return;
    if(++room.failures>=4 || /找不到房间|身份已失效/.test(error.message)) return endDuel(room,raceText("联机已断开"));
  }
  setTimeout(()=>syncDuel(room),room.started ? 100 : 500);
}

function endDuel(room,title) {
  if(duelRoom!==room || room.confirmed) return;
  room.confirmed=true;
  if(!room.started) {
    el("duel-status").textContent=title;
    duelRoom=null;
    return;
  }
  state="freeRaceResult";
  run.speed=0;
  overlay(title,raceText("午夜禁区 · 房间 ")+room.code,[[raceText("返回对战大厅"),showVersusMenu]]);
}

// The scene extensions share this script's classic-script scope.
function bootRace() {
  showMenu();
  requestGameFrame();
}
if(!window.raceDisplay)bootRace();
