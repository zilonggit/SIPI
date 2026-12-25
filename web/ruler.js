// Exact data rectangle in the original 880 x 386 EyeDensity PNG.
// The overlay uses the same contain/meet transform, including letterboxing.
function bindEyeRuler(row){
 const surface=$('eyeSurface'),chart=$('eyeMarks'),img=surface.querySelector('img');
 const x0=74.5,x1=849.5,y0=32.5,y1=331.5;
 const period=row.uiPs, top=row.maxMv, bottom=row.minMv, vref=row.vrefMv;
 const xt=1.5*period/(x1-x0),yv=(top-bottom)/(y1-y0);
 const ref={x:x0+Math.round((row.phasePs/period/1.5+.5)*(x1-x0)),y:y0+Math.round((top-vref)/yv),ps:row.phasePs,mv:vref};
 let a=null,b=null,live=null,down=null;
 const sign=(x,k=1)=>Math.abs(x)<.5*Math.pow(10,-k)?f(0,k):(x>0?'+':'−')+f(Math.abs(x),k);
 function position(e){
  const box=img.getBoundingClientRect(),scale=Math.min(box.width/880,box.height/386);
  if(!scale)return;
  const xr=(e.clientX-box.left-box.width/2)/scale+440,yr=(e.clientY-box.top-box.height/2)/scale+193;
  if(xr<x0-1||yr<y0-1||xr>x1+1||yr>y1+1)return;
  const x=clamp(xr,x0,x1),y=clamp(yr,y0,y1);
  return {x,y,ps:Math.abs(x-ref.x)<.55?ref.ps:((x-x0)/(x1-x0)-.5)*1.5*period,mv:Math.abs(y-ref.y)<.55?ref.mv:top-(y-y0)*yv}
 }
 function marker(p,name){
  const dx=p.x>x1-32?-22:9,dy=p.y<y0+25?20:-9;
  return `<g transform="translate(${p.x},${p.y})"><circle r="4.8" fill="#1469d9" stroke="#fff" stroke-width="1.6"/><text x="${dx}" y="${dy}" fill="#e1f5ff" font-size="16" font-weight="700" paint-order="stroke" stroke="#07305f" stroke-width="4">${name}</text></g>`
 }
 function draw(){
  const p=live||b||a,base=a||ref,point=b||live;
  let s='';
  if(a&&point){
   s+=`<path d="M${a.x} ${a.y} H${point.x} V${point.y}" stroke="#b5dcff" stroke-width="1.3" stroke-dasharray="4 4" fill="none"/>`
  }
  if(p){
   const lines=`M${x0} ${p.y}H${x1}M${p.x} ${y0}V${y1}`;
   s+=`<g class="liveCross" fill="none" pointer-events="none"><path d="${lines}" vector-effect="non-scaling-stroke" stroke="#071c3c" stroke-opacity=".66" stroke-width="3"/><path d="${lines}" vector-effect="non-scaling-stroke" stroke="#2ba8ff" stroke-width="1.7"/><circle cx="${p.x}" cy="${p.y}" r="5" stroke="#d6f1ff" stroke-width="1.5"/></g>`
  }
  chart.innerHTML=s+(a?marker(a,'A'):'')+(b?marker(b,'B'):'');
  $('eyeAction').textContent=b?'A → B 已锁定 · 单击重选':a?'基准 A · 单击固定 B':'橙色交点为基准 · 单击选 A';
  $('eyeXY').textContent=p?'X '+sign(p.ps)+' ps　Y '+f(p.mv)+' mV':'移动蓝色十字读数';
  const dx=point?point.ps-base.ps:0,dy=point?point.mv-base.mv:0;
  $('eyeDX').textContent=point?sign(dx)+' ps':'— ps';
  $('eyeUI').textContent=point?sign(dx/period,3)+' UI':'— UI';
  $('eyeDY').textContent=point?sign(dy)+' mV':'— mV';
  $('eyeReset').disabled=!a&&!live;
  $('eyeDelta').dataset.basis=b?'AB':a?'A':'reference'
 }
 function clear(){a=b=live=null;draw()}
 surface.onpointermove=e=>{if(state.running)return;const p=position(e);if(p){live=p;draw()}};
 surface.onpointerdown=e=>{down=position(e)};
 surface.onclick=e=>{
  let p=position(e);if(!p)return;
  if(down&&Math.hypot(down.x-p.x,down.y-p.y)<4)p=down;
  down=null;
  pause();live=p;
  if(a&&!b)b=p;else{a=p;b=null}
  draw()
 };
 surface.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();clear()}};
 $('eyeReset').onclick=clear;
 draw()
}
