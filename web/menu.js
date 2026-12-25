$('facets').innerHTML=Object.entries(facets).map(([key,opt])=>`<button class="facet" data-field="${key}" aria-label="筛选${opt.title}" aria-controls="filterMenu" aria-haspopup="dialog" aria-expanded="false"><span>${opt.title}</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4h12L8 11z"/></svg></button>`).join('');
const menu=$('filterMenu');
function closeMenu(focus=false){
 if(!menuField)return;
 const b=$('facets').querySelector('[data-field="'+menuField+'"]');
 b.setAttribute('aria-expanded','false');menuField='';draft=null;menu.hidden=true;
 if(focus)b.focus({preventScroll:true})
}
function placeMenu(){
 if(!menuField)return;
 const r=$('facets').querySelector('[data-field="'+menuField+'"]').getBoundingClientRect();
 const w=menu.offsetWidth;
 menu.style.left=clamp(r.left,8,innerWidth-w-8)+'px';
 const below=innerHeight-r.bottom-12,above=r.top-document.querySelector('header').offsetHeight-12;
 const up=below<270&&above>below;
 menu.style.maxHeight=Math.max(150,up?above:below)+'px';
 menu.style.top=(up?Math.max(6,r.top-6-menu.offsetHeight):r.bottom+5)+'px'
}
function draftUI(){
 menu.querySelectorAll('input[type=checkbox]').forEach(cb=>cb.checked=draft.has(cb.value));
 menu.querySelector('[data-op=apply]').disabled=!draft.size;
 menu.querySelector('[data-count]').textContent='已选 '+draft.size+' 项'
}
function openMenu(field){
 if(field===menuField){closeMenu(true);return}
 closeMenu();pause();menuField=field;
 const item=facets[field],visible=viewRows().filter(q=>matches(q,field));
 draft=new Set(filter.sets[field]||item.values);
 $('facets').querySelector('[data-field="'+field+'"]').setAttribute('aria-expanded','true');
 menu.innerHTML=`<div class="facetTitle"><b>${item.title}</b><span data-count></span></div>
  ${item.values.length>6?'<input type="search" id="listSearch" aria-label="查找筛选值" placeholder="查找筛选值">':''}
  <div class="facetTools"><button data-op="all">全选</button><button data-op="none">清空</button><button data-op="clear">取消本列筛选</button></div>
  <div class="valueList">${item.values.map(v=>`<div class="choice"><label><input type="checkbox" value="${v}"><span>${item.label(v)}</span><small>${visible.filter(q=>facetValues(q,field).includes(v)).length}</small></label><button data-only="${v}" aria-label="只选${item.label(v)}">只选</button></div>`).join('')}</div>
  <div class="facetFooter"><button data-op="cancel" class="outline">取消</button><button data-op="apply" class="solid">确定</button></div>`;
 menu.hidden=false;draftUI();placeMenu();
 (menu.querySelector('#listSearch')||menu.querySelector('input')).focus({preventScroll:true})
}
$('facets').onclick=e=>{const b=e.target.closest('button');if(b)openMenu(b.dataset.field)};
menu.oninput=e=>{
 if(e.target.type==='checkbox'){
  if(e.target.checked)draft.add(e.target.value);else draft.delete(e.target.value);
  draftUI()
 }else{
  const term=e.target.value.toUpperCase().trim();
  menu.querySelectorAll('.choice').forEach(row=>row.hidden=!row.querySelector('label span').textContent.toUpperCase().includes(term));
  placeMenu()
 }
};
menu.onclick=e=>{
 const b=e.target.closest('button');if(!b)return;
 const {op,only}=b.dataset,field=menuField;
 if(op==='cancel')return closeMenu(true);
 if(op==='all'||op==='none'){
  menu.querySelectorAll('.choice:not([hidden]) input').forEach(cb=>{if(op==='all')draft.add(cb.value);else draft.delete(cb.value)});
  draftUI();return
 }
 if(only)draft=new Set([only]);
 if(op==='clear'||draft.size===facets[field].values.length)delete filter.sets[field];
 else if(draft.size)filter.sets[field]=new Set(draft);
 else return;
 closeMenu(true);applyFilter()
};
document.addEventListener('pointerdown',e=>{if(menuField&&!menu.contains(e.target)&&!e.target.closest('#facets'))closeMenu()});
document.addEventListener('keydown',e=>{if(menuField&&e.key==='Escape'){e.preventDefault();closeMenu(true)}});
window.addEventListener('scroll',placeMenu,{passive:true});
window.addEventListener('resize',placeMenu);
