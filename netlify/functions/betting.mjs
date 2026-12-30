/**
 * Lojman Cup Betting Arena v6. Entertainment-only virtual coins.
 * Two tickets per Fantasy Draft gameweek; each ticket can contain 1..all fixtures.
 * All monetary limits, signed odds, deadlines and one-time tickets are enforced here.
 * Keep the v5 store name to preserve existing users and old tickets.
 */
import { getStore } from '@netlify/blobs';
import { randomBytes, scryptSync, createHmac, timingSafeEqual } from 'node:crypto';

const LEAGUE_ID = 29786;
const START_BALANCE = 1000n;
const WEEKLY_CREDIT = 100n;
const MAX_TICKETS_PER_GW = 2;
const MAX_WEEKLY_STAKE = 250n;
const MIN_STAKE = 20;
const MAX_STAKE = 150;
const STAKE_STEP = 10;
const SOURCE = `https://draft.premierleague.com/api/league/${LEAGUE_ID}/details`;
const DEADLINES = 'https://fantasy.premierleague.com/api/bootstrap-static/';
const store = () => getStore({ name:'lojman-bets-v1', consistency:'strong' });
const json = (obj, status=200) => new Response(JSON.stringify(obj), {status, headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
const fail = (message, status=400) => json({error:message}, status);
const toInt = x => typeof x === 'number' && Number.isSafeInteger(x) ? x : (typeof x==='string' && /^\d+$/.test(x) && Number.isSafeInteger(Number(x))?Number(x):NaN);
const makeId = () => randomBytes(10).toString('hex');
const isStake = x => Number.isSafeInteger(x) && x>=MIN_STAKE && x<=MAX_STAKE && x%STAKE_STEP===0;
const validPick = x => x==='1'||x==='X'||x==='2';

function constantEquals(a,b) {
  const aa=Buffer.from(String(a||'')), bb=Buffer.from(String(b||''));
  return aa.length===bb.length && timingSafeEqual(aa,bb);
}
function signedToken(id) {
  const payload=Buffer.from(JSON.stringify({id,exp:Date.now()+30*24*3600*1000})).toString('base64url');
  const signature=createHmac('sha256',process.env.LOJMAN_BET_SECRET).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}
function verifyToken(value) {
  if(!process.env.LOJMAN_BET_SECRET||typeof value!=='string')return null;
  const [payload,signature,extra]=value.split('.');
  if(!payload||!signature||extra)return null;
  const expected=createHmac('sha256',process.env.LOJMAN_BET_SECRET).update(payload).digest('base64url');
  if(!constantEquals(signature,expected))return null;
  try {
    const obj=JSON.parse(Buffer.from(payload,'base64url').toString());
    return Number.isSafeInteger(obj.id)&&Number.isFinite(obj.exp)&&obj.exp>Date.now()?obj.id:null;
  }catch{return null}
}
function authId(request) {return verifyToken((request.headers.get('authorization')||'').replace(/^Bearer\s+/i,''))}
function normalizeMatches(data) {
  return (Array.isArray(data.matches)?data.matches:[]).map(m=>({
    gw:Number(m.event),a:Number(m.league_entry_1),b:Number(m.league_entry_2),
    ap:m.league_entry_1_points==null?null:Number(m.league_entry_1_points),
    bp:m.league_entry_2_points==null?null:Number(m.league_entry_2_points),
    finished:m.finished===true
  })).filter(m=>Number.isInteger(m.gw)&&m.gw>0&&Number.isSafeInteger(m.a)&&m.a>0&&Number.isSafeInteger(m.b)&&m.b>0);
}
async function liveLeague() {
  const response=await fetch(SOURCE,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(14000)});
  if(!response.ok)throw Error(`FPL verileri alınamadı: HTTP ${response.status}`);
  const data=await response.json();
  if(Number(data?.league?.id)!==LEAGUE_ID||!Array.isArray(data?.league_entries))throw Error('FPL lig verisi beklenen biçimde değil.');
  return {entries:data.league_entries,matches:normalizeMatches(data)};
}
async function deadlines() {
  const response=await fetch(DEADLINES,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(14000)});
  if(!response.ok)throw Error(`FPL hafta takvimi HTTP ${response.status}`);
  const data=await response.json();
  return new Map((Array.isArray(data.events)?data.events:[]).map(e=>[Number(e.id),Date.parse(e.deadline_time)])
    .filter(([gw,t])=>Number.isInteger(gw)&&Number.isFinite(t)));
}
function openWeek(matches,times,now) {
  const weeks=[...new Set(matches.map(m=>m.gw))].filter(gw=>times.has(gw)&&times.get(gw)>now&&matches.some(m=>m.gw===gw&&!m.finished)).sort((a,b)=>a-b);
  return weeks[0]??null;
}
function joinedWeek(times,now) {
  // Joining partway through GW N makes GW N the baseline; the +100 starts at N+1.
  const started=[...times.entries()].filter(([,t])=>t<=now).map(([gw])=>gw);
  return started.length?Math.max(...started):0;
}
const roundOdds = n => Math.round(n*100)/100;
function oddsFor(match,matches) {
  const lastScores=id=>matches.filter(m=>m.finished&&m.gw<match.gw&&(m.a===id||m.b===id))
    .sort((a,b)=>b.gw-a.gw).slice(0,5).map(m=>m.a===id?m.ap:m.bp).filter(Number.isFinite);
  const a=lastScores(match.a),b=lastScores(match.b);
  const mean=arr=>arr.length?arr.reduce((s,v)=>s+v,0)/arr.length:50;
  const diff=(mean(a)-mean(b))*(Math.min(a.length,b.length,5)/5);
  const pX=Math.max(.018,.052-Math.min(Math.abs(diff),40)*.0006);
  const pA=(1-pX)/(1+Math.exp(-diff/18));
  const pB=1-pX-pA;
  return {'1':roundOdds(Math.min(12,.96/Math.max(pA,.045))),
    'X':roundOdds(Math.min(50,.96/pX)), '2':roundOdds(Math.min(12,.96/Math.max(pB,.045)))};
}
function matchKey(m){return `${m.gw}:${m.a}:${m.b}`}
function ticketPicks(ticket) {
  // Backward-compatible with one-selection v5 tickets.
  if(Array.isArray(ticket.selections))return ticket.selections;
  if(ticket.matchId&&validPick(ticket.pick))return [{matchId:ticket.matchId,pick:ticket.pick,odds:ticket.odds}];
  return [];
}
function oddsCents(odds){return BigInt(Math.round(Number(odds)*100))}
function combo(ticket) {
  const picks=ticketPicks(ticket),scale=100n**BigInt(picks.length);
  const scaled=picks.reduce((s,p)=>s*oddsCents(p.odds),1n);
  const roundedOddsCents=(scaled*100n+scale/2n)/scale;
  const stake=BigInt(ticket.stake);
  const payout=(stake*scaled+scale/2n)/scale;
  return {payout,oddsText:`${roundedOddsCents/100n}.${String(roundedOddsCents%100n).padStart(2,'0')}`};
}
function ticketResult(ticket,matches) {
  const picks=ticketPicks(ticket);
  if(!picks.length)return {status:'pending',payout:'0'};
  let pending=false, lost=false;
  for(const pick of picks){
    const m=matches.find(m=>matchKey(m)===pick.matchId);
    if(!m||!m.finished||!Number.isFinite(m.ap)||!Number.isFinite(m.bp)){pending=true;continue}
    const outcome=m.ap>m.bp?'1':m.ap<m.bp?'2':'X';
    if(pick.pick!==outcome)lost=true;
  }
  // Avoid paying any leg before the entire GW's official match results have settled.
  if(pending)return {status:'pending',payout:'0'};
  return {status:lost?'loss':'win',payout:lost?'0':combo(ticket).payout.toString()};
}
function weeklyCreditFor(wallet,times,now) {
  if(!wallet||!Number.isInteger(wallet.joinedGw))return 0n;
  return BigInt([...times.entries()].filter(([gw,t])=>gw>wallet.joinedGw&&t<=now).length)*WEEKLY_CREDIT;
}
function decorateTicket(ticket,matches,names) {
  const selections=ticketPicks(ticket).map(p=>{
    const m=matches.find(m=>matchKey(m)===p.matchId);
    return {matchId:p.matchId,pick:p.pick,odds:p.odds,
      home:m?names.get(m.a)||'Takım A':'Takım A',away:m?names.get(m.b)||'Takım B':'Takım B'};
  });
  const result=ticketResult(ticket,matches);
  return {id:ticket.id||`legacy-${ticket.gw}`,gw:ticket.gw,stake:ticket.stake,placedAt:ticket.placedAt||'',
    selections,totalOdds:combo(ticket).oddsText,...result};
}
function accountStat(entry,wallet,legacy,matches,times,now,activeGw) {
  const tickets=wallet?.bets||legacy||[];
  const results=tickets.map(t=>ticketResult(t,matches));
  const placed=tickets.reduce((s,t)=>s+BigInt(t.stake||0),0n);
  const winnings=results.reduce((s,r)=>s+BigInt(r.payout),0n);
  const credit=weeklyCreditFor(wallet,times,now);
  const balance=START_BALANCE+credit-placed+winnings;
  const activeTickets=tickets.filter(t=>t.gw===activeGw);
  const weekSpent=activeTickets.reduce((s,t)=>s+BigInt(t.stake||0),0n);
  return {teamId:Number(entry.id),name:String(entry.entry_name||'İsimsiz'),balance:balance.toString(),
    profit:(balance-START_BALANCE).toString(),credit:credit.toString(),
    placed:tickets.length,wins:results.filter(r=>r.status==='win').length,
    pending:results.filter(r=>r.status==='pending').length,
    weekUsed:activeTickets.length,weekSpent:weekSpent.toString()};
}
async function readKeyPrefix(blobs,prefix) {
  const keys=[];
  let cursor;
  do{
    const page=await blobs.list({prefix,...(cursor?{cursor}:{})});
    keys.push(...(page.blobs||[]).map(x=>x.key));
    cursor=page.cursor||null;
  }while(cursor);
  const all=[];
  for(let i=0;i<keys.length;i+=20){
    const pages=await Promise.all(keys.slice(i,i+20).map(key=>blobs.get(key,{type:'json'})));
    all.push(...pages.filter(Boolean));
  }
  return all;
}
async function ensureWallet(blobs,id,times,now) {
  const key=`wallet:${id}`;
  const existing=await blobs.get(key,{type:'json'});
  if(existing)return existing;
  const legacy=await readKeyPrefix(blobs,`bet:${id}:`);
  const initial={v:6,teamId:id,joinedGw:joinedWeek(times,now),bets:legacy.filter(b=>b.userId===id)};
  const write=await blobs.setJSON(key,initial,{onlyIfNew:true});
  return write.modified?initial:await blobs.get(key,{type:'json'});
}
async function board(request){
  const [data,times]=await Promise.all([liveLeague(),deadlines()]);
  const now=Date.now(),gw=openWeek(data.matches,times,now),deadline=gw?new Date(times.get(gw)).toISOString():null;
  const names=new Map(data.entries.map(e=>[Number(e.id),String(e.entry_name||'İsimsiz')]));
  const fixtures=data.matches.filter(m=>m.gw===gw&&!m.finished).map(m=>({id:matchKey(m),gw:m.gw,a:m.a,b:m.b,
    home:names.get(m.a)||'Ev sahibi',away:names.get(m.b)||'Deplasman',odds:oddsFor(m,data.matches)}));
  const blobs=store(),id=authId(request),member=data.entries.some(e=>Number(e.id)===id);
  if(member){await ensureWallet(blobs,id,times,now)}
  const [wallets,legacy]=await Promise.all([readKeyPrefix(blobs,'wallet:'),readKeyPrefix(blobs,'bet:')]);
  const walletMap=new Map(wallets.filter(w=>Number.isSafeInteger(w.teamId)).map(w=>[w.teamId,w]));
  // Older v5 tickets are shown even before their owner logs into v6.
  // Once the v6 wallet exists, its imported copy is authoritative.
  const legacyById=new Map();
  for(const t of legacy){if(!legacyById.has(t.userId))legacyById.set(t.userId,[]);legacyById.get(t.userId).push(t)}
  const table=data.entries.map(e=>accountStat(e,walletMap.get(Number(e.id)),legacyById.get(Number(e.id)),data.matches,times,now,gw))
    .sort((a,b)=>{const diff=BigInt(b.balance)-BigInt(a.balance);return diff>0n?1:diff<0n?-1:b.wins-a.wins||a.name.localeCompare(b.name,'tr')});
  const owned=member?walletMap.get(id):null;
  const mine=member?(owned?.bets||legacyById.get(id)||[]):[];
  const myBets=mine.map(t=>decorateTicket(t,data.matches,names)).sort((a,b)=>b.gw-a.gw||String(b.placedAt).localeCompare(String(a.placedAt))).slice(0,20);
  const recent=[];
  for(const e of data.entries){const eid=Number(e.id);const bets=walletMap.get(eid)?.bets||legacyById.get(eid)||[];
    for(const t of bets){if(t.gw===gw||t.gw===gw-1)recent.push({owner:names.get(eid),...decorateTicket(t,data.matches,names)})}
  }
  recent.sort((a,b)=>b.gw-a.gw||b.placedAt.localeCompare(a.placedAt));
  return json({configured:true,gw,deadline,fixtures,teams:data.entries.map(e=>({id:e.id,name:e.entry_name})),
    table,userId:member?id:null,myBets,communityBets:recent.slice(0,40),
    startBalance:START_BALANCE.toString(),weeklyCredit:WEEKLY_CREDIT.toString(),maxTickets:MAX_TICKETS_PER_GW,
    maxWeeklyStake:MAX_WEEKLY_STAKE.toString(),minStake:MIN_STAKE,maxStake:MAX_STAKE,stepStake:STAKE_STEP});
}
async function register(body){
  const {teamId,pin,invite}=body||{};
  if(!constantEquals(invite,process.env.LOJMAN_BET_INVITE))return fail('Davet kodu hatalı.',403);
  if(typeof pin!=='string'||pin.length<8||pin.length>64)return fail('Şifre 8–64 karakter olmalı.');
  const data=await liveLeague(),id=toInt(teamId);
  if(!data.entries.some(e=>Number(e.id)===id))return fail('Takım ligde bulunamadı.');
  const blobs=store(),salt=randomBytes(16).toString('hex'),hash=scryptSync(pin,salt,32).toString('hex');
  const saved=await blobs.setJSON(`user:${id}`,{salt,hash},{onlyIfNew:true});
  if(!saved.modified)return fail('Bu takım zaten kayıtlı. Giriş yap.',409);
  const times=await deadlines();await ensureWallet(blobs,id,times,Date.now());
  return json({token:signedToken(id),userId:id});
}
async function login(body){
  const id=toInt(body?.teamId),pin=body?.pin;
  if(typeof pin!=='string'||!Number.isInteger(id))return fail('Takım ve şifre gerekli.');
  const blobs=store(),account=await blobs.get(`user:${id}`,{type:'json'});
  if(!account)return fail('Bu takım henüz hesap oluşturmamış.',404);
  const hash=scryptSync(pin,account.salt,32).toString('hex');
  if(!constantEquals(hash,account.hash))return fail('Şifre hatalı.',403);
  const times=await deadlines();await ensureWallet(blobs,id,times,Date.now());
  return json({token:signedToken(id),userId:id});
}
async function place(request,body){
  const id=authId(request);
  if(id===null)return fail('Önce hesabına giriş yap.',401);
  const stake=body?.stake,selections=body?.selections;
  if(!isStake(stake)||!Array.isArray(selections)||selections.length===0||selections.length>50)return fail('Geçersiz kupon: bahis miktarı 20–150 LC olmalı.');
  const [data,times]=await Promise.all([liveLeague(),deadlines()]);
  if(!data.entries.some(e=>Number(e.id)===id))return fail('Bu takım lige kayıtlı değil.',403);
  const now=Date.now(),gw=openWeek(data.matches,times,now);
  if(gw===null||now>=times.get(gw))return fail('Bu hafta için kupon süresi kapandı.',409);
  const available=data.matches.filter(m=>m.gw===gw&&!m.finished),seen=new Set();
  if(selections.length>available.length)return fail('Kupondaki maç sayısı fikstürü aşamaz.');
  const prepared=[];
  for(const s of selections){
    if(!s||typeof s.matchId!=='string'||!validPick(s.pick)||seen.has(s.matchId))return fail('Bir maç aynı kupona yalnızca bir kez eklenebilir.');
    const match=available.find(m=>matchKey(m)===s.matchId);
    if(!match)return fail('Kupondaki maçlardan biri bu Gameweek fikstüründe yok.');
    seen.add(s.matchId);
    prepared.push({matchId:s.matchId,pick:s.pick,odds:oddsFor(match,data.matches)[s.pick]});
  }
  const blobs=store(),key=`wallet:${id}`;
  await ensureWallet(blobs,id,times,now);
  // An account has one versioned key, so two concurrent submissions cannot both
  // bypass the remaining-ticket or weekly-budget limits (CAS/ETag retry).
  for(let attempts=0;attempts<7;attempts++){
    const current=await blobs.getWithMetadata(key,{type:'json'});
    if(!current?.data||!current?.etag)return fail('Hesap durumu okunamadı, tekrar dene.',503);
    const wallet=current.data,bets=Array.isArray(wallet.bets)?wallet.bets:[];
    const used=bets.filter(b=>b.gw===gw);
    if(used.length>=MAX_TICKETS_PER_GW)return fail('Bu Gameweek için 2 kupon hakkını kullandın.',409);
    const spent=used.reduce((sum,b)=>sum+BigInt(b.stake),0n);
    if(spent+BigInt(stake)>MAX_WEEKLY_STAKE)return fail('Haftalık toplam 250 LC sınırı aşılıyor.');
    const entry=data.entries.find(e=>Number(e.id)===id);
    const stat=accountStat(entry,wallet,[],data.matches,times,Date.now(),gw);
    if(BigInt(stat.balance)<BigInt(stake))return fail('Yetersiz Lojman Coin.');
    if(Date.now()>=times.get(gw))return fail('Kupon süresi sona erdi.',409);
    const bet={id:makeId(),userId:id,gw,stake,selections:prepared,placedAt:new Date().toISOString()};
    const next={...wallet,v:6,teamId:id,bets:[...bets,bet]};
    const saved=await blobs.setJSON(key,next,{onlyIfMatch:current.etag});
    if(saved.modified)return json({success:true,bet:decorateTicket(bet,data.matches,new Map(data.entries.map(e=>[Number(e.id),e.entry_name])))});
  }
  return fail('Aynı anda çok sayıda işlem yapıldı, tekrar dene.',409);
}
export default async function handler(request) {
  if(request.method!=='GET'&&request.method!=='POST')return fail('Method not allowed',405);
  if(!process.env.LOJMAN_BET_INVITE||!process.env.LOJMAN_BET_SECRET)
    return json({configured:false,message:'Lojman Betting Arena için Netlify ortam değişkenleri gerekli.'});
  try{
    if(request.method==='GET')return await board(request);
    let payload;try{payload=await request.json()}catch{return fail('Geçersiz JSON.')}
    if(payload?.action==='register')return await register(payload);
    if(payload?.action==='login')return await login(payload);
    if(payload?.action==='place')return await place(request,payload);
    return fail('Bilinmeyen istek.');
  }catch(error){
    console.error('Lojman betting error',error);
    return fail(error?.message?.startsWith('FPL')?error.message:'İşlem gerçekleştirilemedi. Biraz sonra tekrar dene.',502);
  }
}
