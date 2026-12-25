// The PCB-only TDR reference plane is the transmitting ball. Path lengths are
// taken from the unscaled model centerline, including only active via barrels.
const probe={net:null,mode:null,t:null,locked:false,hit:null,paint:null};
const boardPaths=new WeakMap();
// Display only. The probe's temporal/spatial resolution is independent of this length.
const highlightRadiusMm=1;
const toMil=mm=>mm/.0254;
const distanceLabel=mm=>f(mm,1)+' mm / '+f(toMil(mm),0)+' mil';
function routeLength(n){
 if(boardPaths.has(n))return boardPaths.get(n);
 const edges=[],dist=[0];
 for(let i=1,via=0;i<n.points.length;i++){
  const a=n.points[i-1],b=n.points[i],za=D.center[a[2]-1],zb=D.center[b[2]-1];
  const start=last(dist),end=start+Math.hypot(b[0]-a[0],b[1]-a[1],zb-za);
  const tag=a[2]===b[2]?'L'+a[2]:'V'+(++via);
  if(end>start)edges.push({a,b,za,zb,start,end,tag});
  dist.push(end)
 }
 const length=last(dist),roundTrip=2*n.delayPs,speed=length/roundTrip;
 const model={length,roundTrip,speed,edges,dist,span:speed};
 boardPaths.set(n,model);return model
}
function locateOnBoard(n,mode,t){
 if(!n.points||!n.delayPs||!current().tdr?.boardOhm)return null;
 const {length,roundTrip,speed,edges}=routeLength(n);
 if(t===null||t<0||t>roundTrip)return null;
 const read=current().reverse,mm=t*speed,center=read?length-mm:mm;
 const near=clamp(mm-highlightRadiusMm,0,length),far=clamp(mm+highlightRadiusMm,0,length);
 const low=read?length-far:near,high=read?length-near:far;
 const segment=edges.find(e=>e.end>=center)||last(edges);
 return {mm,near,far,center,low,high,segment,tag:segment.tag,read}
}
function resetProbe(redraw=true){
 Object.assign(probe,{net:sel(),mode:state.m,t:null,locked:false,hit:null,paint:null});
 if(redraw&&queue.length){channels();draw3D()}
}
function paintProbeInfo(){
 const n=sel(),p=n.points&&n.delayPs&&current().tdr?.boardOhm?routeLength(n):null,read=current().reverse,source=read?n.b:n.a,target=read?n.a:n.b;
 const {hit,t,locked}=probe,valid=!!hit;
 $('traceMini').parentElement.classList.toggle('read',read);
 $('miniSource').textContent='发送  '+source;
 $('miniDest').textContent='接收  '+target;
 $('spotTag').hidden=$('blueKey').hidden=!valid;
 $('traceHead').classList.toggle('located',valid);
 $('tdr').setAttribute('aria-valuenow',String(t??0));
 $('tdr').setAttribute('aria-valuetext',t===null?'尚未选择反射时间':t+' ps'+(hit?' 约 '+distanceLabel(hit.mm)+' '+hit.tag:''));
 $('clearTrace').disabled=t===null;
 $('traceMini').parentElement.classList.toggle('selected',valid);
 $('locHelp').textContent=locked?'已锁定 · 再次单击解锁':'移动竖线定位 · 单击锁定';
 $('goTrace').title=valid?'在 03 查看蓝色估算区段':'查看 03 三维通路';
 if(valid){
  const tag=hit.tag.startsWith('V')?hit.tag+' 换层孔':hit.tag+' 走线';
  $('traceHead').textContent=t+' ps  ·  '+tag+'  ·  约 '+distanceLabel(hit.mm);
  $('traceRange').textContent=(current().tdr.multiDrop?'所选支路':'仅 PCB')+' · 蓝段距 '+source+' '+f(hit.near)+'–'+f(hit.far)+' mm';
  $('spotTag').textContent='TDR  '+t+' ps  ·  '+hit.tag+'  ·  距 '+source+' 约 '+distanceLabel(hit.mm)
 }else{
  $('traceHead').textContent=t===null?'按 PCB 端口时间估算位置':t+' ps  ·  '+(t<0?'入射前，未定位':'超出首次往返，未定位');
  $('traceRange').textContent=!p?'缺少 PCB 路径、板级曲线或传播延时，无法定位。':'可定位 0–'+f(p.roundTrip,1)+' ps  ·  板上路径 '+distanceLabel(p.length)
 }
}
let locatorFrame=0;
function setProbeTime(t){
 if(probe.t===t)return;
 probe.t=t;probe.hit=locateOnBoard(sel(),state.m,t);
 paintProbeInfo();
 if(!locatorFrame)locatorFrame=requestAnimationFrame(()=>{locatorFrame=0;if(queue.length)draw3D()})
}
function attachProbe(el,paint,fromEvent,tip){
 probe.paint=paint;
 const move=e=>{if(!probe.locked)paint(fromEvent(e),true)};
 el.onpointermove=el.onpointerdown=move;
 el.onpointerleave=el.onpointercancel=()=>{tip.hidden=true};
 el.onclick=e=>{
  if(probe.locked){probe.locked=false;move(e)}
  else{pause();move(e);probe.locked=true}
  paintProbeInfo()
 };
 el.onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','Enter',' ','Escape'].includes(e.key))return;
  e.preventDefault();e.stopPropagation();pause();
  if(e.key==='Escape'){resetProbe();return}
  if(e.key==='Enter'||e.key===' '){probe.locked=!probe.locked;paint(probe.t??0,true);paintProbeInfo();return}
  const delta=['ArrowLeft','ArrowDown'].includes(e.key)?-1:1;
  const times=current().tdr.timePs,idx=nearest(times,probe.t??0);
  paint(e.key==='Home'?0:e.key==='End'?last(times):times[clamp(idx+delta*(e.shiftKey?5:1),0,times.length-1)],true)
 };
 el.onblur=()=>{tip.hidden=true};
 paintProbeInfo();
 if(probe.t!==null)paint(probe.t,false)
}
$('clearTrace').onclick=()=>resetProbe();
$('goTrace').onclick=async()=>{
 if(fullscreenTarget()===$('reflection'))await full($('reflection'));
 if(probe.hit){probe.locked=true;paintProbeInfo();if(state.focus!==-1||state.zoom!==1||offset.some(x=>x))home()}
 jump('route')
};
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!e.defaultPrevented&&probe.t!==null&&!fullscreenTarget()&&!$('method').open&&!$('setRef').open&&!menuField)resetProbe()
});
function drawTraceBand(ctx,n,project,scale,mini){
 const hit=probe.hit;
 if(!hit||probe.net!==n||probe.mode!==state.m)return;
 const {edges}=routeLength(n);
 const at=(edge,d)=>{
  const {a,b,za,zb,start,end}=edge,u=clamp((d-start)/(end-start),0,1);
  return project([a[0]+u*(b[0]-a[0]),a[1]+u*(b[1]-a[1])],za+(zb-za)*u)
 };
 ctx.save();ctx.lineCap=ctx.lineJoin='round';ctx.setLineDash([]);
 const pieces=[];
 for(const e of edges){
  if(e.end<=hit.low||e.start>=hit.high)continue;
  const w=e.tag.startsWith('V')?Math.max(mini?5:8,.26*scale):Math.max(mini?3.4:4.5,((e.b[3]||0)*.0254)*scale);
  pieces.push([at(e,hit.low),at(e,hit.high),w])
 }
 for(const [color,extra] of [['#062d62',2.5],['#1479f7',1],['#46baff',-1.4]]){
   ctx.strokeStyle=color;
   for(const [a,b,w] of pieces){
    ctx.lineWidth=Math.max(1.3,w+extra);
    ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke()
   }
 }
 const p=at(hit.segment,hit.center);
 for(const [r,fill] of [[mini?7.5:11,'#38afff55'],[mini?4.6:6.5,'#f0fbff'],[mini?3.1:4.6,'#0375eb'],[1.6,'#d5f4ff']]){
  ctx.beginPath();ctx.arc(p[0],p[1],r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill()
 }
 ctx.restore();return p
}
