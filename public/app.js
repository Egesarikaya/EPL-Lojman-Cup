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
// Each record category shows up to three real-data results. The separate
// weekly in-joke card below the records never uses this ranking code.
function awardTop(items, comparator){return [...items].sort(comparator).slice(0,3)}
function average(values){return values.length ? values.reduce((s,n)=>s+n,0)/values.length : 0}
function deviation(values){if(!values.length)return 0;const avg=average(values);return Math.sqrt(average(values.map(n=>(n-avg)**2)))}
function makeCategory(emoji,title,description,rows){return {emoji,title,description,rows}}
function renderAwards(){
  if(!state.allCompleted.length){$('award-list').innerHTML='<div class="panel placeholder">Rozetler ve rekorlar için tamamlanmış maç bekleniyor.</div>';return}
  const all=[...state.allCompleted].sort((a,b)=>a.gw-b.gw);
  const teams=state.teams;
  const byId=state.teamById;
  const teamName=id=>byId.get(id)?.name||'Bilinmeyen takım';
  const performances=all.flatMap(m=>[
    {id:m.a,opp:m.b,pts:m.ap,against:m.bp,diff:m.ap-m.bp,gw:m.gw},
    {id:m.b,opp:m.a,pts:m.bp,against:m.ap,diff:m.bp-m.ap,gw:m.gw}
  ]);
  const wins=performances.filter(p=>p.diff>0),losses=performances.filter(p=>p.diff<0);
  const allByTeam=new Map(teams.map(t=>[t.id,performances.filter(p=>p.id===t.id).sort((a,b)=>a.gw-b.gw)]));
  const statByTeam=teams.filter(t=>(allByTeam.get(t.id)||[]).length).map(t=>{
    const ps=allByTeam.get(t.id),scores=ps.map(p=>p.pts),lost=ps.filter(p=>p.diff<0);
    return {id:t.id, name:t.name, played:ps.length,againstAvg:average(ps.map(p=>p.against)),avg:average(scores),std:deviation(scores),improved:ps.length>=4?average(scores.slice(-3))-average(scores):null,lossAvg:lost.length?average(lost.map(p=>-p.diff)):null,lossCount:lost.length};
  });
  const perfRow=(p,value)=>({name:teamName(p.id),value,meta:`H${p.gw} · rakip: ${teamName(p.opp)}`});
  const teamRow=(t,value,meta='Sezon geneli')=>({name:t.name,value,meta});
  const descScore=p=>perfRow(p,`${fmt(p.pts)} puan`);
  const descWin=p=>perfRow(p,`+${fmt(p.diff)} puan (H${p.gw})`);
  const categories=[];
  categories.push(makeCategory('💔','ŞANSSIZ KRALLIĞI','En yüksek Fantasy puanını almasına rağmen kaybedenler.',
    awardTop(losses,(a,b)=>b.pts-a.pts||a.gw-b.gw).map(descScore)));
  categories.push(makeCategory('🍀','BAL KRALLIĞI','En düşük Fantasy puanıyla maç kazanmayı başaranlar.',
    awardTop(wins,(a,b)=>a.pts-b.pts||a.gw-b.gw).map(descScore)));
  categories.push(makeCategory('👑','HAFTANIN REKOR SKORU','Tek haftada ulaşılan en yüksek Fantasy puanları.',
    awardTop(performances,(a,b)=>b.pts-a.pts||a.gw-b.gw).map(p=>({name:teamName(p.id),value:`${fmt(p.pts)} puan (H${p.gw})`,meta:`rakip: ${teamName(p.opp)}`}))));

  // Pre-GW league positions are rebuilt from actual *earlier* finished fixtures;
  // the end-of-season official ranks must never be used for historic giant-killings.
  const weeks=[...new Set(all.map(m=>m.gw))].sort((a,b)=>a-b);
  const rankBefore=new Map();
  for(const gw of weeks){
    const earlier=all.filter(m=>m.gw<gw);
    if(!earlier.length)continue;
    const standings=teams.map(t=>{
      const played=earlier.filter(m=>m.a===t.id||m.b===t.id);
      const p=played.reduce((sum,m)=>sum+(outcome(m,t.id)==='W'?3:outcome(m,t.id)==='D'?1:0),0);
      const scored=played.reduce((sum,m)=>sum+(m.a===t.id?m.ap:m.bp),0);
      return {id:t.id,p,scored,played:played.length};
    }).sort((a,b)=>b.p-a.p||b.scored-a.scored||a.id-b.id);
    if(standings.some(t=>!t.played))continue;
    rankBefore.set(gw,new Map(standings.map((t,i)=>[t.id,i+1])));
  }
  const giants=[];
  for(const m of all){
    if(m.ap===m.bp)continue;
    const ranks=rankBefore.get(m.gw);
    if(!ranks)continue;
    const winner=m.ap>m.bp?m.a:m.b, loser=m.ap>m.bp?m.b:m.a;
    if(ranks.get(loser)===1&&ranks.get(winner)>1)giants.push({id:winner,opp:loser,rank:ranks.get(winner),gw:m.gw});
  }
  categories.push(makeCategory('🗡️','ŞAMPİYON KATANI','Maç öncesi lig liderini mağlup eden alt sıralardaki takımlar.',
    awardTop(giants,(a,b)=>b.rank-a.rank||a.gw-b.gw).map(g=>({name:teamName(g.id),value:`#${g.rank} → #1 (H${g.gw})`,meta:`yendiği lider: ${teamName(g.opp)}`}))));
  categories.push(makeCategory('⏱️','BİTİME KADAR DAYAN','Üç Fantasy puanından az farkla kazanılan maçlar.',
    awardTop(wins.filter(p=>p.diff<3),(a,b)=>a.diff-b.diff||a.gw-b.gw).map(descWin)));

  function getStreaks(symbol){
    return teams.map(t=>{
      const games=(allByTeam.get(t.id)||[]).sort((a,b)=>a.gw-b.gw);
      let run=0,best=0,firstWeek=Infinity;
      for(const p of games){
        const hit=symbol==='W'?p.diff>0:p.diff<0;
        if(hit){run++;if(run>best){best=run;firstWeek=p.gw}}else run=0;
      }
      return {name:t.name,id:t.id,best,firstWeek};
    }).filter(t=>t.best>0);
  }
  const streakRows=kind=>awardTop(getStreaks(kind),(a,b)=>b.best-a.best||a.firstWeek-b.firstWeek||a.name.localeCompare(b.name,'tr'))
    .map(t=>({name:t.name,value:`${t.best} maç`,meta:`Son rekor haftası: H${t.firstWeek}`}));
  categories.push(makeCategory('🔥','EN UZUN GALİBİYET SERİSİ','Sezon boyunca üst üste alınan en fazla galibiyet.',streakRows('W')));
  categories.push(makeCategory('🥀','EN UZUN MAĞLUBİYET SERİSİ','Sezon boyunca üst üste alınan en fazla mağlubiyet.',streakRows('L')));
  categories.push(makeCategory('🛡️','SAVUNMA BAKANI','Rakiplerinden maç başına en az Fantasy puanı yiyen takım.',
    awardTop(statByTeam,(a,b)=>a.againstAvg-b.againstAvg||a.name.localeCompare(b.name,'tr')).map(t=>teamRow(t,`${fmt(t.againstAvg)} ort. YP`,`${t.played} maç üzerinden`))));
  categories.push(makeCategory('🏠','CÖMERT EV SAHİBİ','Rakiplerinden maç başına en fazla Fantasy puanı yiyen takım.',
    awardTop(statByTeam,(a,b)=>b.againstAvg-a.againstAvg||a.name.localeCompare(b.name,'tr')).map(t=>teamRow(t,`${fmt(t.againstAvg)} ort. YP`,`${t.played} maç üzerinden`))));
  categories.push(makeCategory('💣','BASKIN GALİBİYET','Tek bir maçta alınan en yüksek galibiyet farkları.',
    awardTop(wins,(a,b)=>b.diff-a.diff||a.gw-b.gw).map(descWin)));
  categories.push(makeCategory('📈','VİTES ARTIRAN','Son üç haftalık ortalaması, sezon ortalamasını en çok aşanlar.',
    awardTop(statByTeam.filter(t=>t.improved!==null),(a,b)=>b.improved-a.improved||a.name.localeCompare(b.name,'tr'))
      .map(t=>teamRow(t,`${sign(t.improved)} puan`,`Son 3 hafta – sezon ortalaması`))));
  categories.push(makeCategory('🪨','SABİT HAT','Haftalık Fantasy puanlarının standart sapması en düşük olanlar.',
    awardTop(statByTeam.filter(t=>t.played>=3),(a,b)=>a.std-b.std||a.name.localeCompare(b.name,'tr'))
      .map(t=>teamRow(t,`±${fmt(t.std)}`,`${t.played} hafta · standart sapma`))));
  categories.push(makeCategory('🎢','LUNAPARK TRENİ','Haftalık Fantasy puanlarının standart sapması en yüksek olanlar.',
    awardTop(statByTeam.filter(t=>t.played>=3),(a,b)=>b.std-a.std||a.name.localeCompare(b.name,'tr'))
      .map(t=>teamRow(t,`±${fmt(t.std)}`,`${t.played} hafta · standart sapma`))));
  categories.push(makeCategory('🎯','DİREKTEN DÖNEN','Kaybettikleri maçlardaki ortalama yenilgi farkı en düşük olanlar.',
    awardTop(statByTeam.filter(t=>t.lossCount>0),(a,b)=>a.lossAvg-b.lossAvg||a.name.localeCompare(b.name,'tr'))
      .map(t=>teamRow(t,`Ort. -${fmt(t.lossAvg)} puan`,`${t.lossCount} mağlubiyet üzerinden`))));

  // Each unordered pair is one rivalry; match-count wins the first tie break,
  // and a smaller average score difference makes the rivalry closer.
  const pairMap=new Map();
  for(const m of all){
    const lo=Math.min(m.a,m.b),hi=Math.max(m.a,m.b),key=`${lo}:${hi}`;
    if(!pairMap.has(key))pairMap.set(key,{a:lo,b:hi,matches:[],gap:0});
    const pair=pairMap.get(key);pair.matches.push(m);pair.gap+=Math.abs(m.ap-m.bp);
  }
  const rivalries=[...pairMap.values()].filter(p=>p.matches.length>=2)
    .map(p=>({...p,n:p.matches.length,averageGap:p.gap/p.matches.length}));
  categories.push(makeCategory('⚔️','EZELİ DERBİ','En çok karşılaşıp ortalama en küçük skor farkına sahip ikililer.',
    awardTop(rivalries,(a,b)=>b.n-a.n||a.averageGap-b.averageGap||a.a-b.a)
      .map(p=>({name:`${teamName(p.a)} vs ${teamName(p.b)}`,value:`${p.n} maç`,meta:`Ort. ${fmt(p.averageGap)} puan fark`}))));

  const nemeses=[];
  for(const pair of rivalries){
    for(const [hunter,prey] of [[pair.a,pair.b],[pair.b,pair.a]]){
      let run=0,best=0,bestWeek=Infinity;
      for(const match of pair.matches.sort((a,b)=>a.gw-b.gw)){
        if(outcome(match,hunter)==='W'){
          run++;if(run>best){best=run;bestWeek=match.gw}
        }else run=0;
      }
      if(best>=2)nemeses.push({hunter,prey,best,bestWeek});
    }
  }
  categories.push(makeCategory('👻','KABUS RAKİP','Aynı rakibe karşı üst üste en çok galibiyet alanlar.',
    awardTop(nemeses,(a,b)=>b.best-a.best||a.bestWeek-b.bestWeek||a.hunter-b.hunter)
      .map(n=>({name:`${teamName(n.hunter)} → ${teamName(n.prey)}`,value:`${n.best}G seri`,meta:`H${n.bestWeek} itibarıyla`}))));

  const medals=['🥇','🥈','🥉'];
  $('award-list').innerHTML=categories.map(a=>`<article class="panel award-record">
    <div class="record-heading"><span class="record-icon" aria-hidden="true">${a.emoji}</span><h3>${safe(a.title)}</h3></div>
    <p class="record-description">${safe(a.description)}</p>
    <ol class="record-rows">${a.rows.length?a.rows.map((r,i)=>`<li class="record-row">
      <span class="record-medal" aria-label="${i+1}. sıra">${medals[i]}</span>
      <div class="record-info"><strong>${safe(r.name)}</strong><small>${safe(r.meta)}</small></div>
      <span class="record-value">${safe(r.value)}</span>
    </li>`).join(''):'<li class="record-empty">Bu kategori için henüz yeterli maç verisi yok.</li>'}</ol>
  </article>`).join('');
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
