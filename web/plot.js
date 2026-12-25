function shadePackages(zones,X,t,b){
 const start=X(zones[0].hi),end=X(zones[1].lo);
 return `<rect class="pcbRegion" x="${start}" y="${t}" width="${end-start}" height="${b-t}" fill="#e8f3ff" pointer-events="none"/>`+zones.map((z,i)=>{
  const x=X(z.lo),w=X(z.hi)-x;
  return `<g class="icRegion" data-end="${i?'rx':'tx'}" data-device="${z.device}" data-start="${z.lo}" data-stop="${z.hi}" pointer-events="none"><rect x="${x}" y="${t}" width="${w}" height="${b-t}" fill="#ffe5ec"/><path d="M${x} ${t}h${w}" stroke="#d7829e" stroke-width="1.7"/></g>`
 }).join('')
}
function packageLabels(zones,X,l,r,t,label){
 const narrow=r-l<360;
 const captions=zones.map(z=>{
  const x=(X(z.lo)+X(z.hi))/2;
  const title=narrow?z.device+' '+z.role[0]:z.device+' · '+z.role+'端';
  return label(x,t-9,title,'#994563','middle',narrow?10.5:11.5)
 }).join('');
 return captions
}
// Convert only the first return referenced at the transmitting PCB ball.
function milAxis(n,X,l,r,line,label){
 const path=routeLength(n),length=toMil(path.length),zero=X(0),end=X(path.roundTrip);
 const pixels=end-zero,c='#077565',narrow=r-l<380;
 const step=[50,100,200,250,500,1000,2000,5000].find(d=>pixels*d/length>=(narrow?34:47));
 const ticks=pixels>35?[0]:[];
 if(step)for(let d=step;d<length;d+=step)if((length-d)*pixels/length>(narrow?31:40))ticks.push(d);
 ticks.push(length);
 let out=`<g class="milAxis" data-length="${length}" data-stop="${path.roundTrip}">`+line(zero,21,end,21,'#67b4a8',1);
 for(const d of ticks){
  const x=zero+pixels*d/length;
  out+=line(x,16,x,23,c,1)+label(x,12,f(d,0),c,'middle',narrow?10:11.5)
 }
 if(r-end>(narrow?66:170))out+=label(r,13,narrow?'PCB / mil':'距发送端焊球 · 仅 PCB / mil',c,'end',narrow?10:11.5);
 return out+'</g>'
}
function plot(id,opt){
 const el=$(id),w=Math.max(265,el.clientWidth),extra=opt.locate?24:0,h=clamp(w*.37,199,248)+extra,l=36,r=w-14,t=29+extra,b=h-33,X=x=>l+(r-l)*(x-opt.min)/(opt.max-opt.min),Y=y=>b-(b-t)*(y-opt.y0)/(opt.y1-opt.y0);
 const line=(x,y,u,v,col='#d9e3ea',sw=1,pattern='')=>`<path d="M${x},${y}L${u},${v}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-dasharray="${pattern}"/>`,
 label=(x,y,q,c='#506d82',anchor='middle',size=11)=>`<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${c}" font-size="${size}">${q}</text>`;
 let s=`<svg viewBox="0 0 ${w} ${h}" height="${h}" role="img" aria-label="${opt.title}"><defs><pattern id="gaps${id}" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M-1 1L1 -1M0 6L6 0M5 7L7 5" stroke="#cf9243" opacity=".65"/></pattern></defs>`;
 // Draw the frequency band behind the grid and the original S-parameter samples.
 if(opt.edge){
  const end=X(clamp(opt.edge.ghz,opt.min,opt.max));
  s+=`<rect class="edgeBand" x="${l}" y="${t}" width="${end-l}" height="${b-t}" fill="#ffb657" fill-opacity="0.24"/>`;
 }
 if(opt.icZones)s+=shadePackages(opt.icZones,X,t,b);
 opt.y.forEach(v=>{s+=line(l,Y(v),r,Y(v),v===opt.reference?'#79b7a5':'#dce7ec',.85,v===opt.reference?'4 3':'')+label(l-6,Y(v)+3.6,v,'#45647b','end')});
 s+=label(l-6,t-14,opt.unit,'#435d70','end')+label((l+r)/2,h-1,opt.xTitle);
 for(const x of opt.x){s+=line(X(x),t,X(x),b,'#d8e3eb',.65)+label(X(x),b+15,x)}
 if(opt.marks)for(let [v,lab] of opt.marks){s+=line(X(v),t,X(v),b,'#bf7840',1,'3 4')+label(X(v),t-9,lab,'#98510c')}
 if(opt.edge){
  const end=X(clamp(opt.edge.ghz,opt.min,opt.max)),center=(l+end)/2,amount=f(opt.edge.ghz,3)+' GHz';
  const badge=(y,txt,sz)=>label(center,y,txt,'#90400a','middle',sz).replace('<text ','<text style="paint-order:stroke;stroke:#ffedd7;stroke-width:3;stroke-linejoin:round" ');
  s+='<g class="edgeBoundary" font-weight="600">'+line(end,t,end,b,'#e68022',1.7);
  s+=end-l<95?'':end-l>152?badge(b-12,'估算带宽 ≈ '+amount,12):badge(b-26,'估算带宽',11)+badge(b-11,amount,11);
  s+='</g>'
 }
 for(const c of opt.lines||[]){
   const d=c.q.map((u,i)=>(i?'L':'M')+f(X(opt.axis[i]),2)+' '+f(Y(u),2)).join('');
   s+=`<path d="${d}" fill="none" stroke="${c.color}" stroke-dasharray="${c.dash||'none'}" stroke-width="${c.w||2}" opacity="${c.alpha||1}" stroke-linejoin="round" stroke-linecap="round"/>`
 }
 if(opt.custom)s+=opt.custom({X,Y,t,b,l,r,line,label});
 s+=`<g class="pointer" visibility="hidden"><line y1="${t}" y2="${b}" stroke="#1b485c" stroke-width="1" stroke-dasharray="3 2"/><circle r="4" fill="#096e7e" stroke="white" stroke-width="1.7"/></g></svg>`;
 el.innerHTML=s+'<div hidden class="tip"></div>';
 let tip=el.querySelector('.tip'),pt=el.querySelector('.pointer');
 const guide=pt.querySelector('line'),dot=pt.querySelector('circle');
 let pcbDot,axisDot;
 if(id==='tdr'){
  pcbDot=dot.cloneNode();pcbDot.setAttribute('fill','#008472');pcbDot.setAttribute('r','4.6');pt.appendChild(pcbDot);
  axisDot=pcbDot.cloneNode();axisDot.setAttribute('cy','21');axisDot.setAttribute('r','3.7');pt.appendChild(axisDot)
 }
 const paint=(val,show=true)=>{
  let [num,y,txt,boardY]=opt.hover(val);
  pt.setAttribute('visibility','visible');pt.setAttribute('transform','translate('+X(num)+',0)');
  dot.setAttribute('cy',y===null?t:Y(y));dot.style.display=y===null?'none':'';
  if(pcbDot){
   pcbDot.style.display=boardY==null?'none':'';if(boardY!=null)pcbDot.setAttribute('cy',Y(boardY));
   guide.setAttribute('stroke','#146bb2');
   setProbeTime(num);
   const hit=probe.hit;
   axisDot.setAttribute('visibility',hit?'inherit':'hidden');
   txt+=hit?`<br><span class="tipZone">${hit.tag} · 距发送端约 ${distanceLabel(hit.mm)}</span>`:`<br><span class="tipZone">${num<0?'入射前 · 可能有带限前响应':!opt.locate?'暂无位置映射':num>(opt.icZones?.[1].hi??2*sel().delayPs)?'首次往返后 · 可能有多次反射':'PCB 超出首次往返'}</span>`
  }
  tip.hidden=!show;if(!show)return;
  tip.innerHTML=txt;
  tip.style.left=clamp((X(num)>w*.56?X(num)-tip.offsetWidth-12:X(num)+12),0,Math.max(0,w-tip.offsetWidth))+'px';
  tip.style.top=(y===null||Y(y)>(t+b)/2?t+8:Math.max(t,b-tip.offsetHeight-5))+'px'
 };
 const fromEvent=e=>{
  const box=pt.ownerSVGElement.getBoundingClientRect();
  const x=(e.clientX-box.left)*w/box.width;
  return opt.min+(opt.max-opt.min)*clamp((x-l)/(r-l),0,1)
 };
 if(id==='tdr')attachProbe(el,paint,fromEvent,tip);
 else{
  el.onpointermove=el.onpointerdown=e=>paint(fromEvent(e));
  el.onpointerleave=()=>{tip.hidden=true;pt.setAttribute('visibility','hidden')}
 }
}
