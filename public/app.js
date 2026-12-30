'use strict';
const API = '/.netlify/functions/draft';
const $ = id => document.getElementById(id);
const safe = v => String(v ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const num = value => value === null || value === undefined || value === '' ? null : Number(value);
const fmt = n => new Intl.NumberFormat('tr-TR',{maximumFractionDigits:1}).format(n ?? 0);
const sign = n => (n>0?'+':'')+fmt(n);
let state = null;
let selectedWeek = null;
function letterBadge(name){return String(name || '?').trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('').toLocaleUpperCase('tr-TR').slice(0,2)}
function getName(id){return state?.teamById.get(Number(id))?.name || 'Bilinmeyen takım'}
function outcome(m,id){if(!m.finished)return null;const own = m.a===id ? m.ap : m.bp, opp=m.a===id?m.bp:m.ap;return own>opp?'W':own<opp?'L':'D'}
function normalize(raw){
  if(!Array.isArray(raw.league_entries)||!Array.isArray(raw.matches))throw new Error('API yanıtında takım veya maç verisi bulunamadı.');
  const official = new Map((raw.standings||[]).map(s=>[Number(s.league_entry),s]));
  const matches=raw.matches.map(m=>({gw:Number(m.event),a:Number(m.league_entry_1),b:Number(m.league_entry_2),ap:num(m.league_entry_1_points),bp:num(m.league_entry_2_points),finished: m.finished===true||m.finished===1})).filter(m=>Number.isFinite(m.gw)&&Number.isFinite(m.a)&&Number.isFinite(m.b)&&m.a>0&&m.b>0);
  matches.forEach(m=>{if(m.ap===null||m.bp===null)m.finished=false});
  const allCompleted=matches.filter(m=>m.finished);
  const teams=raw.league_entries.map(e=>{
    const id=Number(e.id),games=allCompleted.filter(m=>m.a===id||m.b===id).sort((a,b)=>a.gw-b.gw), s=official.get(id)||{};
    const W=games.filter(m=>outcome(m,id)==='W').length,D=games.filter(m=>outcome(m,id)==='D').length,L=games.filter(m=>outcome(m,id)==='L').length;
    const scored=games.reduce((acc,m)=>acc+(m.a===id?m.ap:m.bp),0), conceded=games.reduce((acc,m)=>acc+(m.a===id?m.bp:m.ap),0);
    return {id,name:e.entry_name||'İsimsiz takım',rank:num(s.rank),points:num(s.total)??3*W+D,scored:num(s.points_for)??scored,conceded:num(s.points_against)??conceded,W,D,L,played:games.length,form:games.slice(-5).map(m=>outcome(m,id)),games,xPts:0,luck:0};
  });
  const teamById=new Map(teams.map(t=>[t.id,t]));
  // Weekly all-play xPts: for each finished GW, compare every participating team
  // against every other participating team (win=3, draw=1, loss=0), and average.
  const byWeek=new Map();
  for(const m of allCompleted){if(!byWeek.has(m.gw))byWeek.set(m.gw,new Map());const scores=byWeek.get(m.gw);scores.set(m.a,m.ap);scores.set(m.b,m.bp)}
  for(const scores of byWeek.values()){
    for(const [id,pts] of scores){const rivals=[...scores].filter(([other])=>other!==id);if(!rivals.length)continue;const earned=rivals.reduce((sum,[,otherPts])=>sum+(pts>otherPts?3:pts===otherPts?1:0),0)/rivals.length;const team=teamById.get(id);if(team)team.xPts+=earned}
  }
  teams.forEach(t=>{t.luck=t.points-t.xPts;t.xPts=Number(t.xPts.toFixed(2));t.luck=Number(t.luck.toFixed(2))});
  // Official rank takes precedence; fallback uses H2H points, overall fantasy points.
  teams.sort((a,b)=>(a.rank??999)-(b.rank??999)||b.points-a.points||b.scored-a.scored||a.name.localeCompare(b.name,'tr'));
  const weeks=[...new Set(matches.map(m=>m.gw))].sort((a,b)=>a-b);
  const pendingWeeks=weeks.filter(gw=>matches.some(m=>m.gw===gw&&!m.finished));
  return {league:raw.league,teams,teamById,matches,allCompleted,weeks,currentWeek:pendingWeeks[0]??weeks.at(-1)??1};
}
function renderStats(){
  $('league-name').textContent=String(state.league?.name||'EPL Lojman CUP').toLocaleUpperCase('tr-TR');
  $('team-count').textContent=state.teams.length;
  $('match-count').textContent=fmt(state.allCompleted.length);
  $('week-count').textContent=state.allCompleted.length ? `${Math.max(...state.allCompleted.map(m=>m.gw))}. GW`:'—';
  const lead=state.teams[0];$('leader-name').textContent=lead?lead.name:'—';$('leader-points').textContent=lead?`${fmt(lead.points)} H2H puanı`:'Lig lideri';
}
function renderStandings(){
  $('standings-table').querySelector('tbody').innerHTML=state.teams.map((t,i)=>`<tr><td class="rank">${safe(t.rank??i+1)}</td><td class="team-cell"><span class="crest">${safe(letterBadge(t.name))}</span>${safe(t.name)}</td><td>${t.played}</td><td>${t.W}</td><td>${t.D}</td><td>${t.L}</td><td>${fmt(t.scored)}</td><td class="points-strong">${fmt(t.points)}</td><td><div class="form-pills">${[...Array(Math.max(0,5-t.form.length)).fill('empty'),...t.form].map(f=>`<span class="form-pill ${f}">${f==='empty'?'·':f==='W'?'G':f==='L'?'M':'B'}</span>`).join('')}</div></td></tr>`).join('')||'<tr><td colspan="9" class="table-empty">Henüz takım verisi yok.</td></tr>';
}
function renderWeeks(){
  const select=$('week-select');select.innerHTML=state.weeks.map(w=>`<option value="${w}">${w}. HAFTA</option>`).join('');
  selectedWeek=state.currentWeek;select.value=String(selectedWeek);renderFixtures();
}
function renderFixtures(){
  const list=state.matches.filter(m=>m.gw===selectedWeek);
  $('fixture-list').innerHTML=list.map((m,i)=>`<article class="panel fixture"><div class="fixture-top"><span>MAÇ ${String(i+1).padStart(2,'0')} / GW ${m.gw}</span><span class="${m.finished?'done':''}">${m.finished?'● TAMAMLANDI':'○ OYNANACAK / SÜRÜYOR'}</span></div><div class="fixture-pair"><span class="fixture-team">${safe(getName(m.a))}</span><span class="fixture-scores ${m.finished?'':'pending'}">${m.finished?`${fmt(m.ap)}<span class="sep">:</span>${fmt(m.bp)}`:'VS'}</span><span class="fixture-team">${safe(getName(m.b))}</span></div></article>`).join('')||'<div class="panel placeholder">Bu haftaya ait eşleşme bulunamadı.</div>';
  const i=state.weeks.indexOf(selectedWeek);$('prev-week').disabled=i<=0;$('next-week').disabled=i>=state.weeks.length-1;
}
function renderLuck(){
  const ranked=[...state.teams].sort((a,b)=>b.luck-a.luck);
  $('luck-table').querySelector('tbody').innerHTML=ranked.map((t,i)=>`<tr><td class="rank">${i+1}</td><td class="team-cell"><span class="crest">${safe(letterBadge(t.name))}</span>${safe(t.name)}</td><td>${fmt(t.points)}</td><td>${fmt(t.xPts)}</td><td class="${t.luck>.05?'delta-positive':t.luck<-.05?'delta-negative':'delta-neutral'}">${sign(t.luck)} ${t.luck>1?'↑':t.luck< -1?'↓':'—'}</td></tr>`).join('')||'<tr><td colspan="5" class="table-empty">xPts için tamamlanmış maç gerekli.</td></tr>';
}
function renderDuelsInit(){
  const options=state.teams.map(t=>`<option value="${t.id}">${safe(t.name)}</option>`).join('');$('team-a').innerHTML=options;$('team-b').innerHTML=options;
  if(state.teams.length>1)$('team-b').value=String(state.teams[1].id);renderDuel();
}
function renderDuel(){
  const a=Number($('team-a').value),b=Number($('team-b').value);
  if(!a||!b||a===b){$('duel-result').textContent='Karşılaştırmak için farklı iki takım seç.';return}
  const games=state.allCompleted.filter(m=>(m.a===a&&m.b===b)||(m.a===b&&m.b===a)).sort((x,y)=>y.gw-x.gw);
  const aw=games.filter(m=>outcome(m,a)==='W').length,bw=games.filter(m=>outcome(m,b)==='W').length,draw=games.length-aw-bw;
  $('duel-result').innerHTML=`<div class="duel-hero"><div><div class="duel-name">${safe(getName(a))}</div><strong>${aw}</strong><div><span>GALİBİYET</span></div></div><div><span>${draw} BERABERLİK</span><br/><span>${games.length} MAÇ</span></div><div><div class="duel-name">${safe(getName(b))}</div><strong>${bw}</strong><div><span>GALİBİYET</span></div></div></div><div class="duel-list">${games.map(m=>`<div class="duel-row"><span>${m.gw}. HAFTA</span><strong>${safe(getName(m.a))} ${fmt(m.ap)} – ${fmt(m.bp)} ${safe(getName(m.b))}</strong></div>`).join('')||'<div class="duel-row"><span>Bu iki takım arasında tamamlanmış maç henüz yok.</span></div>'}</div>`;
}
function maxStreak(t){let best=0,run=0;for(const g of t.games){if(outcome(g,t.id)==='W'){run++;best=Math.max(best,run)}else run=0}return best}
function renderAwards(){
  if(!state.allCompleted.length){$('award-list').innerHTML='<div class="panel placeholder">Ödüller için tamamlanmış maç bekleniyor.</div>';return}
  const ts=state.teams;
  const most=(field)=>[...ts].sort((a,b)=>b[field]-a[field])[0];
  const least=(field)=>[...ts].sort((a,b)=>a[field]-b[field])[0];
  const streak=[...ts].sort((a,b)=>maxStreak(b)-maxStreak(a))[0];
  const awards=[
    {icon:'🍀',title:'BAL KRALLIĞI',team:most('luck'),desc:t=>`Fikstür sayesinde beklenenden ${fmt(Math.max(0,t.luck))} fazla H2H puanı.`},
    {icon:'🌧️',title:'ŞANSSIZ KRALLIĞI',team:least('luck'),desc:t=>`Fikstür etkisi: ${sign(t.luck)} H2H puanı.`},
    {icon:'🚀',title:'PUAN CANAVARI',team:most('scored'),desc:t=>`${fmt(t.scored)} Fantasy puanı — sezonun en yüksek toplamı.`},
    {icon:'🛡️',title:'SAVUNMA BAKANI',team:least('conceded'),desc:t=>`Rakiplerinden toplam ${fmt(t.conceded)} Fantasy puanı yedi.`},
    {icon:'🔥',title:'SERİ KATİLİ',team:streak,desc:t=>`${maxStreak(t)} maçlık en uzun galibiyet serisi.`},
    {icon:'🏅',title:'BEKLENEN LİDER',team:most('xPts'),desc:t=>`${fmt(t.xPts)} xPts — fikstür eşit olsa öne çıkan performans.`}
  ];
  $('award-list').innerHTML=awards.map(a=>`<article class="panel award"><span class="award-icon">${a.icon}</span><span class="award-title">${a.title}</span><div class="award-name">${safe(a.team.name)}</div><div class="award-desc">${safe(a.desc(a.team))}</div></article>`).join('');
}
function render(){renderStats();renderStandings();renderWeeks();renderLuck();renderDuelsInit();renderAwards();$('updated-at').textContent=`Son yükleme: ${new Date().toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'})}`}
async function load(){
  $('message').className='loading';$('message').innerHTML='<span class="spinner"></span> EPL Lojman CUP verileri yükleniyor...';$('status').textContent='Yükleniyor';$('refresh').disabled=true;
  try{
    const response=await fetch(API,{headers:{Accept:'application/json'},cache:'no-store'});
    if(!response.ok){let msg=`HTTP ${response.status}`;try{const p=await response.json();msg=p.error||msg}catch{}throw new Error(msg)}
    state=normalize(await response.json());render();$('message').className='hidden';$('status').textContent='Güncel veri';
  }catch(e){$('status').textContent='Bağlantı hatası';$('message').className='error';$('message').textContent=`Veri alınamadı: ${e.message}. Netlify üzerinden açtığından ve sunucu fonksiyonunun yayımlandığından emin ol.`}
  finally{$('refresh').disabled=false}
}
$('refresh').addEventListener('click',load);
$('week-select').addEventListener('change',e=>{selectedWeek=Number(e.target.value);renderFixtures()});
$('prev-week').addEventListener('click',()=>{const i=state.weeks.indexOf(selectedWeek);if(i>0){selectedWeek=state.weeks[i-1];$('week-select').value=String(selectedWeek);renderFixtures()}});
$('next-week').addEventListener('click',()=>{const i=state.weeks.indexOf(selectedWeek);if(i<state.weeks.length-1){selectedWeek=state.weeks[i+1];$('week-select').value=String(selectedWeek);renderFixtures()}});
$('team-a').addEventListener('change',renderDuel);$('team-b').addEventListener('change',renderDuel);
load();
