const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');

async function main(){
 const browser=await chromium.launch({
  headless:true,
  executablePath:process.env.CHROME_PATH||undefined,
  args:['--disable-background-networking','--disable-component-update','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND']
 });
 try{
  const ctx=await browser.newContext({offline:true,viewport:{width:1440,height:940}});
  const page=await ctx.newPage(),errors=[],external=[];
  page.setDefaultTimeout(8000);
  page.setDefaultNavigationTimeout(60000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,120))});
  page.on('request',r=>{if(!/^(file|blob|data):/.test(r.url()))external.push(r.url())});
  const $=s=>page.locator(s),click=s=>$(s).click(),key=k=>page.keyboard.press(k);
  const jump=id=>page.evaluate(k=>document.getElementById(k).scrollIntoView({block:'start'}),id);
  const id=()=>$('#eyes').getAttribute('data-row');
  const eye=()=>$('#eyeSurface img').getAttribute('data-eye');
  const select=kind=>click('[data-bus="'+kind+'"]');
  const rows=$('#summaryTable tbody tr');
  const sync=async()=>{
   assert.equal(await $('#summaryTable tr.sel').count(),1);
   for(const k of ['route','reflection','channel'])assert.equal(await $('#'+k).getAttribute('data-row'),await id());
   assert.equal(await $('#reviewPane').evaluate(p=>/NaN|undefined|Infinity/.test(p.textContent)),false)
  };
  await page.goto(pathToFileURL(process.argv[2]||'build/demo.html').href);
  const data=await page.evaluate(()=>{const d=JSON.parse(document.getElementById('raw').textContent);
   return {count:d.rows.length,eyes:Object.keys(d.eyes||{}).length,groups:d.groups?.filter(q=>q.eye).length||0,first:d.rows[0].id}
  });
  assert.deepEqual(errors,[]);
  if(process.argv.includes('--series')){
   assert(await $('#inspectionNav').isHidden());
   assert.equal(await rows.count(),2);
   assert(await $('#signalPlot svg').isVisible());
   assert(await $('#metricList').isVisible());
   for(const k of ['route','reflection','channel'])assert(await $('#'+k).isHidden());
   const old=await $('#signalPlot svg').innerHTML();
   await $('#summaryTable').focus();await key('ArrowDown');
   assert.notEqual(await $('#signalPlot svg').innerHTML(),old);
   assert((await $('#metricList').innerText()).includes('38 mV'));
  }else if(process.argv.includes('--starter')){
   assert.equal(await rows.count(),1);
   assert(await $('#deck').isHidden());
   assert(await $('#noRoute').isVisible());
   assert((await $('#verdict').innerText()).includes('OPEN'));
  }else if(process.argv.includes('--review')){
   await click('#inspectionNav');
   assert(await $('#start').isHidden());
   assert.equal(await $('#rvItems button').count(),14);
   const status=(await $('#verdict').textContent()).split(' ').at(-1);
   assert.match(await $('.rvTitle').innerText(),new RegExp(status));
   assert(await $('#rvFocus').isVisible());
   assert(await $('#rvWork').isHidden());
   assert(await $('#rvExportAll').isHidden());
   await click('#rvFull>summary');
   assert(await $('#rvWork').isVisible());
   await click('#rvSource');assert(await $('#rvGuide').isVisible());await key('Escape');
   const records=$('#rvTable tbody tr');
   for(let n=1;n<=14;n++){
    await click('#rvItems [data-jump="'+n+'"]');
    assert.match(page.url(),new RegExp('#ddr-review/'+String(n).padStart(3,'0')+'$'));
    assert.doesNotMatch(await $('#rvWork').textContent(),/NaN|undefined|Infinity/);
    const total=await records.count();
    if(n===14)assert.equal(total,data.count);
    if(!total)continue;
    await click('#rvTable [data-column="0"]');
    const first=$('#rvTable .rvGo').first(),identifier=(await first.getAttribute('title')).split(' · ')[0];
    await first.click();await sync();
    if(n!==3&&n!==4)assert.equal(await id(),identifier);
    await click('#inspectionNav');assert.equal(await records.count(),total);
    await $('#rvQuery').fill('NO_SUCH_RECORD_98765');assert.equal(await records.count(),0);
    assert(await $('#rvExport').isDisabled());await click('#rvReset');assert.equal(await records.count(),total)
   }
   for(const sel of ['#rvExportAll','#rvExport']){
    const next=page.waitForEvent('download');await click(sel);
    const stream=await (await next).createReadStream(),chunks=[];
    for await(const chunk of stream)chunks.push(chunk);
    const csv=Buffer.concat(chunks).toString('utf8');
    assert(csv.startsWith('\ufeff'));assert(csv.includes('DDR-014'));
    if(sel==='#rvExportAll')assert.equal((csv.match(/"DDR-\d{3}"/g)||[]).length,14)
   }
   for(const width of [1440,1024,768,390,320]){
    await page.setViewportSize({width,height:820});
    assert(await $('#inspection').evaluate(el=>el.scrollWidth===el.clientWidth));
   }
   await $('#rvPick').selectOption('2');assert.match(page.url(),/#ddr-review\/002$/);
   await click('#inspectionNav');assert(await $('#rvFocus').isVisible());
   assert(await $('#rvWork').isHidden());
   await click('#ddrHome');assert(await $('#start').isVisible());
  }else if(process.argv.includes('--walk')){
   await page.evaluate(()=>{
    const d=JSON.parse(document.getElementById('raw').textContent);
    window.expected=new Map(d.rows.map(r=>[r.id,{...r,route:d.paths[r.path],config:d.cases[r.case]}]));
    window.showScreen=!!d.meta.screen;window.baseGhz=d.meta.rateMTs/2000
   });
   const seen=new Set();let count=0;
   for(const kind of await $('#signalKinds button').evaluateAll(nodes=>nodes.map(x=>x.dataset.bus))){
    await select(kind);
    if(await $('#driveModes [data-drive=all]').isVisible())await click('[data-drive=all]');
    if(kind==='DQ'){
     assert.equal(await $('#refBtn').isVisible(),await page.evaluate(()=>window.showScreen));
     if(await $('#scope').isVisible())await click('[data-scope=all]');
    }
    const result=await page.evaluate(async bus=>{
     const get=k=>document.getElementById(k),ids=[];
     for(const row of get('summaryTable').querySelectorAll('tbody tr')){
      row.click();
      const current=get('eyes').dataset.row,im=get('eyeSurface')?.querySelector('img');
      const r=window.expected.get(current);
      if(!r||current!==row.querySelector('[data-id]').dataset.id||(r.role||r.route.kind)!==bus)throw Error('选行错误 '+current);
      if((r.legEye||r.eye)!==im?.dataset.eye)throw Error('眼图不符 '+current);
      if(get('signalPlot').getBoundingClientRect().height>0)throw Error('附加曲线未折叠 '+current);
      const wantEdge=!!(r.s21&&!r.passive&&r.config.rise20to80Ps&&223.0383490548/r.config.rise20to80Ps>r.s21.ghz[0]);
      if(!!get('freq').querySelector('.edgeBand')!==wantEdge)throw Error('带宽阴影错误 '+current);
      if(!!r.tdr?.linkOhm!==get('tdrTitle').innerText.includes('全链路'))throw Error('TDR 参考面错误 '+current);
      const t=r.tdr,svg=get('tdr').querySelector('svg'),n=r.route;
      if(!!t!==!!svg||!!t?.multiDrop===get('tdrBranch').hidden)throw Error('TDR 显示状态错误 '+current);
      if(t){
       const last=t.timePs.at(-1),z=t.linkOhm||t.boardOhm;
       const zones=!!(t.linkOhm&&n.packagePs&&2*(n.delayPs+n.packagePs[0]+n.packagePs[1])<=last);
       if(svg.querySelectorAll('.icRegion').length!==(zones?2:0)||!!svg.querySelector('.pcbRegion')!==zones)throw Error('TDR 分区错误 '+current);
       if(!!svg.querySelector('.boardRegion')!==!!(!t.linkOhm&&n.delayPs))throw Error('板级首返区错误 '+current);
       const vals=z.slice(t.timePs.findIndex(x=>x>=0));
       const marked=Array.from(svg.querySelectorAll('.tdrExtreme'),c=>z[t.timePs.indexOf(+c.dataset.time)]);
       if(!marked.includes(Math.min(...vals))||!marked.includes(Math.max(...vals)))throw Error('TDR 极值错误 '+current);
       if(t.load&&!get('probeLabel').innerText.includes(t.load))throw Error('TDR 负载错误 '+current);
       if(zones){
        const tx=(r.config.reverse??(r.config.direction==='Read'))?1:0;
        if(Math.abs(+svg.querySelector('[data-end=tx]').dataset.stop-2*n.packagePs[tx])>1e-6)throw Error('TDR 方向错误 '+current)
       }
      }
      if(!!r.s21!==!!get('freq').querySelector('svg'))throw Error('S21 缺失或残留 '+current);
      if(bus==='DQ'&&r.s21){
       const s=r.s21,base=s.markerGhz??window.baseGhz;
       const i=s.ghz.findIndex(v=>v>=base);
       if(i>0){
        const w=(base-s.ghz[i-1])/(s.ghz[i]-s.ghz[i-1]);
        const value=(1-w)*s.db[i-1]+w*s.db[i];
        if(Math.abs(parseFloat(get('freqRead').textContent)-value)>.000501||!get('freqRead').textContent.includes(base.toFixed(3)+' GHz'))throw Error('S21 标频错位 '+current)
       }
      }
      if(im){await im.decode();ids.push(im.dataset.eye)}
      if(r.legEye){
       get('legMode').querySelector('[data-leg=diff]').click();
       const diff=get('eyeSurface').querySelector('img');await diff.decode();
       if(diff.dataset.eye!==r.eye)throw Error('差分图不符 '+current);
       ids.push(diff.dataset.eye);get('legMode').querySelector('[data-leg=wire]').click()
      }
      if(!['route','reflection','channel'].every(k=>get(k).dataset.row===current))throw Error(current);
     }
     return ids
    },kind);
    count+=await rows.count();result.forEach(x=>seen.add(x));console.log(kind,await rows.count())
   }
   assert.equal(count,data.count);assert.equal(seen.size+data.groups,data.eyes)
  }else{
   assert.equal(await rows.count(),4);
   const top=await rows.allInnerTexts();
   assert.equal(top.filter(s=>s.includes('侧写')).length,2);
   assert.equal(top.filter(s=>s.includes('侧读')).length,2);
   assert(await $('#signalPlot').isHidden());
   assert.equal(await $('#curveCounts').count(),1);
   assert.match(await $('#eyeFrames .eyeMeta').innerText(),/电压限制位/);
   const first=await id(),firstEye=await eye();
   await click('[data-drive=solo]');assert.notEqual(await eye(),firstEye);
   const independent=await eye();await click('[data-drive=pair]');await sync();
   assert.deepEqual(await $('#drivePair img').evaluateAll(ims=>ims.map(im=>im.dataset.eye)),[firstEye,independent]);
   assert(await $('#eyeDelta').isHidden());
   await click('[data-drive=multi]');assert.equal(await id(),first);assert(await $('#eyeDelta').isVisible());
   const axis=()=>page.evaluate(()=>['tdr','freq'].map(id=>Array.from(document.getElementById(id).querySelectorAll('text[text-anchor=end]')).filter(t=>+t.getAttribute('x')<36).map(t=>t.textContent)));
   const limits=await axis();
   await $('#summaryTable').focus();await key('ArrowDown');await sync();
   assert.notEqual(await id(),first);assert.notEqual(await eye(),firstEye);
   assert.deepEqual(await axis(),limits);
   await key('ArrowUp');assert.equal(await id(),first);
   await click('[data-scope=all]');assert.equal(await rows.count(),64);
   await click('[data-field=side]');await click('[data-only=A]');
   assert.equal(await rows.count(),32);
   await click('[data-field=m]');await click('[data-only=Read]');assert.equal(await rows.count(),16);
   await click('[data-field=layer]');await click('[data-only=L3]');assert.equal(await rows.count(),8);
   await $('#findPath').fill('NoSuchBall');assert.equal(await rows.count(),0);assert(await $('#eyes').isHidden());
   await click('#clearEmpty');await click('[data-level=group]');
   const overlay=await eye();await click('#dqStrip button:nth-child(2)');const a=await eye();
   await click('#dqStrip button:nth-child(3)');assert.notEqual(a,await eye());
   await click('#dqStrip button:first-child');assert.equal(overlay,await eye());assert.notEqual(a,overlay);
   await click('#resetFilters');await click('#refBtn');await $('#refMV').fill('275');
   await click('#refForm button.solid');assert.match(await rows.first().innerText(),/275/);
   assert.match(await $('#verdict').innerText(),/OPEN/);
   await click('#refBtn');await click('#resetRef');
   await jump('eyes');await page.waitForTimeout(100);
   const rect=await $('#eyeSurface img').boundingBox(),scale=Math.min(rect.width/880,rect.height/386);
   const point=(x,y)=>page.mouse.click(rect.x+rect.width/2+x*scale,rect.y+rect.height/2+y*scale);
   await point(-95,32);await point(100,-32);
   assert.equal(await $('#eyeDelta').getAttribute('data-basis'),'AB');
   assert(Math.abs(parseFloat(await $('#eyeDX').innerText())-157.3)<2);
   assert(Math.abs(parseFloat(await $('#eyeDY').innerText())-310.37)<5);
   await click('#eyeReset');await $('#eyeSurface').focus();
   await key('Space');await page.waitForTimeout(4250);await key('Space');
   assert.notEqual(await id(),first);
   await key('f');assert(await page.evaluate(()=>document.fullscreenElement?.id==='deck'||document.querySelector('#deck.expanded')!==null));await key('f');
   await jump('route');await click('[data-view=top]');await click('#viaEnds [data-focus="0"]');await click('#home3d');
   assert.equal(await $('#viaEnds button').count(),2);
   await jump('reflection');await $('#tdr').focus();await key('Home');await key('ArrowRight');await key('Enter');
   assert.match(await $('#traceHead').innerText(),/mm .*mil/);assert(await $('#spotTag').isVisible());
   assert.equal(await $('#tdr .icRegion').count(),2);assert.equal(await $('#tdr .pcbRegion').count(),1);
   assert.match(await $('#tdrLegend').innerText(),/仅 PCB .*Ω/);
   assert.equal(await $('#tdr .tdrExtreme').count(),2);
   await key('End');assert(await $('#spotTag').isHidden());await key('Escape');
   await click('#tdrFull');await page.waitForTimeout(150);
   assert.equal(await $('#tdrFull').innerText(),'退出全屏');
   await click('#tdrFull');await page.waitForTimeout(150);
   await click('#tdrDetails summary');await $('#imp svg').waitFor();
   await $('#tdrDetails #signalPlot svg').waitFor({state:'visible'});
   await jump('channel');assert.equal(await $('#freq .edgeBand').count(),1);
   await click('#channelDetails summary');
   const pending=page.waitForEvent('download');await click('#export');
   const dl=await pending;assert(dl.suggestedFilename().endsWith('.csv'));
   const csv=require('node:fs').readFileSync(await dl.path(),'utf8');
   assert(csv.includes(await id())&&csv.includes('boardOhm')&&csv.includes('linkDb'));
   for(const k of ['DM','DBI','DQS','ADDR','CMD','CK','AUX']){
    await select(k);await sync();assert.equal(await $('#deck').isVisible(),k!=='AUX');
    assert.equal(await $('#tdr svg').count(),1);
    if(k!=='AUX'){
     const base=await eye();await click('[data-drive=pair]');assert.equal(await $('#drivePair img').count(),2);
     await click('[data-drive=solo]');assert.notEqual(await eye(),base);await sync();
     await click('[data-drive=multi]');assert.equal(await eye(),base)
    }
    if(k==='CK'||k==='DQS'){
     const panel=$('#eyeFrames .crossPanel');
     assert.equal(await panel.getAttribute('data-count'),'32');
     assert.equal(await $('#crossLimit').inputValue(),'');
     await $('#crossLimit').fill('0.3');assert(Number(await panel.getAttribute('data-exceed'))>0);
     await click('[data-leg=diff]');assert.equal(await panel.getAttribute('data-row'),await id());
     await click('[data-drive=pair]');assert.equal(await $('#drivePair .crossPanel').count(),2);
     assert.equal(await $('#drivePair .crossPanel').last().getAttribute('data-exceed'),'0');
     await click('[data-drive=multi]');await $('#crossLimit').fill('');
     assert.equal(await panel.getAttribute('data-exceed'),'')
    }else assert(await $('#crossLimit').isHidden());
    if(k==='ADDR'){
     await $('#findPath').fill('A3');assert.equal(await rows.count(),2);
     assert.match(await $('#eyeLabel').innerText(),/520 \/ 680 mV/);
     for(const item of await rows.allInnerTexts())assert.doesNotMatch(item,/A13/)
    }
   }
   await select('DQ');await click('#pinBtn');assert(!await $('body').evaluate(n=>n.classList.contains('pinned')));
   await click('#pinBtn');
   await page.setViewportSize({width:1920,height:1080});await page.waitForTimeout(150);
   const font=()=>$('#summaryTable td').first().evaluate(n=>parseFloat(getComputedStyle(n).fontSize));
   const original=await font(),sel=await id();
   assert(original>=18);assert((await $('#summaryTable').boundingBox()).width>1700);
   await click('#tableZoom');assert(await font()>original);assert.equal(await id(),sel);
   await click('#tableZoom');assert.equal(await font(),original);
   for(const width of [1440,1100,1010,768,390,320]){
    await page.setViewportSize({width,height:850});await page.waitForTimeout(110);
    const metrics=await page.evaluate(()=>[document.documentElement.scrollWidth-innerWidth,document.getElementById('reviewPane').clientHeight]);
    assert(metrics[0]===0&&metrics[1]>140,JSON.stringify([width,metrics]))
    const oneLine=await $('#summaryTable').evaluate(t=>{
     const head=t.querySelector('thead'),rs=[...t.querySelectorAll('tbody tr')];
     if(!head.offsetHeight||rs.length!==4||!rs.every(r=>getComputedStyle(r).display==='table-row'&&
       [...r.cells].every(c=>Math.abs(c.getBoundingClientRect().top-r.getBoundingClientRect().top)<1&&getComputedStyle(c).whiteSpace==='nowrap')))return false;
     const left=()=>[...rs[0].cells].slice(0,2).map(c=>c.getBoundingClientRect().left);
     const a=left();t.scrollLeft=t.scrollWidth;
     const fixed=left().every((x,i)=>Math.abs(x-a[i])<1);
     t.scrollLeft=0;return fixed
    });
    assert(oneLine,'表头、逐行显示或横向固定列不正确 '+width)
   }
   await $('#summaryTable').focus();await key('ArrowDown');await sync();
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('OK · offline, no browser errors',data)
 }finally{await browser.close()}
}
main().catch(err=>{console.error(err);process.exitCode=1});
