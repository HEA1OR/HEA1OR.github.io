'use strict';
const $=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)];
const icon=id=>'<svg aria-hidden="true"><use href="#'+id+'"/></svg>';
const ic=id=>'<i class="ic">'+icon(id)+'</i>';
all('i[data-icon]').forEach(i=>i.innerHTML=icon(i.dataset.icon));
const names={mug:'Hang Mug',hammer:'Beat Block with Hammer',bell:'Click Bell',handover:'Handover Microphone',stapler:'Move Stapler to Pad',bread:'Place Bread in Basket',stamp:'Stamp Seal',switch:'Turn Switch',hang:'Hang Mug',pen:'Pen into Mug',stack:'Stack Blocks',usb:'USB Insertion'};
const order={sim:['hammer','bell','handover','mug','stapler','bread','stamp','switch'],real:['hang','stack','pen','usb']};
const camNames={left:'Left wrist',right:'Right wrist',head:'Head',third:'Third person'};
const crop={sim:{left:[0,0,320,240],head:[320,0,432,240],right:[752,0,320,240]},real:{third:[0,0,960,540],left:[0,540,320,240],head:[320,540,320,240],right:[640,540,320,240]}};
const select=(sel,test)=>all(sel).forEach(b=>b.setAttribute('aria-pressed',test(b)));
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const modal=$('#viewer');
const loops=[];
function onScreen(element,tick){
 const item={inside:false,tick};
 loops.push(item);
 const threshold=element.id==='stage'?.29:0;
 new IntersectionObserver(([e])=>{item.inside=e.isIntersecting&&e.intersectionRatio>=threshold;update()},{threshold}).observe(element);
 return item;
}
function update(){
 for(const item of loops){
  const status=item.inside&&!document.hidden&&!modal.open;
  if(item.active!==status){item.active=status;item.tick(status)}
 }
}
document.addEventListener('visibilitychange',update);
const safePlay=v=>v.play().catch(e=>{if(e.name==='NotAllowedError')v.controls=true});
function video(src){
 const v=document.createElement('video');v.muted=true;v.loop=true;v.playsInline=true;v.preload='auto';
 if(src)v.src='media/'+src+'.mp4';
 return v;
}
function paint(v,c,camera,mode='sim'){
 if(v.readyState<2||!c)return;
 const rect=crop[mode][camera];
 if(c.width!==rect[2]||c.height!==rect[3]){c.width=rect[2];c.height=rect[3]}
 c.getContext('2d',{alpha:false}).drawImage(v,...rect,0,0,c.width,c.height);
}
function progress(input,pos){
 input.value=limit(pos,0,1);input.style.setProperty('--pct',input.value*100+'%');
}
function togglePanel(element,fn,seek){
 const input=element.querySelector('.slider'), play=element.querySelector('.playtoggle');
 const panel={input,running:!reduce,visible:false,refresh(){
   play.innerHTML=ic(panel.running?'pause':'play');play.setAttribute('aria-label',panel.running?'Pause replay':'Play replay');
   fn(panel.visible,panel.running&&panel.visible);
 }};
 play.onclick=()=>{panel.running=!panel.running;panel.refresh()};
 input.oninput=()=>{progress(input,+input.value);seek(+input.value)};
 onScreen(element,visible=>{panel.visible=visible;panel.refresh()});
 return panel;
}
function openDialog(title,html,narrow=false){
 modal.classList.toggle('narrow',narrow);$('#dialog-title').textContent=title;$('#body').innerHTML=html;
 modal.showModal();update();modal.scrollTop=0;
}
$('#dismiss').onclick=()=>modal.close();
modal.onclick=e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()}};
modal.onclose=()=>{$('#body video')?.pause();$('#body').replaceChildren();update()};
all('.film').forEach(b=>b.onclick=()=>{
 openDialog('PER · Project video','<video src="media/overview.mp4" controls autoplay playsinline></video>');
});
$('#abstract').onclick=()=>openDialog('Abstract','<p class="article">'+paperAbstract+'</p>',true);
const figures={architecture:'PER architecture',reference:'Relative viewpoint',transfer:'Cross-embodiment transfer',heatmaps:'Action sensitivity in Hang Mug'};
all('[data-figure]').forEach(b=>b.onclick=()=>{
 const key=b.dataset.figure;
 openDialog(figures[key],'<div class="big-figure"><img src="assets/'+key+'.webp" alt="'+figures[key]+'"></div>');
});
const menu=$('#menu-toggle');
function menuOpen(state){menu.setAttribute('aria-expanded',state);$('#nav').classList.toggle('open',state);menu.innerHTML=ic(state?'close':'menu')}
menu.onclick=()=>menuOpen(!$('#nav').classList.contains('open'));
document.addEventListener('click',e=>{if(!e.composedPath().includes(menu)&&$('#nav').classList.contains('open'))menuOpen(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape')menuOpen(false)});
function highlightNav(){
 let active='#overview';
 all('main>section').forEach(s=>{if(s.getBoundingClientRect().top<=innerHeight*.35)active='#'+s.id});
 if(scrollY+innerHeight>=document.documentElement.scrollHeight-20)active='#transfer';
 all('nav a').forEach(a=>a.classList.toggle('current',a.hash===active));
}
addEventListener('scroll',highlightNav,{passive:true});highlightNav();
const first=$('#first-orbit'), demo=$('#demo-orbit');
let hero,heroFallback,heroFrame=0, tickHero=0, preview;
function heroDraw(){
 hero?.show(heroFrame);
 if(heroFallback)paint(heroFallback,first.querySelector('canvas'),'head');
 progress(heroPanel.input,heroFrame/264);
}
function startHero(visible,play){
 cancelAnimationFrame(tickHero);
 if(heroFallback)play?safePlay(heroFallback):heroFallback.pause();
 if(!play)return;
 let last=performance.now();
 function advance(t){
  if(t-last>=1000/40){
   if(heroFallback)heroFrame=heroFallback.currentTime*20;
   else if(hero?.frames)heroFrame=(heroFrame+Math.min(250,t-last)*.02)%265;
   heroDraw();last=t;
  }
  tickHero=requestAnimationFrame(advance);
 }
 tickHero=requestAnimationFrame(advance);
}
const heroPanel=togglePanel($('#hero-player'),startHero,u=>{
 heroFrame=264*u;if(heroFallback)heroFallback.currentTime=heroFrame/20;heroDraw();
});
function showWrist(arm){
 const cams=['left','head','right'];
 openDialog('Hang Mug · Camera views','<div class="cam-stills">'+cams.map(k=>'<figure><canvas class="'+(arm===k?'picked':'')+'"></canvas><figcaption>'+camNames[k]+'</figcaption></figure>').join('')+'</div><p class="viewer-note">All three views are from the same instant in the replay.</p>');
 preview??=video('sim-mug');
 const roles=replayRoles('mug',heroFrame);
 const show=()=>{if(modal.open)all('.cam-stills canvas').forEach((c,i)=>{
  paint(preview,c,cams[i]);
  if(i!==1){
    const role=roles[i/2];
    c.parentElement.dataset.role=role;
    c.nextElementSibling.textContent=camNames[cams[i]]+' · '+(role==='observe'?'Observing':'Manipulating');
  }
 })};
 preview.onseeked=show;preview.onloadeddata=show;preview.currentTime=heroFrame/20;
 if(preview.readyState>=2&&!preview.seeking)show();
}
(async()=>{
 try{
  hero=new Replay(first,true);hero.inspect=showWrist;
  await hero.select('mug');heroDraw();
  $('#hero-player .reset').onclick=()=>hero.reset();
 }catch(e){
  hero=null;first.innerHTML='<canvas style="object-fit:contain"></canvas>';
  heroFallback=video('sim-mug');heroFallback.onloadeddata=heroFallback.onseeked=heroDraw;
  $('#hero-player .reset').hidden=true;$('#hero-player .hint').textContent='Hang Mug · Head camera';
  heroPanel.refresh();
 }
})();
const stage=$('#stage'), large=$('#focus-camera'),mainLabel=$('#view-label'),back=$('#return-view');
let mode='sim',key=order.sim[0],focus=null,scene,v,raf=0,stageSpeed=1,canOrbit=true,lastFrame=-1;
const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
function changeFocus(k){
 focus=k;const orbit=mode==='sim'&&!focus&&canOrbit;
 demo.hidden=!orbit;large.hidden=orbit;$('#big').classList.toggle('alt',!!focus);
 $('#big').classList.toggle('interactive',orbit);
 $('#big .reset').hidden=!orbit;
 mainLabel.innerHTML=ic(orbit?'cube':'eye')+(orbit?'Interactive 3D':camNames[focus||(mode==='real'?'third':'head')]);
 back.hidden=!focus;back.textContent=mode==='real'?'Third person':(canOrbit?'Return to 3D':'Head camera');
 select('[data-cam]',b=>b.dataset.cam===focus);
 lastFrame=-1;drawTask();
}
function drawTask(){
 if(!v||v.readyState<2||!isFinite(v.duration))return;
 const time=v.currentTime;
 if(time===lastFrame)return;
 lastFrame=time;
 $('#loading').hidden=demo.hidden||!!scene?.tracks;
 if(!demo.hidden&&scene?.tracks)scene.show(time*20);
 else paint(v,large,focus||(mode==='real'?'third':'head'),mode);
 const roles=mode==='sim'?replayRoles(key,time*20):null;
 for(const b of all('[data-cam]')){
  const k=b.dataset.cam;
  paint(v,b.firstElementChild,k,mode);
  if(k!=='head'&&roles){
   const role=roles[k==='left'?0:1];
   if(b.dataset.role!==role){
    b.dataset.role=role;
    b.querySelector('span').innerHTML=camNames[k]+'<small>'+(role==='observe'?'Observing':'Manipulating')+'</small>'+ic('expand');
   }
  }
 }
 progress(taskPanel.input,time/v.duration);
 $('#stage .time').textContent=clock(time);$('#stage .duration').textContent=clock(v.duration);
}
function frameLoop(){drawTask();raf=requestAnimationFrame(frameLoop)}
function loadTask(){
 const chosen=key;
 $('#loading').hidden=false;lastFrame=-1;
 v=video((mode==='sim'?'sim-':'real-')+key);
 v.playbackRate=stageSpeed;v.onloadeddata=v.onseeked=drawTask;
 v.onerror=()=>{$('#loading').textContent='Could not load this recording.'};
 if(mode==='sim'&&canOrbit){
  (async()=>{
    try{
     scene??=new Replay(demo);
     scene.inspect=arm=>changeFocus(arm);
     scene.tracks=null;
     await scene.select(chosen);
     if(key===chosen){lastFrame=-1;drawTask()}
    } catch(e){if(key===chosen){canOrbit=false;$('#trial-note').textContent='Select a camera to enlarge its view.';changeFocus(null)}}
  })();
 }
}
const taskPanel=togglePanel(stage,(visible,play)=>{
 cancelAnimationFrame(raf);
 if(visible&&!v)loadTask();
 if(play){safePlay(v);frameLoop()}else v?.pause();
},u=>{if(v&&isFinite(v.duration))v.currentTime=u*Math.max(v.duration-.04,0)});
function speed(){
 $('#stage .speed').textContent=stageSpeed*(mode==='real'?2:1)+'×';
 if(v)v.playbackRate=stageSpeed;
}
$('#stage .speed').onclick=()=>{stageSpeed=stageSpeed===2?.5:stageSpeed===.5?1:stageSpeed===1?1.5:2;speed()};
function changeTask(id){
 if(v){v.onloadeddata=v.onseeked=v.onerror=null;v.pause();v.removeAttribute('src');v.load();v=null}
 key=id;stageSpeed=1;speed();
 for(const b of all('[data-cam][data-role]')){
  delete b.dataset.role;
  b.querySelector('span').innerHTML=camNames[b.dataset.cam]+ic('expand');
 }
 if(!taskPanel.visible&&taskPanel.initialized)loadTask();
 $('#loading').textContent='Loading…';stage.classList.toggle('hardware',mode==='real');changeFocus(null);
 select('[data-task]',b=>b.dataset.task===key);
 $('#trial-note').textContent=mode==='sim'&&canOrbit?'Drag to rotate, scroll to zoom or select a camera below.':'Select a camera to enlarge its view.';
 demo.setAttribute('aria-label',names[key]+' 3D replay');
 taskPanel.running=!reduce;taskPanel.initialized=true;taskPanel.refresh();
}
function switchPlatform(value){
 mode=value;select('#demo-platform button',b=>b.dataset.mode===mode);
 const list=order[mode];
 $('#tasks').innerHTML=list.map(n=>'<button data-task="'+n+'">'+names[n].replace('Beat Block with Hammer','Hammer').replace('Handover Microphone','Handover').replace(' to Pad','').replace(' in Basket','')+'</button>').join('');
 all('[data-task]').forEach(b=>b.onclick=()=>changeTask(b.dataset.task));
 changeTask(list[0]);
}
all('#demo-platform button').forEach(b=>b.onclick=()=>switchPlatform(b.dataset.mode));
switchPlatform('sim');
all('[data-cam]').forEach(b=>b.onclick=()=>changeFocus(b.dataset.cam===focus?null:b.dataset.cam));
back.onclick=()=>changeFocus(null);
$('#stage .reset').onclick=()=>scene?.reset();
$('#stage .expand').onclick=async()=>{
 if(document.fullscreenElement)await document.exitFullscreen();
 else if(stage.requestFullscreen)await stage.requestFullscreen();
 else {stage.classList.toggle('fullscreen');document.body.classList.toggle('full')}
};
$('#compare').onclick=()=>{
 const caption=mode==='sim'?'Matched Clean scenes. Each clip spans the PER rollout. PER succeeds and π₀.₅ fails its trial.':key==='usb'?'Selected real-world trials. Left at 4× speed, right at 2×.':'Selected real-world trials at 2× speed.';
 openDialog(names[key]+' · '+(mode==='sim'?'Simulation':'Real world'),'<div class="pair-switch"><button data-side="left">π₀.₅</button><button data-side="both" aria-pressed="true">Side by side</button><button data-side="right">PER</button></div><video src="media/pair-'+key+'.mp4" muted loop controls autoplay playsinline data-side="both"></video><p class="viewer-note">'+caption+'</p>');
 all('.pair-switch button').forEach(b=>b.onclick=()=>{
   $('#body video').dataset.side=b.dataset.side;select('.pair-switch button',x=>x===b);
 });
};


// A single video clock keeps the two collection runs and all six cameras in sync.
function initCollection(){
 const player=$('#collection-player'),hardware=$('#collection-real video');
 const sim=video(),phase=$('#collection-phase');
 const canvases=all('#collection-player canvas');
 const views=canvases.map((canvas,i)=>({
   ctx:canvas.getContext('2d',{alpha:false}),w:canvas.width,h:canvas.height,
   x:(i>=3?640:0)+(i%3===2?320:0),y:i%3===0?0:360
 }));
 const wrists=all('#collection-player .wrist-pair>div');
 const time=player.querySelector('.time'),duration=player.querySelector('.duration');
 const speedButton=player.querySelector('.speed'),expand=player.querySelector('.expand');
 let last=-1,raf,source='sim',resumeReal=!reduce;
 function draw(){
  if(sim.readyState<2||!isFinite(sim.duration))return;
  const frame=Math.floor(sim.currentTime*30+1e-5);
  if(frame===last)return;
  last=frame;
  for(const {ctx,w,h,x,y} of views)ctx.drawImage(sim,x,y,w,h,0,0,w,h);
  // Only the manipulation-only run returns home between grasps. The +obs
  // recording switches observers at aligned frame 165 during this interval.
  const returning=frame>=151&&frame<178;
  const caption=returning?'Switching arms':frame<151?'Left arm moves the mug':'Right arm hangs the mug';
  if(phase.textContent!==caption)phase.textContent=caption;
  wrists.forEach((item,i)=>{
   const active=frame<(i<2?178:165)?0:1;
   const role=returning&&i===0?'returning':i%2===active?'manipulate':i<2?'idle':'observe';
   if(item.dataset.role===role)return;
   item.dataset.role=role;
   item.querySelector('small').textContent={manipulate:'Manipulating',observe:'Observing',idle:'Idle',returning:'Returning'}[role];
  });
  progress(panel.input,sim.currentTime/sim.duration);
  time.textContent=clock(sim.currentTime);
  duration.textContent=clock(sim.duration);
 }
 function advance(){draw();raf=requestAnimationFrame(advance)}
 sim.onloadeddata=sim.onseeked=draw;
 const panel=togglePanel(player,(visible,play)=>{
  cancelAnimationFrame(raf);
  if(visible&&source==='sim'&&!sim.src)sim.src='media/collection-sim.mp4';
  if(play&&source==='sim'){safePlay(sim);advance()}else sim.pause();
 },p=>{if(isFinite(sim.duration))sim.currentTime=p*sim.duration});
 speedButton.onclick=()=>{
  sim.playbackRate=sim.playbackRate===1?.5:sim.playbackRate===.5?2:1;
  speedButton.textContent=sim.playbackRate+'×';
 };
 expand.onclick=async()=>{
  if(document.fullscreenElement)await document.exitFullscreen();
  else if(player.requestFullscreen)await player.requestFullscreen();
  else{player.classList.toggle('fullscreen');document.body.classList.toggle('full')}
 };
 onScreen(hardware,visible=>{
  if(visible&&source==='real'){
   if(!hardware.src)hardware.src=hardware.dataset.src;
   if(resumeReal)safePlay(hardware);
  }else if(hardware.src){
   resumeReal=!hardware.paused;hardware.pause();
  }
 });
 const buttons='#collection-platform button';
 all(buttons).forEach(button=>button.onclick=()=>{
  if(source===button.dataset.source)return;
  source=button.dataset.source;
  select(buttons,b=>b===button);
  $('#collection-sim').hidden=source!=='sim';
  $('#collection-real').hidden=source!=='real';
  panel.refresh();
 });
}
initCollection();

// Use score crossings on the recorded trajectory, with inclusive step ranges.
const trace=measurements.trace;
const ranges=[[1,264],[1,134],[135,153],[154,264]];
let phaseIndex=0, traceVideo,traceLoop,previous=-1;
function curveY(value){return (1-limit(value,0,1))*91+8}
function curveX(step){return 31+(step-1)*455/263}
const grid=[1,.5,0].map(n=>'<path d="M31 '+curveY(n)+'h455" stroke="#e2e2e2"/><text fill="#555" y="'+(curveY(n)+4)+'" x="1" font-size="12">'+n.toFixed(1)+'</text>').join('');
const curves='<defs><linearGradient id="role-colors" x1="0" x2="0" y1="8" y2="99" gradientUnits="userSpaceOnUse"><stop offset="50%" stop-color="var(--observe)"/><stop offset="50%" stop-color="var(--manipulate)"/></linearGradient></defs>'+
 [1,2].map(j=>'<polyline points="'+trace.map(row=>curveX(row[0]).toFixed(1)+','+curveY(row[j]).toFixed(2)).join(' ')+'" stroke="url(#role-colors)" stroke-width="2.7" fill="none" '+(j===2?'stroke-dasharray="6 3"':'')+' />').join('');
$('#plot').innerHTML='<svg viewBox="0 0 493 111" aria-label="Left and right observation scores over the full task"><rect y="5" width="0" id="selected" height="98" fill="#efefef"/>'+grid+curves+'<path id="cursor" d="M0 1V109" stroke="#171717" stroke-width="1.4"/><circle id="dot1" r="4" stroke="white"/><circle id="dot2" r="4" fill="#777" stroke="white"/></svg>';
function readStep(i){
 if(i===previous)return;previous=i;
 const r=trace[i-1],j=r[2]>.5?1:r[1]>.5?3:2;
 const [a,b]=ranges[phaseIndex];
 $('#step').textContent=['','Move mug','Both arms','Approach rack'][j];$('#count').textContent='Step '+i+' / 264';
 $('#observer').textContent=['','Right wrist observes','Both arms manipulate','Left wrist observes'][j];
 $('#lv').textContent=r[1].toFixed(2);$('#rv').textContent=r[2].toFixed(2);
 $('#cursor').setAttribute('transform','translate('+curveX(i)+')');
 const roles=replayRoles('mug',i);
 $('#observer').dataset.role=j===2?'manipulate':'observe';
 for(let arm=1;arm<=2;arm++){
  const dot=$('#dot'+arm);dot.setAttribute('cx',curveX(i));dot.setAttribute('cy',curveY(r[arm]));
  dot.dataset.role=roles[arm-1];
  $(arm===1?'#lv':'#rv').parentElement.dataset.role=roles[arm-1];
 }
 const view=r.slice(j===1?8:3);
 $('#angles').innerHTML=['Radius','Azimuth','Polar','Δ azimuth','Δ polar'].map((name,k)=>'<div>'+name+'<b>'+(j===2?'—':view[k].toFixed(k?1:2)+(k?'°':' m'))+'</b></div>').join('');
 $('#phase-note').textContent=['','The left arm moves the mug while the right wrist follows. The five values describe the observing camera relative to the manipulating gripper.','Both observation scores drop below 0.5 as the arms exchange roles. Neither wrist is assigned to observation.','The left wrist now observes. Its role stays the same as its distance and viewing direction change with the moving right gripper.'][j];
 progress(rolePanel.input,(i-a)/(b-a));
}
function traceDraw(){
 if(!traceVideo||traceVideo.readyState<2)return;
 const [a,b]=ranges[phaseIndex];
 const i=Math.floor(traceVideo.currentTime*20+.0001);
 if((i>b||i<a)&&!traceVideo.seeking){traceVideo.currentTime=a/20;return}
 if(!traceVideo.seeking){
  paint(traceVideo,$('#trace-head'),'head');
  readStep(limit(i,a,b));
 }
}
function traceTick(){traceDraw();traceLoop=requestAnimationFrame(traceTick)}
function jumpTrace(step){
 const [a,b]=ranges[phaseIndex];
 const dest=limit(Math.round(step),a,b);
 if(traceVideo)traceVideo.currentTime=dest/20;
 readStep(dest);
}
const rolePanel=togglePanel($('#role-player'),(visible,running)=>{
 cancelAnimationFrame(traceLoop);
 if(visible&&!traceVideo){
  traceVideo=video('sim-mug');
  traceVideo.onloadeddata=traceVideo.onseeked=traceDraw;
  traceVideo.currentTime=ranges[phaseIndex][0]/20;
 }
 if(traceVideo){
  traceVideo.playbackRate=phaseIndex===2?.4:1;
  if(running){safePlay(traceVideo);traceTick()}else traceVideo.pause();
 }
},x=>{const [a,b]=ranges[phaseIndex];jumpTrace(a+x*(b-a))});
function setPhase(n){
 phaseIndex=n;previous=-1;
 const [a,b]=ranges[n];
 select('[data-phase]',el=>+el.dataset.phase===n);
 $('#selected').setAttribute('x',curveX(a));$('#selected').setAttribute('width',n?curveX(b)-curveX(a):0);
 jumpTrace(a);
 if(n||traceVideo)rolePanel.running=true;
 rolePanel.refresh();
}
all('[data-phase]').forEach(b=>b.onclick=()=>setPhase(+b.dataset.phase));
setPhase(0);
function scrubPlot(e){
 const bb=$('#plot').getBoundingClientRect();
 const to=limit(1+263*((e.clientX-bb.left)*493/bb.width-31)/455,1,264);
 if(to<ranges[phaseIndex][0]||to>ranges[phaseIndex][1])setPhase(0);
 jumpTrace(to);
}
$('#plot').onpointerdown=e=>{$('#plot').setPointerCapture(e.pointerId);scrubPlot(e)};
$('#plot').onpointermove=e=>{if($('#plot').hasPointerCapture(e.pointerId))scrubPlot(e)};

const policies=['OpenVLA-OFT','OpenVLA-OFT +obs','π₀.₅','π₀.₅ +obs','TwinVLA','TwinVLA +obs','RAIL +obs','PER +obs'];
function results(platform){
 select('#table-platform button',b=>b.dataset.mode===platform);
 const simulation=platform==='sim',tasks=order[platform],data=measurements[platform];
 $('#platform').textContent=simulation?'RoboTwin · 8 tasks':'Dual Piper · 4 tasks';
 $('#task').innerHTML='<option value="'+tasks.length+'">Mean success rate</option>'+tasks.map((id,i)=>'<option value="'+i+'">'+names[id]+'</option>').join('');
 $('#task').onchange=()=>{
  const k=+$('#task').value,top=[0,1].map(i=>Math.max(...data.map(row=>row[k][i])));
  $('#scores').innerHTML='<table><thead><tr><th>Policy</th><th>Clean</th><th>Randomized</th></tr></thead><tbody>'+data.map((row,j)=>
   '<tr class="'+(j===7?'ours':'')+'"><th scope="row">'+policies[j]+'</th>'+row[k].map((n,i)=>
    '<td class="'+(n===top[i]?'best':'')+'"><div class="meter"><span>'+n.toFixed(k===tasks.length?2:0)+'%</span><span class="track"><i style="width:'+n+'%"></i></span></div></td>').join('')+'</tr>').join('')+'</tbody></table>';
 };
 $('#task').onchange();
}
all('#table-platform button').forEach(b=>b.onclick=()=>results(b.dataset.mode));
results('sim');
let source,transferRaf,transferPlaying=!reduce;
const piper=$('#piper'),both=$('#transfer-toggle');
function drawSource(){paint(source,$('#source-robot'),'head')}
function repeatSource(){drawSource();transferRaf=requestAnimationFrame(repeatSource)}
function transfer(active){
 if(active&&!source){
  piper.src=piper.dataset.src;piper.preload='auto';source=video('sim-mug');source.onloadeddata=drawSource;
 }
 cancelAnimationFrame(transferRaf);
 both.innerHTML=ic(transferPlaying?'pause':'play')+(transferPlaying?'Pause both':'Play both');
 if(!source)return;
 if(transferPlaying&&active){safePlay(source);safePlay(piper);repeatSource()}
 else{source.pause();piper.pause()}
}
const transferPanel=onScreen($('.pair'),transfer);
both.onclick=()=>{transferPlaying=!transferPlaying;transfer(transferPanel.active)};
initMethod();
