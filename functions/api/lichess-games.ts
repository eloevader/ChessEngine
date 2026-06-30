// Pages Function: fetch a user's recent games from Lichess using the
// user's PAT (passed via the Authorization header).  Solves the CORS
// problem that the client cannot call the Lichess API directly from
// the browser.

interface Env {
  ALLOWED_ORIGIN?: string;
}

export async function onRequestGet(context: EventContext<Env, string, unknown>) {
  const url = new URL(context.request.url);
  const user = url.searchParams.get('user');
  const perf = url.searchParams.get('perf') ?? 'rapid';
  const max = url.searchParams.get('max') ?? '25';

  if (!user) {
    return new Response('Missing user parameter', { status: 400 });
  }

  const auth = context.request.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) {
    return new Response('Missing Authorization header', { status: 401 });
  }
  const token = auth.slice('Bearer '.length).trim();
  if (!token) {
    return new Response('Empty token', { status: 401 });
  }

  const params = new URLSearchParams({ max, moves: 'true', perfType: perf, pgnInJson: 'false', tags: 'false', clocks: 'false', evals: 'false', opening: 'false' });
  const upstream = `https://lichess.org/api/games/user/${encodeURIComponent(user)}?${params}`;

  const res = await fetch(upstream, { headers: { Authorization: `Bearer ${token}` } });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    return new Response(body || `Lichess returned ${res.status}`, {
      status: res.status,
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  // Lichess returns NDJSON (newline-delimited JSON).  Parse it server-side
  // so the client gets a normal JSON array.
  const text = await res.text();
  const games = [];
  for (const line of text.split('\n')) {
    if (!line) continue;
    try { games.push(JSON.parse(line)); } catch { /* skip */ }
  }

  const origin = context.env.ALLOWED_ORIGIN ?? 'https://chess-web-ebd.pages.dev';
  return new Response(JSON.stringify({ games }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': 'Authorization',
      'Cache-Control': 'no-store',
    },
  });
}

export async function onRequestOptions(context: EventContext<Env, string, unknown>) {
  const origin = context.env.ALLOWED_ORIGIN ?? 'https://chess-web-ebd.pages.dev';
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': 'Authorization',
      'Access-Control-Allow-Methods': 'GET',
      'Access-Control-Max-Age': '86400',
    },
  });
}
