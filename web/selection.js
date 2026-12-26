// The selected physical row is the only source for 02–05.
const choices=k=>unique(singles.flatMap(r=>facetValues(r,k))).sort(natural);
const facetValues=(r,k)=>k==='layer'?layerList(r):[r[k]];
const facets=Object.fromEntries(Object.entries({side:'侧别',m:'方向',g:'组别',layer:'走线层',device:'颗粒',case:'工况'}).map(([k,title])=>[k,{title,values:choices(k),label:v=>k==='side'?v+' 侧':k==='m'?zh(v):v}]));
const filter={level:'bit',scope:'top',rank:'time',sets:{},text:'',low:false};
let matched=[],queue=[],position=-1,menuField='',draft=null;
// Freeze the identity of this row when the rest of the measurements scroll.
function fitRowHeaders(){
 const t=$('summaryTable'),head=t.querySelector('thead tr');
 if(!head)return;
 const [direction,signal]=head.cells;
 const w=direction.getBoundingClientRect().width;
 const freeze=t.scrollWidth>t.clientWidth+1&&w+signal.offsetWidth<=t.clientWidth*.66;
 t.classList.toggle('freezeIdentity',freeze);
 t.style.setProperty('--directionWidth',w+'px')
}
const rowWidths=new ResizeObserver(fitRowHeaders);
const viewRows=()=>(filter.level==='group'?groups:singles).filter(r=>r.kind===state.kind&&driveMatches(r));
function matches(r,skip=''){
 for(const [k,set] of Object.entries(filter.sets))if(k!==skip&&!facetValues(r,k).some(v=>set.has(v)))return false;
 if(filter.low&&!lowRow(r))return false;
 const fields=(r.rows||[r]).flatMap(o=>[o.case,o.g,o.s,o.side,o.device,o.tx,o.rx,o.layer,zh(o.m),o.id]).map(s=>s.toUpperCase());
 // An address like A3 must not match unrelated pins such as U7.BA38.
 return filter.text.split(/\s+/).every(w=>{
  if(/^[A-Z_]+\d+$/.test(w)){
   if(state.kind==='ADDR'&&/^A\d+$/.test(w))return r.s.toUpperCase()===w;
   return fields.includes(w)
  }
  return fields.some(s=>s.includes(w))
 })
}
function resetFilter(mode,previous){
 pause();closeMenu();
 const dq=state.kind==='DQ';
 Object.assign(filter,{level:'bit',scope:dq?'top':'all',rank:dq?'time':'natural',sets:{},low:false,text:''});
 mark('signalKinds','bus',state.kind);$('level').hidden=!dq||!groups.length;
 setupDrive(typeof mode==='string'?mode:null);
 $('scope').hidden=!dq;$('onlyLow').parentElement.hidden=$('refBtn').hidden=!(dq&&M.screen);
 $('findPath').value='';document.body.classList.toggle('otherBus',!dq);
 const rows=viewRows();
 if(!rows.some(r=>Number.isFinite(r.windowPs))){
  filter.scope='all';$('scope').hidden=true;$('onlyLow').parentElement.hidden=$('refBtn').hidden=true
 }
 const options=[['natural','按信号排列']];
 if(rows.some(r=>Number.isFinite(r.windowPs)))options.unshift(['time','窗口最窄优先'],['volt','单边裕量最小']);
 if(rows.some(r=>r.n.points))options.push(['length','线长优先']);
 if(rows.some(r=>r.s21))options.push(['loss','频带内损耗最大']);
 if(rows.some(r=>r.metrics?.length))options.push(['asc','首项指标升序'],['desc','首项指标降序']);
 $('rank').innerHTML=options.map(([k,t])=>`<option value="${k}">${t}</option>`).join('');
 if(!options.some(o=>o[0]===filter.rank))filter.rank='natural';
 for(const [k,def] of Object.entries(facets)){
  def.values=unique(rows.flatMap(r=>facetValues(r,k))).sort(natural);
  const hide=def.values.length<2||k==='device'&&dq||k==='case'&&def.values.length===facets.m.values.length;
  $('facets').querySelector(`[data-field="${k}"]`).hidden=hide
 }
 if(previous){
  filter.scope=previous.scope;filter.rank=options.some(o=>o[0]===previous.rank)?previous.rank:filter.rank;
  filter.text=previous.text;$('findPath').value=filter.text;
  filter.sets=previous.sets;delete filter.sets.case;
  filter.low=previous.low;$('onlyLow').checked=filter.low
 }else $('reviewPane').scrollTop=0;
 $('summary').scrollTop=0;applyFilter()
}
function principal(q){
 if(!q.rows)return q;
 return byId.get(filter.rank==='volt'?q.weak:q.left[0])
}
function keyValue(q){
 const r=principal(q);
 switch(filter.rank){
  case 'time':return q.windowPs;
  case 'volt':return q.marginMv;
  case 'length':return r.n.points?-r.n.len:undefined;
  case 'loss':return r.s21?.db.reduce((a,b)=>Math.min(a,b),Infinity);
  case 'asc':case 'desc':return r.metrics?.[0]?.value*(filter.rank==='asc'?1:-1);
  default:return 0
 }
}
function applyFilter(keep=false){
 pause();
 const prev=keep?queue[position]?.id:null;
 matched=viewRows().filter(r=>matches(r)).map(r=>({r,k:keyValue(r)}))
  .sort((a,b)=>(Number.isFinite(a.k)?a.k:Infinity)-(Number.isFinite(b.k)?b.k:Infinity)||natural(a.r.id,b.r.id)).map(a=>a.r);
 const count=new Map();
 queue=matched.filter(q=>{
  if(filter.scope==='all')return true;
  if(!Number.isFinite(keyValue(q)))return false;
  count.set(q.m,(count.get(q.m)||0)+1);return count.get(q.m)<=2
 });
 for(const [key,opt] of Object.entries(facets)){
  const b=$('facets').querySelector(`[data-field="${key}"]`),set=filter.sets[key];
  b.classList.toggle('filtered',!!set);
  b.querySelector('span').textContent=!set?opt.title:set.size===1?opt.label([...set][0]):opt.title+' '+set.size
 }
 mark('level','level',filter.level);mark('scope','scope',filter.scope);
 $('scope').querySelector('[data-scope=all]').textContent='全部 '+matched.length;
 $('rank').value=filter.rank;$('onlyLow').checked=filter.low;
 $('matched').textContent=`显示 ${queue.length} / ${matched.length} 项`+(state.kind==='DQ'?`　读 ${queue.filter(r=>r.m==='Read').length}　写 ${queue.filter(r=>r.m==='Write').length}`:'');
 const t=$('summaryTable'),single=filter.level==='bit',dq=state.kind==='DQ';
 const link=(r,txt=signalName(r))=>`<button class="rowlink" data-id="${r.id}">${txt}</button>`;
 const group=q=>q.g===q.device?q.g:q.g+' / '+q.device;
 const heads=[col('方向','direction'),col(single?(dq?'DQ 位号':'信号'):'组 / 颗粒','weak'),col(single?'组 / 颗粒':'电压限制位','chip'),col('内层','layer')];
 const values=queue.map(q=>[q.side+' 侧'+zh(q.m),single?link(q):group(q),single?group(q):link(byId.get(q.weak)),q.layer]);
 const add=(header,fn)=>{heads.push(...header);queue.forEach((q,i)=>values[i].push(...fn(q)))};
 const ref=dq&&M.screen?'参考范围':'同类中间 50%';
 if(viewRows().some(q=>Number.isFinite(q.windowPs))){
  add(pairHead((single?(dq?'位窗口':'窗口'):'组窗口')+' ps'+(filter.rank==='time'?' ↑':''),ref,'win'),q=>resultPair(q,'windowPs'));
  if(dq)add(pairHead('占比 UI',ref,'ratio'),q=>resultPair(q,'ui',3));
  if(dq)add([col(single?'组内限制项':'限制位 左 / 右','limits')],q=>{
   if(single)return [[q.parent?.left.includes(q.id)?'左界':'',q.parent?.right.includes(q.id)?'右界':'',q.parent?.weak===q.id?'电压':''].filter(Boolean).join('、')||'—'];
   const buttons=ids=>ids.map(id=>link(byId.get(id))).join(' ');
   return [`<span class="pairPins">${buttons(q.left)} / ${buttons(q.right)}</span>`]
  });
  add(pairHead('单边 mV'+(filter.rank==='volt'?' ↑':''),dq&&M.screen?'推荐下限':viewRows().some(q=>D.eyes[q.eye]?.decisionMv)?'参考下限':ref,'volt'),q=>resultPair(q,'marginMv'))
 }
 if(!dq&&queue.some(q=>q.metrics?.length)&&!queue.some(q=>Number.isFinite(q.windowPs))){
  add(['指标','仿真值',col('参考范围','refCell')],q=>{const a=q.metrics?.[0];return a?[a.label==='过零极差'&&crossOf(q)?'过零偏差峰峰值':a.label,a.value+' '+a.unit,a.reference]:['—','—','待确认']})
 }
 if(!dq)add([M.profile==='DDR'?'发射球位':'起点'],q=>[q.tx]);
 add([col(M.profile==='DDR'?'接收球位':'测点','pin')],q=>[(single?q:byId.get(q.weak)).rx]);
 if(queue.some(q=>q.pinCheck))add(['球位核对'],q=>[q.pinCheck]);
 if(facets.case.values.length>facets.m.values.length)add(['工况'],q=>[q.case]);
 t.innerHTML=queue.length?tbl(heads,values):'<div class="emptyState">没有符合条件的有效结果。<button class="outline" id="clearEmpty">重置筛选</button></div>';
 if(!queue.length)$('clearEmpty').onclick=resetFilter;
 t.scrollTop=t.scrollLeft=0;
 rowWidths.disconnect();
 if(queue.length){
  fitRowHeaders();
  for(const el of [t,...Array.from(t.querySelector('thead tr').cells).slice(0,2)])rowWidths.observe(el)
 }
 const dual=matched.filter(q=>D.eyes[q.eye]?.decisionMv&&Number.isFinite(q.marginMv));
 $('summaryNote').textContent=dq&&M.screen?`匹配项中 ${matched.filter(lowRow).length} 项偏低 · 工程初筛`:dual.length?`双门限裕量 ≤ 0 共 ${dual.filter(q=>q.marginMv<=0).length} / ${dual.length} 项 · 按工况计`:'同类统计只作对照';
 for(const id of ['refLine','eyes','route','reflection','channel'])$(id).hidden=!queue.length;
 position=-1;
 if(queue.length)selectRow(Math.max(0,queue.findIndex(q=>q.id===prev)));
 else{state.active=null;$('crossRef').hidden=true;resetProbe(false)}
 updateNav()
}
function syncSummary(){
 const t=$('summaryTable'),row=t.querySelector('tbody').rows[position],q=queue[position],r=current();
 const old=t.querySelector('.sel');
 if(old){old.classList.remove('sel');old.removeAttribute('aria-current');old.querySelectorAll('.on').forEach(b=>b.classList.remove('on'))}
 row.classList.add('sel');row.setAttribute('aria-current','true');
 row.querySelectorAll('[data-id]').forEach(b=>b.classList.toggle('on',b.dataset.id===r.id));
 const rect=row.getBoundingClientRect(),box=t.getBoundingClientRect(),h=t.querySelector('thead').getBoundingClientRect().height;
 if(rect.top<box.top+h)t.scrollTop+=rect.top-box.top-h;
 else if(rect.bottom>box.top+t.clientHeight)t.scrollTop+=rect.bottom-box.top-t.clientHeight;
 $('selectedLabel').textContent=r.g+' '+zh(r.m)+' · '+(state.overlay?'组叠加':signalName(r));
 $('dqStrip').hidden=!q.rows;
 if(q.rows){
  $('dqStrip').innerHTML='<button data-id="">组叠加</button>'+q.rows.map(x=>`<button data-id="${x.id}">${x.s}</button>`).join('');
  mark('dqStrip','id',state.overlay?'':r.id)
 }
 $('showRoute').textContent='查看 '+r.g+' / '+r.s+' ↓';
 $('quickLabel').textContent=`${r.g} ${r.s} ${zh(r.m)}　${position+1}/${queue.length}`;
 $('quickPrev').disabled=$('quickNext').disabled=queue.length<2
}
function selectRow(index,id=null,auto=false){
 const q=queue[index];if(!q)return;
 if(!auto)pause();
 position=index;state.active=id?byId.get(id):principal(q);state.overlay=!!q.rows&&!id;
 const r=current();state.m=r.m;
 resetProbe(false);state.focus=-1;
 const custom=M.profile!=='DDR';
 $('route').hidden=custom&&!r.n.points;
 $('reflection').hidden=custom&&!r.tdr;
 $('channel').hidden=custom&&!r.s21;
 $('showRoute').hidden=$('route').hidden;
 syncSummary();updateDriveHint();eyes();geometry();channels();draw3D()
}
$('summaryTable').onclick=e=>{
 const cell=e.target.closest('th.result');
 if(cell){filter.rank=cell.classList.contains('volt')?'volt':'time';applyFilter();return}
 const row=e.target.closest('tbody tr');if(row)selectRow(row.sectionRowIndex,e.target.closest('[data-id]')?.dataset.id)
};
$('dqStrip').onclick=e=>{if(e.target.matches('button'))selectRow(position,e.target.dataset.id)};
$('quickPrev').onclick=()=>step(-1);$('quickNext').onclick=()=>step(1);
$('scope').onclick=e=>{if(e.target.dataset.scope){filter.scope=e.target.dataset.scope;applyFilter(true)}};
$('level').onclick=e=>{if(e.target.dataset.level){filter.level=e.target.dataset.level;applyFilter()}};
$('rank').onchange=e=>{filter.rank=e.target.value;applyFilter()};
$('onlyLow').onchange=e=>{filter.low=e.target.checked;applyFilter()};
$('findPath').oninput=e=>{filter.text=e.target.value.trim().toUpperCase();if(/DQ\d|\./.test(filter.text))filter.level='bit';applyFilter()};
$('resetFilters').onclick=resetFilter;
$('refBtn').onclick=()=>{
 pause();$('refUI').value=state.ui;$('refMV').value=state.mv;
 $('refTerm').textContent=`${M.screen.source}　推荐值仅用于 DQ 工程初筛，修改不会改变正式判定。`;
 $('refStats').innerHTML=tbl(['工况','位数','窗口中间 50% ps','单边中间 50% mV'],unique(singles.filter(r=>r.kind==='DQ').map(r=>r.case)).map(id=>{
  const v=singles.filter(r=>r.kind==='DQ'&&r.case===id);return [id,v.length,middle(v.map(x=>x.windowPs)),middle(v.map(x=>x.marginMv))]
 }));
 $('setRef').showModal()
};
$('closeRef').onclick=()=>$('setRef').close();
$('refForm').onsubmit=e=>{e.preventDefault();state.ui=+$('refUI').value;state.mv=+$('refMV').value;$('setRef').close();applyFilter(true)};
$('resetRef').onclick=()=>{$('refUI').value=M.screen.ui;$('refMV').value=M.screen.mv;$('refForm').requestSubmit()};
