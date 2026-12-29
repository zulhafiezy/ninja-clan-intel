'use strict';
const $=id=>document.getElementById(id);
const fmt=n=>Number.isFinite(n)?n.toLocaleString('en-US'):'—';
const compact=n=>Number.isFinite(n)?n>=1000000?(n/1e6).toFixed(2)+'M':n>=1000?(n/1000).toFixed(1)+'K':String(n):'—';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dateMS=s=>Date.parse(s), dateFmt=(s)=>Number.isFinite(dateMS(s))?new Intl.DateTimeFormat('en-MY',{timeZone:'Asia/Kuala_Lumpur',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(s))+' MYT':'Unknown';
const shortTime=s=>new Intl.DateTimeFormat('en-MY',{timeZone:'Asia/Kuala_Lumpur',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(s));
const color=['#f4c16d','#71d6a9','#ac9fe8','#f17c69','#74bde6','#ffcfa2','#a9a7b8','#a6d58b'];
const int=n=>Number.isSafeInteger(n)&&n>=0;
function validate(d){
 if(!d||d.schemaVersion!==1||typeof d.season!=='string'||d.season.length>20||!Array.isArray(d.snapshots)||!d.snapshots.length||d.snapshots.length>10000)throw Error('Unsupported snapshot format.');
 const dates=new Set();
 for(const s of d.snapshots){
  if(!Number.isFinite(dateMS(s.capturedAt))||dates.has(s.capturedAt)||!Array.isArray(s.clans)||!s.clans.length||s.clans.length>1000)throw Error('Invalid or duplicate timestamp / clan collection.');
  dates.add(s.capturedAt);const ids=new Set();
  for(const c of s.clans){
   if(!int(c.id)||ids.has(c.id)||typeof c.name!=='string'||!c.name.trim()||c.name.length>150||!int(c.rank)||c.rank<1||!int(c.reputation)||!int(c.members)||!int(c.capacity)||c.members>c.capacity)throw Error('Invalid clan row.');
   ids.add(c.id);
  }
 }
 for(const [id,r] of Object.entries(d.rosters||{})){
  if(!/^\d+$/.test(id)||!Number.isFinite(dateMS(r.capturedAt))||!Array.isArray(r.members)||r.members.length>200)throw Error('Invalid roster.');
  validateMembers(r.members);
 }
 for(const q of Object.values(d.pastRosters||{}))for(const members of Object.values(q)){
  if(!Array.isArray(members)||members.length>200)throw Error('Invalid historical roster.');
  validateMembers(members);
 }
 for(const v of Object.values(d.history||{})){if(!Array.isArray(v)||v.length>100||v.some(x=>typeof x.season!=='string'||x.season.length>20||!int(x.reputation)||!int(x.rank)||!int(x.members)||!int(x.capacity)||x.members>x.capacity))throw Error('Invalid season history.')}
 return {...d,snapshots:[...d.snapshots].sort((a,b)=>dateMS(a.capturedAt)-dateMS(b.capturedAt))};
}
function validateMembers(members){const ids=new Set();for(const p of members){if(!int(p.id)||ids.has(p.id)||typeof p.name!=='string'||p.name.length>150||!int(p.level)||p.level>1000||!int(p.reputation))throw Error('Invalid member row.');ids.add(p.id);}}
function getLatest(d){return d.snapshots.at(-1)}
function deltas(d,id){const latest=getLatest(d),a=latest.clans.find(x=>x.id===id);if(!a)return null;for(let i=d.snapshots.length-2;i>=0;i--){const snap=d.snapshots[i],b=snap.clans.find(x=>x.id===id);if(b){const hours=(dateMS(latest.capturedAt)-dateMS(snap.capturedAt))/3600000;return {change:a.reputation-b.reputation,hours,previous:b,previousAt:snap.capturedAt};}}return null;}
function stats(m){return {n:m.length,max:m.filter(x=>x.level===80).length,low:m.filter(x=>x.level<=40).length,active:m.filter(x=>x.reputation>0).length,zero:m.filter(x=>x.reputation===0).length,total:m.reduce((a,x)=>a+x.reputation,0)}}
function rosterMovement(past,current){const p=new Set(past.map(x=>x.id)),c=new Set(current.map(x=>x.id));return {kept:current.filter(x=>p.has(x.id)),new:current.filter(x=>!p.has(x.id)),absent:past.filter(x=>!c.has(x.id))}}
function remaining(d,now=Date.now()){let end=dateMS(d.seasonEndEstimate);return Number.isFinite(end)?Math.max(0,(end-now)/86400000):null}
function catchup(gap,days){return Number.isFinite(days)&&days>0?Math.ceil(gap/days):null}
function elapsed(h){if(!Number.isFinite(h))return '—';return h<1?Math.max(1,Math.round(h*60))+'m':h<24?h.toFixed(1)+'h':(h/24).toFixed(1)+'d'}
function signed(n){return Number.isFinite(n)?(n>0?'+':'')+fmt(n):'—'}
const FEED='https://ninjakaizen.com/live/clan-ranking';
const ARCHIVE='https://raw.githubusercontent.com/zulhafiezy/ninja-clan-intel/main/data/rankings.json';
// Enable only after the source administrator confirms cross-origin access.
const DIRECT_APPROVED=false;
const END=Date.parse('2027-01-17T05:00:00Z');
const state={data:null,published:null,auto:null,selected:668,ninja:8369,chartIds:new Set([980,402,259,551,668]),imported:false,refreshing:false,archiveError:false,stream:null,live:null,livePrevious:null,liveMode:'off',liveTimer:null};
function normalizeEvent(rows){
 if(!Array.isArray(rows)||rows.length!==20)throw Error('Incomplete live ranking.');
 let prev=null,top=null;const ids=new Set();
 return rows.map((r,i)=>{
  if(!r||!int(r.id)||r.id===0||ids.has(r.id)||typeof r.name!=='string'||!r.name.trim()||r.name.length>150||!int(r.reputation)||!int(r.totalMembers)||!int(r.maxMembers)||r.maxMembers===0||r.maxMembers>1000||r.totalMembers>r.maxMembers)throw Error('Invalid live clan data.');
  ids.add(r.id);if(top===null)top=r.reputation;
  if((prev!==null&&r.reputation>prev)||r.gap!==top-r.reputation||r.interval!==(prev===null?0:prev-r.reputation))throw Error('Inconsistent live standings.');
  prev=r.reputation;return {id:r.id,name:r.name,rank:i+1,reputation:r.reputation,members:r.totalMembers,capacity:r.maxMembers};
 });
}
function validateArchive(a){
 if(!a||a.schemaVersion!==1||a.season!=='31'||a.source!==FEED||!a.latest||!a.previous||!Array.isArray(a.hourly)||a.hourly.length>500||!a.hourly.length)throw Error('Invalid automatic archive.');
 const byTime=new Map();for(const v of [...a.hourly,a.previous,a.latest]){
  if(!v||!Array.isArray(v.clans)||v.clans.length!==20||!Number.isFinite(dateMS(v.capturedAt))||dateMS(v.capturedAt)>=END)throw Error('Invalid archived event.');
  if(v.clans.some((c,i)=>c.rank!==i+1||(i>0&&c.reputation>v.clans[i-1].reputation)))throw Error('Invalid archived order.');
  byTime.set(v.capturedAt,v);
 }
 const v=validate({schemaVersion:1,season:'31',snapshots:[...byTime.values()]});
 if(dateMS(getLatest(v).capturedAt)!==dateMS(a.latest.capturedAt)||dateMS(a.previous.capturedAt)>=dateMS(a.latest.capturedAt))throw Error('Invalid archive chronology.');
 return {...a,snapshots:v.snapshots};
}
function mergeSnapshots(base,extra){
 const map=new Map(base.snapshots.map(s=>[dateMS(s.capturedAt),s]));
 for(const s of extra||[])map.set(dateMS(s.capturedAt),s);
 return {...base,snapshots:[...map.values()].sort((a,b)=>dateMS(a.capturedAt)-dateMS(b.capturedAt))};
}
function overlayLive(base){
 if(!state.live||dateMS(state.live.capturedAt)<=dateMS(getLatest(base).capturedAt))return base;
 return mergeSnapshots(base,[state.livePrevious,state.live].filter(s=>s&&dateMS(s.capturedAt)>dateMS(getLatest(base).capturedAt)));
}
function sameClans(a,b){return JSON.stringify(a)===JSON.stringify(b)}
function applyPublished(){
 if(state.imported||!state.published)return;
 state.data=overlayLive(state.published);renderAll();
}
function closeLive(mode='off'){
 if(state.stream){state.stream.close();state.stream=null}
 clearTimeout(state.liveTimer);state.liveTimer=null;state.liveMode=mode;
 // Retain last successful live snapshot until archive catches up. Status is
 // always explicitly disconnected, never label a disconnected feed as live.
 if(state.published&&!state.imported)applyPublished();
 else if(state.data)renderStatus();
}
function liveConnect(){
 if(state.imported||state.stream){closeLive('off');return}
 if(!DIRECT_APPROVED){state.liveMode='awaiting';if(state.data)renderStatus();return}
 if(!state.published||Date.now()>=END){state.liveMode='closed';if(state.data)renderStatus();return}
 if(typeof EventSource!=='function'){state.liveMode='unavailable';renderStatus();return}
 state.liveMode='connecting';renderStatus();
 const stream=new EventSource(FEED,{withCredentials:false});state.stream=stream;
 const timeout=()=>{clearTimeout(state.liveTimer);state.liveTimer=setTimeout(()=>{if(state.stream===stream)closeLive('unavailable')},20000)};
 timeout();
 stream.onmessage=e=>{
  if(state.stream!==stream||state.imported)return;
  if(Date.now()>=END){closeLive('closed');return}
  try{
   const clans=normalizeEvent(JSON.parse(e.data)),previous=state.live||getLatest(state.published);
   if(clans.reduce((a,c)=>a+c.reputation,0)<previous.clans.reduce((a,c)=>a+c.reputation,0)*.20)throw Error('Possible season reset.');
   const changed=!sameClans(previous.clans,clans),wasLive=state.liveMode==='live';
   if(changed&&state.live)state.livePrevious=state.live;
   state.live={capturedAt:new Date().toISOString(),clans};state.liveMode='live';timeout();
   if(changed||!wasLive||!state.data)applyPublished();
   else{state.data=overlayLive(state.published);renderStatus();}
  }catch{closeLive('unavailable')}
 };
 stream.onerror=()=>{if(state.stream===stream)closeLive('unavailable')};
}

function getPref(key,def){try{return JSON.parse(localStorage.getItem(key))??def}catch{return def}}
function setPref(key,v){try{localStorage.setItem(key,JSON.stringify(v))}catch{}}
function currentClan(){return getLatest(state.data).clans.find(c=>c.id===state.selected)}
function allClans(){return [...getLatest(state.data).clans].sort((a,b)=>a.rank-b.rank)}
function leader(){return allClans()[0]}
function chosenMembers(){return state.data.rosters?.[state.selected]?.members||[]}
function publicClan(c){return 'https://ninjakaizen.com/clan/'+encodeURIComponent(c.id)}
function publicNinja(id){return 'https://ninjakaizen.com/character/'+encodeURIComponent(id)}
function clanName(c){return '<a href="'+publicClan(c)+'" target="_blank" rel="noopener">'+esc(c.name)+'</a>'}
function deltaCell(c){let d=deltas(state.data,c.id);return '<td class="num '+(!d?'':d.change>0?'pos':d.change<0?'neg':'')+'" title="'+esc(d?'Compared with '+dateFmt(d.previousAt):'No earlier data')+'">'+signed(d?.change)+'</td>'}
function options(el,items,val){el.innerHTML=items.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join('');el.value=String(val)}
function kpi(label,value,hint){return '<div class="kpi"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong><small>'+esc(hint)+'</small></div>'}
function renderKpis(){const c=currentClan(),top=leader(),days=remaining(state.data),d=deltas(state.data,c.id),gap=top.reputation-c.reputation;$('kpis').innerHTML=kpi('My clan',c.name,c.members+'/'+c.capacity+' members')+kpi('Season rank','#'+c.rank,fmt(c.reputation)+' rep')+kpi('Gap to leader',compact(gap),c.rank===1?'Currently leading':'vs '+top.name)+kpi('Rep change',signed(d?.change),d?'In last observed '+elapsed(d.hours):'Awaiting next snapshot');}
function renderClock(){const days=remaining(state.data);if(days===null){$('countdown').textContent='Season end not verified';return}if(days<=0){$('countdown').textContent='Estimated season end reached';return}const h=Math.floor(days*24),m=Math.floor(days*1440)%60;$('countdown').textContent='~ '+Math.floor(h/24)+'d '+(h%24)+'h '+m+'m left';}
function renderStatus(){
 const latest=getLatest(state.data),age=(Date.now()-dateMS(latest.capturedAt))/60000;
 const live=!state.imported&&state.liveMode==='live'&&state.stream&&state.live===latest&&age<1;
 const automated=!state.imported&&state.auto&&state.auto.mode==='github-actions'&&dateMS(state.auto.latest.capturedAt)===dateMS(latest.capturedAt);
 const stale=age>(state.auto||state.live?30:1800);
 $('season').textContent='SEASON '+state.data.season;$('updated').textContent=dateFmt(latest.capturedAt);
 $('fresh').textContent=state.imported?'● LOCAL IMPORT':live?'● LIVE STREAM':stale?'● DATA STALE':automated?'● AUTO SNAPSHOT':'● SAVED SNAPSHOT';
 $('fresh').classList.toggle('stale',!live&&stale);$('fresh').classList.toggle('live',!!live);
 $('live-connect').textContent=state.stream?'■ Stop live':DIRECT_APPROVED?'◉ Try live feed':'◉ Live pending';
 $('live-connect').disabled=!DIRECT_APPROVED||state.imported||Date.now()>=END;
 let msg=state.imported?'Imported locally; automatic updates paused.':live?'Connected to official live stream.':automated?'GitHub Actions snapshot · scheduled every 10 min (may be delayed).':'Showing last verified saved data.';
 if(!state.imported&&!live){
  if(state.liveMode==='connecting')msg+=' Connecting to live feed…';
  else if(state.liveMode==='unavailable')msg+=' Direct live feed unavailable; using fallback.';
  else if(state.liveMode==='closed')msg+=' Season capture window closed.';
  else msg+=DIRECT_APPROVED?' Direct live ready to try.':' Direct live awaiting source permission.';
  if(state.archiveError)msg+=' Automatic archive could not be checked.'; else if(!automated&&state.auto?.mode==='seed')msg+=' Automatic capture pending authorization.';
  if(stale)msg+=' Data is stale.';
 }
 $('status').textContent=msg;renderClock();
}
function renderChart(){
 const d=state.data,clans=allClans().slice(0,9),snaps=d.snapshots;
 $('chart-controls').innerHTML=clans.map((c,i)=>'<button data-chart="'+c.id+'" aria-pressed="'+state.chartIds.has(c.id)+'"><i style="--color:'+color[i%color.length]+'"></i>'+esc(c.name)+'</button>').join('');
 let show=clans.filter(c=>state.chartIds.has(c.id));if(!show.length){$('chart').innerHTML='<p class="empty">Select a clan to display its trend.</p>';return}
 let vals=snaps.flatMap(s=>s.clans.filter(c=>show.some(a=>a.id===c.id)).map(c=>c.reputation));
 if(!vals.length){$('chart').innerHTML='<p class="empty">No verified observations yet.</p>';return}
 const W=660,H=250,ml=52,mr=15,mt=15,mb=40, hi0=Math.max(...vals),lo0=Math.min(...vals),spread=Math.max(1000,hi0-lo0),lo=Math.max(0,Math.floor((lo0-spread*.10)/1000)*1000),hi=Math.ceil((hi0+spread*.1)/1000)*1000;
 const ts=snaps.map(s=>dateMS(s.capturedAt)),t0=ts[0],t1=ts.at(-1);const x=t=>ml+(t1===t0?(W-ml-mr)/2:(t-t0)/(t1-t0)*(W-ml-mr));const y=v=>mt+(hi-v)/(hi-lo)*(H-mt-mb);
 let body='';for(let i=0;i<=4;i++){let v=lo+(hi-lo)*i/4,yy=y(v);body+='<line x1="'+ml+'" x2="'+(W-mr)+'" y1="'+yy+'" y2="'+yy+'" stroke="#3e3838" stroke-dasharray="3 5"/><text x="'+(ml-8)+'" y="'+(yy+3)+'" text-anchor="end">'+esc(compact(v))+'</text>'}
 let labels=new Set([0,snaps.length-1]);if(snaps.length>=4)for(let i=1;i<4;i++)labels.add(Math.round(i*(snaps.length-1)/4));for(let i of labels){let xx=x(ts[i]),lab=shortTime(snaps[i].capturedAt);body+='<line x1="'+xx+'" x2="'+xx+'" y1="'+mt+'" y2="'+(H-mb)+'" stroke="#3e3838"/><text x="'+xx+'" y="'+(H-mb+20)+'" text-anchor="'+(i===0&&snaps.length>1?'start':i===snaps.length-1&&snaps.length>1?'end':'middle')+'">'+esc(lab)+'</text>'}
 for(let c of show){const col=color[clans.findIndex(v=>v.id===c.id)%color.length];let path='',last=false,pts='';snaps.forEach((s,i)=>{let p=s.clans.find(a=>a.id===c.id);if(!p){last=false;return}let xx=x(ts[i]),yy=y(p.reputation);path+=(last?'L':'M')+xx+' '+yy+' ';last=true;pts+='<circle cx="'+xx+'" cy="'+yy+'" r="3.3" fill="'+col+'" stroke="#1d1b1c"><title>'+esc(c.name+' — '+fmt(p.reputation)+' · '+dateFmt(s.capturedAt))+'</title></circle>'});body+='<path d="'+path+'" fill="none" stroke="'+col+'" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>'+pts;}
 $('chart').innerHTML='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Actual captured reputation samples for selected clans">'+body+'</svg>';
 $('chart-note').textContent=snaps.length+' verified samples; long-term archive is hourly, with latest observations. Roster and history timestamps are separate.';
}
function renderRank(){
 const c=currentClan(),all=allClans(),top=leader(),days=remaining(state.data),query=$('clan-search').value.trim().toLowerCase();
 $('mini-rank').innerHTML='<table><thead><tr><th>#</th><th>Clan</th><th class="num">Total rep</th><th class="num">Δ prior</th></tr></thead><tbody>'+all.slice(0,6).map(x=>'<tr class="'+(x.id===c.id?'selected':'')+'"><td class="rank-no">'+x.rank+'</td><td class="name">'+clanName(x)+'</td><td class="num">'+fmt(x.reputation)+'</td>'+deltaCell(x)+'</tr>').join('')+'</tbody></table>';
 $('full-rank').innerHTML='<table><thead><tr><th>#</th><th>Clan</th><th class="num">Members</th><th class="num">Reputation</th><th class="num">Δ prior</th><th class="num">Gap</th><th class="num">Net catch-up/day</th></tr></thead><tbody>'+all.filter(x=>x.name.toLowerCase().includes(query)).map(x=>{let gap=top.reputation-x.reputation;return '<tr class="'+(x.id===c.id?'selected':'')+'"><td class="rank-no">'+x.rank+'</td><td class="name">'+clanName(x)+'</td><td class="num">'+x.members+'/'+x.capacity+'</td><td class="num">'+fmt(x.reputation)+'</td>'+deltaCell(x)+'<td class="num">'+fmt(gap)+'</td><td class="num">'+fmt(catchup(gap,days))+'</td></tr>'}).join('')+'</tbody></table>';
}
function mini(label,v){return '<div class="mini-kpi"><span>'+esc(label)+'</span><strong>'+esc(v)+'</strong></div>'}
function bar(label,num,den){let pct=den?Math.max(0,Math.min(100,100*num/den)):0;return '<div><div class="act-row"><span>'+esc(label)+'</span><b>'+num+'/'+den+'</b></div><div class="track"><i style="width:'+pct+'%"></i></div></div>'}
function renderRosterSummary(){
 const c=currentClan(),r=state.data.rosters?.[c.id],m=r?.members||[],s=stats(m);$('watch-title').textContent=c.name;$('roster-title').textContent=c.name+' — roster watch';
 if(!r){$('roster-kpis').innerHTML=mini('Roster','—')+mini('Lv80','—')+mini('Active','—');$('activity-bars').innerHTML='<p class="empty">No roster snapshot for this clan yet.</p>';$('roster-time').textContent='Rank data available; roster not captured.';return}
 $('roster-kpis').innerHTML=mini('Active in S'+state.data.season,s.active+'/'+s.n)+mini('Level 80',s.max+'/'+s.n)+mini('Zero rep',s.zero+'/'+s.n);
 $('activity-bars').innerHTML=bar('Rep-positive characters',s.active,s.n)+bar('Level 80 characters',s.max,s.n)+bar('Level 40 or below',s.low,s.n);
 $('roster-time').textContent='Roster captured '+dateFmt(r.capturedAt)+' · roster rep sum '+fmt(s.total)+' (not necessarily clan total).';
}
function renderNinja(){
 const m=chosenMembers();if(!m.some(x=>x.id===state.ninja))state.ninja=m[0]?.id??null;
 options($('ninja-select'),m,state.ninja);
 const p=m.find(x=>x.id===state.ninja);
 if(!p){$('ninja-detail').innerHTML='<p class="empty">Choose a clan with a captured roster.</p>';return}
 const rank=[...m].sort((a,b)=>b.reputation-a.reputation).findIndex(x=>x.id===p.id)+1;
 const total=stats(m).total,share=total?100*p.reputation/total:0;
 const weekly=state.data.weeklyTop50?.[p.id];
 $('ninja-detail').innerHTML='<div class="ninja-card"><h3><a href="'+publicNinja(p.id)+'" target="_blank" rel="noopener">'+esc(p.name)+'</a></h3><small>Personal clan reputation • Lv'+p.level+'</small><div class="stat">'+fmt(p.reputation)+'</div><div class="ninja-meta"><b>#'+rank+' in captured clan roster</b><span>'+share.toFixed(1)+'% of roster rep</span></div><div class="track"><i style="width:'+Math.min(100,share)+'%"></i></div><div class="ninja-meta" style="margin-top:9px"><span>Weekly top-50 points: '+fmt(weekly)+'</span></div></div>';
}
function renderMembers(){
 const q=$('member-search').value.trim().toLowerCase(),f=$('roster-filter').value;
 const m=chosenMembers().filter(x=>(!q||x.name.toLowerCase().includes(q)||String(x.id).includes(q))&&(f==='all'||(f==='80'&&x.level===80)||(f==='low'&&x.level<=40)||(f==='active'&&x.reputation>0)||(f==='zero'&&!x.reputation))).sort((a,b)=>b.reputation-a.reputation);
 $('member-table').innerHTML=m.length?'<table><thead><tr><th>Character</th><th class="num">ID</th><th class="num">Level</th><th class="num">Clan rep</th><th class="num">Weekly top-50 points</th></tr></thead><tbody>'+m.map(x=>'<tr class="'+(x.id===state.ninja?'selected':'')+'"><td class="name"><a href="'+publicNinja(x.id)+'" target="_blank" rel="noopener">'+esc(x.name)+'</a></td><td class="num">'+x.id+'</td><td class="num">'+x.level+'</td><td class="num">'+fmt(x.reputation)+'</td><td class="num">'+fmt(state.data.weeklyTop50?.[x.id])+'</td></tr>').join('')+'</tbody></table>':'<p class="empty">No matching characters.</p>';
}
function renderHistory(){
 const c=currentClan(),hist=state.data.history?.[c.id]||[],p=state.data.pastRosters?.[c.id]?.SS2,m=chosenMembers();
 $('history-table').innerHTML=hist.length?'<table><thead><tr><th>Season</th><th class="num">Rank</th><th class="num">Members</th><th class="num">Final rep</th></tr></thead><tbody>'+hist.map(x=>'<tr><td>'+esc(x.season)+'</td><td class="num">'+x.rank+'</td><td class="num">'+x.members+'/'+x.capacity+'</td><td class="num">'+fmt(x.reputation)+'</td></tr>').join('')+'</tbody></table>':'<p class="empty">No captured season records.</p>';
 if(!p||!m.length){$('movement').innerHTML='<p class="empty">Historical and current roster snapshots are both needed.</p>';return}
 let mov=rosterMovement(p,m),pct=100*mov.kept.length/m.length;
 let rows=(arr,desc)=>arr.slice(0,14).map(x=>'<div class="movement-row"><span><a href="'+publicNinja(x.id)+'" target="_blank" rel="noopener">'+esc(x.name)+'</a></span><small>'+desc+'</small></div>').join('')+(arr.length>14?'<p class="caption">+'+(arr.length-14)+' more</p>':'');
 const past=state.data.pastRosters||{};const moved=mov.new.map(x=>{let from=Object.entries(past).find(([id,s])=>Number(id)!==c.id&&s.SS2?.some(a=>a.id===x.id));return {x,from:from?allClans().find(a=>a.id===Number(from[0]))?.name:null}});
 let fromRows=moved.map(({x,from})=>'<div class="movement-row"><span><a href="'+publicNinja(x.id)+'" target="_blank" rel="noopener">'+esc(x.name)+'</a></span><small>'+esc(from?'From '+from+' (SS2)':'New in snapshot')+'</small></div>').join('');
 $('movement').innerHTML='<div class="note-box"><b>'+mov.kept.length+'/'+m.length+' retained ('+pct.toFixed(0)+'%)</b><br>'+mov.new.length+' new in current snapshot · '+mov.absent.length+' previous characters absent.</div>'+fromRows+rows(mov.absent,'Not in current roster');
}
function renderAll(){if(!state.data)return;const c=currentClan();if(!c)state.selected=allClans()[0].id;options($('clan-select'),allClans(),state.selected);renderStatus();renderKpis();renderRank();renderChart();renderRosterSummary();renderNinja();renderMembers();renderHistory();}
async function getJSON(url){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{const r=await fetch(url,{cache:'no-store',signal:controller.signal});if(!r.ok)throw Error('Data unavailable ('+r.status+').');return await r.json()}finally{clearTimeout(timer)}
}
async function loadPublished(){
 const previous=state.published;
 const [base,archive]=await Promise.allSettled([getJSON('data/season31.json?t='+Date.now()).then(validate),getJSON(ARCHIVE+'?t='+Math.floor(Date.now()/120000)).then(validateArchive)]);
 if(base.status!=='fulfilled'&&!previous)throw Error('Published baseline unavailable.');
 const stable=base.status==='fulfilled'?base.value:previous;
 state.archiveError=archive.status!=='fulfilled';
 if(archive.status==='fulfilled'&&(!state.auto||dateMS(archive.value.latest.capturedAt)>=dateMS(state.auto.latest.capturedAt)))state.auto=archive.value;
 if(!state.auto){try{state.auto=validateArchive(await getJSON('data/rankings.json'))}catch{}}
 return mergeSnapshots(stable,state.auto?.snapshots||[]);
}
async function refresh(){
 if(state.refreshing)return;
 state.refreshing=true;$('refresh').disabled=true;
 try{state.published=await loadPublished();if(!state.imported)applyPublished();else $('import-message').textContent='Published data checked. Local imported data is still selected.';}
 catch(e){$('status').textContent='Refresh failed: '+e.message+' '+(state.data?'Showing last loaded snapshot.':'No data loaded.');$('fresh').textContent='● REFRESH FAILED';$('fresh').classList.add('stale');}
 finally{state.refreshing=false;$('refresh').disabled=false;}
}
async function init(){
 state.selected=getPref('nci-clan',668);state.ninja=getPref('nci-ninja',8369);
 let local=getPref('nci-import',null);if(local)try{state.data=validate(local);state.imported=true;renderAll()}catch{try{localStorage.removeItem('nci-import')}catch{}}
 $('live-connect').addEventListener('click',liveConnect);
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&state.stream)closeLive('off');});
 $('clan-select').addEventListener('change',e=>{state.selected=Number(e.target.value);setPref('nci-clan',state.selected);renderAll()});
 $('ninja-select').addEventListener('change',e=>{state.ninja=Number(e.target.value);setPref('nci-ninja',state.ninja);renderNinja();renderMembers()});
 $('chart-controls').addEventListener('click',e=>{let b=e.target.closest('[data-chart]');if(!b)return;let id=Number(b.dataset.chart);state.chartIds.has(id)?state.chartIds.delete(id):state.chartIds.add(id);renderChart()});
 $('clan-search').addEventListener('input',()=>state.data&&renderRank());$('member-search').addEventListener('input',()=>state.data&&renderMembers());$('roster-filter').addEventListener('change',()=>state.data&&renderMembers());$('refresh').addEventListener('click',refresh);
 $('import').addEventListener('change',async e=>{try{let file=e.target.files[0];if(!file)return;if(file.size>15*1024*1024)throw Error('File too large (15 MB maximum).');let v=validate(JSON.parse(await file.text()));closeLive('off');state.data=v;state.imported=true;setPref('nci-import',v);renderAll();$('import-message').textContent='Imported locally. The published file and game data were not changed.';}catch(err){$('import-message').textContent='Import rejected: '+err.message;}finally{e.target.value=''}});
 $('export').addEventListener('click',()=>{if(!state.data)return;let a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(state.data,null,2)],{type:'application/json'}));a.href=url;a.download='ninja-clan-intel-season-'+state.data.season+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});
 $('reset').addEventListener('click',()=>{try{localStorage.removeItem('nci-import')}catch{}state.imported=false;state.live=null;state.livePrevious=null;state.data=state.published;if(state.data)renderAll();else refresh();$('import-message').textContent='Local import cleared. Showing published snapshots.'});
 function nav(){let x=location.hash.slice(1)||'overview';document.querySelectorAll('[data-nav]').forEach(a=>a.classList.toggle('active',a.dataset.nav===x))}
 addEventListener('hashchange',nav);nav();await refresh();setInterval(()=>{if(state.data)renderStatus()},60000);setInterval(()=>{if(!document.hidden&&!state.imported)refresh()},120000);
}
if(typeof module!=='undefined')module.exports={validate,deltas,stats,rosterMovement,remaining,catchup,normalizeEvent,validateArchive,mergeSnapshots};
if(typeof document!=='undefined')document.addEventListener('DOMContentLoaded',init);
