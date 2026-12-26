// A channel is one physical path at one receiver. Never pair by row number or signal label.
let driveMode='all',legMode='wire';
const driveKey=(r,c)=>JSON.stringify([r.path,c,r.kind,r.leg||'']);
const soloRows=new Map(singles.filter(r=>r.c.soloOf).map(r=>[driveKey(r,r.c.soloOf),r]));
const soloFor=r=>soloRows.get(driveKey(r,r.case));
const selectedEye=r=>legMode==='wire'&&r.legEye?r.legEye:r.eye;
function comparable(a,b){
 if(!a||!b)return false;
 return ['uiPs','phasePs','minMv','maxMv','vrefMv','decisionMv','intervals'].every(k=>JSON.stringify(a[k])===JSON.stringify(b[k]))
}
const usablePair=r=>{
 const b=soloFor(r);
 return !!b&&!!r.legEye===!!b.legEye&&comparable(D.eyes[selectedEye(r)],D.eyes[selectedEye(b)])
};
function driveMatches(q){
 const r=q.rows?.[0]||q;
 return driveMode==='all'||r.c.drive===(driveMode==='pair'?'multi':driveMode)
}
function setupDrive(mode){
 const rs=singles.filter(r=>r.kind===state.kind),modes=unique(rs.map(r=>r.c.drive));
 const legs=rs.some(r=>r.legEye),multi=modes.includes('multi');
 const opts=[['multi','多线激励'],['solo',legs?'单对激励':'单线激励'],['pair','并排对比'],['variant','专项工况'],['passive','仅无源'],['all','全部工况']]
  .filter(([k])=>k==='all'||(k==='pair'?rs.some(r=>soloFor(r)):modes.includes(k)));
 driveMode=mode||(multi?'multi':modes.length===1&&modes[0]||'all');
 if(!mode)legMode='wire';
 $('driveModes').innerHTML=opts.map(([k,s])=>'<button data-drive="'+k+'">'+s+'</button>').join('');
 $('driveModes').hidden=modes.length===1;
 $('excitation').hidden=M.profile!=='DDR'||(!legs&&modes.length===1&&!['multi','passive','solo'].includes(modes[0]));
 $('legMode').hidden=!legs;
 mark('driveModes','drive',driveMode);mark('legMode','leg',legMode);
 if(driveMode==='pair'||modes.length>1&&driveMode!=='multi')$('level').hidden=true;
 $('driveHint').textContent=''
}
$('driveModes').onclick=e=>{
 const mode=e.target.dataset.drive;
 if(!mode||mode===driveMode)return;
 const r=current(),previous={...filter,sets:{...filter.sets}};
 resetFilter(mode,previous);
 if(!r)return;
 const base=r.c.soloOf||r.case;
 const list=matched.filter(x=>x.path===r.path&&x.m===r.m);
 const next=list.find(x=>x.id===r.id)||list.find(x=>(x.c.soloOf||x.case)===base)||list[0];
 if(!next)return;
 if(!queue.includes(next)){filter.scope='all';applyFilter()}
 selectRow(queue.indexOf(next))
};
$('legMode').onclick=e=>{
 if(!e.target.dataset.leg)return;
 legMode=e.target.dataset.leg;mark('legMode','leg',legMode);
 if(current()){pause();updateDriveHint();eyes()}
};
function updateDriveHint(){
 const r=current(),pair=driveMode==='pair';
 updateCrossRef(r);
 $('driveHint').textContent=r.c.drive==='passive'?'仅无源通路 · 未提供激励波形':
  pair?'同通路、同接收端 · 表格及 03–05 取多线基线 · Δ = 多线 − 独立':
  r.c.drive==='solo'?'仅目标及必要参考翻转 · 保留其他负载':
  r.c.drive==='multi'?state.overlay?'同一次多线激励 · 本组叠加':'多线同时翻转 · 每行独立观测':r.c.drive==='variant'?'专项工况 · 与基线分列':''
}
function drawComparison(r){
 const other=soloFor(r),box=$('drivePair');
 $('eyeDelta').hidden=$('eyeFrames').hidden=true;box.hidden=false;
 $('eyeStatus').textContent+=[other?.case,other?.c.settings,other?.c.evidence].filter(Boolean).map(v=>'　·　'+v).join('');
 if(!usablePair(r)){box.textContent='OPEN · 同通路缺少独立波形，或时间基准、量程、门限不一致。';return}
 const specs=[];
 for(const [k,label,unit] of [['windowPs','窗口','ps'],['marginMv','单边','mV']]){
  if([r,other].every(x=>Number.isFinite(x[k])))specs.push([label,unit,r[k],other[k]])
 }
 if(!specs.length)for(const m of r.metrics||[]){
  const b=other.metrics?.find(x=>x.label===m.label&&x.unit===m.unit);
  if(b&&[m.value,b.value].every(Number.isFinite))specs.push([m.label,m.unit,m.value,b.value]);
  if(specs.length>=2)break
 }
 [r,other].forEach((row,i)=>{
  const k=selectedEye(row),cell=document.createElement('div'),title=document.createElement('strong'),img=new Image();
  title.textContent=(i?(row.leg?'单对激励':'单线激励'):'多线激励')+' · '+row.case+'　'+specs.map(a=>a[0]+' '+f(a[2+i],2)+' '+a[1]).join('　');
  img.alt=row.id+' 同量程眼图';img.dataset.eye=k;img.src=eyePng(D.eyes[k]);cell.append(title,img);box.append(cell);
  if(crossOf(row))cell.append(crossPanel(row))
 });
 const line=document.createElement('div');line.className='driveDelta';
 line.textContent='Δ 多线 − 独立　'+specs.map(([k,u,a,b])=>k+' '+(a>b?'+':'')+f(a-b,2)+' '+u).join('　')+'　·　'+r.rx+(r.leg?'　·　指标按差分对':'');box.append(line)
}
function showDriveCoverage(){
 const values=kinds.map(kind=>{
  const rows=singles.filter(r=>r.kind===kind),n=k=>rows.filter(r=>r.c.drive===k).length;
  const pairs=rows.filter(r=>r.c.drive==='multi'&&usablePair(r)&&(!['DQS','CK'].includes(kind)||r.legEye&&soloFor(r)?.legEye&&comparable(D.eyes[r.eye],D.eyes[soloFor(r).eye]))).length;
  return [kind,n('multi'),n('solo'),pairs,rows.filter(r=>r.legEye).length,n('variant'),n('passive'),rows.length-n('variant')-n('passive')-pairs*2]
 });
 $('reviewSummary').insertAdjacentHTML('beforeend','<h3>逐线覆盖 · 按方向与接收端计</h3><div class="scrollbox">'+tbl(['类型','多线','独立','可对照组','单端 P/N 图','专项','仅无源','未配对记录'],values)+'</div><p>差分对两根线各占一行。仅无源不计入激励对照。工况证据与缺项见交付清单。</p>')
}
