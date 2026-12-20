"use strict";

// 《穹尽驰光》发布版 · 原创配乐组曲《风过断弦》
// Each glyph is an eighth note in the local mode. 8 is the octave, a is the
// tenth. A dash sustains the previous note and a dot leaves a breath.
// The rising 1–5, falling 3–2 and suspended 6 return at the end in major.
function createRoadScore(ctx, destination) {
  const modes={
    minor:[0,2,3,5,7,8,10], dorian:[0,2,3,5,7,9,10],
    major:[0,2,4,5,7,9,11], lydian:[0,2,4,6,7,9,11],
    dusk:[0,1,3,5,7,8,10], broken:[0,1,3,5,6,8,10]
  };
  const pieces={};
  function write(id,title,bpm,tonic,mode,voice,rhythm,chords,melody) {
    const notes=melody.split(' ');
    pieces[id]={title,bpm,tonic,scale:modes[mode],voice,rhythm,chords,notes};
  }
  write('home','风过断弦',78,38,'dorian','ivory','hush','1164432716345721',
    '1--5-32- 6---.5.. .3-5-87- 6---4-2- 4-6-9--8 7-53---- 2--4-3-2 1-----..');
  write('select','未寄出的坐标',94,41,'lydian','harp','signal','1526165236425511',
    '..3-5-89 7-5--2.. .2-4-69- 8---35.. 3-2-1-5- 6-8-9--- a-98-75- 8----...');
  write('story','向光者',64,38,'minor','choir','hush','1617445132764511',
    '1-----5- 6--5-3-- 2-1----- ...2-7-- 6--4---- .3-4-6-- 5---2--- 1-----..');
  write('city','高架之下的火种',124,40,'minor','reed','metro','1674432713614571',
    '1-5.3-2- 6--58.65 7-92-57. 4---.3-2 4-6-8.94 5-3-5--- .2-49-87 7--5-2..');
  write('fields','逆风的麦浪',103,43,'major','harp','gallop','1425614564321541',
    '.3-55-32 4-6-8--6 2-4.6-9- 7--55--- 3-68-a98 8-5--3.. 4--68-65 2---7-..');
  write('ocean','潮下有灯',69,36,'dorian','tide','tide','1147325117416341',
    '...5--2- 3----.1. ..4-6--9 7---4-.. 3--.58-- 9--6--4. 5--9-7-- 8------.');
  write('glacier','冷焰穿冰',97,41,'minor','celesta','ice','6145723114326511',
    '6-8-3..5 8--9a-5- 6-4--.9- 7-5-2--- .7-24--3 2--69-4. 3-5-a--9 8---5-..');
  write('launch','穿云的脉搏',136,38,'dorian','brass','ignite','1144735217345621',
    '1-1-5--8 5-3-2.15 4--46-98 6--.4-2. 7--29-87 5-3.5-8- 9-75-2-5 6---4-..');
  write('stars','落日在轨道另一侧',112,39,'lydian','choir','orbit','1251364516523141',
    '3--5-8-7 6-4--2.. 5--79--5 8-----.. 7-5-a-98 6--8-a-- 9--46--8 7---5-..');
  write('breach','失联倒计时',83,40,'broken','reed','fracture','1212152114725211',
    '1---.2.1 2--.2-54 1--.1.5. 6----.2. 1-2-1-.. 5.5-.2.. 2--1-2.. 1---....');
  // 52 bars at normal speed run to the recovery cut at 101.193 seconds.
  write('fracture','白噪追猎',52*240/101.193,40,'dusk','reed','fracture','1225164745217611',
    '1.5-2.13 2--.2.42 .42-6-54 5-.2.2.. 1.12-5-8 6-8.56-3 4..6-4.2 7-.2-7..');
  write('recovery','应答信标',87,38,'major','choir','hush','4511',
    '4--6-8-- 9-7--5.. 8----3-5 8------.');
  write('reveal','云上军阵',96,38,'minor','brass','march','16154171',
    '1---5--- 6-8----5 8--a-9-8 9----7.. 6-4--68- 5--38--- 7---9--- 8-------');
  write('fortress','纵使天穹陨落',144,38,'minor','brass','march','1674165216734251',
    '1-5--32- 6--58-65 7-2-9-87 6--4-68- 8-a-5--3 6-8-a66- 5-79-b-9 9--6-4..');
  write('collapse','重力归还大地',65,38,'minor','choir','hush','64173111',
    '6-----5- 4--3--2- 1------. ..2-7--- 5--3---- 1----... 5------- ........');
  write('dream','风记得来路',73,43,'lydian','ivory','tide','1361542136425511',
    '1---5.32 7---...5 6-8--a-- 5---3-.. ..7-9-5- 6--4-2.. 2--6-9-- 8-----..');
  // A through-composed 32-bar epilogue. The final tonic decays under the title.
  write('ending','致仍在路上的你',32*240/116,38,'major','ivory','hush','11423541645326411645364162513411',
    '1--5-32- 6---5--3 .4-6-8-- 9----6.. 7--5-3-- 2--57--2 4-6-8-65 3----... '+
    '.6-8-a-- 6--4-2-- 5-79-b-9 a--7--5. 2-49--64 3-68---- 6-4-3-2- 1----... '+
    '8--5-a-9 8--6-3-- 4-68-b-8 7---9--- a--c-7-5 6-8-a--8 6--4-6-9 8--53--- '+
    '6---.83- 4--2--6- 5---7-9- 8----5.. 3--5-7-- 6--4-2-- 1--5--8- 8-------');
  const instruments={
    ivory:[1,.33,.18,.07,.06,.021,.02,.013,.01],
    harp:[1,.56,.18,.22,.085,.086,.045,.036,.022,.018],
    reed:[1,.29,.39,.105,.125,.07,.041,.043,.025],
    brass:[1,.82,.55,.4,.34,.19,.1,.08,.044,.034,.013],
    strings:[1,.48,.34,.195,.18,.125,.114,.076,.061,.045,.023,.018],
    choir:[1,.24,.11,.27,.19,.055,.024,.012,.018,.014],
    tide:[1,.11,.04,.01,.04], celesta:[1,.16,.028,.069,.018,.04,.01,.11],
    bass:[1,.27,.088,.08,.035]
  };
  const waves={};
  for(const [k,h] of Object.entries(instruments))
    waves[k]=ctx.createPeriodicWave(new Float32Array(h.length+1),new Float32Array([0,...h]));

  // Orchestral stage. Stereo early reflections feed dark, short decaying echoes.
  // Two shared delay lines keep the cost independent of the polyphony.
  function gain(out,v) {
    const g=ctx.createGain();
    g.gain.value=v; g.connect(out); return g;
  }
  const mix=ctx.createDynamicsCompressor();
  mix.threshold.value=-13; mix.knee.value=10;
  mix.ratio.value=3.5; mix.attack.value=.009; mix.release.value=.27;
  mix.connect(destination);
  const stage=gain(mix,.94);
  function pan(out,p) {
    if(!ctx.createStereoPanner) return out;
    const n=ctx.createStereoPanner(); n.pan.value=p; n.connect(out); return n;
  }
  for(const side of [-1,1]) {
    const delay=ctx.createDelay(.5);
    delay.delayTime.value=side<0 ? .203:.307;
    const soft=ctx.createBiquadFilter(); soft.type='lowpass'; soft.frequency.value=2250;
    const high=ctx.createBiquadFilter(); high.type='highpass'; high.frequency.value=265;
    stage.connect(delay); delay.connect(high); high.connect(soft);
    soft.connect(gain(delay,.36));
    soft.connect(gain(pan(mix,side*.77),.23));
  }
  // Drums are single, reusable synthetic strikes. No sample files or downloads.
  const kit={};
  let seed=802071;
  function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2147483648-1;}
  for(const [name,duration] of Object.entries({kick:.39,drum:.82,snare:.32,tick:.102,wash:2.4})) {
    const rate=ctx.sampleRate;
    const drum=ctx.createBuffer(1,Math.ceil(duration*rate),rate);
    const samples=drum.getChannelData(0);
    let prev=0,low=0;
    for(let i=0;i<samples.length;i++) {
      const t=i/rate, n=rand(), hi=(n-prev)*.5;
      prev=n; low+=(n-low)*.24;
      const phase=(freq,decay,drop)=>Math.sin(2*Math.PI*(t*freq+drop*(1-Math.exp(-t*decay))/decay));
      const wave=name==='kick' ? (.86*phase(47,42,116)+.19*n*Math.exp(-120*t))*Math.exp(-15*t) :
        name==='drum' ? (.68*phase(61,21,63)+.23*phase(95,11,29)+.35*low*Math.exp(-7*t))*Math.exp(-6*t) :
        name==='snare' ? (.38*phase(162,50,86)*Math.exp(-27*t)+.62*(n-low))*Math.exp(-17*t) :
        hi*Math.exp(-(name==='tick'?55:2.6)*t);
      samples[i]=wave*Math.min(1,t*750)*Math.min(1,(duration-t)*80);
    }
    kit[name]=drum;
  }
  // First row controls drums, second controls the articulated string/bell ostinato.
  // X = low drums, K = kick, s = snare, t = brushed metal, d = answering drum.
  const patterns={
    hush:['X.......','0...2.4.'],
    signal:['K..t..t.','0.213.24'],
    metro:['KtsK.Kst','0.21042.'],
    gallop:['K..dX..d','02.143.2'],
    tide:['........','..3..1.4'],
    ice:['X.t..d.t','3.124.21'],
    ignite:['KtKtKsKt','01204212'],
    orbit:['X.tKdt.t','0.2.4312'],
    fracture:['K.ts.K.d','01.203.1'],
    march:['X.dKX.sd','002.1032']
  };
  let current=null, timer=0;
  function voice(bus,key,pitch,time,length,volume,spread=0,cents=0) {
    const source=ctx.createOscillator();
    const env=gain(bus.ports[spread+1],0);
    source.connect(env);
    source.setPeriodicWave(waves[key]);
    const freq=440*2**((pitch-69+cents/100)/12);
    const bowed=key==='choir'||key==='strings', brass=key==='brass';
    const attack=Math.min(length*.27,bowed ? .25:brass ? .083:key==='tide' ? .11:.009);
    const sustain=bowed ? .72:brass ? .84:.38;
    const t=time+length;
    source.frequency.setValueAtTime(freq*(brass ? .976:bowed ? .996:1.0015),time);
    source.frequency.linearRampToValueAtTime(freq,time+attack);
    source.frequency.linearRampToValueAtTime(freq*(1+(spread||1)*.0025),t);
    const v=env.gain;
    v.setValueAtTime(0,time);
    v.linearRampToValueAtTime(volume,time+attack);
    v.exponentialRampToValueAtTime(volume*sustain,time+length*(bowed ? .73:brass ? .57:.30));
    v.exponentialRampToValueAtTime(.00008,t);
    source.start(time);source.stop(t+.005);
    source.onended=()=>{source.disconnect();env.disconnect();};
  }
  function hit(bus,key,time,volume,rate=1) {
    const src=ctx.createBufferSource(), env=gain(bus.ports[1],volume);
    src.buffer=kit[key]; src.playbackRate.value=rate;
    src.connect(env);src.start(time);
    src.onended=()=>{src.disconnect();env.disconnect();};
  }
  function playStep(bus,i,at) {
    const {piece,id,slot}=bus;
    const {scale,tonic,notes,rhythm,chords}=piece;
    const bar=Math.floor(i/8), pulse=i%8;
    const final=id==='ending';
    if(final && bar>=32) return;
    const row=notes[bar%notes.length];
    const phrase=bar%32;
    const chamber=rhythm==='hush'||rhythm==='tide'||rhythm==='signal';
    const summit=phrase>=16 && phrase<28;
    const finalBars=final && bar>=28;
    const shape=[.78,.85,.88,.72,1,.91,1,.77][Math.floor(phrase/4)];
    const energy=shape*(finalBars ? .82:1);
    const [drums,ostinato]=patterns[rhythm];
    const degree=Number(chords[bar%chords.length]);
    function note(d){return tonic+scale[(d-1)%7]+12*Math.floor((d-1)/7);}
    const bass=note(degree);
    const chord=[bass+12,note(degree+2)+12,note(degree+4)+12,note(degree+7)+12,note(degree+9)+12];
    const color=note(degree+8)+12;
    const tick=slot;
    if(!pulse) {
      // Keep the inner string voices close across changes of harmony.
      const mid=chord[1]>61?chord[1]-12:chord[1];
      const high=chord[2]>68?chord[2]-12:chord[2];
      const pad=id==='ocean'||id==='dream'?'tide':'strings';
      voice(bus,'bass',bass,at,tick*8.75,.107*energy);
      voice(bus,pad,mid,at+.013,tick*9.5,.075*energy,-1,-6);
      voice(bus,pad,high,at+.033,tick*9.2,.072*energy,1,5);
      voice(bus,'choir',chord[0],at+.047,tick*9.2,.044*energy,1,-3);
      if(summit || id==='fortress'||id==='reveal') {
        voice(bus,'brass',bass+12,at+.015,tick*4.8,.067*energy,-1,2);
        voice(bus,'choir',high+12,at+.061,tick*9.5,.045*energy,-1,5);
        voice(bus,'strings',mid+12,at+.034,tick*8.8,.044*energy,1,3);
      } else if(chamber && !finalBars && bar%2!==0) {
        voice(bus,'tide',color,at+.087,tick*6.8,.027*energy,1);
      }
      if(bar%8===0 && id!=='ocean' && id!=='dream') hit(bus,'wash',at,.071*energy,.85);
      if(id==='ending' && bar===31) {
        voice(bus,'ivory',tonic+24,at+.013,4.3,.13,-1);
        voice(bus,'celesta',tonic+36,at+.046,4.8,.063,1);
      }
    }
    // Low strings answer the downbeat with syncopation on the approach.
    if(!chamber && (pulse===0||pulse===3||pulse===6)) {
      voice(bus,'bass',bass+(pulse===3?12:0),at,tick*1.45,.095*energy);
      if(summit && pulse!==3) voice(bus,'strings',chord[2]-12,at+.011,tick*1.75,.072,-1);
    }
    if(!chamber || (rhythm==='signal' && bar>0) || (summit && bar%2===0)) {
      const drum=drums[pulse];
      if(drum==='X') hit(bus,'drum',at,.28*energy,bar%2 ? .95:1);
      if(drum==='K') hit(bus,'kick',at,.24*energy);
      if(drum==='s') hit(bus,'snare',at+.009,.122*energy);
      if(drum==='d') hit(bus,'drum',at+.005,.175*energy,1.46);
      if(drum==='t') hit(bus,'tick',at,.075*energy,pulse===1?1.15:1);
      if(pulse===7 && bar%4===3 && !chamber) {
        hit(bus,'drum',at,.10,1.8);
        hit(bus,'drum',at+tick*.51,.17,1.48);
      }
    }
    if(ostinato[pulse]!=='.' && !finalBars && !(chamber && phrase<4 && pulse<4)) {
      const idx=Number(ostinato[pulse]);
      const plucked=chamber||rhythm==='ice'||rhythm==='gallop';
      let key=plucked ? (rhythm==='ice'?'celesta':'harp') : 'strings';
      const pitch=chord[idx]-(chord[idx]>79?12:0);
      voice(bus,key,pitch,at+.009,slot*(chamber?2.97:1.37),
        (pulse%2 ? .044:.057)*energy,pulse%3?1:-1);
    }
    // Answer the solo with the lower octave in the second statement.
    // The final pass opens space in the arrangement before the theme returns.
    const token=row[pulse];
    if(token!=='.' && token!=='-' && token && !(phrase>=12 && phrase<16 && !final && pulse>2)) {
      const steps=parseInt(token,16);
      const pitch=note(steps)+24;
      let held=1;
      while(row[pulse+held]==='-')held++;
      const lead=final && summit?'choir':piece.voice;
      const amplitude=(lead==='brass' ? .13:lead==='reed' ? .094:.114)*energy;
      const length=slot*(held+(lead==='ivory'||lead==='celesta'?2.36:1.22));
      voice(bus,lead,pitch,at,length,amplitude);
      if(summit || id==='fortress' || id==='reveal') {
        voice(bus,'strings',pitch-12,at+.025,length*1.18,amplitude*.68,1,-5);
        if(held>1) voice(bus,'choir',pitch,at+.034,length*1.15,amplitude*.29,-1,6);
      } else if(phrase>=8 && phrase<16 && held>1) {
        voice(bus,'harp',pitch-12,at+slot*.53,slot*2.3,amplitude*.55,-1);
      }
    }
  }

  // Audio time drives playback even when the renderer is waiting for a frame.
  function schedule() {
    const bus=current;
    if(!bus||ctx.state!=='running')return;
    const now=ctx.currentTime;
    if(bus.next<now) {
      const missed=Math.ceil((now-bus.next)/bus.slot);
      bus.step+=missed;bus.next+=missed*bus.slot;
    }
    while(bus.next<now+.34) {
      playStep(bus,bus.step++,bus.next);
      bus.next+=bus.slot;
    }
  }
  function follow(id,level=1,seconds=0,pace=1) {
    const now=ctx.currentTime;
    if(id!==current?.id) {
      const old=current;
      if(old) {
        old.node.gain.setTargetAtTime(0,now,.21);
        setTimeout(()=>{old.node.disconnect();},1700);
      }
      current=null;
      const piece=pieces[id];
      if(!piece) {
        if(timer)clearInterval(timer);
        timer=0;return;
      }
      const node=gain(stage,0);
      // At 2× and 3× take a shorter phrase, keeping the pulse near the original tempo.
      const bars=id==='fracture'?Math.round(52/pace):0;
      const slot=bars?101.193/(pace*bars*8):30/piece.bpm;
      const step=Math.ceil(Math.max(0,seconds-.03)/slot);
      current={id,node,piece,ports:[pan(node,-.51),node,pan(node,.51)],
        next:now+Math.max(.027,step*slot-seconds),step,slot};
      if(!timer)timer=setInterval(schedule,105);
      schedule();
    }
    if(current && level!==current.level) {
      current.level=level;
      current.node.gain.setTargetAtTime(level,now,.185);
    }
  }
  // next is the scheduler's future timestamp. Subtract its lookahead to
  // expose the note currently sounding, even if JS scheduling skipped a step.
  follow.fortressClock=()=>current?.id==='fortress' && ctx.state==='running'
    ? Math.max(0,current.step*current.slot+ctx.currentTime-current.next) : null;
  return follow;
}
