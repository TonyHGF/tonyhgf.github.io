'use strict';
(() => {
const $ = sel => document.querySelector(sel);
const $$ = sel => Array.from(document.querySelectorAll(sel));
const html = val => String(val ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// 网页能读取浏览器首选语言。系统与浏览器语言不同时，以浏览器为准。
function setTitle(){
 const language = navigator.languages?.[0] || navigator.language || Intl.DateTimeFormat().resolvedOptions().locale;
 const english = /^en(-|$)/i.test(language);
 const title = english ? 'BME BP Equipment Booking' : 'BME BP 设备预约';
 $('h1').textContent=title;
 $('h1').lang=english?'en':'zh-CN';
 document.title=title;
}
setTitle();
window.addEventListener('languagechange',setTitle);

const iconButton = (key,act,label,arg='') => {
 const symbol = {left:'‹',right:'›',x:'×',zoom:'放大',trash:'删除'}[key];
 return `<button type="button" class="icon control-${key}" data-act="${act}" data-key="${html(arg)}" aria-label="${label}" title="${label}">${symbol}</button>`;
};
const pad = v => String(v).padStart(2,'0');
// 日期用上海当地的 YYYY-MM-DD 表示。日历运算借用 UTC，避免浏览器时区和夏令时改变日期。
const dateKey = d => d.toISOString().slice(0,10);
const asDate = s => new Date(s+'T00:00:00Z');
const stepDay = (s,n) => { const d=asDate(s); d.setUTCDate(d.getUTCDate()+n); return dateKey(d); };
const dow = s => (asDate(s).getUTCDay()+6)%7;
const monday = s => stepDay(s,-dow(s));
const numDay = s => +s.slice(-2);
const month = s => +s.slice(5,7);
const first = s => s.slice(0,7)+'-01';
const monthStep = (s,n) => {
 const d=asDate(first(s)); d.setUTCMonth(d.getUTCMonth()+n+1,0);
 d.setUTCDate(Math.min(numDay(s),d.getUTCDate())); return dateKey(d);
};
const span = (start,n) => Array.from({length:n},(_,i)=>stepDay(start,i));
const wnames='一二三四五六日';
const ym = s => `${s.slice(0,4)}年${month(s)}月`;
const fullDate = s => `${ym(s)}${numDay(s)}日 周${wnames[dow(s)]}`;
const time = m => `${pad(Math.floor(m/60))}:${pad(m%60)}`;
const mins = s => +s.slice(0,2)*60+Number(s.slice(3));
function now() {
 const d=new Date(Date.now()+8*3600000);
 return {date:dateKey(d),t:d.getUTCHours()*60+d.getUTCMinutes()};
}
const uid = () => 'r'+secureId(16);
const spots = window.EEG_POSITIONS;
// 切换设备时需同步核对服务端导联数与实物帽孔。
const channelCount = 16;
const usable = sites => Array.isArray(sites) && sites.length===channelCount && new Set(sites).size===channelCount &&
 sites.every(n=>spots.some(([point])=>point===n));
const colors = [
 ['#3976ed','#e6efff','#1e54b6'],['#8a60df','#f0eaff','#7044bc'],['#10a58c','#dcf6ef','#087969'],['#ec9136','#fff0de','#ac5d13'],
 ['#e65f94','#ffe9f2','#a93064'],['#3a99cd','#e3f6fd','#176387'],
 ['#5969ce','#ecedff','#3d4ca2'],['#3e9b66','#e5f6e9','#226944'],['#c86844','#ffebe2','#a44124'],
 ['#3c8697','#e1f1f6','#1f6273']
];
// 只保存随机生成的浏览器凭证。预约、课题组和自建方案一律从服务器读取。
const apiBase=location.hostname==='127.0.0.1'||location.hostname==='localhost' ? '' : 'https://45.32.93.88:8443';
const keyName='bme-bp-booking.owner.v1';
const secureId=bytes=>Array.from(crypto.getRandomValues(new Uint8Array(bytes)),v=>v.toString(16).padStart(2,'0')).join('');
function browserKey(){
 try{
   let key=localStorage.getItem(keyName);
   if(!key){
     key=secureId(32);
     localStorage.setItem(keyName,key);
   }
   return /^[a-f0-9]{64}$/.test(key)?key:'';
 }catch{return '';}
}
let db={revision:-1,items:[],plans:[],mine:[]};
let writing=false,reading=false;
const mine=id=>db.mine.includes(id);
function setAccess(enabled){
 for(const el of $$('.work,nav,.floating,.phone-create'))el.inert=!enabled;
}
function errorBox(message){
 const dlg=$('dialog[open]:last-of-type');
 if(!dlg){
   toast(message);
   return;
 }
 let box=dlg.querySelector('.api-error');
 if(!box){
   box=document.createElement('p');box.className='api-error';box.setAttribute('role','alert');
   dlg.querySelector('.modal-body').prepend(box);
 }
 box.textContent=message;
 box.scrollIntoView({block:'nearest'});
}
function acceptState(state){
 if(state.revision<=db.revision)return;
 const firstLoad=db.revision===-1;
 db=state;
 const focus=$('#query')===document.activeElement ? $('#query').selectionStart : null;
 const detail=$('dialog.detail[open]');
 if(detail && detail.dataset.snapshot!==JSON.stringify(findEntry(detail.dataset.entryId))){
   for(const d of $$('dialog[open]').reverse())d.close();
   toast('预约已变更，日历已刷新');
 }
 if(firstLoad){setAccess(true);$('#side').inert=false;}
 show();
 if(focus!=null && $('#query')){$('#query').focus();$('#query').setSelectionRange(focus,focus);}
 const form=$('#booking');
 if(form)form.dispatchEvent(new Event('input'));
 refreshPlanOptions();
}
async function request(change){
 const owner=browserKey();
 if(change && !owner)throw new Error('请允许浏览器保存网站数据，以便之后修改或取消预约。');
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),14500);
 try{
   const headers=owner?{'X-Booking-Key':owner}:{};
   const opts={method:change?'POST':'GET',headers,cache:'no-store',credentials:'omit',signal:controller.signal};
   if(change){headers['Content-Type']='application/json';opts.body=JSON.stringify(change);}
   const response=await fetch(apiBase+(change?'/api/change':'/api/state'),opts);
   if(response.status===429)throw new Error('操作较频繁，请稍后重试。');
   const result=await response.json();
   if(!response.ok){
     if(result.state)acceptState(result.state);
     throw new Error(result.error||'无法完成操作，请重试。');
   }
   if(!Number.isInteger(result.revision)||!Array.isArray(result.mine))throw new Error('暂时无法读取排期。');
   return result;
 } catch(err){
   if(err.name==='AbortError'||err.name==='SyntaxError'||err instanceof TypeError)
     throw new Error(change?'未收到保存确认。请刷新日历核对后再试。':'暂时无法读取预约，请检查网络后重试。');
   throw err;
 } finally {clearTimeout(timer);}
}
async function refresh(){
 if(writing||reading||document.hidden)return;
 reading=true;
 try{
   const result=await request();
   if(!writing)acceptState(result);
 } catch(err){
   if(db.revision<0){
     $('#main').innerHTML=`<div class="empty"><p>${html(err.message)}</p><button class="btn" id="retry">重新加载</button></div>`;
     $('.work').inert=false;
     $('#side').inert=true;
     $('#retry').onclick=()=>{$('#side').inert=false;setAccess(false);refresh();};
   }else if(!$('dialog[open]'))toast(err.message);
 } finally {reading=false;}
}
async function changeServer(kind,id,value){
 if(writing || db.revision<0)return false;
 const dlg=$$('dialog[open]').at(-1);
 const action=value?'save':'delete';
 const oldRevision=db.revision;
 const relevant=value || (kind==='item'?findEntry(id):findPlan(id));
 if(!relevant)return false;
 writing=true;
 dlg?.querySelector('.api-error')?.remove();
 if(dlg)dlg.inert=true;
 try {
   const updated=await request({kind,action,id,value,revision:oldRevision});
   db=updated;
   if(kind==='plan')renderSide();
   return true;
 }catch(err){
   errorBox(err.message);
   return false;
 }finally{
   writing=false;
   if(dlg)dlg.inert=false;
 }
}

const small = matchMedia('(max-width:760px), (max-width:960px) and (max-height:520px) and (pointer:coarse)');
let active=now().date, miniDate=active, page='calendar', view='week', hidden=new Set(), search='';
let fullDay=false;
let lastScroll=null;
const entries=()=>db.items;
const groupNames=()=>Array.from(new Set(db.items.map(e=>e.group))).sort((a,b)=>a.localeCompare(b,'zh-CN'));
const hiddenLayouts=new Set();
const visible=()=>entries().filter(e=>!hidden.has(e.person)&&!hiddenLayouts.has(layoutKey(e.sites)));

const allPlans=()=>db.plans.filter(p=>usable(p.sites));
const authorOf=p=>p.author?.trim()||'未署名';
const planLabel=p=>p.name+' · '+authorOf(p);
const findEntry=id=>entries().find(r=>r.id===id);
const findPlan=id=>allPlans().find(r=>r.id===id);
// 按预约保存的实际点位分组，忽略选择顺序、署名和方案名。用全部排期分色，筛选不会改变颜色。
const layoutKey=sites=>[...new Set(sites)].sort().join(',');
let layouts=new Map();
function indexLayouts(){
 const names=new Map();
 for(const plan of allPlans()){
   const key=layoutKey(plan.sites);
   if(!names.has(key))names.set(key,[]);
   names.get(key).push(plan.name);
 }
 const sets=new Map(entries().map(r=>[layoutKey(r.sites),r.sites]));
 const used=new Set();
 layouts=new Map();
 let custom=0;
 for(const key of [...sets.keys()].sort()){
   let seed=0;
   for(const ch of key)seed=(Math.imul(seed,31)+ch.charCodeAt(0))>>>0;
   let index=seed%colors.length;
   if(used.size<colors.length){
     while(used.has(index))index=(index+1)%colors.length;
   }else index=used.size;
   used.add(index);
   const hue=((index-colors.length)*137.508+60)%360;
   const [accent,wash,ink]=colors[index]||[`hsl(${hue} 64% 44%)`,`hsl(${hue} 74% 92%)`,`hsl(${hue} 66% 28%)`];
   const name=names.get(key)?.join(' / ')||`自定义排布 ${++custom}`;
   layouts.set(key,{name,sites:sets.get(key),style:`--accent:${accent};--wash:${wash};--ink:${ink}`});
 }
}
const paint=sites=>layouts.get(layoutKey(sites))?.style||'';
function toast(t){
 const el=$('#message'); el.textContent=t; el.classList.add('shown');
 clearTimeout(toast.timer); toast.timer=setTimeout(()=>el.classList.remove('shown'),3200);
}
function drawer(open){
 document.body.classList.toggle('drawer',open);
 $('[data-act=sidebar]').setAttribute('aria-expanded',open);
 if(!open)closeFilters();
}
// 每个菜单内多选，两组筛选同时生效。冲突检测仍读取完整预约集合。
function makeFilter(id,label,unit,excluded){
 const root=$('#'+id+'s'),toggle=$('#'+id+'-toggle'),list=$('#'+id+'-list');
 let options=[];
 function expand(open){
   list.hidden=!open;
   toggle.setAttribute('aria-expanded',open);
   if(open)list.scrollIntoView({block:'nearest'});
 }
 function summary(){
   const selected=options.filter(o=>!excluded.has(o.key));
   const count=selected.length,all=count===options.length;
   const text=!options.length?'暂无'+label:all?'全部'+label:!count?'未选择'+label:
      count===1?selected[0].name:`已选择 ${count} ${unit}`;
   $('#'+id+'-summary').textContent=text;
   toggle.title=all?text:selected.map(o=>o.name).join('、')||text;
   toggle.disabled=!options.length;
   const master=list.querySelector('.all-people input');
   master.checked=all;master.indeterminate=!all&&count>0;
 }
 function render(rows){
   root.hidden=page==='plans';
   options=rows;
   const valid=new Set(rows.map(o=>o.key));
   for(const k of excluded)if(!valid.has(k))excluded.delete(k);
   list.innerHTML=`<label class="all-people"><input type="checkbox" id="all-${id}s">全选<small>${rows.length} ${unit}</small></label>
   <div class="people">${rows.map(o=>{
     const check=`<input type="checkbox" name="${id}" value="${html(o.key)}" ${excluded.has(o.key)?'':'checked'}>`;
     if(!o.style)return `<label>${check}<span>${html(o.name)}</span></label>`;
     return `<div class="layout-row" style="${o.style}"><label>${check}<i class="layout-dot"></i><span>${html(o.name)}</span></label><button data-act="layout-preview" data-key="${html(o.key)}" aria-label="查看${html(o.name)}的电极位置">点位</button></div>`;
   }).join('')}</div>`;
   summary();
 }
 toggle.onclick=()=>{const open=list.hidden;closeFilters();expand(open);};
 list.onchange=e=>{
   if(e.target.id==='all-'+id+'s'){
     excluded.clear();
     if(!e.target.checked)for(const o of options)excluded.add(o.key);
     list.querySelectorAll('input[name]').forEach(c=>c.checked=e.target.checked);
   }else if(e.target.checked)excluded.delete(e.target.value);
   else excluded.add(e.target.value);
   summary();renderMini();
   if(page==='calendar')calendar();else if(page==='records')renderRows();
 };
 return {root,toggle,list,expand,render};
}
const byPerson=makeFilter('applicant','申请人','人',hidden);
const byLayout=makeFilter('montage','电极排布','种',hiddenLayouts);
const filters=[byPerson,byLayout];
function closeFilters(){for(const f of filters)f.expand(false);}
for(const event of ['click','focusin'])document.addEventListener(event,e=>{
 for(const f of filters)if(!f.root.contains(e.target))f.expand(false);
},true);

function renderMini(){
 const start=monday(first(miniDate));
 const len=month(stepDay(start,35))===month(miniDate)?42:35;
 const dates=span(start,len);
 const set=new Set(visible().map(r=>r.date));
 const days=dates.map(d=>{
   const cls=[month(d)!==month(miniDate)?'outside':'',d===now().date?'today':'',d===active?'chosen':'',set.has(d)?'busy':''].join(' ');
   return `<button class="${cls}" data-act="date" data-key="${d}" aria-label="${fullDate(d)}" aria-pressed="${active===d}"><span>${numDay(d)}</span></button>`;
 }).join('');
 $('#mini').innerHTML=`<div class="minihead"><b>${ym(miniDate)}</b><div>${iconButton('left','mini','上个月','-1')}${iconButton('right','mini','下个月','1')}</div></div>
 <div class="smallcal">${[...wnames].map(n=>`<span>${n}</span>`).join('')}${days}</div>`;
}
function renderSide(){
 indexLayouts();
 byPerson.render([...new Set(entries().map(r=>r.person))].sort((a,b)=>a.localeCompare(b,'zh-CN')).map(name=>({key:name,name})));
 byLayout.render([...layouts].map(([key,o])=>({key,...o})));
 renderMini();
}
function show(opts={}){
 cancelDrag();
 drawer(false);renderSide();
 $$('nav button').forEach(b=>{if(b.dataset.key===page)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
 if(page==='calendar') calendar(opts);
 else if(page==='records') records();
 else plans();
}
function go(d,opts={}) {active=d;miniDate=d;page='calendar';show(opts);}
function calendar({focus,reset=false}={}){
 cancelDrag();
 const old=$('#hours');
 if(old) lastScroll=old.scrollTop;
 const displays={day:'日',week:'周',month:'月'};
 const title=small.matches?ym(active):view==='day'?ym(active)+numDay(active)+'日':view==='month'?ym(active):weekTitle(active);
 const bar=`<div class="bar"><div class="bar-start"><h2>${title}</h2>
   <div class="turn">${iconButton('left','turn','上一个'+displays[view],'-1')}${iconButton('right','turn','下一个'+displays[view],'1')}</div>
   <button class="btn todaybtn" data-act="today">今天</button></div>
   ${view==='month'?'':'<span class="selection-help">拖动空白时段选择时间</span>'}
   <div class="seg">${Object.entries(displays).map(([k,name])=>`<button data-act="view" aria-label="${name}视图" data-key="${k}" aria-pressed="${view===k}">${name}</button>`).join('')}</div>
 </div>`;
 const items=visible();
 $('#main').className='calendar';
 $('#main').innerHTML=bar+(view==='month'?monthGrid(items):agenda(items));
 if(view==='month'){
   if(small.matches)fitMonth();
 }else{
   const grid=$('#hours');
   if(!small.matches){
     const unit=parseFloat(getComputedStyle(grid).getPropertyValue('--hour'));
     const top=focus!=null?Math.max(0,(focus/60-.65)*unit):7.65*unit;
     grid.scrollTop=reset||lastScroll==null||focus!=null?top:lastScroll;
     if(view==='week' && grid.scrollWidth>grid.clientWidth) grid.scrollLeft=(grid.scrollWidth-60)/7*Math.max(0,dow(active)-1);
   }
   clockLine();
   attachGridDrag(grid);
 }
}
function weekTitle(d) {
 const s=monday(d),e=stepDay(s,6);
 if(month(e)===month(s)) return ym(s);
 return s.slice(0,4)!==e.slice(0,4)?`${ym(s)}–${ym(e)}`:`${ym(s)}–${month(e)}月`;
}
function monthGrid(items) {
 const start=monday(first(active)), days=span(start,month(stepDay(start,35))===month(active)?42:35);
 return `<div class="monthbox"><div class="weeknames">${[...wnames].map(n=>`<span>周${n}</span>`).join('')}</div><div class="months" style="--weeks:${days.length/7}">${days.map(d=>{
 const a=items.filter(r=>r.date===d);
 return `<div class="mcell ${month(d)!==month(active)?'outside':''} ${d===now().date?'today':''}" data-act="day" data-key="${d}">
 <button class="daynum" data-act="day" data-key="${d}" aria-label="${fullDate(d)}">${numDay(d)}</button>
 ${a.slice(0,3).map(r=>`<button style="${paint(r.sites)}" class="month-event" title="${html(r.person)} · ${time(r.start)}–${time(r.end)}" data-act="details" data-key="${r.id}"><time>${time(r.start)}</time> <b>${html(r.person)}</b></button>`).join('')}
 ${small.matches?`<button class="more-day" data-act="day" data-key="${d}" data-count="${a.length}" hidden></button>`:a.length>3?`<span>+${a.length-3}</span>`:''}</div>`;
 }).join('')}</div></div>`;
}
// 月历按实际格高决定可放几条。额外预约从日期或 +N 进入日视图。
function fitMonth(){
 const cell=$('.mcell');
 if(!cell)return;
 const compact=cell.clientHeight<55;
 $('.months').classList.toggle('dense-month',compact);
 const limit=Math.max(1,Math.min(3,Math.floor((cell.clientHeight-26)/(compact?17:32))));
 for(const more of $$('.more-day')){
   const extra=Number(more.dataset.count)-limit;
   more.hidden=extra<=0;
   more.textContent=extra>0?'+'+extra:'';
   more.setAttribute('aria-label',fullDate(more.dataset.key)+'，查看全部预约');
   more.parentElement.querySelectorAll('.month-event').forEach((b,i)=>b.hidden=i>=limit);
 }
}
if('ResizeObserver' in window){
 const monthLayout=new ResizeObserver(()=>{if(small.matches && page==='calendar' && view==='month')fitMonth();});
 monthLayout.observe($('#main'));
}
// 日、周共用同一个分钟坐标系。常用窗口自动容纳清早和深夜的预约，点「全天」可选 00:00 至 24:00。
function windowFor(days,items){
 if(!small.matches || fullDay)return {from:0,to:1440};
 let from=480,to=1320;
 for(const e of items){
   if(!days.includes(e.date))continue;
   from=Math.min(from,Math.floor(e.start/60)*60);
   to=Math.max(to,Math.ceil(e.end/60)*60);
 }
 return {from,to};
}
function minutesAt(col,y){
 const box=col.getBoundingClientRect();
 const from=+col.dataset.from,to=+col.dataset.to;
 return from+clamp((y-box.top)/box.height,0,1)*(to-from);
}
function agenda(items){
 const days=view==='week'?span(monday(active),7):[active];
 const today=now().date;
 const {from,to}=windowFor(days,items),hours=(to-from)/60;
 const dates=small.matches?span(monday(active),7):days;
 const dayHeads=dates.map(d=>`<button data-act="day" data-key="${d}" aria-label="${fullDate(d)}" class="day-head ${d===today?'today':''} ${d===active?'active-date':''}"><span>${small.matches?'':'周'}${wnames[dow(d)]}</span><b>${small.matches && numDay(d)===1?month(d)+'/1':numDay(d)}</b></button>`).join('');
 const labels=Array.from({length:hours+(small.matches?1:0)},(_,i)=>`<span>${i||small.matches?time(from+i*60):''}</span>`).join('');
 const cols=days.map(d=>`<div class="day-col ${dow(d)>4?'weekend':''} ${d===today?'today':''}" data-date="${d}" data-from="${from}" data-to="${to}">
 ${items.filter(e=>e.date===d).map(r=>eventCard(r,from,to)).join('')}
 ${d===today?'<div id="now-line"></div>':''}</div>`).join('');
 const corner=small.matches?`<button class="all-day" data-act="hours" aria-label="显示全天" aria-pressed="${fullDay}">全天</button>`:'<span class="zone">GMT+8</span>';
 return `<div id="hours" class="${view}"><div class="timeline" style="--count:${days.length};--slots:${hours}">
   <div class="heads">${corner}${dayHeads}${view==='day'&&!small.matches?'<span class="touch-help">长按滑动选时</span>':''}</div>
   <div class="grid-days"><div class="times">${labels}</div>${cols}</div>
 </div></div>`;
}
function eventCard(r,from,to){
 const len=r.end-r.start;
 const label=`${r.title}，${time(r.start)} 至 ${time(r.end)}，${r.person}，${r.group}`;
 if(small.matches){
   return `<button class="entry" data-act="details" data-key="${r.id}" aria-label="${html(label)}" title="${html(label)}" style="${paint(r.sites)};top:calc(${(r.start-from)/(to-from)*100}% + 1px);height:calc(${len/(to-from)*100}% - 2px)">
   <span>${html(r.person)}</span><small>${time(r.start)}${view==='day'?'–'+time(r.end):''}</small><strong>${html(r.title)}</strong></button>`;
 }
 return `<button class="entry ${len<85?'short':''} ${len<55?'tiny':''}" data-act="details" data-key="${r.id}" aria-label="${html(label)}" title="${html(label)}" style="${paint(r.sites)};top:calc(${r.start/1440*100}% + 2px);height:calc(${len/1440*100}% - 4px)">
 <strong>${html(r.title)}</strong><small>${time(r.start)} – ${time(r.end)}</small><span><em>${html(r.person)}</em></span></button>`;
}
function clockLine(){
 const el=$('#now-line'); if(!el)return;
 const t=now(),{date,from,to}=el.parentNode.dataset;
 el.hidden=date!==t.date || t.t<+from || t.t>=+to;
 if(!el.hidden)el.style.top=(t.t-from)/(to-from)*100+'%';
}
setInterval(clockLine,30000);

function modal(title,body,buttons='',cls='') {
 const dlg=document.createElement('dialog');
 const id=uid();
 dlg.className=cls;
 dlg.setAttribute('aria-labelledby',id);
 dlg.innerHTML=`<header class="modal-head"><h2 id="${id}">${title}</h2>${iconButton('x','close','关闭')}</header><div class="modal-body">${body}</div>${buttons?`<footer>${buttons}</footer>`:''}`;
 // 手机上先展示完整表单，用户点输入框后才调出软键盘。
 if(small.matches)dlg.querySelectorAll('input[autofocus]').forEach(input=>input.removeAttribute('autofocus'));
 dlg.addEventListener('cancel',e=>{if(writing)e.preventDefault();});
 dlg.addEventListener('close',()=>dlg.remove(),{once:true});
 document.body.appendChild(dlg);
 dlg.showModal();
 return dlg;
}
const cancel='<button class="btn" data-act="close">取消</button>';
function ask(title,text,yes,cb) {
 const revision=db.revision;
 const d=modal(title,`<div class="explain">${html(text)}</div>`,cancel+`<button class="danger solid" id="yes">${yes}</button>`,'compact');
 d.querySelector('#yes').onclick=()=>{d.close();if(revision!==db.revision){errorBox('排期已更新，请重新确认。');return;}cb();};
}
function help(){
 const dlg=modal('使用帮助',`<div class="instructions">
 <b>共享范围</b><p>持有链接的人可查看排期、申请人、课题组和实验内容。请勿填写受试者身份、联系方式或其他敏感信息。</p>
 <b>查看排期</b><p>时间均为北京时间。手机周历默认显示 08:00–22:00，有早晚预约会自动扩展。点「全天」可切换 24 小时，点日期可查看当天安排。日历按电极位置组合配色，点选顺序不影响颜色。可同时筛选申请人和电极排布，点「点位」查看排布。</p>
 <b>滑动选时</b><p>在日视图或周视图的空白处上下拖动，手机上请先长按。以 15 分钟为一步，松手后填入表单。也可以点击空白时段快速预约。</p>
 <b>调整时间</b><p>拖动时间条两端修改起止时间，拖动中间可以整体移动。可直接输入精确时间，结束时间 00:00 表示当天午夜。</p>
 <b>设备交接</b><p>与前后预约相隔 30 分钟以内时，会提醒你确认交接时间。重叠时请重新选时。</p>
 <b>选择电极</b><p>点击头皮图选满 ${channelCount} 个位置，或套用已有方案后调整。点位图参考 MNE 的扩展 10-10 布局，密集处略作调整。使用前请核对实际帽孔。</p>
 <b>可复用电极方案</b><p>在方案页新建，或在预约选点后点击「存为方案」。保存时填写方案名称，作者姓名选填，其他人可查看、复用和另存。修改方案不会改变已提交的预约。</p>
 <b>修改与取消</b><p>请使用提交时的设备和浏览器编辑或取消预约。清除网站数据、更换浏览器或退出无痕窗口后，原有编辑权限会丢失。筛选隐藏的预约仍占用相应时段。</p>
 </div>`, '<button class="primary" data-act="close">知道了</button>','compact');
}
// 时间单位是分钟，绝对分钟用于比对相邻日期的预约；拖动只在当前日期内进行。
const STEP=15, NOTICE=30;
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const snap=m=>Math.round(m/STEP)*STEP;
const dayBase=date=>asDate(date).getTime()/60000;
function duration(m){
 const h=Math.floor(m/60),rest=m%60;
 return (h?h+' 小时':'')+(rest?(h?' ':'')+rest+' 分钟':'');
}
function checkSlot(slot,all){
 const origin=dayBase(slot.date);
 const from=origin+slot.start, to=origin+slot.end;
 let previous,next;
 for(const other of all){
   if(other.id===slot.id)continue;
   const base=dayBase(other.date);
   const a=base+other.start,b=base+other.end;
   if(from<b && to>a)return {hit:other,near:[]};
   if(b<=from && from-b<=NOTICE && (!previous || previous.gap>from-b))
     previous={other,gap:from-b,side:'上一场'};
   if(a>=to && a-to<=NOTICE && (!next || next.gap>a-to))
     next={other,gap:a-to,side:'下一场'};
 }
 return {near:[previous,next].filter(Boolean)};
}
function gapText(row){
 return row.gap===0?'没有间隔':`间隔 ${row.gap} 分钟`;
}
function describeSlot(slot,near){
 return near.map(row=>{
   const o=row.other;
   const day=o.date===slot.date?'':(o.date<slot.date?'前一天 ':'次日 ');
   return `${row.side} · ${o.person}　${day}${time(o.start)}–${time(o.end)}，${gapText(row)}`;
 });
}

// 为同一次手势只创建一个预览。鼠标按下即拖，触屏短划保持原生滚动。
let cancelDrag=()=>{};
function attachGridDrag(grid){
 const stepAt=(col,y)=>snap(minutesAt(col,y));
 let drag=null, blockClick=false;
 const headers=grid.querySelector('.heads');
 function clean(){
   const d=drag;
   if(!d)return;
   drag=null;
   clearTimeout(d.timer);
   cancelAnimationFrame(d.frame);
   d.band?.remove();d.tip?.remove();
   grid.classList.remove('dragging');
   if(d.pointer!=null && d.col.hasPointerCapture(d.pointer))d.col.releasePointerCapture(d.pointer);
 }
 cancelDrag=()=>{
   if(drag)blockClick=true;
   clean();
 };
 function draw(){
   const d=drag, col=d.col;
   const from=+col.dataset.from,to=+col.dataset.to;
   const m=stepAt(col,d.y);
   let start=Math.min(d.anchor,m),end=Math.max(d.anchor,m);
   if(start===end){
     if((d.y<d.y0 && start>from) || end===to)start-=STEP;
     else end+=STEP;
   }
   const date=col.dataset.date;
   const box=col.getBoundingClientRect();
   if(d.start!==start || d.end!==end){
     d.start=start;d.end=end;
     const state=checkSlot({date,start,end},d.entries);
     const style=state.hit?'overlap':state.near.length?'near':'available';
     d.band.dataset.kind=d.tip.dataset.kind=style;
     d.band.style.top=(start-from)/(to-from)*100+'%';
     d.band.style.height=(end-start)/(to-from)*100+'%';
     let note=duration(end-start);
     if(state.hit)note='与已有预约重叠';
     else if(state.near.length===2){
       const [prev,next]=state.near;
       note=prev.gap===next.gap?(prev.gap?'前后各隔 '+prev.gap+' 分钟':'前后均无间隔'):
         '前后分别隔 '+prev.gap+'、'+next.gap+' 分钟';
     }else if(state.near.length)note=state.near[0].side+gapText(state.near[0]);
     d.tip.firstElementChild.textContent=`${time(start)} – ${time(end)}`;
     d.tip.lastElementChild.textContent=note;
   }
   const minY=headers.getBoundingClientRect().bottom;
   const maxY=grid.getBoundingClientRect().bottom;
   const x=box.left+box.width/2-d.tip.offsetWidth/2;
   const bubbleAbove=d.y-d.tip.offsetHeight-(d.touch?35:13);
   const y=bubbleAbove<minY ? d.y+22 : bubbleAbove;
   d.tip.style.left=clamp(x,7,window.innerWidth-d.tip.offsetWidth-7)+'px';
   d.tip.style.top=clamp(y,minY+3,maxY-d.tip.offsetHeight-3)+'px';
 }
 function scrollEdge(){
   if(!drag?.band)return;
   const minY=headers.getBoundingClientRect().bottom+26;
   const maxY=grid.getBoundingClientRect().bottom-26;
   const y=drag.y;
   const delta=y<minY?y-minY:y>maxY?y-maxY:0;
   const old=grid.scrollTop;
   if(delta)grid.scrollTop+=clamp(delta*.22,-10,10);
   if(grid.scrollTop!==old)draw();
   drag.frame=requestAnimationFrame(scrollEdge);
 }
 function activate(){
   if(!drag || !grid.isConnected)return;
   const d=drag;
   d.entries=entries();
   d.band=document.createElement('div');
   d.band.className='selection-band';
   d.col.appendChild(d.band);
   d.tip=document.createElement('div');
   d.tip.className='selection-tip';
   d.tip.innerHTML='<b></b><span></span>';
   document.body.appendChild(d.tip);
   grid.classList.add('dragging');
   draw();
   if(!small.matches)d.frame=requestAnimationFrame(scrollEdge);
 }
 function start(target,point,touch){
   blockClick=false;
   clean();
   const col=target.closest('.day-col');
   if(!col || target.closest('.entry'))return;
   drag={col,touch,x0:point.clientX,y0:point.clientY,y:point.clientY,anchor:stepAt(col,point.clientY)};
   if(touch){
     drag.touchId=point.identifier;
     drag.timer=setTimeout(activate,330);
   }else{
     drag.pointer=point.pointerId;
     col.setPointerCapture(point.pointerId);
   }
 }
 function finish(y){
   if(!drag?.band){clean();return;}
   drag.y=y;draw();
   const {col,start,end}=drag;
   blockClick=true;
   clean();
   booking({range:{date:col.dataset.date,start,end}});
 }
 grid.addEventListener('click',e=>{
   if(blockClick && e.detail){blockClick=false;e.preventDefault();e.stopPropagation();}
 },true);
 grid.addEventListener('pointerdown',e=>{
   if(e.button===0 && e.pointerType!=='touch' && e.isPrimary)start(e.target,e,false);
 });
 grid.addEventListener('pointermove',e=>{
   if(!drag || drag.pointer!==e.pointerId)return;
   drag.y=e.clientY;
   if(drag.band)draw();
   else if(Math.abs(drag.y-drag.y0)>=4)activate();
 });
 grid.addEventListener('pointerup',e=>{if(drag?.pointer===e.pointerId)finish(e.clientY);});
 for(const type of ['pointercancel','lostpointercapture'])grid.addEventListener(type,e=>{
   if(drag?.pointer===e.pointerId)cancelDrag();
 });
 grid.addEventListener('touchstart',e=>{
   if(e.touches.length!==1){clean();return;}
   start(e.target,e.touches[0],true);
 },{passive:true});
 grid.addEventListener('touchmove',e=>{
   if(!drag?.touch)return;
   const p=e.touches[0];
   if(!p || e.touches.length!==1 || p.identifier!==drag.touchId){clean();return;}
   if(!drag.band){
     if(Math.hypot(p.clientX-drag.x0,p.clientY-drag.y0)>7)clean();
     return;
   }
   if(!e.cancelable){clean();return;}
   e.preventDefault();drag.y=p.clientY;draw();
 },{passive:false});
 grid.addEventListener('touchend',e=>{
   if(!drag?.touch)return;
   if(drag.band && e.cancelable)e.preventDefault();
   finish(e.changedTouches[0].clientY);
 },{passive:false});
 grid.addEventListener('touchcancel',clean);
 grid.addEventListener('contextmenu',e=>{if(drag?.touch)e.preventDefault();});
}
window.addEventListener('blur',()=>cancelDrag());
document.addEventListener('keydown',e=>{if(e.key==='Escape')cancelDrag();});

// 表单内时间轴与日期及两项原生时间输入同步，支持拖动端点或整体移动。
const rangeMarkup=`<div class="time-panel">
 <div class="time-meta"><span id="time-hint" aria-live="polite"></span><span class="busy-label">已有预约</span></div>
 <div class="range-area"><div class="range-track">
  <div class="range-busy"></div>
  <div class="range-fill" data-handle="move"></div>
  <div role="slider" tabindex="0" class="knob start" data-handle="start" aria-label="调整开始时间"></div>
  <div role="slider" tabindex="0" class="knob end" data-handle="end" aria-label="调整结束时间"></div>
 </div></div>
 <div class="ticks"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div>
 </div>`;
function rangeControl(form,check,notify){
 const panel=form.querySelector('.time-panel'),track=panel.querySelector('.range-track');
 const fill=track.querySelector('.range-fill'),area=panel.querySelector('.range-area');
 const busy=track.querySelector('.range-busy'), hint=panel.querySelector('#time-hint');
 const left=track.querySelector('.start'),right=track.querySelector('.end');
 const from=form.elements.start,to=form.elements.end;
 const percent=m=>m/1440*100+'%';
 const at=x=>{const box=track.getBoundingClientRect();return (x-box.left)*1440/box.width;};
 let last, current, checkedDate, drag;
 function redraw(r,all,status){
   current=r;
   if(all!==last || checkedDate!==r.date){
     const rows=all.filter(other=>other.id!==r.id && other.date===r.date);
     busy.innerHTML=rows.map(o=>`<i style="left:${percent(o.start)};width:${percent(o.end-o.start)}" title="${time(o.start)}–${time(o.end)} · ${html(o.person)}"></i>`).join('');
     checkedDate=r.date;last=all;
   }
   const valid=r.start<r.end && r.start>=0 && r.end<=1440;
   panel.dataset.kind=status;
   hint.textContent=valid?`${time(r.start)} – ${time(r.end)}　${duration(r.end-r.start)}`:'请调整开始和结束时间';
   form.querySelector('.date-label').textContent=r.date?`${month(r.date)}月${numDay(r.date)}日 周${wnames[dow(r.date)]}`:'选择日期';
   form.querySelector('.start-label').textContent=from.value||'--:--';
   form.querySelector('.end-label').textContent=r.end===1440?'24:00':to.value||'--:--';
   const a=Number.isFinite(r.start)?r.start:0,b=Number.isFinite(r.end)?r.end:1440;
   fill.style.left=left.style.left=percent(a);right.style.left=percent(b);
   fill.style.width=percent(Math.max(0,b-a));
   for(const [el,value,lo,hi] of [[left,a,0,Math.max(a,b-1)],[right,b,Math.min(a+1,b),1440]]){
     el.setAttribute('aria-valuenow',value);
     el.setAttribute('aria-valuemin',lo);el.setAttribute('aria-valuemax',hi);
     el.setAttribute('aria-valuetext',time(value));
   }
 }
 function update(part,x,a,b){
   if(part==='start')a=clamp(x,0,Math.max(0,b-1));
   if(part==='end')b=clamp(x,Math.min(1440,a+1),1440);
   if(part==='move'){
     const delta=clamp(x,-a,1440-b);
     a+=delta;b+=delta;
   }
   from.value=time(a);to.value=time(b%1440);
   check();
 }
 function move(x){
   const {part,anchor,a,b}=drag;
   const value=at(x);
   const target=anchor==null?snap(value):snap(value-anchor)+(part==='move'?0:part==='start'?a:b);
   if(part==='start' && target>=b)update(part,Math.max(0,b-STEP),a,b);
   else if(part==='end' && target<=a)update(part,Math.min(1440,a+STEP),a,b);
   else update(part,target,a,b);
 }
 area.addEventListener('pointerdown',e=>{
   if(!e.isPrimary || e.button!==0 || drag)return;
   e.preventDefault();
   const a=Number.isFinite(current.start)?current.start:0;
   const b=Number.isFinite(current.end)?current.end:1440;
   const x=at(e.clientX);
   // 小屏触摸时浏览器可能把中间短条的触点分给临近手柄，以实际坐标判断。
   const handle=x>a && x<b?'move':document.elementFromPoint(e.clientX,e.clientY)?.dataset.handle;
   const part=handle||(Math.abs(x-a)<=Math.abs(x-b)?'start':'end');
   drag={part,a,b,id:e.pointerId,anchor:handle?x:null};
   area.setPointerCapture(e.pointerId);
   area.classList.add('sliding');
   if(!handle)move(e.clientX);
 });
 area.addEventListener('pointermove',e=>{if(e.pointerId===drag?.id)move(e.clientX);});
 function finish(e){
   if(e.pointerId!==drag?.id)return;
   if(e.type==='pointerup')move(e.clientX);
   else {from.value=time(drag.a);to.value=time(drag.b%1440);check();}
   drag=null;
   area.classList.remove('sliding');
   if(e.type==='pointerup')notify();
 }
 for(const event of ['pointerup','pointercancel','lostpointercapture'])area.addEventListener(event,finish);
 area.addEventListener('keydown',e=>{
   const handle=e.target.dataset.handle;
   if(!['start','end'].includes(handle))return;
   const {start:a,end:b}=current;
   const v=handle==='start'?a:b;
   const d=e.shiftKey?1:STEP;
   const values={ArrowLeft:v-d,ArrowDown:v-d,ArrowUp:v+d,ArrowRight:v+d,Home:0,End:1440};
   if(!(e.key in values))return;
   e.preventDefault(); update(handle,values[e.key],a,b);
 });
 area.addEventListener('keyup',e=>{if(/^(Arrow|Home|End)/.test(e.key))notify();});
 return redraw;
}

function freeSlot(date,at) {
 const busy=entries().filter(e=>e.date===date);
 let a=at??540;
 if(at==null && date===now().date) a=Math.max(a,Math.ceil(now().t/30)*30);
 if(at==null) {
   for(const e of busy) if(e.start<a+120 && e.end>a) a=e.end;
   if(a>=1440) return freeSlot(stepDay(date,1));
 }
 const next=busy.find(r=>r.start>a);
 return {date,start:a,end:Math.min(a+120,1440,next?.start??1440)};
}
let draft=null;
function booking({date=active,at,range,record,sites=[]}={}) {
 drawer(false);
 const v=record||range||freeSlot(date,at);
 const requested=record?.sites||sites;
 draft={sites:usable(requested)?[...requested]:[]};
 const dlg=modal(record?'编辑预约':'新建预约',`
 <form id="booking">
   <label class="field title-field">实验名称<input autofocus required name="title" maxlength="45" placeholder="例如，运动想象实验" value="${html(v.title)}"></label>
   <div class="pair">
     <label class="field">申请人<input name="person" maxlength="26" required placeholder="填写姓名" value="${html(v.person)}"></label>
     <label class="field">课题组<input name="group" required maxlength="32" placeholder="填写课题组" list="labs" autocomplete="off" value="${html(v.group)}"></label>
   </div>
   <datalist id="labs">${groupNames().map(g=>`<option value="${html(g)}"></option>`).join('')}</datalist>
   <div class="triple">
     <label class="field">实验日期<span aria-hidden="true" class="date-label"></span><input type="date" name="date" required min="1900-01-01" max="9998-12-31" value="${v.date}"></label>
     <label class="field">开始时间<span aria-hidden="true" class="start-label"></span><input name="start" type="time" required value="${time(v.start)}"></label>
     <label class="field">结束时间<span aria-hidden="true" class="end-label"></span><input name="end" type="time" required value="${time(v.end%1440)}"></label>
   </div>
   ${rangeMarkup}
   <div id="nearby" role="status" hidden></div>
   <div id="conflict" role="alert" hidden></div>
   <div class="field site-field">电极排布<div class="site-actions">
    <button type="button" id="pick" data-act="pick"></button>
    <select class="quick-plan" aria-label="直接套用可复用电极方案" hidden></select>
   </div></div>
   <label class="field info-field"><span>实验内容 <small>选填</small></span><textarea name="content" rows="3" maxlength="800" placeholder="简述实验任务，请勿填写受试者信息">${html(v.content)}</textarea></label>
   <div class="note privacy">预约详情公开，请使用同一浏览器修改或取消。</div>
 <div id="form-error" role="alert" hidden></div>
 </form>`,`${cancel}<button class="primary" type="submit" form="booking">${record?'保存修改':'提交预约'}</button>`,'editor');
 const form=dlg.querySelector('form');
 const conflict=dlg.querySelector('#conflict'),err=dlg.querySelector('#form-error');
 draft.dlg=dlg;
 const quick=form.querySelector('.quick-plan');
 fillPlanMenu(quick,'套用方案');
 quick.onchange=()=>{
   const chosen=findPlan(quick.value);quick.value='';
   if(!chosen)return;
   draft.sites=[...chosen.sites];draft.template=chosen.id;
   updatePick();err.hidden=true;
 };
 for(const input of form.querySelectorAll('.triple input')){
   input.addEventListener('click',()=>{
     if(!small.matches || !input.showPicker)return;
     try{input.showPicker();}catch{/* 保留浏览器原生输入方式 */}
   });
 }
 updatePick();
 const nearby=dlg.querySelector('#nearby');
 let acknowledged='',pending=null,cachedDB=null,all;
 const redraw=rangeControl(form,check,notify);
 function check(){
   const f=Object.fromEntries(new FormData(form).entries());
   const r={...f,start:mins(f.start),end:f.end==='00:00'?1440:mins(f.end),sites:draft.sites,id:record?.id||uid()};
   // 编辑时忽略自身，按完整预约集合比较。日历的申请人筛选不影响判断。
   if(cachedDB!==db){all=entries();cachedDB=db;}
   const valid=f.date && f.start && f.end && r.start<r.end;
   const {hit,near}=valid?checkSlot(r,all):{near:[]};
   const reason=!valid?'请选择完整时段，结束时间需晚于开始时间。':hit?`时间冲突 · ${time(hit.start)}–${time(hit.end)} 已由${hit.person}预约。`:'';
   conflict.textContent=reason;conflict.hidden=!reason;
   const lines=describeSlot(r,near);
   nearby.textContent=lines.join('\n');nearby.hidden=!near.length;
   redraw(r,all,reason?'overlap':near.length?'near':'available');
   const signature=near.length?JSON.stringify([r.date,r.start,r.end,lines]):'';
   if(signature!==acknowledged)acknowledged='';
   pending=near.length?{signature,r,lines}:null;
   return reason?null:r;
 }
 function notify(submit=false){
   if(!pending || pending.signature===acknowledged || $('dialog.alert-gap[open]'))return false;
   const {signature,r,lines}=pending;
   const warning=modal('预约间隔提醒',`<p class="gap-time">${fullDate(r.date)}　${time(r.start)} – ${time(r.end)}</p>
   <div class="gap-items">${lines.map(line=>`<p>${html(line)}</p>`).join('')}</div>
   <p class="gap-tip">两场实验的间隔不超过 ${NOTICE} 分钟，请确认有足够时间清理和交接设备。</p>`,
   `<button class="btn" data-act="close">调整时间</button><button class="primary">${submit?'确认并保存':'继续填写'}</button>`,'compact alert-gap');
   warning.querySelector('button.primary').onclick=()=>{
     acknowledged=signature;
     warning.close();
     if(submit)form.requestSubmit();
   };
   warning.addEventListener('close',()=>{
     if(dlg.open && acknowledged!==signature){
       const handle=dlg.querySelector('.knob.start');
       handle.focus({preventScroll:true});handle.scrollIntoView({block:'nearest'});
     }
   },{once:true});
   return true;
 }
 form.oninput=()=>{err.hidden=true;check();};
 form.onchange=check;
 check();
 if(range || at!=null)notify();
 form.onsubmit=async e=>{
   e.preventDefault();
   const r=check();
   if(!r){conflict.scrollIntoView({block:'nearest'});return;}
   if(record && JSON.stringify(findEntry(record.id))!==JSON.stringify(record)){
     err.textContent='这条预约已在其他设备更改或取消，请关闭后重新查看。';
     err.hidden=false;err.scrollIntoView({block:'nearest'});return;
   }
   for(const name of ['title','person','group','content']){
     r[name]=r[name].trim();
     if(!r[name] && name!=='content'){form.elements[name].focus();err.textContent='请填写实验名称、申请人和课题组。';err.hidden=false;return;}
   }
   if(!usable(r.sites)){err.textContent=`请选择 ${channelCount} 个电极位置。`;err.hidden=false;$('#pick').focus();return;}
   if(notify(true))return;
   if(!await changeServer('item',r.id,r))return;
   hidden.delete(r.person);hiddenLayouts.delete(layoutKey(r.sites));
   dlg.close();
   if(view==='month')view=small.matches?'day':'week';
   go(r.date,{focus:r.start});
   toast(record?'预约已更新':'已添加到日历');
 };
}
function updatePick(){
 const sites=draft.sites;
 const matches=p=>p.sites.length===sites.length && sites.every(n=>p.sites.includes(n));
 const preset=allPlans().find(p=>p.id===draft.template&&matches(p))||allPlans().find(matches);
 draft.dlg.querySelector('#pick').innerHTML=sites.length?`${mapSvg(sites)}<span><b>${html(preset?.name||'自定义排布')}</b><small>${sites.slice(0,7).join('、')} …</small></span><em>调整</em>`:`<span>选择电极排布</span>`;
}
function details(id){
 const r=findEntry(id);if(!r)return;
 const dlg=modal('预约详情',`<div class="summary" style="${paint(r.sites)}">
 <span class="pill">${html(r.group)}</span>
 <h3>${html(r.title)}</h3><div class="layout-caption"><i class="layout-dot"></i>${html(layouts.get(layoutKey(r.sites))?.name)}</div>
 <p>${fullDate(r.date)}　${time(r.start)} – ${time(r.end)}</p>
 <p>申请人　${html(r.person)}</p>
 ${r.content?`<div class="description">${html(r.content)}</div>`:''}
 </div><div class="info-montage"><div>${mapSvg(r.sites,false,true)}</div><div><b>电极排布</b><p>${r.sites.join('、')}</p><button class="link" data-act="inspect" data-key="${id}">查看大图 </button></div></div>`,
 `${!mine(id)?'':`<button class="danger push" data-act="remove" data-key="${id}">取消预约</button><button class="btn" data-act="edit" data-key="${id}">编辑预约</button>`}${usable(r.sites)?`<button class="primary" data-act="reuse" data-key="${id}">复用排布预约</button>`:''}`,'detail');
 dlg.dataset.entryId=id;
 dlg.dataset.snapshot=JSON.stringify(r);
}
// 预览图和可交互的选点界面按同一份坐标绘制，预约与方案都只保留点位名。
function mapSvg(sites,interactive=false,labeled=false) {
 const dots=spots.map(([name,x,y])=>{
   const on=sites.includes(name);
   return `<g transform="translate(${x*300} ${y*300})" class="point ${on?'on':''}" ${interactive?`data-act="spot" data-key="${name}" tabindex="0" role="button" aria-pressed="${on}" aria-label="${name}"`:''}>
   ${interactive?'<circle class="hot" r="22"/>':''}<circle class="spot" r="${interactive||labeled?19.6:on?14:8.5}"/>
   ${interactive||labeled?`<text y="1" text-anchor="middle" dominant-baseline="central" font-size="${name.length>3?13.2:15.8}">${name}</text>`:''}</g>`;
 }).join('');
 return `<svg class="scalp ${interactive?'live':''} ${labeled?'labeled':''}" viewBox="-337 -346 674 665" ${interactive?'role="group" aria-label="10-10 电极位置"':'aria-hidden="true"'}>
  <g class="outline"><path d="M-294-53 C-344-86 -342 77 -294 52M294-53 C344-86 342 77 294 52M-37-295 Q-12-326 -6-333 Q0-338 6-333 Q12-326 37-295"/>
  <circle r="300" fill="#f7faff"/></g>
  <g class="guides"><path d="M0-300V300M-300 0H300"/><circle r="220"/><circle r="109"/></g>${dots}</svg>`;
}
let picker;
function choose({mode='book',plan=null,sites=[]}={}) {
 const initial=plan?plan.sites:sites;
 picker={mode,plan,sites:[...initial],size:channelCount,past:[]};
 const preview=mode==='inspect';
 const panel=modal(preview?(plan?'方案详情':'电极排布详情'):mode==='plan'?(plan?'编辑可复用电极方案':'新建可复用电极方案'):'选择电极排布',`
 <div class="chooser">
 <div class="diagram">
   <div class="diagram-top"><b>10-10 电极图</b> <span>俯视 · 鼻尖朝上</span>${iconButton('zoom','zoom','放大或缩小电极图')}</div>
   <div class="map-scroll"><div id="map-holder">${mapSvg(initial,!preview,preview)}</div></div>
   <p class="note">位置为示意，实际可用孔位请以实验室的脑电帽为准。</p>
 </div>
 <div class="controls">
 ${mode==='plan'?planFields('plan-name','plan-author',plan?.name,plan?.author):''}
 ${preview && plan?`<div class="plan-info"><b>${html(plan.name)}</b><p class="plan-author">作者　${html(authorOf(plan))}</p></div>`:''}
 ${preview?'':'<label class="field" id="plan-selector" hidden>快速套用方案<select id="presets"></select></label>'}
 <div class="picked"><div><b id="selected"></b>${preview?'':`<button class="link chip-toggle" aria-expanded="false" aria-controls="chips" data-act="chips">点位清单</button><button class="link" data-act="undo">撤销</button><button class="link" data-act="clear">清空</button>`}</div>
 <div class="progress"><i></i></div><div id="chips"></div></div>
 <div id="pick-note" class="note" role="status"></div></div></div>`,
 preview?'<button class="primary" data-act="close">关闭</button>':`${mode==='book'?`<button class="link push" data-act="save-as">存为方案</button>`:''}${cancel}<button class="primary" data-act="confirm-sites">${mode==='book'?'确认排布':'保存方案'}</button>`,'picker');
 picker.dlg=panel;
 panel.dataset.mode=mode;
 const select=panel.querySelector('#presets');
 if(select){
   refreshPlanOptions();
   select.onchange=()=>{const p=findPlan(select.value);if(p){picker.template=p.id;changeSites(p.sites);}select.value='';};
 }
 redrawPoints();
}
function planFields(nameId,authorId,name='',author=''){
 return `<label class="field">方案名称<input id="${nameId}" maxlength="30" required value="${html(name)}" placeholder="填写方案名称" autofocus></label>
 <label class="field"><span>作者姓名 <small>选填</small></span><input id="${authorId}" maxlength="26" value="${html(author)}" placeholder="留空显示为未署名" autocomplete="off"></label>`;
}
function fillPlanMenu(select,caption){
 const available=allPlans();
 select.replaceChildren(new Option(caption,''),...available.map(p=>new Option(planLabel(p),p.id)));
 select.disabled=available.length===0;
 select.hidden=select.disabled;
}
function refreshPlanOptions(){
 const quick=$('#booking .quick-plan');
 if(quick)fillPlanMenu(quick,'套用方案');
 const select=$('#presets');
 if(select){
   fillPlanMenu(select,'选择方案');
   $('#plan-selector').hidden=select.disabled;
 }
}
function changeSites(next){
 const p=picker;
 if(next.join()===p.sites.join())return;
 p.past.push({sites:p.sites});
 p.sites=[...next];redrawPoints();
}
function toggleSpot(n){
 const p=picker;
 if(p.sites.includes(n))changeSites(p.sites.filter(s=>s!==n));
 else if(p.sites.length<p.size)changeSites(p.sites.concat(n));
 else {$('#pick-note').textContent='已选满，请先取消一个点位再添加。';$('#pick-note').classList.add('warn');}
}
function redrawPoints(){
 const {size,sites,mode,past,dlg}=picker;
 const complete=usable(sites);
 for(const g of dlg.querySelectorAll('[data-act=spot]')){
   const on=sites.includes(g.dataset.key);
   g.setAttribute('aria-pressed',on);g.classList.toggle('on',on);
 }
 $('#selected').textContent=mode==='inspect'?'电极位置':`已选 ${sites.length} / ${size}`;
 $('.progress').hidden=mode==='inspect';
 $('.progress i').style.width=Math.min(sites.length/size*100,100)+'%';
 $('#chips').innerHTML=sites.length?sites.map(n=>mode==='inspect'?`<span>${n}</span>`:`<button data-act="unpick" data-key="${n}" aria-label="取消 ${n}">${n} ×</button>`).join(''):'<small>点击头皮图选择电极，再次点击可取消。</small>';
 const note=$('#pick-note');
 note.classList.remove('warn');
 note.classList.remove('saved');
 note.textContent='仅保存位置，不指定导线顺序。';
 for(const b of dlg.querySelectorAll('[data-act=confirm-sites],[data-act=save-as]'))b.disabled=!complete;
 if(mode!=='inspect'){
   dlg.querySelector('[data-act=undo]').disabled=!past.length;
   dlg.querySelector('[data-act=clear]').disabled=!sites.length;
 }
}
async function savePlan(nameInput,authorInput,id){
 const value=nameInput.value.trim(),author=authorInput.value.trim();
 if(!value){nameInput.focus();return '请先填写方案名称。';}
 if(id && JSON.stringify(findPlan(id))!==JSON.stringify(picker.plan))return '该方案已在其他设备变更，请关闭后重新查看。';
 if(allPlans().some(p=>p.name===value && p.id!==id))return '该名称已使用，请换一个名称。';
 const plan={name:value,author,id:id||uid(),sites:[...picker.sites]};
 return await changeServer('plan',plan.id,plan)?'':'方案未保存，请核对后重试。';
}
function saveAs(){
 const d=modal('存为可复用电极方案',`<div class="alias-fields">${planFields('plan-alias','alias-author')}<p class="note">其他人可复用该方案。填写的作者姓名将公开显示。</p><div class="warn" role="alert"></div></div>`,cancel+'<button class="primary" id="save-alias">保存</button>','compact');
 const input=d.querySelector('#plan-alias'),author=d.querySelector('#alias-author');
 input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('#save-alias').click();};
 author.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('#save-alias').click();};
 $('#save-alias').onclick=async ()=>{
  const err=await savePlan(input,author);
  if(err){d.querySelector('.warn').textContent=err;return;}
  d.close();
  refreshPlanOptions();
  $('#pick-note').textContent='方案已保存。';
  $('#pick-note').classList.add('saved');
  if(page==='plans')plans();
 };
}

function records(){
 $('#main').className='other';
 $('#main').innerHTML=`<div class="bar"><h2>预约记录</h2><button class="btn" data-act="download">导出 CSV</button></div>
 <div class="searchrow"><label><input type="search" aria-label="搜索预约" id="query" placeholder="搜索实验、姓名、课题组或日期" value="${html(search)}"></label>
</div>
 <div id="results"></div>`;
 $('#query').oninput=e=>{search=e.target.value;renderRows();};
 renderRows();
}
function rows(){
 return visible().filter(e=>[e.date,e.person,e.title,e.group,e.content].join(' ').toLowerCase().includes(search.trim().toLowerCase())).reverse();
}
function renderRows(){
 const list=rows();
 $('#results').innerHTML=`<p class="count">共 ${list.length} 条预约</p>${list.length?`<div class="table"><div class="row thead"><span>日期与时间</span><span>实验名称</span><span>申请人</span><span>课题组</span></div>
 ${list.map(r=>`<button class="row" data-act="details" data-key="${r.id}" style="${paint(r.sites)}">
 <span>${r.date}<small>${time(r.start)} – ${time(r.end)}</small></span>
 <strong>${html(r.title)}</strong><span>${html(r.person)}</span><span class="pill">${html(r.group)}</span></button>`).join('')}</div>`:'<div class="empty">没有符合当前筛选条件的记录</div>'}`;
 $('[data-act=download]').disabled=!list.length;
}
function download(){
 const lines=[['日期','开始时间','结束时间','实验名称','实验内容','申请人','课题组','导联数','电极位置'],...rows().map(r=>[r.date,time(r.start),time(r.end),r.title,r.content,r.person,r.group,r.sites.length,r.sites.join(' ')])];
 const csv=lines.map(line=>line.map(v=>{const s=String(v);return '"'+(/^\s*[=+\-@]/.test(s)?"'":'')+s.replace(/"/g,'""')+'"';}).join(',')).join('\r\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));a.download='脑电预约记录-'+now().date+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}
function plans(){
 $('#main').className='other';
 const list=allPlans();
 $('#main').innerHTML=`<div class="bar"><h2>可复用电极方案</h2><button class="btn" data-act="make-plan">新建方案</button></div>
 ${list.length?`<p class="intro">在 10-10 点位图上选取 ${channelCount} 个位置，使用前请核对实际帽孔。</p>`:'<div class="empty plan-empty"><h3>还没有保存的方案</h3><p>点击「新建方案」，或在预约时选好电极后点击「存为方案」。</p></div>'}
 <div class="plans">${list.map(p=>`<article>
 <div class="plan-title"><h3>${html(p.name)}</h3><span>${mine(p.id)?'我的方案':'共享方案'}</span></div>
 <p class="plan-author">作者　${html(authorOf(p))}</p>
 <button class="preview" data-act="plan-preview" data-key="${p.id}" aria-label="查看${html(p.name)}">${mapSvg(p.sites,false,true)}</button>
 <div>${!mine(p.id)?'':iconButton('trash','drop-plan','删除方案',p.id)}<button class="link" data-act="plan-edit" data-key="${p.id}">${!mine(p.id)?'基于此新建':'编辑方案'}</button>
 <button class="btn" data-act="use" data-key="${p.id}">使用此方案</button></div>
 </article>`).join('')}</div>`;
}
document.addEventListener('click',async ev=>{
 const el=ev.target.closest('[data-act]');
 if(!el){
   const col=ev.target.closest('.day-col');
   if(col){
    const minute=Math.min(+col.dataset.to-1,Math.floor(minutesAt(col,ev.clientY)));
    let at=Math.floor(minute/30)*30;
    for(const r of entries())if(r.date===col.dataset.date && r.end<=minute)at=Math.max(at,r.end);
    booking({date:col.dataset.date,at});
   }
   return;
 }
 const {act,key:k}=el.dataset,dlg=el.closest('dialog');
 switch(act){
 case 'page':page=k;show();break;
 case 'help':drawer(false);help();break;
 case 'sidebar':drawer(!document.body.classList.contains('drawer'));break;
 case 'hide-side':drawer(false);break;
 case 'turn':go(view==='month'?monthStep(active,+k):stepDay(active,(view==='week'?7:1)*+k));break;
 case 'today':go(now().date,{reset:true});break;
 case 'hours':fullDay=!fullDay;calendar();break;
 case 'mini':miniDate=monthStep(miniDate,+k);renderSide();break;
 case 'date':if(small.matches)view='day';go(k);break;
 case 'day':view='day';go(k);break;
 case 'view':view=k;show();break;
 case 'new':booking({});break;
 case 'details':details(k);break;
 case 'close':dlg.close();break;
 case 'pick':choose({sites:draft.sites});break;
 case 'reuse':dlg.close();booking({sites:findEntry(k).sites});break;
 case 'edit':dlg.close();booking({record:findEntry(k)});break;
 case 'remove':ask('取消这条预约？',`将移除「${findEntry(k).title}」，释放该时段。`,'确认取消',async ()=>{
  if(await changeServer('item',k)){dlg.close();show();toast('预约已取消');}
 });break;
 case 'layout-preview':{const o=layouts.get(k);if(o)choose({mode:'inspect',sites:o.sites});break;}
 case 'inspect':choose({mode:'inspect',sites:findEntry(k).sites});break;
 case 'zoom':{
   const area=dlg.querySelector('.map-scroll'); area.classList.toggle('zoomed');
   area.scrollLeft=(area.scrollWidth-area.clientWidth)/2;area.scrollTop=(area.scrollHeight-area.clientHeight)/2;
   el.textContent=area.classList.contains('zoomed')?'缩小':'放大';break;
 }
 case 'spot':case 'unpick':toggleSpot(k);break;
 case 'chips':{
   const open=dlg.classList.toggle('list-open');
   el.setAttribute('aria-expanded',open);el.textContent=open?'收起清单':'点位清单';
   break;
 }
 case 'clear':changeSites([]);break;
 case 'undo':if(picker.past.length){Object.assign(picker,picker.past.pop());redrawPoints();}break;
 case 'save-as':saveAs();break;
 case 'confirm-sites':
   if(!usable(picker.sites))break;
   if(picker.mode==='book'){
     draft.sites=[...picker.sites];draft.template=picker.template||draft.template;updatePick();$('#form-error').hidden=true;
   }else{
     const err=await savePlan($('#plan-name'),$('#plan-author'),picker.plan?.id);
     if(err){$('#pick-note').textContent=err;$('#pick-note').classList.add('warn');return;}
     plans();toast('可复用电极方案已保存');
   }
   dlg.close();break;
 case 'download':download();break;
 case 'make-plan':choose({mode:'plan'});break;
 case 'plan-preview':choose({mode:'inspect',plan:findPlan(k)});break;
 case 'plan-edit':{
   const p=findPlan(k);choose({mode:'plan',plan:mine(p.id)?p:null,sites:p.sites});break;
 }
 case 'drop-plan':ask('删除这个方案？','已经保存的预约会保留自己的电极排布。','删除方案',async ()=>{
   if(await changeServer('plan',k)){plans();toast('方案已删除');}
 });break;
 case 'use':booking({sites:findPlan(k).sites});break;
 }
});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){
   const filter=filters.find(f=>!f.list.hidden);
   if(filter){closeFilters();filter.toggle.focus();}
   else drawer(false);
 }
 if((e.key==='Enter'||e.key===' ')&&e.target.matches('.live .point')){
   e.preventDefault();if(!e.repeat)toggleSpot(e.target.dataset.key);
 }
});
// 只在页面可见时同步。写入始终以服务端确认和最新版本为准。
small.addEventListener('change',()=>{if(db.revision>=0)show({reset:true});});
// 部分手机浏览器打开输入法后只缩小 visualViewport，弹窗的标题与提交按钮也要留在可见区域。
function fitKeyboard(){
 const screen=window.visualViewport;
 const root=document.documentElement;
 const visible=screen && small.matches && screen.scale===1 && innerHeight-screen.height>110;
 root.classList.toggle('keyboard-up',!!visible);
 if(!visible)return;
 root.style.setProperty('--visible-top',screen.offsetTop+'px');
 root.style.setProperty('--visible-height',screen.height+'px');
 const focused=document.activeElement;
 if(focused?.closest('dialog .modal-body'))focused.scrollIntoView({block:'nearest'});
}
window.visualViewport?.addEventListener('resize',fitKeyboard);
window.visualViewport?.addEventListener('scroll',fitKeyboard);
setAccess(false);
if(location.protocol==='file:'){
 location.replace('https://tonyhgf.github.io/bme-bp-booking/');
}else{
 refresh();
 document.addEventListener('visibilitychange',refresh);
 window.addEventListener('pageshow',e=>{if(e.persisted)refresh();});
 window.addEventListener('online',refresh);
 setInterval(refresh,60000);
}
})();
