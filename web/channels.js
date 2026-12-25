function nearest(a,x){
 let lo=0,hi=a.length-1;
 while(hi>lo+1){const mid=(hi+lo)>>1;if(a[mid]>x)hi=mid;else lo=mid}
 return Math.abs(a[lo]-x)<=Math.abs(a[hi]-x)?lo:hi
}
// Interpolate the displayed dB polyline only. Keep the original sweep for hover and export.
function markerAt(s,x){
 const a=s.ghz,i=nearest(a,x),j=i+(a[i]<x?1:-1);
 if(a[i]===x)return {x,db:s.db[i],sample:true};
 const db=s.db[i]+(s.db[j]-s.db[i])*(x-a[i])/(a[j]-a[i]);
 return {x,db,sample:false}
}
function ticks(lo,hi,n=5){
 const nominal=(hi-lo)/n,mag=10**Math.floor(Math.log10(nominal||1));
 const step=([1,2,2.5,5,10].find(v=>mag*v>=nominal)||10)*mag;
 const v=[];
 for(let j=Math.ceil(lo/step);j<=Math.floor(hi/step);j++)v.push(+((j*step).toPrecision(8)));
 return v
}
// One vertical scale for all records of a physical quantity. Include every plotted trace.
function scale(field,names,quantum){
 let lo=Infinity,hi=-Infinity;
 for(const r of singles){
  const d=r[field];if(!d)continue;
  if(field==='tdr'){lo=Math.min(lo,d.refOhm);hi=Math.max(hi,d.refOhm)}
  for(const k of names)for(const v of d[k]||[]){lo=Math.min(lo,v);hi=Math.max(hi,v)}
 }
 if(!Number.isFinite(lo))return {};
 let y0=Math.floor(lo/quantum)*quantum,y1=Math.ceil(hi/quantum)*quantum;
 if(y1===y0){y1+=quantum;y0-=quantum}
 let y=ticks(y0,y1,field==='tdr'?9:7);
 if(field==='tdr'){
  if(y.length>=2){
   const step=y[1]-y[0];
   y0=Math.floor(y0/step)*step;y1=Math.ceil(y1/step)*step;
   y=Array.from({length:Math.round((y1-y0)/step)+1},(_,i)=>y0+i*step);
  }
  if(y[0]!==y0)y.unshift(y0);
  if(last(y)!==y1)y.push(y1)
 }
 return {y0,y1,y}
}
const ohms=scale('tdr',['boardOhm','linkOhm'],5),decibels=scale('s21',['db','linkDb'],1);
const blue='#006fa7',green='#008778';
function zonesFor(r){
 const p=r.n;if(!p.packagePs||!r.tdr.linkOhm)return;
 const [tx,rx]=r.reverse?p.packagePs.slice().reverse():p.packagePs;
 const a=2*tx,b=a+2*p.delayPs;
 return [{device:r.tx.split('.')[0],role:'发送',lo:0,hi:a},{device:r.rx.split('.')[0],role:'接收',lo:b,hi:b+2*rx}]
}
function section(){
 const stack=D.stack,n=sel(),target=stack.targetOhm,z=stack.z0Ohm||{};
 $('impRead').textContent=target?`均匀线制板范围 ${target.join('–')} Ω · ${stack.targetSource}`:'制板范围待确认';
 $('impNote').textContent='过孔、焊盘与残桩没有赋予均匀线阻抗。该图使用走线截面估值。';
 $('imp').replaceChildren();$('impLegend').replaceChildren();
 if(!n.points||!n.layers.some(k=>z[k])){$('imp').textContent='缺少截面数据';return}
 const p=routeLength(n),vals=n.layers.map(l=>z[l]).filter(Boolean).concat(target||[]);
 const y0=Math.floor(Math.min(...vals))-3,y1=Math.ceil(Math.max(...vals))+3;
 plot('imp',{title:'沿 A 到 B 的均匀线阻抗',min:0,max:p.length,y0,y1,y:ticks(y0,y1),unit:'Ω',xTitle:`${n.a} → ${n.b} / mm`,x:ticks(0,p.length),
  custom:({X,Y,t,b,line})=>{
   let out=target?`<rect x="${X(0)}" width="${X(p.length)-X(0)}" y="${Y(target[1])}" height="${Y(target[0])-Y(target[1])}" fill="#00986c" opacity=".11"/>`:'';
   for(const e of p.edges){
    const v=z[e.a[2]];
    if(e.za!==e.zb)out+=`<rect x="${X(e.start)}" width="${X(e.end)-X(e.start)}" y="${t}" height="${b-t}" fill="url(#gapsimp)"/>`;
    else if(v)out+=line(X(e.start),Y(v),X(e.end),Y(v),green,3)
   }
   return out
  },
  hover:x=>{const e=p.edges.find(e=>e.end>=x)||last(p.edges),v=e.za===e.zb?z[e.a[2]]:null;
   return [x,v??null,`${e.tag}　${f(x,2)} mm<br>${v?f(v)+' Ω':'无截面值'}`]}
 });
 $('impLegend').textContent=n.layers.map(l=>'L'+l+' · '+f(z[l])+' Ω').join('　')
}
function reflection(r){
 const t=r.tdr,n=r.n;
 $('tdrBranch').hidden=!t?.multiDrop;$('tdrFull').hidden=!t;
 $('tdrScope').textContent=routeLabel();
 $('reflection').dataset.row=r.id;
 $('tdrDetails').hidden=!t&&!n.points&&!r.series;
 $('locator').hidden=!t?.boardOhm||!n.points||!n.delayPs;
 $('traceMini').parentElement.classList.toggle('read',r.reverse);
 $('tdr').replaceChildren();$('tdrLegend').replaceChildren();$('probeLabel').replaceChildren();
 $('tdrTitle').textContent=t?.linkOhm?'全链路 TDR 阻抗':t?'仅 PCB · TDR 阻抗':'TDR 阻抗';
 $('traceMethod').textContent='仅 PCB 从发送焊球起算。全链路从芯片面起算。Z(t) = Zref × (1 + ρ) / (1 − ρ)。'+(t?.method||'');
 $('tdrNote').textContent='';
 if($('tdrDetails').open)section();
 if(!t){
  const el=$('tdr');
  el.onpointermove=el.onpointerdown=el.onpointerleave=el.onpointercancel=el.onclick=el.onkeydown=el.onblur=null;
  el.hidden=true;$('tdrRead').textContent='未提供 TDR';return
 }
 $('tdr').hidden=false;
 const axis=t.timePs,min=axis[0],max=last(axis),v=t.linkOhm||t.boardOhm;
 const zones=zonesFor(r),locate=!!(n.points&&n.delayPs&&t.boardOhm);
 const start=axis.findIndex(x=>x>=0),range=q=>{
  let a=start,b=start;
  for(let i=start+1;i<axis.length;i++){if(q[i]<q[a])a=i;if(q[i]>q[b])b=i}
  return {a,b,text:f(q[a])+'–'+f(q[b])+' Ω'}
 };
 const extent=range(v),ends=[...new Set([extent.a,extent.b])];
 const src=r.tx.split('.')[0],dst=r.rx.split('.')[0];
 $('probeLabel').textContent=[src+' → '+dst,t.refOhm+' Ω 探头',t.load,'阶跃 '+t.stepPs+' ps'].filter(Boolean).join(' · ');
 $('tdrRead').innerHTML=`<span><b>${extent.text}</b>${t.linkOhm?'全链路':'仅 PCB'} · 0–${max} ps</span><span>最低 ${axis[extent.a]} ps　最高 ${axis[extent.b]} ps</span>`;
 $('tdr').setAttribute('aria-valuemin',min);$('tdr').setAttribute('aria-valuemax',max);
 const showZones=zones&&zones[1].hi<=max?zones:null;
 const lines=[];
 if(t.linkOhm)lines.push({q:t.linkOhm,color:blue,w:3});
 if(t.boardOhm)lines.push({q:t.boardOhm,color:green,w:2.3,dash:'5 4'});
 const boardStop=!t.linkOhm&&n.delayPs?Math.min(2*n.delayPs,max):0;
 const xt=ticks(min,max);if(min<0&&xt[0]>=0)xt.unshift(min);
 if(max-last(xt)>(max-min)*.065)xt.push(max);
 plot('tdr',{title:'等效反射阻抗',min,max,axis,...ohms,x:xt,unit:'Ω',xTitle:'反射时间 / ps',reference:t.refOhm,lines,locate,icZones:showZones,boardStop,
  custom:({X,Y,t:top,b,l,r,line,label})=>{
   const enough=r-l>545,ref=enough&&(!showZones||r-X(showZones[1].hi)>145);
   return line(X(0),top,X(0),b,'#8098a7',1,'3 3')+
    (locate&&2*n.delayPs<=max?milAxis(n,X,l,r,line,label):'')+
    (showZones?packageLabels(showZones,X,l,r,top,label):label(X(0),top-9,'入射','#587589'))+
    (ref?label(r,top-9,t.refOhm+' Ω 参考','#486e81','end'):'')+
    ends.map(i=>`<circle class="tdrExtreme" data-time="${axis[i]}" cx="${X(axis[i])}" cy="${Y(v[i])}" r="${enough?4.8:3.7}" stroke="white" stroke-width="1.8" fill="${t.linkOhm?blue:green}"/>`).join('')
  },
  hover:x=>{
   const i=nearest(axis,x),time=axis[i],ic=showZones?.find(z=>z.lo<=time&&time<=z.hi);
   const band=ic?ic.device+' '+ic.role+'端封装':showZones&&time>=showZones[0].hi&&time<=showZones[1].lo?'PCB':'';
   return [time,v[i],`<b>${time} ps</b>`+(band?`<br>全链路 · ${band}估算区`:'')+
    (t.linkOhm?`<br>全链路　${f(t.linkOhm[i],2)} Ω`:'')+(t.boardOhm?`<br>仅 PCB　${f(t.boardOhm[i],2)} Ω`:''),t.boardOhm?.[i]]
  }
 });
 $('tdrLegend').innerHTML=(t.linkOhm?'<span><i style="background:#006fa7"></i>全链路</span>':'')+
  (t.boardOhm?'<span><i class="dashedKey"></i>仅 PCB '+(t.linkOhm?range(t.boardOhm).text:'')+'</span>':'')+
  (showZones?'<span class="icKey">IC 封装</span><span class="icKey pcbKey">PCB（全链路估算）</span>':
   t.linkOhm?'<span>封装边界未定位</span>':(boardStop?'<span class="icKey pcbKey">PCB 首次往返</span>':'')+'<span>全链路未提供</span>');
 $('tdrNote').textContent=(locate?`板级距离 d ≈ L × t / (2τ)，L 含有效孔段。τ = ${f(n.delayPs,2)} ps。mm / 0.0254 = mil。蓝段前后各 1 mm，阶跃分辨尺度约 ${f(routeLength(n).speed*t.stepPs)} mm。`:'板级距离映射条件不足。')+
  (zones?` 全链路首返估算分界为 ${zones.map(z=>`${z.device} ${f(z.lo)}–${f(z.hi)} ps`).join('、')}，两段之间为 PCB。`:'未提供完整的封装参考。')+
  ' 入射前可有带限前响应，首返后可能出现多次反射，两端留白没有唯一物理位置。';
}
function transmission(r){
 const s=r.s21;
 $('chanTitle').textContent=routeLabel();$('channel').dataset.row=r.id;
 for(const id of ['freq','edgeCalc','riseRef','freqLegend','portLabels','bandKey','freqNote'])$(id).replaceChildren();
 $('portLabels').textContent=s?.ports||'端口未提供';
 $('freqRead').textContent=s?'':'未提供 S21';
 $('freqNote').textContent=r.c.settings+'　·　'+r.c.evidence;
 const rise=r.passive?null:r.c.rise20to80Ps,edge=rise?{ghz:1000*Math.sqrt(Math.LN2)*1.6832424671458286/(2*Math.PI*rise)}:null;
 $('edgeCalc').textContent=edge?`${f(rise,3)} ps → ${f(edge.ghz,3)} GHz`:r.passive?'仅无源响应':'未提供 20%–80% 上升时间';
 $('riseRef').textContent=edge?r.c.edgeSource:'无发送边沿依据，不绘制带宽阴影。';
 $('bandKey').textContent='发送端上升沿';$('bandKey').parentElement.hidden=!edge||!s;
 if($('channelDetails').open)comparison();
 $('freq').hidden=!s;
 if(!s){$('freq').onpointermove=$('freq').onpointerdown=$('freq').onpointerleave=null;return}
 const axis=s.ghz,min=axis[0],max=last(axis),ny=M.rateMTs/2000;
 const base=s.markerGhz??(['DQ','DM','DBI','ECC','DQS'].includes(r.kind)?ny:NaN);
 const marks=[1,3,5].map(k=>k*base).filter(x=>x>=min&&x<=max).map(x=>markerAt(s,x));
 const point=marks.find(p=>p.x===base)||markerAt(s,axis[s.db.indexOf(s.db.reduce((a,b)=>Math.min(a,b)))]);
 const label=s.linkLabel||'带载传输';
 $('freqRead').innerHTML=`<span><b>${f(point.db,3)} dB</b>${f(point.x,3)} GHz　·　插损 ${f(-point.db,3)} dB</span><span>${point.x===base?(point.sample?'原始采样':'按 dB 线性插值'):'频带最小值'}</span>`;
 const lines=[{q:s.db,color:blue,w:2.6}];
 if(s.linkDb)lines.push({q:s.linkDb,color:green,w:2,dash:'5 4'});
 plot('freq',{title:'传输 S21',min,max,axis,...decibels,lines,unit:'dB',x:ticks(min,max),xTitle:'频率 / GHz',marks:marks.map(p=>[p.x,f(p.x,3)]),edge:edge&&edge.ghz>min?edge:null,
  custom:({X,Y})=>marks.map(p=>`<circle class="freqMark" cx="${X(p.x)}" cy="${Y(p.db)}" r="4" stroke="white" stroke-width="1.5" fill="${blue}"/>`).join(''),
  hover:x=>{const i=nearest(axis,x);return [axis[i],s.db[i],`<b>${f(axis[i],6)} GHz · 原始采样</b><br>PCB　${f(s.db[i],3)} dB`+(s.linkDb?`<br>${label}　${f(s.linkDb[i],3)} dB`:'')]}}
 );
 $('freqLegend').innerHTML='<span><i style="background:#006fa7"></i>PCB</span>'+(s.linkDb?`<span><i class="dashedKey"></i>${label}</span>`:'<span>带载传输未提供</span>')+
  marks.filter(p=>p!==point).map(p=>`<span>${f(p.x,3)} GHz　${f(p.db,3)} dB${p.sample?'':'（插值）'}</span>`).join('');
 if(edge&&edge.ghz>max)$('riseRef').textContent+='　估算频带超过扫频上限。'
}
function comparison(){
 const values=r=>r.s21?.db.reduce((a,b)=>Math.min(a,b));
 $('compare').innerHTML=tbl(['工况','通路','接收端',...pairHead('频带最小 S21 dB','同类 dB'),...pairHead('单程延时 ps','同类 ps')],queue.map(q=>{
  const r=q===queue[position]?current():principal(q),a=peers(r);
  return [r.case,r.g+' '+r.s,r.rx,f(values(r),3),middle(a.map(values),3),f(r.n.delayPs),middle(a.map(x=>x.n.delayPs))]
 }))
}
// Optional measured series, shared across non-DDR profiles and additional checks.
const seriesAxes=new Map();
for(const {series:s} of singles){
 if(!s)continue;
 const key=JSON.stringify([s.title,s.yUnit]);
 const extent=seriesAxes.get(key)||{min:Infinity,max:-Infinity};
 for(const y of s.y){extent.min=Math.min(extent.min,y);extent.max=Math.max(extent.max,y)}
 seriesAxes.set(key,extent)
}
function drawSeries(){
 if(!queue.length)return;
 const s=current().series;
 if(s&&(M.profile!=='DDR'||$('tdrDetails').open)){
  const {min,max}=seriesAxes.get(JSON.stringify([s.title,s.yUnit]));
  const pad=(max-min)*.07||1,axis=s.x;
  plot('signalPlot',{title:s.title,min:axis[0],max:last(axis),axis,xTitle:s.title+' · '+s.xUnit,unit:s.yUnit,
   y0:min-pad,y1:max+pad,x:ticks(axis[0],last(axis)),y:ticks(min-pad,max+pad),lines:[{q:s.y,color:blue,w:2.5}],
   hover:x=>{const i=nearest(axis,x);return [axis[i],s.y[i],axis[i]+' '+s.xUnit+'<br>'+s.y[i]+' '+s.yUnit]}
  })
 }
}
function channels(){
 if(!queue.length)return;
 reflection(current());transmission(current());drawSeries()
}
$('tdrDetails').ontoggle=()=>{if(queue.length&&$('tdrDetails').open){section();drawSeries()}};
$('channelDetails').ontoggle=()=>{if(queue.length&&$('channelDetails').open)comparison()};
$('export').onclick=()=>{
 const r=current(),t=r.tdr,s=r.s21;
 const rows=[['ID','工况','发端','收端','指标','横轴','单位','仿真值','单位','依据']];
 const put=(key,x,xu,y,yu,ref)=>{if(Number.isFinite(y))rows.push([r.id,r.case,r.tx,r.rx,key,x,xu,y,yu,ref])};
 r.series?.x.forEach((x,i)=>put(r.series.title,x,r.series.xUnit,r.series.y[i],r.series.yUnit,r.c.evidence));
 put('窗口','','',r.windowPs,'ps',r.c.evidence);put('单边','','',r.marginMv,'mV',r.c.evidence);
 for(const m of r.metrics||[])put(m.label,'','',m.value,m.unit,m.source);
 t?.timePs.forEach((x,i)=>{for(const k of ['boardOhm','linkOhm'])put(k,x,'ps',t[k]?.[i],'Ω',[t.refOhm+' Ω 探头',t.load,t.stepPs+' ps 阶跃',k==='boardOhm'?'焊球参考':'芯片参考',t.multiDrop?'整网反射':''].filter(Boolean).join(' · '))});
 s?.ghz.forEach((x,i)=>{for(const k of ['db','linkDb'])put(k,x,'GHz',s[k]?.[i],'dB',s.ports)});
 if(probe.hit)put('板级游标',probe.t,'ps',probe.hit.mm,'mm',distanceLabel(probe.hit.mm));
 const csv=rows.map(row=>row.map(v=>typeof v==='number'?v:'"'+(/^\s*[=+@-]/.test(v)?"'":'')+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');
 a.href=url;a.download='SIPI_'+r.id.replace(/[^\w.-]/g,'_')+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)
}
