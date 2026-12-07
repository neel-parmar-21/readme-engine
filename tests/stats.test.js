import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serveStats } from '../api/stats.js';
import { fetchActivity, streaks, validateSnapshot } from '../src/github/activity.js';
import { renderActivity } from '../src/github/render.js';
import { sampleStats } from './fixture.js';

const now = new Date('2026-12-06T19:30:00Z');
const options = { now, token: 'test-token', repository: 'neel-readme-engine' };
const stats = sampleStats(now);
const request = new Request('http://localhost/api/stats');
const connection = { endCursor: null, hasNextPage: false };

function githubData() {
  const contributionDays = stats.days.map(({ date, count, level }) => ({
    date,
    contributionCount: count,
    contributionLevel: ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'][level],
  }));
  return {
    user: {
      createdAt: '2025-12-07T00:00:00Z',
      contributionsCollection: { contributionCalendar: { weeks: [{ contributionDays }] }, contributionYears: [2026] },
      repositories: {
        totalCount: 3,
        pageInfo: { endCursor: 'next-repository', hasNextPage: true },
        nodes: [
          { id: 'owned', isFork: false, languages: {
            pageInfo: { endCursor: 'next-language', hasNextPage: true },
            edges: [{ size: 200, node: { name: 'HTML' } }],
          } },
          { id: 'fork', isFork: true, languages: {
            pageInfo: connection, edges: [{ size: 1000, node: { name: 'HTML' } }],
          } },
        ],
      },
    },
  };
}

test('current streak includes yesterday when today is empty', () => {
  const check = (...counts) => streaks(counts.map((count) => ({ count })));
  assert.deepEqual(check(1, 1, 0, 1, 0), { longest: 2, current: 1 });
  assert.deepEqual(check(1, 1, 1, 0, 0), { longest: 3, current: 0 });
  assert.deepEqual(check(0, 1, 1), { longest: 2, current: 2 });
  assert.deepEqual(check(), { longest: 0, current: 0 });
});

test('rejects malformed, inconsistent and future snapshots', () => {
  assert.equal(validateSnapshot(stats, now), stats);
  for (const bad of [
    { ...stats, login: 'someone-else' }, { ...stats, contributions: -1 },
    { ...stats, current: 4 }, { ...stats, start: stats.end },
    { ...stats, generatedAt: '2027-01-01T00:00:00.000Z' },
    { ...stats, days: [] }, { ...stats, languages: [['CSS', -1]] },
  ]) assert.throws(() => validateSnapshot(bad, now));
});

test('paginates repositories and languages, excludes forks and serves live SVG', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://api.github.com/graphql');
    assert.equal(init.headers.authorization, 'Bearer test-token');
    const { query, variables } = JSON.parse(init.body);
    if (query.includes('query Activity')) return Response.json({ data: githubData() });
    if (query.includes('query EarlierDays')) {
      const days = [];
      for (let day = Date.parse(variables.from); day <= Date.parse(variables.to); day += 86_400_000) {
        days.push({ date: new Date(day).toISOString().slice(0, 10), contributionCount: 0, contributionLevel: 'NONE' });
      }
      return Response.json({ data: { user: { contributionsCollection: { contributionCalendar: {
        weeks: [{ contributionDays: days }],
      } } } } });
    }
    const languages = { pageInfo: connection, edges: [{ size: 500, node: { name: 'CSS' } }] };
    if (query.includes('query MoreLanguages')) return Response.json({ data: { node: { languages } } });
    assert.equal(variables.after, 'next-repository');
    return Response.json({ data: { user: { repositories: {
      pageInfo: connection, nodes: [{ id: 'another', isFork: false, languages }],
    } } } });
  });
  const result = await fetchActivity(options.token, now);
  assert.deepEqual(result.languages, [['CSS', 1000], ['HTML', 200]]);
  assert.equal(result.repositories, 3);
  const answer = await serveStats(request, options);
  assert.equal(answer.headers.get('x-stats-source'), 'live');
  assert.match(answer.headers.get('content-type'), /image\/svg\+xml/);
  assert.match(answer.headers.get('vercel-cdn-cache-control'), /s-maxage=3600/);
  const animated = await answer.text();
  assert.match(animated, /repeatCount="indefinite"/);
  const staticAnswer = await serveStats(new Request(request.url + '?motion=off&dpl=dpl_test'), options);
  assert.equal(staticAnswer.status, 200);
  assert.deepEqual([...staticAnswer.headers], [...answer.headers]);
  const still = await staticAnswer.text();
  assert.doesNotMatch(still, /<animate/);
  assert.equal(still.match(/<desc[^>]*>.*?<\/desc>/)[0], animated.match(/<desc[^>]*>.*?<\/desc>/)[0]);
});

test('uses labeled snapshots after GraphQL failures and rate limits', async (t) => {
  for (const problem of ['timeout', 'rate-limit', 'auth', 'graphql-error', 'malformed']) {
    const mocked = t.mock.method(globalThis, 'fetch', async (url) => {
      if (url.includes('raw.githubusercontent.com')) return Response.json(stats);
      if (problem === 'timeout') throw new DOMException('Timeout', 'TimeoutError');
      if (problem === 'graphql-error') return Response.json({ errors: [{ message: 'Rate limit' }] });
      if (problem === 'malformed') return Response.json({ data: { user: {} } });
      return new Response(null, { status: problem === 'auth' ? 401 : 429 });
    });
    const answer = await serveStats(request, { ...options, now: new Date('2026-12-10T00:00:00Z') });
    assert.equal(answer.headers.get('x-stats-source'), 'snapshot', problem);
    assert.match(await answer.text(), /stale snapshot/);
    mocked.mock.restore();
  }
});

test('supports zero contributions, no language bytes, and static SVG motion control', () => {
  const empty = { ...stats, days: stats.days.map((entry) => ({ ...entry, count: 0, level: 0 })),
    contributions: 0, repositories: 0, longest: 0, current: 0, languages: [] };
  const result = renderActivity(validateSnapshot(empty, now), { motion: false, now });
  assert.match(result, /0 contributions, 0 public repositories/);
  assert.doesNotMatch(result, /<animate/);
});

test('weekly chart totals match the contribution calendar in both motion modes', () => {
  const expected = [stats.days[0].count];
  for (let i = 1; i < stats.days.length; i += 7) {
    expected.push(stats.days.slice(i, i + 7).reduce((sum, day) => sum + day.count, 0));
  }
  for (const motion of [true, false]) {
    const svg = renderActivity(stats, { source: 'snapshot', motion, now });
    const totals = [...svg.matchAll(/class="contribution-week" data-count="(\d+)"/g)].map((match) => Number(match[1]));
    assert.deepEqual(totals, expected);
    assert.equal(totals.reduce((sum, count) => sum + count, 0), stats.contributions);
    assert.equal(svg.includes('id="week-light"'), motion);
  }
  assert.doesNotMatch(renderActivity(stats, { source: 'demo', now }), /class="contribution-week"/);
});

test('Vercel deployment pins preserve animated and static SVG responses', async (t) => {
  const snapshot = t.mock.method(globalThis, 'fetch', async () => Response.json(stats));
  const configuration = { repository: options.repository, now };
  for (const [query, animated] of [
    ['', true],
    ['?dpl=dpl_test', true],
    ['?motion=off', false],
    ['?motion=off&dpl=dpl_test', false],
    ['?dpl=dpl_test&motion=off', false],
    ['?dpl=dpl_test&motion=%6Fff', false],
  ]) {
    const url = request.url + query;
    const result = await serveStats(new Request(url), configuration);
    assert.equal(result.status, 200, url);
    assert.match(result.headers.get('content-type'), /^image\/svg\+xml/);
    assert.equal(result.headers.get('x-stats-source'), 'snapshot');
    assert.match(result.headers.get('vercel-cdn-cache-control'), /s-maxage=300/);
    const svg = await result.text();
    assert.match(svg, new RegExp(`${stats.contributions} contributions, ${stats.repositories} public repositories`));
    assert.equal(/<animate/.test(svg), animated, url);

    const head = await serveStats(new Request(url, { method: 'HEAD' }), configuration);
    assert.equal(head.status, 200, url);
    assert.deepEqual([...head.headers], [...result.headers]);
    assert.equal(await head.text(), '');
  }
  const successfulCalls = snapshot.mock.callCount();
  for (const query of [
    '?motion=on', '?motion=', '?motion=off&motion=off',
    '?dpl=dpl_test&motion=off&motion=on', '?dpl=dpl_test&user=unapproved',
  ]) {
    const result = await serveStats(new Request(request.url + query), configuration);
    assert.equal(result.status, 400, query);
    assert.equal(await result.text(), 'Invalid statistics options.');
  }
  assert.equal(snapshot.mock.callCount(), successfulCalls);
});

test('missing authentication, missing or invalid snapshots and HTTP method handling', async (t) => {
  const mocked = t.mock.method(globalThis, 'fetch', async () => Response.json({ wrong: true }));
  const invalid = await serveStats(request, { repository: options.repository, now });
  assert.equal(invalid.headers.get('x-stats-source'), 'unavailable');
  assert.equal(mocked.mock.callCount(), 1);
  mocked.mock.mockImplementation(async () => new Response(null, { status: 404 }));
  const missing = await serveStats(request, { repository: options.repository, now });
  assert.equal(missing.headers.get('x-stats-source'), 'unavailable');
  assert.match(await missing.text(), /temporarily unavailable/);
  const head = await serveStats(new Request(request.url, { method: 'HEAD' }), {});
  assert.equal(await head.text(), '');
  const post = await serveStats(new Request(request.url, { method: 'POST' }), {});
  assert.equal(post.status, 405);
  const query = await serveStats(new Request(request.url + '?user=unapproved'), {});
  assert.equal(query.status, 400);
});
