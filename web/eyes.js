// Aligned voltage traces use the same plotting rectangle as exported PNG frames.
function eyePng(e){
 if(e.png)return 'data:image/png;base64,'+e.png;
 const cv=document.createElement('canvas');cv.width=880;cv.height=386;
 const c=cv.getContext('2d'),X=u=>74.5+(u+.75)*775/1.5,Y=v=>32.5+(e.maxMv-v)*299/(e.maxMv-e.minMv);
 const line=(x,y,x1,y1,color)=>{c.strokeStyle=color;c.beginPath();c.moveTo(x,y);c.lineTo(x1,y1);c.stroke()};
 const label=(x,y,msg,align='left',fill='#c1d3e3')=>{c.fillStyle=fill;c.textAlign=align;c.fillText(msg,x,y)};
 c.fillStyle='#0a1828';c.fillRect(0,0,880,386);c.font='14px Segoe UI, Microsoft YaHei';
 for(let i=-3;i<=3;i++){
  const u=i/4;line(X(u),32,X(u),332,u===0?'#69829b':'#30485e');
  label(X(u),353,String(u),'center');
  const v=(e.maxMv+e.minMv)/2+u*(e.maxMv-e.minMv)/1.5;
  line(74,Y(v),850,Y(v),'#30485e');if(Math.abs(Y(v)-Y(e.vrefMv))>15)label(58,Y(v)+5,f(v,0),'right')
 }
 c.font='600 15px Segoe UI, Microsoft YaHei';label(18,20,'mV');
 label(75,20,e.intervals+' UI   /   '+f(e.uiPs)+' ps/UI   /   显示 '+e.tracesMv.length+' 条轨迹');
 label(850,20,'Δt  '+f(e.phasePs)+' ps','right','#ffbf5e');label(850,376,'UI','right');
 if(e.decisionMv){
  const [lo,hi]=e.decisionMv;
  c.fillStyle='rgba(250,142,113,.13)';c.fillRect(74,Y(hi),776,Y(lo)-Y(hi));
  for(const v of e.decisionMv)line(74,Y(v),850,Y(v),'#b86c58')
 }
 c.save();c.globalCompositeOperation='lighter';c.strokeStyle='#31ffe0';
 c.globalAlpha=clamp(15/e.tracesMv.length,.012,.6);c.lineWidth=1.4;
 for(const t of e.tracesMv){
  c.beginPath();t.forEach((v,i)=>c.lineTo(74.5+775*i/(t.length-1),Y(v)));c.stroke()
 }
 c.restore();c.setLineDash([5,4]);c.lineWidth=1.5;
 const refX=X(e.phasePs/e.uiPs),refY=Y(e.vrefMv);
 line(74,refY,850,refY,'#ffb757');line(refX,32,refX,332,'#ffb757');label(59,refY+5,f(e.vrefMv,0),'right','#ffc065');
 if(e.decisionMv){
  const [lo,hi]=e.decisionMv;
  // A dot requires a recorded sample at this phase. Never count interpolated crossings.
  c.fillStyle='#ff9584';
  for(const trace of e.tracesMv){
   const i=(e.phasePs/e.uiPs+.75)*(trace.length-1)/1.5;
   const v=trace[Math.round(i)];
   if(Math.abs(i-Math.round(i))<1e-8&&v>=lo&&v<=hi){
    c.beginPath();c.arc(refX,Y(v),2.6,0,Math.PI*2);c.fill()
   }
  }
 }
 return cv.toDataURL('image/png')
}
function eyes(){
 const r=current(),q=state.overlay?r.parent:r,key=selectedEye(q),e=D.eyes[key];
 $('eyes').dataset.row=r.id;
 $('eyeFrames').classList.remove('withCross');
 $('eyeScope').textContent=`${r.case}　·　按 01 列表回放　${position+1} / ${queue.length}`;
 $('eyeTitle').textContent=M.profile==='DDR'||e?'眼图回放':'指标明细';
 $('mapFlag').hidden=!r.pinCheck;$('mapFlag').textContent=r.pinCheck||'';
 $('deck').hidden=!e;$('noEye').hidden=!!e;
 $('noEye').textContent=routeLabel()+'　·　'+(q.note||'未提供眼图，详见工况记录');
 $('eyeStatus').textContent=[r.c.settings,r.c.evidence,q.note,e?.ref,e?.decisionSource].filter(Boolean).join('　·　');
 $('drivePair').replaceChildren();$('drivePair').hidden=true;
 $('eyeDelta').hidden=$('eyeFrames').hidden=false;
 $('eyeFrames').replaceChildren();
 $('eyeReset').onclick=null;
 const metrics=r.metrics||[],bits=r.parent?.rows||[];
 $('metricList').hidden=!!e||!metrics.length;
 $('metricList').replaceChildren();
 $('signalPlot').hidden=!r.series;
 $('seriesLabel').textContent=r.series&&M.profile==='DDR'?'、'+r.series.title:'';
 $('signalPlot').replaceChildren();
 if(!e&&M.profile!=='DDR'){
  $('noEye').textContent=routeLabel()+'　·　'+(r.note||r.c.settings);
  $('eyeDetails').querySelector('summary').textContent='工况与依据'
 }else $('eyeDetails').querySelector('summary').textContent='采样条件与明细';
 $('bitTable').innerHTML=(metrics.length?tbl(['指标','仿真值','参考范围','依据'],metrics.map(m=>[m.label,m.value+' '+m.unit,m.reference,m.source])):'')+
 (bits.length?tbl(['位号','接收球位',...pairHead('窗口 ps',M.screen?'参考范围':'同类中间 50%'),...pairHead('单边 mV',M.screen?'推荐下限':'同类中间 50%')],bits.map(o=>[o.s,o.rx,...resultPair(o,'windowPs'),...resultPair(o,'marginMv')])):'');
 if(!e){
  $('metricList').innerHTML=$('bitTable').innerHTML;$('bitTable').replaceChildren();
  return
 }
 $('eyeNow').textContent=state.overlay?`${q.g} · ${q.device} · ${zh(q.m)} · ${q.rows.length} 位叠加` :routeLabel()+(r.layer==='—'?'':' · '+r.layer);
 $('eyeLabel').textContent=e.ref+'　·　'+f(e.vrefMv,1)+' mV';
 if(e.decisionMv)$('eyeLabel').textContent+='　·　双门限 '+e.decisionMv.join(' / ')+' mV';
 if(crossOf(r)){
  $('eyeLabel').textContent+='　·　眼图逐沿对齐';
  $('eyeStatus').textContent+='　·　过零放大采用对齐前的 P−N 过零时刻，相对'+crossOf(r).ref+'。每点代表一次仿真边沿。初筛只比较单次偏差，不判定硬件是否合格。'
 }
 if(q.pair)$('eyeNow').textContent+=key===q.legEye?' · '+q.leg+' 单端波形（指标按差分对）':' · P − N 差分';
 if(driveMode==='pair'){drawComparison(r);return}
 const stat=(name,v,unit,ref)=>`<div class="eyeStat"><span>${name}</span><strong>${v} ${unit}</strong><small>${ref}</small></div>`;
 const common=o=>!Number.isFinite(o.windowPs)?'':['windowPs','marginMv'].map((k,i)=>{
  const [v,ref]=resultPair(o,k);return stat((o.rows?'组':o.s)+' '+(i?'单边':'窗口'),v,i?'mV':'ps',ref)
 }).join('');
 const extra=metrics.slice(0,2).map(m=>stat(m.label,m.value,m.unit,m.reference)).join('');
 const parent=r.parent,names=ids=>ids.map(k=>byId.get(k).s).join('、');
 const info=parent?`窗口左 / 右　${names(parent.left)} / ${names(parent.right)}<br>电压限制位　${byId.get(parent.weak).s} · ${byId.get(parent.weak).rx}`:
  (r.pair?'P / N 各自观测 · 过零及脉宽按差分对计算':r.c.settings)+'<br>'+(q.note||r.c.evidence);
 $('eyeFrames').innerHTML=`<div id="eyeSurface" tabindex="0" aria-label="蓝色十字游标，单击选择 A、B 两点"><img width="880" height="386" alt="${q.id} 眼图" draggable="false"><svg id="eyeMarks" viewBox="0 0 880 386" preserveAspectRatio="xMidYMid meet" aria-hidden="true"></svg></div>
  <div class="eyeStats">${Number.isFinite(r.windowPs)||extra?`<div class="eyeStat head"><span>指标</span><strong>仿真值</strong><small>${hasScreen(r)||e.decisionMv||!Number.isFinite(r.windowPs)?'参考 / 对照':'同类中间 50%'}</small></div>`:''}
  ${parent?common(parent):''}${state.overlay?'':common(r)+(parent?'':extra)}
  <div class="eyeMeta">${info}${state.overlay?'<br>当前三维通路　'+r.s:''}</div></div>`;
 const img=$('eyeSurface').querySelector('img');img.dataset.eye=key;img.src=eyePng(e);
 bindEyeRuler(e);
 if(crossOf(r)){
  $('eyeFrames').classList.add('withCross');
  $('eyeFrames').querySelector('.eyeStats').replaceWith(crossPanel(r))
 }
}
function geometry(){
 const n=sel();$('laneNote').textContent=routeLabel();$('route').dataset.row=current().id;
 $('noRoute').hidden=!!n.points;$('sceneGrid').hidden=$('routeDetails').hidden=!n.points;
 if(!n.points)return;
 home(false);
 const layers=n.points.filter((pt,i)=>!i||pt[2]!==n.points[i-1][2]).map(pt=>'L'+pt[2]).join(' / ');
 $('sceneLabel').innerHTML=`<b>${n.group}　${signalName(current())} · ${zh(state.m)}</b><small>${n.a} ↔ ${n.b}　·　${layers}</small>`;
 $('viaEnds').classList.toggle('triple',n.via.length>=3);viaUI();
 if(!n.via.length)$('viaRead').textContent='该通路无换层孔。';
 $('routeStats').textContent=`平面 ${distanceLabel(n.len)}　·　${n.via.length} 个过孔`+(n.delayPs?'　·　群延时 '+f(n.delayPs)+' ps':'');
 $('dimensions').innerHTML=[['平面线长',distanceLabel(n.len)],['有效中心线长',distanceLabel(routeLength(n).length)],['过孔',n.via.length],['层序',layers],['线宽 mil',unique(n.points.map(q=>q[3]).filter(Boolean)).join(' / ')],['单程群延时 ps',f(n.delayPs)]].map(([k,v])=>`<div><span>${k}</span><b>${v}</b></div>`).join('');
 $('geometry').innerHTML='<p>中心线长度含有效孔段。残桩仅按已提供的孔层跨度绘制。地孔按贯穿示意，星号表示端口参考地。层面、孔径与细线宽度仅作显示。</p>'+
 tbl(['层号','铜中心 mm','参考面'],D.center.map((z,i)=>['L'+(i+1),z,D.stack.planes.includes(i+1)?'是':'—']))+
 tbl(['节点','X mm','Y mm','层','入线宽 mil'],n.points.map(([x,y,l,w],i)=>[i+1,x,y,'L'+l,w||'—']))+
 (n.via.length?tbl(['过孔','换层','钻径 mil','残桩依据','邻近地孔 XY / mm'],n.via.map((v,i)=>['V'+(i+1),v.layers.join(' → '),v.drillMil,v.span?.join(' → ')||'未提供',v.near.map(g=>g.xy.join(', ')).join(' / ')||'未提供'])):'')
}
