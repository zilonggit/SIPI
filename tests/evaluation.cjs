// Exercise the exact review functions shipped with the offline report.
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const read=s=>fs.readFileSync(path.join(__dirname,'..',s),'utf8');
const {checkRequirement,assessDDR,reviewFocus}=Function(read('web/evaluate.js')+'\nreturn {checkRequirement,assessDDR,reviewFocus}')();
const rule={standard:'DDR-001',record:'Write-A0-DQ0-MEM1',metric:'合成时间',lower:10,value:10,unit:'ps',approved:true,source:'TEST',evidence:'TEST-1'};
const test=more=>checkRequirement({...rule,...more});
for(const [opts,status] of [
 [{},'PASS'],[{strictLower:true},'FAIL'],[{value:11,upper:11,strictUpper:true},'FAIL'],
 [{value:12,upper:11,uncertainty:2},'OPEN'],[{value:12,upper:11,uncertainty:1},'OPEN'],
 [{value:12,upper:11,strictUpper:true,uncertainty:1},'FAIL'],[{value:11,uncertainty:1},'PASS'],
 [{value:11,uncertainty:1,strictLower:true},'OPEN'],[{value:1,approved:false},'OPEN'],
 [{value:1,evidence:''},'OPEN'],[{value:null},'OPEN'],[{reserve:3},'PASS'],
 [{reserve:3,reserveRequired:true},'FAIL'],[{reserve:3,reserveRequired:true,alreadyIncluded:true},'PASS']
])assert.equal(test(opts).status,status,JSON.stringify(opts));
assert.equal(test({value:12,upper:13,reserve:3}).remaining,-2);
assert.equal(test({value:12,upper:13,reserve:3,alreadyIncluded:true}).remaining,null);
const d=JSON.parse(read('examples/demo.json')),orig=JSON.stringify(d),res=assessDDR(d);
assert.equal(JSON.stringify(d),orig);
assert.equal(res.status,'OPEN');assert.equal(res.items.length,14);
assert.equal(reviewFocus(d,res).tasks.length,0);
const item=(n,b=res)=>b.items[n-1];
assert.equal(item(1).list.length,32);assert.equal(item(2).list.length,32);
assert.equal(item(6).list.length,8);assert.equal(item(7).list.length,4);
assert.equal(item(8).list.length,8);assert.equal(item(13).list.length,92);
assert.equal(item(14).list.length,d.rows.length);
const a=d.rows.find(r=>r.id===rule.record),eye=d.eyes[a.eye];
a.windowPs=d.meta.screen.ui*eye.uiPs;a.marginMv=d.meta.screen.mv;
const row=r=>item(1,r).list.find(v=>v.id===a.id);
assert.equal(row(assessDDR(d)).flag,false);
a.windowPs-=.00001;
assert.equal(row(assessDDR(d)).tag,'窗口偏低');
a.marginMv-=.00001;
d.observations={changes:{[a.id]:[{condition:'sweep',marginMv:500,windowPs:400}]}};
assert.equal(row(assessDDR(d)).tag,'两项偏低');
assert.match(item(1,assessDDR(d)).detail[0],/1 \/ 32，关注 1 → 0，消除 1/);
const ca=d.rows.find(r=>d.paths[r.path].kind==='ADDR'&&d.cases[r.case].drive==='multi');
ca.marginMv=0;
assert.equal(item(8,assessDDR(d)).risk,1);
const s=d.rows.find(r=>r.path===ca.path&&d.cases[r.case].soloOf===ca.case);
s.marginMv=-.1;
d.observations.changes[ca.id]=[{condition:'sweep',windowPs:0,marginMv:0}];
assert.equal(item(8,assessDDR(d)).persistence.count,1);
assert.equal(reviewFocus(d,assessDDR(d)).tasks[0].set,'persistent');
d.observations.changes[ca.id][0].marginMv=.01;
assert.equal(item(8,assessDDR(d)).persistence.count,0);
d.eyes[s.eye].phasePs+=.01;
assert.equal(item(8,assessDDR(d)).list.find(v=>v.id===ca.id).tag,'缺对照');
d.eyes[s.eye].phasePs-=.01;
const proof=res.items.map(a=>({standard:a.code,status:'PASS',source:'TEST',evidence:'TEST-1',limit:'test',complete:true}));
d.meta.mode='review';d.review=proof;d.requirements=[rule];
assert.equal(assessDDR(d).status,'OPEN'); // independent plan not bound
d._sipiAudit={expected:d.rows.length,gaps:{}};
assert.equal(assessDDR(d).status,'PASS');
d.review[0].complete=false;assert.equal(assessDDR(d).status,'OPEN');
d.review[0].complete=true;d._sipiAudit.gaps['缺项']=[a.id];
assert.equal(assessDDR(d).status,'OPEN');
d.requirements=[{...rule,value:9}];assert.equal(assessDDR(d).status,'FAIL');
assert.equal(reviewFocus(d,assessDDR(d)).tasks[0].n,1);
d.requirements=[];d.review[0]={standard:rule.standard,status:'NA',action:'test'};
assert.equal(item(1,assessDDR(d)).status,'OPEN');
d.review[0].evidence='test';assert.equal(item(1,assessDDR(d)).status,'NA');
d.meta.mode='demo';assert.equal(assessDDR(d).status,'OPEN');
console.log('OK · boundary, reserve, uncertainty, pairing, scope and approval checks');
