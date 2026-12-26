$('sourceButton').onclick=()=>{pause();$('method').showModal()};$('close').onclick=()=>$('method').close();
const pinned=()=>document.body.classList.contains('pinned');
function updateNav(){
 const down=!$('start').hidden&&!pinned()&&$('summary').getBoundingClientRect().bottom<=72;
 $('quickSwitch').hidden=!down||!queue.length;
 document.querySelector('header').classList.toggle('tracking',!$('quickSwitch').hidden);
}
window.addEventListener('scroll',updateNav,{passive:true});
$('tableZoom').onclick=()=>{
 const on=document.body.classList.toggle('bigTable'),button=$('tableZoom');
 button.setAttribute('aria-pressed',String(on));button.textContent=on?'A−':'A＋';
 button.title=on?'恢复自适应字号':'放大表格';button.setAttribute('aria-label',button.title);
 requestAnimationFrame(()=>{if(queue.length){syncSummary();channels();draw3D()}});
};
$('ddrHome').onclick=()=>{if(!$('start').hidden){$('reviewPane').scrollTop=0;$('summary').scrollTop=0}};
$('pinBtn').onclick=()=>{
 const on=document.body.classList.toggle('pinned');
 const b=$('pinBtn');
 b.setAttribute('aria-pressed',String(on));
 b.querySelector('span').textContent=on?'已固定':'固定表格';
 b.title=on?'取消固定表格':'固定表格，只滚动下方内容';
 window.scrollTo(0,0);
 updateNav();
 requestAnimationFrame(()=>{if(queue.length){syncSummary();draw3D();channels()}updateNav()})
};
document.addEventListener('wheel',e=>{
 if($('start').hidden||!pinned()||e.defaultPrevented||e.ctrlKey||e.shiftKey||e.target.closest('#reviewPane,dialog,#filterMenu,select')||fullscreenTarget())return;
 const list=$('summaryTable');
 if(list.contains(e.target)&&list.scrollHeight>list.clientHeight+1)return;
 const panel=$('summary');
 if(panel.contains(e.target)&&panel.scrollHeight>panel.clientHeight+1)return;
 $('reviewPane').scrollTop+=e.deltaY*(e.deltaMode===1?18:e.deltaMode===2?$('reviewPane').clientHeight:1)
},{passive:true});
let timer=0;
function pause(){clearTimeout(timer);state.running=false}
function tick(){
 clearTimeout(timer);
 if(state.running)timer=setTimeout(()=>step(1,true),4000)
}
function play(){
 if(state.running)return pause();
 if($('deck').hidden||queue.length<2)return;
 state.running=true;
 tick()
}
function step(offset,auto=false){
 if(!queue.length)return;
 const i=position+offset;
 selectRow((i+queue.length)%queue.length,null,auto);
 if(auto)tick()
}
function fullscreenTarget(){return document.fullscreenElement||document.querySelector('.expanded')}
async function full(el){
 if(document.fullscreenElement){await document.exitFullscreen();return}
 if(el.classList.contains('expanded')){el.classList.remove('expanded');document.body.style.overflow='';fsSync();return}
 try{await el.requestFullscreen()}catch{el.classList.add('expanded');document.body.style.overflow='hidden';fsSync()}
}
$('tdrFull').onclick=()=>full($('reflection'));
function fsSync(){
 $('big3d').textContent=fullscreenTarget()===$('view3d')?'退出':'全屏';
 $('tdrFull').textContent=fullscreenTarget()===$('reflection')?'退出全屏':'全屏';
 requestAnimationFrame(()=>{draw3D();channels()})
}
document.addEventListener('fullscreenchange',fsSync);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
document.addEventListener('keydown',e=>{
 if($('start').hidden||!queue.length||menuField||$('method').open||$('setRef').open||e.altKey||e.ctrlKey||e.metaKey)return;
 if(e.code==='Escape'&&document.querySelector('.expanded'))return full(fullscreenTarget());
 if(['SELECT','INPUT','TEXTAREA'].includes(e.target.tagName)||e.code==='Space'&&e.target.closest('button,summary,a'))return;
 if(e.key==='ArrowUp'||e.key==='ArrowDown'){
   if(e.defaultPrevented||e.shiftKey||e.target.isContentEditable||fullscreenTarget())return;
   const table=$('summaryTable'),bounds=table.getBoundingClientRect();
   if(bounds.bottom<=document.querySelector('header').getBoundingClientRect().bottom||bounds.top>=innerHeight)return;
   if(e.target.closest('.scrollbox')&&!table.contains(e.target))return;
   e.preventDefault();
   const next=clamp(position+(e.key==='ArrowUp'?-1:1),0,queue.length-1);
   if(next!==position){
     if(e.target.closest('#summaryTable button,#dqStrip button'))table.focus({preventScroll:true});
     selectRow(next)
   }
   return
 }
 let bound=$('deck').getBoundingClientRect();
 if([$('view3d'),$('reflection')].includes(fullscreenTarget()))return;
 if((e.code==='Space'||e.code==='KeyF')&&(bound.bottom<(pinned()?$('reviewPane').getBoundingClientRect().top:70)||bound.top>innerHeight-40)&&!fullscreenTarget())return;
 if($('deck').hidden&&['Space','KeyF'].includes(e.code))return;
 if(e.code.startsWith('Arrow')&&e.target.closest('.scrollbox')&&e.target.closest('.scrollbox').scrollWidth>e.target.closest('.scrollbox').clientWidth)return;
 if(['Space','ArrowLeft','ArrowRight','KeyF'].includes(e.code)){
   e.preventDefault();
   if(e.code==='Space')play();else if(e.code==='KeyF')full($('deck'));else step(e.code==='ArrowLeft'?-1:1)
 }
});
let tx=0,ty=0;$('eyeFrames').addEventListener('touchstart',e=>{tx=e.touches[0].clientX;ty=e.touches[0].clientY},{passive:true});
$('eyeFrames').addEventListener('touchend',e=>{let d=e.changedTouches[0].clientX-tx;if(Math.abs(d)>65&&Math.abs(d)>Math.abs(e.changedTouches[0].clientY-ty)*1.25)step(d>0?-1:1)},{passive:true});
let resize;
window.addEventListener('resize',()=>{clearTimeout(resize);resize=setTimeout(()=>{draw3D();channels()},80)});
new ResizeObserver(()=>draw3D()).observe($('view3d'));
let paneFrame=0;
new ResizeObserver(()=>{
 cancelAnimationFrame(paneFrame);
 if(pinned())paneFrame=requestAnimationFrame(()=>{if(queue.length)reflection(current())})
}).observe($('reviewPane'));
new IntersectionObserver(e=>{if(!e[0].isIntersecting&&state.running&&!fullscreenTarget())pause()}).observe($('deck'));
init();
initInspection();
