const scene=$('space');
let yaw=0,pitch=.63,offset=[0,0],pending=null;
const v2=(q,a)=>q.map((x,i)=>x-a[i]);
function home(update=true,view='iso',via=-1){
 const n=sel();if(!n?.points)return;const w=n.points;const delta=v2(last(w),w[0]);
 state.focus=via;state.view=view;state.zoom=1;offset=[0,0];
 yaw=view==='top'?0:-Math.atan2(delta[1],delta[0])+(view==='side'?0:-.205);pitch=view==='side'?.023:view==='top'?Math.PI/2:.65;
 if(view==='iso'){
  const cluster=via<0?n.via:[n.via[via]];
  function readability(angle){
   const co=Math.cos(angle),si=Math.sin(angle);let score=0;
   for (const v of cluster){
     const positions=[v.p,...v.near.map(r=>r.xy)].map(q=>q[0]*co-q[1]*si);
     const gaps=positions.flatMap((v,i)=>positions.slice(i+1).map(p=>Math.abs(p-v)));
     score+=Math.min(1,Math.min(...gaps))*1.6+gaps.reduce((a,x)=>a+Math.min(.65,x),0)*.18;
   }
   return score
  }
  if(via<0){
   const angles=[-.21,-.29,-.37,.22,.32,.13,-.12,-.43,.4];
   const theta=-Math.atan2(delta[1],delta[0]);
   yaw=theta+maxBy(angles,q=>readability(theta+q)-Math.abs(q+.2)*.42)
  }else{
   pitch=.90;
   yaw=maxBy(Array.from({length:90},(_,i)=>i*Math.PI/45),q=>readability(q)-.18*Math.abs(Math.sin(q-yaw)))
  }
 }
 if(update){viaUI();draw3D()}
}
function viaUI(){
 let n=sel();
 $('viaEnds').innerHTML=n.via.map((v,i)=>{
  const middle=n.via.length===1||i>0&&i<n.via.length-1;
  let k=2*i+1,pts=[...v.near.map((r,j)=>({pt:r.xy,id:'G'+(k+j)+(r.ref?'*':''),c:'#008977'})),{pt:n.points[i?n.points.length-1:0],id:i?'B':'A',c:'#397bb0'}];
  if(middle)pts.pop();
  let scale=38/Math.max(.01,...pts.map(q=>Math.hypot(...v2(q.pt,v.p).slice(0,2))));
  let svg=`<svg viewBox="0 0 158 116" aria-hidden="true"><circle cx="79" cy="58" r="38" stroke="#d4e4ec" fill="none" stroke-dasharray="3 3"/><path d="M18 58H140M79 10V106" stroke="#dfebef"/>`;
  const collide=[];
  for(const [j,q] of pts.entries()){
   let [dx,dy]=v2(q.pt,v.p),x=79+scale*dx,y=58-scale*dy;
   svg+=`<line x1="79" y1="58" x2="${x}" y2="${y}" stroke="${q.c}" stroke-width="${j===2?3:1.4}" stroke-dasharray="${j===2?'none':'3 3'}"/><circle cx="${x}" cy="${y}" r="5" stroke="${q.c}" stroke-width="2.6" fill="#fff"/>`;
   let tx=clamp(x+(dx<0?-17:17),14,144),ty=clamp(y+(dy>0?-6:11),11,112);
   if(collide.some(p=>Math.hypot(p[0]-tx,(p[1]-ty)*1.8)<23))ty=clamp(ty+(dy>0?17:-17),10,112);
   collide.push([tx,ty]);
   svg+=`<text x="${tx}" y="${ty}" font-size="11" font-weight="700" text-anchor="middle" fill="${q.c}" stroke="#f7fafc" stroke-width="3" paint-order="stroke">${q.id}</text>`
  }
  svg+='<circle cx="79" cy="58" r="6" stroke="#dc881f" stroke-width="3" fill="#673e18"/></svg>';
  return `<button data-focus="${i}" class="viaMap ${state.focus===i?'on':''}"><b>V${i+1}　${middle?'L'+v.layers.join(' → L'):i?n.b:n.a}</b>${svg}<small>${state.focus===i?'返回全景':'放大此端 ↗'}</small></button>`
 }).join('');
 $('viaRead').innerHTML=n.via.map((v,i)=>`<div class="gline"><button data-focus="${i}">V${i+1} →</button>${v.near.map((p,j)=>`<span class="gcol">G${i*2+j+1}${p.ref?'*':''}　${f(p.mm,3)}</span>`).join('')}</div>`).join('')
}
$('viaRead').onclick=$('viaEnds').onclick=e=>{let el=e.target.closest('[data-focus]');if(el){let i=+el.dataset.focus;home(true,'iso',state.focus===i?-1:i)}};
$('orient').onclick=e=>{if(e.target.dataset.view)home(true,e.target.dataset.view,state.focus)};
$('home3d').onclick=()=>home();scene.ondblclick=()=>home();$('big3d').onclick=()=>full($('view3d'));
function zoom(x){state.zoom=clamp(x*state.zoom,.55,12);draw3D()}
$('zoomIn').onclick=()=>zoom(1.32);$('zoomOut').onclick=()=>zoom(1/1.32);
['showG','planes','others','zscale'].forEach(id=>$(id).onchange=()=>draw3D());
scene.addEventListener('wheel',e=>{
 if(!e.altKey&&fullscreenTarget()!==$('view3d'))return;
 e.preventDefault();zoom(Math.exp(-clamp(e.deltaY,-150,150)*.002))
},{passive:false});
scene.onpointerdown=e=>{scene.setPointerCapture(e.pointerId);pending=[e.clientX,e.clientY,e.shiftKey||e.button===2]};
scene.onpointermove=e=>{
 if(!pending)return;let [x,y,pan]=pending,u=e.clientX-x,v=e.clientY-y;
 if(pan)offset=[offset[0]+u,offset[1]+v];else{yaw-=u*.008;pitch=clamp(pitch+v*.007,.018,Math.PI/2);state.view='orbit'}
 pending=[e.clientX,e.clientY,pan];draw3D()
};
scene.onpointerup=scene.onpointercancel=scene.onlostpointercapture=()=>pending=null;scene.oncontextmenu=e=>e.preventDefault();
function draw3D(){
 if(!queue.length||!sel()?.points)return;
 drawBoard(scene,false);drawBoard($('traceMini'),true)
}
function drawBoard(canvas,mini){
 const n=sel(),pts=n.points,c=canvas.getContext('2d'),W=canvas.clientWidth,H=canvas.clientHeight;
 if(!W||!H)return;
 const dpr=Math.min(3,devicePixelRatio||1);if(canvas.width!==Math.floor(W*dpr)||canvas.height!==Math.floor(H*dpr)){
  canvas.width=W*dpr;canvas.height=H*dpr
 }else{c.resetTransform();c.clearRect(0,0,canvas.width,canvas.height)}
 c.setTransform(dpr,0,0,dpr,0,0);c.lineJoin='round';c.lineCap='round';
 const delta=v2(last(pts),pts[0]),theta=mini?-Math.atan2(delta[1],delta[0])-.18:yaw;
 const z=mini?2:+$('zscale').value,full=mini||state.focus===-1,sina=Math.sin(theta),cosa=Math.cos(theta),sp=Math.sin(mini?.65:pitch),cp=Math.cos(mini?.65:pitch);
 const depth=q=>D.center[q[2]-1],zt=D.center[0],zb=last(D.center);
 let basis=full?pts.concat(n.via.flatMap(v=>v.near.map(b=>b.xy))):[n.via[state.focus].p,...n.via[state.focus].near.map(a=>a.xy),state.focus===0?pts[0]:state.focus===n.via.length-1?last(pts):n.via[state.focus].p];
 const [ox,oy]=[0,1].map(i=>(Math.min(...basis.map(q=>q[i]))+Math.max(...basis.map(q=>q[i])))/2);
 function coord(p,h){let a=p[0]-ox,b=p[1]-oy,u=cosa*a-sina*b,v=sina*a+cosa*b;return [u,-sp*v+cp*z*(h-(zt+zb)/2),-cp*v-sp*z*(h-(zt+zb)/2)]}
 const rr=basis.flatMap(p=>[coord(p,zt),coord(p,zb)]);
 const [x0,y0]=[0,1].map(i=>Math.min(...rr.map(q=>q[i]))),[x1,y1]=[0,1].map(i=>Math.max(...rr.map(q=>q[i])));
 const plotW=mini?W-40:W-(W<550?87:143),plotH=mini?H-39:H-(full?(W<550?134:164):119);
 const k=Math.min(plotW/(x1-x0+(full?1:1.5)),plotH/(y1-y0+(full?.5:.52)))*(mini?1:state.zoom);
 const sx=W/2-(mini?0:10)-(x0+x1)*k/2+(mini?0:offset[0]),sy=H/2+(mini?5:13)-(y0+y1)*k/2+(mini?0:offset[1]);
 function proj(p,h){let [x,y,d]=coord(p,h);return [sx+x*k,sy+y*k,d]}
 const point=p=>proj(p,depth(p));
 const line=(a,b,cl,t=1,dash=[])=>{c.strokeStyle=cl;c.lineWidth=t;c.setLineDash(dash);c.beginPath();c.moveTo(...a.slice(0,2));c.lineTo(...b.slice(0,2));c.stroke();c.setLineDash([])};
 const shape=(ps,color,border=null)=>{c.beginPath();for(let p of ps)c.lineTo(p[0],p[1]);c.closePath();c.fillStyle=color;c.fill();if(border){c.strokeStyle=border;c.lineWidth=.8;c.stroke()}};
 function ring(p,rad,color){c.beginPath();c.ellipse(p[0],p[1],rad,Math.max(.8,rad*sp),0,0,Math.PI*2);c.fillStyle=color;c.fill()}
 function via(p,a,b,r,col,cap=true){
  const hi=proj(p,a),lo=proj(p,b),x=hi[0],grad=c.createLinearGradient(x-r,0,x+r,0);
  [0,.26,.47,.74,1].forEach((t,i)=>grad.addColorStop(t,col[i]));
  ring(lo,r*1.14,col[0]);ring(lo,r,grad);
  c.fillStyle=grad;c.fillRect(x-r,hi[1],r*2,lo[1]-hi[1]);
  ring(hi,r*1.08,col[3]);
  if(cap){ring(hi,1.45*r,col[1]);ring(hi,1.25*r,col[3]);ring(hi,.71*r,'#071725')}
 }
 const green=['#086555','#14c39b','#a5fde0','#30e6b5','#056453'],gold=['#8b4a13','#f5a12b','#fff4bd','#ffb846','#8d4914'],red=['#894233','#ed735a','#ffbc96','#ff8470','#82392e'];
 if(!mini)mark('orient','view',state.view);
 if(!mini)$('scaleText').textContent=(full?'全通路':'V'+(state.focus+1)+' 局部')+' · Z ×'+z+' · '+f(state.zoom,1)+'×';
 c.save();c.beginPath();c.rect(0,full?0:57,W,full?H:H-99);c.clip();
 let expand=full?Math.min(3.7,n.len/13):1.1;
 const start=basis[0],end=full?last(pts):basis[1]||basis[0],ang=-Math.atan2(end[1]-start[1],end[0]-start[0]),cs=Math.cos(ang),sn=Math.sin(ang);
 const uv=basis.map(([x,y])=>[(x-ox)*cs-(y-oy)*sn,(x-ox)*sn+(y-oy)*cs]);
 let [[u0,u1],[v0,v1]]=[0,1].map(i=>[Math.min(...uv.map(q=>q[i]))-expand,Math.max(...uv.map(q=>q[i]))+expand]);
 const plane=(u,v,h)=>proj([u*cs+v*sn+ox,-u*sn+v*cs+oy],h);
 const poly=h=>[[u0,v0],[u1,v0],[u1,v1],[u0,v1]].map(p=>plane(...p,h));
 if(!mini&&$('planes').checked){
  const top=poly(zt),bot=poly(zb);
  shape(bot,'#21566c55','#4876869c');
  for(let i=0;i<4;i++){
    let q=(i+1)%4;shape([top[i],top[q],bot[q],bot[i]],'#46738a18','#447d9755')
  }
  const B=full?5:1;
  for(let u=u0;u<u1;u+=B)line(plane(u,v0,zb),plane(u,v1,zb),'#699ab044',.6);
  for(let v=v0;v<v1;v+=B)line(plane(u0,v,zb),plane(u1,v,zb),'#699ab044',.6);
  for(let i of D.stack.planes)shape(poly(D.center[i-1]),'#42947b14','#63bca266');
  for(let l of D.stack.planes){
    let points=poly(D.center[l-1]);let near=points.map((t,i)=>(t[2]+points[(i+1)%4][2])/2);
    near.forEach((v,i)=>{if(v>0)line(points[i],points[(i+1)%4],'#71aeb055',.6)})
  }
  shape(top,'#73adc908','#7da8b36e')
 }
 const segs=(obj,ghost)=>{
   for(let i=1;i<obj.points.length;i++){
     const a=obj.points[i-1],b=obj.points[i];
     if(a[2]!==b[2])continue;
     let p=point(a),q=point(b);
     let w=((b[3]||0)*.0254)*k;
     if(ghost){line(p,q,'#7faec953',Math.max(w*.7,1));continue}
     w=Math.max(mini?2.3:3.2,w);
     line([p[0],p[1]+1.6],[q[0],q[1]+1.6],'#57290dbf',w+1.2);line(p,q,'#f28c16',w+.6);line(p,q,'#ffc350',w*.79);line(p,q,'#ffe6a3',w*.21)
   }
 };
 if(!mini&&$('others').checked)for(const p of Object.values(D.paths))if(p!==n&&p.points&&p.side===n.side&&p.group===n.group&&p.kind===n.kind)segs(p,true);
 const radius=Math.max(mini?2.4:3.8,k*.13);
 let labels=[];
 if(!mini&&$('showG').checked){
   for(const [j,v] of n.via.entries()){
     let gr=v.near.slice();
     gr.forEach((b,i)=>{
       via(b.xy,zt,zb,radius*.93,green);
       const p=proj(b.xy,zt);line(proj(v.p,zt),p,'#78ebcb99',1,[3,3]);
       labels.push([p,i<2?'G'+(j*2+i+1)+(b.ref?'*':''):'REF*','#71f1ce',j,i])
     })
   }
 }
 const depths=v=>v.layers.map(i=>D.center[i-1]).sort((a,b)=>a-b);
 for(const v of n.via){const [top,bot]=depths(v);if(v.span){const [from,to]=v.span.map(l=>D.center[l-1]);if(top>from)via(v.p,from,top,radius,red,false);if(bot<to)via(v.p,bot,to,radius,red,false);}ring(proj(v.p,bot),1.45*radius,'#ff9d40')}
 segs(n,false);
 n.via.forEach((v,j)=>{
   const [top,bot]=depths(v);via(v.p,top,bot,radius,gold);
   if(n.via.length===1||j&&j<n.via.length-1){labels.unshift([proj(v.p,top),'V'+(j+1)+' · L'+v.layers.join('/L'),'#ffcd74',j,-1]);return}
   let q=j?last(pts):pts[0],p=point(q),rad=Math.max(mini?3:4.2,k*.2);
   ring([p[0],p[1]+1.2],rad,'#8c581e');ring(p,rad,'#ffe2a0');ring(p,rad*.74,'#f6b641');
   labels.unshift([proj(v.p,depth(q)),'V'+(j+1)+' · '+(j?n.b:n.a),'#ffcd74',j,-1])
 });
 const activePoint=drawTraceBand(c,n,proj,k,mini);
 c.restore();
 if(mini)return;
 const boxes=[[0,0,W,W<500?73:54],[W-59,62,W,H>380?222:208],[0,H-35,W,H]];
 if(activePoint)boxes.push([activePoint[0]-10,activePoint[1]-10,activePoint[0]+10,activePoint[1]+10]);
 function label([p,s,col,j,i]){
  if(p[0]<0||p[0]>W||p[1]<0||p[1]>H||!full&&j!==state.focus)return;
  c.font='600 '+(W<500?10.5:12)+'px Segoe UI, Microsoft YaHei';
  const w=c.measureText(s).width+14,h=22;let picked,score=1e6;
  const side=p[0]<W/2?1:-1;
  for(let d of [26,48,70,96])for(let q of [[side,-1],[-side,-1],[side,1],[-side,1],[0,-1],[0,1],[side,0],[-side,0]]){
   let x=clamp(p[0]+q[0]*(w/2+d*.7)-w/2,6,W-w-6),y=clamp(p[1]+q[1]*(h/2+d)-h/2,53,H-56);
   if(boxes.some(a=>x+w+4>a[0]&&x<a[2]+4&&y+h+3>a[1]&&y<a[3]+3))continue;
   let cost=Math.hypot(x+w/2-p[0],y+h/2-p[1])+(i===-1&&q[1]!==-1?36:0)+(i!==-1&&q[1]===-1?14:0)+d*.3;
   if(labels.some(([b])=>b[0]>x-7&&b[0]<x+w+7&&b[1]>y-7&&b[1]<y+h+7))cost+=180;
   if(cost<score){score=cost;picked=[x,y]}
  }
  if(!picked)return;
  let [x,y]=picked;boxes.push([x,y,x+w,y+h]);
  line(p,[clamp(p[0],x+3,x+w-3),clamp(p[1],y+1,y+h-1)],col+'bd',.95);
  c.beginPath();c.roundRect(x,y,w,h,4);c.fillStyle='#0a1b2cef';c.fill();c.strokeStyle=col+'99';c.lineWidth=.8;c.stroke();
  c.fillStyle=col;c.fillText(s,x+7,y+15)
 }
 labels.forEach(label);
 if(W>460&&H>305){
  let o=[39,H-74];for(const [s,q,col] of [['X',[cosa,-sina*sp],'#fa9977'],['Y',[-sina,-cosa*sp],'#6ce5b5'],['Z',[0,-cp],'#8cbdff']]){
    if(Math.hypot(...q)<.19)continue;
    line(o,[o[0]+q[0]*23,o[1]+q[1]*23],col,1.6);c.fillStyle=col;c.font='bold 10px Segoe UI';c.fillText(s,o[0]+q[0]*30-3,o[1]+q[1]*30+3)
  }
 }
}
