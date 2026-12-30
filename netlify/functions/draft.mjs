// Read-only server-side proxy for FPL Draft league metadata.
// Netlify Functions avoid browser-to-FPL CORS limitations.
const LEAGUE_ID = '29786';
const SOURCE = `https://draft.premierleague.com/api/league/${LEAGUE_ID}/details`;

export default async function handler(request) {
  if (request.method !== 'GET') {
    return new Response(JSON.stringify({error:'Only GET is supported.'}), {
      status:405, headers:{'content-type':'application/json; charset=utf-8'}
    });
  }
  try {
    const upstream = await fetch(SOURCE, {
      headers: {'Accept':'application/json', 'User-Agent':'Lojman-Cup-Dashboard/1.0 (read-only)'},
      signal: AbortSignal.timeout(14000)
    });
    if (!upstream.ok) throw new Error(`FPL Draft API HTTP ${upstream.status}`);
    const data = await upstream.json();
    if (Number(data?.league?.id) !== Number(LEAGUE_ID) || !Array.isArray(data?.league_entries)) {
      throw new Error('FPL Draft returned an unexpected response.');
    }
    // Only fields needed for the public standings/fixtures dashboard.
    const result = {
      league: {id:data.league.id, name:data.league.name, scoring:data.league.scoring, start_event:data.league.start_event, stop_event:data.league.stop_event},
      league_entries: data.league_entries.map(e => ({id:e.id, entry_name:e.entry_name})),
      standings: (data.standings || []).map(s => ({league_entry:s.league_entry, rank:s.rank, total:s.total, points_for:s.points_for, points_against:s.points_against})),
      matches: (data.matches || []).map(m => ({
        event:m.event, finished:m.finished, league_entry_1:m.league_entry_1,
        league_entry_2:m.league_entry_2, league_entry_1_points:m.league_entry_1_points,
        league_entry_2_points:m.league_entry_2_points
      }))
    };
    return new Response(JSON.stringify(result), {
      status:200, headers:{
        'content-type':'application/json; charset=utf-8',
        'cache-control':'public, max-age=60, s-maxage=180, stale-while-revalidate=120'
      }
    });
  } catch (error) {
    return new Response(JSON.stringify({error: error?.message || 'Data temporarily unavailable.'}), {
      status:502,headers:{'content-type':'application/json; charset=utf-8', 'cache-control':'no-store'}
    });
  }
}
