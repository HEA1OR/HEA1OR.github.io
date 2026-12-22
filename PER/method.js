'use strict';
function initMethod(){
 const descriptions={
  infer:[
    ['Encode the scene','The vision–language backbone encodes three images, the task instruction and the robot state. Both experts receive this context.'],
    ['Predict roles and viewpoints','The Perception Expert predicts an observation score and a five-dimensional relative viewpoint for each arm at each of the next 50 steps.'],
    ['Guide both arms','Role tokens and FiLM condition the Action Expert. At each step, the role scores weight both viewpoints before projection into the action features.'],
    ['Generate a joint trajectory','The Action Expert denoises both arms’ actions together. Each arm receives six joint values and one gripper value at every step.'],
    ['Execute the action chunk','The robot executes the Action Expert’s output. New camera images and joint states inform the next prediction.']
  ],
  early:[
    ['Encode the demonstration','The backbone provides both experts with the three camera views, the instruction and the current robot state.'],
    ['Learn to predict observation','The Perception Expert learns both role scores. Only the observing arm receives viewpoint supervision.'],
    ['Use demonstration labels','The Action Expert receives the recorded roles and viewpoints. It can learn to coordinate the arms while the Perception Expert is still learning.'],
    ['Learn bimanual actions','The Action Expert learns both arms’ joint and gripper trajectories from the same demonstration.'],
    ['Train both experts','The first 15,000 updates optimize role, viewpoint and action flow-matching losses. Viewpoint alignment starts in the next stage.']
  ],
  late:[
    ['Encode the demonstration','Both experts still receive the same visual, language and robot-state context.'],
    ['Estimate roles and viewpoints','The Perception Expert makes a one-step estimate of clean roles and viewpoints from its noisy training inputs.'],
    ['Condition on predictions','Predictions replace demonstration labels as conditions. Gradients from the Action Expert stop at this connection.'],
    ['Recover the implied viewpoint','Forward kinematics maps the predicted joint configurations of both arms to the camera viewpoint relative to the manipulating gripper.'],
    ['Align the two predictions','For the final 5,000 updates, an additional loss aligns this recovered viewpoint with the Perception Expert’s prediction on single-observer steps.']
  ]
 };
 let mode='infer',step=0,playing=!reduce,active=false,timer,initialized=false;
 const flow=$('#flow'),chart=$('#paper-map'),zoom=$('#paper-lens');
 const small=matchMedia('(max-width: 780px)');
 // Coordinates refer directly to the 1900 x 648 raster of paper Fig. 2.
 // The original image remains the sole source for every label, box and arrow.
 const ink={context:'#35586c',role:'#88599c',view:'#d58205',action:'#007f68'};
 const areas={
  inputs:[6,40,215,508],vlm:[242,174,209,267],per:[487,74,475,482],
  scores:[989,181,168,58],views:[989,321,168,58],
  roleTokens:[1275,179,276,63],film:[1275,251,276,57],
  projection:[1275,324,547,52],transformer:[1590,179,233,128],
  features:[1275,435,548,83],expert:[1204,74,681,482],
  actions:[1311,578,466,62],loss:[898,579,350,61]
 };
 const route={
  context:[['context','M216 308H245'],['context','M446 308H487'],
           ['context','M466 308V37Q466 21 482 21H1168Q1183 21 1183 37V106Q1183 121 1204 121']],
  predict:[['context','M445 308H487'],['role','M945 210H990'],['view','M945 350H990']],
  condition:[['role','M1156 210H1277'],['role','M1242 210V279H1277'],
             ['role','M1242 210V334'],['view','M1156 350H1227'],['view','M1258 350H1277'],
             ['role','M1549 210H1593'],['role','M1549 279H1593']],
  generate:[['action','M1821 242H1841Q1856 242 1856 258V462Q1856 477 1840 477H1821'],
            ...[1354,1547,1740].map(x=>['view','M'+x+' 374V425'])],
  execute:[['action','M1544 552V580']],
  align:[['action','M1313 609H1248'],['view','M1073 377V580']]
 };
 const regions=[
  ['inputs','vlm'],['per','scores','views'],['scores','views','roleTokens','film','projection','transformer'],
  ['expert'],['features','actions']
 ];
 const lenses=[[0,35,461,521],[477,35,493,530],[972,116,915,310],[1195,39,701,526],[1266,419,565,226]];
 function box(a,attrs=''){
  const [x,y,w,h]=a;
  return '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+(h>350?22:9)+'" '+attrs+'/>';
 }
 const targets=['inputs','vlm','per','scores','views','roleTokens','film','projection','transformer','features','actions','loss'];
 function focusMarkup(detail){
  const id=detail?'lens':'main',late=mode==='late',early=mode==='early';
  const focus=regions[step].slice();
  const signals=[['context'],['predict'],['condition'],['generate'],['execute']][step].slice();
  const rings=[['vlm'],['per'],['scores','views'],['features'],['actions']][step].slice();
  if(!early&&step===1)signals.push('loopsPer');
  if(mode==='infer'&&step===3)signals.push('loopsAction');
  if(late&&step===3){focus.push('actions');signals.push('execute')}
  if(late&&step===4){focus.push('loss','views');signals.push('align');rings.push('loss','views')}
  if(early&&step===4){focus.push('per');rings.push('per')}
  if(step===0)focus.push([440,9,771,28],[455,20,22,297],[1173,20,21,109],[1180,110,26,21]);
  if(step===2)focus.push([1154,192,122,176]);
  if(step===1&&!early)focus.push([590,41,315,38]);
  if(step===3&&mode==='infer')focus.push([1328,41,447,38]);
  const activeRoutes=signals.flatMap(k=>route[k]||[]);
  for(const [which,starts] of [['loopsPer',[599,731,864]],['loopsAction',[1338,1531,1724]]]){
    if(signals.includes(which))for(const x of starts)activeRoutes.push([which==='loopsPer'?'view':'action','M'+x+' 76V56q0 -7 7 -7h18q7 0 7 7v18']);
  }
  const hue=k=>k==='vlm'?'context':k==='scores'?'role':k==='views'||k==='per'?'view':'action';
  const holes=focus.map(k=>box(Array.isArray(k)?k:areas[k],'fill="black"')).join('');
  const mask='<defs><mask id="spot-'+id+'" maskUnits="userSpaceOnUse" x="0" y="0" width="1900" height="648"><rect width="1900" height="648" fill="white"/>'+holes+'</mask></defs>';
  let visual=mask+'<rect width="1900" height="648" fill="white" opacity=".46" mask="url(#spot-'+id+')"/>';
  if(!late)visual+='<path d="M1062 380H1085V570H1251V591H1310V648H891V575H1062Z" fill="white" opacity=".55"/>';
  if(early&&step>=2){
    visual+='<g fill="white" opacity=".95"><path d="M964 201H989V219H964ZM964 342H989V357H964Z"/></g>'+
      '<text x="1072" y="146" text-anchor="middle" font-size="25" font-weight="650" fill="#344957">Demo labels</text>';
  }
  for(const k of rings)visual+=box(areas[k],'fill="none" stroke="'+ink[hue(k)]+'" stroke-width="4"');
  for(const [key,d] of activeRoutes){
    const c=ink[key];
    visual+='<path d="'+d+'" fill="none" stroke="'+c+'" stroke-width="7" opacity=".22" stroke-linecap="round"/>'+
      '<circle r="7.5" fill="'+c+'" stroke="white" stroke-width="2.4"><animateMotion path="'+d+'" dur="'+(d.length>50?2.0:1.35)+'s" repeatCount="indefinite"/></circle>';
  }
  const clicks=targets.map((k,j)=>box(areas[k],'class="hit" fill="transparent" data-node="'+(j<2?0:j===2?1:j<=7?2:j<=9?3:4)+'"')).join('');
  return visual+clicks;
 }
 function render(){
   const [title,detail]=descriptions[mode][step];
   $('#flow-step').textContent=(step+1)+' / 5   '+title;
   $('#flow-detail').textContent=detail;
   select('.flow-pages button',b=>+b.dataset.i===step);
   select('[data-flow]',b=>b.dataset.flow===mode);
   all('.flow-pages button').forEach((b,i)=>{b.title=descriptions[mode][i][0];b.setAttribute('aria-label',b.title)});
   if(!initialized)return;
   chart.querySelector('g').innerHTML=focusMarkup(false);
   chart.setCurrentTime(0);
   if(small.matches){
    const crop=step===4&&mode==='late'?[888,313,946,335]:lenses[step];
    const bounds=zoom.querySelector('#lens-bounds rect');
    ['x','y','width','height'].forEach((name,i)=>bounds.setAttribute(name,crop[i]));
    zoom.setAttribute('viewBox',crop.join(' '));
    zoom.querySelector('g').innerHTML=focusMarkup(true);
    zoom.setCurrentTime(0);
   }else zoom.querySelector('g').replaceChildren();
 }
 function syncPlayback(){
   clearInterval(timer);
   $('#pause-flow').innerHTML=ic(playing?'pause':'play');
   $('#pause-flow').setAttribute('aria-label',playing?'Pause animation':'Play animation');
   const run=playing&&active;
   for(const canvas of [chart,zoom]){
    if(run)canvas.unpauseAnimations();else canvas.pauseAnimations();
   }
   if(run)timer=setInterval(()=>{step=(step+1)%5;render()},4200);
 }
 function jump(i){step=i;render();syncPlayback()}
 $('.flow-pages').innerHTML=descriptions.infer.map((_,i)=>'<button data-i="'+i+'"></button>').join('');
 all('.flow-pages button').forEach(b=>b.onclick=()=>jump(+b.dataset.i));
 all('[data-flow]').forEach(b=>b.onclick=()=>{mode=b.dataset.flow;playing=true;jump(0)});
 flow.onclick=e=>{
   const selected=e.target.closest('[data-node]');
   if(selected)jump(+selected.dataset.node);
 };
 $('#pause-flow').onclick=()=>{playing=!playing;syncPlayback()};
 small.addEventListener('change',()=>jump(step));
 render();
 onScreen($('.flow-shell'),value=>{
   active=value;
   if(active&&!initialized){
    initialized=true;
    for(const el of [chart,zoom])el.querySelector('image').setAttribute('href','assets/architecture.webp');
    render();
   }
   syncPlayback();
 });
}
