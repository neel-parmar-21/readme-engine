import { fetchActivity, login, validateSnapshot } from '../src/github/activity.js';
import { renderActivity, unavailableSvg } from '../src/github/render.js';

async function readSnapshot(repository, now) {
  if (!/^[a-z\d_.-]{1,100}$/i.test(repository ?? '') || ['.', '..'].includes(repository)) {
    throw new Error('Statistics snapshot repository is missing.');
  }
  const url = `https://raw.githubusercontent.com/${login}/${repository}/stats-snapshots/stats.json`;
  const result = await fetch(url, { signal: AbortSignal.timeout(3500), redirect: 'error' });
  if (!result.ok) throw new Error('Statistics snapshot is unavailable.');
  const body = await result.text();
  if (body.length > 100_000) throw new Error('Statistics snapshot is too large.');
  return validateSnapshot(JSON.parse(body), now);
}

function response(request, svg, source, ttl) {
  return new Response(request.method === 'HEAD' ? null : svg, {
    headers: {
      'content-type': 'image/svg+xml; charset=utf-8',
      'x-content-type-options': 'nosniff',
      'cache-control': 'public, max-age=60',
      'vercel-cdn-cache-control': `public, s-maxage=${ttl}, stale-while-revalidate=${ttl}`,
      'x-stats-source': source,
    },
  });
}

export async function serveStats(request, { token, repository, now = new Date() } = {}) {
  if (!['GET', 'HEAD'].includes(request.method)) {
    return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });
  }
  const params = new URL(request.url).searchParams;
  // Vercel can forward its Skew Protection deployment pin alongside application options.
  params.delete('dpl');
  const motion = params.size === 0;
  if (!motion && (params.size !== 1 || params.get('motion') !== 'off')) {
    return new Response('Invalid statistics options.', { status: 400 });
  }
  if (token) {
    try {
      return response(request, renderActivity(await fetchActivity(token, now), { motion, now }), 'live', 3600);
    } catch {
      console.warn('GitHub statistics refresh failed. Checking the published snapshot.');
    }
  }
  try {
    const snapshot = await readSnapshot(repository, now);
    return response(request, renderActivity(snapshot, { source: 'snapshot', motion, now }), 'snapshot', 300);
  } catch {
    return response(request, unavailableSvg(), 'unavailable', 120);
  }
}

export function GET(request) {
  return serveStats(request, { token: process.env.GH_READ_TOKEN, repository: process.env.STATS_SNAPSHOT_REPOSITORY });
}

export const HEAD = GET;
