// Run an actual publish in an isolated copy. No real registry, projects or web sources are changed.
const {chromium}=require('playwright');
const {execFileSync}=require('node:child_process');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {pathToFileURL}=require('node:url');
const repo=path.resolve(__dirname,'..');
async function main(){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'sipi-shared-')),root=path.join(temp,'共享 框架');
 let browser;
 try{
  fs.mkdirSync(root);
  for(const file of ['sipi.py','build.py','audit.py','web','examples/make_demo.py','examples/coverage.json']){
   fs.cpSync(path.join(repo,file),path.join(root,file),{recursive:true})
  }
  const run=(...args)=>execFileSync(process.env.PYTHON||'python',['-X','utf8','sipi.py',...args],{cwd:root});
  const dirs=['项目 A','项目 B'].map(n=>path.join(temp,n));
  run('publish');
  for(const [i,d] of dirs.entries()){
   run('init',d);
   const file=path.join(d,'report.json'),data=JSON.parse(fs.readFileSync(file));
   data.meta.title='开发样例 '+i;fs.writeFileSync(file,JSON.stringify(data));run('link',d)
  }
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,
   args:['--disable-background-networking','--disable-component-update','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND']});
  const ctx=await browser.newContext({offline:true}),errors=[];
  ctx.on('request',r=>{if(!/^(file|data|blob):/.test(r.url()))errors.push(r.url())});
  const pages=[],before=[];
  for(const [i,d] of dirs.entries()){
   for(const file of ['index.html','offline.html']){
    const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
    const fp=path.join(d,file);await p.goto(pathToFileURL(fp).href);
    assert.equal(await p.locator('#projectTitle').innerText(),'开发样例 '+i);
    assert.equal(await p.locator('#summaryTable tbody tr').count(),4);
    assert.equal(await p.locator('#publishedOnce').count(),0);
    pages.push(p);before.push(fs.readFileSync(fp))
   }
   const [live,snapshot]=pages.slice(-2);
   const shortcut=await live.context().newPage();
   await shortcut.goto(pathToFileURL(path.join(d,'review.html')).href);
   await shortcut.waitForURL('**/index.html#ddr-review');
   await shortcut.locator('#rvFocus').waitFor({state:'visible'});
   assert(await shortcut.locator('#rvWork').isHidden());
   await shortcut.close();
   for(const p of [live,snapshot]){
    await p.locator('#inspectionNav').click();
    assert.match(await p.locator('.rvFoot').textContent(),/清单已对账 212 \/ 212 行/);
    await p.locator('#ddrHome').click()
   }
   for(const id of ['summaryTable','driveModes','eyeStats','reflection','channel']){
    const sel=id==='eyeStats'?'.eyeStats':'#'+id;
    assert.equal(await live.locator(sel).innerText(),await snapshot.locator(sel).innerText())
   }
  }
  const shell=path.join(root,'web','shell.html');
  fs.writeFileSync(shell,fs.readFileSync(shell,'utf8').replace('<footer>','<footer><b id="publishedOnce">验收标记</b>'));
  run('publish');
  for(const [i,p] of pages.entries()){
   const file=path.join(dirs[i>>1],i%2?'offline.html':'index.html');
   assert(before[i].equals(fs.readFileSync(file)));
   await p.reload();assert.equal(await p.locator('#publishedOnce').count(),i%2?0:1);
   assert.equal(await p.locator('#projectTitle').innerText(),'开发样例 '+(i>>1))
  }
  run('refresh');
  for(const p of pages){await p.reload();assert.equal(await p.locator('#publishedOnce').count(),1)}
  assert.deepEqual(errors,[]);
  console.log('OK · 2 linked projects updated after one publish · snapshots unchanged until refresh')
 }finally{
  if(browser)await browser.close();
  if(path.dirname(temp)===path.resolve(os.tmpdir())&&path.basename(temp).startsWith('sipi-shared-'))
   fs.rmSync(temp,{recursive:true,force:true})
 }
}
main().catch(err=>{console.error(err);process.exitCode=1});
