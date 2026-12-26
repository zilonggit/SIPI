// The template reads the embedded payload once. No filesystem or network lookup.
const $=id=>document.getElementById(id),D=JSON.parse($('raw').textContent),M=D.meta;
const last=a=>a[a.length-1],clamp=(x,l,h)=>Math.max(l,Math.min(x,h));
const f=(v,n=1)=>Number.isFinite(v)?v.toFixed(n):'—';
const maxBy=(a,score)=>a.reduce((p,q)=>score(q)>score(p)?q:p);
const natural=(a,b)=>a.localeCompare(b,'zh-CN',{numeric:true});
const unique=a=>[...new Set(a)];
const directions=new Map(Object.entries({Read:'读',Write:'写',CA:'下发',Command:'下发',Alert:'告警',Auxiliary:'辅助',Clock:'时钟',Diff:'差分',Static:'静态'}));
const zh=m=>directions.get(m)||m;
const jump=id=>$(id).scrollIntoView({block:'start',behavior:'instant'});
const mark=(id,key,v)=>$(id).querySelectorAll('button[data-'+key+']').forEach(b=>{
 const on=b.dataset[key]===v;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)
});
const col=(name,cls='')=>({name,cls});
const pairHead=(name,ref='参考范围',cls='')=>[col(name,'result '+cls),col(ref,'refCell '+cls)];
function tbl(headers,rows){
 const fields=headers.map(x=>typeof x==='string'?col(x):x);
 const head=fields.map(x=>`<th class="${x.cls}" scope="col">${x.name}</th>`).join('');
 return `<table><thead><tr>${head}</tr></thead><tbody>`+rows.map(row=>'<tr>'+fields.map(({name,cls},i)=>`<td class="${cls}" data-col="${name}">${row[i]??'—'}</td>`).join('')+'</tr>').join('')+'</tbody></table>'
}
function middle(values,places=1){
 const v=values.filter(Number.isFinite).sort((a,b)=>a-b);
 if(v.length<2)return '待确认';
 const cut=p=>{const x=(v.length-1)*p,i=Math.floor(x);return f(v[i]+(v[i+1]-v[i])*(x-i),places)};
 return cut(.25)+'–'+cut(.75)
}
D.stack??={};D.stack.planes??=[];D.center=D.stack.depthMm||[];D.eyes??={};
for(const p of Object.values(D.paths)){
 p.layers=unique((p.points||[]).map(q=>q[2]));
 p.len=0;p.via=[];
 (p.points||[]).slice(1).forEach((b,i)=>{
  const a=p.points[i];
  if(a[2]===b[2])p.len+=Math.hypot(a[0]-b[0],a[1]-b[1]);
  else{
   const v=p.vias[p.via.length];
   p.via.push({...v,p:a.slice(0,2),layers:[a[2],b[2]],near:(v.gnd||[]).map(([x,y,ref])=>({xy:[x,y],ref,mm:Math.hypot(x-a[0],y-a[1])}))})
  }
 });
 const inside=p.layers.filter(l=>l!==1&&l!==D.center.length);
 p.layerNames=(inside.length?inside:p.layers).map(l=>'L'+l);
}
const singles=D.rows.map(r=>{
 const n=D.paths[r.path],c=D.cases[r.case],reverse=c.reverse??c.direction==='Read';
 return {...r,n,c,reverse,kind:r.role||n.kind,side:n.side,g:n.group,m:c.direction,s:n.signal,layer:n.layerNames.join(' / ')||'—',device:n.b.split('.')[0],tx:reverse?n.b:n.a,rx:reverse?n.a:n.b}
});
const byId=new Map(singles.map(r=>[r.id,r]));
const groups=(D.groups||[]).map(g=>{
 const rows=g.members.map(id=>byId.get(id)),r=rows[0];
 const q={...g,rows,g:r.g,side:r.side,kind:r.kind,m:r.m,case:r.case,device:r.device,layer:unique(rows.map(r=>r.layer)).join(' / ')};
 for(const row of rows)row.parent=q;
 return q
});
const order=['DQ','DM','DBI','DQS','ADDR','CMD','CK','AUX','ECC'];
const priority=k=>order.includes(k)?order.indexOf(k):order.length;
const kinds=unique(singles.map(r=>r.kind)).sort((a,b)=>priority(a)-priority(b));
const state={kind:kinds[0],active:null,overlay:false,view:'iso',focus:-1,zoom:1,running:false,ui:M.screen?.ui,mv:M.screen?.mv};
const current=()=>state.active,sel=()=>current()?.n;
const layerList=r=>r.rows?unique(r.rows.flatMap(x=>x.n.layerNames)):r.n.layerNames;
const period=r=>D.eyes[r.eye]?.uiPs||(M.rateMTs?1e6/M.rateMTs:undefined);
const ratio=r=>r.windowPs/period(r);
const signalName=r=>r.role&&r.role!==r.n.kind?r.role+'（'+r.s+'）':r.s;
const routeLabel=()=>{const r=current();return `${r.g} · ${signalName(r)} · ${zh(r.m)}　${r.tx} → ${r.rx}`};
const peers=r=>(r.rows?groups:singles).filter(o=>o.kind===r.kind&&o.case===r.case);
const hasScreen=r=>r.kind==='DQ'&&!!M.screen;
const lowRow=r=>hasScreen(r)&&(ratio(r)<state.ui||r.marginMv<state.mv);
function resultPair(r,key,digits=1){
 const get=o=>key==='ui'?ratio(o):o[key],v=get(r);
 if(!Number.isFinite(v))return ['—','待确认'];
 const volt=key==='marginMv',unit=volt?' mV':key==='ui'?' UI':' ps';
 if(!hasScreen(r)){
  if(volt&&D.eyes[r.eye]?.decisionMv){
   return [v<=0?`<span class="metric risky">${f(v,digits)}</span>`:f(v,digits),'＞ 0 mV']
  }
  const stats=middle(peers(r).map(get),digits);
  return [f(v,digits),stats==='待确认'?stats:stats+unit]
 }
 const lo=volt?state.mv:state.ui*(key==='ui'?1:period(r)),below=v<lo;
 return [`<span class="metric ${below?'risky':'ok'}">${below&&key!=='ui'?'<small>偏低</small>':''}${f(v,digits)}</span>`,
   (volt?'≥ '+f(lo,1):f(lo,digits)+'–'+f(key==='ui'?1:period(r),digits))+unit]
}
function init(){
 document.title=M.title+' · SIPI';
 if(M.profile==='DDR')$('extraPlot').append($('signalPlot'));
 if(M.profile!=='DDR'){
  $('findPath').placeholder='搜工况、对象、测点';
  $('methodBody').setAttribute('aria-label','报告数据与方法');
  $('showRoute').textContent='查看通路 ↓';
 }
 $('ddrHome').textContent=M.profile+' 仿真';$('projectTitle').textContent=M.title;
 $('intro').textContent=[M.rateMTs?M.rateMTs+' MT/s':'',M.notice].filter(Boolean).join('　·　');
 $('metaLine').textContent=M.revision+'　 /　'+M.tool;
 $('reportId').textContent=M.title+'　 /　'+M.revision;
 const states=D.review.map(x=>x.status);
 const status=M.profile==='DDR'?reportAssessment().status:M.mode==='demo'?'OPEN':states.includes('FAIL')?'FAIL':states.includes('OPEN')||M.mode!=='review'?'OPEN':states.includes('PASS')?'PASS':'NA';
 $('verdict').textContent=(M.mode==='demo'?'演示 · ':'')+status;
 $('notice').textContent=M.notice;$('notice').title=M.notice;
 const cfg=M.configuration;
 const origin=cfg?`${cfg.project} · ${cfg.revision} · ${cfg.confirmation}`:'未指定已确认的配置工程。端接等条件仅按工况记录，未作工程球位对比。';
 $('coverage').textContent=`${singles.length} 条记录　·　${unique(singles.flatMap(r=>[r.eye,r.legEye]).filter(Boolean)).length} 张通路波形　·　${groups.filter(r=>r.eye).length} 张叠加图`;
 $('reviewSummary').innerHTML=`<p><b>${status}　${M.notice}</b></p><p>${origin}</p>`+
  '<div class="scrollbox">'+tbl(['检查项','结论','依据','限值','证据','下一步或 NA 依据'],D.review.map(x=>[x.item,x.status,x.source,x.limit,x.evidence,x.action]))+'</div>';
 $('caseList').innerHTML=tbl(['工况','方向','记录数','仿真条件','依据或受控编号'],Object.entries(D.cases).map(([id,c])=>[id,zh(c.direction),singles.filter(x=>x.case===id).length,c.settings,c.evidence]));
 const count=fn=>singles.filter(fn).length;
 if(M.profile==='DDR'){
  $('reviewSummary').insertAdjacentHTML('afterbegin',`<p id="curveCounts">共 ${Object.keys(D.paths).length} 条物理路径　·　板级 TDR ${count(r=>r.tdr?.boardOhm)} 项　·　全链路 TDR ${count(r=>r.tdr?.linkOhm)} 项　·　PCB S21 ${count(r=>r.s21)} 项　·　带载传输 ${count(r=>r.s21?.linkDb)} 项</p>`);
 }
 if(M.profile==='DDR')showDriveCoverage();
 $('audit').innerHTML=tbl(['ID','工况','网络','发端','收端','眼图','PCB 三维','TDR','传输','备注'],singles.map(r=>[r.id,r.case,signalName(r),r.tx,r.rx,[r.legEye,r.eye].filter(Boolean).join(' / '), r.n.points?'有':'—',[r.tdr?.boardOhm?'PCB':'',r.tdr?.linkOhm?'链路':''].filter(Boolean).join(' + ')||'—',r.s21?(r.s21.linkDb?'PCB + 带载':'PCB'):'—',r.note]));
 $('limitations').innerHTML=(M.limitations||[]).map(x=>`<p>${x}</p>`).join('')||'未填写限制，请复核。';
 $('methodBody').innerHTML=`<h3>${M.title}</h3><p>${M.revision}　${M.tool}　${M.notice}</p><p>${origin}</p>
  <h3>01 筛选与联动</h3><p>先筛选后排序。按 ↑ ↓ 换行。空格播放或暂停，F 全屏查看眼图。${M.profile==='DDR'?'DQ 默认取读写各两项，缺项不补。点击字节组中的位号查看单线。':''}</p>
  <p>${M.screen?.source||'未提供工程初筛门限。'}　同类对照为同类同工况第 25 至第 75 百分位，不参与判定。</p>
  <h3>测量参考</h3><p>02 橙线标出判决电平和采样相位。03 按实际层中心深度定位，板厚可放大。04 的 mil 轴和位置只对应板级探测。05 的浅橙阴影是发送端边沿带宽估算。</p>
  <h3>工况</h3>${$('caseList').innerHTML}<h3>限制</h3>${$('limitations').innerHTML}`;
 $('methodLink').onclick=()=>$('sourceButton').click();
 $('signalKinds').innerHTML=kinds.map(k=>`<button data-bus="${k}">${k==='CMD'?'命令与控制':k==='AUX'?'复位与告警':k}</button>`).join('');
 $('signalKinds').onclick=e=>{if(e.target.dataset.bus){state.kind=e.target.dataset.bus;resetFilter()}};
 resetFilter()
}
