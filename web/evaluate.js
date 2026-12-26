// Input-only DDR review. No dependency on UI filters, rounded table text or editable display thresholds.
let ddrAssessment;
function reportAssessment(){return ddrAssessment??=assessDDR(D)}
// The brief sets the order of work only. It never changes the formal verdict.
function reviewFocus(d,result){
 const a=result.items,ca=a[7],confirmed=a.filter(x=>x.status==='FAIL');
 const other=(d.review||[]).filter(x=>x.status==='FAIL'&&!x.standard);
 const persistent=ca.list.filter(v=>v.persistent);
 const repeated=ca.list.filter(v=>v.tag==='两种均风险');
 const active=ca.list.filter(v=>v.risk);
 const target=persistent.length?persistent:repeated.length?repeated:active;
 const measured=a[0].measured+a[1].measured+ca.measured;
 const critical=a[4].list.filter(x=>x.tag==='窗口触零'&&!['ADDR','CMD'].includes(x.role));
 const test='在 '+d.meta.rateMTs+' MT/s 下多次上电，检查训练能否稳定通过，再做全地址写入和读回比对。';
 const tasks=[];
 if(result.status==='PASS')return {title:'已通过本次审核',tasks,note:'按已验证的配置使用。变更速率、模型或端接后重新核对。'};
 if(confirmed.length||other.length){
  for(const item of confirmed)tasks.push({n:item.n,title:item.name,body:'已确认违反要求。'+item.action});
  for(const x of other)tasks.push({title:x.item,body:x.action});
 }
 if(target.length&&ca.status==='OPEN'){
  const set=persistent.length?'persistent':repeated.length?'repeat':'multi';
  const when=set==='persistent'?' '+ca.persistence.conditions+' 种已测工况下都':set==='repeat'?'独立和多线激励下都':'多线激励下';
  tasks.push({n:8,title:'地址与控制信号',rows:target,set,
   body:target.length+' 个接收点在'+when+'触及或越过模型门限。'+(set==='persistent'?'实板是否会出错，还需验证。':'优先比对各接收端的本地 CK 和端接。')});
 }
 if(critical.length&&a[4].status==='OPEN')tasks.push({n:5,title:'数据采样窗口',rows:critical,set:'closed',
  body:critical.length+' 条数据记录的采样点至少一侧没有开口，优先核实 DQS 相位和门限。'});
 if(confirmed.length||other.length)return {title:'先处理已确认的超限项',tasks,note:'复测通过前保留失败结论。一般初筛偏差可暂缓。'};
 if(!measured&&!tasks.length)return {title:'缺少判断可用性的波形',tasks,note:'先补关键读写和地址控制的接收端结果。当前无法判断是否需要改板。'};
 const incomplete=!a[0].measured||!a[1].measured||!ca.measured;
 return {title:tasks.length?'先做板测，暂不改板':'先验证读写稳定性',tasks,test,
  note:(incomplete?'关键读写或地址控制证据不全。':'')+'若训练稳定、读回一致，一般偏差可暂缓处理。若重复报错，再定位对应通路。'}
}
function checkRequirement(x){
 const margins=[];
 if(Number.isFinite(x.lower))margins.push([x.value-x.lower,!!x.strictLower]);
 if(Number.isFinite(x.upper))margins.push([x.upper-x.value,!!x.strictUpper]);
 const margin=margins.length&&Number.isFinite(x.value)?Math.min(...margins.map(v=>v[0])):null,u=x.uncertainty??0;
 const reserve=x.alreadyIncluded?null:x.reserve;
 const remaining=margin!==null&&Number.isFinite(reserve)?margin-reserve:null;
 const verdict=(v,strict)=>v+u<0||strict&&v+u===0?'FAIL':v-u>0||!strict&&v-u===0?'PASS':'OPEN';
 const states=margins.map(v=>verdict(...v));
 if(x.reserveRequired&&remaining!==null)states.push(verdict(remaining,false));
 const status=x.approved!==true||margin===null||!x.source||!x.evidence||x.reserveRequired&&!x.alreadyIncluded&&remaining===null?'OPEN':
  states.includes('FAIL')?'FAIL':states.includes('OPEN')?'OPEN':'PASS';
 return {...x,margin,remaining,status,atLimit:margin===0,short:remaining!==null&&remaining<0}
}
function assessDDR(d){
 const m=d.meta,screen=m.screen,eyes=d.eyes||{},obs=d.observations||{},plan=d._sipiAudit;
 const ok=Number.isFinite,fmt=(v,n=1)=>ok(v)?v.toFixed(n):'—',sig=(v,n=1)=>!ok(v)?'—':(v>0?'+':'')+fmt(v,n);
 const min=(a,k)=>a.filter(r=>ok(k(r))).reduce((p,r)=>!p||k(r)<k(p)?r:p,null);
 const max=(a,k)=>min(a,r=>ok(k(r))?-k(r):NaN);
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const rows=d.rows.map(x=>{
  const p=d.paths[x.path],c=d.cases[x.case],rev=c.reverse??c.direction==='Read';
  const rx=rev?p.a:p.b,role=x.role||p.kind;
  const dir=({Read:'读',Write:'写',Command:'下发',CA:'下发',Clock:'时钟',Alert:'告警',Auxiliary:'辅助'})[c.direction]||c.direction;
  return {...x,p,c,rx,tx:rev?p.b:p.a,role,dir,signal:p.signal,dev:p.b.split('.')[0],e:eyes[x.eye],z:obs.rows?.[x.id]||{}}
 });
 const ids=new Map(rows.map(r=>[r.id,r]));
 const base=rows.filter(r=>r.c.drive==='multi'||!r.c.drive&&!r.passive);
 const solo=new Map(rows.filter(r=>r.c.drive==='solo').map(r=>[JSON.stringify([r.path,r.c.soloOf]),r]));
 function match(r){
  const s=solo.get(JSON.stringify([r.path,r.case]));
  if(!s||!r.e||!s.e||s.rx!==r.rx||s.role!==r.role||s.leg!==r.leg||s.c.conditions!==r.c.conditions)return;
  if(!['uiPs','vrefMv','phasePs','intervals','decisionMv','minMv','maxMv'].every(k=>same(s.e[k],r.e[k])))return;
  if(r.pair&&(!s.legEye||!r.legEye))return;
  return s
 }
 const pairCount=base.filter(match).length;
 const metrics=(r,label)=>r.metrics?.find(x=>x.label===label)?.value;
 const label=r=>r?`${r.p.group} · ${r.signal}${r.p.group===r.dev?'':' / '+r.dev}${r.dir==='读'||r.dir==='写'?' '+r.dir:''}`:'—';
 const items=[];
 function item(n,name,cols,rule,action,source,link='eyes'){
  const code='DDR-'+String(n).padStart(3,'0');
  const a={n,code,name,cols:cols.split('|'),rule,action,source,link,list:[],lead:'',bars:[],detail:[]};
  items.push(a);return a
 }
 function add(a,r,cells,tag='观察',flag=false,sort=0,extra={}){
  a.list.push({id:r?.id||'',case:r?.case||'',dir:r?.dir||'',side:r?.p.side||'',group:r?.p.group||'',signal:r?.signal||'',
    role:r?.role||'',rx:r?.rx||'',tx:r?.tx||'',device:r?.dev||'',link:a.link,sort:ok(sort)?sort:1e9,
    flag,tag,cells:cells.map(x=>x??'—'),...extra})
 }
 const bar=(a,txt,v,max,sub)=>a.bars.push({txt,v,max,sub});
 const limits=r=>{
  const ui=r.e?.uiPs??(m.rateMTs?1e6/m.rateMTs:null);
  const has=!!screen&&ok(ui)&&r.e&&!r.e.decisionMv;
  return {w:has?screen.ui*ui:null,h:has?screen.mv:null,ui,
   lowW:has&&ok(r.windowPs)&&r.windowPs<screen.ui*ui,lowH:has&&ok(r.marginMv)&&r.marginMv<screen.mv}
 };
 // Restrict both sides of a comparison to the same set of records, even for incomplete sweeps.
 function compareChanges(a,rs,isCA=false){
  const eligible=rs.filter(r=>ok(r.marginMv)&&ok(r.windowPs)&&(isCA?r.e?.decisionMv:ok(limits(r).w)));
  const conditions=new Set(eligible.flatMap(r=>(obs.changes?.[r.id]||[]).map(v=>v.condition)));
  for(const key of conditions){
   const pairs=eligible.map(r=>[r,(obs.changes?.[r.id]||[]).find(v=>v.condition===key)]).filter(p=>p[1]);
   const low=(r,value)=>isCA?value.marginMv<=0:value.windowPs<limits(r).w||value.marginMv<limits(r).h;
   const keep=pairs.filter(([r,v])=>low(r,r)&&low(r,v)).length;
   const gain=pairs.filter(([r,v])=>low(r,r)&&!low(r,v)).length;
   const loss=pairs.filter(([r,v])=>!low(r,r)&&low(r,v)).length;
   const h=min(pairs,p=>p[1].marginMv);
   a.detail.push((obs.changeNames?.[key]||key)+'　同点对照 '+pairs.length+' / '+rs.length+
    '，关注 '+(keep+gain)+' → '+(keep+loss)+'，消除 '+gain+'，持续 '+keep+'，新增 '+loss+
    '。最小单边 '+sig(h[1].marginMv)+' mV（'+h[0].signal+' → '+h[0].rx+'）。')
  }
  if(conditions.size)a.detail.push('每个工况单独与基线比较。仅用于安排复测，未验证多个条件同时改变的效果。')
 }
 for(const [n,dir,title] of [[1,'Write','DQ 写入眼罩'],[2,'Read','DQ 读取眼罩']]){
  const a=item(n,title,'窗口 ps|建议 ≥ ps|差值 ps|单边 mV|建议 ≥ mV|差值 mV|高 / 低侧 mV',
   '以每根 DQ 的实际 UI 换算窗口建议。单边裕量和时间各自比较，任一偏低只计该行一次。已按双门限计算的裕量不再扣 Vref。'+(screen?screen.source:'缺项目初筛建议。'),
   n===1?'在 DRAM 指定接收面核实训练、眼罩、脉宽及两沿。先查弱侧与 Vref，再单独改变驱动或 ODT。':'按控制器 PHY 接收要求复核读门控、DQS 移相及封装参考面。补齐训练和双沿证据。',
   '多线基线 · rows / eyes / meta.screen');
  const rs=base.filter(r=>r.role==='DQ'&&r.c.direction===dir);
  const w=min(rs,r=>r.windowPs),h=min(rs,r=>r.marginMv);
  for(const r of rs){
   const {w,h,lowW,lowH}=limits(r),z=r.z,v=r.e?.vrefMv;
   const good=r.e&&ok(r.marginMv)&&ok(r.windowPs);
   const bias=ok(v)&&ok(z.highMv)&&ok(z.lowMv)?fmt(z.highMv-(r.e.decisionMv?.[1]??v))+' / '+fmt((r.e.decisionMv?.[0]??v)-z.lowMv):'—';
   const tag=!good?'缺测':!ok(w)?'待核判据':lowW&&lowH?'两项偏低':lowW?'窗口偏低':lowH?'电压偏低':'达到初筛';
   add(a,r,[fmt(r.windowPs),fmt(w),sig(ok(w)&&good?r.windowPs-w:null),fmt(r.marginMv),fmt(h),sig(ok(h)&&good?r.marginMv-h:null),bias],tag,!good||!ok(w)||lowW||lowH,r.windowPs)
  }
  const nw=rs.filter(r=>limits(r).lowW).length,nh=rs.filter(r=>limits(r).lowH).length;
  a.risk=rs.filter(r=>{const l=limits(r);return r.e&&ok(r.windowPs)&&ok(r.marginMv)&&(l.lowW||l.lowH)}).length;
  a.measured=rs.filter(r=>r.e&&ok(r.windowPs)&&ok(r.marginMv)&&ok(limits(r).w)).length;
  if(w&&h)a.lead=`最窄窗口 ${label(w)}，${fmt(w.windowPs)} ps。最小单边裕量 ${label(h)}，${fmt(h.marginMv)} mV。`;
  compareChanges(a,rs);
  bar(a,'窗口偏低',nw,a.measured,'按原始精度');bar(a,'电压偏低',nh,a.measured,'单边裕量');bar(a,'任一偏低',a.risk,a.measured,'按位去重')
 }
 const groupItem=item(3,'共用窗口','共同窗口 ps|建议 ≥ ps|差值 ps|较最窄位缩短 ps|左界 / 右界|电压限制位','同一多线工况内求各位有效区间交集。左、右界各取最紧的位。组窗口不能拿最窄一位代替。','核对共用相位、延迟步长和补偿能力。复核所有并列限制位。','groups · 同步组叠加');
 const vr=item(4,'Vref 与中心偏移','当前 mV|试扫 mV|原最小单边 mV|扫描后 mV|变化 mV|原窗口 ps|扫描后 ps|限制位','固定原采样相位，只比较同组 Vref 扫描点。在该组内取单边最小裕量最大的点，平手优先接近原值。','先查可编程范围和实际共享粒度。复测相邻码、全部共享位及温压角，确认电压改善没有挤压窗口。','observations.scans · 同相位扫描');
 for(const g of d.groups||[]){
  const members=g.members.map(id=>ids.get(id)),r=members[0];
  if(!r||r.role!=='DQ'||r.c.drive==='solo')continue;
  const weak=ids.get(g.weak),w=limits(r).w;
  const names=xs=>xs.map(k=>ids.get(k)?.signal).join('、');
  const tight=min(members,o=>o.windowPs),loss=tight?tight.windowPs-g.windowPs:NaN;
  const bad=ok(w)&&g.windowPs<w;
  add(groupItem,weak,[fmt(g.windowPs),fmt(w),sig(ok(w)?g.windowPs-w:null),fmt(loss),names(g.left)+' / '+names(g.right),weak?.signal],bad?'窗口偏低':!ok(w)?'无建议':'达到初筛',bad,g.windowPs,{gid:g.id,signal:r.p.group});
  const scans=(obs.scans||[]).filter(s=>s.group===g.id&&s.phasePs===r.e?.phasePs);
  const orig=scans.find(s=>s.refMv===r.e?.vrefMv);
  const best=orig&&max(scans.sort((x,y)=>Math.abs(x.refMv-orig.refMv)-Math.abs(y.refMv-orig.refMv)),s=>s.marginMv);
  const gain=best?best.marginMv-orig.marginMv:NaN;
  add(vr,weak,[fmt(r.e?.vrefMv),fmt(best?.refMv),fmt(orig?.marginMv??g.marginMv),fmt(best?.marginMv),sig(gain),fmt(g.windowPs),fmt(best?.windowPs),best?.weak],!best?'未提供扫描':gain>.00001?'可复测':'原值较优',!best||gain>.00001,-gain,{gid:g.id,signal:r.p.group})
 }
 for(const dir of ['读','写']){
  const gs=groupItem.list.filter(v=>v.dir===dir);
  if(gs.length)bar(groupItem,dir+'窗口偏低',gs.filter(v=>v.flag).length,gs.length,'同批字节组')
 }
 groupItem.lead='点组名回看 8 位或本组全部成员的同步叠加图，限制位分左右两侧列出。';
 const scans=obs.scans||[];
 for(const dir of ['Read','Write']){
  const gs=(d.groups||[]).filter(g=>groupItem.list.some(v=>v.gid===g.id)&&ids.get(g.members[0]).c.direction===dir);
  if(!gs.length)continue;
  const full=scans.filter(s=>gs.some(g=>s.group===g.id&&s.phasePs===ids.get(g.members[0]).e?.phasePs));
  const points=[...new Set(full.map(s=>s.refMv))].map(ref=>{
   const x=full.filter(p=>p.refMv===ref);
   if(x.length===gs.length)return {ref,h:Math.min(...x.map(p=>p.marginMv)),w:Math.min(...x.map(p=>p.windowPs))}
  }).filter(Boolean);
  const original=points.find(p=>gs.every(g=>ids.get(g.members[0]).e?.vrefMv===p.ref));
  const best=max(points.sort((a,b)=>original?Math.abs(a.ref-original.ref)-Math.abs(b.ref-original.ref):a.ref-b.ref),p=>p.h);
  if(best){
   const text=dir==='Read'?'读':'写';
   vr.detail.push(text+'方向统一试扫　'+points.sort((a,b)=>a.ref-b.ref).map(p=>`${p.ref} mV → ${fmt(p.h)} mV`).join('　·　'));
   const delta=original?'（'+sig(best.h-original.h)+' mV）':'';
   const gap=screen&&best.h<screen.mv?'，距建议差 '+fmt(screen.mv-best.h)+' mV':'';
   vr.lead+=`${text}方向共用 ${best.ref} mV 时，最弱组单边 ${fmt(best.h)} mV${delta}${gap}，最窄窗口 ${fmt(best.w)} ps。`;
   const grid=new Map();
   for(const s of scans.filter(v=>gs.some(g=>g.id===v.group))){
    const key=s.phasePs+'/'+s.refMv;
    if(!grid.has(key))grid.set(key,[]);
    grid.get(key).push(s)
   }
   const complete=[...grid.values()].filter(q=>q.length===gs.length);
   const p=max(complete,q=>Math.min(...q.map(s=>s.marginMv)));
   if(p&&complete.length>points.length)vr.detail.push(text+'方向 '+complete.length+' 个全组齐备的相位与电压组合中，最弱组单边最大值为 '+fmt(Math.min(...p.map(s=>s.marginMv)))+' mV，出现在 '+sig(p[0].phasePs)+' ps、'+p[0].refMv+' mV。此时最窄窗口 '+fmt(Math.min(...p.map(s=>s.windowPs)))+' ps。')
  }
 }
 const timing=item(5,'建立与保持','左侧 ps|右侧 ps|偶序左 / 右 ps|奇序左 / 右 ps|采样 UI 数','这里是参考沿两侧的可用时间，尚未扣器件要求和降额。零窗口应先核实采样点。','按实际两沿分别取最后进入和首次离开有效区的时刻，扣除适用建立、保持要求。已计入的预算不重复扣除。','observations.rows · 原始窗口');
 const rail=item(9,'过冲与下冲','最小 mV|最大 mV|低于 0 mV|高于电源 mV|低侧累计 ps|高侧累计 ps','仅按输入提供的 0 mV 与标称电源统计越轨。累计时间不等于单次脉宽，也没有代替分区面积。','在规定参考面和时间段按实际电源轨核对峰值、持续时间及面积。缺完整分区要求时保持待核。','原始全时窗极值 · observations.rows');
 for(const r of base.filter(q=>['DQ','DM','DBI','ECC','ADDR','CMD'].includes(q.role))){
  const z=r.z,w=ok(z.leftPs)&&ok(z.rightPs),risk=w&&Math.min(z.leftPs,z.rightPs)<=0;
  add(timing,r,[fmt(z.leftPs),fmt(z.rightPs),fmt(z.evenLeftPs)+' / '+fmt(z.evenRightPs),fmt(z.oddLeftPs)+' / '+fmt(z.oddRightPs),r.e?.intervals],!w?'缺左右界':risk?'窗口触零':'待扣预算',risk||!w,Math.min(z.leftPs,z.rightPs));
  const measured=ok(z.minMv)&&ok(z.maxMv)&&ok(obs.railMv);
  const lo=measured?Math.max(0,-z.minMv):NaN,hi=measured?Math.max(0,z.maxMv-obs.railMv):NaN;
  add(rail,r,[fmt(z.minMv),fmt(z.maxMv),fmt(lo),fmt(hi),fmt(z.belowPs),fmt(z.abovePs)],!measured?'缺原始极值':lo>0||hi>0?'越标称轨':'轨内',!measured||lo>0||hi>0,-Math.max(lo,hi))
 }
 if(ok(obs.railMv))rail.lead=`标称轨 0–${obs.railMv} mV。按全记录极值排序，越过标称轨的记录需要核对器件允许的幅度和面积。`;
 timing.lead='先查左右任一侧无开口的通路。偶序和奇序沿保留原记录次序，不推定沿极性。';
 const edges=item(10,'边沿与单调性','上升斜率最小 V/ns|下降斜率最小 V/ns|交叉沿数|采样步长 ps','仅取差分过零附近两个原始点的局部斜率，mV/ps 与 V/ns 数值相同。没有覆盖全摆幅单调性。','按相应接收端指定上下电平测两种边沿的完整转换时间、重复穿越和斜率。','eyes.crossing · 差分采样');
 const diffPairs=base.filter(r=>['CK','DQS'].includes(r.role)&&r.leg!=='N');
 for(const [i,k] of [[6,'DQS'],[7,'CK']]){
  const diff=item(i,k==='DQS'?'DQS 差分质量':'CK 时钟质量',
   '过零峰峰 ps|最小脉宽 ps|占空比 %|'+(i===6?'最早 / 最晚 ps|双沿样本':'周期最小 / 最大 ps|相邻周期差最大 ps'),
   i===6?'双沿偏差以该对固定参考计算，P/N 只算一对。峰峰值为最大值减最小值，不能直接当作单侧限值。':'同一接收端相邻上升沿的周期为标称周期加相邻偏差之差。只用连续样本，不将末尾与开头环接。',
   i===6?'核对读写前后导、共模、两腿偏斜及重复过零，补查接收要求和源抖动。':'核对本地 CK 端接、两种半周期、观察窗及器件抖动定义，补齐分支负载。','差分对指标 · eyes.crossing');
  for(const r of diffPairs.filter(x=>x.role===k)){
   const c=r.e?.crossing,t=c?.offsetPs||[],lo=Math.min(...t),hi=Math.max(...t);
   const pp=t.length?hi-lo:metrics(r,'过零极差')??metrics(r,'过零峰峰值');
   const periods=c?.edges==='rise'&&c.consecutive===true?t.slice(1).map((v,j)=>r.e.uiPs+v-t[j]):[];
   const cc=periods.slice(1).map((v,j)=>Math.abs(v-periods[j]));
   const cols=i===6?[fmt(lo,2)+' / '+fmt(hi,2),t.length||'—']:[fmt(Math.min(...periods),2)+' / '+fmt(Math.max(...periods),2),fmt(Math.max(...cc),2)];
   const tag=!r.legEye?'缺单端图':!c?'缺逐次记录':i===7&&!periods.length?'缺连续沿':'待核限值';
   add(diff,r,[fmt(pp,2),fmt(metrics(r,'最小脉宽'),2),fmt(metrics(r,'占空比'),2),...cols],tag,tag!=='待核限值',-pp,{diff:true});
   const slopes=(c?.mv||[]).map((v,j)=>{
    const z=Math.max(0,Math.min(v.length-2,Math.floor((t[j]-c.startPs[j])/c.stepPs)));
    return (v[z+1]-v[z])/c.stepPs
   });
   const up=Math.min(...slopes.filter(v=>v>0)),dn=Math.min(...slopes.filter(v=>v<0).map(Math.abs));
   add(edges,r,[fmt(up,2),fmt(dn,2),slopes.length,fmt(c?.stepPs,3)],c?'局部斜率':'未提供',!c,Math.min(up,dn),{diff:true})
  }
  const v=min(diff.list,x=>x.sort);
  if(v&&v.cells[0]!=='—')diff.lead=`过零偏差峰峰值最大的是 ${v.signal} · ${v.rx}，${v.cells[0]} ps。共 ${diff.list.length} 个差分观测，P、N 已合并。`
 }
 const ca=item(8,'地址、命令与控制','多线单边 mV|独立单边 mV|差值 mV|参考下限|限制侧|风险 / 样本|窗口 ps',
 '按接收端本地 CK 采样。双门限单边裕量取最低高电平减高门限、低门限减最高低电平的较小值。按当前模型严格大于零筛查，零值也计风险。',
 '先复核独立激励仍有风险的接收点，再对仅多线出现的风险逐一切换邻线。核实本地 CK、输入门限、有效命令与建立保持降额。','rows.marginMv · eyes.decisionMv · 多线 / 独立');
 const cas=base.filter(r=>['ADDR','CMD'].includes(r.role));
 for(const r of cas){
  const s=match(r),z=r.z,th=r.e?.decisionMv,verified=th&&ok(r.marginMv);
  const h=z.highMv??metrics(r,'最低高电平'),l=z.lowMv??metrics(r,'最高低电平');
  const side=th&&ok(h)&&ok(l)?(Math.abs((h-th[1])-(th[0]-l))<1e-6?'两侧':h-th[1]<th[0]-l?'高侧':'低侧'):'—';
  const hits=z.hits??metrics(r,'门限风险');
  const risk=verified&&r.marginMv<=0,paired=verified&&ok(s?.marginMv);
  const tag=!verified?'待核门限':!paired?'缺对照':risk?s.marginMv<=0?'两种均风险':'仅多线风险':s.marginMv<=0?'仅独立风险':'高于门限';
  add(ca,r,[fmt(r.marginMv),fmt(s?.marginMv),sig(r.marginMv-s?.marginMv),verified?'＞ 0 mV':'待确认',side,ok(hits)?hits+' / '+r.e?.intervals:'—',fmt(r.windowPs)],
      tag,!!risk||!paired||s.marginMv<=0,r.marginMv,{risk:!!risk,measured:!!verified,paired:!!paired,mode:paired?'pair':'multi',other:s?.id||'',threshold:th?.join(' / ')})
 }
 ca.risk=ca.list.filter(v=>v.risk).length;ca.measured=ca.list.filter(v=>v.measured).length;
 const dual=ca.list.filter(v=>v.tag==='两种均风险').length,only=ca.list.filter(v=>v.tag==='仅多线风险').length;
 const caWorst=min(cas.filter(r=>r.e?.decisionMv),r=>r.marginMv);
 compareChanges(ca,cas,true);
 const variants=new Set(cas.flatMap(r=>(obs.changes?.[r.id]||[]).map(v=>v.condition)));
 if(variants.size){
  const complete=ca.list.filter(v=>v.paired&&obs.changes?.[v.id]?.length===variants.size);
  const persistent=complete.filter(v=>v.tag==='两种均风险'&&obs.changes[v.id].every(c=>c.marginMv<=0));
  for(const v of persistent)v.persistent=true;
  ca.persistence={count:persistent.length,complete:complete.length,conditions:variants.size+2};
  ca.detail.push('多线、独立和全部专项条件都有结果的接收点 '+complete.length+' / '+cas.length+' 个。'+
   (persistent.length?'各工况均风险的接收点有 '+persistent.length+' 个。优先复测这些点。':'未在完整配对数据中发现各工况都触发的点。'))
 }
 const unpaired=ca.risk-dual-only;
 if(caWorst)ca.lead=`${ca.risk} 个多线风险点中，${only} 个仅在多线时出现，${dual} 个在两种激励下均出现${unpaired?'，另有 '+unpaired+' 个缺对照':''}。最弱 ${caWorst.signal} → ${caWorst.rx}，单边 ${sig(caWorst.marginMv)} mV。`;
 if(ca.persistence?.count)ca.lead+=` ${ca.persistence.count} 个接收点在 ${ca.persistence.conditions} 个工况下均有风险。`;
 for(const chip of [...new Set(ca.list.map(v=>v.device))].sort()){
  const all=ca.list.filter(v=>v.device===chip&&v.measured);
  bar(ca,chip,all.filter(v=>v.risk).length,all.length,'多线风险')
 }
 const bands=[...new Set(ca.list.map(v=>v.threshold).filter(Boolean))];
 if(bands.length)ca.detail.push('模型低 / 高门限　'+bands.join('、')+' mV。仅计多线基线，不重复计独立和专项行。风险次数是模型采样事件，不是误码率。');
 const tdr=item(11,'TDR 与阻抗','仅 PCB 最小 / 最大 Ω|全链路最小 / 最大 Ω|参考 Ω|阶跃 ps|反射端口',
 '从反射时间 0 ps 起在已提供时窗内求极值。板级、含封装链路和均匀段目标分开。共用发射端的多点网按路径展示，不能解释为多次独立测量。','限定均匀线段、探头带宽和端接后再按项目目标判定。由板级首返游标回看换层及回流孔。','tdr · 原始扫频及端口设置','reflection');
 const il=item(12,'S 参数与传输','标频 GHz|PCB S21 dB|插损 dB|含负载 dB|全扫频最低 S21 dB|参考端口',
 '优先用明确标频。数据类缺省标频为速率的一半。只在相邻 dB 点间插值，不外推。插损取 −S21，全扫频最低点只作定位。','按相同参考面和端口终端比较。核对插损预算、回损、扫频范围及实际负载。','s21 · PCB 与带载曲线','channel');
 const range=(z,arr)=>{
  if(!arr)return '—';
  const x=arr.filter((v,i)=>z.timePs[i]>=0);
  return fmt(Math.min(...x))+' / '+fmt(Math.max(...x))
 };
 const interp=(s,x,ys)=>{
  const f=s?.ghz;
  if(!ys||!f||!ok(x)||x<f[0]||x>f.at(-1))return;
  const j=f.findIndex(v=>v>=x);
  return f[j]===x?ys[j]:ys[j-1]+(ys[j]-ys[j-1])*(x-f[j-1])/(f[j]-f[j-1])
 };
 const transfer=rows.filter(r=>['multi','passive'].includes(r.c.drive)||!r.c.drive);
 for(const r of transfer){
  const z=r.tdr,s=r.s21;
  const missing=!z?.boardOhm||!z?.linkOhm;
  add(tdr,r,[range(z,z?.boardOhm),range(z,z?.linkOhm),fmt(z?.refOhm),fmt(z?.stepPs),z?.multiDrop?'多点共用':r.tx],
    !z?'缺测':missing?z.boardOhm?'仅 PCB':'仅链路':'双曲线',missing,0);
  const x=s?.markerGhz??(['DQ','DQS','DM','DBI','ECC'].includes(r.role)?m.rateMTs/2000:null);
  const y=interp(s,x,s?.db),l=interp(s,x,s?.linkDb);
  add(il,r,[fmt(x,3),fmt(y,3),fmt(-y,3),fmt(l,3),s?.db?fmt(Math.min(...s.db),3):'—',s?.ports],!s?'缺测':!ok(x)?'未指定标频':!ok(y)?'超扫频':'待核预算',!s||!ok(x)||!ok(y),y)
 }
 tdr.lead=`${transfer.length} 条基线及无源路径中，${tdr.list.filter(x=>x.tag==='双曲线').length} 条可对照板级与全链路。端接及反射时窗见原图。`;
 il.lead='按标频传输值从低到高排列。频率、测点和参考阻抗不同的结果需分别查看。';
 const talk=item(13,'串扰与同时切换','多线单边 mV|独立单边 mV|Δ 电压 mV|多线窗口 ps|独立窗口 ps|Δ 窗口 ps|Δ 过零峰峰 ps',
 '差值为多线减独立。电压和窗口减少表示开口变差，过零峰峰值增加表示离散增大。P/N 合并，接收端与方向分别计算。',
 '保持目标码型、端接和时基不变，单独切换嫌疑邻线。另查静态受害线的近端、远端噪声。多线差值不能单凭一项认定串扰来源。','同端点、同工况基准 · soloOf');
 const spread=r=>{const t=r?.e?.crossing?.offsetPs;return t?Math.max(...t)-Math.min(...t):undefined};
 for(const r of base.filter(q=>q.leg!=='N')){
  const s=match(r),dv=r.marginMv-s?.marginMv,dw=r.windowPs-s?.windowPs,dp=spread(r)-spread(s);
  const tag=!s?'未配对':r.pair?dp>.0001?'离散增大':'差分对':dv<0&&dw<0?'两项下降':dv<0?'电压下降':dw<0?'窗口下降':'对照';
  add(talk,r,[fmt(r.marginMv),fmt(s?.marginMv),sig(dv),fmt(r.windowPs),fmt(s?.windowPs),sig(dw),sig(dp,2)],tag,!s||dv<0||dw<0||dp>.0001,dv,{other:s?.id||'',mode:s?'pair':'multi',diff:!!r.pair})
 }
 const worstDrop=min(talk.list,q=>q.sort===1e9?NaN:q.sort);
 if(worstDrop)talk.lead=`单边裕量下降最大的是 ${worstDrop.signal} → ${worstDrop.rx}，变化 ${sig(worstDrop.sort)} mV。差分对另看过零变化。`;
 const cov=item(14,'覆盖与证据','工况|物理路径|激励|统计 UI|显示轨迹|待核事项',
 '按已核对的独立清单统计。记录数对账、有效电气覆盖和签核结论分开。未给清单时不计算应测覆盖率。','补齐未确认的辅助功能和原始波形，核实工具版本、接收模型、温压角、训练和端口。对已证实不适用的功能附配置依据。','coverage.json · open.csv · 06 复核记录');
 const gapMap=new Map();
 for(const [reason,arr] of Object.entries(plan?.gaps||{}))for(const key of arr){
  if(!gapMap.has(key))gapMap.set(key,[]);gapMap.get(key).push(reason)
 }
 let sampled=0,passive=0;
 for(const r of rows){
  const issues=[...new Set([r.id,r.path,r.eye,r.legEye].flatMap(k=>gapMap.get(k)||[]))];
  if(r.passive&&!r.naReason){passive++;if(!issues.length)issues.push('未核实功能激励')}
  if(r.e?.tracesMv?.length<r.e?.intervals){sampled++;if(!issues.length)issues.push('图示轨迹抽样')}
  if(r.c.drive==='multi'&&!match(r))issues.push('待核配对证据');
  const drive=({multi:'多线',solo:r.pair?'单对':'单线',variant:'专项',passive:'仅无源'})[r.c.drive];
  add(cov,r,[r.case,r.path,drive,r.e?.intervals,r.e?.tracesMv?.length,issues.join('、')||r.naReason||'—'],issues.length?r.passive?'仅无源':'待复核':r.naReason?'有 NA 依据':plan?'已对账':'无清单',!!issues.length,0,{mode:r.c.drive||'all',link:r.passive?'reflection':'eyes'})
 }
 cov.lead=`${plan?'记录已对账 '+rows.length+' / '+plan.expected:'应测清单未知'}，${pairCount} 组逐线对照，${passive} 条仅无源待核，${sampled} 条展示抽样。按 P、N 分行。`;
 if(obs.verification)cov.detail.push(obs.verification);
 if(plan)for(const [name,keys] of Object.entries(plan.gaps))cov.detail.push(name+' · '+keys.length+' 项');
 const named=d.review||[],rules=(d.requirements||[]).map(checkRequirement);
 for(const a of items){
  a.list.sort((x,y)=>Number(y.flag)-Number(x.flag)||x.sort-y.sort||x.id.localeCompare(y.id,'en',{numeric:true}));
  a.flags=a.list.filter(v=>v.flag).length;
  a.rules=rules.filter(x=>x.standard===a.code);
  a.proof=named.filter(x=>x.standard===a.code);
  if(!a.lead)a.lead=a.list.length?'已列出可取得的观测值。缺失项需补充原始记录或适用限值。':'当前输入没有对应观测或适用性证明。';
  const failed=a.rules.some(x=>x.status==='FAIL')||a.proof.some(x=>x.status==='FAIL');
  const na=a.n!==14&&a.proof.length&&a.proof.every(x=>x.status==='NA'&&x.evidence&&x.action)&&!a.rules.length;
  const closed=(a.list.length||a.rules.length)&&a.proof.length&&a.proof.every(x=>x.status==='PASS'&&x.complete===true&&x.limit&&x.evidence);
  const passed=m.mode==='review'&&plan&&closed&&a.rules.every(x=>x.status==='PASS')&&(a.n!==14||!a.flags&&!Object.keys(plan.gaps).length);
  a.status=failed?'FAIL':na?'NA':passed?'PASS':'OPEN'
 }
 items.sort((a,b)=>a.n-b.n);
 const all=[...items.map(a=>a.status),...named.map(v=>v.status==='NA'&&!v.evidence?'OPEN':v.status)];
 const status=m.mode==='demo'?'OPEN':all.includes('FAIL')?'FAIL':m.mode!=='review'||!plan||all.includes('OPEN')||Object.keys(plan.gaps).length?'OPEN':all.includes('PASS')?'PASS':'NA';
 return {items,status,pairCount,passive,sampled,total:rows.length,expected:plan?.expected,paths:Object.keys(d.paths).length,base:base.length}
}
