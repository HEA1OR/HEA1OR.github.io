'use strict';
// Classic scripts work both from disk and from a static host.
window.replayData = Object.create(null);
const rigFiles = new Map();
function motionData(key) {
  if (!rigFiles.has(key)) rigFiles.set(key, new Promise((resolve,reject)=>{
    const request = document.createElement('script');
    request.src='motion/'+key+'.js';
    request.onerror=()=>{rigFiles.delete(key);reject(new Error('Missing '+key));};
    request.onload=async()=>{
      try{
        const data=Uint8Array.from(atob(window.replayData[key]),v=>v.charCodeAt(0));
        delete window.replayData[key];
        const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
        const parsed=await new Response(stream).json();
        // Decode differential position and quaternion samples only once.
        for (const [,,frames] of parsed.tracks||[]) {
          for(let i=7;i<frames.length;i++) frames[i]+=frames[i-7];
          for(let i=0;i<frames.length;i++) frames[i]/=10000;
        }
        resolve(parsed);
      }catch(e){reject(e)}
    };
    document.head.append(request);
  }));
  return rigFiles.get(key);
}
const limit=(x,a,b)=>Math.min(b,Math.max(a,x));
// A frame is indexed by the number of actions executed. Use the first
// predicted assignment for the initial pose, before the first action.
function replayRoles(task,frame){
  const step=Math.max(1,Math.floor(frame+1e-6));
  let row;
  if(task==='mug'){
    row=measurements.trace[Math.min(step,measurements.trace.length)-1];
  }else{
    const changes=roleBreaks[task];
    if(!changes)return null;
    let j=changes.length-1;
    while(j>0&&changes[j][0]>step)j--;
    row=changes[j];
  }
  return [row[1]>.5?'observe':'manipulate',row[2]>.5?'observe':'manipulate'];
}
// Render a small arm-ID mask, then outline just the visible silhouettes. The
// mask shares the rig's geometry and transforms, so it also follows orbit/zoom.
class ArmContours{
 constructor(){
  const T=THREE;
  this.target=new T.WebGLRenderTarget(1,1);
  this.ids=new T.Scene();
  this.mats=[0xff0000,0x00ff00,0x000000].map(color=>new T.MeshBasicMaterial({color,side:T.DoubleSide}));
  this.output=new T.Scene();this.view=new T.OrthographicCamera(-1,1,1,-1,0,1);
  this.vars={mask:{value:this.target.texture},pixel:{value:new T.Vector2()},left:{value:new T.Vector3()},right:{value:new T.Vector3()}};
  const material=new T.ShaderMaterial({
    transparent:true,depthTest:false,depthWrite:false,uniforms:this.vars,
    vertexShader:'varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
      uniform sampler2D mask;
      uniform vec2 pixel;
      uniform vec3 left, right;
      varying vec2 coord;
      void main(){
        vec2 c=texture2D(mask,coord).rg;
        vec2 rim=vec2(0.);
        for(int i=0;i<8;++i){
          float a=.78539816*float(i);
          rim=max(rim,texture2D(mask,coord+pixel*vec2(cos(a),sin(a))).rg);
        }
        vec2 d=max(rim-c,vec2(0.));
        gl_FragColor=vec4(d.r>d.g?left:right,.93*max(d.r,d.g));
      }`
  });
  this.output.add(new T.Mesh(new T.PlaneGeometry(2,2),material));
  this.tones={};
  for(const role of ['observe','manipulate']){
    const c=new T.Color(getComputedStyle(document.documentElement).getPropertyValue('--'+role).trim());
    this.tones[role]=new T.Vector3().fromArray(c.convertLinearToSRGB().toArray());
  }
 }
 bind(tracks){
   this.ids.clear();
   for(const {node,arm} of tracks) for(const mesh of node.children){
     const copy=new THREE.Mesh(mesh.geometry,this.mats[arm]);
     copy.matrixAutoUpdate=false;
     copy.matrix=mesh.matrixWorld;
     this.ids.add(copy);
   }
 }
 paint(gl,camera,w,h,roles){
   const scale=Math.min(1.5,gl.getPixelRatio());
   this.target.setSize(Math.round(w*scale),Math.round(h*scale));
   const weight=limit(w/340,1.3,2.1);
   this.vars.pixel.value.set(weight/w,weight/h);
   this.vars.left.value.copy(this.tones[roles[0]]);
   this.vars.right.value.copy(this.tones[roles[1]]);
   gl.setRenderTarget(this.target);gl.render(this.ids,camera);gl.setRenderTarget(null);
   gl.autoClear=false;gl.render(this.output,this.view);gl.autoClear=true;
 }
}
class Replay {
 constructor(element, hero=false) {
  const T=THREE;
  this.node=element; this.hero=hero;
  this.camera=new T.PerspectiveCamera(35,1,.01,9);
  this.camera.up.set(0,0,1);
  this.scene=new T.Scene();
  this.gl=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
  const r=this.gl;
  r.setPixelRatio(Math.min(window.devicePixelRatio,1.7));
  r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;
  this.stage=new T.Group();this.scene.add(this.stage);
  this.scene.add(new T.HemisphereLight(0xffffff,0xe6e6ec,1.76));
  const sun=new T.DirectionalLight(0xfffcf7,2.35);
  sun.position.set(.62,.12,2.5);sun.target.position.set(0,-.2,.8);
  Object.assign(sun.shadow.camera,{top:.83,bottom:-.83,left:-.87,right:.87,near:.01,far:3});
  sun.shadow.camera.updateProjectionMatrix();sun.castShadow=true;
  sun.shadow.mapSize.set(1024,1024);sun.shadow.normalBias=.0018;sun.shadow.bias=-.00018;
  this.scene.add(sun,sun.target);
  const rim=new T.DirectionalLight(0xe2e7ff,1.8);
  rim.position.set(-1,-1,.55);this.scene.add(rim);
  const floor=new T.Mesh(new T.PlaneGeometry(1.68,1.78),new T.ShadowMaterial({opacity:.125,depthWrite:false}));
  floor.position.set(0,-.1,.738);floor.receiveShadow=true;this.scene.add(floor);
  // Simple plinth under the bases, outside the working area.
  for(const x of [-.297,.306]){
    const base=new T.Mesh(new T.CylinderGeometry(.042,.055,.041,32),new T.MeshStandardMaterial({color:0x222224}));
    base.rotation.x=Math.PI/2;base.position.set(x,-.419,.76);this.scene.add(base);
  }
  if(!hero){
   const grid=new T.GridHelper(1.32,22,0xacacac,0xc3c3c3);
   grid.rotation.x=Math.PI/2;grid.position.z=.737;grid.position.y=-.12;
   grid.material.transparent=true;grid.material.opacity=.24;this.scene.add(grid);
  }
  this.targets={};this.a=new T.Vector3();this.b=new T.Quaternion();
  this.meshes=new Map();element.prepend(r.domElement);
  element.tabIndex=0;
  this.makeLabels();
  if(hero){
   const beam=new T.ConeGeometry(.42,1,40,1,true);
   beam.translate(0,-.5,0);beam.rotateZ(Math.PI/2);
   const colors=beam.getAttribute('position'),alpha=[];
   const tint=new T.Color(getComputedStyle(element).getPropertyValue('--observe').trim());
   for(let i=0;i<colors.count;i++)alpha.push(tint.r,tint.g,tint.b,colors.getX(i)>.5?.036:.28);
   beam.setAttribute('color',new T.Float32BufferAttribute(alpha,4));
   this.cone=new T.Mesh(beam,new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,side:T.DoubleSide}));
   this.scene.add(this.cone);
  }
  this.reset();
  new ResizeObserver(()=>this.refresh()).observe(element);
  this.controls();
 }
 async select(id){
  this.pending=id;
  const [rig,run]=await Promise.all([motionData('rig'),motionData(id)]);
  if(this.pending!==id)return;
  this.frames=run.frames;
  this.stage.clear();this.targets={};
  this.tracks=run.tracks.map(([name,part,frames])=>{
    const node=new THREE.Group();this.targets[name]=node;
    this.stage.add(node);
    for(const piece of (run.parts[part]||rig[part])){
      if(!this.meshes.has(piece)){
        let [color,vertices,index]=piece;
        const geom=new THREE.BufferGeometry();
        geom.setAttribute('position',new THREE.Float32BufferAttribute(vertices.map(v=>v/10000),3));
        geom.setIndex(index);geom.computeVertexNormals();
        const mat=new THREE.MeshStandardMaterial({color,roughness:.6,metalness:.09,side:THREE.DoubleSide});
        const mesh=new THREE.Mesh(geom,mat);mesh.castShadow=mesh.receiveShadow=true;
        this.meshes.set(piece,mesh);
      }
      node.add(this.meshes.get(piece).clone());
    }
    const arm=name.startsWith('fl_')||name==='left_camera'?0:name.startsWith('fr_')||name==='right_camera'?1:2;
    return {node,frames,arm};
  });
  this.id=id;
  this.firstArm=null;
  if(replayRoles(id,0)){
    this.contours??=new ArmContours();
    this.contours.bind(this.tracks);
  }
  this.node.querySelector('.load')?.remove();
  this.frame=0;this.reset();
 }
 reset(){
  const preset={switch:[2.91,.54,.95],stapler:[.61,.39,1.03],stamp:[.45,.37,1.02],bell:[.36,.35,1.05],bread:[-.36,.64,1],hammer:[-.38,.46,1.01],handover:[-.36,.39,1.01],mug:[-.41,.5,.98]};
  [this.az,this.el,this.zoom]=this.hero?[.20,.47,1]:(preset[this.pending]||[0,.5,1]);
  this.guided=this.hero;
  this.refresh();
 }
 refresh(){
  const {clientWidth:w,clientHeight:h}=this.node;
  if(!w||!h||!this.tracks)return;
  const camera=this.camera;
  if(w!==this.w||h!==this.h){
    this.w=w;this.h=h;
    this.gl.setSize(w,h,false);
  }
  const width=Math.max(1.12,this.hero?1.29:1.19);
  camera.aspect=w/h;
  const d=Math.max(this.hero?1.53:1.42,width/((w/h)*.63))/this.zoom;
  if(this.guided)this.az=.20-.75*(.5-.5*Math.cos(Math.PI*limit((this.frame-92)/122,0,1)));
  const target=this.hero?[.015,-.14,.967]:[.015,-.18,.946];
  camera.position.set(Math.sin(this.az)*Math.cos(this.el),Math.cos(this.az)*Math.cos(this.el),Math.sin(this.el)).multiplyScalar(d).add(this.a.set(...target));
  camera.lookAt(...target);camera.updateProjectionMatrix();camera.updateMatrixWorld();
  this.show(this.frame,true);
 }
 show(time,force=false){
  if(!this.tracks||!this.w)return;
  time=limit(time,0,this.frames-1);
  if(!force && time===this.frame)return;
  this.frame=time;
  if(this.guided&&!force){this.refresh();return}
  const i=Math.floor(time),frac=time-i;
  for(const {node,frames:f} of this.tracks){
    const p=f.length===7?0:i*7,n=Math.min(f.length-7,p+7);
    node.position.fromArray(f,p).lerp(this.a.fromArray(f,n),frac);
    node.quaternion.set(f[p+4],f[p+5],f[p+6],f[p+3]).normalize()
      .slerp(this.b.set(f[n+4],f[n+5],f[n+6],f[n+3]).normalize(),frac);
  }
  const roles=replayRoles(this.id,time);
  if(roles)this.placeLabels(roles);
  this.gl.render(this.scene,this.camera);
  if(roles)this.contours.paint(this.gl,this.camera,this.w,this.h,roles);
 }
 makeLabels(){
  this.node.insertAdjacentHTML('beforeend','<svg aria-hidden="true" class="labels">'+
    '<g><path fill="none" stroke="#fff" stroke-width="3.6"/><path fill="none" stroke="currentColor" stroke-width="1.7" stroke-dasharray="4 3"/><circle r="4.6" stroke="white" stroke-width="1.6" fill="currentColor"/></g>'.repeat(2)+'</svg>');
  this.labels=['left','right'].map((arm,i)=>{
    const g=this.node.querySelectorAll('g')[i],button=document.createElement('button');
    button.className='tag';button.title='Inspect '+arm+' wrist view';button.hidden=true;
    button.onclick=()=>this.inspect?.(arm);this.node.append(button);
    return {g,button};
  });
 }
 placeLabels(roles){
  const camera=roles[0]==='observe'?this.targets.left_camera:roles[1]==='observe'?this.targets.right_camera:null;
  if(this.cone)this.cone.visible=!!camera;
  if(this.cone&&camera){
    this.cone.position.copy(camera.position);
    this.cone.quaternion.copy(camera.quaternion);
    this.cone.scale.setScalar(limit((camera.position.z-.742)/Math.max(.1,-new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion).z),.22,.47));
  }
  const dots=['fl_link5','fr_link5'].map(k=>this.targets[k].position.clone().project(this.camera));
  // Keep the labels stable during a handover and reorder after a clear crossing.
  const gap=(dots[1].x-dots[0].x)*this.w/2;
  if(this.firstArm==null||Math.abs(gap)>24)this.firstArm=gap>=0?0:1;
  const first=this.guided?1:this.firstArm;
  dots.forEach(({x,y,z},i)=>{
    const {button,g}=this.labels[i];
    const sees=roles[i]==='observe';
    if(button.hidden)button.hidden=false;
    if(button.dataset.role!==roles[i]){
     button.dataset.role=g.dataset.role=roles[i];
     button.innerHTML='<i class="ic">'+icon(sees?'eye':'jaw')+'</i>'+(i===0?'Left':'Right')+' · '+(sees?'Observing':'Manipulating');
    }
    let sx=this.w*(first===i?.246:.759);
    if(!this.hero&&this.w>=700)sx=limit(sx,170+button.offsetWidth/2,this.w-116-button.offsetWidth/2);
    const sy=button.offsetTop+button.offsetHeight;
    button.style.left=sx+'px';
    const tx=(x+1)*this.w/2,ty=(1-y)*this.h/2;
    const d='M'+sx+','+sy+' V'+(sy+Math.max(3,(ty-sy)*.33))+' L'+tx+','+ty;
    g.style.display=z>1||Math.abs(x)>1||ty<sy?'none':'';
    for(const p of g.querySelectorAll('path'))p.setAttribute('d',d);
    const dot=g.lastChild;dot.setAttribute('cx',tx);dot.setAttribute('cy',ty);
  });
 }
 controls(){
  const el=this.node,points=new Map();let dist;
  const zoom=n=>{this.zoom=limit(n,.6,3.5);this.refresh()};
  const spread=()=>{let [a,b]=points.values();return Math.hypot(a[0]-b[0],a[1]-b[1])};
  el.addEventListener('wheel',e=>{if(e.ctrlKey)return;e.preventDefault();zoom(this.zoom*Math.exp(-limit(e.deltaY,-150,150)*.00185))},{passive:false});
  el.onpointerdown=e=>{
    if(e.target.closest('button'))return;
    el.setPointerCapture(e.pointerId);points.set(e.pointerId,[e.clientX,e.clientY]);
    if(points.size===2)dist=spread();
  };
  el.onpointermove=e=>{
    if(!points.has(e.pointerId))return;
    const [x,y]=points.get(e.pointerId);points.set(e.pointerId,[e.clientX,e.clientY]);
    if(points.size===2){const s=spread();if(dist)zoom(this.zoom*s/dist);dist=s;return}
    this.guided=false;this.az-=(e.clientX-x)*.008;this.el=limit(this.el+(e.clientY-y)*.006,.06,1.52);
    this.refresh();
  };
  el.onpointercancel=el.onlostpointercapture=el.onpointerup=e=>points.delete(e.pointerId);
  el.onkeydown=e=>{
   if(e.target!==el)return; if(e.key.startsWith('Arrow'))this.guided=false;
   if(e.key==='ArrowRight')this.az-=.13;else if(e.key==='ArrowLeft')this.az+=.13;
   else if(e.key==='ArrowUp')this.el=limit(this.el+.09,.06,1.52);
   else if(e.key==='ArrowDown')this.el=limit(this.el-.09,.06,1.52);
   else if(['+','='].includes(e.key))zoom(this.zoom*1.14);else if(e.key==='-')zoom(this.zoom/1.14);
   else if(e.key==='Home')this.reset();else return;
   e.preventDefault();this.refresh();
  };
 }
}
