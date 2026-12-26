// Peer of the simulation workspace. Only a deliberate drill-down changes the live selection.
function initInspection(){
 if(M.profile!=='DDR')return;
 const root=$('inspection'),nav=$('inspectionNav'),home=$('ddrHome'),main=$('start');
 nav.hidden=false;
 const result=reportAssessment(),items=result.items,at=n=>items[n-1],isReview=()=>/^#ddr-review(?:\/|$)/.test(location.hash);
 const first=items.find(q=>q.status==='FAIL')||[at(8),at(2),at(1),at(14)].find(q=>q.flags)||at(1);
 const number=v=>String(v).padStart(3,'0'),count=status=>items.filter(a=>a.status===status).length;
 const badge=status=>`<span class="rvBadge ${status}">${status} · ${({OPEN:'待复核',FAIL:'失败',PASS:'通过',NA:'不适用'})[status]}</span>`;
 const simNote=result.status==='FAIL'?'存在已确认的违规，其他缺项仍需跟踪。':result.status==='OPEN'?'初筛用于定位，器件合规和放行仍需证据。':'逐项核对适用范围和复核依据。';
 const top=[
  [8,'地址与控制 · 多线风险',at(8).risk,at(8).measured,'接收点'],
  [2,'DQ 读 · 初筛偏低',at(2).risk,at(2).measured,'位'],
  [1,'DQ 写 · 初筛偏低',at(1).risk,at(1).measured,'位'],
  [3,'字节组 · 窗口偏低',at(3).list.filter(x=>x.tag==='窗口偏低').length,at(3).list.filter(x=>x.cells[1]!=='—').length,'组'],
  [14,'逐线激励 · 已配对',result.pairCount,result.base,'组']
 ];
 let active=first.n,subset='all',keyword='',tag='',sorted=-1,ascending=true,visible=[],lastY=0,lastId='',detailOpen=false;
 const escaped=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 const showName=q=>q.gid?q.group:q.signal;
 const focus=reviewFocus(D,result),picks=[];
 function showTask(task){
  const groups=new Map();
  for(const v of task.rows||[]){
   const name=v.rx.split('.')[0]||v.device;
   if(!groups.has(name))groups.set(name,[]);
   groups.get(name).push(v)
  }
  const links=groups.size&&task.rows.length<=16?[...groups].map(([name,lines])=>
   `<div class="rvDevice"><b>${escaped(name)}</b>${lines.sort((a,b)=>natural(a.signal,b.signal)).map(v=>
     `<button data-pick="${picks.push(v)-1}" title="查看 ${escaped(v.signal+' → '+v.rx)} 眼图">${escaped(v.signal)} ↗</button>`).join('')}</div>`).join(''):'';
  return `<article><div class="rvTaskTitle"><h3>${escaped(task.title)}</h3>${task.n?
   `<button class="rvInspect" data-detail="${task.n}" data-subset="${task.set||''}">查看明细 →</button>`:'<button class="rvInspect" data-evidence>查看依据 →</button>'}</div>
   <p>${escaped(task.body)}</p>${links}</article>`
 }
 root.innerHTML=`<div class="rvPage">
  <div class="rvIntro"><div><div class="rvTitle"><h1>DDR 仿真审核</h1>${badge(result.status)}</div>
  <div class="rvCaption">${escaped(M.title)}　·　${M.rateMTs} MT/s　·　${escaped(M.revision)}${M.mode==='demo'?'　·　合成演示':''}</div></div>
  <div class="rvButtons"><button class="outline" id="rvSource">审核依据</button></div></div>
  <section id="rvFocus" class="${result.status==='FAIL'?'blocked':''}">
   <div class="rvDecision"><h2>${escaped(focus.title)}</h2>${focus.tasks.length?`<span>重点 ${focus.tasks.length} 项</span>`:''}</div>
   ${focus.tasks.map(showTask).join('')}
   <div class="rvAdvice">${focus.test?`<p><b>怎么验证</b>${escaped(focus.test)}</p>`:''}<p>${escaped(focus.note)}</p></div>
  </section>
  <details id="rvFull"><summary><span class="rvMore">查看完整审核</span><span class="rvLess">返回重点</span>　·　14 项</summary>
  <div class="rvExportBar"><button class="outline" id="rvExportAll">导出全部审核摘要 ↓</button></div>
  <div class="rvCounters">${top.map(([i,title,num,total,unit])=>`<button type="button" data-jump="${i}" class="rvTile ${i===14?'rvTeal':''}">
    <span>${title}</span><div><b>${total?num:'—'}</b><small>${total?'/ '+total+' '+unit:'缺少依据'}</small></div>
    <div class="rvTrack"><i style="width:${total?100*num/total:0}%"></i></div></button>`).join('')}</div>
  <div class="rvLayout">
   <aside class="rvNav"><div class="rvNavHead"><b>审核项目</b><span>14 项</span></div>
    <select id="rvPick" aria-label="审核项目">${items.map(a=>`<option value="${a.n}">${number(a.n)}　${a.name}　${a.status}</option>`).join('')}</select>
    <div id="rvItems">${items.map(a=>`<button data-jump="${a.n}" title="${a.code} · ${a.status}"><small>${number(a.n)}</small><span>${a.name}</span><i class="rvMark ${a.status}">${a.status}</i></button>`).join('')}</div>
    <div class="rvTally">${['FAIL','OPEN','PASS','NA'].map(s=>`<span>${s} <b>${count(s)}</b></span>`).join('')}</div>
   </aside>
   <section id="rvWork" class="rvWork"></section>
  </div>
  <div class="rvFoot">${simNote}　${result.expected?'清单已对账 '+result.total+' / '+result.expected+' 行':'未绑定应测清单'}　·　${result.paths} 条物理路径　·　${result.passive} 条仅无源待核　·　${result.sampled} 条展示抽样</div>
 </details></div>`;
 const fullReview=$('rvFull');
 const auditDialog=document.createElement('dialog');auditDialog.id='rvGuide';document.body.append(auditDialog);
 auditDialog.innerHTML=`<div class="dialogTitle"><h2>审核依据与未决事项</h2><button id="rvClose" aria-label="关闭">×</button></div>
 <div class="detailsbody"><b>DDR-001 至 DDR-014　·　${escaped(M.revision)}</b><p>${simNote} 审核始终用交付数据的原始精度和初始建议，忽略 01 的临时用户设定。</p>
 <p>${escaped(M.screen?.source||'未提供 DQ 初筛建议')}。${escaped(D.observations?.plane||'按工况注明的接收面复核')}。</p>
 <p>FAIL 需有已确认的硬限和证据。OPEN 表示必需证据或覆盖仍有缺口。PASS 需要完整适用范围和复核记录。NA 需配置依据。工程建议、相对排名和临时阈值不能决定签核。</p>
 <h3>原报告复核记录</h3>${D.review.map(x=>`<p>${badge(x.status)}　<b>${escaped(x.item)}</b><br>${escaped(x.source)}　${escaped(x.evidence)}<br>${escaped(x.action||x.limit)}</p>`).join('')}
 <h3>输入限制</h3>${(M.limitations||[]).map(s=>`<p>${escaped(s)}</p>`).join('')}</div>`;
 $('rvClose').onclick=()=>auditDialog.close();
 $('rvSource').onclick=()=>auditDialog.showModal();
 function saveCSV(name,records){
  const csv=records.map(row=>row.map(v=>{
   const value=String(v??'');
   if(/^[+-]?\d+(\.\d+)?$/.test(value)&&!/^0\d+/.test(value))return value.replace(/^\+/,'');
   return '"'+(/^\s*[=+\-@]/.test(value)?"'":'')+value.replaceAll('"','""')+'"'
  }).join(',')).join('\r\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));a.download=name+'.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),2000)
 }
 $('rvExportAll').onclick=()=>saveCSV('DDR-审核摘要',[
  ['项目','版本','速率 MT/s','整体','编号','检查项','状态','记录数','关注数','发现','判据','数据来源','复测','补充证据'],
  ...items.map(a=>[M.title,M.revision,M.rateMTs,result.status,a.code,a.name,a.status,a.list.length,a.flags,a.lead,a.rule,a.source,a.action,
    [...a.detail,...a.proof.map(x=>[x.source,x.limit,x.evidence,x.action].filter(Boolean).join(' · ')),...a.rules.map(x=>[x.record,x.metric,x.status,x.value,x.unit,x.lower!=null?(x.strictLower?'＞':'≥')+x.lower:'',x.upper!=null?(x.strictUpper?'＜':'≤')+x.upper:'','裕量 '+x.margin,'不确定度 '+(x.uncertainty??0),x.alreadyIncluded?'已扣预算':x.remaining==null?'预留未定':'预留后 '+x.remaining,x.source,x.evidence].join(' · '))].join(' / ')])
 ]);
 function drawPage(n,reset){
  if(!at(n))n=first.n;
  const a=at(n);active=n;
  if(reset){sorted=-1;ascending=true;subset='all';keyword='';tag='';detailOpen=false;lastId=''}
  $('rvPick').value=String(n);
  for(const el of root.querySelectorAll('[data-jump]')){
   el.classList.toggle('on',+el.dataset.jump===n);el.setAttribute('aria-pressed',String(+el.dataset.jump===n))
  }
  const tags=unique(a.list.map(x=>x.tag)),dest=({eyes:'眼图',channel:'S21',reflection:'TDR'})[a.link];
  const records=a.rules.map(x=>{
   const lo=x.lower==null?'':(x.strictLower?'＞':'≥')+x.lower,hi=x.upper==null?'':(x.strictUpper?'＜':'≤')+x.upper;
   return `<p>${badge(x.status)}　${escaped(x.record)}　${escaped(x.metric)} ${x.value}${x.uncertainty?' ± '+x.uncertainty:''} ${escaped(x.unit)}，要求 ${lo} ${hi}。裕量 ${f(x.margin,3)} ${escaped(x.unit)}，${x.alreadyIncluded?'预算已扣':x.remaining===null?'预留未定':(x.reserveRequired?'强制':'建议')+'预留后 '+f(x.remaining,3)+' '+escaped(x.unit)}。${escaped(x.source)} · ${escaped(x.evidence)}</p>`
  }).join('')+a.proof.map(x=>`<p>${badge(x.status)}　${escaped([x.source,x.limit,x.evidence,x.action].filter(Boolean).join(' · '))}</p>`).join('');
  $('rvWork').innerHTML=`<div class="rvHead"><div><small>${a.code}</small><h2>${a.name}</h2>${badge(a.status)}</div>
   <button id="rvExport" class="outline">导出明细 ↓</button></div>
   <p class="rvFinding">${escaped(a.lead)}</p>
   ${a.bars.length?`<div class="rvBars">${a.bars.map(b=>`<div><span>${escaped(b.txt)}</span><b>${b.max?b.v+' / '+b.max:'—'}</b><div class="rvTrack"><i style="width:${b.max?100*b.v/b.max:0}%"></i></div></div>`).join('')}</div>`:''}
   <div class="rvNext"><b>复测建议</b><span>${escaped(a.action)}</span></div>
   <details id="rvBasis" ${detailOpen||a.status==='FAIL'?'open':''}><summary>判据、来源与复核依据${[1,2,4,8].includes(n)&&a.detail.length&&D.observations?' · 查看工况对照':''}${records?' · 已关联证据':''}</summary>
   <p>${escaped(a.rule)}</p><p>${escaped(a.source)}${D.observations?.source&&[1,2,4,5,8,9].includes(n)?' · '+escaped(D.observations.source):''}</p>
   ${a.detail.map(t=>`<p>${escaped(t)}</p>`).join('')}${records||'<p>未提供本项完整签核记录，按 OPEN 保留。</p>'}</details>
   <div class="rvControls">
    <div class="seg" id="rvScope"><button data-set="all">全部 ${a.list.length}</button><button data-set="flagged">需关注 ${a.flags}</button>${a.persistence?.complete?`<button data-set="persistent" title="仅统计基线、独立及所有专项工况都齐全的 ${a.persistence.complete} 个接收点">各工况均风险 ${a.persistence.count}</button>`:''}</div>
    <select id="rvTag" aria-label="按观察结果筛选"><option value="">所有结果</option>${tags.map(v=>`<option>${escaped(v)}</option>`).join('')}</select>
    <input type="search" id="rvQuery" placeholder="搜信号、组、接收端" aria-label="搜索审核记录"><button id="rvReset">重置</button>
   </div>
   <div id="rvTable" class="scrollbox" tabindex="0" aria-label="审核明细"></div>
   <div class="rvTableFoot"><span id="rvMatches" aria-live="polite"></span><span>点列名排序　·　点通路回看${dest} ↗</span></div>`;
  $('rvBasis').ontoggle=()=>{detailOpen=$('rvBasis').open};
  $('rvQuery').value=keyword;$('rvTag').value=tag;
  $('rvQuery').oninput=e=>{keyword=e.target.value;paint()};
  $('rvTag').onchange=e=>{tag=e.target.value;paint()};
  $('rvScope').onclick=e=>{if(e.target.dataset.set){subset=e.target.dataset.set;paint()}};
  $('rvReset').onclick=()=>{sorted=-1;ascending=true;keyword=tag=$('rvQuery').value=$('rvTag').value='';subset='all';paint()};
  $('rvExport').onclick=()=>saveCSV(a.code+'-审核明细',[
   ['项目','版本','编号','状态','记录 ID','对照 ID','组 ID','工况','方向','类型','信号','组','发送端','接收端','观察结果',...a.cols,...(a.persistence?['各工况均风险']:[]),'来源','建议'],
   ...visible.map(v=>[M.title,M.revision,a.code,a.status,v.id,v.other,v.gid,v.case,v.dir,v.role,v.signal,v.group,v.tx,v.rx,v.tag,...v.cells,...(a.persistence?[v.persistent?'是':v.paired&&D.observations.changes?.[v.id]?.length===a.persistence.conditions-2?'否':'缺对照']:[]),a.source,a.action])
  ]);
  paint()
 }
 function paint(){
  const a=at(active),box=$('rvTable');
  const keys=keyword.toUpperCase().trim().split(/\s+/);
  visible=a.list.filter(v=>{
   if(tag&&v.tag!==tag||subset==='flagged'&&!v.flag||subset==='persistent'&&!v.persistent)return false;
   const words=[v.id,v.case,v.dir,v.signal,v.side,v.group,v.device,v.tx,v.rx,v.role,v.tag,v.other,v.gid].filter(Boolean).map(z=>z.toUpperCase());
   return keys.every(k=>/^[A-Z_]+\d+$/.test(k)?words.includes(k):words.some(z=>z.includes(k)))
  });
  const meta=v=>[showName(v),v.rx,v.tag,...v.cells];
  if(sorted>=0)visible.sort((a,b)=>{
   const x=String(meta(a)[sorted]),y=String(meta(b)[sorted]);
   if(x==='—'||y==='—')return Number(x==='—')-Number(y==='—');
   const m=parseFloat(x),n=parseFloat(y);
   return (ascending?1:-1)*(Number.isFinite(m)&&Number.isFinite(n)?m-n:natural(x,y))
  });
  mark('rvScope','set',subset);
  $('rvMatches').textContent='显示 '+visible.length+' / '+a.list.length+' 条';$('rvExport').disabled=!visible.length;
  const titles=['通路 / 方向','接收端','观察结果',...a.cols];
  const head=titles.map((s,i)=>`<th scope="col" aria-sort="${i===sorted?(ascending?'ascending':'descending'):'none'}"><button data-column="${i}">${s}${i===sorted?ascending?' ↑':' ↓':''}</button></th>`).join('');
  const body=visible.map((v,i)=>{
   const info=v.gid?'组 · '+v.device:v.role===v.signal?v.case:v.case+' · '+v.group;
   return `<tr data-index="${i}" class="${v.id===lastId?'sel':''}"><td><button class="rvGo" title="${escaped(v.id+' · '+info)}">${escaped(showName(v))} <small>${escaped(v.dir)} ↗</small></button></td>
    <td>${escaped(v.gid?'组 / '+v.device:v.rx)}</td><td><span class="rvReason ${v.flag?'watch':''}">${v.tag}</span></td>
    ${v.cells.map((x,j)=>`<td class="${j===0?'rvValue ':''}${a.cols[j].includes('建议')||a.cols[j].includes('参考下限')?'rvRef':''}">${escaped(x)}</td>`).join('')}</tr>`
  }).join('');
  box.innerHTML=visible.length?`<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`:'<div class="emptyState">当前条件下没有记录。可重置筛选或查阅审核依据。</div>';
  box.scrollTop=0;
  box.onclick=e=>{
   const btn=e.target.closest('[data-column]'),row=e.target.closest('tr[data-index]');
   if(btn){const n=+btn.dataset.column;ascending=n===sorted?!ascending:true;sorted=n;paint()}
   else if(row)drill(visible[+row.dataset.index])
  }
 }
 function display(on){
  pause();closeMenu();
  if(on&&!main.hidden)lastY=pinned()?0:scrollY;
  main.hidden=on;root.hidden=!on;document.body.classList.toggle('inspecting',on);
  for(const a of [home,nav]){
   const set=on===(a===nav);a.classList.toggle('active',set);
   if(set)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')
  }
  document.title=M.title+(on?' · DDR 仿真审核':'')+' · SIPI';updateNav();
  if(!on)requestAnimationFrame(()=>{if(queue.length){fitRowHeaders();syncSummary();channels();draw3D()}if(!pinned())window.scrollTo(0,lastY)})
 }
 function route(){
  if(isReview()){
   const n=Number(location.hash.split('/')[1])||active;
   fullReview.open=!!location.hash.split('/')[1];
   display(true);if(!at(n)||n!==active||!$('rvQuery'))drawPage(at(n)?n:first.n,true);
  }else if(main.hidden)display(false)
 }
 function drill(v){
  const r=byId.get(v.id);if(!r)return;
  lastId=v.id;
  for(const tr of $('rvTable').querySelectorAll('tr[data-index]'))tr.classList.toggle('sel',visible[+tr.dataset.index].id===lastId);
  lastY=0;history.pushState(null,'','#start');display(false);
  state.kind=r.kind;resetFilter(v.mode||r.c.drive||'all');
  filter.level=v.gid?'group':'bit';filter.scope='all';filter.rank='natural';
  if(v.diff){legMode='diff';mark('legMode','leg',legMode)}
  applyFilter();const pos=queue.findIndex(q=>q.id===(v.gid||v.id));
  if(pos>=0)selectRow(pos);else{resetFilter('all');filter.scope='all';applyFilter();selectRow(queue.findIndex(q=>q.id===r.id))}
  requestAnimationFrame(()=>{if(queue.length)jump(v.link)})
 }
 function choose(n){
  fullReview.open=true;
  if(active!==n)drawPage(n,true);
  history.replaceState(null,'','#ddr-review/'+number(n));
  if(window.innerWidth<940||root.scrollTop>180)$('rvWork').scrollIntoView({block:'start'})
 }
 fullReview.ontoggle=()=>{
  if(!isReview())return;
  history.replaceState(null,'',fullReview.open?'#ddr-review/'+number(active):'#ddr-review');
  if(!fullReview.open)root.scrollTop=0
 };
 root.onclick=e=>{
  const link=e.target.closest('[data-pick]'),task=e.target.closest('[data-detail]'),el=e.target.closest('[data-jump]');
  if(link){drill(picks[+link.dataset.pick]);return}
  if(e.target.closest('[data-evidence]')){auditDialog.showModal();return}
  if(task){
   const n=+task.dataset.detail,kind=task.dataset.subset;
   drawPage(n,true);choose(n);
   if(kind==='persistent')subset=kind;
   if(kind==='repeat')tag='两种均风险';
   if(kind==='closed')tag='窗口触零';
   if(kind==='multi')subset='flagged';
   $('rvTag').value=tag;paint();
   root.scrollTop=0;return
  }
  if(el)choose(+el.dataset.jump)
 };
 $('rvPick').onchange=e=>choose(+e.target.value);
 nav.onclick=e=>{
  e.preventDefault();
  if(!isReview())history.pushState(null,'',fullReview.open?'#ddr-review/'+number(active):'#ddr-review');
  else{history.replaceState(null,'','#ddr-review');root.scrollTop=0}
  route()
 };
 home.addEventListener('click',e=>{if(main.hidden){e.preventDefault();history.pushState(null,'','#start');display(false)}});
 window.addEventListener('hashchange',route);window.addEventListener('popstate',route);route()
}
