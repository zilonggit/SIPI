// Absolute, pre-alignment differential crossings. Never infer timing from a centered eye.
const crossOf=r=>D.eyes[r?.eye]?.crossing;
const crossLimits=new Map();
const crossBase=new Map(singles.filter(r=>r.c.drive==='multi').map(r=>[driveKey(r,r.case),r]));
function updateCrossRef(r){
 $('crossRef').hidden=!crossOf(r);
 $('crossLimit').value=crossLimits.get(r.kind)??''
}
$('crossLimit').oninput=()=>{
 const el=$('crossLimit'),r=current();
 if(!r||!crossOf(r))return;
 if(el.value!==''&&el.validity.valid)crossLimits.set(r.kind,el.valueAsNumber);
 else crossLimits.delete(r.kind);
 pause();
 for(const panel of $('deck').querySelectorAll('.crossPanel')){
  panel.replaceWith(crossPanel(byId.get(panel.dataset.row)))
 }
};
const crossTick=v=>Math.max(1,Math.ceil(v/(v>5?2:1))*(v>5?2:1));
const crossSigned=t=>Math.abs(t)<.005?'0.00':(t>0?'+':'−')+f(Math.abs(t),2);
function crossPanel(r){
 const d=crossOf(r),t=d.offsetPs,n=t.length,early=t.indexOf(Math.min(...t)),late=t.indexOf(Math.max(...t)),pp=t[late]-t[early];
 const stat=pp<.000001;
 const ref=crossLimits.get(r.kind),limited=Number.isFinite(ref),fail=i=>limited&&Math.abs(t[i])>ref;
 const count=t.filter((v,i)=>fail(i)).length;
 const base=r.c.soloOf?crossBase.get(driveKey(r,r.c.soloOf)):r;
 const alt=base&&(r===base?soloFor(base):base),b=crossOf(alt);
 const both=b&&b.ref===d.ref&&b.edges===d.edges?[d,b]:[d];
 const span=crossTick(Math.max(...both.flatMap(s=>s.offsetPs.map(Math.abs)))*1.5);
 const edges={rise:'上升沿',fall:'下降沿',both:'双沿'}[d.edges];
 const panel=document.createElement('div');panel.className='crossPanel';
 panel.dataset.row=r.id;panel.dataset.count=n;panel.dataset.exceed=limited?count:'';
 const fmt=i=>'#'+(i+1)+'　'+crossSigned(t[i])+' ps';
 const chip=limited?(count?'超参考 '+count+' / '+n:'参考内 '+n+' / '+n):'未设限 · 仅观察';
 panel.innerHTML='<div class="crossHead"><b>P−N 过零放大</b><span>'+edges+' · '+n+' 次</span><b>峰峰值 '+f(pp,2)+' ps</b></div>'+
 '<div class="crossExtrema">'+(stat?'<span>全部重合　'+crossSigned(t[early])+' ps</span>':'<span>最早 '+fmt(early)+'</span><span>最晚 '+fmt(late)+'</span>')+'</div>'+
 '<canvas width="1120" height="490" tabindex="0" role="img" aria-label="上方过零波形和下方各次偏差，移动鼠标检查单次边沿，左右键逐个查看"></canvas>'+
 '<div class="crossBottom"><span class="crossInfo"></span><span class="crossState '+(limited?(count?'over':'within'):'')+'">'+chip+'</span></div>';
 const canvas=panel.querySelector('canvas'),info=panel.querySelector('.crossInfo');
 if(limited)for(const [j,v] of panel.querySelectorAll('.crossExtrema span').entries())v.style.color=fail(j?late:early)?'#ff8b82':'#57dfc8';
 // The same receiver uses identical scales for single-pair and simultaneous runs.
 const slope=Math.max(...both.flatMap(s=>s.mv.map((v,i)=>{
  const j=clamp(Math.floor((s.offsetPs[i]-s.startPs[i])/s.stepPs),0,v.length-2);
  return Math.abs(v[j+1]-v[j])/s.stepPs
 })));
 const height=Math.max(5,Math.ceil(span*slope*.82/5)*5);
 const X=v=>48+(v/span+1)*246,Y=v=>69-v/height*52,Q=i=>48+492*i/(n-1),Z=v=>194-v/span*32;
 const blue='#67c6ff',gold='#ffbd59',aqua='#4be1c5',red='#ff776f',gray='#a7c0d5';
 const accent=i=>fail(i)?red:stat?aqua:i===early?blue:i===late?gold:aqua;
 const step=d.stepPs;
 const layer=document.createElement('canvas');layer.width=canvas.width;layer.height=canvas.height;
 let c=layer.getContext('2d');c.scale(2,2);
 const line=(a,b,x,y,color,w=1,dash=[])=>{
  c.strokeStyle=color;c.lineWidth=w;c.setLineDash(dash);c.beginPath();c.moveTo(a,b);c.lineTo(x,y);c.stroke();c.setLineDash([])
 };
 const label=(x,y,s,align='center',color=gray)=>{
  c.fillStyle=color;c.font='13px Segoe UI, Microsoft YaHei';c.textAlign=align;c.fillText(s,x,y)
 };
 const dot=(x,y,radius,color,ring=false)=>{
  c.beginPath();c.arc(x,y,radius,0,Math.PI*2);c.fillStyle=color;c.fill();
  if(ring){c.strokeStyle='#f2faff';c.lineWidth=1.5;c.stroke()}
 };
 function curve(i,color,w){
  c.save();c.beginPath();c.rect(48,17,492,104);c.clip();c.strokeStyle=color;c.lineWidth=w;c.beginPath();
  d.mv[i].forEach((v,j)=>c.lineTo(X(d.startPs[i]+j*step),Y(v)));c.stroke();c.restore()
 }
 c.fillStyle='#081726';c.fillRect(48,17,492,104);c.fillRect(48,162,492,64);
 if(limited){
  const v=Math.min(ref,span);c.fillStyle='#16443f';
  c.fillRect(X(-v),17,X(v)-X(-v),104);c.fillRect(48,Z(v),492,Z(-v)-Z(v));
  c.fillStyle='#482636';c.fillRect(48,17,X(-v)-48,104);c.fillRect(X(v),17,540-X(v),104);
  c.fillRect(48,162,492,Z(v)-162);c.fillRect(48,Z(-v),492,226-Z(-v))
 }
 for(const v of [-1,-.5,0,.5,1]){
  line(X(v*span),17,X(v*span),121,'#264055');
  label(X(v*span),136,String(v*span));
  line(Q((n-1)*(v+1)/2),162,Q((n-1)*(v+1)/2),226,'#243c51')
 }
 for(const v of [-1,0,1]){
  line(48,Y(v*height),540,Y(v*height),v?'#2c465c':'#88a4bc',1,v?[]:[4,3]);
  label(40,Y(v*height)+4,String(v*height),'right');
  line(48,Z(v*span),540,Z(v*span),v?'#2c465c':'#839cb3',1,v?[]:[4,3]);
  label(40,Z(v*span)+4,String(v*span),'right')
 }
 label(40,11,'mV','right');label(48,11,'过零偏差 / ps','left');label(540,11,'0 ps = '+d.ref,'right','#d4deed');
 label(40,155,'ps','right');label(48,155,'每次过零偏差','left');
 label(540,155,limited?'初筛 ±'+ref+' ps':stat?'各次过零重合':'蓝色最早 · 橙色最晚','right');
 for(let k=0;k<=4;k++){
  const j=Math.max(0,Math.round(k*n/4)-1);label(Q(j),242,String(j+1))
 }
 for(let i=0;i<n;i++)curve(i,fail(i)?'rgba(255,117,107,.19)':'rgba(72,222,195,.14)',1.1);
 for(const i of new Set([early,late]))curve(i,accent(i),2.2);
 line(X(0),17,X(0),121,'#e3f2ff',1.4,[5,3]);
 for(let i=0;i<n;i++)dot(Q(i),Z(t[i]),1.9,fail(i)?red:aqua);
 for(const i of new Set([early,late])){
  dot(X(t[i]),Y(0),4,accent(i),true);dot(Q(i),Z(t[i]),4,accent(i),true)
 }
 c=canvas.getContext('2d');c.scale(2,2);
 let index=-1,fixed=false;
 function pick(i){
  index=i;c.drawImage(layer,0,0,560,245);
  if(i<0){info.textContent='移动查看单次 · 单击锁定';return}
  const v=d.mv[i],j=clamp(Math.floor((t[i]-d.startPs[i])/step),0,v.length-2);
  const color=fail(i)?red:'#fff';
  curve(i,color,2.4);line(Q(i),162,Q(i),226,'#fff',1,[3,3]);
  dot(Q(i),Z(t[i]),4.2,color,true);dot(X(t[i]),69,4.2,color,true);
  info.textContent=(fixed?'锁定 ':'')+'#'+(i+1)+(v[j+1]>v[j]?' ↑ ':' ↓ ')+crossSigned(t[i])+' ps'+(limited?(fail(i)?' · 超参考':' · 参考内'):'')
 }
 const fromPointer=e=>{
  const rect=canvas.getBoundingClientRect(),x=(e.clientX-rect.left)*560/rect.width,y=(e.clientY-rect.top)*245/rect.height;
  if(y>=145)return clamp(Math.round((x-48)/492*(n-1)),0,n-1);
  return t.reduce((best,v,i)=>Math.abs(X(v)-x)<Math.abs(X(t[best])-x)?i:best,0)
 };
 canvas.onpointermove=e=>{if(!fixed)pick(fromPointer(e))};
 canvas.onpointerleave=()=>{if(!fixed)pick(-1)};
 canvas.onclick=e=>{fixed=!fixed;pick(fromPointer(e))};
 canvas.onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight','Escape'].includes(e.key))return;
  e.preventDefault();e.stopPropagation();fixed=e.key!=='Escape';
  pick(fixed?clamp(index+(e.key==='ArrowRight'?1:-1),0,n-1):-1)
 };
 pick(-1);return panel
}
