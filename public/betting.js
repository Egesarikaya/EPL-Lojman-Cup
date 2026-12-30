'use strict';
// Lojman Betting Arena v6: one-to-all H2H selections per ticket; 2 tickets per week.
(()=>{
const $=id=>document.getElementById(id);
const enc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>{try{return BigInt(n??0).toLocaleString('tr-TR')}catch{return '0'}};
const API='/.netlify/functions/betting';
const STORAGE='lojman-betting-token';
let data=null,register=false,token=localStorage.getItem(STORAGE)||'',chosen=new Map(),submitting=false,activeGw=null;
function message(t,error=false){$('betting-status').textContent=t;$('betting-status').className='betting-banner'+(error?' betting-error':'')}
async function api(payload){
  const response=await fetch(API,{method:payload?'POST':'GET',cache:'no-store',headers:{'content-type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},...(payload?{body:JSON.stringify(payload)}:{})});
  const json=await response.json();
  if(!response.ok)throw Error(json.error||`Sunucu hatası: ${response.status}`);
  return json;
}
function myStats(){return data?.table?.find(t=>t.teamId===data.userId)||null}
function combos(){
  const fixtures=data?.fixtures||[];
  return fixtures.filter(m=>chosen.has(m.id)).map(m=>({matchId:m.id,pick:chosen.get(m.id),odds:m.odds[chosen.get(m.id)]}));
}
function payout(stake,selections){
  const len=selections.length;if(!len)return {odds:'—',amount:'—'};
  const scale=100n**BigInt(len);
  const scaled=selections.reduce((p,s)=>p*BigInt(Math.round(Number(s.odds)*100)),1n);
  const cents=(scaled*100n+scale/2n)/scale;
  const total=(BigInt(stake)*scaled+scale/2n)/scale;
  return {odds:`${cents/100n}.${String(cents%100n).padStart(2,'0')}`,amount:money(total)};
}
function renderAuth(){
  $('betting-invite-wrap').classList.toggle('hidden',!register);
  $('betting-login').textContent=register?'Takım hesabı oluştur':'Giriş yap';
  $('betting-register-toggle').textContent=register?'Zaten hesabım var':'İlk kez geliyorum';
  const mine=myStats(),logged=Boolean(mine);
  $('betting-login-fields').classList.toggle('hidden',logged);
  $('betting-loggedin').classList.toggle('hidden',!logged);
  if(logged){
    $('betting-loggedin').innerHTML=`<div class="betting-identity"><span>✅ ${enc(mine.name)}</span><strong>${money(mine.balance)} LC</strong></div><p class="betting-mini-balance">Bu sezon kazanılan haftalık destek: +${money(mine.credit)} LC</p><button id="betting-logout" type="button" class="secondary-button">Çıkış yap</button>`;
    $('betting-logout').addEventListener('click',()=>{
      token='';localStorage.removeItem(STORAGE);data.userId=null;data.myBets=[];chosen.clear();renderAuth();renderFixtures();message('Hesaptan çıkış yapıldı.');
    });
  }
}
function renderLeaderboard(){
  $('betting-leaderboard').innerHTML=(data.table||[]).map((r,i)=>`<div class="betting-rank"><span class="betting-rank-number">${i===0?'🥇':i===1?'🥈':i===2?'🥉':i+1}</span><div class="betting-rank-name"><strong>${enc(r.name)}</strong><small>${r.wins} kazanan kupon · ${r.placed} toplam</small></div><div class="betting-rank-coins"><b>${money(r.balance)}</b><small>LC</small></div></div>`).join('')||'<p>Henüz sonuç yok.</p>';
}
function displayTicket(b,publicView=false){
  const status=b.status==='win'?'Kazandı':b.status==='loss'?'Kaybetti':'Bekliyor';
  const picks=(b.selections||[]).map(p=>`<span class="betting-leg">${enc(p.home)} – ${enc(p.away)} <b>${enc(p.pick)}</b> <small>${Number(p.odds).toFixed(2)}</small></span>`).join('');
  return `<div class="betting-ticket-history"><div class="betting-history-head"><div><strong>${publicView?enc(b.owner)+' · ':''}H${b.gw} · ${b.selections?.length||1} maç</strong><small>${money(b.stake)} LC × ${enc(b.totalOdds)} · ${status}</small></div><strong class="${b.status==='win'?'is-win':''}">${b.status==='win'?'+'+money(b.payout)+' LC':b.status==='loss'?'0 LC':'⏳'}</strong></div><div class="betting-leg-list">${picks}</div></div>`;
}
function renderHistory(){
  const mine=data.myBets||[];
  $('betting-mybets').innerHTML=mine.length?`<h4>Kuponlarım</h4>${mine.map(b=>displayTicket(b)).join('')}`:'<p class="betting-placeholder">Henüz bir kupon oluşturmadın.</p>';
  const publicTickets=data.communityBets||[];
  $('betting-community').innerHTML=publicTickets.length?publicTickets.map(b=>displayTicket(b,true)).join(''):'<p class="betting-placeholder">Henüz oynanan kupon yok.</p>';
}
function renderFixtures(){
  if(!data)return;
  const gw=data.gw;
  if(activeGw!==gw){chosen.clear();activeGw=gw}
  $('betting-week').textContent=gw?`GAMEWEEK ${gw} · KUPON OLUŞTUR`:'KUPON DÖNEMİ';
  $('betting-deadline').textContent=data.deadline?'Kapanış: '+new Date(data.deadline).toLocaleString('tr-TR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Istanbul'}):'KAPALI';
  const mine=myStats(),used=mine?.weekUsed||0,spent=BigInt(mine?.weekSpent||0),weeklyRemain=250n-spent;
  const left=Math.max(0,2-used);
  $('betting-remaining').textContent=data.userId?`${left} / 2 KUPON HAKKI`:'HAFTADA 2 KUPON';
  $('betting-budget').textContent=data.userId?`${money(weeklyRemain)} LC haftalık limit kaldı`:'Haftalık toplam 250 LC';
  const full=left===0;
  if(!data.fixtures?.length){
    $('betting-fixtures').innerHTML='<p class="betting-placeholder">Şimdilik açık kupon yok. Bir sonraki Gameweek için fikstür bekleniyor.</p>';
  }else{
    $('betting-fixtures').innerHTML=data.fixtures.map(m=>`<div class="betting-game"><div class="betting-game-teams"><strong>${enc(m.home)}</strong><span>VS</span><strong>${enc(m.away)}</strong></div><div class="betting-odds">${[['1',m.odds['1']],['X',m.odds['X']],['2',m.odds['2']]].map(([p,o])=>`<button type="button" class="betting-odd${chosen.get(m.id)===p?' active':''}" data-match="${enc(m.id)}" data-pick="${p}" aria-pressed="${chosen.get(m.id)===p?'true':'false'}" ${full?'disabled':''}><small>${p}</small><b>${Number(o).toFixed(2)}</b></button>`).join('')}</div></div>`).join('');
    $('betting-fixtures').querySelectorAll('button[data-match]').forEach(btn=>btn.addEventListener('click',()=>{
      const key=btn.dataset.match,p=btn.dataset.pick;
      if(chosen.get(key)===p)chosen.delete(key);else chosen.set(key,p);
      renderFixtures();
    }));
  }
  const selections=combos(),stake=Number($('betting-stake').value),calc=payout(stake,selections);
  $('betting-selection-count').textContent=`${selections.length} maç seçildi`;
  $('betting-total-odds').textContent=calc.odds;
  $('betting-payout').textContent=selections.length?`${calc.amount} LC`:'—';
  const canPlace=selections.length>0&&data.userId&&!full&&!submitting&&BigInt(stake)<=weeklyRemain&&BigInt(stake)<=BigInt(mine.balance);
  $('betting-place').disabled=!canPlace;
  $('betting-place').textContent=submitting?'Kaydediliyor…':full?'Bu haftaki 2 kuponun tamamlandı ✓':'Kuponu kaydet ↗';
  let warn='Aynı maç bir kuponda yalnızca bir kez olabilir.';
  if(!data.userId)warn='Kuponu kaydetmek için takım hesabına giriş yap.';
  else if(full)warn='Bu hafta iki kupon hakkını kullandın.';
  else if(BigInt(stake)>weeklyRemain)warn='Bu tutar haftalık 250 LC sınırını aşıyor.';
  else if(BigInt(stake)>BigInt(mine.balance))warn='Yeterli Lojman Coin bulunmuyor.';
  $('betting-slip-note').textContent=warn;
  $('betting-reset').disabled=!chosen.size||full;
  renderHistory();
}
async function refresh(){
  try{
    const p=await api();
    if(!p.configured){
      message('Sanal Arena henüz aktif değil. Netlify ortam değişkenleri ayarlanmalı.');
      $('betting-fixtures').innerHTML='<p class="betting-placeholder">Yönetici kurulumu bekleniyor. Diğer lig istatistikleri çalışır.</p>';
      $('betting-leaderboard').innerHTML='<p class="betting-placeholder">Kurulum bekleniyor.</p>';
      $('betting-auth').classList.add('hidden');return;
    }
    data=p;$('betting-auth').classList.remove('hidden');
    const prev=$('betting-team').value;
    $('betting-team').innerHTML='<option value="">Takımını seç</option>'+p.teams.map(t=>`<option value="${t.id}">${enc(t.name)}</option>`).join('');
    $('betting-team').value=prev;
    if(token&&!p.userId){token='';localStorage.removeItem(STORAGE)}
    renderAuth();renderLeaderboard();renderFixtures();
    message(p.gw?`Gameweek ${p.gw} açık! Haftada 2 kupon, kuponda istediğin kadar eşleşme.`:'Bu hafta için kuponlar kapalı. Gelecek Gameweek beklenecek.');
  }catch(e){message(e.message,true)}
}
async function submitAuth(){
  const teamId=Number($('betting-team').value),pin=$('betting-pin').value;
  if(!teamId||pin.length<8){message('Takımını seç ve en az 8 karakterli şifreni gir.',true);return}
  if(register&&!$('betting-invite').value){message('Kayıt için lig davet kodu gerekiyor.',true);return}
  try{
    const p=await api({action:register?'register':'login',teamId,pin,...(register?{invite:$('betting-invite').value}:{})});
    token=p.token;localStorage.setItem(STORAGE,token);
    $('betting-pin').value='';$('betting-invite').value='';register=false;
    await refresh();message('Giriş başarılı. Kuponunu oluşturabilirsin.');
  }catch(e){message(e.message,true)}
}
async function place(){
  if(!data||submitting)return;
  const selections=combos(),stake=Number($('betting-stake').value);
  if(!selections.length)return;
  const chosenNames=selections.length===1?'tek maçlık':`${selections.length} maçlık`;
  if(!window.confirm(`${chosenNames} kuponu ${stake} LC karşılığında kaydetmek istiyor musun? Kupon değiştirilemez.`))return;
  submitting=true;renderFixtures();
  try{
    await api({action:'place',selections:selections.map(s=>({matchId:s.matchId,pick:s.pick})),stake});
    chosen.clear();await refresh();message('Kupon kaydedildi! Tüm maçlar tamamlanınca sonuç otomatik hesaplanacak.');
  }catch(e){message(e.message,true)}finally{submitting=false;renderFixtures()}
}
$('betting-register-toggle').addEventListener('click',()=>{register=!register;renderAuth()});
$('betting-login').addEventListener('click',submitAuth);
$('betting-place').addEventListener('click',place);
$('betting-reset').addEventListener('click',()=>{chosen.clear();renderFixtures()});
$('betting-stake').addEventListener('change',renderFixtures);
refresh();
})();
